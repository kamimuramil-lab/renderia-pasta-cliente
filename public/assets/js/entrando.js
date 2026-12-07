// Quem já está com a sessão guardada neste aparelho não deve ver a tela de login piscar (nem o navegador preenchendo a senha)
// enquanto o projeto carrega. Roda no <head>, antes de a página aparecer; a classe sai quando a entrada termina (ou falha).
(function () {
  var raiz = document.documentElement;
  var p = new URLSearchParams(location.search);
  var chave = /dashboard/.test(location.pathname)
    ? 'renderia_dash_token_' + p.get('c')
    : (p.get('e') === '1' ? 'renderia_escritorio_' : 'renderia_cliente_token_') + p.get('g');
  var tem = false;
  try { tem = !!(localStorage.getItem(chave) || sessionStorage.getItem(chave)); } catch (e) { tem = false; }
  if (tem) raiz.classList.add('entrando');
  window.fimDaEntrada = function () { raiz.classList.remove('entrando'); };
  setTimeout(window.fimDaEntrada, 20000); // rede muito lenta: não deixa a tela vazia para sempre
})();
