// revisoes.js -- COMPARAR as versões de uma imagem. Foto fixa: as duas sobrepostas com uma barra que o cliente arrasta
// (à esquerda a anterior, à direita a atual). Foto 360°: botões que trocam a versão na mesma cena (a barra não faz sentido).
(function () {
  'use strict';
  const rotulo = (n) => 'REV.' + String(n || 1).padStart(2, '0');
  let caixa = null, panorama = null;

  function fechar() {
    if (panorama) { panorama.destroy(); panorama = null; }
    if (caixa) { caixa.remove(); caixa = null; }
    document.removeEventListener('keydown', aoTeclar, true);
  }
  function aoTeclar(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); fechar(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation(); // as setas movem a barra, não trocam a foto de trás
  }

  function el(tag, classe, texto) {
    const x = document.createElement(tag);
    if (classe) x.className = classe;
    if (texto) x.textContent = texto;
    return x;
  }

  function abrir(foto) {
    const versoes = (foto && foto.versoes) || [];
    if (!versoes.length) return;
    fechar();
    const atual = { numero: foto.revisao, url: foto.url };
    let anterior = versoes[versoes.length - 1];
    const eh360 = foto.tipo === '360';
    let vendo = atual; // só no 360

    caixa = el('div', 'comparar-versoes');
    const topo = el('div', 'cv-topo');
    const chips = el('div', 'cv-chips');
    const sair = el('button', 'cv-fechar', '✕ Fechar');
    sair.type = 'button';
    sair.addEventListener('click', fechar);
    topo.append(chips, sair);
    const palco = el('div', 'cv-palco');
    caixa.append(topo, palco);
    document.body.appendChild(caixa);
    document.addEventListener('keydown', aoTeclar, true);

    function chip(texto, ativo, aoClicar) {
      const b = el('button', 'cv-chip' + (ativo ? ' ativo' : ''), texto);
      b.type = 'button';
      b.addEventListener('click', aoClicar);
      return b;
    }

    function desenhar() {
      chips.textContent = '';
      palco.textContent = '';
      if (panorama) { panorama.destroy(); panorama = null; }
      if (eh360) {
        [...versoes, atual].forEach((v) => chips.append(chip(rotulo(v.numero) + (v === atual ? ' (atual)' : ''), v === vendo, () => { vendo = v; desenhar(); })));
        const alvo = el('div', 'cv-panorama');
        palco.append(alvo);
        panorama = window.pannellum.viewer(alvo, { type: 'equirectangular', panorama: vendo.url, autoLoad: true, hfov: 120, minHfov: 30, maxHfov: 140, mouseZoom: true, showFullscreenCtrl: false, compass: false });
        return;
      }
      chips.append(el('span', 'cv-dica', versoes.length > 1 ? 'Comparar a atual com:' : 'Arraste a barra para comparar'));
      if (versoes.length > 1) versoes.forEach((v) => chips.append(chip(rotulo(v.numero), v === anterior, () => { anterior = v; desenhar(); })));
      const quadro = el('div', 'cv-quadro');
      const antes = el('img', 'cv-img'), depois = el('img', 'cv-img cv-depois'), linha = el('div', 'cv-linha');
      antes.src = anterior.url; antes.alt = rotulo(anterior.numero); antes.draggable = false;
      depois.src = atual.url; depois.alt = rotulo(atual.numero); depois.draggable = false;
      const barra = el('input', 'cv-barra');
      barra.type = 'range'; barra.min = '0'; barra.max = '100'; barra.value = '50';
      barra.setAttribute('aria-label', 'Comparar a versão anterior com a atual');
      const mover = () => { depois.style.clipPath = `inset(0 0 0 ${barra.value}%)`; linha.style.left = barra.value + '%'; };
      barra.addEventListener('input', mover);
      quadro.append(antes, depois, linha, el('span', 'cv-selo esq', rotulo(anterior.numero) + ' · antes'), el('span', 'cv-selo dir', rotulo(atual.numero) + ' · atual'), barra);
      palco.append(quadro);
      mover();
    }
    desenhar();
  }

  window.RevisoesFoto = { rotulo, abrir, fechar };
})();
