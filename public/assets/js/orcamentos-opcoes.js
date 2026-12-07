// orcamentos-opcoes.js -- OPÇÕES 01 a 04 dos orçamentos (contas puras). Todo orçamento é Opção 01 até a pessoa mudar
// (null = 01; 0 = vale em todas as opções). Os recusados ficam fora. CÓPIA IDÊNTICA no site e no programa.
(function (raiz) {
  'use strict';
  const NUMEROS = [1, 2, 3, 4];
  const rotulo = (n) => 'Opção ' + String(n).padStart(2, '0');
  const valeNaConta = (i) => i.status !== 'recusado';
  const opcaoDe = (i) => (i.opcao === 0 ? 0 : (i.opcao || 1));
  const entra = (i, n) => valeNaConta(i) && (opcaoDe(i) === 0 || opcaoDe(i) === n);
  const usadas = (itens) => NUMEROS.filter((n) => (itens || []).some((i) => valeNaConta(i) && opcaoDe(i) === n));
  const total = (itens, n) => Math.round((itens || []).filter((i) => entra(i, n) && typeof i.valor === 'number').reduce((t, i) => t + i.valor, 0) * 100) / 100;
  // Duas ou mais com a MESMA opção na MESMA categoria: a soma daquela opção está contando as duas.
  function repetidos(itens) {
    const grupos = new Map();
    (itens || []).filter((i) => valeNaConta(i) && opcaoDe(i)).forEach((i) => {
      const chave = i.categoriaId + '|' + opcaoDe(i);
      if (!grupos.has(chave)) grupos.set(chave, { categoriaId: i.categoriaId, opcao: opcaoDe(i), itens: [] });
      grupos.get(chave).itens.push(i);
    });
    return [...grupos.values()].filter((g) => g.itens.length > 1);
  }
  raiz.OrcOpcoes = { NUMEROS, rotulo, opcaoDe, entra, usadas, total, repetidos };
})(typeof window !== 'undefined' ? window : module.exports);
