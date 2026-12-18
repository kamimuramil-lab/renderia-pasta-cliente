// Negrito, itálico e riscado nas notas, como no WhatsApp: *negrito*, _itálico_, ~riscado~ (ou Ctrl+B, Ctrl+I, Ctrl+Shift+X).
// O texto é guardado com os sinais. Parado, aparece formatado; clicou, volta a ser o campo de escrever.
// Arquivo IDÊNTICO no programa (renderer/) e na página do celular (pasta-cliente/public/assets/js/).
(function (raiz) {
  'use strict';
  const MARCAS = { '*': 'b', _: 'i', '~': 's' };
  // o sinal encosta na palavra e não fica no meio de outra (um nome_de_arquivo ou 2*3*4 continua como foi escrito)
  const RE = /(^|[\s([{"'*_~])([*_~])(?=\S)([^\n]*?\S)\2(?=$|[\s.,;:!?)\]}"'*_~])/g;
  const escapar = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const trocar = (t) => t.replace(RE, (tudo, antes, sinal, dentro) => `${antes}<${MARCAS[sinal]}>${trocar(dentro)}</${MARCAS[sinal]}>`);
  // endereços ficam de fora: o sublinhado de um link não é itálico
  const html = (texto) => escapar(texto).split(/(https?:\/\/\S+)/g).map((p, i) => (i % 2 ? p : trocar(p))).join('');
  const tem = (texto) => html(texto) !== escapar(texto);

  // Mostra o campo formatado quando ninguém está escrevendo nele
  function ver(campo) {
    let visao = campo.nextElementSibling;
    if (!visao || !visao.classList.contains('fmt-visao')) visao = null;
    if (campo.ownerDocument.activeElement === campo || !tem(campo.value)) {
      if (visao) visao.remove();
      campo.classList.remove('fmt-escondido');
      return;
    }
    if (!visao) {
      visao = campo.ownerDocument.createElement('div');
      visao.className = campo.className + ' fmt-visao';
      visao.tabIndex = 0;
      visao.title = 'Clique para editar';
      campo.after(visao);
    }
    visao.innerHTML = html(campo.value);
    campo.classList.add('fmt-escondido');
  }
  function editar(visao) {
    const campo = visao.previousElementSibling;
    if (!campo) return;
    visao.remove();
    campo.classList.remove('fmt-escondido');
    campo.style.height = 'auto'; campo.style.height = campo.scrollHeight + 'px';
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  }
  // Ctrl+B / Ctrl+I / Ctrl+Shift+X: põe ou tira o sinal em volta do que está selecionado
  function atalho(ev) {
    const campo = ev.target;
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || !campo || campo.tagName !== 'TEXTAREA') return;
    const tecla = String(ev.key).toLowerCase();
    const sinal = !ev.shiftKey && tecla === 'b' ? '*' : !ev.shiftKey && tecla === 'i' ? '_' : ev.shiftKey && tecla === 'x' ? '~' : '';
    if (!sinal) return;
    ev.preventDefault();
    let a = campo.selectionStart, b = campo.selectionEnd;
    const v = campo.value;
    while (b > a && /\s/.test(v[b - 1])) b--; // o sinal tem que encostar na palavra
    while (a < b && /\s/.test(v[a])) a++;
    if (v[a - 1] === sinal && v[b] === sinal) { campo.setRangeText(v.slice(a, b), a - 1, b + 1, 'select'); }
    else {
      campo.setRangeText(sinal + v.slice(a, b) + sinal, a, b, 'end');
      campo.setSelectionRange(a + 1, b + 1);
    }
    campo.dispatchEvent(new raiz.Event('input', { bubbles: true }));
  }
  // liga tudo dentro de uma caixa; depois de redesenhar, chamar atualizar(caixa)
  function ligar(caixa, seletor) {
    caixa.addEventListener('keydown', atalho);
    caixa.addEventListener('focusout', (ev) => { if (ev.target.matches && ev.target.matches(seletor)) ver(ev.target); });
    caixa.addEventListener('click', (ev) => { const v = ev.target.closest && ev.target.closest('.fmt-visao'); if (v) editar(v); });
    caixa.addEventListener('focusin', (ev) => { if (ev.target.classList && ev.target.classList.contains('fmt-visao')) editar(ev.target); });
  }
  const atualizar = (caixa, seletor) => caixa.querySelectorAll(seletor).forEach(ver);

  const fora = { html, tem, ver, ligar, atualizar, atalho };
  if (typeof module === 'object' && module.exports) module.exports = fora; else raiz.TextoFormatado = fora;
}(typeof window === 'object' ? window : globalThis));
