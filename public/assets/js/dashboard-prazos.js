// Aba "Prazos" do dashboard: em que etapa está cada projeto, com quem, e o que foi feito ou não. Só leitura; as contas vêm do
// servidor (lib/projetos-prazos.js), com as mesmas datas da tela das Tarefas. dashboard.js entrega as ferramentas e a caixa.
window.DashPrazos = function (t) {
  'use strict';
  const { esc, semAcento, caixa, abrirProjeto, temPasta } = t;
  const SIT = { atrasado: ['Atrasado', 'ruim'], dia: ['Em dia', 'bom'], cliente: ['Com o cliente', 'azul'], parado: ['Parado', 'neutro'], concluido: ['Concluído', 'neutro'], sem: ['Sem datas', 'neutro'] };
  const ETAPA = { concluida: ['feita', '✓'], atrasada: ['atrasada', '!'], andamento: ['em andamento', '●'], cliente: ['com o cliente', '●'], parada: ['parada', '‖'], depois: ['ainda não começou', '○'] };
  const FILTROS = [['andamento', 'Em andamento'], ['atrasado', 'Atrasados'], ['dia', 'Em dia'], ['cliente', 'Com o cliente'], ['parado', 'Parados'], ['concluido', 'Concluídos'], ['sem', 'Sem datas']];
  let lista = [], hoje = '', filtro = 'andamento', quem = '', busca = '';
  const abertos = new Set();

  const D = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + (hoje && d.slice(0, 4) !== hoje.slice(0, 4) ? '/' + d.slice(2, 4) : '') : '');
  const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
  const serve = (p, f) => (f === 'andamento' ? !['concluido', 'sem'].includes(p.situacao) : p.situacao === f);
  // de quem o projeto depende agora: responsáveis da etapa atual e das tarefas atrasadas
  const gente = (p) => [...new Set([...p.agora.flatMap((i) => p.etapas[i].quem), ...p.atrasadas.flatMap((a) => a.quem)])];
  const nomes = (l) => (l.length ? esc(l.join(', ')) : '<span class="pz-dim">sem responsável</span>');

  function linha(p) {
    const [rotulo, cor] = SIT[p.situacao], aberto = abertos.has(p.id), atuais = p.agora.map((i) => p.etapas[i]);
    const prazo = atuais.map((e) => e.fim).sort()[0];
    return `<article class="pz-projeto${aberto ? ' aberto' : ''}" data-id="${esc(p.id)}">
      <button type="button" class="pz-linha" data-pz-abrir aria-expanded="${aberto}">
        <span class="pz-nome"><b>${esc(p.nome)}</b><span class="pz-selo ${cor}">${rotulo}${p.situacao === 'atrasado' ? ' ' + dias(p.dias) : ''}</span></span>
        <span class="pz-agora">${atuais.length ? atuais.map((e) => `<span>${esc(e.nome)}</span>`).join('') : `<span class="pz-dim">${p.situacao === 'concluido' ? 'Todas as etapas feitas' : 'Nenhuma etapa com data'}</span>`}</span>
        <span class="pz-quem">${atuais.length ? nomes([...new Set(atuais.flatMap((e) => e.quem))]) : ''}</span>
        <span class="pz-prazo">${prazo ? `até ${D(prazo)}` : ''}</span>
        <span class="pz-barra" role="img" aria-label="${p.feitas} de ${p.etapas.length} etapas feitas">${p.etapas.map((e) => `<i class="${e.situacao}" title="${esc(e.nome)}: ${ETAPA[e.situacao][0]}"></i>`).join('')}</span>
        <span class="pz-conta">${p.etapas.length ? `${p.feitas}/${p.etapas.length}` : ''}</span>
      </button>
      ${aberto ? detalhe(p) : ''}</article>`;
  }
  function detalhe(p) {
    return `<div class="pz-detalhe">
      ${p.etapas.length ? `<h3>Etapas</h3><ul class="pz-etapas">${p.etapas.map((e) => `<li class="${e.situacao}"><i aria-hidden="true">${ETAPA[e.situacao][1]}</i><span class="pz-et-nome">${esc(e.nome)}</span><span class="pz-et-sit">${ETAPA[e.situacao][0]}${e.dias ? ' há ' + dias(e.dias) : ''}</span><span>${nomes(e.quem)}</span><span class="pz-et-data">${D(e.de)} a ${D(e.fim)}</span><span class="pz-et-data">${e.total ? `${e.feitas} de ${e.total} tarefas` : ''}</span></li>`).join('')}</ul>` : '<p class="pz-dim">Este projeto ainda não tem etapas com data. Programe em Tarefas, no RENDERIA.</p>'}
      ${p.nAtrasadas ? `<h3>Tarefas atrasadas (${p.nAtrasadas})</h3><ul class="pz-etapas">${p.atrasadas.map((a) => `<li class="atrasada"><i aria-hidden="true">!</i><span class="pz-et-nome">${esc(a.nome)}</span><span class="pz-et-sit">há ${dias(a.dias)}</span><span>${nomes(a.quem)}</span><span class="pz-et-data">era até ${D(a.fim)}</span><span></span></li>`).join('')}</ul>${p.nAtrasadas > p.atrasadas.length ? `<p class="pz-dim">E mais ${p.nAtrasadas - p.atrasadas.length}.</p>` : ''}` : ''}
      ${temPasta(p.id) ? '<button type="button" class="dash-limpar" data-pz-pasta>Abrir a Pasta do Cliente</button>' : ''}</div>`;
  }
  function desenharLista() {
    const base = lista.filter((p) => (!quem || gente(p).includes(quem)) && (!busca || semAcento(p.nome).includes(semAcento(busca))));
    const l = base.filter((p) => serve(p, filtro)).sort((a, b) => b.dias - a.dias || (a.situacao === 'dia' ? 0 : 1) - (b.situacao === 'dia' ? 0 : 1) || a.nome.localeCompare(b.nome, 'pt-BR'));
    caixa.querySelector('.pz-chips').innerHTML = FILTROS.map(([f, nome]) => [f, nome, base.filter((p) => serve(p, f)).length]).filter(([f, , n]) => n || f === filtro || f === 'andamento')
      .map(([f, nome, n]) => `<button type="button" data-pz-filtro="${f}" aria-pressed="${f === filtro}">${nome} <b>${n}</b></button>`).join('');
    caixa.querySelector('.pz-lista').innerHTML = l.length ? l.map(linha).join('') : '<div class="vazio-galeria">Nenhum projeto aqui.</div>';
  }
  function desenhar() {
    const todos = [...new Set(lista.flatMap(gente))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (quem && !todos.includes(quem)) quem = '';
    // sem refazer os campos quando já existem: quem está digitando não perde o cursor
    if (!caixa.querySelector('.pz-lista')) caixa.innerHTML = '<div class="dash-filtros"><input type="search" data-pz-busca placeholder="Buscar pelo nome do projeto..." aria-label="Buscar pelo nome do projeto" autocomplete="off"><label class="dash-filtro"><span>Com quem está</span><select data-pz-quem></select></label></div><div class="pz-chips" role="group" aria-label="Situação"></div><div class="pz-lista"></div>';
    caixa.querySelector('[data-pz-quem]').innerHTML = '<option value="">Todos</option>' + todos.map((n) => `<option${n === quem ? ' selected' : ''}>${esc(n)}</option>`).join('');
    desenharLista();
  }
  caixa.addEventListener('input', (ev) => { if (ev.target.hasAttribute('data-pz-busca')) { busca = ev.target.value.trim(); desenharLista(); } });
  caixa.addEventListener('change', (ev) => { if (ev.target.hasAttribute('data-pz-quem')) { quem = ev.target.value; desenharLista(); } });
  caixa.addEventListener('click', (ev) => {
    const f = ev.target.closest('[data-pz-filtro]'), art = ev.target.closest('.pz-projeto');
    if (f) { filtro = f.dataset.pzFiltro; desenharLista(); return; }
    if (!art) return;
    if (ev.target.closest('[data-pz-pasta]')) { abrirProjeto(art.dataset.id); return; }
    if (!ev.target.closest('[data-pz-abrir]')) return;
    const id = art.dataset.id;
    if (abertos.has(id)) abertos.delete(id); else abertos.add(id);
    desenharLista();
    const b = [...caixa.querySelectorAll('.pz-projeto')].find((x) => x.dataset.id === id);
    if (b) b.querySelector('[data-pz-abrir]').focus({ preventScroll: true });
  });
  return { receber: (r) => { lista = r.projetos; hoje = r.hoje; }, desenhar, quantos: () => lista.filter((p) => p.situacao === 'atrasado').length };
};
