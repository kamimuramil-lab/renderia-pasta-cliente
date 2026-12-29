// AS CONTAS DO PROJETO, sem tela: datas, atraso, responsável e o que vem antes do quê. A tela (tela.js) e o servidor
// (lib/projetos-avisos.js, para o sino) usam ESTE arquivo: assim os dois nunca discordam. Nada aqui mexe na página.
'use strict';

// ---------------- o que está sendo calculado (a tela troca estes valores; o servidor usa fixar)
let P = null, EU = '';
let QUEM = { executivo: '', adm: '' }; // quem faz o executivo e quem faz o administrativo (ajustes do escritório)
const DO_EXECUTIVO = /executivo|prefeitura|condom[íi]nio/i;
const ALTERACAO = /altera[çc]/i;

// ---------------- datas (meio-dia, para o horário de verão não mudar o dia)
const dia = (a, m, d) => new Date(a, m, d, 12);
const soma = (d, n) => dia(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diaDoRelogio = () => { const h = new Date(); return dia(h.getFullYear(), h.getMonth(), h.getDate()); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const deIso = (s) => new Date(s + 'T12:00:00');
function pascoa(a) {
  const c = Math.floor(a / 100), n = a % 19, k = Math.floor((c - 17) / 25);
  let i = (c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15) % 30;
  i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11));
  const j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, l = i - j, m = 3 + Math.floor((l + 40) / 44);
  return dia(a, m - 1, l + 28 - 31 * Math.floor(m / 4));
}
const FIXOS = ['1-1', '4-21', '5-1', '9-7', '10-12', '11-2', '11-15', '11-20', '12-25'];
const util = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !FIXOS.includes(`${d.getMonth() + 1}-${d.getDate()}`) && iso(d) !== iso(soma(pascoa(d.getFullYear()), -2));
const avancar = (d, n, uteis) => { while (n > 0) { d = soma(d, 1); if (!uteis || util(d)) n--; } return d; };
const contar = (a, b, uteis) => { let n = 0; for (let d = a; d <= b; d = soma(d, 1)) if (!uteis || util(d)) n++; return n; };
let HOJE = diaDoRelogio();

