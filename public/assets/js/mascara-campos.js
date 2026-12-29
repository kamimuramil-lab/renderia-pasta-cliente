// Telefone, CPF, CNPJ e CEP já formatados enquanto a pessoa digita: basta pôr data-mascara="fone|cpf|cnpj|cep|doc" no campo.
// "doc" = CPF ou CNPJ, conforme o tamanho. CÓPIA IDÊNTICA no programa (renderer/mascara-campos.js) e no site.
(function (raiz) {
  'use strict';
  const soNum = (v) => String(v || '').replace(/\D/g, '');
  const molde = (n, m) => { let i = 0, s = ''; for (const c of m) { if (i >= n.length) break; s += c === '0' ? n[i++] : c; } return s; };
  const cpf = (v) => molde(soNum(v).slice(0, 11), '000.000.000-00');
  const cnpj = (v) => molde(String(v).toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14), '00.000.000/0000-00');
  const MASCARAS = {
    // número de fora do Brasil (+), dois telefones no mesmo campo ou recado junto ("Ana 9999...") ficam como a pessoa escreveu
    fone(v) { if (/^\s*\+/.test(v) || /[a-zà-ú/;,]/i.test(v)) return v; const n = soNum(v); return n.length > 11 ? v : molde(n, n.length > 10 ? '(00) 00000-0000' : '(00) 0000-0000'); },
    cpf, cnpj,
    cep: (v) => molde(soNum(v).slice(0, 8), '00000-000'),
    doc: (v) => (/[a-z]/i.test(v) || soNum(v).length > 11 ? cnpj(v) : cpf(v))
  };
  // formata sem tirar o cursor do lugar: conta quantas letras e números havia antes dele
  function aplicar(el) {
    const f = MASCARAS[el.dataset.mascara];
    if (!f) return;
    const antes = el.value, pos = el.selectionStart, novo = f(antes);
    if (novo === antes) return;
    el.value = novo;
    if (pos === null || pos >= antes.length) return;
    let falta = antes.slice(0, pos).replace(/[^0-9a-z]/gi, '').length, i = 0;
    while (falta > 0 && i < novo.length) if (/[0-9a-z]/i.test(novo[i++])) falta--;
    el.setSelectionRange(i, i);
  }
  const api = { MASCARAS, aplicar };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  raiz.MascaraCampos = api;
  // na captura: quem grava o que foi digitado já recebe o valor formatado
  document.addEventListener('input', (ev) => { const el = ev.target; if (el && el.dataset && el.dataset.mascara && !ev.isComposing) aplicar(el); }, true);
})(typeof window === 'object' ? window : this);
