// orcamentos-opcoes.js -- OPÇÕES 01 a 04 dos orçamentos (contas puras). Todo orçamento é Opção 01 até a pessoa mudar
// (null = 01; 0 = vale em todas as opções). Os recusados ficam fora. CÓPIA IDÊNTICA no site e no programa.
// COMPLETAR (da 02 em diante): a categoria que não tem nenhum orçamento da opção entra com o(s) da Opção 01, pra soma ficar inteira.
(function (raiz) {
  'use strict';
  const NUMEROS = [1, 2, 3, 4];
  const rotulo = (n) => 'Opção ' + String(n).padStart(2, '0');
  const valeNaConta = (i) => i.status !== 'recusado';
  const opcaoDe = (i) => (i.opcao === 0 ? 0 : (i.opcao || 1));
  const temPropria = (itens, categoriaId, n) => (itens || []).some((x) => x.categoriaId === categoriaId && valeNaConta(x) && opcaoDe(x) === n);
  // O que aparece quando se olha a opção n. `so` = somente os marcados nela (sem completar e sem os de todas). `itens` = a lista toda.
  function mostra(i, n, itens, so) {
    if (!n) return true;
    const op = opcaoDe(i);
    if (so) return op === n;
    return op === 0 || op === n || (n > 1 && op === 1 && !temPropria(itens, i.categoriaId, n));
  }
  const entra = (i, n, itens) => valeNaConta(i) && mostra(i, n || -1, itens);
  const classe = (i) => 'op-' + opcaoDe(i); // cor de cada opção (CSS)
  const usadas = (itens) => NUMEROS.filter((n) => (itens || []).some((i) => valeNaConta(i) && opcaoDe(i) === n));
  const total = (itens, n) => Math.round((itens || []).filter((i) => entra(i, n, itens) && typeof i.valor === 'number').reduce((t, i) => t + i.valor, 0) * 100) / 100;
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
  raiz.OrcOpcoes = { NUMEROS, rotulo, opcaoDe, entra, mostra, classe, usadas, total, repetidos };
})(typeof window !== 'undefined' ? window : module.exports);
