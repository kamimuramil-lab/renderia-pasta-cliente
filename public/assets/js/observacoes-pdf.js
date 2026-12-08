// observacoes-pdf.js -- PDF das OBSERVAÇÕES DO CLIENTE: a pessoa marca as imagens e sai um A4 com cada uma e o que o cliente
// pediu (texto e desenhos). Os LINKS que o cliente mandou ficam de fora. CÓPIA IDÊNTICA no site e no programa
// (computador e celular geram o mesmo arquivo). Precisa do pdf-arquivo.js.
(function (raiz) {
  'use strict';
  const LARG = 210, ALT = 297, MARGEM = 14, S = 7.4; // mm e pixels por mm (~188 dpi)
  const rotulo = (n) => 'REV.' + String(n || 1).padStart(2, '0');

  // Tira endereços (com ou sem http) do texto; devolve '' quando a mensagem era só link.
  function semLinks(texto) {
    return String(texto || '')
      .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '')
      .replace(/(^|\s)(?:[a-z0-9-]+\.)+(?:com|br|net|org|io|app|co|ly|me|be)(?:\.[a-z]{2})?\/\S*/gi, '$1')
      .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Fotos que têm o que mostrar, na ordem das categorias (ambientes) que o cliente vê.
  function fotosComObservacoes(galeria) {
    const cats = [...((galeria && galeria.categorias) || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    const posicao = (f) => { const i = cats.findIndex((c) => c.id === f.categoriaId); return i < 0 ? cats.length : i; };
    return ((galeria && galeria.fotos) || [])
      .filter((f) => !f.arquivada && (f.comentarios || []).length)
      .sort((a, b) => posicao(a) - posicao(b) || (a.ordem || 0) - (b.ordem || 0))
      .map((f) => ({ foto: f, ambiente: (cats[posicao(f)] || {}).nome || '' }));
  }

  // Dias em que o cliente escreveu, para mostrar na lista de escolha: um, vários ou o intervalo.
  function diasDasObservacoes(comentarios) {
    const dias = [...new Set([...(comentarios || [])].map((c) => new Date(c.criadoEm)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => a - b).map((d) => d.toLocaleDateString('pt-BR')))];
    if (dias.length > 3) return `de ${dias[0]} a ${dias[dias.length - 1]}`;
    return dias.join(', ');
  }

  const nomeDoArquivo = (projeto) => `${projeto || 'Projeto'} - Observações do cliente`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';

  async function carregarImagem(url) {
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

  async function gerar({ nomeProjeto, nomeEscritorio, cliente, itens, carregar }) {
    const buscar = carregar || carregarImagem;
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
          for (const ch of palavra) {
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
    // Imagem centralizada na largura útil, com o desenho do cliente por cima (o desenho tem o mesmo recorte da imagem).
    const imagem = async (img, desenho, larguraMax, alturaMax) => {
      const base = img || desenho;
      const escala = Math.min(larguraMax / base.naturalWidth, alturaMax / base.naturalHeight);
      const w = base.naturalWidth * escala, h = base.naturalHeight * escala;
      await caber(h + 3);
      const x = MARGEM + (LARG - 2 * MARGEM - w) / 2;
      if (img) ctx.drawImage(img, px(x), px(y), px(w), px(h));
      if (desenho) ctx.drawImage(desenho, px(x), px(y), px(w), px(h));
      y += h + 3;
    };

    let semImagem = 0;
    await nova();
    await escrever([nomeEscritorio, nomeProjeto].filter(Boolean).join(' · '), { pt: 9, cor: '#6b737d', depois: 1 });
    await escrever('Observações do cliente', { pt: 17, peso: 700, depois: 1 });
    await escrever('PDF gerado em ' + new Date().toLocaleDateString('pt-BR'), { pt: 9, cor: '#6b737d', depois: 3 });
    const alturaFicha = raiz.FichaCliente.desenhar(ctx, cliente, { x: MARGEM, y, largura: LARG - 2 * MARGEM, px });
    if (alturaFicha) y += alturaFicha + 4;
    let primeira = true;
    for (const { foto, ambiente } of itens) {
      const urlDaRevisao = (n) => {
        if ((n || 1) === (foto.revisao || 1)) return foto.url;
        const v = (foto.versoes || []).find((x) => x.numero === (n || 1));
        return v ? v.url : null;
      };
      const principal = foto.url ? await buscar(foto.url) : null;
      if (!primeira) { // imagens seguem na mesma folha quando cabem (título + imagem + 1ª observação)
        if (y + 100 > ALT - MARGEM) await nova();
        else { y += 3; ctx.fillStyle = '#d5dae0'; ctx.fillRect(px(MARGEM), px(y), px(LARG - 2 * MARGEM), px(0.3)); y += 5; }
      }
      primeira = false;
      await escrever([ambiente, foto.nomeExibicao || 'Imagem'].filter(Boolean).join(' — '), { pt: 12.5, peso: 700 });
      await escrever([foto.revisao > 1 ? `Imagem atual: ${rotulo(foto.revisao)}` : '', foto.aprovada ? 'Aprovada' : ''].filter(Boolean).join(' · '), { pt: 9, cor: '#6b737d', depois: 1 });
      if (principal) await imagem(principal, null, 110, 65);
      else { semImagem++; await escrever('imagem não disponível', { pt: 9, cor: '#6b737d', depois: 2 }); }
      let n = 0;
      for (const c of foto.comentarios) {
        n++;
        const quando = new Date(c.criadoEm);
        const comHora = (d) => (Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''));
        const cabecalho = [`${n}.`, comHora(quando), c.editadoEm ? `(editada em ${comHora(new Date(c.editadoEm))})` : '', foto.revisao > 1 ? `sobre a ${rotulo(c.revisao)}` : ''].filter(Boolean).join('  ');
        await caber(14);
        await escrever(cabecalho, { pt: 8.5, peso: 700, cor: '#4a525c' });
        const texto = semLinks(c.texto);
        if (texto) await escrever(texto, { recuo: 5, depois: 1.5 });
        else if (c.texto) await escrever('(o cliente enviou um link)', { recuo: 5, cor: '#6b737d', depois: 1.5 });
        if (c.desenhoUrl) {
          const desenho = await buscar(c.desenhoUrl);
          const endereco = urlDaRevisao(c.revisao);
          const fundo = endereco === foto.url ? principal : (endereco ? await buscar(endereco) : null);
          if (desenho) await imagem(fundo, desenho, 90, 55);
          else { semImagem++; await escrever('(desenho não disponível)', { recuo: 5, pt: 9, cor: '#6b737d' }); }
        }
        y += 1.5;
      }
    }
    await fechar();
    const nome = nomeDoArquivo(nomeProjeto);
    const bytes = raiz.PdfArquivo.montarPdf(folhas, { titulo: nome.replace(/\.pdf$/, ''), retrato: true });
    return { blob: new Blob([bytes], { type: 'application/pdf' }), nome, folhas: folhas.length, semImagem };
  }

  function baixar(pdf) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(pdf.blob); a.download = pdf.nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // Janela para marcar as imagens. O PDF é baixado; onde o aparelho compartilha arquivos (celular), aparece também "Enviar".
  function abrir({ galeria, nomeProjeto, nomeEscritorio, carregar, avisarVazio }) {
    const itens = fotosComObservacoes(galeria);
    if (!itens.length) { avisarVazio(); return; }
    const el = (tag, css, texto) => { const x = document.createElement(tag); if (css) x.style.cssText = css; if (texto) x.textContent = texto; return x; };
    const fundo = el('div', 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px;');
    fundo.className = 'obs-pdf';
    const caixa = el('div', 'width:100%;max-width:520px;max-height:86vh;display:flex;flex-direction:column;gap:10px;padding:18px;border-radius:14px;background:var(--bg-elev,#1d2126);color:var(--text,#eef0f2);border:1px solid var(--line,#3a4048);');
    caixa.setAttribute('role', 'dialog');
    caixa.setAttribute('aria-label', 'PDF das observações do cliente');
    caixa.append(el('strong', 'font-size:16px;', 'PDF das observações do cliente'), el('div', 'font-size:12px;opacity:.75;', 'Marque as imagens. Os links que o cliente mandou ficam de fora.'));
    const lista = el('div', 'overflow:auto;flex:1;min-height:0;display:flex;flex-direction:column;gap:2px;');
    const caixas = itens.map((item) => {
      const rotuloLinha = el('label', 'display:flex;gap:10px;align-items:center;padding:8px 4px;font-size:13px;cursor:pointer;');
      const marca = el('input', 'width:18px;height:18px;flex-shrink:0;');
      marca.type = 'checkbox'; marca.checked = true;
      const n = item.foto.comentarios.length;
      const textos = el('span', '', `${[item.ambiente, item.foto.nomeExibicao || 'Imagem'].filter(Boolean).join(' — ')} · ${n} ${n === 1 ? 'observação' : 'observações'}`);
      textos.append(el('small', 'display:block;opacity:.7;font-size:12px;', diasDasObservacoes(item.foto.comentarios)));
      rotuloLinha.append(marca, textos);
      lista.append(rotuloLinha);
      return marca;
    });
    const status = el('div', 'font-size:12px;min-height:16px;');
    const linha = el('div', 'display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;');
    const botao = (texto, principal) => { const b = el('button', `padding:9px 14px;border-radius:999px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;border:1px solid var(--line,#3a4048);${principal ? 'background:var(--destaque,var(--accent,#e4601f));color:var(--on-destaque,var(--on-accent,#fff));border-color:transparent;' : 'background:transparent;color:inherit;'}`, texto); b.type = 'button'; return b; };
    const todas = botao('Marcar/desmarcar todas'), cancelar = botao('Fechar'), ok = botao('Gerar PDF', true);
    todas.style.marginRight = 'auto';
    const enviar = botao('Enviar PDF', true);
    enviar.style.display = 'none';
    let pronto = null;
    const arquivoDe = (pdf) => new File([pdf.blob], pdf.nome, { type: 'application/pdf' });
    // O celular só deixa compartilhar logo depois de um toque: por isso é um botão próprio, que aparece com o PDF pronto.
    enviar.addEventListener('click', () => { if (pronto) navigator.share({ files: [arquivoDe(pronto)], title: pronto.nome }).catch(() => {}); });
    linha.append(todas, cancelar, enviar, ok);
    caixa.append(lista, status, linha);
    fundo.append(caixa);
    const sair = () => { fundo.remove(); document.removeEventListener('keydown', aoTeclar, true); };
    const aoTeclar = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); sair(); } };
    document.addEventListener('keydown', aoTeclar, true);
    cancelar.addEventListener('click', sair);
    todas.addEventListener('click', () => { const marcar = caixas.some((c) => !c.checked); caixas.forEach((c) => { c.checked = marcar; }); });
    ok.addEventListener('click', async () => {
      const escolhidos = itens.filter((_, i) => caixas[i].checked);
      if (!escolhidos.length) { status.textContent = 'Marque ao menos uma imagem.'; return; }
      ok.disabled = true; status.textContent = 'Montando o PDF…';
      try {
        const cliente = raiz.DadosProjeto ? raiz.DadosProjeto.interpretar((galeria.hub && galeria.hub.dadosProjeto) || '') : null;
        const pdf = await gerar({ nomeProjeto, nomeEscritorio, cliente, itens: escolhidos, carregar });
        pronto = pdf;
        if (navigator.canShare && navigator.canShare({ files: [arquivoDe(pdf)] })) enviar.style.display = '';
        baixar(pdf);
        status.textContent = pdf.semImagem ? `PDF gerado; ${pdf.semImagem} imagem(ns) não carregou.` : 'PDF gerado.';
      } catch (e) { status.textContent = 'Não consegui gerar o PDF: ' + e.message; }
      ok.disabled = false;
    });
    document.body.appendChild(fundo);
  }

  raiz.ObservacoesPdf = { diasDasObservacoes, abrir, gerar, semLinks, fotosComObservacoes, nomeDoArquivo };
})(typeof window !== 'undefined' ? window : module.exports);
