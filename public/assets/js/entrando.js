// Quem vai entrar direto não deve ver a tela de login piscar (nem o navegador preenchendo a senha)
// enquanto o projeto carrega. Roda no <head>, antes de a página aparecer; a classe sai quando a entrada termina (ou falha).
(function () {
  var raiz = document.documentElement;
  var p = new URLSearchParams(location.search);
  // Pasta do cliente e orçamentos: o login só aparece depois de saber que ele é mesmo preciso (link sem login também entra direto).
  var tem = true;
  if (/dashboard/.test(location.pathname)) {
    try { tem = !!localStorage.getItem('renderia_dash_token_' + p.get('c')); } catch (e) { tem = false; }
  }
  if (tem) raiz.classList.add('entrando');
  window.fimDaEntrada = function () { raiz.classList.remove('entrando'); };
  setTimeout(window.fimDaEntrada, 20000); // rede muito lenta: não deixa a tela vazia para sempre
})();
