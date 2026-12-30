// Efeitos visuais (Configurações): a marca data-efeitos="leve" ou "vidro" na página liga o que está no efeitos.css; sem a marca nada
// muda e nada roda. Aqui só fica o que o CSS não faz: a "folha de vidro" atrás das janelas e a lente que entorta o fundo na borda.
// A folha é uma peça separada, atrás da janela: um filtro na própria janela mudaria o lugar do que é position:fixed dentro dela
// (o item que se arrasta, os menus). CÓPIA IDÊNTICA no programa (renderer/) e no site (assets/js/), usada em Tarefas e Financeiro.
window.Efeitos = (function () {
  'use strict';
  const MODOS = ['leve', 'vidro'];
  const JANELAS = '.seletor-comparacao:not(.hidden) > .painel, .veu > .caixa, .veu > .jan';
  const SOLTOS = '.dlg-app-fundo > .dlg-app, .toast.show, .avisoT, #aviso > *, .fab-projeto, .not-fab';
  const ABERTAS = '.veu > .caixa, .veu > .jan, .gaveta';
  const raiz = document.documentElement;
  // telas que se redesenham inteiras (as do servidor) precisam de vigia no conteúdo todo; as do programa, só nas janelas
  const tudo = !!(document.currentScript && document.currentScript.dataset.tudo);
  const vivos = new Map(); // janela -> { folha, filtro, tamanho }
  const mapas = new Map(); // "largura x altura x raio" -> desenho da lente
  let caixaFiltros = null, contador = 0, haviaAberta = false, ligado = false;

  // Cada ponto diz para onde empurrar o fundo: nada no meio, cada vez mais perto da borda. Desenhado pela metade (é tudo gradual).
  const bordaDe = (w, h) => Math.min(22, Math.min(w, h) * 0.32);
  function mapa(w, h, raio) {
    const chave = `${w}x${h}x${raio}`;
    if (mapas.has(chave)) return mapas.get(chave);
    const BORDA = bordaDe(w, h), lw = Math.max(1, Math.round(w / 2)), lh = Math.max(1, Math.round(h / 2));
    const tela = document.createElement('canvas'); tela.width = lw; tela.height = lh;
    const c = tela.getContext('2d'), img = c.createImageData(lw, lh), px = img.data;
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const cx = (x + 0.5) * w / lw - w / 2, cy = (y + 0.5) * h / lh - h / 2;
      const qx = Math.abs(cx) - w / 2 + raio, qy = Math.abs(cy) - h / 2 + raio;
      const fora = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)), dentro = raio - fora - Math.min(Math.max(qx, qy), 0);
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { nx = qx / (fora || 1); ny = qy / (fora || 1); } else if (qx > qy) nx = 1; else ny = 1;
      const f = dentro < BORDA ? (1 - Math.max(dentro, 0) / BORDA) ** 2 : 0, i = (y * lw + x) * 4;
      px[i] = 128 - Math.sign(cx) * nx * f * 127; px[i + 1] = 128 - Math.sign(cy) * ny * f * 127; px[i + 2] = 128; px[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    if (mapas.size > 30) mapas.clear();
    mapas.set(chave, tela.toDataURL());
    return mapas.get(chave);
  }

  function filtroDaLente(v, w, h, raio) {
    const SVG = 'http://www.w3.org/2000/svg';
    if (!caixaFiltros) {
      caixaFiltros = document.createElementNS(SVG, 'svg');
      caixaFiltros.setAttribute('width', 0); caixaFiltros.setAttribute('height', 0); caixaFiltros.setAttribute('aria-hidden', 'true');
      caixaFiltros.style.cssText = 'position:absolute;pointer-events:none';
      raiz.appendChild(caixaFiltros); // fora do body: quem redesenha a tela não leva os filtros junto
    }
    if (!v.filtro) { v.filtro = document.createElementNS(SVG, 'filter'); v.filtro.id = 'efLente' + (++contador); caixaFiltros.appendChild(v.filtro); }
    const medidas = { x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' };
    for (const k of Object.keys(medidas)) v.filtro.setAttribute(k, medidas[k]);
    const pequena = Math.min(w, h) < 70;
    v.filtro.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="${pequena ? 2 : 5}" result="b"/><feImage href="${mapa(w, h, raio)}" x="0" y="0" width="${w}" height="${h}" result="m" preserveAspectRatio="none"/><feDisplacementMap in="b" in2="m" scale="${pequena ? 34 : 70}" xChannelSelector="R" yChannelSelector="G"/>`;
    return `url(#${v.filtro.id}) saturate(1.5)`;
  }

  // A luz dos botões segue o mouse: só grava onde ele está dentro da peça (quem pinta é o CSS).
  const COM_LUZ = '.btn, .chip, .chip-mini, button';
  function seguirMouse(e) {
    const el = e.target.closest && e.target.closest(COM_LUZ);
    if (el) {
      const b = el.getBoundingClientRect();
      el.style.setProperty('--luz-x', Math.round(e.clientX - b.left) + 'px'); el.style.setProperty('--luz-y', Math.round(e.clientY - b.top) + 'px');
    }
  }

  function soltar(alvo) {
    const v = vivos.get(alvo);
    if (!v) return;
    olho.unobserve(alvo);
    if (v.folha) v.folha.remove(); else alvo.style.backdropFilter = '';
    if (v.filtro) v.filtro.remove();
    vivos.delete(alvo);
  }

  function vestir(alvo, comFolha) {
    let v = vivos.get(alvo);
    if (!v) { v = { folha: null, filtro: null, tamanho: '' }; vivos.set(alvo, v); olho.observe(alvo, { box: 'border-box' }); }
    if (comFolha && (!v.folha || v.folha.parentNode !== alvo.parentNode)) {
      v.folha = v.folha || document.createElement('i');
      v.folha.className = 'ef-folha' + (alvo.classList.contains('ef-entrou') ? ' ef-entrou' : ''); v.folha.setAttribute('aria-hidden', 'true');
      alvo.parentNode.appendChild(v.folha); // depois da janela: há código que conta com ela ser a primeira
    }
    const w = alvo.offsetWidth, h = alvo.offsetHeight, modo = raiz.dataset.efeitos;
    const tamanho = [modo, w, h, alvo.offsetLeft, alvo.offsetTop].join(' ');
    if (!w || !h || tamanho === v.tamanho) return;
    v.tamanho = tamanho;
    const raio = Math.min(parseFloat(getComputedStyle(alvo).borderTopLeftRadius) || 0, w / 2, h / 2);
    if (v.folha) v.folha.style.cssText = `left:${alvo.offsetLeft}px;top:${alvo.offsetTop}px;width:${w}px;height:${h}px;border-radius:${raio}px`;
    (v.folha || alvo).style.backdropFilter = modo === 'vidro' ? filtroDaLente(v, w, h, raio) : '';
  }

  function arrumar() {
    if (!ligado) return;
    // nas telas que se redesenham, a janela só "entra" quando não havia nenhuma: senão cada clique dentro dela repetiria a entrada
    if (tudo) {
      const abertas = document.querySelectorAll(ABERTAS);
      if (abertas.length && !haviaAberta) abertas.forEach((e) => e.classList.add('ef-entrou'));
      haviaAberta = abertas.length > 0;
    }
    const janelas = new Set(document.querySelectorAll(JANELAS)), soltos = new Set(document.querySelectorAll(SOLTOS));
    for (const alvo of [...vivos.keys()]) if (!janelas.has(alvo) && !soltos.has(alvo)) soltar(alvo);
    janelas.forEach((e) => vestir(e, true)); soltos.forEach((e) => vestir(e, false));
  }

  // Efeito é enfeite: um erro aqui desliga o enfeite, nunca a tela.
  const comCuidado = (fn) => () => { try { fn(); } catch (e) { console.error('Efeitos:', e); parar(); } };
  const olho = new ResizeObserver(comCuidado(arrumar));
  const vigia = new MutationObserver(comCuidado(arrumar));

  function parar() {
    ligado = false; vigia.disconnect(); document.removeEventListener('pointermove', seguirMouse);
    document.querySelectorAll('[style*="--luz-"]').forEach((e) => { e.style.removeProperty('--luz-x'); e.style.removeProperty('--luz-y'); });
    [...vivos.keys()].forEach(soltar);
    if (caixaFiltros) { caixaFiltros.remove(); caixaFiltros = null; }
    mapas.clear();
  }
  function aplicar() {
    const quer = MODOS.includes(raiz.dataset.efeitos);
    if (!quer) { if (ligado) parar(); return; }
    if (!ligado) {
      ligado = true; haviaAberta = !!document.querySelector(ABERTAS);
      document.addEventListener('pointermove', seguirMouse, { passive: true });
      vigia.observe(document.body, { childList: true, subtree: tudo });
      if (!tudo) document.querySelectorAll('.seletor-comparacao, .toast').forEach((e) => vigia.observe(e, { attributes: true, attributeFilter: ['class'] }));
    }
    arrumar();
  }
  new MutationObserver(comCuidado(aplicar)).observe(raiz, { attributes: true, attributeFilter: ['data-efeitos'] });
  window.addEventListener('resize', comCuidado(arrumar)); // a janela do programa mudou: a de dentro continua do mesmo tamanho, em outro lugar
  comCuidado(aplicar)();

  return {
    MODOS,
    normalizar: (m) => (MODOS.includes(m) ? m : ''),
    definir(m) { if (MODOS.includes(m)) raiz.dataset.efeitos = m; else delete raiz.dataset.efeitos; }
  };
})();