// ---------------- as tarefas mãe
// anda n dias para a frente ou para trás (úteis ou corridos) e conta os passos entre duas datas
const andar = (d, n, uteis) => { if (n >= 0) return avancar(d, n, uteis); while (n < 0) { d = soma(d, -1); if (!uteis || util(d)) n++; } return d; };
// de onde se conta, conforme o tipo da ligação
const natural = (tipo, de, ate, dur, uteis, passo) => tipo === 'SS' ? de : tipo === 'FF' ? andar(ate, -(dur - 1), uteis) : passo(soma(ate, 1));
const saltos = (a, b, uteis) => b >= a ? contar(a, b, uteis) - 1 : -(contar(b, a, uteis) - 1);
// ---------------- tempo com o cliente: conta à parte e não gasta o nosso prazo
const rodadaAberta = (t) => { const r = t.cliente && t.cliente[t.cliente.length - 1]; return r && !r.ate ? r : null; };
const diasRodada = (r, uteis) => Math.max(0, saltos(deIso(r.de), r.ate ? deIso(r.ate) : HOJE, uteis));
const diasDe = (l, uteis) => (l || []).reduce((s, r) => s + diasRodada(r, uteis), 0);
// tempo parado (o cliente pediu para parar): não é atraso nem tempo com o cliente, mas também não gasta o nosso prazo
const pausaAberta = (t) => { const r = t.pausas && t.pausas[t.pausas.length - 1]; return r && !r.ate ? r : null; };
const temFora = (t) => !!((t.cliente && t.cliente.length) || (t.pausas && t.pausas.length));
// os dias que não contam no prazo: com o cliente e parada
const diasCli = (t, uteis) => diasDe(t.cliente, uteis) + diasDe(t.pausas, uteis);
// as ligações da tarefa mãe que tem mais de um "Inicia após": a principal e as outras, cada uma com o dia em que a deixaria começar
const ligsMae = (e, n, p, de, ate, passo) => [{ j: e.depois, tipo: e.tipo, ref: e }, ...e.tambem.filter((l) => l.i < n && l.i !== e.depois && p.etapas[l.i].prog).map((l) => ({ j: l.i, tipo: l.tipo, ref: l }))].map((x) => {
  const nat = natural(x.tipo, p.etapas[x.j][de], p.etapas[x.j][ate], e.dur, p.uteis, passo);
  return { ...x, nat, ini: andar(nat, x.ref.lag || 0, p.uteis) };
});
const maisTarde = (l) => l.reduce((m, x) => (x.ini > m.ini ? x : m));
// folga que segura a etapa no lugar enquanto a anterior está sem data
const extraPonte = (e, p) => (e.pontes || []).filter((x) => !p.etapas[x.i].prog).reduce((s, x) => s + x.n, 0);
// "Inicia após" só vale para uma tarefa mãe que vem ANTES (duas pessoas mexendo juntas podem deixar uma apontando para a frente, ou em
// círculo): a que aponta para a frente vale como automática, que é o que a troca de ordem já faz
const paraTras = (j, n) => typeof j !== 'number' ? j : j >= 0 && j < n ? j : 'auto';
// Cada mãe fica com: combinado = o fim pelos dias dela; prazo = o fim que vale (o combinado, ou o da subtarefa ligada que passou dele,
// `estica`); ate = até onde ela vai de verdade (atrasada e aberta: hoje); teto = até onde vai a subtarefa sem ligação.
function calcular(p) {
  const antes = P, contas = CONTAS;
  P = p; CONTAS = new Map(); // as subtarefas usam o projeto da vez, e cada data é contada uma vez só
  try { return calcularMaes(p); } finally { P = antes; CONTAS = contas; }
}
function calcularMaes(p) {
  const passo = (d) => { while (p.uteis && !util(d)) d = soma(d, 1); return d; };
  const comeco = passo(deIso(p.inicio));
  let ant = -1;
  const alcances = new Map();
  p.etapas.forEach((e, n) => {
    e.ligs = e.manda = e.estica = null;
    if (!e.prog) { e.de = e.prazo = e.combinado = e.teto = e.ate = e.planoAte = e.nat = null; e.depois = -1; return; }
    // ligada: começa depois da anterior (ou da escolhida) com os dias a mais ou a menos; solta: data fixa
    if (e.apos === '') { e.depois = -1; e.nat = null; e.de = passo(deIso(e.fixo)); }
    else {
      let j = paraTras(e.apos, n);
      while (typeof j === 'number' && !p.etapas[j].prog) j = paraTras(p.etapas[j].apos, j);
      e.depois = typeof j === 'number' ? j : ant;
      e.nat = e.depois < 0 ? comeco : natural(e.tipo, p.etapas[e.depois].de, p.etapas[e.depois].ate, e.dur, p.uteis, passo);
      e.de = andar(e.nat, (e.lag || 0) + extraPonte(e, p), p.uteis);
      // com mais de uma, começa quando a última delas deixar
      if (e.depois >= 0 && e.tambem && e.tambem.length) {
        const ls = ligsMae(e, n, p, 'de', 'ate', passo);
        if (ls.length > 1) { e.ligs = ls; e.manda = maisTarde(ls); e.de = andar(e.manda.ini, extraPonte(e, p), p.uteis); }
      }
    }
    e.prazo = e.combinado = avancar(e.de, e.dur - 1 + diasCli(e, p.uteis), p.uteis);
    const l = p.tarefas.filter((t) => !t.removida && t.etapa === n);
    let fim = e.prazo;
    // terminou depois do prazo, ou passou do prazo sem terminar: as seguintes são empurradas
    const todasFeitas = l.length > 0 && l.every((t) => t.feita), fechada = todasFeitas || e.status === 'feito';
    if (todasFeitas) { const ult = l.reduce((m, t) => t.feitaEm > m ? t.feitaEm : m, ''); if (ult && deIso(ult) > fim) fim = passo(deIso(ult)); }
    else if (!fechada && HOJE > fim) fim = passo(HOJE); // também a que não tem subtarefas
    e.ate = e.teto = fim;
    // a subtarefa que termina depois da mãe (ligada a uma que atrasou, ou que ficou com o cliente) leva a mãe junto, e a mãe leva as seguintes
    if (!fechada) l.forEach((t) => {
      if (t.feita || !(t.pred.length || temFora(t)) || alcance(t, alcances) > n) return;
      const d = datasDe(t);
      if (d && (d.lig || diasCli(t, p.uteis)) && d.fim > e.prazo) { e.prazo = d.fim; e.estica = t.id; }
    });
    if (e.prazo > e.ate) e.ate = e.prazo;
    // mãe concluída fica parada onde estava
    if (!fechada) delete e.parada;
    else if (!e.parada) e.parada = { de: e.de, prazo: e.prazo, ate: e.ate };
    else { ({ de: e.de, prazo: e.prazo, ate: e.ate } = e.parada); e.combinado = e.prazo; e.teto = e.ate; }
    const planoNat = e.depois < 0 ? comeco : natural(e.tipo, p.etapas[e.depois].planoDe, p.etapas[e.depois].planoAte, e.dur, p.uteis, passo);
    e.planoDe = e.apos === '' ? e.de : andar(e.ligs ? maisTarde(ligsMae(e, n, p, 'planoDe', 'planoAte', passo)).ini : andar(planoNat, e.lag || 0, p.uteis), extraPonte(e, p), p.uteis);
    e.planoAte = avancar(e.planoDe, e.dur - 1, p.uteis);
    ant = n;
  });
  return p;
}

