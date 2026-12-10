// Lousa de APRESENTAÇÃO (modo escritório): o arquiteto abre a pasta do cliente pelo dashboard e apresenta o projeto numa lousa -- o PDF ou a
// imagem (do Google Drive ou da galeria) ocupa a tela, com ponteiro, caneta, marca-texto, rabisco que apaga sozinho e borracha, e um campo
// pequeno de anotações. "Print" guarda a página rabiscada; "Encerrar e salvar" guarda a ata (anotações + prints) só pro escritório.
//
// Interface enxuta de propósito (a reunião costuma ser espelhada no Google Meet): barra fina no topo, ferramentas estreitas à esquerda, anotações
// numa coluna estreita que recolhe. Os riscos ficam presos a cada PÁGINA (guardados em frações da página: acompanham o zoom e o tamanho da tela).
(function (raiz) {
  'use strict';

  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const CORES = { vermelho: '#ff4d4f', azul: '#3b9cff', verde: '#2fd07f' };
  const LARGURA = { caneta: 0.0034, marcador: 0.017, temp: 0.0042 }; // fração da largura da página
  const TEMP_ESPERA = 700, TEMP_FADE = 1500, LIMITE_PRINTS = 40, PRINT_LADO = 2000;
  const DOC_LADO_MAX = 8192, DOC_AREA_MAX = 24e6, TINTA_LADO_MAX = 4096, TINTA_AREA_MAX = 12e6; // limites de memória dos canvas
  const ESPERA_ENTRE_RENOVACOES = 20000;

  // ---------- funções puras (testáveis em Node) ----------
  const dois = (n) => String(n).padStart(2, '0');
  // Mensagem pro cliente (WhatsApp). O app copia a mesma pela aba Reuniões: ver lib/reunioes.js `textoParaCopiar` (um teste confere que são iguais).
  function textoDaAta({ projeto, notas, quando }) {
    const d = quando instanceof Date ? quando : new Date();
    const data = `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
    const anotacoes = String(notas || '').trim();
    const sobre = `sobre o projeto *${String(projeto || '').trim()}*, no dia *${data}*.`;
    const linhas = ['Olá! Tudo bem? 😊', '', (anotacoes ? 'Segue o resumo da nossa reunião ' : 'Registramos aqui a nossa reunião ') + sobre];
    if (anotacoes) linhas.push('', '*O que conversamos:*', anotacoes);
    linhas.push('', 'Se faltou algum ponto ou ficou alguma dúvida, é só nos avisar. Obrigado!');
    return linhas.join('\n');
  }
  // Tamanho (em pontos) do canvas pra página aparecer 1 pra 1 na tela no zoom atual. `nativo` = tamanho da imagem original (passar dele não
  // acrescenta nitidez); sem `nativo` (PDF, que é vetorial, e a camada de riscos) cresce com o zoom até os limites de memória.
  function tamanhoDoDesenho({ cw, ch, zoom, densidade, nativo, ladoMax, areaMax }) {
    let w = cw * zoom * densidade, h = ch * zoom * densidade;
    if (nativo && w > nativo.w) { w = nativo.w; h = nativo.h; }
    const corte = Math.min(1, ladoMax / Math.max(w, h), Math.sqrt(areaMax / (w * h)));
    return { w: Math.max(1, Math.floor(w * corte)), h: Math.max(1, Math.floor(h * corte)) };
  }
  // Fração da página que, com a página ampliada, mantém o mesmo tamanho na tela.
  const semZoom = (fracaoDaPagina, zoom) => fracaoDaPagina / (zoom || 1);
  // Troca o endereço dos itens pelos novos (`mapa`: chave -> url). Nas capas, o endereço fica em `imagem` e `logo`.
  function trocarLinks(itens, mapa) { itens.forEach((i) => [i, i.imagem, i.logo].forEach((ref) => { if (ref && mapa && mapa[ref.chave]) ref.url = mapa[ref.chave]; })); }
  // Qual endereço vira a miniatura deste item (PDF e documento não têm: são desenhados).
  const refDaMiniatura = (item) => (item.tipo === 'capa' ? item.imagem : (item.tipo === 'imagem' || item.tipo === '360' ? item : null));
  // Agrupa os itens seguidos que têm o mesmo `grupo`. -> [{ grupo, indices: [] }]
  function agrupar(itens) {
    const grupos = [];
    itens.forEach((item, i) => {
      const nome = item.grupo || '';
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.grupo === nome) ultimo.indices.push(i); else grupos.push({ grupo: nome, indices: [i] });
    });
    return grupos;
  }
  // Os links das imagens vencem em 1 hora. Falhou? Pede links novos e tenta de novo antes de desistir.
  async function carregarComRenovacao(item, { limpa, simples, renovar }) {
    let fonte = await limpa(item.url);
    if (!fonte && await renovar()) fonte = await limpa(item.url);
    if (!fonte) fonte = await simples(item.url);
    if (!fonte) throw new Error('Não consegui carregar esta imagem. Confira a internet.');
    return fonte;
  }
  // Página da planta da imagem aberta (-1 = não tem, ou já é a planta).
  function indiceDaPlanta(itens, i) { const chave = itens[i] && itens[i].plantaChave; return chave ? itens.findIndex((x) => x.chave === chave) : -1; }
  const duracao = (seg) => `${dois(Math.floor(seg / 60))}:${dois(seg % 60)}`;
  // Ponto de um evento em frações (0..1) da página: `r` = retângulo (já com zoom/deslocamento) do canvas da página.
  const fracao = (x, y, r) => ({ x: (x - r.left) / r.width, y: (y - r.top) / r.height });
  // Zoom ancorado no cursor: o ponto sob o mouse continua sob o mouse.
  function zoomEm(v, mx, my, novoZoom) { const z = Math.min(6, Math.max(0.4, novoZoom)); return { zoom: z, tx: mx - (mx - v.tx) * (z / v.zoom), ty: my - (my - v.ty) * (z / v.zoom) }; }
  // Risco (em frações) perto do ponto? (borracha)
  const riscoPerto = (risco, p, raio) => risco.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < raio);

  const api = { indiceDaPlanta, textoDaAta, duracao, fracao, zoomEm, riscoPerto, tamanhoDoDesenho, semZoom, trocarLinks, refDaMiniatura, agrupar, carregarComRenovacao, CORES, LARGURA };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- a lousa (só no navegador) ----------
  const ICONE = {
    ponteiro: '<circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="7.5" opacity=".55"/>',
    caneta: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
    marcador: '<path d="M3 21h8"/><path d="M9 15l7-8 4 4-8 7z"/><path d="M9 15l-1 4 4-1"/>',
    borracha: '<path d="M7 20h11"/><path d="M5 14l7-8 7 7-5 6H9z"/>',
    mao: '<path d="M8 12V6.5a1.5 1.5 0 013 0V11m0-1V4.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-.5a6 6 0 01-5-2.7L4.5 14a1.6 1.6 0 012.5-2z"/>',
    desfazer: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
    lixo: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
    anterior: '<path d="M15 5l-7 7 7 7"/>', proximo: '<path d="M9 5l7 7-7 7"/>',
    mais: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>',
    ajustar: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    notas: '<path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    paginas: '<path d="M4 4h16v16H4z"/><path d="M10 4v16M6 8h2M6 12h2"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const svg = (n, t) => `<svg viewBox="0 0 24 24" width="${t || 17}" height="${t || 17}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONE[n]}</svg>`;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);

  let S = null; // estado da apresentação aberta
  let montada = false;

  function montar() {
    if (montada) return;
    montada = true;
    const ferramentas = [['ponteiro', 'Ponteiro (P): aponta e, se arrastar, risca um traço que some sozinho'], ['caneta', 'Caneta (C): risco que fica'], ['marcador', 'Grifar (G): marca-texto por cima'], ['borracha', 'Borracha (B)'], ['mao', 'Mão (H): arrastar a página. Com o botão do meio do mouse dá para arrastar em qualquer ferramenta']];
    const el = document.createElement('div');
    el.id = 'lousa'; el.className = 'lousa'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Apresentação');
    el.innerHTML = `
      <div class="lousa-topo">
        <button type="button" class="lousa-btn" id="lousaMinisBtn" title="Mostrar/esconder as páginas (M)" aria-label="Miniaturas das páginas">${svg('paginas')}</button>
        <img id="lousaLogo" class="lousa-logo" alt="" hidden>
        <span class="lousa-titulo" id="lousaTitulo"></span>
        <span class="lousa-espaco"></span>
        <button type="button" class="lousa-btn" id="lousaAnt" title="Página anterior (←)" aria-label="Página anterior">${svg('anterior')}</button>
        <span class="lousa-pg" id="lousaPg">0 / 0</span>
        <button type="button" class="lousa-btn" id="lousaProx" title="Próxima página (→)" aria-label="Próxima página">${svg('proximo')}</button>
        <span class="lousa-sep"></span>
        <button type="button" class="lousa-btn" id="lousaMenos" title="Menos zoom (−)" aria-label="Menos zoom">${svg('menos')}</button>
        <button type="button" class="lousa-btn" id="lousaAjustar" title="Ajustar à tela (0)" aria-label="Ajustar à tela">${svg('ajustar')}</button>
        <button type="button" class="lousa-btn" id="lousaMais" title="Mais zoom (+)" aria-label="Mais zoom">${svg('mais')}</button>
        <span class="lousa-sep"></span>
        <span class="lousa-tempo" id="lousaTempo" title="Tempo de reunião">00:00</span>
        <button type="button" class="lousa-btn lousa-btn-texto" id="lousaPrint" title="Print da página com os riscos (vai junto da ata)">${svg('camera')}<span id="lousaPrintN">0</span></button>
        <button type="button" class="lousa-btn" id="lousaNotasBtn" title="Mostrar/esconder as anotações" aria-label="Anotações">${svg('notas')}</button>
        <button type="button" class="lousa-btn lousa-btn-texto lousa-encerrar" id="lousaEncerrar">Encerrar e salvar</button>
        <button type="button" class="lousa-btn" id="lousaSair" title="Sair (Esc)" aria-label="Sair">${svg('fechar')}</button>
      </div>
      <div class="lousa-corpo">
        <nav class="lousa-minis" id="lousaMinis" aria-label="Páginas da apresentação"></nav>
        <div class="lousa-ferr" id="lousaFerr">
          ${ferramentas.map(([id, tit]) => `<button type="button" class="lousa-btn lousa-ferr-btn" data-ferr="${id}" title="${esc(tit)}" aria-label="${esc(tit)}">${svg(id)}</button>`).join('')}
          <span class="lousa-cores">${Object.entries(CORES).map(([n, c]) => `<button type="button" class="lousa-cor" data-cor="${n}" title="${n}" aria-label="Cor ${n}" style="background:${c}"></button>`).join('')}</span>
          <button type="button" class="lousa-btn lousa-ferr-btn" id="lousaDesfazer" title="Desfazer o último risco (Ctrl+Z)" aria-label="Desfazer">${svg('desfazer')}</button>
          <button type="button" class="lousa-btn lousa-ferr-btn" id="lousaLimpar" title="Limpar os riscos desta página" aria-label="Limpar a página">${svg('lixo')}</button>
        </div>
        <div class="lousa-palco" id="lousaPalco">
          <div class="lousa-caixa" id="lousaCaixa"><canvas id="lousaDoc" class="lousa-doc"></canvas><canvas id="lousaTinta" class="lousa-tinta"></canvas></div>
          <div class="lousa-360" id="lousa360" hidden></div>
          <div class="lousa-laser360" id="lousaLaser360" hidden></div>
          <button type="button" class="lousa-btn-360" id="lousaCongelar" hidden></button>
          <button type="button" class="lousa-btn-planta" id="lousaPlanta" title="Voltar para a planta" aria-label="Voltar para a planta" hidden><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h18v18H3z"/><path d="M9 3v8h12M9 11v10"/></svg></button>
          <div class="lousa-aviso" id="lousaAviso" hidden></div>
          <div class="lousa-flash" id="lousaFlash" hidden></div>
        </div>
        <div class="lousa-notas" id="lousaNotas">
          <div class="lousa-notas-topo"><b>Anotações</b>
            <button type="button" class="lousa-mini" data-ins="hora">Hora</button><button type="button" class="lousa-mini" data-ins="decisao">Decisão</button><button type="button" class="lousa-mini" data-ins="pendencia">Pendência</button></div>
          <textarea id="lousaTexto" placeholder="O que for combinado na reunião" aria-label="Anotações da reunião"></textarea>
          <div class="lousa-prints" id="lousaPrints"></div>
        </div>
      </div>
      <div class="lousa-dialogo" id="lousaDialogo" hidden><div class="lousa-dialogo-caixa" id="lousaDialogoCaixa"></div></div>`;
    document.body.appendChild(el);
    ligarEventos();
  }

  // ---------- carregar o que apresentar ----------
  function carregarPdfJs() {
    if (raiz.pdfjsLib) return Promise.resolve(raiz.pdfjsLib);
    return new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = PDFJS; s.onload = () => { raiz.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; ok(raiz.pdfjsLib); };
      s.onerror = () => erro(new Error('Não consegui carregar o leitor de PDF. Confira a internet.'));
      document.head.appendChild(s);
    });
  }
  async function bitmapDe(blob) { return createImageBitmap(blob); }
  function carregarImg(url, comCors) {
    return new Promise((ok, erro) => { const im = new Image(); if (comCors) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => erro(new Error('imagem')); im.src = url; });
  }
  // Imagem da galeria (R2). 1) fetch sem usar o cache: o navegador pode ter guardado a mesma imagem SEM os cabeçalhos de CORS (a galeria a mostrou
  // num <img>) e aí o fetch falha com "Failed to fetch"; 2) <img crossorigin>. -> a imagem, ou null.
  async function imagemComCors(url) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok) { const bmp = await bitmapDe(await r.blob()); return { tipo: 'bitmap', bmp, w: bmp.width, h: bmp.height }; } } catch (e) { /* tenta o próximo */ }
    try { const im = await carregarImg(url, true); return { tipo: 'bitmap', bmp: im, w: im.naturalWidth, h: im.naturalHeight }; } catch (e) { return null; }
  }
  // 3) <img> comum: aparece, mas o print não funciona nessa imagem.
  async function imagemSimples(url) {
    try { const im = await carregarImg(url, false); return { tipo: 'bitmap', bmp: im, w: im.naturalWidth, h: im.naturalHeight, protegida: true }; } catch (e) { return null; }
  }
  // Pede os links de novo ao servidor e troca nos itens ainda não carregados. Várias falhas juntas fazem UM pedido só.
  function renovarLinks() {
    const sessao = S;
    if (!sessao || !sessao.opcoes.renovarLinks) return Promise.resolve(false);
    if (sessao.renovacao) return sessao.renovacao;
    if (sessao.renovadoEm && Date.now() - sessao.renovadoEm < ESPERA_ENTRE_RENOVACOES) return Promise.resolve(true);
    sessao.renovacao = (async () => {
      try { trocarLinks(sessao.itens, await sessao.opcoes.renovarLinks()); sessao.renovadoEm = Date.now(); return true; }
      catch (e) { return false; }
      finally { sessao.renovacao = null; }
    })();
    return sessao.renovacao;
  }
  const carregarDaGaleria = (ref) => carregarComRenovacao(ref, { limpa: imagemComCors, simples: imagemSimples, renovar: renovarLinks });
  async function obterFonte(item) {
    if (item.fonte) return item.fonte;
    if (item.tipo === 'imagem') return (item.fonte = await carregarDaGaleria(item));
    if (item.tipo === 'capa') {
      const capa = await raiz.LousaCapas.fonteDaCapa(item, carregarDaGaleria);
      if (!capa.incompleta) item.fonte = capa; // sem a foto, tenta de novo na próxima vez
      return capa;
    }
    if (item.tipo === 'pdfpag') {
      const pagina = await item.pdf.getPage(item.n);
      const v = pagina.getViewport({ scale: 1 });
      return (item.fonte = { tipo: 'pdf', pagina, w: v.width, h: v.height });
    }
    // 'doc': arquivo do Google Drive buscado pelo servidor (PDF ou imagem)
    let r;
    try { r = await fetch(item.url, { headers: { 'x-cliente-token': S.opcoes.token() } }); } catch (e) { throw new Error('Não consegui falar com o servidor. Confira a internet e tente de novo.'); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || 'Não consegui abrir o arquivo do Drive.'); }
    const tipo = r.headers.get('content-type') || '';
    if (/pdf/i.test(tipo)) {
      const buf = await r.arrayBuffer();
      const lib = await carregarPdfJs();
      const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
      const i = S.itens.indexOf(item);
      const paginas = Array.from({ length: pdf.numPages }, (_, k) => ({ chave: `${item.chave}:p${k + 1}`, rotulo: pdf.numPages > 1 ? `${item.rotulo} · pág. ${k + 1}/${pdf.numPages}` : item.rotulo, tipo: 'pdfpag', pdf, n: k + 1 }));
      S.itens.splice(i, 1, ...paginas);
      desenharMiniaturas();
      return obterFonte(S.itens[i]);
    }
    const bmp = await bitmapDe(await r.blob());
    return (item.fonte = { tipo: 'bitmap', bmp, w: bmp.width, h: bmp.height });
  }

  // ---------- miniaturas (coluna à esquerda, como num leitor de PDF) ----------
  function htmlDaMiniatura(item, i) {
    const ref = refDaMiniatura(item);
    const img = ref ? `<img crossorigin="anonymous" loading="lazy" decoding="async" alt="" data-mini="${i}" src="${esc(ref.url)}">` : '';
    if (item.tipo === 'capa') {
      const modelo = item.capa.modelo + (ref ? '' : ' sem-foto');
      return `<span class="mini-capa ${modelo}">${img}<span class="mini-capa-texto"><b>${esc(item.capa.titulo)}</b></span></span>`;
    }
    if (item.tipo === 'pdfpag') return `<canvas data-pdf="${i}"></canvas>`;
    if (item.tipo === '360') return `${img}<span class="mini-360">360°</span>`;
    return img || '<span class="mini-vazio">Abrindo…</span>';
  }
  function desenharMiniaturas() {
    const caixa = $('lousaMinis');
    if (S.olheiro) { S.olheiro.disconnect(); S.olheiro = null; }
    $('lousa').classList.toggle('uma-pagina', S.itens.length < 2);
    caixa.innerHTML = agrupar(S.itens).map((g) => (g.grupo ? `<button type="button" class="lousa-grupo" data-ir="${g.indices[0]}">${esc(g.grupo)}</button>` : '')
      + g.indices.map((i) => `<button type="button" class="lousa-pagina" data-ir="${i}" title="${esc(S.itens[i].rotulo)}" aria-label="Página ${i + 1}: ${esc(S.itens[i].rotulo)}"><span class="lousa-pagina-quadro">${htmlDaMiniatura(S.itens[i], i)}</span><span class="lousa-pagina-n">${i + 1}</span></button>`).join('')).join('');
    const telas = caixa.querySelectorAll('canvas[data-pdf]');
    if (!telas.length) return;
    // páginas de PDF: desenha só as que aparecem, uma de cada vez
    const sessao = S;
    S.olheiro = new IntersectionObserver((entradas) => entradas.forEach((en) => {
      if (!en.isIntersecting) return;
      sessao.olheiro.unobserve(en.target);
      const item = sessao.itens[Number(en.target.dataset.pdf)];
      sessao.filaMini = (sessao.filaMini || Promise.resolve()).then(async () => {
        if (S !== sessao || !item) return;
        const base = item.pdf && await item.pdf.getPage(item.n);
        const v = base.getViewport({ scale: 1 });
        const escala = 240 / Math.max(v.width, v.height);
        const vista = base.getViewport({ scale: escala });
        en.target.width = Math.round(vista.width); en.target.height = Math.round(vista.height);
        await base.render({ canvasContext: en.target.getContext('2d'), viewport: vista }).promise;
      }).catch(() => { /* sem miniatura: o número da página continua */ });
    }), { root: caixa, rootMargin: '200px' });
    telas.forEach((t) => S.olheiro.observe(t));
  }
  // Miniatura que não carregou: 1) o link pode ter vencido (pede outro); 2) tenta sem CORS; 3) fica só o quadro.
  async function aoFalharMiniatura(img) {
    const sessao = S; if (!sessao || img.dataset.mini === undefined) return;
    const item = sessao.itens[Number(img.dataset.mini)];
    const ref = item && refDaMiniatura(item); if (!ref) return;
    const tentativa = Number(img.dataset.tentativa || 0) + 1; img.dataset.tentativa = String(tentativa);
    if (tentativa === 1) { await renovarLinks(); if (S === sessao) img.src = ref.url; }
    else if (tentativa === 2) { img.removeAttribute('crossorigin'); img.src = ref.url; }
    else img.style.visibility = 'hidden';
  }
  function marcarMiniatura() {
    const caixa = $('lousaMinis');
    caixa.querySelectorAll('.lousa-pagina').forEach((b) => {
      const ativa = Number(b.dataset.ir) === S.idx;
      b.classList.toggle('ativa', ativa);
      if (ativa) { b.setAttribute('aria-current', 'page'); b.scrollIntoView({ block: 'nearest' }); } else b.removeAttribute('aria-current');
    });
    const grupo = agrupar(S.itens).find((g) => g.indices.includes(S.idx));
    caixa.querySelectorAll('.lousa-grupo').forEach((b) => b.classList.toggle('ativa', !!grupo && Number(b.dataset.ir) === grupo.indices[0]));
  }

  // ---------- mostrar uma página ----------
  function aviso(texto, erro) {
    const a = $('lousaAviso'); a.hidden = !texto; a.textContent = texto || ''; a.classList.toggle('erro', !!erro);
    if (!texto || !erro) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lousa-btn lousa-btn-texto lousa-tentar'; b.textContent = 'Tentar de novo';
    b.onclick = () => { if (S) { S.renovadoEm = 0; mostrar(S.idx); } };
    a.appendChild(b);
  }
  const densidadeDaTela = () => Math.min(3, window.devicePixelRatio || 1);
  // O deslocamento cai em pixel inteiro da tela: meio pixel deixa a imagem borrada.
  function aplicarTransformacao() { const p = S.pagina; if (!p) return; const d = densidadeDaTela(); $('lousaCaixa').style.transform = `translate(${Math.round(S.tx * d) / d}px, ${Math.round(S.ty * d) / d}px) scale(${S.zoom})`; }
  function ajustar() {
    if (S.v360) { S.v360.v.setHfov(120); return; }
    const p = S.pagina; if (!p) return;
    const r = $('lousaPalco').getBoundingClientRect();
    S.zoom = 1; S.tx = (r.width - p.cw) / 2; S.ty = (r.height - p.ch) / 2;
    aplicarTransformacao(); afinarDepois();
  }
  // Desenha a página (imagem ou PDF) num canvas novo, do tamanho pedido.
  async function desenharPagina(fonte, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (fonte.tipo === 'capa') { fonte.pintar(ctx, w, h); return { canvas: c }; }
    if (fonte.tipo === 'bitmap') { ctx.drawImage(fonte.bmp, 0, 0, w, h); return { canvas: c }; }
    const tarefa = fonte.pagina.render({ canvasContext: ctx, viewport: fonte.pagina.getViewport({ scale: w / fonte.w }) });
    return { canvas: c, tarefa };
  }
  const alvoDoDocumento = (fonte, cw, ch, zoom) => tamanhoDoDesenho({ cw, ch, zoom, densidade: densidadeDaTela(), nativo: fonte.tipo === 'bitmap' ? fonte : null, ladoMax: DOC_LADO_MAX, areaMax: DOC_AREA_MAX });
  const alvoDaTinta = (cw, ch, zoom) => tamanhoDoDesenho({ cw, ch, zoom: Math.max(1, zoom), densidade: densidadeDaTela(), ladoMax: TINTA_LADO_MAX, areaMax: TINTA_AREA_MAX });
  // Redesenha a página na resolução do zoom atual: cada ponto da tela recebe um ponto do desenho (sem o navegador esticar ou encolher).
  // Monta num canvas à parte e troca de uma vez (sem piscar). -> true se desenhou (ou já estava certo).
  async function redesenhar(pagina, zoom) {
    const vez = ++S.vezDoDesenho; const sessao = S;
    if (S.renderAtual) { try { S.renderAtual.cancel(); } catch (e) { /* já acabou */ } S.renderAtual = null; }
    const doc = $('lousaDoc'), tinta = $('lousaTinta');
    const alvo = alvoDoDocumento(pagina.fonte, pagina.cw, pagina.ch, zoom);
    if (doc.dataset.chave !== pagina.chave || doc.width !== alvo.w || doc.height !== alvo.h) {
      const d = await desenharPagina(pagina.fonte, alvo.w, alvo.h);
      if (d.tarefa) { sessao.renderAtual = d.tarefa; await d.tarefa.promise; }
      if (S !== sessao || vez !== S.vezDoDesenho) return false;
      doc.width = alvo.w; doc.height = alvo.h; doc.dataset.chave = pagina.chave;
      doc.getContext('2d').drawImage(d.canvas, 0, 0);
    }
    const t = alvoDaTinta(pagina.cw, pagina.ch, zoom);
    if (tinta.width !== t.w || tinta.height !== t.h) { tinta.width = t.w; tinta.height = t.h; S.sujo = true; }
    return true;
  }
  // Depois que o zoom para de mudar, afina o desenho (durante o giro da roda o navegador só amplia o que já está pronto).
  function afinarDepois() {
    if (!S) return;
    clearTimeout(S.tAfinar);
    S.tAfinar = setTimeout(() => { if (S && S.pagina) redesenhar(S.pagina, S.zoom).catch(() => { /* desenho cancelado por outro mais novo */ }); }, 160);
  }
  function atualizarTopo() {
    const item = S.itens[S.idx];
    $('lousaTitulo').textContent = item ? item.rotulo : '';
    $('lousaPg').textContent = `${S.itens.length ? S.idx + 1 : 0} / ${S.itens.length}`;
    $('lousaAnt').disabled = S.idx <= 0; $('lousaProx').disabled = S.idx >= S.itens.length - 1;
    $('lousaPlanta').hidden = indiceDaPlanta(S.itens, S.idx) < 0;
    marcarMiniatura();
  }
  // ---------- 360°: gira ao vivo; para riscar, a vista atual é "congelada" e vira uma página comum ----------
  function fechar360() {
    if (S && S.v360) { S.angulo = { de: S.v360.chave, pitch: S.v360.v.getPitch(), yaw: S.v360.v.getYaw(), hfov: S.v360.v.getHfov() }; try { S.v360.v.destroy(); } catch (e) { /* já saiu */ } S.v360 = null; }
    $('lousa360').hidden = true; $('lousa360').innerHTML = ''; $('lousaLaser360').hidden = true; $('lousaCongelar').hidden = true;
    $('lousaCaixa').hidden = false;
  }
  function abrir360(item, jaRenovou) {
    limparCanvas(); $('lousaCaixa').hidden = true;
    const caixa = $('lousa360'); caixa.hidden = false; caixa.innerHTML = '<div id="lousa360Vista"></div>';
    const a = S.angulo && S.angulo.de === item.chave ? S.angulo : null;
    const sessao = S, meu = S.token;
    const v = raiz.pannellum.viewer('lousa360Vista', { type: 'equirectangular', panorama: item.url, autoLoad: true, showControls: false, disableKeyboardCtrl: true, crossOrigin: 'anonymous', pitch: a ? a.pitch : 0, yaw: a ? a.yaw : 0, hfov: a ? a.hfov : 120, minHfov: 30, maxHfov: 140 });
    S.v360 = { v, chave: item.chave, rotulo: item.rotulo };
    v.on('load', () => { if (S === sessao && meu === S.token) { aviso(''); const b = $('lousaCongelar'); b.hidden = false; b.textContent = 'Congelar a vista para riscar'; } });
    v.on('error', async () => {
      if (S !== sessao || meu !== S.token) return;
      if (!jaRenovou && await renovarLinks() && S === sessao && meu === S.token) { fechar360(); abrir360(item, true); return; }
      aviso('Não consegui carregar o 360°.', true);
    });
  }
  // A vista que está na tela, como imagem (serve para congelar e para o print).
  async function capturar360() {
    const v = S.v360.v, rad = Math.PI / 180;
    const dados = v.getRenderer().render(v.getPitch() * rad, v.getYaw() * rad, v.getHfov() * rad, { returnImage: true });
    const bmp = await createImageBitmap(await (await fetch(dados)).blob());
    return { tipo: 'bitmap', bmp, w: bmp.width, h: bmp.height };
  }
  async function congelar360() {
    if (!S || !S.v360) return;
    const sessao = S, item = S.itens[S.idx];
    let vista;
    try { vista = await capturar360(); } catch (e) { mostrarFlash('Não consegui congelar esta vista.'); return; }
    if (S !== sessao || S.itens[S.idx] !== item) return;
    S.congelamentos = (S.congelamentos || 0) + 1; // cada vista congelada é uma folha própria: o risco de uma não cai em outra
    item.vista = { fonte: vista, chave: item.chave + '_v' + S.congelamentos };
    if (S.ferr === 'ponteiro') escolherFerramenta('caneta');
    mostrar(S.idx);
  }
  function descongelar360() { const item = S.itens[S.idx]; item.vista = null; escolherFerramenta('ponteiro'); mostrar(S.idx); }
  function moverLaser360(e) {
    const ponto = $('lousaLaser360');
    if (!S || !S.v360 || S.ferr !== 'ponteiro') { ponto.hidden = true; return; }
    const r = $('lousaPalco').getBoundingClientRect();
    ponto.hidden = false; ponto.style.left = (e.clientX - r.left) + 'px'; ponto.style.top = (e.clientY - r.top) + 'px'; ponto.style.background = CORES[S.cor];
  }

  async function mostrar(i) {
    if (!S || i < 0 || i >= S.itens.length) return;
    const meu = ++S.token;
    if (i !== S.idx && S.itens[S.idx]) S.itens[S.idx].vista = null; // saiu da página: o 360° volta a girar na próxima vez
    fechar360();
    const alvo = S.itens[i];
    if (alvo.tipo === '360' && !alvo.vista) { S.idx = i; S.temp = []; S.laser = null; S.pagina = null; atualizarTopo(); aviso('Carregando…'); abrir360(alvo); return; }
    S.idx = i; S.temp = []; S.laser = null; S.pagina = null;
    atualizarTopo(); aviso('Carregando…');
    let fonte;
    try { fonte = alvo.vista ? alvo.vista.fonte : await obterFonte(S.itens[i]); } catch (e) { if (meu === S.token) { aviso(e.message || 'Não consegui carregar.', true); limparCanvas(); } return; }
    if (meu !== S.token) return; // mudou de página no meio
    atualizarTopo(); // um PDF acabou de virar várias páginas
    const item = S.itens[S.idx];
    const area = $('lousaPalco').getBoundingClientRect();
    const f = Math.min((area.width - 24) / fonte.w, (area.height - 24) / fonte.h);
    const cw = Math.max(50, Math.round(fonte.w * f)), ch = Math.max(50, Math.round(fonte.h * f));
    const pagina = { chave: item.vista ? item.vista.chave : item.chave, rotulo: item.rotulo, cw, ch, fonte };
    let pronto;
    try { pronto = await redesenhar(pagina, 1); } catch (e) { if (S && meu === S.token && !(e && e.name === 'RenderingCancelledException')) aviso('Não consegui desenhar esta página.', true); return; }
    if (!pronto || !S || meu !== S.token) return;
    [$('lousaDoc'), $('lousaTinta'), $('lousaCaixa')].forEach((el) => { el.style.width = cw + 'px'; el.style.height = ch + 'px'; });
    S.pagina = pagina;
    aviso('');
    if (item.vista) { const b = $('lousaCongelar'); b.hidden = false; b.textContent = 'Voltar a girar o 360°'; }
    ajustar(); S.sujo = true;
  }
  function limparCanvas() { const t = $('lousaTinta'); t.getContext('2d').clearRect(0, 0, t.width, t.height); const d = $('lousaDoc'); d.getContext('2d').clearRect(0, 0, d.width, d.height); d.dataset.chave = ''; }

  // ---------- tinta ----------
  const riscosDaPagina = () => (S.pagina ? (S.tinta[S.pagina.chave] = S.tinta[S.pagina.chave] || []) : []);
  function tracar(ctx, r, W, H, alfa) {
    if (!r.pts.length) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = r.tool === 'marcador' ? '#ffd24a' : CORES[r.cor] || CORES.vermelho;
    ctx.globalAlpha = (r.tool === 'marcador' ? 0.38 : 1) * alfa;
    ctx.lineWidth = r.w * W;
    ctx.beginPath(); ctx.moveTo(r.pts[0].x * W, r.pts[0].y * H);
    r.pts.forEach((p) => ctx.lineTo(p.x * W + 0.01, p.y * H));
    ctx.stroke(); ctx.restore();
  }
  function quadro() {
    if (!S) return;
    requestAnimationFrame(quadro);
    const agora = performance.now();
    S.temp = S.temp.filter((r) => !r.fim || agora - r.fim < TEMP_ESPERA + TEMP_FADE);
    if (!S.sujo && !S.temp.length && !S.laser) return;
    S.sujo = false;
    const c = $('lousaTinta'), ctx = c.getContext('2d'); const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    riscosDaPagina().forEach((r) => tracar(ctx, r, W, H, 1));
    S.temp.forEach((r) => { const idade = r.fim ? agora - r.fim : 0; tracar(ctx, r, W, H, idade < TEMP_ESPERA ? 1 : Math.max(0, 1 - (idade - TEMP_ESPERA) / TEMP_FADE)); });
    if (S.laser) {
      const u = W * semZoom(1, S.zoom); // o ponteiro fica do mesmo tamanho NA TELA em qualquer zoom
      S.laser.rastro = S.laser.rastro.filter((p) => agora - p.t < 450);
      S.laser.rastro.forEach((p) => { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - (agora - p.t) / 450) * 0.5; ctx.fillStyle = '#ff4d4f'; ctx.beginPath(); ctx.arc(p.x * W, p.y * H, u * 0.006, 0, 7); ctx.fill(); ctx.restore(); });
      ctx.save(); ctx.fillStyle = '#ff4d4f'; ctx.beginPath(); ctx.arc(S.laser.x * W, S.laser.y * H, u * 0.0085, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(255,77,79,.35)'; ctx.lineWidth = u * 0.006; ctx.stroke(); ctx.restore();
      S.sujo = true;
    }
  }
  const pontoDoEvento = (e) => fracao(e.clientX, e.clientY, $('lousaTinta').getBoundingClientRect());
  function apagarEm(p) {
    const lista = riscosDaPagina();
    const resto = lista.filter((r) => !riscoPerto(r, p, 0.016));
    if (resto.length !== lista.length) { S.tinta[S.pagina.chave] = resto; S.sujo = true; }
  }
  function aoApertar(e) {
    if (!S || !S.pagina || e.target.closest('.lousa-aviso')) return;
    if (e.button > 1) return; // botão direito e outros: não riscam
    try { $('lousaPalco').setPointerCapture(e.pointerId); } catch (err) { /* sem captura: continua funcionando dentro do palco */ } S.apertado = true;
    const p = pontoDoEvento(e);
    if (e.button === 1 || S.ferr === 'mao') { e.preventDefault(); S.pan = { x: e.clientX, y: e.clientY, tx: S.tx, ty: S.ty }; $('lousaPalco').classList.add('arrastando'); S.laser = null; S.sujo = true; return; } // botão do MEIO (ou a mão): arrasta a página
    if (S.ferr === 'caneta' || S.ferr === 'marcador' || S.ferr === 'temp') {
      S.atual = { tool: S.ferr, cor: S.cor, w: LARGURA[S.ferr], pts: [p] };
      if (S.ferr === 'temp') S.temp.push(S.atual); else riscosDaPagina().push(S.atual);
      S.sujo = true;
    } else if (S.ferr === 'borracha') apagarEm(p);
    else if (S.ferr === 'ponteiro') {
      S.laser = { x: p.x, y: p.y, rastro: [] };
      S.atual = { tool: 'temp', cor: S.cor, w: semZoom(LARGURA.temp, S.zoom), pts: [p] }; // arrastar com o ponteiro risca um traço que some sozinho
      S.temp.push(S.atual);
    }
  }
  function aoMover(e) {
    if (!S || !S.pagina) return;
    const p = pontoDoEvento(e);
    if (S.apertado && S.pan) { S.tx = S.pan.tx + (e.clientX - S.pan.x); S.ty = S.pan.ty + (e.clientY - S.pan.y); aplicarTransformacao(); return; }
    if (S.ferr === 'ponteiro') {
      const dentro = p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
      if (!dentro) { S.laser = null; S.sujo = true; return; }
      if (!S.laser) S.laser = { x: p.x, y: p.y, rastro: [] };
      S.laser.rastro.push({ x: S.laser.x, y: S.laser.y, t: performance.now() }); S.laser.x = p.x; S.laser.y = p.y;
      if (S.apertado && S.atual) S.atual.pts.push(p); // traço temporário do ponteiro
      return;
    }
    if (!S.apertado) return;
    if (S.atual) { S.atual.pts.push(p); S.sujo = true; }
    else if (S.ferr === 'borracha') apagarEm(p);
  }
  function aoSoltar() {
    if (!S) return;
    S.apertado = false; S.pan = null; $('lousaPalco').classList.remove('arrastando');
    if (S.atual && S.atual.tool === 'temp') S.atual.fim = performance.now();
    S.atual = null;
  }
  function aoRolar(e) {
    if (!S || !S.pagina) return;
    e.preventDefault();
    const r = $('lousaPalco').getBoundingClientRect();
    const v = zoomEm({ zoom: S.zoom, tx: S.tx, ty: S.ty }, e.clientX - r.left, e.clientY - r.top, S.zoom * Math.pow(1.0018, -e.deltaY));
    S.zoom = v.zoom; S.tx = v.tx; S.ty = v.ty; aplicarTransformacao(); S.sujo = true; afinarDepois();
  }
  function zoomBotao(fator) { if (S.v360) { S.v360.v.setHfov(S.v360.v.getHfov() / fator); return; } const r = $('lousaPalco').getBoundingClientRect(); const v = zoomEm({ zoom: S.zoom, tx: S.tx, ty: S.ty }, r.width / 2, r.height / 2, S.zoom * fator); S.zoom = v.zoom; S.tx = v.tx; S.ty = v.ty; aplicarTransformacao(); S.sujo = true; afinarDepois(); }
  // a coluna muda a largura do palco: a página é ajustada de novo
  function alternarMiniaturas() { $('lousa').classList.toggle('sem-miniaturas'); setTimeout(() => { if (S && S.pagina) mostrar(S.idx); else if (S && S.v360) S.v360.v.resize(); }, 60); }
  function escolherFerramenta(f) {
    S.ferr = f; S.laser = null; S.sujo = true;
    document.querySelectorAll('#lousaFerr [data-ferr]').forEach((b) => b.classList.toggle('ativa', b.dataset.ferr === f));
    $('lousaPalco').dataset.ferr = f;
    if (f !== 'ponteiro') $('lousaLaser360').hidden = true;
    if (S.v360 && (f === 'caneta' || f === 'marcador')) congelar360(); // quem pega a caneta quer riscar
  }
  function escolherCor(c) {
    S.cor = c; document.querySelectorAll('#lousaFerr [data-cor]').forEach((b) => b.classList.toggle('ativa', b.dataset.cor === c));
    if (S.ferr === 'borracha' || S.ferr === 'mao') escolherFerramenta('caneta'); // o ponteiro usa a cor escolhida no traço temporário
  }

  // ---------- print, anotações, ata ----------
  function mostrarFlash(texto) { const f = $('lousaFlash'); f.textContent = texto; f.hidden = false; clearTimeout(S.tFlash); S.tFlash = setTimeout(() => { f.hidden = true; }, 2200); }
  async function tirarPrint() {
    if (!S.pagina && !S.v360) { mostrarFlash('Espere a página carregar para tirar o print.'); return; }
    if (S.prints.length >= LIMITE_PRINTS) { mostrarFlash(`Limite de ${LIMITE_PRINTS} prints por reunião.`); return; }
    // O print é desenhado a partir do ORIGINAL (não do que está na tela, que muda com o zoom e o tamanho da janela).
    const sessao = S;
    let pagina = S.pagina;
    if (!pagina) { try { pagina = { rotulo: S.v360.rotulo, fonte: await capturar360() }; } catch (e) { mostrarFlash('Não consegui fazer o print desta vista.'); return; } if (S !== sessao) return; }
    const fonte = pagina.fonte;
    const riscos = riscosDaPagina().slice();
    let f = PRINT_LADO / Math.max(fonte.w, fonte.h);
    if (fonte.tipo === 'bitmap') f = Math.min(1, f);
    const W = Math.round(fonte.w * f), H = Math.round(fonte.h * f);
    let imagem;
    try {
      const d = await desenharPagina(fonte, W, H);
      if (d.tarefa) await d.tarefa.promise;
      const ctx = d.canvas.getContext('2d');
      riscos.forEach((r) => tracar(ctx, r, W, H, 1)); // só os riscos que ficam (o ponteiro e o rabisco temporário não entram)
      imagem = d.canvas.toDataURL('image/jpeg', 0.84);
    } catch (e) { if (S === sessao) mostrarFlash('Não consegui fazer o print desta imagem.'); return; }
    if (S !== sessao) return;
    S.prints.push({ rotulo: pagina.rotulo, imagem });
    desenharPrints();
    mostrarFlash(`Print guardado (${S.prints.length}). Vai junto da ata.`);
  }
  function desenharPrints() {
    $('lousaPrintN').textContent = String(S.prints.length);
    $('lousaPrints').innerHTML = S.prints.map((p, i) => `<div class="lousa-print" title="${esc(p.rotulo)}"><img src="${p.imagem}" alt="${esc(p.rotulo)}"><button type="button" data-rm-print="${i}" aria-label="Remover o print">×</button></div>`).join('');
  }
  function inserirNota(tipo) {
    const t = $('lousaTexto'); const d = new Date();
    const prefixo = tipo === 'hora' ? `[${dois(d.getHours())}:${dois(d.getMinutes())}] ` : (tipo === 'decisao' ? 'DECISÃO: ' : 'PENDÊNCIA: ');
    t.value += (t.value && !t.value.endsWith('\n') ? '\n' : '') + prefixo;
    t.focus(); t.dispatchEvent(new Event('input'));
  }
  const chaveRascunho = () => `renderia_lousa_${S.opcoes.link}`;
  function guardarRascunho() { try { localStorage.setItem(chaveRascunho(), JSON.stringify({ notas: $('lousaTexto').value, inicio: S.inicio.toISOString(), em: Date.now() })); } catch (e) { /* sem armazenamento: tudo bem */ } }
  function lerRascunho() { try { const r = JSON.parse(localStorage.getItem(chaveRascunho()) || 'null'); return r && Date.now() - r.em < 12 * 3600 * 1000 ? r : null; } catch (e) { return null; } }
  function limparRascunho() { try { localStorage.removeItem(chaveRascunho()); } catch (e) { /* ok */ } }
  const temConteudo = () => !!(S.prints.length || $('lousaTexto').value.trim());

  function dialogo(html, ligar) { const d = $('lousaDialogo'); $('lousaDialogoCaixa').innerHTML = html; d.hidden = false; if (ligar) ligar(); }
  function fecharDialogo() { $('lousaDialogo').hidden = true; }
  function pedirSair() {
    if (!S) return;
    if (!temConteudo()) { fechar(); return; }
    dialogo(`<p>Sair sem salvar a reunião? As anotações e os prints desta reunião serão perdidos.</p><div class="lousa-dialogo-acoes"><button type="button" class="lousa-btn lousa-btn-texto" id="dlgVoltar">Voltar à reunião</button><button type="button" class="lousa-btn lousa-btn-texto perigo" id="dlgSair">Sair sem salvar</button></div>`, () => {
      $('dlgVoltar').onclick = fecharDialogo; $('dlgSair').onclick = () => { fecharDialogo(); limparRascunho(); fechar(); };
    });
  }
  function pedirEncerrar() {
    if (!temConteudo()) { dialogo(`<p>Nada para salvar ainda: escreva uma anotação ou tire um print.</p><div class="lousa-dialogo-acoes"><button type="button" class="lousa-btn lousa-btn-texto" id="dlgOk">Entendi</button></div>`, () => { $('dlgOk').onclick = fecharDialogo; }); return; }
    const notas = $('lousaTexto').value;
    dialogo(`<p>Salvar a reunião? Ficam guardados as anotações${S.prints.length ? ` e ${S.prints.length} print${S.prints.length === 1 ? '' : 's'}` : ''}, só para o escritório (o cliente não vê).</p><div class="lousa-dialogo-acoes"><button type="button" class="lousa-btn lousa-btn-texto" id="dlgVoltar">Voltar</button><button type="button" class="lousa-btn lousa-btn-texto principal" id="dlgSalvar">Salvar reunião</button></div><div class="lousa-dialogo-erro" id="dlgErro" hidden></div>`, () => {
      $('dlgVoltar').onclick = fecharDialogo;
      $('dlgSalvar').onclick = () => salvarAta(notas);
    });
  }
  async function salvarAta(notas) {
    const botao = $('dlgSalvar'); botao.disabled = true; botao.textContent = 'Salvando…'; $('dlgErro').hidden = true;
    const fim = new Date();
    const corpo = { titulo: `Reunião - ${S.opcoes.projeto}`, apresentado: S.opcoes.apresentado || '', notas, iniciouEm: S.inicio.toISOString(), encerrouEm: fim.toISOString(), prints: S.prints.map((p) => ({ rotulo: p.rotulo, imagem: p.imagem })) };
    try {
      const r = await fetch(`/api/cliente/${S.opcoes.link}/reunioes`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cliente-token': S.opcoes.token() }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não consegui salvar a reunião.');
      limparRascunho();
      const texto = textoDaAta({ projeto: S.opcoes.projeto, notas, quando: fim });
      dialogo(`<p><b>Reunião salva.</b> Ela já está na aba <b>Reuniões</b> do projeto, no app. Só o escritório vê.</p><div class="lousa-dialogo-acoes"><button type="button" class="lousa-btn lousa-btn-texto" id="dlgCopiar">Copiar texto (WhatsApp)</button><button type="button" class="lousa-btn lousa-btn-texto principal" id="dlgFechar">Fechar a apresentação</button></div>`, () => {
        $('dlgCopiar').onclick = async () => { try { await navigator.clipboard.writeText(texto); $('dlgCopiar').textContent = 'Copiado'; } catch (e) { $('dlgCopiar').textContent = 'Não consegui copiar'; } };
        $('dlgFechar').onclick = () => { fecharDialogo(); fechar(); };
      });
    } catch (e) {
      botao.disabled = false; botao.textContent = 'Tentar de novo';
      const err = $('dlgErro'); err.textContent = (e && e.message) || 'Erro ao salvar. Confira a internet e tente de novo.'; err.hidden = false;
    }
  }

  // ---------- abrir / fechar ----------
  function abrir(opcoes) {
    montar();
    const itens = (opcoes.itens || []).map((i) => Object.assign({}, i));
    if (!itens.length) { avisar('Não há nada para apresentar aqui ainda.'); return; }
    S = { opcoes, itens, idx: 0, token: 0, vezDoDesenho: 0,tinta: {}, temp: [], laser: null, prints: [], ferr: 'ponteiro', cor: 'vermelho', zoom: 1, tx: 0, ty: 0, pagina: null, inicio: new Date(), sujo: true, apertado: false };
    const rasc = lerRascunho();
    $('lousaTexto').value = rasc ? rasc.notas : '';
    if (rasc && rasc.inicio) S.inicio = new Date(rasc.inicio);
    $('lousaLogo').hidden = !opcoes.logoUrl; if (opcoes.logoUrl) $('lousaLogo').src = opcoes.logoUrl;
    desenharPrints(); fecharDialogo(); aviso('');
    const lousa = $('lousa'); lousa.classList.toggle('sem-miniaturas', window.innerWidth < 760); lousa.hidden = false; document.body.classList.add('lousa-aberta');
    desenharMiniaturas();
    escolherFerramenta('ponteiro'); escolherCor('vermelho'); // começa no ponteiro (o lápis é escolha de quem quer deixar o traço)
    S.relogio = setInterval(() => { $('lousaTempo').textContent = duracao(Math.floor((Date.now() - S.inicio.getTime()) / 1000)); }, 1000);
    $('lousaTempo').textContent = duracao(Math.floor((Date.now() - S.inicio.getTime()) / 1000));
    requestAnimationFrame(() => { mostrar(0); quadro(); });
    if (rasc && rasc.notas) mostrarFlash('Anotações da reunião anterior recuperadas.');
  }
  function fechar() {
    if (!S) return;
    clearInterval(S.relogio); clearTimeout(S.tAfinar); S.token++;
    if (S.olheiro) S.olheiro.disconnect();
    fechar360();
    $('lousaMinis').innerHTML = '';
    $('lousa').hidden = true; document.body.classList.remove('lousa-aberta');
    const dep = S.opcoes.aoFechar; S = null;
    if (dep) dep();
  }

  function ligarEventos() {
    const palco = $('lousaPalco');
    palco.addEventListener('pointermove', moverLaser360);
    palco.addEventListener('pointerleave', () => { $('lousaLaser360').hidden = true; });
    $('lousaCongelar').addEventListener('pointerdown', (e) => e.stopPropagation());
    $('lousaCongelar').addEventListener('click', () => { if (!S) return; if (S.v360) congelar360(); else descongelar360(); });
    $('lousaPlanta').addEventListener('pointerdown', (e) => e.stopPropagation()); // senão o palco captura o ponteiro e o clique não chega
    $('lousaPlanta').addEventListener('pointermove', (e) => { e.stopPropagation(); $('lousaLaser360').hidden = true; });
    $('lousaPlanta').addEventListener('click', () => { if (!S) return; const i = indiceDaPlanta(S.itens, S.idx); if (i >= 0) mostrar(i); });
    palco.addEventListener('pointerdown', aoApertar);
    palco.addEventListener('pointermove', aoMover);
    palco.addEventListener('pointerup', aoSoltar); palco.addEventListener('pointercancel', aoSoltar);
    palco.addEventListener('pointerleave', () => { if (S && S.ferr === 'ponteiro') { S.laser = null; S.sujo = true; } });
    palco.addEventListener('wheel', aoRolar, { passive: false });
    palco.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // sem o círculo de rolagem automática do botão do meio
    palco.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    palco.addEventListener('contextmenu', (e) => e.preventDefault());
    $('lousaFerr').addEventListener('click', (e) => { const f = e.target.closest('[data-ferr]'); if (f) escolherFerramenta(f.dataset.ferr); const c = e.target.closest('[data-cor]'); if (c) escolherCor(c.dataset.cor); });
    $('lousaDesfazer').addEventListener('click', () => { if (S && S.pagina) { riscosDaPagina().pop(); S.sujo = true; } });
    $('lousaLimpar').addEventListener('click', () => { if (S && S.pagina) { S.tinta[S.pagina.chave] = []; S.temp = []; S.sujo = true; } });
    $('lousaAnt').addEventListener('click', () => mostrar(S.idx - 1));
    $('lousaProx').addEventListener('click', () => mostrar(S.idx + 1));
    $('lousaMais').addEventListener('click', () => zoomBotao(1.25));
    $('lousaMenos').addEventListener('click', () => zoomBotao(0.8));
    $('lousaAjustar').addEventListener('click', ajustar);
    $('lousaPrint').addEventListener('click', tirarPrint);
    $('lousaNotasBtn').addEventListener('click', () => { $('lousa').classList.toggle('sem-notas'); setTimeout(() => { if (S && S.pagina) mostrar(S.idx); }, 60); });
    $('lousaMinisBtn').addEventListener('click', alternarMiniaturas);
    $('lousaMinis').addEventListener('click', (e) => { const b = e.target.closest('[data-ir]'); if (b && S && Number(b.dataset.ir) !== S.idx) mostrar(Number(b.dataset.ir)); });
    $('lousaMinis').addEventListener('error', (e) => { if (e.target.tagName === 'IMG') aoFalharMiniatura(e.target); }, true); // erro de imagem não sobe: ouve na descida
    $('lousaEncerrar').addEventListener('click', pedirEncerrar);
    $('lousaSair').addEventListener('click', pedirSair);
    $('lousaNotas').addEventListener('click', (e) => { const b = e.target.closest('[data-ins]'); if (b) inserirNota(b.dataset.ins); const rm = e.target.closest('[data-rm-print]'); if (rm) { S.prints.splice(Number(rm.dataset.rmPrint), 1); desenharPrints(); } });
    let tRasc = null;
    $('lousaTexto').addEventListener('input', () => { clearTimeout(tRasc); tRasc = setTimeout(() => { if (S) guardarRascunho(); }, 500); });
    window.addEventListener('resize', () => { if (S && S.pagina) mostrar(S.idx); });
    document.addEventListener('keydown', (e) => {
      if (!S || $('lousa').hidden) return;
      const digitando = /^(textarea|input)$/i.test((e.target && e.target.tagName) || '');
      if (e.key === 'Escape') { if (!$('lousaDialogo').hidden) fecharDialogo(); else if (digitando) e.target.blur(); else pedirSair(); e.preventDefault(); return; }
      if (digitando || !$('lousaDialogo').hidden) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { $('lousaDesfazer').click(); e.preventDefault(); return; }
      const mapa = { p: 'ponteiro', c: 'caneta', g: 'marcador', b: 'borracha', h: 'mao' };
      if (mapa[k]) escolherFerramenta(mapa[k]);
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') mostrar(S.idx + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') mostrar(S.idx - 1);
      else if (k === '+' || k === '=') zoomBotao(1.25);
      else if (k === '-') zoomBotao(0.8);
      else if (k === '0') ajustar();
      else if (k === 'm') alternarMiniaturas();
    });
  }

  raiz.Apresentar = Object.assign({ abrir, fechar, aberta: () => !!S }, api);
})(typeof window !== 'undefined' ? window : globalThis);
