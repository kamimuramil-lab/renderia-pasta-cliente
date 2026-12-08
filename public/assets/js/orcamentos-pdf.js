// Relatório de orçamentos no celular (/orcamentos-pdf?c=<dashboard>&p=<projeto>): só com a sessão do dashboard. O desenho é o mesmo do
// programa (orcamentos-relatorio-pdf.js); aqui a pessoa imprime ou "salva como PDF" pelo próprio aparelho.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const q = encodeURIComponent;
  const p = new URLSearchParams(location.search);
  const conta = p.get('c'), projeto = p.get('p'), volta = p.get('volta');
  const voltaOk = /^[A-Za-z0-9_-]{6,200}$/.test(volta || '');
  $('inicio').href = '/dashboard?c=' + q(conta || '');
  if (voltaOk) { $('voltar').href = '/?g=' + q(volta) + '&e=1'; $('voltar').hidden = false; }
  let dados = null;

  function desenhar() {
    const m = window.OrcRelatorioPdf.montar(Object.assign({}, dados, { cliente: dados.ficha || dados.cliente, opcao: Number($('opcao').value) || null, mostrarBarra: $('barra').checked, mostrarMeta: $('meta').checked }));
    const doc = new DOMParser().parseFromString(m.html, 'text/html'); // os textos já vêm escapados pelo módulo
    $('estiloRelatorio').textContent = doc.querySelector('style').textContent;
    $('folha').innerHTML = doc.body.innerHTML;
    document.title = window.OrcRelatorioPdf.nomeDoArquivo(dados.nomeProjeto, null);
    $('estado').textContent = m.categorias ? '' : 'Nenhum orçamento para mostrar nesta opção.';
    $('imprimir').disabled = !m.categorias;
  }

  async function iniciar() {
    let token = null;
    try { token = localStorage.getItem('renderia_dash_token_' + conta); } catch (e) { /* navegação privada */ }
    const login = () => { location.replace(`/dashboard?c=${q(conta || '')}&abrir=orcamentos&p=${q(projeto || '')}${voltaOk ? '&volta=' + q(volta) : ''}`); };
    if (!conta || !projeto) { $('estado').textContent = 'Endereço incompleto.'; return; }
    if (!token) return login();
    try {
      const r = await fetch(`/api/dashboard/${q(conta)}/projetos/${q(projeto)}/orcamentos-relatorio`, { headers: { 'x-dashboard-token': token } });
      if (r.status === 401) return login();
      dados = await r.json();
      if (!r.ok) throw new Error(dados.erro || 'O servidor não respondeu direito.');
      const usadas = window.OrcOpcoes.usadas(dados.itens);
      if (usadas.length > 1) {
        $('opcao').innerHTML = usadas.map((n) => `<option value="${Number(n)}">${window.OrcOpcoes.rotulo(n)}</option>`).join('');
        $('opcao').hidden = false;
      }
      desenhar();
    } catch (e) { $('estado').textContent = e.message; }
  }
  ['opcao', 'barra', 'meta'].forEach((id) => $(id).addEventListener('change', () => { if (dados) desenhar(); }));
  $('imprimir').addEventListener('click', () => window.print());
  iniciar();
})();
