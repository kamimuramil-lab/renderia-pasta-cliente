// revisoes.js -- as VERSÕES de uma imagem: um botão por versão, a imagem parada, e um aviso quando se está numa versão
// anterior (com o atalho para a atual). Cada versão mostra as ANOTAÇÕES DELA (os pontos marcados naquela imagem).
// Foto 360° mantém o ângulo ao trocar. CÓPIA IDÊNTICA no site e no programa.
(function () {
  'use strict';
  const rotulo = (n) => 'REV.' + String(n || 1).padStart(2, '0');
  const numero = (n) => String(n || 1).padStart(2, '0');
  let caixa = null, panorama = null, observador = null;

  function fechar() {
    if (observador) { observador.disconnect(); observador = null; }
    if (panorama) { panorama.destroy(); panorama = null; }
    if (caixa) { caixa.remove(); caixa = null; }
    document.removeEventListener('keydown', aoTeclar, true);
  }
  function aoTeclar(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); fechar(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation(); // não troca a foto de trás
  }

  function el(tag, classe, texto) {
    const x = document.createElement(tag);
    if (classe) x.className = classe;
    if (texto) x.textContent = texto;
    return x;
  }
  function botao(classe, texto, aoClicar) {
    const b = el('button', classe, texto);
    b.type = 'button';
    b.addEventListener('click', aoClicar);
    return b;
  }

  // `aoApagar(numero, ehAtual)`: só o programa passa (o cliente não apaga versão).
  function abrir(foto, { aoApagar } = {}) {
    const versoes = (foto && foto.versoes) || [];
    if (!versoes.length) return;
    fechar();
    const atual = { numero: foto.revisao, url: foto.url, anotacoes: foto.anotacoes };
    const todas = [...versoes, atual];
    let vendo = atual;

    caixa = el('div', 'comparar-versoes');
    const topo = el('div', 'cv-topo');
    const chips = el('div', 'cv-chips');
    const direita = el('div', 'cv-chips');
    if (aoApagar) direita.append(botao('cv-chip', 'Apagar esta versão', () => aoApagar(vendo.numero, vendo === atual)));
    direita.append(botao('cv-fechar', '✕ Fechar', fechar));
    topo.append(chips, direita);
    const palco = el('div', 'cv-palco');
    caixa.append(topo, palco);
    document.body.appendChild(caixa);
    document.addEventListener('keydown', aoTeclar, true);

    const eh360 = foto.tipo === '360';
    const anotacoesDe = (v) => (window.AnotacoesComum ? (v.anotacoes || []) : []).filter((a) => (eh360 ? Number.isFinite(a.yaw) && Number.isFinite(a.pitch) : Number.isFinite(a.x) && Number.isFinite(a.y)));
    let balao = null;
    const fecharBalao = () => { if (balao) { balao.remove(); balao = null; } };
    function abrirBalao(a, n) {
      fecharBalao();
      balao = el('div', 'an-balao cv-balao');
      balao.innerHTML = window.AnotacoesComum.htmlBalao(a, n);
      balao.querySelector('.an-balao-fechar').addEventListener('click', fecharBalao);
      palco.append(balao);
    }
    // Foto fixa: os pontos são fração da IMAGEM, que aparece inteira e centralizada no palco (object-fit: contain).
    function porPinos(img, lista) {
      const camada = el('div', 'cv-pinos');
      camada.innerHTML = lista.map((a, i) => window.AnotacoesComum.htmlPino(a, i + 1, '')).join('');
      camada.querySelectorAll('.an-pino').forEach((p, i) => p.addEventListener('click', (e) => { e.stopPropagation(); abrirBalao(lista[i], i + 1); }));
      palco.append(camada);
      const posicionar = () => {
        const L = palco.clientWidth, A = palco.clientHeight;
        if (!img.naturalWidth || !L || !A) return;
        const escala = Math.min(L / img.naturalWidth, A / img.naturalHeight);
        const l = img.naturalWidth * escala, a = img.naturalHeight * escala;
        camada.querySelectorAll('.an-pino').forEach((p, i) => {
          p.style.left = ((L - l) / 2 + lista[i].x * l) + 'px';
          p.style.top = ((A - a) / 2 + lista[i].y * a) + 'px';
        });
        camada.style.visibility = 'visible';
      };
      img.addEventListener('load', posicionar);
      observador = new ResizeObserver(posicionar);
      observador.observe(palco);
    }

    function desenhar() {
      if (observador) { observador.disconnect(); observador = null; }
      balao = null;
      const olhar = panorama ? { yaw: panorama.getYaw(), pitch: panorama.getPitch(), hfov: panorama.getHfov() } : { hfov: 120 };
      if (panorama) { panorama.destroy(); panorama = null; }
      chips.textContent = '';
      palco.textContent = '';
      todas.forEach((v) => chips.append(botao('cv-chip' + (v === vendo ? ' ativo' : ''), 'Versão ' + numero(v.numero) + (v === atual ? ' (atual)' : ''), () => { vendo = v; desenhar(); })));
      const lista = anotacoesDe(vendo);
      if (eh360) {
        const alvo = el('div', 'cv-panorama');
        palco.append(alvo);
        panorama = window.pannellum.viewer(alvo, Object.assign({ type: 'equirectangular', panorama: vendo.url, autoLoad: true, minHfov: 30, maxHfov: 140, mouseZoom: true, showFullscreenCtrl: false, compass: false, hotSpots: lista.map((a, i) => ({ pitch: a.pitch, yaw: a.yaw, type: 'custom', cssClass: 'an-hotspot',
          createTooltipFunc: (div) => { div.innerHTML = window.AnotacoesComum.htmlPino(a, i + 1, '', 'an-pino-360'); },
          clickHandlerFunc: () => abrirBalao(a, i + 1) })) }, olhar));
      } else {
        const img = el('img', 'cv-img');
        img.src = vendo.url; img.alt = 'Versão ' + numero(vendo.numero); img.draggable = false;
        palco.append(img);
        if (lista.length) porPinos(img, lista);
      }
      if (vendo !== atual) {
        const aviso = el('div', 'cv-aviso');
        aviso.setAttribute('role', 'status');
        aviso.append(el('span', '', 'Versão anterior (' + numero(vendo.numero) + ')'), botao('cv-ir-atual', 'Ir para a atual', () => { vendo = atual; desenhar(); }));
        palco.append(aviso);
      }
    }
    desenhar();
  }

  window.RevisoesFoto = { rotulo, abrir, fechar };
})();