// ---------------- as tarefas
// cada tarefa tem início e fim. Solta, começa e termina junto com a tarefa mãe (ou nas datas
// dela mesma, guardadas em relação à mãe para andarem junto). Ligada a outra, o início sai da
// ligação: FS+3 começa 3 dias depois do fim da anterior, FS-4 começa 4 dias antes.
const passoP = (d) => { while (P.uteis && !util(d)) d = soma(d, 1); return d; };
const voltaP = (d) => { while (P.uteis && !util(d)) d = soma(d, -1); return d; };
// Uma tarefa atrasada empurra as que vêm depois dela: enquanto não termina, conta como se terminasse hoje; terminada com atraso, conta o
// dia em que terminou (`ate`, guardado ao concluir; quem corrige o Fim à mão passa a valer o dia escolhido).
function ateDe(t, fim) {
  if (t.feita) { if (t.parada) return t.parada.ate ? deIso(t.parada.ate) : fim; const f = t.feitaEm && passoP(deIso(t.feitaEm)); return f && f > fim ? f : fim; }
  if (ficouDeFora(t) || HOJE <= fim) return fim;
  return passoP(HOJE);
}
// a tarefa mãe mais adiante de que a data desta depende: se vier depois da dela, uma empurraria a outra sem parar, e aí ela não estica a mãe
function alcance(t, feitos) {
  if (feitos.has(t)) return feitos.get(t);
  feitos.set(t, -1);
  let n = -1;
  if (!(t.etapa === null ? t.prazo : t.feita && t.parada?.ini)) {
    if (t.etapa !== null && P.etapas[t.etapa].prog) n = t.etapa;
    t.pred.map(tarefa).forEach((q) => { if (q && !q.removida) n = Math.max(n, alcance(q, feitos)); });
  }
  feitos.set(t, n);
  return n;
}
// quem está sem data continua na corrente, mas não conta: vale quem vem antes dele
function datadas(p, visto = new Set()) {
  if (!p || p.removida || visto.has(p.id)) return [];
  visto.add(p.id);
  const d = !naoProg(p) && datasDe(p);
  return d ? [{ ref: p, d }] : p.pred.map(tarefa).flatMap((q) => datadas(q, visto));
}
const ponteDe = (t, id) => (t.pontes || []).filter((x) => x.i === id).reduce((s, x) => s + x.n, 0);
const ligacoes = (t) => t.pred.map(tarefa).filter((p) => p && !p.removida).flatMap((p) => {
  const tipo = t.tipo[p.id] || 'FS', l = datadas(p), extra = l.length && l[0].ref === p ? 0 : ponteDe(t, p.id);
  return l.map(({ ref, d }) => ({ p, ref, d, tipo, extra, nat: natural(tipo, d.ini, d.ate, t.dur || 1, P.uteis, passoP), lag: (t.lag[p.id] || 0) + extra }));
});
const inicioPela = (x) => andar(x.nat, x.lag, P.uteis);
const mandante = (l) => l.reduce((a, b) => inicioPela(b) > inicioPela(a) ? b : a);
// { ini, fim, ate }: o fim é o prazo dela; `ate` é até onde ela vai de verdade (atrasada: hoje), e é o que conta para as seguintes
let CONTAS = null; // as datas já contadas nesta conta: com muitas ligações cruzadas a mesma tarefa é perguntada muitas vezes
function datasDe(t) {
  if (!CONTAS) { CONTAS = new Map(); try { return datasDe(t); } finally { CONTAS = null; } }
  if (CONTAS.has(t)) return CONTAS.get(t);
  CONTAS.set(t, null); // ligações em círculo param aqui
  const d = contarDatas(t);
  if (d) d.ate = ateDe(t, d.fim);
  CONTAS.set(t, d);
  return d;
}
function contarDatas(t) {
  if (t.etapa === null) { if (!t.prazo) return null; const fim = deIso(t.prazo), ini = t.ini ? deIso(t.ini) : fim; return { ini: ini > fim ? fim : ini, fim }; }
  if (t.feita && t.parada) return t.parada.ini ? { ini: deIso(t.parada.ini), fim: deIso(t.parada.fim), parada: true } : null;
  const e = P.etapas[t.etapa];
  if (!e.prog || t.sem) return null;
  const l = ligacoes(t);
  if (l.length) {
    let ini = inicioPela(mandante(l));
    // já entregue ao cliente: ela começou antes disso, e o atraso da anterior não a leva para depois da entrega
    const foi = t.cliente && t.cliente.length ? deIso(t.cliente[0].de) : null;
    if (foi && ini > foi) {
      const semAtraso = l.map((x) => andar(natural(x.tipo, x.d.ini, x.d.fim, t.dur || 1, P.uteis, passoP), x.lag, P.uteis)).reduce((a, b) => (b > a ? b : a));
      ini = semAtraso > foi ? semAtraso : passoP(foi);
    }
    if (ini < e.de) ini = e.de;
    return { ini, fim: andar(ini, (t.dur || 1) - 1 + diasCli(t, P.uteis), P.uteis), lig: true };
  }
  let ini = t.di === null ? e.de : andar(e.de, t.di, P.uteis), fim = t.df === null ? e.combinado : andar(e.de, t.df + diasCli(t, P.uteis), P.uteis);
  if (fim > e.teto) fim = e.teto;
  // o tempo com o cliente soma ao prazo dela, mesmo quando ela usa a data da mãe ou passa do fim da mãe
  const cli = diasCli(t, P.uteis);
  if (cli) {
    const dela = t.df === null ? avancar(e.de, e.dur - 1, P.uteis) : andar(e.de, t.df, P.uteis), com = andar(dela > e.combinado ? e.combinado : dela, cli, P.uteis);
    if (com > fim) fim = com;
  }
  if (ini > fim) ini = fim;
  if (t.repete && t.prazo && +ini === +fim) {
    const p = deIso(t.prazo);
    if ((p.getDay() === 0 || p.getDay() === 6) && p >= e.de && p <= e.teto && +fim === +andar(e.de, saltos(e.de, p, P.uteis), P.uteis)) return { ini: p, fim: p };
  }
  return { ini, fim };
}
const prazoDe = (t) => { if (t.etapa === null) return t.prazo; const d = datasDe(t); return d ? iso(d.fim) : ''; };
// quem empurrou esta para depois: a anterior que atrasou (ou que terminou atrasada), quando é ela que segura o início
function quemEmpurra(t) {
  if (t.ehEtapa || t.etapa === null || t.feita) return null;
  const d = datasDe(t); if (!d || !d.lig) return null;
  const l = ligacoes(t), m = mandante(l);
  if (m.tipo === 'SS' || !(m.d.ate > m.d.fim)) return null;
  const semAtraso = l.map((x) => andar(natural(x.tipo, x.d.ini, x.d.fim, t.dur || 1, P.uteis, passoP), x.lag, P.uteis)).reduce((a, b) => (b > a ? b : a)), de = P.etapas[t.etapa].de;
  return d.ini > (semAtraso < de ? de : semAtraso) ? m.ref : null;
}
const passaDaMae = (t) => { if (t.ehEtapa || t.etapa === null || t.feita) return false; const d = datasDe(t); return !!d && d.fim > P.etapas[t.etapa].ate; };

