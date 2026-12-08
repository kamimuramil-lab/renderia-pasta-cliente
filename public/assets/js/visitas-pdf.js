// PDF das REUNIÕES E VISITAS gerado no próprio aparelho (celular ou computador): um ou vários registros, cada um começando
// numa folha, com as notas na ordem (título, texto, checklist e fotos). Cada folha A4 em pé é desenhada num canvas e juntada
// pelo mesmo escritor de PDF das imagens (pdf-arquivo.js). As fotos são carregadas uma por vez, para o celular não estourar.
(function (raiz) {
  'use strict';
  const LARG = 210, ALT = 297, MARGEM = 14;
  const S = 7.4; // pixels por mm (~188 dpi)
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');

  function nomeDoArquivo(projeto, registros) {
    const datas = registros.map((r) => r.data).filter(Boolean).sort();
    let parte = 'Reuniões e Visitas';
    if (registros.length === 1 && registros[0].tipo === 'reuniao') parte = 'Reunião';
    if (registros.length === 1) parte += ` - ${dataBR(datas[0]).replace(/\//g, '-')}${registros[0].loja ? ' ' + registros[0].loja : ''}`;
    else if (datas.length) parte += ` - ${dataBR(datas[0]).replace(/\//g, '-')} a ${dataBR(datas[datas.length - 1]).replace(/\//g, '-')}`;
    return `${projeto || 'Projeto'} - ${parte}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';
  }

  // Uma ata de reunião no mesmo formato de um registro de visita, para sair no mesmo PDF.
  function deReuniao(a) {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(a.quando || a.encerrouEm || a.criadaEm));
    const texto = [a.apresentado ? 'Apresentado: ' + a.apresentado : '', a.notas || ''].filter(Boolean).join('\n\n');
    return {
      id: a.id, tipo: 'reuniao', data: dia, loja: a.titulo || 'Reunião',
      blocos: [{ tipo: 'texto', titulo: '', texto }, ...(a.prints || []).map((p) => ({ tipo: 'foto', url: p.url, legenda: p.rotulo || '' }))]
    };
  }

  // uma NOTA = o bloco de texto + as fotos que vêm logo depois dele
  function notasDe(registro) {
    const notas = [];
    (registro.blocos || []).forEach((b) => {
      if (b.tipo === 'texto') notas.push({ titulo: b.titulo || '', texto: b.texto || '', checklist: (b.checklist || []).filter((c) => String(c.texto || '').trim()), fotos: [], links: (b.links || []).filter((l) => /^https?:\/\//i.test(l.url || '')) });
      else { if (!notas.length) notas.push({ titulo: '', texto: '', checklist: [], links: [], fotos: [] }); notas[notas.length - 1].fotos.push(b); }
    });
    return notas.filter((n) => n.titulo.trim() || n.texto.trim() || n.checklist.length || n.links.length || n.fotos.length);
  }

  function carregarImagem(src) {
    return new Promise((ok) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => ok(null); img.src = src; });
  }

  async function carregarFoto(url) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) return null;
      const endereco = URL.createObjectURL(await r.blob());
      const img = new Image();
      await new Promise((ok, erro) => { img.onload = ok; img.onerror = erro; img.src = endereco; });
      URL.revokeObjectURL(endereco);
      return img;
    } catch (e) { return null; }
  }

  async function gerar({ nomeProjeto, nomeEscritorio, cliente, logo, registros, carregar, aoProgredir, nomeArquivo }) {
    const lista = (registros || []).slice().sort((a, b) => String(a.data).localeCompare(String(b.data)));
    if (!lista.length) throw new Error('Escolha pelo menos um registro.');
    const buscarFoto = carregar || carregarFoto;
    const folhas = [];
    const imagemDoLogo = /^data:image\//.test(logo || '') ? await carregarImagem(logo) : null;
    const DESTAQUE = '#b4532a';
    let tela = null, ctx = null, y = 0, links = [];
    const px = (mm) => mm * S;
    const fechar = async () => {
      if (!tela) return;
      fonte(8); ctx.fillStyle = '#8a929c';
      ctx.fillText([nomeEscritorio, nomeProjeto].filter(Boolean).join(' · ').slice(0, 110), px(MARGEM), px(ALT - 9));
      const numero = String(folhas.length + 1);
      ctx.fillText(numero, px(LARG - MARGEM) - ctx.measureText(numero).width, px(ALT - 9));
      const blob = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.9));
      folhas.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), largura: tela.width, altura: tela.height, links });
      links = [];
      tela.width = tela.height = 1;
      tela = null;
    };
    const nova = async () => {
      await fechar();
      tela = document.createElement('canvas');
      tela.width = Math.round(px(LARG)); tela.height = Math.round(px(ALT));
      ctx = tela.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tela.width, tela.height);
      ctx.textBaseline = 'top';
      y = MARGEM;
    };
    const caber = async (mm) => { if (y + mm > ALT - MARGEM) await nova(); };
    const fonte = (pt, peso) => { ctx.font = `${peso || 400} ${px(pt * 25.4 / 72)}px Inter, Arial, sans-serif`; };
    const quebrar = (texto, larguraMm) => {
      const linhas = [];
      String(texto || '').split('\n').forEach((paragrafo) => {
        let linha = '';
        paragrafo.split(' ').forEach((palavra) => {
          const tenta = linha ? `${linha} ${palavra}` : palavra;
          if (ctx.measureText(tenta).width <= px(larguraMm)) { linha = tenta; return; }
          if (linha) linhas.push(linha);
          linha = '';
          for (const ch of palavra) { // palavra maior que a linha (um link, por exemplo)
            if (ctx.measureText(linha + ch).width > px(larguraMm)) { linhas.push(linha); linha = ''; }
            linha += ch;
          }
        });
        linhas.push(linha);
      });
      return linhas;
    };
    const escrever = async (texto, { pt = 10.5, peso = 400, cor = '#1b1f24', recuo = 0, depois = 0 } = {}) => {
      fonte(pt, peso);
      const altura = pt * 25.4 / 72 * 1.4;
      for (const linha of quebrar(texto, LARG - 2 * MARGEM - recuo)) {
        await caber(altura);
        fonte(pt, peso); ctx.fillStyle = cor;
        ctx.fillText(linha, px(MARGEM + recuo), px(y));
        y += altura;
      }
      y += depois;
    };

    let semFoto = 0, nFotos = 0, feitos = 0;
    for (const registro of lista) {
      await nova();
      // cabeçalho: logo à esquerda, escritório à direita; depois o tipo, o título e para quem é
      if (imagemDoLogo) {
        const escala = Math.min(px(46) / imagemDoLogo.naturalWidth, px(17) / imagemDoLogo.naturalHeight);
        ctx.drawImage(imagemDoLogo, px(MARGEM), px(y), imagemDoLogo.naturalWidth * escala, imagemDoLogo.naturalHeight * escala);
      }
      fonte(11, 600); ctx.fillStyle = '#2b3138';
      const nomeDireita = String(nomeEscritorio || '').slice(0, 60);
      ctx.fillText(nomeDireita, px(LARG - MARGEM) - ctx.measureText(nomeDireita).width, px(y + 6));
      y += 22;
      ctx.fillStyle = DESTAQUE; ctx.fillRect(px(MARGEM), px(y), px(18), px(1.2)); y += 5;
      await escrever(registro.etiqueta || (registro.tipo === 'reuniao' ? 'REUNIÃO' : 'VISITA'), { pt: 8.5, peso: 700, cor: DESTAQUE, depois: 0.5 });
      await escrever(registro.loja || (registro.tipo === 'reuniao' ? 'Reunião' : 'Visita'), { pt: 22, peso: 600, depois: 1 });
      await escrever([registro.semData ? '' : dataBR(registro.data), nomeProjeto].filter(Boolean).join('   ·   '), { pt: 9.5, cor: '#6b737d', depois: 2.5 });
      const alturaFicha = raiz.FichaCliente.desenhar(ctx, cliente, { x: MARGEM, y, largura: LARG - 2 * MARGEM, px });
      if (alturaFicha) y += alturaFicha + 4;
      ctx.fillStyle = '#d9dde2'; ctx.fillRect(px(MARGEM), px(y), px(LARG - 2 * MARGEM), px(0.3)); y += 6;
      const notas = notasDe(registro);
      if (!notas.length) await escrever('Registro sem anotações.', { cor: '#6b737d' });
      for (let n = 0; n < notas.length; n++) {
        const nota = notas[n];
        const titulo = nota.titulo.trim() || (notas.length > 1 ? `Nota ${n + 1}` : '');
        if (titulo) {
          await caber(20);
          fonte(11, 700);
          const linhas = quebrar(titulo, LARG - 2 * MARGEM - 5);
          const alturaFaixa = linhas.length * 5.4 + 2;
          ctx.fillStyle = '#f6efe9'; ctx.fillRect(px(MARGEM), px(y), px(LARG - 2 * MARGEM), px(alturaFaixa));
          ctx.fillStyle = DESTAQUE; ctx.fillRect(px(MARGEM), px(y), px(1.1), px(alturaFaixa));
          ctx.fillStyle = '#2b3138'; linhas.forEach((l, i) => ctx.fillText(l, px(MARGEM + 2.4), px(y + 1.8 + i * 5.4)));
          y += alturaFaixa + 2.5;
        }
        if (nota.texto.trim()) await escrever(nota.texto.replace(/\s+$/, ''), { depois: 2 });
        for (const l of nota.links) {
          await caber(6);
          fonte(10, 600); ctx.fillStyle = '#1d5fa8';
          const rotulo = String(l.rotulo || l.url).slice(0, 90);
          ctx.fillText(rotulo, px(MARGEM), px(y));
          links.push({ x: MARGEM, y, w: ctx.measureText(rotulo).width / S, h: 5, url: l.url });
          y += 6.5;
        }
        for (const c of nota.checklist) {
          await caber(6);
          ctx.strokeStyle = '#4a525c'; ctx.lineWidth = px(0.3); ctx.strokeRect(px(MARGEM + 0.5), px(y + 0.8), px(3.2), px(3.2));
          if (c.feito) { ctx.beginPath(); ctx.moveTo(px(MARGEM + 1.1), px(y + 2.4)); ctx.lineTo(px(MARGEM + 1.9), px(y + 3.2)); ctx.lineTo(px(MARGEM + 3.2), px(y + 1.5)); ctx.stroke(); }
          await escrever(c.texto, { recuo: 6.5, depois: 1 });
        }
        if (nota.fotos.length) {
          y += 1.5;
          const larguraCaixa = (LARG - 2 * MARGEM - 4) / 2, alturaCaixa = 68;
          for (let i = 0; i < nota.fotos.length; i += 2) {
            fonte(8.5);
            const legendas = [0, 1].map((k) => (nota.fotos[i + k] && nota.fotos[i + k].legenda ? quebrar(nota.fotos[i + k].legenda, larguraCaixa - 1) : []));
            const alturaLegenda = Math.max(legendas[0].length, legendas[1].length) * 4.1;
            await caber(alturaCaixa + 4 + alturaLegenda);
            for (let k = 0; k < 2 && i + k < nota.fotos.length; k++) {
              const url = nota.fotos[i + k].url;
              const img = url ? await buscarFoto(url) : null;
              const x = MARGEM + k * (larguraCaixa + 4);
              ctx.fillStyle = '#f2f3f5'; ctx.fillRect(px(x), px(y), px(larguraCaixa), px(alturaCaixa));
              if (img) {
                nFotos++;
                const escala = Math.min(px(larguraCaixa) / img.naturalWidth, px(alturaCaixa) / img.naturalHeight);
                const w = img.naturalWidth * escala, h = img.naturalHeight * escala;
                ctx.drawImage(img, px(x) + (px(larguraCaixa) - w) / 2, px(y) + (px(alturaCaixa) - h) / 2, w, h);
              } else {
                semFoto++;
                fonte(8); ctx.fillStyle = '#6b737d'; ctx.fillText('foto não disponível', px(x + 3), px(y + 3));
              }
              fonte(8.5); ctx.fillStyle = '#4a525c'; legendas[k].forEach((l, j) => ctx.fillText(l, px(x + 0.5), px(y + alturaCaixa + 1 + j * 4.1)));
            }
            y += alturaCaixa + 4 + alturaLegenda;
          }
        }
        y += 3;
      }
      if (aoProgredir) aoProgredir(++feitos, lista.length);
    }
    await fechar();
    const nome = nomeArquivo || nomeDoArquivo(nomeProjeto, lista);
    const bytes = raiz.PdfArquivo.montarPdf(folhas, { titulo: nome.replace(/\.pdf$/, ''), retrato: true });
    return { blob: new Blob([bytes], { type: 'application/pdf' }), nome, folhas: folhas.length, registros: lista.length, fotos: nFotos, semFoto };
  }

  raiz.VisitasPdf = { gerar, nomeDoArquivo, notasDe, deReuniao };
})(window);
