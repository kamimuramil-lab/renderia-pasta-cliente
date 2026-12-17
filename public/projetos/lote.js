// EDITAR VÁRIAS TAREFAS DE UMA VEZ. O quadradinho da esquerda seleciona (Shift pega o intervalo; Ctrl ou Shift também valem clicando na
// linha) e a barra de baixo muda nome, status, datas e responsáveis, ou conclui. Vale dentro de um projeto e em "Minhas tarefas", onde as
// tarefas são de vários projetos: cada um é carregado por trás, muda pelo mesmo caminho de sempre e é salvo.
// Cada mudança usa as funções da tela (mudarStatus, mudarData...). Enquanto LOTE existe elas não desenham nem perguntam: o dia é o que foi
// escolhido na barra, e a pergunta que só se responde olhando a tarefa vira "não mudou", com o motivo.
'use strict';
const caixaLote = document.createElement('div');
caixaLote.id = 'lote'; document.body.appendChild(caixaLote);
let LOTE = null;          // { dia, motivo } durante a aplicação
let painelLote = '';      // '' | status | quem | data | nome | projeto
let loteIndo = false, ultimaSel = '', ondeSel = '';

// ---------------- o que está selecionado
// [{ chave, t, p }]: só o que ainda existe. Em "Minhas tarefas" procura em todos os projetos.
function selecionadas() {
  const l = [];
  (P ? [P] : PROJETOS).forEach((p) => [...p.tarefas, ...p.etapas].forEach((t) => { if (!t.removida && SEL.has(chaveSel(p, t))) l.push({ chave: chaveSel(p, t), t, p }); }));
  return l;
}
const podeSelecionar = () => !NO_MODELO && !NA_LISTA && (TELA === 'minhas' || TELA === 'projeto');
const quadrinhos = () => [...document.querySelectorAll('#tela .sel-ck')];
function pintarSelecao() {
  quadrinhos().forEach((c) => { const sim = SEL.has(c.dataset.sel); c.checked = sim; c.closest('.tl')?.classList.toggle('sel', sim); });
}
function limparSelecao() { SEL.clear(); ultimaSel = ''; painelLote = ''; pintarSelecao(); desenharLote(); }
function marcarSel(chave, sim, intervalo) {
  const l = quadrinhos().map((c) => c.dataset.sel), a = l.indexOf(ultimaSel), b = l.indexOf(chave);
  const alvo = intervalo && a >= 0 && b >= 0 ? l.slice(Math.min(a, b), Math.max(a, b) + 1) : [chave];
  alvo.forEach((k) => { if (sim) SEL.add(k); else SEL.delete(k); });
  ultimaSel = chave; painelLote = '';
  pintarSelecao(); desenharLote();
}