// O que está como Parado e não tem o dia em que parou (o que já estava assim): conta desde o fim dela, ou desde hoje se ainda não venceu.
function abrirPausa(x, fim, de = iso(fim < HOJE ? fim : HOJE)) {
  const l = (x.pausas = x.pausas || []);
  [...l, ...(x.cliente || [])].forEach((r) => { if (r.ate && r.ate > de) de = r.ate; });
  l.push({ ...(x.sid ? { sid: `p${de.replace(/-/g, '')}_${x.sid}`.slice(0, 40) } : {}), de, ate: null });
}
function pararOsParados() {
  if (typeof NO_MODELO !== 'undefined' && NO_MODELO) return false;
  const novas = [];
  const junta = (x, fim) => { if (fim && !pausaAberta(x) && !rodadaAberta(x) && !novas.some((n) => n.x === x)) novas.push({ x, fim }); };
  P.etapas.forEach((e, i) => {
    if (e.status !== 'parado' || !e.prog || etapaFeita(i) || pausaAberta(e) || rodadaAberta(e)) return;
    junta(e, e.prazo);
    // a mãe parada leva as subtarefas abertas
    daEtapa(i).filter((t) => !t.feita && !t.sem).forEach((t) => junta(t, datasDe(t)?.fim));
  });
  P.tarefas.forEach((t) => {
    if (t.status !== 'parado' || t.feita || t.removida || ficouDeFora(t) || naoProg(t) || (t.sem && t.etapa !== null)) return;
    junta(t, datasDe(t)?.fim);
  });
  novas.forEach(({ x, fim }) => { abrirPausa(x, fim); x.status = 'parado'; });
  return novas.length > 0;
}

