// Tema das páginas do celular (notas, acompanhamento, obra, fotos): segue a MESMA escolha do dashboard e da Pasta do Cliente
// neste aparelho (renderia_tema_hub). Sem escolha (ex.: quem abre pelo link sem senha) segue o aparelho. Carregado no <head>.
(function () {
  function aplicar() {
    var t = null;
    try { t = localStorage.getItem('renderia_tema_hub'); } catch (e) { t = null; }
    if (t === 'claro' || t === 'escuro') document.documentElement.setAttribute('data-tema', t);
    else document.documentElement.removeAttribute('data-tema');
  }
  aplicar();
  window.addEventListener('pageshow', aplicar);
  window.addEventListener('storage', aplicar);
})();