// ---------------- a barra
const contadas = (n, um, varias) => `${n} ${n === 1 ? um : varias}`;
const emTodos = (l) => l.map((x) => x.p.pessoas).reduce((a, b) => a.filter((id) => b.includes(id)));
function painelDoLote(l) {
  const varias = l.length > 1;
  if (painelLote === 'status') {
    return `<b>Status</b><label>Em que dia? (para “Entregue cliente”, “Parado” e para quem volta de um deles)<input type="date" id="loteDia" value="${iso(HOJE)}" max="${iso(HOJE)}"></label>
      <div class="lote-sts">${[...Object.keys(STATUS).filter((k) => k !== 'np'), 'np'].map((k) => `<button class="st st-${k}" data-lote="status" data-v="${k}">${esc(STATUS[k])}</button>`).join('')}</div>`;
  }
  if (painelLote === 'quem') {
    const pessoas = emTodos(l), comuns = l.map((x) => noProjeto(x.p, () => respsDe(x.t))).reduce((a, b) => a.filter((id) => b.includes(id)));
    return `<b>Responsáveis</b>${pessoas.length ? `<div class="lote-gente">${pessoas.map((id) => `<label><input type="checkbox" data-lote-quem value="${esc(id)}" ${comuns.includes(id) ? 'checked' : ''}>${avatar(id)} ${esc(U(id).nome)}</label>`).join('')}</div>` : '<p class="dim">Ninguém participa de todos os projetos destas tarefas.</p>'}
      ${new Set(l.map((x) => x.p)).size > 1 && pessoas.length ? '<p class="dim">Só aparece quem participa de todos os projetos destas tarefas.</p>' : ''}${pessoas.length ? `<button class="pri" data-lote="quem">${varias ? 'Trocar em todas' : 'Trocar'}</button>` : ''}`;
  }
  if (painelLote === 'data') {
    return `<b>Datas</b><div class="lote-campos"><label>Início<input type="date" id="loteIni"></label><label>Fim<input type="date" id="loteFim"></label></div><p class="dim">O que ficar vazio não muda.</p><button class="pri" data-lote="data">${varias ? 'Mudar em todas' : 'Mudar'}</button>`;
  }
  if (painelLote === 'nome') {
    if (!varias) return `<b>Nome</b><input id="loteNome" maxlength="300" value="${esc(l[0].t.nome)}" aria-label="Nome da tarefa"><button class="pri" data-lote="nome">Mudar</button>`;
    return `<b>Nome</b><div class="lote-campos"><label>Trocar<input id="loteDe" maxlength="300" placeholder="palavra ou trecho"></label><label>por<input id="lotePor" maxlength="300"></label></div><button class="pri" data-lote="nome">Trocar nos nomes</button>
      <label>Ou dar o mesmo nome a todas<input id="loteNome" maxlength="300"></label><button data-lote="mesmoNome">Dar este nome</button>`;
  }
  if (painelLote === 'projeto') {
    return `<b>Levar para um projeto</b>${MEUS_PROJETOS.length ? `<select id="loteProj" aria-label="Projeto">${MEUS_PROJETOS.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select><p class="dim">Vão para as tarefas avulsas dele, e a equipe passa a ver.</p><button class="pri" data-lote="projeto">Levar</button>` : '<p class="dim">Você ainda não participa de nenhum projeto com tarefas.</p>'}`;
  }
  return '';
}
function desenharLote() {
  const l = podeSelecionar() && aberta === null ? selecionadas() : [];
  document.body.classList.toggle('com-lote', !!l.length);
  if (!l.length) { document.body.classList.remove('lote-aberto'); caixaLote.innerHTML = ''; return; }
  const soltas = l.every((x) => x.p.pessoal), bt = (v, texto) => `<button data-lote-painel="${v}" aria-expanded="${painelLote === v}" class="${painelLote === v ? 'on' : ''}">${texto}</button>`;
  const painel = painelDoLote(l);
  document.body.classList.toggle('lote-aberto', !!painel);
  caixaLote.innerHTML = `${painel ? `<div class="lote-painel" role="dialog" aria-label="Mudar as tarefas selecionadas">${painel}</div>` : ''}
    <div class="lote-barra" role="toolbar" aria-label="Tarefas selecionadas"><b>${contadas(l.length, 'selecionada', 'selecionadas')}</b>
      <button class="pri" data-lote="concluir">Concluir</button>${bt('status', 'Status')}${soltas ? '' : bt('quem', 'Responsável')}${bt('data', 'Datas')}${bt('nome', 'Nome')}${soltas ? bt('projeto', 'Projeto') : ''}
      <button class="x" data-lote="limpar" title="Tirar a seleção" aria-label="Tirar a seleção">${ico.x}</button></div>`;
}

// ---------------- mudar sem desenhar e sem perguntar
// estas perguntas já foram respondidas ao clicar na barra
const JA_RESPONDIDA = /^(Deixar como não programada|Tirar do prazo|Concluir antes da anterior)/;
const PORQUE = { 'Começa antes da tarefa mãe': 'começaria antes da tarefa mãe', 'Concluir a tarefa mãe?': 'ainda tem tarefas em aberto', 'Ela ainda está com o cliente?': 'já tem uma entrega nesse período' };
desenhar = ((base) => function (...a) {
  if (LOTE) { calcular(P); congelar(); return undefined; }
  const r = base(...a);
  const onde = `${TELA}|${P ? P.sid : ''}`;
  if (!NA_LISTA && onde !== ondeSel) { ondeSel = onde; SEL.clear(); ultimaSel = ''; pintarSelecao(); } // outra tela começa sem nada selecionado
  // o que saiu da tela (grupo fechado, filtro, outra tela) sai da seleção: nada muda sem estar à vista
  if (!NA_LISTA && SEL.size) { const vistos = new Set(quadrinhos().map((c) => c.dataset.sel)); [...SEL].forEach((k) => { if (!vistos.has(k)) SEL.delete(k); }); pintarSelecao(); }
  if (!painelLote || !SEL.size || aberta !== null) { if (!SEL.size) painelLote = ''; desenharLote(); }
  return r;
})(desenhar);
avisar = ((base) => function (txt) { if (LOTE) LOTE.motivo = String(txt); else base(txt); })(avisar);
desfazer = ((base) => function (txt, fn) { if (!LOTE) base(txt, fn); })(desfazer);
confirmar = ((base) => function (tit, texto, rotulo, perigo, fn, outra) {
  if (!LOTE) return base(tit, texto, rotulo, perigo, fn, outra);
  if (/id="diaCliente"/.test(texto)) return fn(LOTE.dia);
  if (JA_RESPONDIDA.test(tit)) return fn();
  LOTE.motivo = PORQUE[tit] || 'precisa ser aberta para mudar';
  return undefined;
})(confirmar);

// os campos que o lote pode mudar (e que o "Desfazer" devolve)
const DA_TAREFA = ['nome', 'resps', 'status', 'feita', 'feitaHora', 'feitaEm', 'feitaPor', 'ini', 'prazo', 'di', 'df', 'sem', 'dur', 'lag', 'tipo', 'pontes', 'repete', 'ancora', 'vezes', 'parada', 'cliente', 'pausas'];
const DA_MAE = ['nome', 'resps', 'status', 'dur', 'lag', 'tipo', 'apos', 'fixo', 'tambem', 'prog', 'antes', 'pontes', 'parada', 'cliente', 'pausas'];
const clonar = (v) => (v === undefined ? undefined : structuredClone(v));
function retrato() {
  return new Map([...P.etapas, ...P.tarefas].map((t) => [chaveSel(P, t), { ck: t.checklist.map((c) => [c.id, c.feito, c.por]), ...Object.fromEntries((t.ehEtapa ? DA_MAE : DA_TAREFA).map((k) => [k, clonar(t[k])])) }]));
}
const porChave = () => new Map([...P.etapas, ...P.tarefas].map((t) => [chaveSel(P, t), t]));
function diferencasDoRetrato(antes) {
  const agora = retrato(), volta = [];
  antes.forEach((v, k) => {
    const campos = Object.entries(v).filter(([c, x]) => JSON.stringify(x) !== JSON.stringify(agora.get(k)[c]));
    if (campos.length) volta.push([k, Object.fromEntries(campos)]);
  });
  return volta;
}
function porDeVolta(volta) {
  const por = porChave();
  volta.forEach(([k, { ck, ...campos }]) => {
    const t = por.get(k); if (!t) return;
    Object.entries(campos).forEach(([c, v]) => { if (v === undefined) delete t[c]; else t[c] = clonar(v); });
    if (ck) t.checklist.forEach((c) => { const a = ck.find((x) => x[0] === c.id); if (a) { c.feito = a[1]; c.por = a[2]; } });
  });
  calcular(P); congelar();
}
// passos(t): as mudanças de uma tarefa, uma depois da outra. Devolve quantas mudaram e as que não deu.
function aplicarNasTarefas(lista, passos, dia) {
  const faltou = [];
  let mudou = 0;
  const texto = (t) => JSON.stringify((t.ehEtapa ? DA_MAE : DA_TAREFA).map((k) => t[k]));
  lista.forEach((t) => {
    const antes = texto(t); let motivo = '';
    for (const fazer of passos(t)) {
      const ja = texto(t);
      LOTE = { dia: dia || iso(HOJE), motivo: '' };
      try { fazer(); calcular(P); congelar(); } finally { if (texto(t) === ja && LOTE.motivo) motivo = LOTE.motivo; LOTE = null; }
      if (motivo) break;
    }
    if (motivo) faltou.push({ nome: t.nome, motivo });
    if (texto(t) !== antes) mudou++;
  });
  return { mudou, faltou };
}
// A ordem das datas importa: com o fim novo antes do início de agora, o início vai primeiro. Assim nenhuma passa, nem por um instante,
// do fim da tarefa mãe (que aumentaria junto e não voltaria). A ligada a outra leva o fim com ela: o início vai sempre primeiro.
function passosDeData(t, ini, fim) {
  if (t.grupo === 'reuniao' || t.aniv) return ini || fim ? [() => mudarData(t, 'fim', ini || fim)] : [];
  const a = t.ehEtapa ? (t.prog ? { ini: t.de } : null) : datasDe(t), i = () => mudarData(t, 'ini', ini), f = () => mudarData(t, 'fim', fim);
  if (ini && fim) return t.ehEtapa || !a || a.lig || fim < iso(a.ini) ? [i, f] : [f, i];
  return ini ? [i] : fim ? [f] : [];
}

// ---------------- rodar: no projeto aberto, ou em cada projeto da lista
// trabalho(chaves) roda com o projeto em P; devolve { mudou, faltou } e o que precisa para desfazer
async function nosProjetos(porProjeto, trabalho) {
  if (P) { const antes = retrato(), r = trabalho(porProjeto.get(P.sid) || []); r.volta = new Map([[P.sid, diferencasDoRetrato(antes)]]); desenhar(); return r; }
  const total = { mudou: 0, faltou: [], volta: new Map() }, esta = NA_LISTA = { pronto: false };
  try {
    for (const [id, dele] of porProjeto) {
      ATUAL = montar((await api('GET', '/api/app/projetos/' + encodeURIComponent(id))).projeto); P = ATUAL.P; calcular(P); congelar();
      const antes = retrato(), r = trabalho(dele);
      total.mudou += r.mudou; total.faltou.push(...r.faltou); total.volta.set(id, diferencasDoRetrato(antes));
      await gravar();
      if (ATUAL && temMudanca()) { esta.pronto = true; throw new Error('sem conexão: o que faltou ainda não mudou'); } // este projeto continua tentando salvar (fimDaLista)
    }
  } catch (e) { total.parou = e.message; }
  if (!esta.pronto) { NA_LISTA = null; ATUAL = null; P = null; await abrirMinhas(); }
  return total;
}
async function desfazerLote(volta) {
  if (loteIndo) return;
  loteIndo = true;
  try {
    const r = await nosProjetos(volta, (v) => { porDeVolta(v); registrar('desfez a mudança em várias tarefas'); return { mudou: v.length, faltou: [] }; });
    avisar(r.parou ? `Não consegui desfazer tudo: ${r.parou}` : 'Pronto, voltou como estava.');
  } finally { loteIndo = false; desenharLote(); }
}
async function rodarLote(passos, dia) {
  if (loteIndo) return;
  const l = selecionadas(); if (!l.length) return;
  loteIndo = true; painelLote = '';
  caixaLote.innerHTML = `<div class="lote-barra"><b>Mudando ${contadas(l.length, 'tarefa', 'tarefas')}…</b></div>`;
  const por = new Map();
  l.forEach((x) => { if (!por.has(x.p.sid)) por.set(x.p.sid, []); por.get(x.p.sid).push(x.chave); });
  try {
    if (P && ATUAL) await gravar(); // o "Desfazer" devolve só o que o lote mudou
    const r = await nosProjetos(por, (chaves) => { const todas = porChave(); return aplicarNasTarefas(chaves.map((k) => todas.get(k)).filter(Boolean), passos, dia); });
    const n = r.faltou.length, frases = [];
    if (r.mudou) frases.push(contadas(r.mudou, 'tarefa mudou', 'tarefas mudaram') + '.');
    if (n) frases.push(`${r.mudou ? contadas(n, 'não mudou', 'não mudaram') : 'Nada mudou'}: ${r.faltou.slice(0, 2).map((f) => `"${f.nome}" ${f.motivo.charAt(0).toLowerCase()}${f.motivo.slice(1).replace(/\.$/, '')}`).join('; ')}${n > 2 ? '; e outras' : ''}.`);
    if (r.parou) frases.push(`Parei no meio: ${r.parou}.`);
    const texto = frases.join(' ') || 'Já estava assim.';
    if (r.mudou) desfazer(texto, () => desfazerLote(r.volta)); else avisar(texto);
  } finally { loteIndo = false; desenharLote(); }
}
async function levarSelecionadas(projeto) {
  if (loteIndo) return;
  const l = selecionadas().filter((x) => x.p.pessoal && x.t.sid); if (!l.length) return;
  loteIndo = true; painelLote = '';
  try { await levarParaProjeto(l.map((x) => x.t.sid), projeto); } finally { loteIndo = false; desenharLote(); }
}

// ---------------- cliques
// Ctrl ou Shift em qualquer ponto da linha seleciona, como no Windows (menos em cima de um campo)
const linhaParaSelecionar = (ev) => {
  if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey) || !podeSelecionar() || !ev.target.closest || ev.target.closest('input, select, textarea, .menu-st, .menu-quem')) return null;
  const linha = ev.target.closest('#tela .tl');
  return linha && linha.querySelector('.sel-ck');
};
document.addEventListener('mousedown', (ev) => { if (ev.shiftKey && linhaParaSelecionar(ev)) ev.preventDefault(); }, true); // senão o texto da página fica marcado
document.addEventListener('click', (ev) => {
  const c = ev.target.closest && ev.target.closest('.sel-ck'), outra = c ? null : linhaParaSelecionar(ev);
  if (!c && !outra) return;
  ev.stopPropagation();
  if (loteIndo || !podeSelecionar()) { ev.preventDefault(); return; }
  if (outra) { ev.preventDefault(); marcarSel(outra.dataset.sel, ev.shiftKey || !SEL.has(outra.dataset.sel), ev.shiftKey); }
  else marcarSel(c.dataset.sel, c.checked, ev.shiftKey);
}, true);
document.addEventListener('click', (ev) => {
  const p = ev.target.closest('[data-lote-painel]');
  if (p) { painelLote = painelLote === p.dataset.lotePainel ? '' : p.dataset.lotePainel; desenharLote(); caixaLote.querySelector('#loteNome, #loteIni, #loteDe')?.focus(); return; }
  const b = ev.target.closest('[data-lote]');
  if (!b) { if (painelLote && !ev.target.closest('#lote')) { painelLote = ''; desenharLote(); } return; }
  if (loteIndo) return;
  const ac = b.dataset.lote, valor = (id) => (document.getElementById(id) || { value: '' }).value;
  if (ac === 'limpar') return limparSelecao();
  if (ac === 'concluir') {
    const l = selecionadas().filter((x) => !(x.t.ehEtapa ? noProjeto(x.p, () => etapaFeita(+x.t.id.slice(1))) : x.t.feita)), minhasChaves = new Set(l.map((x) => x.chave));
    if (!l.length) return avisar('Estas já estão concluídas. Para reabrir, mude o status.');
    const esperando = l.filter((x) => !x.t.ehEtapa && noProjeto(x.p, () => pendentes(x.t).some((y) => !minhasChaves.has(chaveSel(x.p, y)))));
    const fazer = () => rodarLote((t) => ((t.ehEtapa ? etapaFeita(+t.id.slice(1)) : t.feita) ? [] : [() => mudarStatus(t, 'feito')])).then(() => { if (!selecionadas().some((x) => !x.t.feita && !x.t.ehEtapa)) limparSelecao(); });
    if (!esperando.length) return void fazer();
    return confirmar('Concluir antes da anterior?', `${esperando.length === 1 ? `"${esc(esperando[0].t.nome)}" depende de uma tarefa que ainda não foi concluída` : `${esperando.length} destas tarefas dependem de outras que ainda não foram concluídas`}. Concluir assim mesmo?`, 'Concluir', false, () => { void fazer(); });
  }
  if (ac === 'status') {
    const dia = valor('loteDia') || iso(HOJE);
    if (dia > iso(HOJE)) return avisar('Escolha um dia até hoje.');
    return void rodarLote((t) => ((t.ehEtapa ? stEtapa(+t.id.slice(1)) : stTarefa(t)) === b.dataset.v ? [] : [() => mudarStatus(t, b.dataset.v)]), dia);
  }
  if (ac === 'quem') {
    const ids = [...caixaLote.querySelectorAll('[data-lote-quem]:checked')].map((c) => c.value);
    if (!ids.length) return avisar('Escolha pelo menos uma pessoa.');
    return void rodarLote((t) => [() => { t.resps = [...ids]; registrar(`deu "${t.nome}" para ${nomes(ids)}`); }]);
  }
  if (ac === 'data') {
    const ini = valor('loteIni'), fim = valor('loteFim');
    if (!ini && !fim) return avisar('Escolha o início, o fim ou os dois.');
    if ((ini && ini < '2000-01-01') || (fim && fim < '2000-01-01')) return avisar('Confira o ano da data.');
    if (ini && fim && ini > fim) return avisar('O início não pode ser depois do fim.');
    return void rodarLote((t) => passosDeData(t, ini, fim));
  }
  if (ac === 'nome' || ac === 'mesmoNome') {
    const de = valor('loteDe'), para = valor('lotePor'), nome = valor('loteNome').trim();
    const novo = de && ac === 'nome' ? (t) => t.nome.split(de).join(para).replace(/\s+/g, ' ').trim() : () => nome;
    if (ac === 'nome' && document.getElementById('loteDe') ? !de : !nome) return avisar(ac === 'nome' && document.getElementById('loteDe') ? 'Escreva o que trocar.' : 'Escreva o nome.');
    if (de && ac === 'nome' && !selecionadas().some((x) => x.t.nome.includes(de))) return avisar(`"${de}" não aparece no nome de nenhuma delas.`);
    return void rodarLote((t) => { const n = novo(t).slice(0, 300), antes = t.nome; return n && n !== antes ? [() => { t.nome = n; registrar(`renomeou "${antes}" para "${n}"`); }] : []; });
  }
  if (ac === 'projeto') return void levarSelecionadas(valor('loteProj'));
  return undefined;
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.closest && ev.target.closest('.lote-painel') && ev.target.matches('input:not([type=checkbox])')) {
    ev.preventDefault();
    const b = ev.target.id === 'loteNome' ? caixaLote.querySelector('[data-lote=mesmoNome]') || caixaLote.querySelector('[data-lote=nome]') : caixaLote.querySelector('.lote-painel .pri');
    b?.click(); return;
  }
  if (ev.key !== 'Escape' || !SEL.size || dialogo.innerHTML || menuSt || menu || pop || sino || aberta !== null) return;
  ev.stopPropagation();
  if (painelLote) { painelLote = ''; desenharLote(); } else limparSelecao();
}, true);