// no momento em que é concluída, a tarefa guarda o início e o fim; reaberta, volta a acompanhar
function congelar() {
  if (pararOsParados()) calcular(P);
  P.tarefas.forEach((t) => {
    if (t.etapa === null) return;
    if (!t.feita) { delete t.parada; return; }
    if (t.parada || !P.etapas[t.etapa].prog) return;
    const d = datasDe(t);
    t.parada = d ? { ini: iso(d.ini), fim: iso(d.fim), ...(d.ate > d.fim ? { ate: iso(d.ate) } : {}) } : { ini: '', fim: '' };
  });
}

const naoProg = (t) => t.etapa !== null ? !P.etapas[t.etapa].prog : !t.prazo && (t.grupo === 'reuniao' || (ALTERACAO.test(t.nome) && !P.pessoal));
// subtarefa que ficou sem fazer numa tarefa mãe concluída
const ficouDeFora = (t) => !t.feita && !t.ehEtapa && t.etapa !== null && P.etapas[t.etapa].status === 'feito';
const vivas = () => P.tarefas.filter((t) => !t.removida);
const daEtapa = (i) => vivas().filter((t) => t.etapa === i);
const etapaFeita = (i) => { const l = daEtapa(i); return P.etapas[i].status === 'feito' || (l.length > 0 && l.every((t) => t.feita)); };

// ---------------- responsáveis: um ou mais; sem escolha, vale o automático
const daCasa = (l) => l.filter((id) => P.pessoas.includes(id));
const autoEtapa = (e) => { const l = daCasa(DO_EXECUTIVO.test(e.nome) && QUEM.executivo ? [QUEM.executivo] : [P.responsavel]); return l.length ? l : [P.responsavel]; };
const respsEtapa = (i) => { const e = P.etapas[i]; return e.resps ?? autoEtapa(e); };
function autoDe(t) {
  if (t.ehEtapa) return autoEtapa(t);
  if (t.padrao) { const l = daCasa(t.padrao); if (l.length) return l; }
  if (t.etapa !== null) return respsEtapa(t.etapa);
  const l = daCasa(DO_EXECUTIVO.test(t.nome) && QUEM.executivo ? [QUEM.executivo] : [P.responsavel]);
  return l.length ? l : [P.responsavel];
}
const respsDe = (t) => t.resps ?? autoDe(t);
const tarefa = (id) => String(id).startsWith('E') ? P.etapas[+String(id).slice(1)] : P.tarefas.find((t) => t.id === +id);

