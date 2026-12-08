// PDF de UM item da lista de controle da obra, gerado no próprio aparelho (arquivo de verdade, para enviar ou baixar).
// Cada folha A4 em pé é desenhada num canvas e juntada pelo mesmo escritor de PDF das imagens (pdf-arquivo.js).
(function (raiz) {
  'use strict';
  const LARG = 210, ALT = 297, MARGEM = 14;
  const S = 7.4; // pixels por mm (~188 dpi)
  const STATUS = { aberto: 'Em aberto', andamento: 'Em andamento', aguardando: 'Aguardando', concluida: 'Concluída' };
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
  const nomeDoArquivo = (projeto, item) => `${projeto || 'Projeto'} - ${item.titulo || 'Item da obra'}`
    .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';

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

  async function gerar({ nomeProjeto, nomeEscritorio, cliente, item, itens, hoje, carregar }) {
    const lista = itens && itens.length ? itens : [item];
    const buscarFoto = carregar || carregarFoto; // no programa, quem baixa a foto é o processo principal
    const folhas = [];
    let tela = null, ctx = null, y = 0;
    const px = (mm) => mm * S;
    const fechar = async () => {
      if (!tela) return;
      const blob = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.9));
      folhas.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), largura: tela.width, altura: tela.height });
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
    const secao = async (titulo) => {
      await caber(20);
      y += 3;
      ctx.fillStyle = '#eef0f2'; ctx.fillRect(px(MARGEM), px(y), px(LARG - 2 * MARGEM), px(6.5));
      fonte(9, 700); ctx.fillStyle = '#2b3138'; ctx.fillText(titulo.toUpperCase(), px(MARGEM + 2.2), px(y + 1.7));
      y += 9.5;
    };

    let semFoto = 0;
    for (const item of lista) { // um item (ou vários: cada um começa numa folha)
    await nova();
    await escrever([nomeEscritorio, nomeProjeto].filter(Boolean).join(' · '), { pt: 9, cor: '#6b737d', depois: 2 });
    const alturaFicha = raiz.FichaCliente.desenhar(ctx, cliente, { x: MARGEM, y, largura: LARG - 2 * MARGEM, px });
    if (alturaFicha) y += alturaFicha + 4;
    await escrever(item.titulo || 'Item sem título', { pt: 17, peso: 700, depois: 1.5 });
    const atrasado = item.prazo && item.status !== 'concluida' && hoje && item.prazo < hoje;
    const criado = new Date(item.criadoEm);
    await escrever(`${Number.isNaN(criado.getTime()) ? '' : 'Criado em ' + criado.toLocaleDateString('pt-BR') + '  ·  '}${STATUS[item.status] || 'Em aberto'}  ·  ${item.prazo ? 'Prazo ' + dataBR(item.prazo) : 'Sem prazo'}${atrasado ? '  ·  ATRASADO' : ''}`,
      { pt: 10, peso: 600, cor: atrasado ? '#b3261e' : '#4a525c' });
    if (String(item.texto || '').trim()) { await secao('Descrição'); await escrever(item.texto.replace(/\s+$/, '')); }
    const lista = (item.checklist || []).filter((c) => String(c.texto || '').trim());
    if (lista.length) {
      await secao('Checklist');
      for (const c of lista) {
        await caber(6);
        ctx.strokeStyle = '#4a525c'; ctx.lineWidth = px(0.3); ctx.strokeRect(px(MARGEM + 0.5), px(y + 0.8), px(3.2), px(3.2));
        if (c.feito) { ctx.beginPath(); ctx.moveTo(px(MARGEM + 1.1), px(y + 2.4)); ctx.lineTo(px(MARGEM + 1.9), px(y + 3.2)); ctx.lineTo(px(MARGEM + 3.2), px(y + 1.5)); ctx.stroke(); }
        await escrever(c.texto, { recuo: 6.5, depois: 1 });
      }
    }
    if ((item.comentarios || []).length) {
      await secao('Comentários');
      for (const c of item.comentarios) {
        const quando = new Date(c.criadoEm);
        if (!Number.isNaN(quando.getTime())) await escrever(quando.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), { pt: 8, cor: '#6b737d' });
        await escrever(c.texto, { depois: 2 });
      }
    }
    if ((item.fotos || []).length) {
      await secao('Fotos');
      const larguraCaixa = (LARG - 2 * MARGEM - 4) / 2, alturaCaixa = 68;
      for (let i = 0; i < item.fotos.length; i += 2) {
        fonte(8.5);
        const legendas = [0, 1].map((k) => (item.fotos[i + k] && item.fotos[i + k].legenda ? quebrar(item.fotos[i + k].legenda, larguraCaixa - 1) : []));
        const alturaLegenda = Math.max(legendas[0].length, legendas[1].length) * 4.1;
        await caber(alturaCaixa + 4 + alturaLegenda);
        for (let k = 0; k < 2 && i + k < item.fotos.length; k++) {
          const img = item.fotos[i + k].url ? await buscarFoto(item.fotos[i + k].url) : null;
          const x = MARGEM + k * (larguraCaixa + 4);
          ctx.fillStyle = '#f2f3f5'; ctx.fillRect(px(x), px(y), px(larguraCaixa), px(alturaCaixa));
          if (img) {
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
    }
    await fechar();
    const nome = lista.length > 1 ? nomeDoArquivo(nomeProjeto, { titulo: `Lista de controle (${lista.length} itens)` }) : nomeDoArquivo(nomeProjeto, lista[0]);
    const bytes = raiz.PdfArquivo.montarPdf(folhas, { titulo: nome.replace(/\.pdf$/, ''), retrato: true });
    return { blob: new Blob([bytes], { type: 'application/pdf' }), nome, folhas: folhas.length, semFoto };
  }

  raiz.ObraItemPdf = { gerar, nomeDoArquivo };
})(window);
