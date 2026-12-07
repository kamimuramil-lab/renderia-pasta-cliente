// revisoes.js -- as VERSÕES de uma imagem: um botão por versão, a imagem parada, e um aviso quando se está numa versão
// anterior (com o atalho para a atual). Foto 360° mantém o ângulo ao trocar. CÓPIA IDÊNTICA no site e no programa.
(function () {
  'use strict';
  const rotulo = (n) => 'REV.' + String(n || 1).padStart(2, '0');
  const numero = (n) => String(n || 1).padStart(2, '0');
  let caixa = null, panorama = null;

  function fechar() {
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
    const atual = { numero: foto.revisao, url: foto.url };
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

    function desenhar() {
      const olhar = panorama ? { yaw: panorama.getYaw(), pitch: panorama.getPitch(), hfov: panorama.getHfov() } : { hfov: 120 };
      if (panorama) { panorama.destroy(); panorama = null; }
      chips.textContent = '';
      palco.textContent = '';
      todas.forEach((v) => chips.append(botao('cv-chip' + (v === vendo ? ' ativo' : ''), 'Versão ' + numero(v.numero) + (v === atual ? ' (atual)' : ''), () => { vendo = v; desenhar(); })));
      if (foto.tipo === '360') {
        const alvo = el('div', 'cv-panorama');
        palco.append(alvo);
        panorama = window.pannellum.viewer(alvo, Object.assign({ type: 'equirectangular', panorama: vendo.url, autoLoad: true, minHfov: 30, maxHfov: 140, mouseZoom: true, showFullscreenCtrl: false, compass: false }, olhar));
      } else {
        const img = el('img', 'cv-img');
        img.src = vendo.url; img.alt = 'Versão ' + numero(vendo.numero); img.draggable = false;
        palco.append(img);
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