// ---------------- dependências
const pendentes = (t) => t.pred.map(tarefa).filter((p) => p && !p.removida && !p.feita && !p.sem && !naoProg(p) && (t.tipo[p.id] || 'FS') === 'FS');
const sucessoras = (t) => vivas().filter((x) => x.pred.includes(t.id));

// ---------------- semana e o que falta para cada um
function semana() {
  const d = HOJE.getDay(), ini = soma(HOJE, -((d + 6) % 7));
  return { ini, fim: soma(ini, d === 0 || d === 6 ? 13 : 6) }; // no fim de semana já mostra a que vem
}
function qualGrupo(d) {
  const hj = iso(HOJE);
  if (!d) return 'sem';
  if (d < hj) return 'atrasadas';
  if (d === hj) return 'hoje';
  if (d <= iso(semana().fim)) return 'semana';
  return d.slice(0, 7) === hj.slice(0, 7) ? 'mes' : 'depois';
}
function noProjeto(p, fn) { const antes = P; P = p; calcular(p); congelar(); const r = fn(); P = antes; return r; }
// o que a pessoa ainda tem para fazer (a mesma conta de "Minhas tarefas" e do resumo do dia)
const faltaPara = (t, quem) => !t.aniv && !t.feita && respsDe(t).includes(quem) && !ficouDeFora(t) && !naoProg(t) && !t.sem;

// ---------------- avisos do sino ("colocou você", "está liberada")
// já começou: não precisa ouvir que pode começar
const COMECOU = ['andamento', 'entregue'];
const comecou = (x) => COMECOU.includes(x.status) || (!!x.ehEtapa && daEtapa(+x.id.slice(1)).some((t) => t.feita || COMECOU.includes(t.status)));
const prontaDe = (x) => (x.ehEtapa ? etapaFeita(+x.id.slice(1)) : x.feita || ficouDeFora(x));
// as tarefas mãe que precisam terminar antes desta começar
const maesAntes = (e) => (e.ligs ? e.ligs.filter((l) => (l.tipo || 'FS') === 'FS').map((l) => l.j) : e.depois >= 0 && (e.tipo || 'FS') === 'FS' ? [e.depois] : []);
// de quem ela espera o término
const anteriores = (x) => (x.ehEtapa ? maesAntes(x).map((j) => P.etapas[j]) : x.pred.map(tarefa).filter((p) => p && !p.removida && (x.tipo[p.id] || 'FS') === 'FS'));
const presa = (x) => (x.ehEtapa ? x.prog && !maesAntes(x).every((j) => etapaFeita(j)) : !naoProg(x) && !x.sem && pendentes(x).length > 0);
const liberada = (x) => (x.ehEtapa ? x.prog && maesAntes(x).length > 0 && !presa(x) : x.pred.length > 0 && !naoProg(x) && !x.sem && !presa(x));
// a quem interessa: na tarefa mãe, também quem tem subtarefa a fazer nela
const interessados = (x) => [...new Set([...respsDe(x), ...(x.ehEtapa ? daEtapa(+x.id.slice(1)).filter((t) => !t.feita).flatMap(respsDe) : [])])];
// o aviso deixa de valer sozinho: tarefa concluída ou excluída, pessoa que saiu dela, tarefa anterior reaberta
const avisoVale = (x, a) => !!x && !x.removida && !prontaDe(x) && (a.tipo === 'livre' ? liberada(x) && interessados(x).includes(a.para) : respsDe(x).includes(a.para));

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    fixar: (hoje, quem) => { HOJE = deIso(hoje); QUEM = quem; },
    etapaFeita, daEtapa, respsEtapa, ficouDeFora, naoProg, diaDeHoje: () => HOJE, deIso, contar,
    noProjeto, iso, vivas, respsDe, prazoDe, rodadaAberta, pausaAberta, qualGrupo, faltaPara, prontaDe, comecou, anteriores, presa, liberada, interessados, avisoVale
  };
}
