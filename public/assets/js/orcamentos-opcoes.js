// orcamentos-opcoes.js -- OPÇÕES 01 a 04 dos orçamentos (contas puras). Orçamento sem opção entra em TODAS; os recusados
// ficam fora. CÓPIA IDÊNTICA no site e no programa.
(function (raiz) {
  'use strict';
  const NUMEROS = [1, 2, 3, 4];
  const rotulo = (n) => 'Opção ' + String(n).padStart(2, '0');
  const valeNaConta = (i) => i.status !== 'recusado';
  const usadas = (itens) => NUMEROS.filter((n) => (itens || []).some((i) => valeNaConta(i) && i.opcao === n));
  const total = (itens, n) => Math.round((itens || []).filter((i) => valeNaConta(i) && (!i.opcao || i.opcao === n) && typeof i.valor === 'number').reduce((t, i) => t + i.valor, 0) * 100) / 100;
  // Duas ou mais com a MESMA opção na MESMA categoria: a soma daquela opção está contando as duas.
  function repetidos(itens) {
    const grupos = new Map();
    (itens || []).filter((i) => valeNaConta(i) && i.opcao).forEach((i) => {
      const chave = i.categoriaId + '|' + i.opcao;
      if (!grupos.has(chave)) grupos.set(chave, { categoriaId: i.categoriaId, opcao: i.opcao, itens: [] });
      grupos.get(chave).itens.push(i);
    });
    return [...grupos.values()].filter((g) => g.itens.length > 1);
  }
  raiz.OrcOpcoes = { NUMEROS, rotulo, usadas, total, repetidos };
})(typeof window !== 'undefined' ? window : module.exports);
