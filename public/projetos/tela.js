"use strict";
const $ = (s) => document.querySelector(s);
const tela = $('#tela'), extra = $('#extra'), dialogo = $('#dialogo'), topo = $('#topo');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ico = {
  repete: '<svg viewBox="0 0 24 24"><path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  cadeado: '<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  elo: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  bolo: '<svg viewBox="0 0 24 24"><path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01"/></svg>',
  sino: '<svg viewBox="0 0 24 24"><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/></svg>',
  img: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>',
  msg: '<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  lista: '<svg viewBox="0 0 24 24"><path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/></svg>',
  semData: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M10 14l4 4M14 14l-4 4"/></svg>',
  volta: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4"/></svg>',
  ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>'
};
const USUARIOS = []; // a equipe do escritório (app.js preenche)
const CLIENTE = { id: 'cli', nome: 'Cliente', admin: false, cor: '#b9e0e8' };
const U = (id) => id === 'cli' ? CLIENTE : USUARIOS.find((u) => u.id === id) || { id, nome: 'Alguém', admin: false, cor: '#c4c4c4' };
let abaCli = 'andamento', fundoCartao = null, cartaoDe = null;
const recem = new Set(), avisados = new Set();
// os mesmos status e cores do Monday
const STATUS = {
  np: 'Não programado', afazer: 'A fazer', andamento: 'Em andamento', parado: 'Parado', entregue: 'Entregue / Cliente', feito: 'Concluído'
};
const stTarefa = (t) => t.feita ? 'feito' : (STATUS[t.status] && !(t.status === 'np' && t.prazo) && t.status) || (naoProg(t) || t.sem ? 'np' : 'afazer'); // status apagado em outro projeto volta ao automático
// a tarefa mãe calcula o status pelas filhas; dá para escolher outro à mão
const stEtapa = (i) => {
  const e = P.etapas[i], l = daEtapa(i);
  if (etapaFeita(i)) return 'feito';
  if (STATUS[e.status]) return e.status;
  if (!e.prog) return 'np';
  return l.some((t) => t.feita || (t.status && !['afazer', 'parado'].includes(t.status))) ? 'andamento' : 'afazer';
};
// concluir a mãe deixando subtarefas sem fazer: ela fica parada onde está, e o que faltou não cobra prazo
function fecharMae(i) {
  const e = P.etapas[i];
  daEtapa(i).filter((x) => !x.feita).forEach((x) => { fecharRodada(x); if (['entregue', 'parado'].includes(x.status)) x.status = ''; });
  fecharRodada(e);
  calcular(P);
  delete e.parada;
  if (e.prog) e.parada = { de: e.de, prazo: e.prazo, ate: e.ate };
  e.status = 'feito';
  registrar(`concluiu a tarefa mãe "${e.nome}"`);
  calcular(P); desenhar();
}
// embaixo do status só aparece o prazo quando pede atenção
const alertaPrazo = (s) => ['atrasada', 'semana', 'sem-data'].includes(s.k) ? `<span class="sem ${s.k}">${s.txt}</span>` : '';
// "Não programado" escolhido no menu: sai do cronograma (tira as datas, perguntando antes quando há data)
function naoProgramar(t) {
  if (t.ehEtapa) {
    const i = +t.id.slice(1), e = P.etapas[i];
    if (etapaFeita(i)) { desenhar(); return avisar('Ela está concluída. Reabra antes de deixar como não programada.'); }
    if (e.prog) return tirarDoPrazo(i);
    e.status = ''; fecharRodada(e); return desenhar();
  }
  const temData = t.etapa === null ? !!t.prazo : P.etapas[t.etapa].prog && !!datasDe(t);
  const fazer = () => {
    if (t.feita) { t.feita = false; t.feitaEm = ''; t.feitaPor = ''; }
    fecharRodada(t);
    if (t.etapa === null) { t.prazo = ''; t.ini = ''; t.repete = ''; t.status = naoProg(t) ? '' : 'np'; }
    else { if (P.etapas[t.etapa].prog) semDataTarefa(t); t.status = ''; sincMae(t.etapa); }
    registrar(`deixou "${t.nome}" como não programada`); desenhar();
  };
  if (!temData) return fazer();
  desenhar();
  confirmar('Deixar como não programada?', `${t.grupo === 'reuniao' ? 'A data dela sai' : 'As datas dela saem'} (dá para colocar de novo depois). Responsáveis, checklist e comentários continuam.`, t.grupo === 'reuniao' ? 'Tirar a data' : 'Tirar as datas', false, fazer);
}
function mudarStatus(t, v) {
  if (v === 'np') return naoProgramar(t);
  const par = pausaAberta(t);
  if (par && v !== 'parado' && v !== 'feito') return pedirDia('Voltou a andar', 'Em que dia voltou a andar?', 'Registrar', par.de, (dia) => { const n = voltouAAndar(t, dia); avisar(textoAndou(n)); mudarStatus(t, v); });
  if (v === 'entregue') return entregar(t);
  if (v !== 'feito' && rodadaAberta(t)) return pedirDia('Voltou do cliente', 'Em que dia ela voltou para você?', 'Registrar', rodadaAberta(t).de, (dia) => { const n = voltouDoCliente(t, dia); avisar(textoVoltou(n)); mudarStatus(t, v); });
  if (v === 'parado' && !par && podeParar(t)) return parar(t);
  if (t.ehEtapa) {
    const i = +t.id.slice(1), e = P.etapas[i], abertas = daEtapa(i).filter((x) => !x.feita);
    if (v === 'feito') {
      desenhar();
      if (etapaFeita(i)) return;
      if (!abertas.length) return fecharMae(i);
      return confirmar('Concluir a tarefa mãe?', `${abertas.length === 1 ? 'Uma tarefa dela ainda não foi concluída' : `${abertas.length} tarefas dela ainda não foram concluídas`}. Você pode concluir só a mãe (o que falta fica sem concluir e para de cobrar prazo) ou concluir tudo junto.`, 'Concluir tudo', false, () => { e.status = ''; abertas.forEach((x) => mudarFeita(x, true)); desenhar(); }, { rotulo: 'Só a mãe', fn: () => fecharMae(i) });
    }
    if (daEtapa(i).length && !abertas.length) { desenhar(); return avisar('Para mudar o status, reabra alguma tarefa dela.'); }
    if (e.status === 'feito') delete e.parada; // reaberta: volta a calcular as datas
    e.status = v === 'auto' ? '' : v;
    registrar(`mudou o status de "${e.nome}" para ${v === 'auto' ? 'automático' : STATUS[v]}`);
    return desenhar();
  }
  if (v === 'feito') return concluir(t, true);
  if (t.feita) { t.feita = false; t.feitaEm = ''; t.feitaPor = ''; }
  t.status = v === 'afazer' ? '' : v;
  if (t.etapa !== null) sincMae(t.etapa);
  registrar(`mudou o status de "${t.nome}" para ${STATUS[v]}`);
  desenhar();
}


// tarefas selecionadas para mudar juntas (lote.js). A chave leva o projeto: em "Minhas tarefas" elas são de vários.
const SEL = new Set();
const chaveSel = (p, t) => `${p.sid}|${t.ehEtapa ? t.sid : t.id}`;
const caixaSel = (t, p = P) => { const k = chaveSel(p, t); return `<input type="checkbox" class="sel-ck" data-sel="${esc(k)}" ${SEL.has(k) ? 'checked' : ''} aria-label="Selecionar ${esc(t.nome)}" title="Selecionar (Shift: até aqui)">`; };
let NO_MODELO = false; // na tela do modelo (modelo.js), que é a mesma das tarefas
let hojeFixo = false, diaDesenhado = '';
// o programa fica aberto de um dia para o outro: "hoje" acompanha o relógio (no modelo não: lá as datas são de exemplo)
function virarODia() {
  if (NO_MODELO || hojeFixo || iso(HOJE) === iso(diaDoRelogio())) return;
  if (NOVO.inicio === iso(HOJE)) NOVO.inicio = iso(diaDoRelogio());
  HOJE = diaDoRelogio();
}
['pointerdown', 'click', 'change', 'keydown'].forEach((tipo) => document.addEventListener(tipo, virarODia, true)); // antes de qualquer ação
const fmt = (d) => d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : 'sem data';
const hora = (d) => d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

const curta = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const ABERTOS = {};
const MUITAS = 3; // a partir de quantas tarefas no mesmo dia a tela avisa
let PROJETOS = [], GERAL = false, abaGeral = 'minhas';

// ---------------- estado
let aba = 'tarefas', aberta = null, sino = false, proxId = 1, modoImg = null;
const filtro = { quem: 'todos', sit: 'todas', st: 'todos' };
const rasc = {};
const NOVO = { nome: '', arq: true, int: false, inicio: iso(HOJE), uteis: true, pessoas: [], arquiteto: '' };
// modelo do escritório, quem faz o executivo e o administrativo, e o endereço de cada foto (vêm do servidor)
let MODELOS = null;
let ESCRITORIO = ''; // o nome cadastrado em Configurações, para assinar as mensagens prontas
const URLS = {};

const limpo = (n) => n.replace(/^\s*[\dX]{2}(\.\d{2})?\s*-\s*/i, '').replace(/\s*[-–]?\s*INTERIORES\s*$/i, '').trim();
const titulo = (n) => { const l = limpo(n); if (l !== l.toLocaleUpperCase('pt-BR')) return l; const s = l.toLocaleLowerCase('pt-BR'); return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\bevf\b/i, 'EVF').replace(/\brk\b/i, 'RK'); };

// ---------------- montagem a partir dos modelos
function etapasDoModelo(op) {
  const C = MODELOS.combinado ? MODELOS.combinado.etapas : [], I = MODELOS.interiores ? MODELOS.interiores.etapas : [];
  const inicial = (e) => /ATIVIDADES INICIAIS/i.test(e.nome);
  const juntar = (arr) => {
    const v = new Map(), texto = (a) => new Set(a.checklist.map((c) => c.t.trim().toLowerCase()));
    return arr.flatMap((a) => {
      const k = limpo(a.nome).toLowerCase(), antes = v.get(k);
      if (!antes) { v.set(k, a); return [a]; }
      const x = texto(antes), y = texto(a), comum = [...y].filter((l) => x.has(l)).length;
      return comum / Math.max(1, Math.min(x.size, y.size)) < 0.5 ? [{ ...a, nome: a.nome + ' (interiores)' }] : [];
    });
  };
  let lista;
  if (op.arq) {
    const ini = C.filter(inicial);
    lista = ini.length ? [{ ...ini[0], atividades: op.int ? juntar(ini.flatMap((e) => e.atividades)) : ini[0].atividades, bloco: 'Início' }] : [];
    lista = lista.concat(C.filter((e) => e.bloco === 'arq' && !inicial(e)).map((e) => ({ ...e, bloco: 'Arquitetura' })));
    if (op.int) lista = lista.concat(C.filter((e) => e.bloco === 'int' && !inicial(e) && e.atividades.length).map((e) => ({ ...e, bloco: 'Interiores' })));
  } else lista = I.map((e) => ({ ...e, bloco: inicial(e) ? 'Início' : 'Interiores' }));
  return lista;
}
const doModelo = (chaves) => (chaves || []).map((k) => ({ k, url: URLS[k] || '', quem: null, quando: null }));
const nomeTarefa = (n) => n.replace(/^\s*\d+\s*-\s*/, '');
function novaTarefa(grupo, etapa, nome, itens) {
  const limpa = (s) => s.replace(/\(?\[pasta\]\)?/g, '(link da pasta)');
  return { id: proxId++, criadaPor: EU, criadaEm: new Date(), grupo, etapa, nome, resps: null, padrao: null, ini: '', di: null, df: null, sem: false, dur: 0, lag: {}, tipo: {}, prazo: '', status: '', feita: false, img: false, comentarios: [], anexos: [], removida: false, pred: [], repete: '', ancora: '', vezes: [], feitaEm: '', feitaPor: '',
    checklist: (itens || []).map((c) => ({ id: proxId++, t: limpa(c.t), orig: c.orig || '', marca: c.marca !== false, feito: false, por: '', imgs: doModelo(c.img) })) };
}
const DO_ADM = /^(criando projeto cliente|solicitar documenta[çc][õo]es do cliente|assinar contrato)/i;
function criarProjeto(op) {
  const modelo = etapasDoModelo(op);
  const p = { nome: op.nome.trim() || 'Projeto', arq: op.arq, int: op.int, uteis: op.uteis, inicio: op.inicio, pessoas: [...op.pessoas], etapas: [], tarefas: [], log: [], notifs: [], refs: [], responsavel: op.pessoas.includes(op.arquiteto) ? op.arquiteto : op.pessoas[0] || EU };
  modelo.forEach((e, n) => {
    const corridos = e.dias || 1, nome = titulo(e.nome);
    // alteração só entra no cronograma quando a equipe passa a data
    p.etapas.push({ id: 'E' + n, ehEtapa: true, nome, bloco: e.bloco, dur: op.uteis ? Math.max(1, Math.round(corridos * 5 / 7)) : corridos, resps: null, prog: !ALTERACAO.test(nome), lag: 0, tipo: 'FS', apos: 'auto', fixo: '', comentarios: [], checklist: [], anexos: [] });
    e.atividades.forEach((a) => {
      const t = novaTarefa('etapa', n, nomeTarefa(a.nome), a.checklist); t.anexos = doModelo(a.anexos);
      if (QUEM.adm && /atividades iniciais/i.test(e.nome) && DO_ADM.test(t.nome)) t.padrao = [QUEM.adm];
      p.tarefas.push(t);
    });
  });
  const o = (MODELOS[op.arq ? 'combinado' : 'interiores'] || {}).outros || { reuniao: [], acomp: [], cx: [] };
  for (const g of ['reuniao', 'acomp', 'cx']) for (const x of o[g].filter((y) => !/anivers/i.test(y.nome))) p.tarefas.push(novaTarefa(g, null, titulo(x.nome), x.itens.map((t) => ({ t }))));
  for (const t of p.tarefas) if (/follow.?up/i.test(t.nome)) {
    t.repete = 'semana'; t.ancora = op.inicio;
    t.prazo = iso(proxima(t, soma(HOJE, -1)) || HOJE);
  }
  // o que veio do modelo foi criado junto com o projeto
  const quando = new Date(Math.min(Date.now(), deIso(op.inicio).getTime() - 3 * 36e5));
  [...p.tarefas, ...p.etapas].forEach((t) => { t.criadaPor = EU; t.criadaEm = quando; t.doModelo = true; });
  return calcular(p);
}

const maior = (campo) => P.etapas.reduce((m, e) => e[campo] && (!m || e[campo] > m) ? e[campo] : m, null);
const entrega = () => maior('ate');
const entregaPlano = () => maior('planoAte');

// ---------------- tarefas que repetem, e o horário
const REPETE = { '': 'Não repete', dia: 'Todo dia útil', semana: 'Toda semana', quinzena: 'A cada 2 semanas', mes: 'Todo mês', ano: 'Todo ano', custom: 'Personalizado…' };
const UNID = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'], ano: ['ano', 'anos'] };
const PRESET = { dia: [1, 'dia'], semana: [1, 'semana'], quinzena: [2, 'semana'], mes: [1, 'mes'], ano: [1, 'ano'] };
const SEMANA = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const SVG_RELOGIO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>';
const porSemana = (repete, un) => repete === 'semana' || repete === 'quinzena' || (repete === 'custom' && un === 'semana'); // dá para escolher os dias
const regraRep = (t) => { const p = PRESET[t.repete]; return { ...(t.rep || {}), ...(p ? { cada: p[0], un: p[1], dias: p[1] === 'semana' ? t.rep?.dias || [] : [] } : {}) }; };
// as datas da repetição, uma a uma, a partir da primeira
function* serie(t) {
  const a = deIso(t.ancora), r = regraRep(t), cada = Math.max(1, r.cada || 1);
  let ultima = null;
  for (let k = 0; k < 1500; k++) {
    let cand;
    if (r.un === 'dia') cand = [P.uteis ? andar(a, k * cada, true) : soma(a, k * cada)];
    else if (r.un === 'semana') {
      const dias = r.dias?.length ? [...r.dias].sort((x, y) => x - y) : [a.getDay() || 7], segunda = soma(a, -((a.getDay() + 6) % 7));
      cand = dias.map((d) => soma(segunda, 7 * cada * k + d - 1)).filter((d) => d >= a);
    } else {
      const m = dia(a.getFullYear(), a.getMonth() + (r.un === 'ano' ? 12 : 1) * cada * k, 1);
      cand = [dia(m.getFullYear(), m.getMonth(), Math.min(a.getDate(), dia(m.getFullYear(), m.getMonth() + 1, 0).getDate()))];
    }
    for (let d of cand) {
      // aniversário não muda de dia; sábado e domingo ESCOLHIDOS na repetição semanal também ficam onde estão
      if (r.un !== 'ano' && !(r.un === 'semana' && (d.getDay() === 0 || d.getDay() === 6))) while (!util(d)) d = soma(d, 1);
      if (!ultima || d > ultima) { ultima = d; yield d; }
    }
  }
}
function proxima(t, ref) {
  const r = regraRep(t);
  if (r.fim === 'vezes' && t.vezes.length + 1 >= r.vezes) return null;
  for (const d of serie(t)) if (d > ref) return r.fim === 'data' && r.ate && d > deIso(r.ate) ? null : d;
  return null;
}
// concluiu uma que repete: ela anda para a próxima. Devolve false se era a última
function repetir(t) {
  const e = t.etapa === null ? null : P.etapas[t.etapa];
  const antes = e ? (datasDe(t)?.fim || HOJE) : deIso(t.prazo || iso(HOJE));
  if (!t.ancora) t.ancora = iso(antes);
  const prox = proxima(t, antes > HOJE ? antes : HOJE);
  if (!prox || (e && (!e.prog || prox > e.teto))) { setTimeout(() => avisar(prox ? 'Era a última vez: a tarefa mãe termina antes da próxima.' : 'Era a última vez desta repetição.')); return false; }
  t.vezes.unshift({ quando: new Date(), quem: EU, ref: antes });
  if (e) { const a = t.ancora; guardar(t, prox, prox); t.ancora = a; } else { t.prazo = iso(prox); t.ini = ''; }
  t.feita = false; t.status = '';
  t.checklist.forEach((c) => { c.feito = false; c.por = ''; });
  registrar(`concluiu "${t.nome}" de ${fmt(antes)}; a próxima é ${fmt(prox)}`);
  avisar(`Feito. A próxima é ${fmt(prox)}.`);
  return true;
}
function textoRep(t) {
  if (!t.repete) return '';
  const r = regraRep(t);
  let s = t.repete === 'dia' && P && !P.uteis ? 'todo dia' : REPETE[t.repete].toLowerCase();
  if (t.repete === 'custom') {
    s = r.cada > 1 ? `a cada ${r.cada} ${UNID[r.un][1]}` : { dia: 'todo dia', semana: 'toda semana', mes: 'todo mês', ano: 'todo ano' }[r.un];
  }
  if (porSemana(t.repete, r.un) && r.dias?.length) s += ` (${r.dias.map((d) => SEMANA[d]).join(', ')})`;
  if (r.fim === 'data' && r.ate) s += ` até ${fmt(deIso(r.ate))}`;
  if (r.fim === 'vezes') s += `, ${r.vezes} vezes`;
  return s;
}
const textoHora = (h) => h && h.de ? h.de + (h.ate ? `–${h.ate}` : '') : '';
const resumoRel = (t) => [textoHora(t.hora), textoRep(t)].filter(Boolean).join(' · ');
function botaoRelogio(t, classe, semHora) {
  const r = resumoRel(t);
  return `<button class="${classe} relogio ${r ? 'tem' : 'vazio'}" data-ac="relogio" data-t="${t.id}" title="${esc(r || 'Horário e repetição')}" aria-label="${esc(`Horário e repetição de ${t.nome}${r ? `: ${r}` : ''}`)}">${SVG_RELOGIO}${!semHora && textoHora(t.hora) ? `<span>${t.hora.de}</span>` : ''}${t.repete ? ico.repete : ''}</button>`;
}
const campoRel = (t) => campoG('Horário e repetição', `<button class="rel-campo" data-ac="relogio" data-t="${t.id}">${SVG_RELOGIO}<span>${esc(resumoRel(t) || 'Dia inteiro')}</span></button>`);

let relT = null;
// numa subtarefa que ainda não repete, a 1ª vez é o começo dela (ou hoje, se já começou)
const dataDoRel = (t) => { if (t.ehEtapa) return t.prog ? iso(t.prazo) : ''; if (t.etapa === null) return t.prazo || ''; const d = datasDe(t); if (!d) return ''; return iso(t.repete ? d.fim : d.ini >= HOJE ? d.ini : HOJE <= d.fim ? HOJE : d.fim); };
function motivoSemRep(t) {
  if (t.ehEtapa) return 'A tarefa mãe é uma etapa do cronograma e não repete. Para uma reunião que se repete, crie uma subtarefa.';
  if (t.aniv) return 'O aniversário já repete todo ano.';
  if (t.etapa !== null && (t.pred.length || sucessoras(t).length)) return 'Ela está ligada a outra tarefa ("Inicia após" ou "Depois dela vem"). Tire a ligação para poder repetir.';
  return '';
}
function abrirRelogio(t) {
  relT = t;
  const r = t.rep || {}, sem = motivoSemRep(t), data = dataDoRel(t), base = data ? deIso(data) : HOJE;
  const dias = r.dias?.length ? r.dias : [base.getDay() || 7];
  const vai = !t.ehEtapa && t.etapa !== null ? datasDe(t) : null, umDia = !vai || +vai.ini === +vai.fim;
  const op = (v, n, atual) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${n}</option>`;
  const fim = (v) => (r.fim || 'nunca') === v ? 'checked' : '';
  const mae = !t.ehEtapa && t.etapa !== null && P.etapas[t.etapa].prog ? P.etapas[t.etapa] : null;
  const repetirHtml = sem ? `<p class="dim">${sem}</p>` : `
    <fieldset><legend>Repetir</legend>
      ${mae ? `<small class="dim" id="relNaMae">A 1ª vez é em ${data ? fmt(deIso(data)) : 'hoje'} e repete enquanto durar a tarefa mãe (até ${fmt(mae.teto)}).</small>` : ''}
      <select id="relRep" aria-label="Repetir">${Object.keys(REPETE).map((v) => op(v, v === 'dia' && P && !P.uteis ? 'Todo dia' : REPETE[v], t.repete || '')).join('')}</select>
      <div id="relCustom" class="rel-l">a cada <input type="number" id="relCada" min="1" max="99" value="${r.cada || 1}" aria-label="De quanto em quanto"><select id="relUn" aria-label="Unidade">${Object.entries(UNID).map(([v, n]) => op(v, n[1], r.un || 'semana')).join('')}</select></div>
      <div id="relDias" class="rel-dias" role="group" aria-label="Dias da semana"><span class="dim">Em quais dias:</span>${SEMANA.slice(1, 8).map((n, i) => `<label><input type="checkbox" value="${i + 1}" ${dias.includes(i + 1) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
    <fieldset id="relFim"><legend>Termina em</legend>
      <label class="rel-r"><input type="radio" name="relFim" value="nunca" ${fim('nunca')}> Nunca</label>
      <label class="rel-r"><input type="radio" name="relFim" value="data" ${fim('data')}> Em <input type="date" id="relData" value="${r.ate || iso(soma(base, 90))}" aria-label="Data em que termina"></label>
      <label class="rel-r"><input type="radio" name="relFim" value="vezes" ${fim('vezes')}> Após <input type="number" id="relVezes" min="2" max="200" value="${r.vezes || 10}" aria-label="Quantas vezes"> vezes</label></fieldset>`;
  fecharPop(); fecharMenuStatus();
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true" aria-label="Horário e repetição"><div class="caixa rel">
    <h2>Horário e repetição</h2><p class="dim">${t.lote ? `${esc(t.nome)} · o que ficar em branco não muda` : `${esc(nomeLig(t))} · ${umDia ? (data ? `dia ${fmt(deIso(data))}` : 'sem data (se repetir, começa hoje)') : periodo(vai.ini, vai.fim)}`}</p>
    <fieldset><legend>Horário</legend><div class="rel-l"><input type="time" id="relDe" value="${t.hora?.de || ''}" aria-label="Começa às"><span>até</span><input type="time" id="relAte" value="${t.hora?.ate || ''}" aria-label="Termina às"></div>
      <small class="dim">Em branco é o dia inteiro.${umDia ? '' : ' Ela dura vários dias: para uma reunião, deixe o início e o fim no mesmo dia.'}</small></fieldset>
    ${repetirHtml}
    <p id="relResumo" class="rel-resumo" aria-live="polite"></p><p id="relErro" class="rel-erro" role="alert"></p>
    <div class="botoes">${resumoRel(t) || t.lote ? '<button class="rel-tirar" data-rel="tirar">Tirar horário e repetição</button>' : ''}<button data-ac="nao">Cancelar</button><button class="pri" data-rel="ok">Concluir</button></div></div></div>`;
  ajustarRel();
}
function lerRel() {
  const de = $('#relDe').value, ate = $('#relAte').value, hora = de ? { de, ate } : null;
  if (!$('#relRep')) return { hora, repete: relT.repete, rep: relT.rep };
  const repete = $('#relRep').value, fim = document.querySelector('[name=relFim]:checked')?.value || 'nunca', un = $('#relUn').value;
  const rep = repete ? { cada: Math.max(1, +$('#relCada').value || 1), un, dias: porSemana(repete, un) ? [...document.querySelectorAll('#relDias input:checked')].map((c) => +c.value) : [], fim, ate: fim === 'data' ? $('#relData').value : '', vezes: fim === 'vezes' ? Math.max(2, +$('#relVezes').value || 2) : 0 } : null;
  return { hora, repete, rep };
}
function ajustarRel() {
  if (!$('#relDe')) return;
  const v = lerRel();
  if ($('#relRep')) {
    $('#relCustom').hidden = v.repete !== 'custom';
    $('#relDias').hidden = !porSemana(v.repete, $('#relUn').value);
    $('#relFim').hidden = !v.repete;
    if ($('#relNaMae')) $('#relNaMae').hidden = !v.repete;
  }
  const s = resumoRel({ ...relT, hora: v.hora, repete: v.repete, rep: v.rep });
  $('#relResumo').textContent = s ? `Vai ficar: ${s}.` : 'Sem horário e sem repetição.';
  $('#relErro').textContent = '';
}
['input', 'change'].forEach((tipo) => document.addEventListener(tipo, (ev) => { if (ev.target.closest?.('.caixa.rel')) ajustarRel(); }));
// a repetição escolhida não cabe na tarefa mãe: devolve o porquê
function semLugarNaMae(t, v) {
  const mae = !t.ehEtapa && t.etapa !== null && P.etapas[t.etapa].prog ? P.etapas[t.etapa] : null;
  return mae && v.rep?.dias?.length && serie({ ...t, repete: v.repete, rep: v.rep, ancora: dataDoRel(t) || iso(HOJE) }).next().value > mae.teto ? `A tarefa mãe termina em ${fmt(mae.teto)}, antes do primeiro desses dias.` : '';
}
// põe o horário e a repetição (já conferidos) numa tarefa
function aplicarRel(t, v) {
  const primeira = dataDoRel(t) || iso(HOJE), antes = { repete: t.repete, feita: t.feita };
  t.hora = v.hora;
  if (motivoSemRep(t)) return;
  t.repete = v.repete; t.rep = v.rep;
  if (!t.repete) return;
  const marcados = porSemana(t.repete, t.rep?.un) && t.rep?.dias?.length;
  const noDia = (de) => (marcados ? iso(serie({ ...t, ancora: de }).next().value) : de);
  if (t.etapa === null) { t.prazo = noDia(t.prazo || iso(HOJE)); t.ancora = t.prazo; }
  else {
    const vez = noDia(primeira);
    // quem repete é coisa de um dia só
    if ((!antes.repete || vez !== primeira) && P.etapas[t.etapa].prog) guardar(t, deIso(vez), deIso(vez));
    t.ancora = vez;
  }
  if (!antes.repete && t.feita) mudarFeita(t, false);
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-rel]'); if (!b || !relT) return;
  const t = relT, primeira = dataDoRel(t) || iso(HOJE), antes = { hora: t.hora, repete: t.repete, rep: t.rep, ancora: t.ancora, prazo: t.prazo, ini: t.ini, di: t.di, df: t.df, sem: t.sem, feita: t.feita };
  if (b.dataset.rel === 'tirar' && t.lote) { dialogo.innerHTML = ''; relT = null; return void horarioEmLote(null); }
  if (b.dataset.rel === 'tirar') { t.hora = null; if (!t.aniv) { t.repete = ''; t.rep = null; } }
  else {
    const v = lerRel(), erro = !$('#relDe').value && $('#relAte').value ? 'Diga a hora em que começa.'
      : v.hora && v.hora.ate && v.hora.ate <= v.hora.de ? 'O fim precisa ser depois do começo.'
      : v.rep && v.rep.fim === 'data' && !v.rep.ate ? 'Escolha a data em que a repetição termina.' : '';
    if (erro) { $('#relErro').textContent = erro; return; }
    if (t.lote) { dialogo.innerHTML = ''; relT = null; return void horarioEmLote(v); }
    const falta = semLugarNaMae(t, v);
    if (falta) { $('#relErro').textContent = falta; return; }
    aplicarRel(t, v);
  }
  const s = resumoRel(t), eraFeita = antes.feita;
  dialogo.innerHTML = ''; relT = null;
  registrar(`mudou o horário e a repetição de "${t.nome}"`); desenhar();
  desfazer(`"${t.nome}": ${s || 'sem horário e sem repetição'}`, () => { const { feita, ...resto } = antes; Object.assign(t, resto); if (eraFeita && !t.feita) mudarFeita(t, true); calcular(P); desenhar(); });
});

// ---------------- datas de cada tarefa e situação
// faz a tarefa mãe começar em d mexendo nos dias a mais: na ligação que manda e nas que a segurariam depois de d
function porInicioMae(e, d) {
  if (!e.ligs) { e.lag = saltos(e.nat, d, P.uteis) - extraPonte(e, P); return; }
  const alvo = andar(d, -extraPonte(e, P), P.uteis);
  e.ligs.forEach((x) => { if (x === e.manda || x.ini > alvo) x.ref.lag = saltos(x.nat, alvo, P.uteis); });
}
// para mexer à mão numa mãe concluída: solta, mantendo o lugar em que ela está
function soltar(e) {
  if (!e.parada) return;
  if (e.apos === '') e.fixo = iso(e.parada.de); else porInicioMae(e, e.parada.de);
  delete e.parada; // quem chama recalcula, e ela guarda o lugar novo
}

// ---------------- mudar início, fim e ligação
// (`prazo` numa subtarefa do cronograma só existe para a repetição que caiu em sábado ou domingo: os dias úteis não sabem guardar essa data)
const guardar = (t, ini, fim) => { const e = P.etapas[t.etapa]; t.sem = false; t.di = +ini === +e.de ? null : saltos(e.de, ini, P.uteis); t.df = +fim === +e.combinado && !diasCli(t, P.uteis) ? null : saltos(e.de, fim, P.uteis) - diasCli(t, P.uteis); t.prazo = t.repete && +ini === +fim && (fim.getDay() === 0 || fim.getDay() === 6) ? iso(fim) : ''; };
const aumentar = (e, fim) => {
  const de = e.de;
  e.dur = Math.max(1, contar(e.de, fim, P.uteis) - diasCli(e, P.uteis));
  if (e.ligs) e.ligs.forEach((x) => { if (x.tipo === 'FF') x.ref.lag = saltos(andar(P.etapas[x.j].ate, -(e.dur - 1), P.uteis), x.ini, P.uteis); });
  else if (e.apos !== '' && e.tipo === 'FF' && e.depois >= 0) e.lag = saltos(andar(P.etapas[e.depois].ate, -(e.dur - 1), P.uteis), de, P.uteis) - extraPonte(e, P);
};
function fecharMudanca(txt) {
  registrar(txt); desenhar();
  const n = vivas().filter(passaDaMae).length;
  if (n) avisar(`${n === 1 ? '1 tarefa ligada passa' : `${n} tarefas ligadas passam`} do fim da tarefa mãe. Aumente o prazo dela.`);
}
function programar(e) {
  e.prog = true; e.antes = null; e.lag = 0;
  if (e.apos === '' && !e.fixo) e.fixo = iso(passoP(HOJE));
  calcular(P);
  if (e.apos !== '' && e.de < HOJE) { porInicioMae(e, passoP(HOJE)); calcular(P); }
}
function iniciarEtapa(e, d) {
  d = passoP(d);
  if (!e.prog) programar(e);
  if (e.apos === '') e.fixo = iso(d); else porInicioMae(e, d);
  calcular(P);
}
// A subtarefa que passa do fim da mãe leva a mãe junto, e a mãe leva o resto do cronograma (com "Desfazer"). A ligada (`lig`) estica a mãe
// sozinha no cálculo; a sem ligação aumenta os dias dela. Começar antes da mãe continua perguntando.
function cabeNaMae(t, ini, fim, aplicar, lig) {
  const e = P.etapas[t.etapa], antes = fotoDatas(), eraFim = e.ate, eraEntrega = entrega();
  const leva = () => { if (lig || fim <= e.teto) return; aumentar(e, fim); registrar(`mudou o prazo de "${e.nome}"`); calcular(P); };
  if (ini >= e.de) {
    leva(); aplicar();
    if (e.ate > eraFim) desfazer(`"${e.nome}" agora vai até ${fmt(e.ate)}${+entrega() === +eraEntrega ? '' : ` · entrega prevista ${fmt(entrega())}`}`, () => { antes.volta(); registrar(`desfez a mudança de datas de "${t.nome}"`); desenhar(); });
    return;
  }
  desenhar();
  confirmar('Começa antes da tarefa mãe', `"${esc(t.nome)}" começaria em <b>${fmt(ini)}</b>, e <b class="mae">${esc(e.nome)}</b> começa em <b>${fmt(e.de)}</b>. Antecipe primeiro a tarefa mãe.`,
    `Antecipar a mãe para ${curta(ini)}`, false, () => {
      const termina = e.combinado; iniciarEtapa(e, ini); aumentar(e, termina);
      registrar(`mudou o prazo de "${e.nome}"`); calcular(P); leva(); aplicar();
    });
}
// a mãe não termina antes da subtarefa ligada que a empurrou
const avisarEsticada = (e) => { if (e.prog && e.estica) avisar(`"${tarefa(e.estica).nome}" termina em ${fmt(e.prazo)}, e "${e.nome}" vai junto. Para terminar antes, adiante essa tarefa.`); };
// os dias que aparecem na linha da mãe: os dela, ou os que ela leva de verdade quando uma subtarefa a empurrou
const diasMae = (e) => (e.estica ? Math.max(1, contar(e.de, e.prazo, P.uteis) - diasCli(e, P.uteis)) : e.dur);
function mudarData(t, campo, valor) {
  return t.ehEtapa ? mudarDataEtapa(t, campo, valor) : mudarDataTarefa(t, campo, valor);
}
function mudarDataEtapa(e, campo, valor) {
  const i = +e.id.slice(1), nova = !e.prog;
  if (valor && campo === 'fim' && !nova) {
    const fim = voltaP(deIso(valor));
    if (fim < e.de) { desenhar(); return avisar(`${e.nome} começa em ${fmt(e.de)}. Para terminar antes, mude primeiro o início.`); }
    // concluída: o fim é o registro dela, fica o dia escolhido
    if (etapaFeita(i)) { e.parada = { de: e.de, prazo: fim, ate: fim }; calcular(P); return fecharMudanca(`mudou o fim de "${e.nome}" para ${fmt(fim)}`); }
    // o tempo com o cliente soma no fim: antes disso não cabe, e é melhor dizer do que pular para outra data
    const cli = diasCli(e, P.uteis), cedo = avancar(e.de, cli, P.uteis);
    if (cli && fim < cedo) { desenhar(); return avisar(`${e.nome} ficou ${cli} ${palavraDias(cli)} com o cliente, e esse tempo soma no Fim: o mais cedo é ${fmt(cedo)}. Se o dia da entrega ou da volta está errado, corrija na aba Entregas.`); }
  }
  if (valor) soltar(e);
  if (!valor) { desenhar(); if (e.prog && ALTERACAO.test(e.nome) && !daEtapa(i).some((t) => t.feita)) return tirarDoPrazo(i); return avisar('A tarefa mãe monta o cronograma e precisa de datas. Mude a data ou os dias.'); }
  if (campo === 'ini') { iniciarEtapa(e, deIso(valor)); return fecharMudanca(`${nova ? 'programou' : 'mudou o início de'} "${e.nome}" para ${fmt(e.de)}`); }
  // só o fim, sem início: é uma tarefa de um dia só, que começa e termina na mesma data
  if (nova) { iniciarEtapa(e, deIso(valor)); aumentar(e, e.de); calcular(P); return fecharMudanca(`programou "${e.nome}" para ${fmt(e.de)}`); }
  const fim = voltaP(deIso(valor));
  if (fim < e.de) { const de = e.de; if (nova) e.prog = false; desenhar(); return avisar(`${e.nome} começa em ${fmt(de)}. Para terminar antes, mude primeiro o início.`); }
  aumentar(e, fim); calcular(P);
  fecharMudanca(`${nova ? 'programou' : 'mudou o fim de'} "${e.nome}" para ${fmt(fim)}`);
  avisarEsticada(e);
}
function mudarDataTarefa(t, campo, valor) {
  if (valor && t.sem && t.pred.length && !t.feita) t.sem = false;
  const atual = datasDe(t), qual = campo === 'ini' ? 'o início' : 'o fim';
  if (t.etapa === null) {
    if (!valor) { if (campo === 'ini') t.ini = ''; else { t.prazo = ''; t.ini = ''; t.repete = ''; } return fecharMudanca(`tirou a data de "${t.nome}"`); }
    const d = deIso(valor), dur = atual ? contar(atual.ini, atual.fim, P.uteis) : 1;
    if (campo === 'ini') { t.ini = valor; if (!t.prazo || deIso(t.prazo) < d) t.prazo = iso(andar(d, Math.max(0, dur - 1), P.uteis)); }
    else { t.prazo = valor; if (t.ini >= valor) t.ini = ''; }
    if (t.repete) t.ancora = t.prazo;
    return fecharMudanca(`mudou ${qual} de "${t.nome}" para ${fmt(d)}`);
  }
  const e = P.etapas[t.etapa];
  // concluída: as datas são o registro dela, mudam sem mexer na mãe
  if (t.feita) {
    const d = valor && (campo === 'ini' ? passoP(deIso(valor)) : voltaP(deIso(valor)));
    let ini = atual?.ini, fim = atual?.fim;
    if (!valor) { if (campo === 'ini') ini = fim; else ini = fim = null; }
    else if (campo === 'ini') { fim = fim && fim >= d ? fim : d; ini = d; }
    else { ini = ini && ini <= d ? ini : d; fim = d; }
    t.parada = fim ? { ini: iso(ini), fim: iso(fim) } : { ini: '', fim: '' };
    return fecharMudanca(`mudou ${qual} de "${t.nome}"`);
  }
  if (!e.prog) { desenhar(); return avisar(`Coloque primeiro as datas da tarefa mãe (${e.nome}).`); }
  if (!valor) {
    if (campo === 'fim') semDataTarefa(t);
    else if (atual?.lig) t.pred.forEach((id) => { t.lag[id] = 0; });
    else t.di = null;
    return fecharMudanca(`apagou ${qual} de "${t.nome}"`);
  }
  const dur = atual ? contar(atual.ini, atual.fim, P.uteis) : 1;
  if (campo === 'ini') {
    const d = passoP(deIso(valor));
    const fim = atual?.lig || !atual || d > atual.fim ? andar(d, dur - 1, P.uteis) : atual.fim;
    return cabeNaMae(t, d, fim, () => {
      // ligada: mexer no início só muda a ligação
      if (atual?.lig) { const l = ligacoes(t), m = mandante(l); l.forEach((x) => { if (x === m || inicioPela(x) > d) t.lag[x.p.id] = saltos(x.nat, d, P.uteis) - x.extra; }); }
      else guardar(t, d, fim);
      fecharMudanca(`mudou o início de "${t.nome}" para ${fmt(d)}`);
    }, atual?.lig);
  }
  const d = voltaP(deIso(valor));
  if (atual?.lig) {
    if (d < atual.ini) { desenhar(); return avisar(`Ela começa em ${fmt(atual.ini)} por causa da ligação. Para terminar antes, mude primeiro o início.`); }
    return cabeNaMae(t, atual.ini, d, () => {
      const ini = datasDe(t).ini, quem = mandante(ligacoes(t)).p.id;
      t.dur = Math.max(1, contar(ini, d, P.uteis) - diasCli(t, P.uteis));
      ligacoes(t).forEach((x) => { if (x.p.id === quem || inicioPela(x) > ini) t.lag[x.p.id] = saltos(x.nat, ini, P.uteis) - x.extra; });
      fecharMudanca(`mudou o fim de "${t.nome}" para ${fmt(d)}`); }, true);
  }
  const ini = atual && atual.ini <= d ? atual.ini : d;
  cabeNaMae(t, ini, d, () => { guardar(t, ini, d); fecharMudanca(`mudou o fim de "${t.nome}" para ${fmt(d)}`); });
}
function ligar(suc, pred) {
  const e = P.etapas[suc.etapa], pd = datasDe(pred), atual = datasDe(suc);
  const aplicar = (dur) => { suc.pred.push(pred.id); suc.lag[pred.id] = 0; suc.tipo[pred.id] = 'FS'; suc.dur = dur; suc.sem = false; fecharMudanca(`"${suc.nome}" passou a depender de "${pred.nome}"`); };
  if (suc.feita) return aplicar(atual ? contar(atual.ini, atual.fim, P.uteis) : suc.dur || 1);
  if (!e.prog || !pd) return aplicar(suc.dur || 1);
  const nat = passoP(soma(pd.ate, 1)), ini = nat < e.de ? e.de : nat;
  const dur = atual?.lig ? suc.dur : atual && suc.df !== null ? contar(atual.ini, atual.fim, P.uteis) : ini <= e.combinado ? contar(ini, e.combinado, P.uteis) : 1;
  cabeNaMae(suc, ini, andar(ini, dur - 1, P.uteis), () => aplicar(dur), true);
}
// a que perdeu a ligação fica onde estava; se ela é que empurrava a mãe, a mãe também fica
function segurar(t, d) {
  const i = t.etapa, e = P.etapas[i];
  if (d.fim > e.teto && !etapaFeita(i)) { aumentar(e, d.fim); calcular(P); }
  guardar(t, d.ini, d.fim);
}
function desligar(suc, id, quieto) {
  const antes = datasDe(suc), e = P.etapas[suc.etapa], outra = tarefa(id);
  suc.pred = suc.pred.filter((x) => x !== id); delete suc.lag[id]; delete suc.tipo[id];
  // sem ligação nenhuma, fica onde estava
  if (antes?.lig && !ligacoes(suc).length && e.prog) segurar(suc, antes);
  if (!quieto) fecharMudanca(`tirou a ligação entre "${outra.nome}" e "${suc.nome}"`);
}
function mudarApos(e, v) {
  if (v === '') { e.fixo = iso(e.de || passoP(HOJE)); e.apos = ''; e.tambem = []; }
  else { e.apos = v === 'auto' ? 'auto' : +v; e.tambem = (e.tambem || []).filter((l) => l.i !== e.apos); }
  e.lag = 0; e.pontes = []; delete e.parada; calcular(P);
  fecharMudanca(`mudou a ligação de "${e.nome}"`);
}

function situacao(prazo, feita) {
  if (feita) return { k: 'feita', txt: 'Feita' };
  if (!prazo) return { k: 'sem-data', txt: 'Sem data' };
  const n = Math.round((deIso(prazo) - HOJE) / 864e5);
  if (n < 0) return { k: 'atrasada', txt: `Atrasada ${-n} ${n === -1 ? 'dia' : 'dias'}` };
  if (n <= 7) return { k: 'semana', txt: n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : `Vence em ${n} dias` };
  return { k: 'noprazo', txt: 'No prazo' };
}
const NAO_PROG = { k: 'nao-prog', txt: 'Não programada' };
const sit = (t) => ficouDeFora(t) ? { k: 'nao-prog', txt: 'Tarefa mãe concluída' } : !t.feita && rodadaAberta(t) ? comCliente(t) : !t.feita && pausaAberta(t) ? comParado(pausaAberta(t)) : !t.feita && (naoProg(t) || (t.sem && t.etapa !== null)) ? NAO_PROG : situacao(prazoDe(t), t.feita);
const sitEtapa = (i) => !P.etapas[i].prog ? NAO_PROG : !etapaFeita(i) && rodadaAberta(P.etapas[i]) ? comCliente(P.etapas[i]) : pausaDaMae(i) ? comParado(pausaDaMae(i)) : situacao(iso(P.etapas[i].prazo), etapaFeita(i));

const ehMeu = (t) => respsDe(t).includes(EU);
const nomes = (ids) => ids.map((id) => U(id).nome).join(', ');
function botaoResp(t, comNomes) {
  if (P.pessoal) return `<span class="quem so-eu">${avatar(EU)}<span>${esc(U(EU).nome)}</span></span>`; // só a própria pessoa vê: não há para quem passar
  if (semEscolha(t)) return `<button class="quem vazio" data-ac="quem" data-t="${t.id}" title="Sem escolha, fica com o arquiteto responsável do projeto">Do projeto</button>`;
  if (!respsDe(t).length) return `<button class="quem vazio" data-ac="quem" data-t="${t.id}">Sem responsável</button>`;
  const ids = respsDe(t), texto = ids.length === 1 ? U(ids[0]).nome : comNomes ? nomes(ids) : '';
  return `<button class="quem" data-ac="quem" data-t="${t.id}" title="${esc(nomes(ids))}" aria-label="Responsáveis: ${esc(nomes(ids))}">${ids.slice(0, 3).map(avatar).join('')}${ids.length > 3 ? `<b>+${ids.length - 3}</b>` : ''}${texto ? `<span>${esc(texto)}</span>` : ''}</button>`;
}
let menu = null;
// no modelo, quem ninguém escolheu fica "Do projeto": o menu vem vazio em vez de mostrar o responsável automático
const semEscolha = (t) => NO_MODELO && !t.resps && !t.padrao && (!!t.ehEtapa || t.etapa === null || !P.etapas[t.etapa].resps);
function desenharMenu() {
  extra.querySelector('.menu-quem')?.remove();
  if (!menu) return;
  const t = tarefa(menu.id); if (!t) { menu = null; return; }
  const ids = semEscolha(t) ? [] : respsDe(t), d = document.createElement('div');
  d.className = 'menu-quem'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Responsáveis');
  d.innerHTML = `<b>Responsáveis</b>${P.pessoas.map((id) => `<label><input type="checkbox" data-mudar="quem" data-t="${t.id}" data-v="${id}" ${ids.includes(id) ? 'checked' : ''}>${avatar(id)} ${U(id).nome}</label>`).join('')}
    <div class="botoes">${t.resps ? `<button class="peq" data-ac="quemAuto" data-t="${t.id}">Voltar ao automático</button>` : ''}<button class="peq pri" data-ac="quemFechar">Pronto</button></div>`;
  extra.appendChild(d);
  const larg = d.offsetWidth, alt = d.offsetHeight;
  d.style.left = Math.max(8, Math.min(menu.x, innerWidth - larg - 8)) + 'px';
  d.style.top = Math.max(8, menu.y + alt > innerHeight - 8 ? menu.topo - alt - 4 : menu.y) + 'px';
}
const onde = (t) => P.pessoal ? 'Sem projeto: só você vê' : t.etapa !== null ? `${P.etapas[t.etapa].bloco} · ${P.etapas[t.etapa].nome.toLocaleUpperCase('pt-BR')}` : { avulsa: 'Tarefa avulsa', reuniao: 'Reuniões e visitas', acomp: 'Alterações', cx: 'CX' }[t.grupo];

const dependeDe = (a, b) => a.pred.some((id) => id === b.id || (tarefa(id) && dependeDe(tarefa(id), b)));
function mudarFeita(t, feita) {
  if (feita && t.repete && repetir(t)) return;
  if (feita) fecharRodada(t);
  t.feita = feita; t.feitaHora = feita ? new Date() : null; t.feitaEm = feita ? iso(HOJE) : ''; t.feitaPor = feita ? EU : ''; t.status = '';
  if (feita) recem.add(t.id);
  if (t.etapa !== null) {
    const i = t.etapa;
    if (!etapaFeita(i)) sincMae(i);
    else if (rodadaAberta(P.etapas[i])) { fecharRodada(P.etapas[i]); P.etapas[i].status = ''; }
  }
  registrar(`${feita ? 'concluiu' : 'reabriu'} "${t.nome}"`);
}
function concluir(t, feita) {
  if (feita && pendentes(t).length) return confirmar('Concluir antes da anterior?', `"${esc(pendentes(t)[0].nome)}" ainda não foi concluída. Concluir assim mesmo?`, 'Concluir', false, () => { mudarFeita(t, true); desenhar(); });
  mudarFeita(t, feita); desenhar();
}
// ---------------- tipos de ligação: FS (uma depois da outra), SS (começam juntas), FF (terminam juntas)
const TIPOS = { FS: 'FS · começa ao terminar', SS: 'SS · começam juntas', FF: 'FF · terminam juntas' };
const textoLag = (tipo, n) => `${tipo || 'FS'}${n ? `${n > 0 ? '+' : '-'}${Math.abs(n)}` : ''}`;
const palavraDias = (n) => P.uteis ? (n === 1 ? 'dia útil' : 'dias úteis') : (n === 1 ? 'dia' : 'dias');
function fraseLag(tipo, n, quem) {
  const verbo = tipo === 'FF' ? 'termina' : 'começa', ref = tipo === 'SS' ? 'do começo' : 'do fim';
  if (!n) return tipo === 'SS' ? 'começam juntas' : tipo === 'FF' ? 'terminam juntas' : `${quem} começa logo depois do fim`;
  return `${quem} ${verbo} ${Math.abs(n)} ${palavraDias(Math.abs(n))} ${n > 0 ? 'depois' : 'antes'} ${ref}`;
}
const TIPOS_DE = { FS: 'começa no término', SS: 'começa junto', FF: 'termina junto' };
const opcoesTipo = (atual) => Object.keys(TIPOS).map((v) => `<option value="${v}" ${v === (atual || 'FS') ? 'selected' : ''}>${TIPOS_DE[v]}</option>`).join('');
// ---------------- ligações: "Inicia após" e "Depois dela vem"
let maisLig = '';
const SVG_IR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
const nomeLig = (x) => `${numero(x) ? numero(x) + ' ' : ''}${x.nome}`;
const podeAntes = (t, atual) => (x) => x === atual || (!x.repete && x.etapa <= t.etapa && !t.pred.includes(x.id) && !dependeDe(x, t));
const podeDepois = (t, atual) => (x) => x === atual || (!x.repete && x.etapa >= t.etapa && !x.pred.includes(t.id) && !dependeDe(t, x));
function opcoesLig(t, vale, atual) {
  const g = new Map();
  vivas().filter((x) => x.etapa !== null && x.id !== t.id && vale(x)).forEach((x) => { const k = onde(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
  return [...g].map(([k, v]) => `<optgroup label="${esc(k)}">${v.map((x) => `<option value="${x.id}" ${x === atual ? 'selected' : ''}>${esc(nomeLig(x))}</option>`).join('')}</optgroup>`).join('');
}
const botaoIr = (id, nome) => `<button class="lig-ir" data-ac="abrir" data-t="${id}" title="Ir para a tarefa" aria-label="Ir para a tarefa ${esc(nome)}">${SVG_IR}</button>`;
const SVG_MAIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';
// uma linha por ligação: tarefa, ir, como funciona, delay, tirar e (na última) mais uma
function itemLig(t, outra, lado, mais) {
  const suc = lado === 'pred' ? t : outra, pred = lado === 'pred' ? outra : t;
  const tipo = suc.tipo[pred.id] || 'FS', n = suc.lag[pred.id] || 0, nome = esc(outra.nome);
  return `<div class="lg-item">
    <select class="lg-quem" data-mudar="${lado === 'pred' ? 'trocaPred' : 'trocaSuc'}" data-t="${t.id}" data-i="${outra.id}" title="${nome}" aria-label="Trocar a tarefa ${nome}">${opcoesLig(t, (lado === 'pred' ? podeAntes : podeDepois)(t, outra), outra)}</select>
    ${botaoIr(outra.id, outra.nome)}
    <select class="lg-tipo" data-mudar="tipo" data-t="${suc.id}" data-i="${pred.id}" aria-label="Como a ligação com ${nome} funciona">${opcoesTipo(tipo, lado)}</select>
    <label class="lg-delay">delay<input type="number" step="1" value="${n}" data-mudar="lag" data-t="${suc.id}" data-i="${pred.id}" aria-label="Delay em dias da ligação com ${nome}"></label>
    <button class="x lg-x" data-ac="tirarDep" data-t="${suc.id}" data-i="${pred.id}" aria-label="Tirar ligação com ${nome}" title="Tirar ligação">${ico.x}</button>
    ${mais ? `<button class="lg-mais" data-mais="${mais}" title="Adicionar outra tarefa" aria-label="Adicionar outra tarefa">${SVG_MAIS}</button>` : ''}
    ${n ? `<small class="dim">${fraseLag(tipo, n, lado === 'pred' ? 'esta' : 'ela')}</small>` : ''}</div>`;
}
// sem ligação própria, a subtarefa que acompanha a mãe começa depois da etapa de antes
function etapaAntesDe(t) {
  if (t.etapa === null || t.pred.length || t.sem || (t.di !== null && t.di !== undefined)) return null;
  const e = P.etapas[t.etapa];
  if (e.apos === '') return null;
  const j = e.prog && e.depois >= 0 ? (e.manda ? e.manda.j : e.depois) : antDecl(t.etapa);
  return j >= 0 ? P.etapas[j] : null;
}
function colunaLig(t, lado, titulo, vazio) {
  const lista = lado === 'pred' ? t.pred.map(tarefa).filter((x) => x && !x.removida) : sucessoras(t);
  const chave = `${t.id}:${lado}`, pedindo = maisLig === chave;
  const mae = lado === 'pred' && !lista.length ? etapaAntesDe(t) : null;
  const opcoes = () => opcoesLig(t, (lado === 'pred' ? podeAntes : podeDepois)(t, null));
  const escolher = (primeira, classe) => `<select class="${classe}" data-mudar="${lado === 'pred' ? 'addPred' : 'addSuc'}" data-t="${t.id}" data-chave="${chave}" aria-label="${vazio}"><option value="">${primeira}</option>${opcoes()}</select>`;
  let corpo = lista.map((x, k) => itemLig(t, x, lado, k === lista.length - 1 && !pedindo ? chave : '')).join('');
  if (mae) corpo = `<div class="lg-item">${escolher(`${esc(nomeLig(mae))} · pela tarefa mãe`, 'lg-quem')}${botaoIr(mae.id, mae.nome)}</div>`;
  else if (!lista.length || pedindo) corpo += `<div class="lg-item">${escolher(`＋ ${vazio}`, 'lg-quem lg-nova')}</div>`;
  return `<div class="lg-grupo"><label>${titulo}</label><div>${corpo}</div></div>`;
}
function dependencias(t) {
  if (t.repete) return '<section data-sec="lig" class="lg"><h3>Ligações</h3><p class="dim">Tarefa que repete não se liga a outras. Para ligar, tire a repetição em "Horário e repetição".</p></section>';
  return `<section data-sec="lig" class="lg"><h3>Ligações</h3>
    ${colunaLig(t, 'pred', 'Inicia após:', 'Escolher a tarefa que vem antes')}
    ${colunaLig(t, 'suc', 'Depois dela vem:', 'Escolher a tarefa que vem depois')}
  </section>`;
}

// aplica uma troca de ligação sem deixar a subtarefa passar da mãe
function comLigacao(suc, mudar, feito) {
  const foto = () => ({ pred: [...suc.pred], tipo: { ...suc.tipo }, lag: { ...suc.lag }, dur: suc.dur, pontes: [...(suc.pontes || [])] });
  const antes = foto(), e = P.etapas[suc.etapa], volta = () => Object.assign(suc, { pred: [...antes.pred], tipo: { ...antes.tipo }, lag: { ...antes.lag }, dur: antes.dur, pontes: [...antes.pontes] });
  const aplicar = () => { mudar(); feito(); };
  mudar();
  const l = ligacoes(suc);
  if (suc.feita || suc.sem || !e.prog || !l.length) { volta(); return aplicar(); }
  const m = mandante(l); let ini = inicioPela(m);
  if (ini < e.de && m.p.etapa !== suc.etapa) ini = e.de;
  const fim = andar(ini, (suc.dur || 1) - 1 + diasCli(suc, P.uteis), P.uteis);
  volta();
  cabeNaMae(suc, ini, fim, aplicar, true);
}
function trocarPred(suc, velho, novo) {
  const tipo = suc.tipo[velho.id] || 'FS', lag = suc.lag[velho.id] || 0;
  comLigacao(suc, () => {
    suc.pred[suc.pred.indexOf(velho.id)] = novo.id;
    delete suc.tipo[velho.id]; delete suc.lag[velho.id];
    suc.tipo[novo.id] = tipo; suc.lag[novo.id] = lag;
    suc.pontes = (suc.pontes || []).filter((x) => x.i !== velho.id);
  }, () => fecharMudanca(`"${suc.nome}" passou a vir depois de "${novo.nome}"`));
}
function trocarSuc(pred, velho, novo) {
  const tipo = velho.tipo[pred.id] || 'FS', lag = velho.lag[pred.id] || 0, atual = datasDe(novo);
  comLigacao(novo, () => {
    if (!atual?.lig) novo.dur = atual ? Math.max(1, contar(atual.ini, atual.fim, P.uteis) - diasCli(novo, P.uteis)) : novo.dur || 1;
    novo.pred.push(pred.id); novo.tipo[pred.id] = tipo; novo.lag[pred.id] = lag;
  }, () => { desligar(velho, pred.id, true); fecharMudanca(`depois de "${pred.nome}" agora vem "${novo.nome}"`); });
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-mais]'); if (!b) return;
  maisLig = b.dataset.mais; desenhar();
  const s = document.querySelector(`[data-chave="${maisLig}"]`); if (!s) return;
  s.focus(); try { s.showPicker(); } catch { /* navegador sem abrir sozinho */ }
});

// as outras tarefas mãe de que esta também depende, uma linha para cada, e o botão de pôr mais uma
function maisLigsMae(e) {
  const i = +e.id.slice(1), j = antDecl(i);
  if (e.apos === '' || j < 0) return '';
  const lista = e.tambem || [], usadas = new Set(lista.map((l) => l.i));
  const opcoes = (atual) => P.etapas.slice(0, i).map((x, n) => (n === atual || (n !== j && !usadas.has(n)) ? `<option value="${n}" ${n === atual ? 'selected' : ''}>${esc(`${x.bloco} · ${x.nome}`)}</option>` : '')).join('');
  const linhas = lista.map((l, k) => P.etapas[l.i] ? `<div class="campos lig-outra"><div><label>E também após:</label><div class="lig-item lig-mae"><div class="lig-l1"><select data-mudar="maeQuem" data-t="${e.id}" data-k="${k}" aria-label="Trocar a tarefa mãe">${opcoes(l.i)}</select>${botaoIr('E' + l.i, P.etapas[l.i].nome)}<button class="x" data-ac="maeTirar" data-t="${e.id}" data-k="${k}" title="Tirar ligação" aria-label="Tirar a ligação com ${esc(P.etapas[l.i].nome)}">${ico.x}</button></div></div></div><div><label>Tipo</label><select data-mudar="maeTipo" data-t="${e.id}" data-k="${k}">${opcoesTipo(l.tipo)}</select></div><div><label>Delay (dias)</label><input type="number" step="1" value="${l.lag}" data-mudar="maeLag" data-t="${e.id}" data-k="${k}" aria-label="Delay em dias da ligação"></div></div>` : '').join('');
  const chave = `${e.id}:mae`, sobra = opcoes(-1);
  const mais = !sobra ? '' : maisLig === chave
    ? `<select class="lig-outra-nova" data-mudar="maeAdd" data-t="${e.id}" data-chave="${chave}" aria-label="Escolher a outra tarefa mãe"><option value="">Escolher a outra tarefa mãe</option>${sobra}</select>`
    : `<button class="peq lig-outra-mais" data-mais="${chave}">${SVG_MAIS}Adicionar outra</button>`;
  return linhas + mais;
}
function mudarMais(e, txt, fn) { fn(e.tambem = (e.tambem || []).map((l) => ({ ...l }))); calcular(P); fecharMudanca(txt); }
function fraseLigMae(e) {
  if (e.apos === '') return 'Sem ligação: fica na data escolhida, mesmo que as outras mudem.';
  if (!e.prog) return 'Vale quando a etapa tiver datas.';
  if (e.depois < 0) return 'Contado a partir da data inicial do projeto.';
  if (e.ligs) return `Começa quando a última delas deixar. Hoje quem segura é <b class="mae">${esc(P.etapas[e.manda.j].nome)}</b>.`;
  return `${fraseLag(e.tipo || 'FS', e.lag, 'Esta')} · com <b class="mae">${esc(P.etapas[e.depois].nome)}</b>.`;
}
function camposLigEtapa(e) {
  const i = +e.id.slice(1), op = (v, n) => `<option value="${v}" ${String(e.apos) === String(v) ? 'selected' : ''}>${esc(n)}</option>`;
  const antes = P.etapas.slice(0, i).map((x, n) => op(n, `${x.bloco} · ${x.nome}`)).join('');
  return `<div class="campos"><div><label>Inicia após:</label><div class="lig-item lig-mae"><div class="lig-l1"><select data-mudar="apos" data-t="${e.id}">${op('auto', 'A etapa anterior (automático)')}${antes}${op('', 'Nada: data fixa')}</select>${e.apos !== '' && antDecl(i) >= 0 ? botaoIr('E' + antDecl(i), P.etapas[antDecl(i)].nome) : ''}</div></div></div>${e.apos === '' ? '' : `<div><label>Tipo</label><select data-mudar="tipo" data-t="${e.id}">${opcoesTipo(e.tipo)}</select></div><div><label>Delay (dias)</label><input type="number" step="1" value="${e.lag}" data-mudar="lag" data-t="${e.id}" aria-label="Delay em dias da ligação"></div>`}</div>
    ${maisLigsMae(e)}<p class="dim">${fraseLigMae(e)}</p>`;
}
const ligacaoEtapa = (e) => `<section data-sec="lig"><h3>Ligação</h3>${camposLigEtapa(e)}</section>`;
// muda o tipo ou os dias de uma ligação, sem deixar a subtarefa passar da mãe
function mudarLigacao(t, id, tipo, n) {
  const feito = () => fecharMudanca(`mudou a ligação de "${t.nome}" para ${textoLag(tipo, n)}`);
  if (t.ehEtapa) { delete t.parada; t.tipo = tipo; t.lag = n; calcular(P); return feito(); }
  delete t.parada;
  const antes = [t.tipo[id], t.lag[id] || 0], por = (a, b) => { t.tipo[id] = a; t.lag[id] = b; };
  por(tipo, n);
  const l = ligacoes(t), e = P.etapas[t.etapa];
  if (!e.prog || !l.length) return feito();
  const m = mandante(l);
  let ini = inicioPela(m);
  if (ini < e.de && m.p.etapa !== t.etapa) ini = e.de;
  const fim = andar(ini, (t.dur || 1) - 1, P.uteis);
  por(...antes);
  cabeNaMae(t, ini, fim, () => { por(tipo, n); feito(); }, true);
}
const mudarLag = (t, id, n) => mudarLigacao(t, id, (t.ehEtapa ? t.tipo : t.tipo[id]) || 'FS', n);
// mudar o tipo zera a folga: "FS+3" não quer dizer o mesmo que "SS+3"
const mudarTipo = (t, id, tipo) => mudarLigacao(t, id, tipo, 0);

// ---------------- semana e minhas tarefas
const GRUPOS = [['atrasadas', 'Atrasadas'], ['hoje', 'Para hoje'], ['semana', 'Para esta semana'], ['mes', 'Para este mês'], ['depois', 'Mais para a frente'], ['cliente', 'Com o cliente'], ['parado', 'Parado'], ['sem', 'Sem data']];
const grupoDe = (x) => x.cli ? 'cliente' : x.par ? 'parado' : qualGrupo(x.data);
const meusDoProjeto = (pi) => vivas().filter((t) => faltaPara(t, EU) || (t.feita && recem.has(t.id) && !t.aniv && ehMeu(t))).map((t) => {
  const e = t.etapa === null ? null : P.etapas[t.etapa];
  const d = datasDe(t);
  return { t, pi, proj: P.nome, cli: !t.feita && !!rodadaAberta(t), par: !t.feita && !!pausaAberta(t), data: prazoDe(t), ini: d ? iso(d.ini) : '', resps: respsDe(t), mae: e && { nome: e.nome, bloco: e.bloco, prazo: e.prog ? iso(e.prazo) : '' } };
});
const chaveDe = (x) => x.mae ? `${x.pi}:${x.t.etapa}` : `${x.pi}:t${x.t.id}`;
const urgentes = (itens) => new Set(itens.filter((x) => !x.t.feita && ['atrasadas', 'hoje', 'semana'].includes(grupoDe(x))).map(chaveDe)).size;
function pilulaDe(x) {
  if (x.pi < 0) return pilula(x.t);
  const antes = P; P = PROJETOS[x.pi];
  const html = pilula(x.t).replace('<button ', `<button data-p="${x.pi}" `);
  P = antes; return html;
}
function linhaMinha(x, geral) {
  if (!geral) return linha(x.t, !x.mae); // dentro do projeto: a mesma linha da aba Tarefas (troca responsável, datas e status aqui mesmo)
  const t = x.t, dp = x.pi >= 0 ? `data-p="${x.pi}"` : ''; // dentro de um projeto aberto não há lista de projetos
  return `<div class="tl min ${t.feita ? 'feita' : ''} ${!t.feita && !x.data ? 'falta' : ''}">
    ${caixaSel(t, x.pi >= 0 ? PROJETOS[x.pi] : P)}
    <button class="tl-nome" data-ac="${geral ? 'irPara' : 'abrir'}" data-t="${t.id}" ${dp}>${num(t, x.pi >= 0 ? PROJETOS[x.pi] : undefined)}${esc(t.nome)}${x.mae ? '' : `<small class="dim">${geral ? esc(x.proj) : ''}${t.repete ? ` ${ico.repete} ${textoRep(t)}` : ''}</small>`}</button>
    <span class="c-quem">${x.resps.length > 1 ? x.resps.map(avatar).join('') : ''}</span>
    <span class="c-st">${pilulaDe(x)}</span>
    <span class="dim c-quando">${x.data ? periodo(deIso(x.ini || x.data), deIso(x.data)) : 'sem data'}${textoHora(t.hora) ? ` · ${textoHora(t.hora)}` : ''}</span></div>`;
}
function gruposDeMinhas(itens, geral) {
  if (!itens.length) return '<p class="dim">Nada pendente no seu nome.</p>';
  return GRUPOS.map(([g, nomeG]) => {
    const v = itens.filter((x) => grupoDe(x) === g).sort((a, b) => ((a.data || '') + (a.t?.hora?.de || '')).localeCompare((b.data || '') + (b.t?.hora?.de || '')));
    if (!v.length) return '';
    const caixas = new Map();
    v.forEach((x) => { const k = x.lembrete ? `L:${x.t.id}` : x.mae ? `G${g}:${x.pi}:${x.t.etapa}` : g === 'sem' ? `S${x.pi}` : `L${x.pi}:${x.t.id}`; if (!caixas.has(k)) caixas.set(k, []); caixas.get(k).push(x); });
    const html = [...caixas].map(([k, l]) => {
      const falta = l.filter((x) => !x.t.feita).length, cls = `etapa ${falta ? '' : 'feita'} ${g === 'sem' && falta ? 'falta' : ''}`, x = l[0];
      if (k[0] === 'L') return `<div class="${cls}">${linhaMinha(x, geral)}</div>`;
      const aberto = estaAberto(k, ['atrasadas', 'hoje', 'semana', 'cliente'].includes(g) || !!PROJETOS[x.pi]?.pessoal);
      const nome = x.mae ? `<span class="num">${doisD(x.t.etapa + 1)}</span><span class="mae">${esc(x.mae.nome)}</span>` : 'Tarefas sem data';
      const sub = [geral ? x.proj : '', x.mae ? x.mae.bloco : '', x.mae && x.mae.prazo ? `prazo da mãe ${curta(deIso(x.mae.prazo))}` : ''].filter(Boolean).join(' · ');
      return `<div class="${cls}"><div class="e-topo geral" data-ac="abre" data-v="${k}" data-a="${aberto ? 1 : 0}"><button class="e-nome" aria-expanded="${aberto}">${aberto ? '▾' : '▸'} ${nome}<small class="dim">${esc(sub)}</small></button><span class="dim">${falta} a fazer</span></div>
        ${aberto ? `<div class="e-corpo">${l.map((y) => linhaMinha(y, geral)).join('')}</div>` : ''}</div>`;
    }).join('');
    return `<div class="gr ${g}">${nomeG}<span>${v.filter((x) => !x.t.feita).length}</span></div>${html}`;
  }).join('');
}
function minhas() {
  const itens = meusDoProjeto(PROJETOS.indexOf(P));
  return `<p class="dim" style="margin-bottom:8px">Só o que está no nome de ${U(EU).nome} neste projeto. Aqui você troca responsável, datas e status do mesmo jeito que na aba Tarefas. O que não está programado não entra.</p>${niversPerto().map((t) => linhaNiver(t, null, '')).join('')}${itens.length ? cabecaColunas() : ''}${gruposDeMinhas(itens, false)}`;
}

// ---------------- resumo da semana (painel e cliente)
const interna = (t) => !!t.aniv || /follow.?up/i.test(t.nome);
function feitaNaSemana(t) {
  const q = t.feita ? t.feitaEm : t.vezes.length ? iso(t.vezes[0].quando) : '';
  return q >= iso(semana().ini) && q <= iso(HOJE);
}
const maesDaSemana = () => P.etapas.map((e, i) => i).filter((i) => P.etapas[i].prog && !etapaFeita(i) && (P.etapas[i].de <= HOJE || P.etapas[i].prazo <= semana().fim));
const progresso = () => { const das = vivas().filter((t) => t.etapa !== null && P.etapas[t.etapa].prog && !ficouDeFora(t)); const ok = das.filter((t) => t.feita).length; return { ok, total: das.length, pct: Math.round(ok / Math.max(1, das.length) * 100) }; };

// ---------------- o que o cliente vê
function telaCliente() {
  const botao = (k, nome, sub) => `<button class="${abaCli === k ? 'on' : ''}" data-ac="abaCli" data-v="${k}"><b>${nome}</b><small>${sub}</small></button>`;
  const reunioes = vivas().filter((t) => t.grupo === 'reuniao' && t.prazo && !t.feita && t.prazo >= iso(HOJE)).sort((a, b) => a.prazo.localeCompare(b.prazo));
  let bloco = '', corpo = '';
  if (abaCli === 'andamento') {
    const { ini, fim } = semana(), g = progresso();
    const andando = maesDaSemana();
    const prontas = P.etapas.map((e, i) => i).filter((i) => etapaFeita(i) && daEtapa(i).some((t) => feitaNaSemana(t)));
    const daSemana = reunioes.filter((t) => t.prazo <= iso(fim));
    const lin = (nome, dir, feita) => `<div class="passo ${feita ? 'feita' : ''}"><span>${nome}</span><b>${dir}</b></div>`;
    corpo = `<div class="caixa"><div class="res-topo"><div><span class="dim">Andamento do projeto</span><b>${g.pct}%</b></div><div><span class="dim">Entrega prevista</span><b>${fmt(entrega())}</b></div></div><div class="barra"><i style="width:${g.pct}%"></i></div></div>
      <div class="caixa"><h2>Esta semana <span class="dim">${curta(ini)} a ${curta(fim)}</span></h2>
        ${prontas.map((i) => lin(`<span class="mae">${esc(P.etapas[i].nome)}</span>`, 'Concluída', true)).join('')}
        ${andando.map((i) => lin(`<span class="mae">${esc(P.etapas[i].nome)}</span>`, rodadaAberta(P.etapas[i]) ? textoComVoce(P.etapas[i]) : `${P.etapas[i].de <= HOJE ? 'Em andamento' : 'Começa ' + curta(P.etapas[i].de)} · até ${curta(P.etapas[i].ate)}`)).join('')}
        ${daSemana.map((t) => lin(esc(t.nome), fmt(deIso(t.prazo)))).join('')}
        ${prontas.length + andando.length + daSemana.length ? '' : '<p class="dim">Nada marcado para esta semana.</p>'}</div>
      ${reunioes.length > daSemana.length ? `<div class="caixa"><h2>Próximas reuniões</h2>${reunioes.slice(daSemana.length).map((t) => lin(esc(t.nome), fmt(deIso(t.prazo)))).join('')}</div>` : ''}
      <div class="caixa"><h2>Cronograma</h2>${ganttCliente()}</div>
      <div class="caixa"><h2>Todas as etapas</h2>${P.etapas.map((e, i) => {
        const cab = e.bloco !== bloco ? `<div class="bloco">${bloco = e.bloco}</div>` : '';
        const feita = etapaFeita(i), agora = e.prog && !feita && e.de <= HOJE;
        return `${cab}<div class="passo ${feita ? 'feita' : agora ? 'agora' : ''}"><span><b class="mae">${esc(e.nome)}</b><br><span class="dim">${e.prog ? `${fmt(e.de)} a ${fmt(e.ate)}` : ALTERACAO.test(e.nome) ? 'Só entra no prazo se você pedir alteração' : 'Data a definir'}${e.prog && textoComVoce(e) && !rodadaAberta(e) ? ` · <span class="com-voce">${textoComVoce(e)}</span>` : ''}</span></span><span ${rodadaAberta(e) ? 'class="com-voce"' : ''}>${!e.prog ? 'Não programada' : feita ? 'Concluída' : rodadaAberta(e) ? 'Aguardando você' : agora ? 'Em andamento' : 'A seguir'}</span></div>`;
      }).join('')}</div>`;
  } else if (abaCli === 'refs') {
    corpo = `<div class="caixa"><h2>Envie suas referências</h2><div style="display:flex;flex-direction:column;gap:10px"><div><label for="amb">Ambiente</label><input id="amb" style="width:100%" placeholder="Ex.: sala, cozinha, suíte"></div><div><label for="arq">Imagens</label><input id="arq" type="file" accept="image/*" multiple style="width:100%"></div><div><label for="com">O que você gostou nelas</label><textarea id="com" rows="3"></textarea></div><button class="pri" data-ac="enviar">Enviar para a equipe</button></div></div>
      <div class="caixa"><h2>O que você já enviou</h2>${galeriaRefs(P.refs.filter((r) => r.de === 'cli'))}</div>`;
  } else corpo = '<div class="caixa"><p class="dim">Aqui continua o que a Pasta do Cliente já mostra hoje (imagens e documentos). Não recriei na prévia.</p></div>';
  tela.innerHTML = `<div class="cli"><p class="dim">Pasta do Cliente (simulação do link que o cliente recebe)</p><h1>${esc(P.nome)}</h1>
    <div class="cli-botoes">${botao('imagens', 'Imagens', 'como hoje')}${botao('documentos', 'Documentos', 'como hoje')}${botao('andamento', 'Andamento do projeto', 'botão novo')}${botao('refs', 'Enviar referências', 'botão novo')}</div>${corpo}</div>`;
  ajustarGantt(); ligarOrdem();
}

function galeriaRefs(l) {
  return l.length ? `<div class="galeria">${l.map((r) => `<figure>${r.url ? `<button data-ac="ver"><img src="${r.url}" alt="Referência"></button>` : ''}<figcaption><b>${esc(r.ambiente)}</b><br><span class="dim">${esc(r.comentario || 'sem comentário')}<br>${r.de === 'cli' ? 'enviado pelo cliente' : 'por ' + U(r.de).nome} · ${hora(r.quando)}</span></figcaption></figure>`).join('')}</div>` : '<p class="dim">Nenhuma ainda.</p>';
}

// ---------------- aniversários
const diasAte = (t) => Math.round((deIso(t.prazo) - HOJE) / 864e5);
const nasceuEm = (mes, d) => { let x = dia(HOJE.getFullYear(), mes - 1, d); return x < HOJE ? dia(HOJE.getFullYear() + 1, mes - 1, d) : x; };
function novoAniversario(nome, quem, data) {
  const [, m, d] = data.split('-').map(Number);
  const t = novaTarefa('cx', null, `Aniversário de ${nome}`);
  t.prazo = iso(nasceuEm(m, d)); t.aniv = { nome, quem }; t.repete = 'ano'; t.ancora = data;
  P.tarefas.push(t); return t;
}
function caixaAniversarios() {
  const l = vivas().filter((t) => t.aniv).sort((a, b) => a.prazo.localeCompare(b.prazo));
  return `<div class="anivs"><h3>${ico.bolo} Aniversários</h3><p class="dim">Repetem todo ano. Quem está como responsável é avisado desde 3 dias antes.</p>
    ${l.map((t) => linha(t)).join('')}
    <div class="add"><input id="anNome" placeholder="Nome de quem faz aniversário" aria-label="Nome do aniversariante"><select id="anQuem" aria-label="Quem é"><option>Cliente</option><option>Cônjuge</option><option>Filho(a)</option><option>Outro</option></select><label class="an-data">Nascimento <input id="anData" type="date" aria-label="Data de nascimento"></label><button class="peq" data-ac="addAniv">Adicionar aniversário</button></div></div>`;
}
function verificarAviso(forcar) {
  if (!P || EU === 'cli' || !P.pessoas.includes(EU)) return;
  const l = vivas().filter((t) => t.aniv && !t.feita && ehMeu(t) && diasAte(t) >= 0 && diasAte(t) <= 3 && (forcar || !(t.adiado && t.adiado[EU] > iso(new Date()))));
  if (!l.length) { if (forcar) avisar(`Nenhum aniversário nos próximos 3 dias sob a responsabilidade de ${U(EU).nome}.`); return; }
  const h = new Date().getHours(), horario = h >= 16 ? 16 : h >= 10 ? 10 : 0, chave = `${iso(new Date())}-${horario}-${EU}`;
  if (!forcar && (!horario || avisados.has(chave) || dialogo.innerHTML)) return;
  if (horario) avisados.add(chave);
  const t = l[0], n = diasAte(t);
  dialogo.innerHTML = `<div class="veu" role="alertdialog" aria-modal="true"><div class="caixa avisoA">${ico.bolo}<h1>Aniversário de ${esc(t.aniv.nome)} ${n === 0 ? 'é HOJE' : n === 1 ? 'é amanhã' : `em ${n} dias`}</h1><p>${fmt(deIso(t.prazo))} · ${esc(t.aniv.quem)} · ${esc(P.nome)}</p><p class="dim">Este aviso volta às 10h e às 16h até você marcar como enviado.</p><div class="botoes"><button data-ac="fecharVer">Lembrar mais tarde</button>${n > 0 ? `<button data-ac="amanha" data-t="${t.id}">Lembrar amanhã</button>` : ''}<button data-ac="enviei" data-t="${t.id}">Já enviei</button><button class="pri" data-ac="cartao" data-t="${t.id}">Criar cartão</button></div></div></div>`;
}
function abrirCartao(t) {
  cartaoDe = t; fundoCartao = null;
  const nome = t.aniv.nome;
  const texto = 'A você cliente amigo, desejamos muita felicidade, paz, saúde e ainda mais sucesso.\n\nNós do escritório gostaríamos de lhe desejar um excelente dia cheio de realizações.\n\nGrande abraço.';
  const msg = `${nome}, feliz aniversário, gostaríamos de desejar muita saúde e sucesso. Parabéns pelo seu dia!\nGrande abraço de toda a ${ESCRITORIO ? `equipe ${ESCRITORIO}` : 'nossa equipe'} 🤍✨🎂`;
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true"><div class="caixa grande"><h2>Cartão de aniversário</h2><div class="cartao"><canvas id="cv" width="1080" height="1080" aria-label="Prévia do cartão"></canvas><div>
    <div><label for="cNome">Nome no cartão</label><input id="cNome" style="width:100%" value="${esc(nome)}"></div>
    <div><label for="cTexto">Texto do cartão</label><textarea id="cTexto" rows="6">${esc(texto)}</textarea></div>
    <div><label for="cMsg">Mensagem que vai junto</label><textarea id="cMsg" rows="4">${esc(msg)}</textarea></div>
    <label class="anexar">${ico.img} Usar a minha arte de fundo (sem texto)<input type="file" accept="image/*" data-mudar="fundo"></label>
  </div></div><div class="botoes"><button data-ac="fecharVer">Fechar</button><button data-ac="enviei" data-t="${t.id}">Marcar como enviado</button><button data-ac="copiarMsg">Copiar mensagem</button><button data-ac="copiarImg">Copiar imagem</button><button class="pri" data-ac="baixarCartao">Baixar imagem</button></div></div></div>`;
  desenharCartao();
}
function baloes(x) {
  const fio = (a, b) => { x.strokeStyle = '#c9a453'; x.lineWidth = 2; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo((a + 955) / 2 + 30, (b + 1060) / 2, 955, 1055); x.stroke(); };
  const preto = [[925, 395, 82, 98], [848, 505, 80, 96], [1015, 705, 82, 100]], estrela = [[1012, 545, 112, 0.15], [865, 690, 135, -0.2]];
  preto.forEach((b) => fio(b[0], b[1] + b[3])); estrela.forEach((e) => fio(e[0], e[1] + e[2] * 0.6));
  for (const [cx, cy, rx, ry] of preto) {
    const g = x.createRadialGradient(cx - rx * 0.4, cy - ry * 0.45, 6, cx, cy, ry); g.addColorStop(0, '#8d8d92'); g.addColorStop(0.3, '#3a3a3e'); g.addColorStop(1, '#101013');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill();
  }
  for (const [cx, cy, r, giro] of estrela) {
    const g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, '#f8e3a0'); g.addColorStop(0.5, '#d6a93f'); g.addColorStop(1, '#a97c1f');
    x.fillStyle = g; x.strokeStyle = g; x.lineJoin = 'round'; x.lineWidth = 34; x.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + giro + i * Math.PI / 5, q = i % 2 ? r * 0.48 : r * 0.9; x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
    x.closePath(); x.stroke(); x.fill();
  }
}
function desenharCartao() {
  const cv = $('#cv'); if (!cv) return;
  const x = cv.getContext('2d');
  x.letterSpacing = '0px'; x.fillStyle = '#f8f7f4'; x.fillRect(0, 0, 1080, 1080);
  if (fundoCartao) { const k = Math.max(1080 / fundoCartao.width, 1080 / fundoCartao.height), w = fundoCartao.width * k, a = fundoCartao.height * k; x.drawImage(fundoCartao, (1080 - w) / 2, (1080 - a) / 2, w, a); } else baloes(x);
  x.fillStyle = '#8a7b69'; x.textBaseline = 'alphabetic';
  const titulos = ['FELIZ', 'ANIVERSÁRIO,', $('#cNome').value.trim().toLocaleUpperCase('pt-BR')];
  titulos.forEach((l, i) => {
    let corpo = 80, espaco = 20;
    do { x.font = `600 ${corpo}px Georgia, serif`; x.letterSpacing = espaco + 'px'; corpo -= 2; espaco = Math.max(4, espaco - 0.5); } while (x.measureText(l).width > 920 && corpo > 30);
    x.fillText(l, 80, 130 + i * 98);
  });
  x.font = '34px Georgia, serif'; x.letterSpacing = '2px';
  let y = 430;
  for (const par of $('#cTexto').value.split('\n')) {
    if (!par.trim()) { y += 34; continue; }
    let l = '';
    for (const p of par.split(' ')) { const t = l ? l + ' ' + p : p; if (x.measureText(t).width > 640 && l) { x.fillText(l, 80, y); y += 52; l = p; } else l = t; }
    x.fillText(l, 80, y); y += 52;
  }
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); }
  catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
}

// ---------------- registro, avisos
function registrar(txt, volta, quem, quando) { P.log.unshift({ quem: quem || EU, quando: quando || new Date(), txt, volta: volta || null }); }
function notificar(para, txt, tid, de, quando, destino) { if (!NO_MODELO && para && para !== (de || EU) && P.pessoas.includes(para)) P.notifs.unshift({ para, de: de || EU, txt, tid, destino: destino || 'painel', quando: quando || new Date(), lida: false }); }
function avisar(txt) {
  extra.querySelector('.avisoT')?.remove();
  const d = document.createElement('div'); d.className = 'avisoT'; d.textContent = txt; extra.appendChild(d);
  setTimeout(() => d.remove(), 5000);
}
function confirmar(tit, texto, rotulo, perigo, fn, outra) {
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true"><div class="caixa"><h2>${esc(tit)}</h2><p>${texto}</p><div class="botoes"><button data-ac="nao">Cancelar</button>${outra ? `<button data-ac="outra">${outra.rotulo}</button>` : ''}<button class="${perigo ? 'vermelho' : 'pri'}" data-ac="sim">${rotulo}</button></div></div></div>`;
  confirmar.fn = fn; confirmar.outra = outra && outra.fn;
  fecharPop(); fecharMenuStatus();
  dialogo.querySelector('[data-ac=nao]').focus();
}
const mencoes = (txt) => USUARIOS.filter((u) => new RegExp('@' + u.nome + '(?![\\wÀ-ú])', 'i').test(txt));
function comentar(t, texto, imgs, quem, quando, itens, titulo) {
  // quem foi marcado com @ (e participa do projeto) fica guardado no comentário: é dele que sai o aviso, para cada pessoa
  const marcados = mencoes(texto).filter((u) => P.pessoas.includes(u.id) && u.id !== quem).map((u) => u.id);
  t.comentarios.push({ id: proxId++, quem, quando, texto, imgs, titulo: titulo || '', marcados, lidoPor: [], itens: (itens || []).map((x) => ({ id: proxId++, t: typeof x === 'string' ? x : x.t, imgs: x.imgs || [], feito: false, por: '' })) });
  const fora = mencoes(texto).filter((u) => !P.pessoas.includes(u.id)).map((u) => u.nome);
  registrar(`comentou em "${t.nome}"`, null, quem, quando);
  return fora;
}

// ---------------- tela geral: o que é meu em todos os projetos
const coletarMinhas = () => PROJETOS.flatMap((p, i) => p.pessoas.includes(EU) ? noProjeto(p, () => meusDoProjeto(i)) : []);
function linhaNiver(t, pi, proj) {
  return `<button class="niver" data-ac="cartao" data-t="${t.id}" ${pi === null ? '' : `data-p="${pi}"`}>${ico.bolo} Aniversário de ${esc(t.aniv.nome)} em ${curta(deIso(t.prazo))}${proj ? ` · ${esc(proj)}` : ''}</button>`;
}
const niversPerto = () => vivas().filter((t) => t.aniv && !t.feita && ehMeu(t) && diasAte(t) >= 0 && diasAte(t) <= 14);
function minhasDeTudo() {
  const itens = coletarMinhas(), porDia = new Map();
  const extras = PROJETOS.map((p, i) => p.pessoas.includes(EU) ? noProjeto(p, () => ({
    nivers: niversPerto().map((t) => linhaNiver(t, i, p.nome)),
    feitas: vivas().filter((t) => !t.aniv && ehMeu(t) && !recem.has(t.id) && feitaNaSemana(t)).map((t) => {
      const quando = t.feita ? t.feitaEm : iso(t.vezes[0].quando);
      return { quando, html: `<div class="tl feito-lin">${ico.ok}<button class="tl-nome" data-ac="irPara" data-t="${t.id}" data-p="${i}">${esc(t.nome)}<small class="dim">${esc(p.nome)}${t.etapa !== null ? ` · <span class="mae">${esc(P.etapas[t.etapa].nome)}</span>` : ''}</small></button><span class="dim">${curta(deIso(quando))}</span></div>` };
    }),
    orfas: U(EU).admin ? vivas().filter((t) => !t.feita && !naoProg(t) && !respsDe(t).length).map((t) => `<button class="link" data-ac="irPara" data-t="${t.id}" data-p="${i}">${esc(t.nome)} (${esc(p.nome)})</button>`) : []
  })) : { nivers: [], feitas: [], orfas: [] });
  const nivers = extras.flatMap((x) => x.nivers), orfas = extras.flatMap((x) => x.orfas);
  const feitas = extras.flatMap((x) => x.feitas).sort((a, b) => b.quando.localeCompare(a.quando));
  const quantas = (...g) => itens.filter((x) => !x.t.feita && g.includes(grupoDe(x))).length;
  itens.filter((x) => !x.lembrete && !x.cli && !x.par && !x.t.feita && x.data >= iso(HOJE)).forEach((x) => {
    if (!porDia.has(x.data)) porDia.set(x.data, new Map());
    porDia.get(x.data).set(chaveDe(x), `${x.mae ? x.mae.nome.toLocaleUpperCase('pt-BR') : x.t.nome} (${x.proj})`);
  });
  const alertas = [...porDia].filter(([, m]) => m.size >= MUITAS).sort().map(([d, m]) => `<div class="alerta" role="alert">${ico.sino}<div><b>${fmt(deIso(d))}: ${m.size} entregas no mesmo dia</b><br>${[...m.values()].map(esc).join(' · ')}</div></div>`).join('');
  return `<p style="margin-bottom:10px"><span class="sem atrasada">${quantas('atrasadas')} ${quantas('atrasadas') === 1 ? 'atrasada' : 'atrasadas'}</span> · <span class="sem semana">${quantas('hoje', 'semana')} para hoje e esta semana</span> · <span class="sem noprazo">${feitas.length} concluídas na semana</span></p>
    ${campoNovaMinha()}${window.rkPropostasDeMinhas ? window.rkPropostasDeMinhas() : ''}${nivers.join('')}${orfas.length ? `<div class="orfas"><span class="sem semana">Sem responsável:</span>${orfas.join('')}</div>` : ''}${alertas}${gruposDeMinhas(itens, true)}
    ${feitas.length ? `<div class="gr feitas">Concluídas nesta semana<span>${feitas.length}</span></div><div class="etapa">${feitas.map((x) => x.html).join('')}</div>` : ''}`;
}

// Tarefa nova direto em "Minhas tarefas". Sem projeto, só a pessoa vê; com projeto, vai para as avulsas dele.
const NOVA_MINHA = { nome: '', prazo: null, projeto: '', id: '' }; // prazo null = ninguém mexeu: hoje
let MEUS_PROJETOS = []; // [{ id, nome }] os de que a pessoa participa
function campoNovaMinha() {
  return `<div class="add add-minha"><input id="novaMinha" data-enter="addMinha" maxlength="300" value="${esc(NOVA_MINHA.nome)}" placeholder="Nova tarefa" aria-label="Nome da nova tarefa">
    <input type="date" id="novaMinhaDia" value="${NOVA_MINHA.prazo === null ? iso(HOJE) : NOVA_MINHA.prazo}" aria-label="Data da nova tarefa" title="Data (pode ficar vazia)">
    <select id="novaMinhaProj" aria-label="Projeto da nova tarefa"><option value="">Sem projeto (só você vê)</option>${MEUS_PROJETOS.map((p) => `<option value="${esc(p.id)}" ${p.id === NOVA_MINHA.projeto ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
    <button class="pri" data-app="addMinha">Adicionar</button></div>`;
}
function tarefasSoltas() {
  const l = vivas();
  return `${cabecaColunas('Tarefas')}<div class="etapa"><div class="e-corpo" data-ordem>${l.map((t) => linha(t, false, true)).join('') || '<p class="dim">Nenhuma tarefa sem projeto.</p>'}${adicionar('avulsa', -1)}</div></div>`;
}
const campoLevar = (t) => !P.pessoal ? '' : `<section><h2>Levar para um projeto</h2>${MEUS_PROJETOS.length ? `<div class="add"><select id="levarProj" aria-label="Projeto">${MEUS_PROJETOS.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select><button class="peq" data-app="levar" data-id="${t.id}">Levar</button></div><p class="dim">Vai para as tarefas avulsas dele, com comentários e checklist, e a equipe do projeto passa a ver.</p>` : '<p class="dim">Você ainda não participa de nenhum projeto com tarefas.</p>'}</section>`;

function cartoesDeProjetos() {
  return PROJETOS.map((p, i) => !p.pessoal && p.pessoas.includes(EU) ? noProjeto(p, () => {
    const atual = p.etapas.findIndex((e, n) => e.prog && !etapaFeita(n));
    return `<div class="caixa" style="margin-bottom:10px"><h2>${esc(p.nome)}</h2><p class="dim">${[p.arq && 'Arquitetura', p.int && 'Interiores'].filter(Boolean).join(' + ')} · agora em <span class="mae">${atual >= 0 ? esc(p.etapas[atual].nome) : 'concluído'}</span> · entrega prevista ${fmt(entrega())}${entrega() > entregaPlano() ? ` <span class="sem atrasada">pelo plano era ${fmt(entregaPlano())}</span>` : ''}</p><div class="botoes" style="justify-content:flex-start;margin-top:8px"><button class="peq" data-ac="abrirProj" data-p="${i}">Abrir projeto</button></div></div>`;
  }) : '').join('') || '<p class="dim">Você não participa de nenhum projeto.</p>';
}
// os avisos de "marcou você" de todos os projetos da pessoa (só o que ela ainda precisa ler, mais os já lidos)
const avisosGerais = () => PROJETOS.flatMap((p, i) => noProjeto(p, meusAvisos).map((n) => ({ n, p, i }))).sort((a, b) => (b.n.quando || 0) - (a.n.quando || 0));
function painelSinoGeral() {
  const l = avisosGerais();
  return `<div class="painel-sino" role="dialog" aria-label="Avisos"><div class="botoes" style="justify-content:space-between;align-items:center"><b>Avisos de ${U(EU).nome}</b><button class="peq" data-ac="sino">Fechar</button></div>
    ${l.map(({ n, p, i }) => `<div class="nt ${n.lida ? '' : 'nova'}">${avatar(n.de)}<div>${esc(n.txt)}<br><span class="dim">${esc(p.nome)} · ${hora(n.quando)}${n.lida ? ' · lido' : ''}</span></div><button class="peq" data-ac="verAvisoG" data-p="${i}" data-t="${n.tid}">Abrir</button></div>`).join('') || '<p class="dim" style="margin-top:8px">Nenhum aviso.</p>'}</div>`;
}
function desenharGeral() {
  const n = urgentes(coletarMinhas());
  const novos = avisosGerais().filter(({ n: a }) => !a.lida).length;
  tela.innerHTML = `<main><div class="cab"><div><p class="dim">As suas tarefas em todos os projetos</p><h1>Olá, ${U(EU).nome}</h1></div><div class="cab-dir"><span id="reembBotao">${window.rkReembolsoBotao ? window.rkReembolsoBotao() : ''}</span>${botaoSino(novos)}</div></div>
    <div class="abas"><button class="${abaGeral === 'minhas' ? 'on' : ''}" data-ac="abaGeral" data-v="minhas">Minhas tarefas${n ? `<i>${n}</i>` : ''}</button><button class="${abaGeral === 'projetos' ? 'on' : ''}" data-ac="abaGeral" data-v="projetos">Projetos</button></div>
    ${abaGeral === 'minhas' ? minhasDeTudo() : cartoesDeProjetos()}</main>`;
  if (sino) extra.insertAdjacentHTML('beforeend', painelSinoGeral());
}

// ---------------- telas
function desenhar() {
  const g = $('.gaveta'), rolagem = g ? g.scrollTop : 0;
  extra.querySelectorAll('.fundo,.gaveta,.painel-sino,.menu-quem').forEach((x) => x.remove());
  virarODia(); diaDesenhado = iso(HOJE);
  if (!P) return telaSemProjeto(); // lista, novo projeto, modelo e avisos (app.js)
  calcular(P); congelar();
  const prevista = entrega(), fimAgora = prevista ? iso(prevista) : '';
  if (P.fimAntes && fimAgora && P.fimAntes !== fimAgora) avisar(`Entrega prevista: ${fmt(deIso(P.fimAntes))} → ${fmt(deIso(fimAgora))}`);
  P.fimAntes = fimAgora;
  const eu = U(EU);
  if (aba === 'historico' && !eu.admin) aba = 'tarefas';
  if (!['minhas', 'tarefas', 'painel', 'pessoas', 'historico'].includes(aba) || (NO_MODELO && aba === 'minhas')) aba = 'tarefas';
  const abas = [['tarefas', 'Tarefas'], ['painel', 'Cronograma'], ['pessoas', 'Pessoas']];
  if (eu.admin) abas.push(['historico', 'Histórico']);
  if (NO_MODELO) { if (aba !== 'painel') aba = 'tarefas'; abas.splice(2); }
  if (P.pessoal) aba = 'tarefas';
  // "Minhas tarefas": o filtro inteligente da pessoa que está aqui (só nos projetos, não no modelo)
  const nMinhas = NO_MODELO ? 0 : urgentes(meusDoProjeto(-1));
  if (!NO_MODELO) abas.unshift(['minhas', `Minhas tarefas${nMinhas ? `<i>${nMinhas}</i>` : ''}`]);
  const corpo = P.pessoal ? tarefasSoltas : NO_MODELO && aba === 'painel' ? () => `<div class="caixa">${gantt()}</div>` : { minhas, tarefas, painel, pessoas, historico }[aba];
  const abaDaTarefa = aberta !== null ? tarefa(aberta) : null;
  registrarLeitura(abaDaTarefa && !abaDaTarefa.removida ? abaDaTarefa : null);
  const avisosNovos = NO_MODELO ? 0 : meusAvisos().filter((n) => !n.lida).length;
  const primeira = P.etapas.find((e) => e.prog);
  tela.innerHTML = `<main>${P.pessoal ? `<div class="cab"><div><h1>Sem projeto</h1><p class="dim">Só você vê estas tarefas. Para levar uma delas para um projeto, abra a tarefa.</p></div><div class="cab-dir">${typeof botaoVoltar === 'function' ? botaoVoltar() : ''}</div></div>` : NO_MODELO ? cabecaDoModelo() : `<div class="cab"><div><h1>${esc(P.nome)}</h1><p class="dim">${[P.arq && 'Arquitetura', P.int && 'Interiores'].filter(Boolean).join(' + ')}${primeira ? ` · início ${fmt(primeira.de)}` : ''}${prevista ? ` · entrega prevista ${fmt(prevista)}` : ''}${prevista && prevista > entregaPlano() ? ` <span class="sem atrasada">pelo plano era ${fmt(entregaPlano())}</span>` : ''}</p></div>
    <div class="cab-dir">${botaoSino(avisosNovos)}<div><label for="ini">Data inicial (muda o cronograma inteiro)</label><input type="date" id="ini" data-mudar="inicio" value="${P.inicio}"></div>
    ${typeof botaoVoltar === 'function' ? botaoVoltar() : ''}</div></div>`}
    <div class="abas" ${P.pessoal ? 'hidden' : ''}>${abas.map(([k, t]) => `<button class="${aba === k ? 'on' : ''}" data-ac="aba" data-v="${k}">${t}</button>`).join('')}</div>
    ${corpo()}</main>`;
  ajustarGantt(); ligarOrdem();
  if (aberta !== null) {
    const alvo = tarefa(aberta);
    if (!alvo || alvo.removida) { aberta = null; } else {
      extra.insertAdjacentHTML('beforeend', gaveta(alvo));
      $('.gaveta').scrollTop = rolagem;
    }
  }
  if (sino && !NO_MODELO) extra.insertAdjacentHTML('beforeend', painelSino());
  desenharMenu();
}

// ---------------- avisos de "marcou você" (vêm dos comentários: ficam no servidor e o "lido" é de cada pessoa)
// Dentro do programa o sino é o do próprio programa (o mesmo dos avisos do cliente): aqui ele só aparece fora dele
const DENTRO_DO_APP = new URLSearchParams(location.search).get('app') === '1';
const botaoSino = (n) => DENTRO_DO_APP ? '' : `<button class="sino" data-ac="sino" title="Avisos das tarefas" aria-label="Avisos${n ? `: ${n} sem ler` : ''}" aria-expanded="${sino}">${ico.sino}${n ? `<b>${n}</b>` : ''}</button>`;
// Os comentários em que a pessoa foi marcada contam como lidos assim que ela abre a tarefa (e isso vai para o servidor, só para ela).
// O destaque fica enquanto a tarefa estiver aberta e some quando ela fecha ou abre outra.
let VISTOS = null; // { proj, tid, sids }
function registrarLeitura(alvo) {
  if (SEM_CONEXAO) return; // conta como lido quando a conexão voltar (a tela é redesenhada)
  if (!alvo || NO_MODELO || EU === 'cli' || !P.sid) { VISTOS = null; return; }
  if (!VISTOS || VISTOS.proj !== P.sid || VISTOS.tid !== aberta) VISTOS = { proj: P.sid, tid: aberta, sids: new Set() };
  (alvo.avisos || []).filter((a) => a.para === EU && !a.lido).forEach((a) => { a.lido = true; P.notifs.filter((n) => n.aviso === a).forEach((n) => { n.lida = true; }); });
  alvo.comentarios.forEach((c) => {
    if (!(c.marcados || []).includes(EU) || (c.lidoPor || []).includes(EU) || !c.sid) return;
    VISTOS.sids.add(c.sid); c.lidoPor.push(EU);
    P.notifs.filter((n) => n.csid === c.sid && n.para === EU).forEach((n) => { n.lida = true; });
  });
}
// os avisos da pessoa neste projeto, sem os que deixaram de valer (tarefa concluída, pessoa que saiu dela)
const meusAvisos = () => P.notifs.filter((n) => n.para === EU && (!n.aviso || avisoVale(tarefa(n.tid), n.aviso)));
const lerAviso = (n) => {
  n.lida = true;
  if (n.aviso) n.aviso.lido = true;
  const x = n.csid ? tarefa(n.tid) : null, c = x && x.comentarios.find((k) => k.sid === n.csid);
  if (c && !c.lidoPor.includes(EU)) c.lidoPor.push(EU);
};

function chipLag(t) {
  let rotulo, ligada = true;
  if (t.ehEtapa) {
    const q = t.apos === '' ? -1 : t.manda ? t.manda.j : antDecl(+t.id.slice(1));
    ligada = q >= 0;
    rotulo = t.apos === '' ? 'Sem ligação: data fixa' : q < 0 ? 'Sem ligação: contada da data inicial' : `Ligação ${t.manda ? textoLag(t.manda.tipo, t.manda.ref.lag) : textoLag(t.tipo, t.lag)}, com ${P.etapas[q].nome}`;
  } else {
    const l = ligacoes(t), p = l.length ? null : t.pred.map(tarefa).find((x) => x && !x.removida);
    if (l.length) { const m = mandante(l); rotulo = `Ligação ${textoLag(m.tipo, m.lag - m.extra)}, com ${m.p.nome}`; }
    else if (p) rotulo = `Ligação ${t.tipo[p.id] || 'FS'}, com ${p.nome}`;
    else { if (t.repete) return ''; ligada = false; rotulo = 'Sem ligação. Clique para ligar a outra tarefa'; }
  }
  return `<button class="lig ${ligada ? 'on' : ''}" data-ac="pop" data-v="lig" data-t="${t.id}" title="${ligada ? '' : esc(rotulo)}" aria-label="${esc(rotulo)}">${ico.elo}</button>`;
}
function campoData(t, campo) {
  if (t.grupo === 'reuniao') return (campo === 'ini') === (aba === 'reuniao') ? reuData(t) : reuHora(t);
  const ehIni = campo === 'ini', nome = ehIni ? 'Início' : 'Fim', rot = `<span class="rot">${nome}</span>`;
  const inp = (v, classe, titulo) => `<input type="date" data-mudar="${campo}" data-t="${t.id}" value="${v}" class="${classe || ''}" ${titulo ? `title="${titulo}"` : ''} aria-label="${nome} de ${esc(t.nome)}">`;
  if (t.ehEtapa) {
    const i = +t.id.slice(1);
    const tirarMae = ehIni || etapaFeita(i) ? '' : t.prog ? `<button class="icone" data-ac="desprogramar" data-v="${i}" title="Tirar as datas (fica como Não programado)" aria-label="Tirar as datas">${ico.semData}</button>`
      : t.antes ? `<button class="icone" data-ac="voltarPrazo" data-v="${i}" title="Voltar ao prazo" aria-label="Voltar ao prazo">${ico.volta}</button>` : '';
    return rot + inp(t.prog ? iso(ehIni ? t.de : t.prazo) : '') + (ehIni && (t.prog || (t.apos !== '' && i > 0)) ? chipLag(t) : '') + tirarMae;
  }
  if (t.aniv) return ehIni ? '' : rot + inp(t.prazo);
  if (t.etapa !== null && !P.etapas[t.etapa].prog && !(t.feita && t.parada?.ini)) return ehIni ? '' : '<span class="dim">com a tarefa mãe</span>';
  const d = datasDe(t);
  const tirar = `<button class="icone" data-ac="tirarData" data-t="${t.id}" title="Tirar as datas" aria-label="Tirar as datas">${ico.semData}</button>`;
  if (t.etapa === null) return rot + inp(d ? iso(ehIni ? d.ini : d.fim) : '') + (!ehIni && d ? tirar : '');
  if (!d) return rot + inp('') + (ehIni ? chipLag(t) : `<button class="icone" data-ac="dataMae" data-t="${t.id}" title="Voltar às datas da tarefa mãe" aria-label="Voltar às datas da tarefa mãe">${ico.volta}</button>`);
  const herdada = !d.lig && !d.parada && (ehIni ? t.di === null : t.df === null);
  return rot + inp(iso(ehIni ? d.ini : d.fim), herdada ? 'herdada' : '', herdada ? 'Acompanha a tarefa mãe' : '') +
    (ehIni ? chipLag(t) : `${t.feita && ligacoes(t).length ? '' : tirar}`);
}

// o Google Agenda mora em agenda.js (que pode não estar carregado, como nos testes)
const agendaBotao = (t) => (typeof AgendaTela === 'undefined' ? '' : AgendaTela.botao(t));
const agendaIcone = (t) => (typeof AgendaTela === 'undefined' || (t.grupo !== 'reuniao' && !t.aniv) ? '' : AgendaTela.icone(t));
const agendaBarra = (g) => (g !== 'reuniao' || typeof AgendaTela === 'undefined' ? '' : AgendaTela.barra());
function linha(t, comOnde, mover) {
  const s = sit(t), espera = t.feita ? [] : pendentes(t), nDep = t.pred.length + sucessoras(t).length;
  const itens = t.checklist.filter((c) => c.marca), nImg = t.anexos.length + t.checklist.reduce((n, c) => n + c.imgs.length, 0) + t.comentarios.reduce((n, c) => n + c.imgs.length, 0);
  const html = `<div class="tl g ${s.k === 'atrasada' || passaDaMae(t) ? 'atrasada' : ''} ${t.feita ? 'feita' : ''} ${s.k === 'sem-data' ? 'falta' : ''} ${!t.feita && !respsDe(t).length ? 'orfa' : ''}">
    <span class="pega">${mover ? ArrastarOrdem.alca('esta tarefa') : '<i class="sem-alca"></i>'}${caixaSel(t)}</span>
    <button class="tl-nome" data-ac="abrir" data-t="${t.id}" title="${esc(registroDe(t))}">${num(t)}<span class="nm">${esc(t.nome)}${comOnde ? `<small class="dim">${esc(onde(t))}</small>` : ''}</span></button>
    <span class="c-resp">${botaoResp(t)}</span>
    <span class="c-data c-ini">${campoData(t, 'ini')}</span>
    <span class="c-data c-fim">${campoData(t, 'fim')}</span>
    <span class="c-st">${pilula(t)}${iconeAviso(t)}</span>
    <span class="marcas">${marcasDe(t, nDep, itens, nImg)}</span>
    <button class="x" data-ac="apagar" data-t="${t.id}" aria-label="Excluir ${esc(t.nome)}" title="Excluir tarefa">${ico.x}</button></div>`;
  return mover ? `<div class="linha-o" data-id="${t.id}">${html}</div>` : html;
}
// cada ícone abre a tarefa já no lugar dele; sem nada, sobra o de comentários para começar
// comentários em que alguém marcou a pessoa com @ e que ela ainda não leu (o balãozinho fica em destaque até ela abrir a tarefa)
const arrobasNovos = (t) => t.comentarios.filter((c) => (c.marcados || []).includes(EU) && !(c.lidoPor || []).includes(EU)).length;
const pontoArroba = (t) => arrobasNovos(t) ? '<i class="pto-arroba" aria-hidden="true">@</i>' : '';
function marcasDe(t, nDep, itens, nImg) {
  const bt = (ir, html, titulo, classe) => `<button class="marca ${classe || ''}" data-ac="abrir" data-t="${t.id}" data-ir="${ir}" title="${titulo}" aria-label="${titulo} de ${esc(t.nome)}">${html}</button>`;
  let m = t.aniv ? `<button class="peq" data-ac="cartao" data-t="${t.id}">${ico.bolo} Cartão</button>` : '';
  if (t.comentarios.length) m += bt('com', `${ico.msg} ${t.comentarios.length}${pontoArroba(t)}`, arrobasNovos(t) ? 'Comentários: alguém marcou você' : 'Comentários', arrobasNovos(t) ? 'tem-arroba' : '');
  if (itens.length) m += bt('ck', `${ico.lista} ${itens.filter((c) => c.feito).length}/${itens.length}`, 'Checklist');
  if (nImg) m += bt(t.comentarios.some((c) => c.imgs.length) ? 'com' : 'ck', ico.img, 'Fotos');
  if (nDep) m += bt('lig', `${ico.elo} ${nDep}`, 'Ligações');
  if (!t.comentarios.length && !itens.length && !nImg) m += bt('com', ico.msg, 'Comentários, checklist e fotos', 'vazia');
  if (t.cliente && t.cliente.length) m += bt('tempo', `${t.cliente.length}ª entrega`, 'Entregas ao cliente');
  return botaoRelogio(t, 'marca', t.grupo === 'reuniao') + agendaIcone(t) + m;
}
const cabecaColunas = (bl) => `<div class="colunas ${bl ? 'tem-bloco' : ''}" aria-hidden="true"><span></span><span class="${bl ? 'cab-bloco' : ''}">${bl || 'Atividade'}</span><span title="${P && P.uteis ? 'Dias úteis' : 'Dias corridos'}">Prazo</span><span>Responsável</span><span>Início</span><span>Fim</span><span>Status</span><span></span><span></span></div>`;
function reordenar(novos) {
  const por = new Map(P.tarefas.map((t) => [String(t.id), t])), dentro = new Set(novos);
  let k = 0;
  const primeiro = por.get(novos[0]);
  P.tarefas = P.tarefas.map((t) => (dentro.has(String(t.id)) ? por.get(novos[k++]) : t));
  registrar(`mudou a ordem das tarefas em ${onde(primeiro)}`); desenhar();
}
function ligarOrdem() {
  document.querySelectorAll('[data-ordem]').forEach((c) => ArrastarOrdem.registrar(c, { bloco: '.linha-o', cabecalho: '.tl', parado: true, id: (b) => b.dataset.id, aoSoltar: reordenar }));
  // as tarefas mãe também mudam de lugar pela alça (modelo.js: grava no servidor e recarrega)
  document.querySelectorAll('[data-ordem-mae]').forEach((c) => ArrastarOrdem.registrar(c, { bloco: '.etapa', cabecalho: '.e-topo', id: (b) => b.dataset.id, aoSoltar: reordenarMaes }));
  // os grupos de fora do cronograma (avulsas, reuniões, CX) também mudam de lugar pela alça
  document.querySelectorAll('[data-ordem-grupo]').forEach((c) => ArrastarOrdem.registrar(c, { bloco: '.etapa', cabecalho: '.e-topo', id: (b) => b.dataset.id, aoSoltar: reordenarGrupos }));
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-ir]'); if (!b) return;
  setTimeout(() => document.querySelector(`.gaveta [data-sec="${b.dataset.ir}"]`)?.scrollIntoView({ block: 'start' }));
});
const colunas = () => `<div class="tl tl-cab"><span></span><span>Atividade</span><span>Responsável</span><span>Início</span><span>Fim</span><span>Status</span><span></span><span></span></div>`;
function caixaEtapa(i, lista, chave, aberto) {
  const e = P.etapas[i], todas = daEtapa(i), feitas = todas.filter((t) => t.feita).length, s = sitEtapa(i);
  const unidade = P.uteis ? 'dias úteis' : 'dias';
  const alca = ArrastarOrdem.alca('esta tarefa mãe').replace('class="alca-arrastar"', 'class="alca-arrastar alca-mae"');
  return `<div class="etapa ${s.k === 'atrasada' ? 'atrasada' : ''} ${etapaFeita(i) ? 'feita' : ''} ${!etapaFeita(i) && !respsEtapa(i).length ? 'orfa' : ''}" data-id="${e.sid}">
    <div class="e-topo mg" data-ac="abre" data-v="${chave}" data-a="${aberto ? 1 : 0}">${alca}
      <button class="e-nome" aria-expanded="${aberto}"><span class="seta">${aberto ? '▾' : '▸'}</span>${num(e)}<span class="mae">${esc(e.nome)}</span></button>
      <span class="c-dias" title="${P.uteis ? 'Dias úteis' : 'Dias corridos'}"><input type="number" min="1" max="400" value="${e.prog ? diasMae(e) : ''}" placeholder="${e.prog ? '' : e.dur}" data-mudar="dur" data-v="${i}" aria-label="${unidade} de ${esc(e.nome)}"> <span class="dim">${unidade}</span></span>
      <span class="c-resp">${botaoResp(e)}</span>
      <span class="c-data c-ini">${campoData(e, 'ini')}</span><span class="c-data c-fim">${campoData(e, 'fim')}</span>
      <span class="c-st">${pilula(e)}${iconeAviso(e)}</span>
      <span class="coment-mae mae-marcas"><button class="peq ${arrobasNovos(e) ? 'tem-arroba' : ''}" data-ac="abrir" data-t="${e.id}" title="${arrobasNovos(e) ? 'Comentários da tarefa mãe: alguém marcou você' : 'Comentários da tarefa mãe'}" aria-label="Comentários de ${esc(e.nome)}">${ico.msg}${e.comentarios.length ? ` ${e.comentarios.length}` : ''}${pontoArroba(e)}</button>${botaoRelogio(e, 'peq')}</span>
      <span class="dim conta">${feitas}/${todas.length}</span></div>
    ${aberto ? `<div class="e-corpo" data-ordem>${lista.length ? lista.map((t) => linha(t, false, true)).join('') : '<p class="dim">Sem tarefas.</p>'}${adicionar('etapa', i)}</div>` : ''}</div>`;
}

// "Alterações" já aparece lá em cima, como tarefa mãe: o grupo de fora do cronograma não tem mais esse (o que vinha nele foi para CX ou Tarefas avulsas)
const OUTROS = { avulsa: 'Tarefas avulsas', reuniao: 'Reuniões e visitas', cx: 'CX' };
const ordemDosGrupos = () => { const q = (P.ordemGrupos || []).filter((g) => OUTROS[g]); return [...q, ...Object.keys(OUTROS).filter((g) => !q.includes(g))]; };
function caixaGrupo(g, lista, chave, aberto) {
  const feitas = lista.filter((t) => t.feita).length;
  const alca = ArrastarOrdem.alca('este grupo').replace('class="alca-arrastar"', 'class="alca-arrastar alca-mae"');
  return `<div class="etapa ${lista.length && feitas === lista.length ? 'feita' : ''}" data-id="${g}"><div class="e-topo mg solta" data-ac="abre" data-v="${chave}" data-a="${aberto ? 1 : 0}">${alca}<button class="e-nome" aria-expanded="${aberto}"><span class="seta">${aberto ? '▾' : '▸'}</span><span class="mae">${OUTROS[g]}</span></button><span class="dim conta">${feitas}/${lista.length}</span></div>
    ${aberto ? `${agendaBarra(g)}<div class="e-corpo" data-ordem>${lista.filter((t) => !t.aniv).map((t) => linha(t, false, true)).join('')}${adicionar(g, -1)}</div>${g === 'cx' && !NO_MODELO ? caixaAniversarios() : ''}` : ''}</div>`;
}
const estaAberto = (k, padrao) => k in ABERTOS ? ABERTOS[k] : padrao;

// ---------------- cronograma: cores por status, zoom por dia, semana ou mês
const GV = { zoom: 'semana', zoomCli: 'mes', quem: 'todos', bloco: 'todos', fora: new Set(), abertas: new Set(), base: null, x: null, xCli: null, y: 0, foco: null, arrastou: 0, arrastando: false };
const LARG = { dia: 40, semana: 16, mes: 5 };
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const difDias = (a, b) => Math.round((b - a) / 864e5);
const dm = (d) => `${d.getDate()} ${MES3[d.getMonth()]}`;
const periodo = (a, b) => +a === +b ? dm(a) : a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `${a.getDate()} – ${dm(b)}` : `${dm(a)} – ${dm(b)}`;
const extenso = (d) => `${DSEM[d.getDay()]}, ${dm(d)} ${d.getFullYear()}`;
const nDias = (a, b) => { const n = contar(a, b, P.uteis); return `${n} ${palavraDias(n)}`; };

// o trecho que cada linha ocupa
function trecho(t) {
  if (t.ehEtapa) return t.prog ? { ini: t.de, fim: t.prazo, ate: t.ate } : null;
  const d = datasDe(t);
  return d && (t.etapa === null ? { ...d, ate: d.fim } : d);
}

function linhasGantt() {
  const filtrando = GV.quem !== 'todos' || GV.fora.size > 0;
  const passaQ = (ids) => GV.quem === 'todos' || (GV.quem === 'nenhum' ? !ids.length : ids.includes(GV.quem));
  const passa = (t) => passaQ(respsDe(t)) && !GV.fora.has(stTarefa(t));
  const L = [];
  let bloco = '';
  P.etapas.forEach((e, i) => {
    if (GV.bloco !== 'todos' && e.bloco !== GV.bloco && e.bloco !== 'Início') return;
    const filhas = daEtapa(i).filter(passa);
    if (filtrando && !filhas.length && !(passaQ(respsEtapa(i)) && !GV.fora.has(stEtapa(i)))) return;
    if (e.bloco !== bloco) L.push({ bloco: bloco = e.bloco });
    const aberta = GV.abertas.has('E' + i);
    L.push({ mae: e, i, aberta, total: daEtapa(i).length, feitas: daEtapa(i).filter((t) => t.feita).length });
    if (aberta) filhas.forEach((t) => L.push({ t }));
  });
  const limite = soma(entrega() || HOJE, 60);
  const soltas = vivas().filter((t) => t.etapa === null && !t.aniv && t.prazo && deIso(t.prazo) <= limite && passa(t)).sort((a, b) => a.prazo.localeCompare(b.prazo));
  if (soltas.length) {
    const aberta = GV.abertas.has('soltas');
    L.push({ bloco: 'Fora do cronograma' }, { soltas, aberta });
    if (aberta) soltas.forEach((t) => L.push({ t }));
  }
  return L;
}

// régua de datas e fundo (fins de semana, meses e o dia de hoje)
function eixoGantt(datas, zoom) {
  const px = LARG[zoom];
  let de = soma(new Date(Math.min(...datas)), -7);
  while (de.getDay() !== 1) de = soma(de, -1);
  if (zoom === 'mes') de = dia(de.getFullYear(), de.getMonth(), 1);
  const ult = soma(new Date(Math.max(...datas)), Math.ceil(220 / px));
  const total = Math.max(difDias(de, ult) + 1, Math.ceil(1100 / px));
  const larg = total * px, x = (d) => difDias(de, d) * px;
  const dias = Array.from({ length: total }, (_, n) => soma(de, n));
  const faixaDe = (ini, n) => `left:${x(ini)}px;width:${n * px}px`;
  const meses = dias.filter((d, n) => n === 0 || d.getDate() === 1);
  const tamMes = (d) => difDias(d, dia(d.getFullYear(), d.getMonth() + 1, 1));
  let cima, baixo;
  if (zoom === 'mes') {
    const anos = dias.filter((d, n) => n === 0 || (d.getDate() === 1 && d.getMonth() === 0));
    cima = anos.map((d, n) => `<span class="gt-m" style="${faixaDe(d, difDias(d, anos[n + 1] || soma(de, total)))}"><b>${d.getFullYear()}</b></span>`).join('');
    baixo = meses.map((d) => `<span class="gt-u" style="${faixaDe(d, tamMes(d))}"><b>${MES3[d.getMonth()]}</b></span>`).join('');
  } else {
    cima = meses.map((d, n) => { const lm = difDias(d, meses[n + 1] || soma(de, total)); return `<span class="gt-m" style="${faixaDe(d, lm)}"><b>${lm * px > 120 ? `${MESES[d.getMonth()]} ${d.getFullYear()}` : MES3[d.getMonth()]}</b></span>`; }).join('');
    baixo = zoom === 'dia'
      ? dias.map((d) => `<span class="gt-u ${util(d) ? '' : 'folga'} ${+d === +HOJE ? 'hoje' : ''}" style="${faixaDe(d, 1)}"><small>${DSEM[d.getDay()]}</small><b>${d.getDate()}</b></span>`).join('')
      : dias.filter((d) => d.getDay() === 1).map((d) => `<span class="gt-u ${HOJE >= d && HOJE < soma(d, 7) ? 'hoje' : ''}" style="${faixaDe(d, 7)}"><small>semana</small><b>${d.getDate()} – ${soma(d, 6).getDate()}</b></span>`).join('');
  }
  const folgas = zoom === 'mes' ? '' : dias.filter((d) => !util(d)).map((d) => `<i class="folga" style="${faixaDe(d, 1)}"></i>`).join('');
  const fundo = `<div class="gt-fundo" style="width:${larg}px">${folgas}${meses.map((d) => `<i class="mes" style="left:${x(d)}px"></i>`).join('')}<i class="hoje" style="left:${x(HOJE) + px / 2}px" title="Hoje"></i></div>`;
  return { px, de, larg, x, cima, baixo, fundo };
}
const linhaGantt = (larg, classe, nome, faixa) => `<div class="gt-lin ${classe}"><div class="gt-nome">${nome}</div><div class="gt-faixa" style="width:${larg}px">${faixa}</div></div>`;
const botoesZoom = (atual) => `<div class="seg" role="group" aria-label="Ver por">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([v, n]) => `<button class="${atual === v ? 'on' : ''}" aria-pressed="${atual === v}" data-ac="gtZoom" data-v="${v}">${n}</button>`).join('')}</div><button class="peq" data-ac="gtHoje">Ir para hoje</button>`;
const rolo = (eixo, linhas, extra2) => `<div class="gt-rolo" data-de="${iso(eixo.de)}" ${extra2 || ''}><div class="gt-tudo">
  <div class="gt-cab"><div class="gt-canto">Tarefa</div><div class="gt-eixo" style="width:${eixo.larg}px">${eixo.cima}${eixo.baixo}</div></div>
  <div class="gt-corpo">${eixo.fundo}${linhas || '<p class="dim" style="padding:16px">Nada com esse filtro.</p>'}</div></div></div>`;

function gantt() {
  const L = linhasGantt();
  const datas = [HOJE, ...P.etapas.filter((e) => e.prog).flatMap((e) => [e.de, e.ate]), ...L.flatMap((l) => l.soltas ? l.soltas.flatMap((t) => { const d = datasDe(t); return [d.ini, d.fim]; }) : [])];
  const bv = baseVista();
  if (bv) Object.values(bv.itens).forEach((g) => datas.push(deIso(g.ini), deIso(g.fim)));
  const eixo = eixoGantt(datas, GV.zoom), { px, larg, x } = eixo;

  const barra = (t, k, tr, mae) => {
    const sb = sombra(t, tr, x, px);
    const w = (difDias(tr.ini, tr.fim) + 1) * px, fimTotal = x(tr.ate) + px, pode = k !== 'feito';
    const lt = t.cliente && t.cliente.length ? linhaDoTempo(t) : null, comEle = !!rodadaAberta(t), parou = !!(mae ? pausaDaMae(+t.id.slice(1)) : !t.feita && pausaAberta(t)), aberto = comEle || parou;
    const faixas = lt ? lt.segs.filter((s) => !s.eu && s.ate > s.de).map((s) => `<i class="gt-cli" style="left:${x(s.de) + px}px;width:${x(s.ate) - x(s.de)}px"></i>`).join('') : '';
    const paradas = (t.pausas || []).map((r) => ({ de: deIso(r.de), ate: r.ate ? deIso(r.ate) : HOJE })).filter((r) => r.ate > r.de).map((r) => `<i class="gt-par" style="left:${x(r.de) + px}px;width:${x(r.ate) - x(r.de)}px"></i>`).join('');
    const atraso = pode && !aberto && tr.fim < HOJE ? difDias(tr.fim, HOJE) : 0;
    const vai = !aberto && tr.ate > tr.fim ? `<i class="gt-atraso" style="left:${x(tr.fim) + px}px;width:${fimTotal - x(tr.fim) - px}px"></i>` : '';
    // ligações: para desenhar as setas e escrever FS+n
    const lig = mae ? (t.apos !== '' && antDecl(+t.id.slice(1)) >= 0 ? [{ id: 'E' + antDecl(+t.id.slice(1)), tipo: t.tipo || 'FS', lag: t.lag }, ...(t.ligs || []).filter((x) => x.ref !== t).map((x) => ({ id: 'E' + x.j, tipo: x.tipo, lag: x.ref.lag }))] : []) : t.etapa === null ? [] : ligacoes(t).map((l) => ({ id: l.p.id, tipo: l.tipo, lag: l.lag - l.extra }));
    const fs2 = (mae ? t.parada : t.feita) ? '' : lig.filter((l) => l.lag || l.tipo !== 'FS').map((l) => textoLag(l.tipo, l.lag))[0];
    const fora = passaDaMae(t);
    return `${sb.html}<div class="gt-barra st-${k} ${atraso ? 'atr' : ''} ${fora ? 'fora' : ''}" role="button" tabindex="0" data-ac="abrir" data-t="${t.id}" data-ini="${iso(tr.ini)}" data-fim="${iso(tr.fim)}" ${pode ? 'data-mover' : ''} ${lig.length ? `data-liga="${lig.map((l) => `${l.id}:${l.tipo}`).join(',')}"` : ''} aria-label="${esc(t.nome)}: ${STATUS[k]}, ${periodo(tr.ini, tr.fim)}" style="left:${x(tr.ini)}px;width:${w}px">${w >= 108 && !lt ? `<span>${STATUS[k]}</span>` : ''}${pode ? '<i class="gt-alca" title="Arraste para mudar o fim"></i>' : ''}</div>${vai}${faixas}${paradas}
      <span class="gt-data ${atraso || fora ? 'atr' : ''}" style="left:${Math.max(x(tr.ini) + w, vai ? fimTotal : 0, aberto ? x(HOJE) + px : 0, sb.fim) + 9}px">${periodo(tr.ini, tr.fim)}${mae && GV.zoom !== 'mes' && !sb.delta ? ` · ${nDias(tr.ini, tr.fim)}` : ''}${fs2 ? ` · ${fs2}` : ''}${atraso && !sb.delta ? ` · atrasada ${atraso} ${atraso === 1 ? 'dia' : 'dias'}` : ''}${fora ? ' · passa da mãe' : ''}${lt ? ` · você ${lt.eu} d · cliente ${lt.cli} d` : ''}${comEle ? ' · com o cliente' : parou ? ' · parado' : ''}${sb.delta}</span>`;
  };
  const losango = (t) => `<i class="gt-marco st-${stTarefa(t)}" role="button" tabindex="0" data-ac="abrir" data-t="${t.id}" aria-label="${esc(t.nome)}, ${fmt(deIso(t.prazo))}" style="left:${x(deIso(t.prazo)) + px / 2 - 7}px"></i>`;
  const seta = (chave, aberta, nome) => `<button class="gt-abre" data-ac="gtAbre" data-v="${chave}" aria-expanded="${aberta}" aria-label="${aberta ? 'Fechar' : 'Abrir'} ${esc(nome)}">${aberta ? '▾' : '▸'}</button>`;
  const fantasma = (t, ini, liga) => `<div class="gt-barra fantasma" role="button" tabindex="0" data-ac="abrir" data-t="${t.id}" ${liga ? `data-liga="${liga}"` : ''} aria-label="${esc(t.nome)}: sem data" style="left:${x(ini)}px">sem data</div>`;
  const lugarMae = (i) => { let j = antDecl(i); while (j >= 0 && !P.etapas[j].prog) j = antDecl(j); return passoP(j >= 0 ? soma(P.etapas[j].ate, 1) : deIso(P.inicio)); };
  const semDatas = (txt) => `<span class="gt-data" style="left:${x(HOJE) + px + 9}px">${txt}</span>`;

  const linhas = L.map((l) => {
    if (l.bloco) return `<div class="gt-bloco"><span>${l.bloco}</span></div>`;
    if (l.mae) {
      const e = l.mae, tr = trecho(e), k = stEtapa(l.i);
      return linhaGantt(larg, 'topo', `${seta(e.id, l.aberta, e.nome)}<button class="gt-tit" data-ac="abrir" data-t="${e.id}" title="${esc(e.nome)}">${num(e)}<span class="mae">${esc(e.nome)}</span></button><small class="dim">${l.feitas}/${l.total}</small>`,
        tr ? barra(e, k, tr, true) : sombra(e, null, x, px).html + (e.apos === '' ? semDatas('sem data') : fantasma(e, lugarMae(l.i), antDecl(l.i) >= 0 ? `E${antDecl(l.i)}:FS` : '')));
    }
    if (l.soltas) return linhaGantt(larg, 'topo', `${seta('soltas', l.aberta, 'reuniões e avulsas')}<button class="gt-tit" data-ac="gtAbre" data-v="soltas"><span class="mae">Reuniões e avulsas</span></button><small class="dim">${l.soltas.length}</small>`, l.aberta ? '' : l.soltas.map(losango).join(''));
    const t = l.t, tr = trecho(t);
    const nome = `<button class="gt-tit" data-ac="abrir" data-t="${t.id}" title="${esc(t.nome)}">${num(t)}${esc(t.nome)}</button>`;
    if (!tr) {
      const elos = t.etapa === null ? [] : ligacoes(t), ligada = t.etapa !== null && (t.pred.length || sucessoras(t).length);
      return linhaGantt(larg, 'sub', nome, sombra(t, null, x, px).html + (ligada ? fantasma(t, elos.length ? inicioPela(mandante(elos)) : P.etapas[t.etapa].prog ? P.etapas[t.etapa].de : lugarMae(t.etapa), t.pred.map((id) => `${id}:${t.tipo[id] || 'FS'}`).join(',')) : semDatas('sem data')));
    }
    if (t.etapa === null && +tr.ini === +tr.fim) return linhaGantt(larg, 'sub', nome, `${losango(t)}<span class="gt-data" style="left:${x(tr.fim) + px / 2 + 14}px">${dm(tr.fim)}</span>`);
    return linhaGantt(larg, 'sub', nome, barra(t, stTarefa(t), tr, false));
  }).join('');

  const op = (v, nome, atual) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${nome}</option>`;
  const quantos = (k) => vivas().filter((t) => !t.aniv && (t.etapa !== null || t.prazo) && stTarefa(t) === k).length;
  return `<div class="gt-ferr">${botoesZoom(GV.zoom)}
      <select data-mudar="gtQuem" aria-label="Responsável no cronograma">${op('todos', 'Todos os responsáveis', GV.quem)}${P.pessoas.map((id) => op(id, U(id).nome, GV.quem)).join('')}${op('nenhum', 'Sem responsável', GV.quem)}</select>
      ${P.arq && P.int ? `<select data-mudar="gtBloco" aria-label="Parte do projeto">${op('todos', 'Arquitetura e interiores', GV.bloco)}${op('Arquitetura', 'Só arquitetura', GV.bloco)}${op('Interiores', 'Só interiores', GV.bloco)}</select>` : ''}
      <button class="peq" data-ac="gtTodas" data-v="1">Abrir todas</button><button class="peq" data-ac="gtTodas" data-v="0">Fechar todas</button></div>
    ${ferrBase()}
    <div class="gt-leg">${Object.entries(STATUS).map(([k, n]) => `<button class="gt-chip" data-ac="gtStatus" data-v="${k}" aria-pressed="${!GV.fora.has(k)}" title="${GV.fora.has(k) ? 'Mostrar' : 'Esconder'} ${n.toLowerCase()}"><i class="st-${k}"></i>${n} <span class="dim">${quantos(k)}</span></button>`).join('')}<span class="gt-chip"><i class="q tcli"></i>Tempo com o cliente</span><span class="gt-chip"><i class="q tpar"></i>Tempo parado</span></div>
    ${resumoBase()}${rolo(eixo, linhas)}
    <p class="dim gt-nota">Clique numa barra para abrir. Arraste a barra para mudar o início e a ponta direita para mudar o fim. As setas são as ligações; o listrado vermelho é o que passou do prazo, o azul é o tempo com o cliente e o cinza é o tempo parado.</p>`;
}

// ---------------- linha do tempo base: uma foto das datas para comparar depois
const basesDe = () => P.bases || (P.bases = []);
const baseVista = () => GV.base ? basesDe().find((b) => b.v === GV.base) : null;
const itensDaBase = () => [...P.etapas.filter((e) => e.prog), ...vivas().filter((t) => !t.aniv && (t.etapa !== null || t.prazo))];
function fotoBase() {
  const itens = {};
  itensDaBase().forEach((t) => { const tr = trecho(t); if (tr) itens[t.id] = { ini: iso(tr.ini), fim: iso(tr.ate > tr.fim ? tr.ate : tr.fim) }; });
  return itens;
}
// compara o fim de hoje (ou o dia em que foi concluída) com o fim guardado
function comparar(t, b, tr) {
  const antes = b.itens[t.id];
  if (!antes) return { k: 'nova', txt: `não estava na V${b.v}` };
  if (!tr) return { k: 'sem', txt: 'sem data hoje' };
  const i = t.ehEtapa ? +t.id.slice(1) : null, feita = t.ehEtapa ? etapaFeita(i) : t.feita;
  let fim = tr.ate > tr.fim ? tr.ate : tr.fim;
  const conclusao = feita ? (t.ehEtapa ? daEtapa(i).map((x) => x.feitaEm) : [t.feitaEm]).filter(Boolean).sort().pop() : null;
  if (conclusao) fim = deIso(conclusao);
  else if (!feita && !rodadaAberta(t) && !pausaAberta(t) && fim < HOJE) fim = passoP(HOJE);
  const n = saltos(deIso(antes.fim), fim, P.uteis);
  return n > 0 ? { k: 'atrasou', n, txt: `atrasou ${n} d` } : n < 0 ? { k: 'adiantou', n, txt: `adiantou ${-n} d` } : { k: 'prazo', n, txt: 'no prazo' };
}
// a sombra da linha base atrás da barra
function sombra(t, tr, x, px) {
  const b = baseVista(); if (!b) return { html: '', delta: '', fim: 0 };
  const g = b.itens[t.id], c = comparar(t, b, tr);
  const delta = `<b class="gt-delta ${c.k}">${c.txt}</b>`;
  if (!g) return { html: '', delta, fim: 0 };
  const de = deIso(g.ini), ate = deIso(g.fim), larg = (difDias(de, ate) + 1) * px;
  return { html: `<i class="gt-base ${c.k}" title="Linha base V${b.v}: ${periodo(de, ate)}" style="left:${x(de)}px;width:${larg}px"></i>`, delta, fim: x(de) + larg };
}
function ferrBase() {
  const bases = basesDe();
  return `<div class="gt-ferr gt-base-ferr"><button class="peq" data-base="salvar">Salvar linha do tempo base</button>${bases.length ? `<button class="peq ${GV.base ? 'on' : ''}" data-base="ver" aria-pressed="${!!GV.base}">${GV.base ? 'Esconder linha base' : 'Exibir linha base'}</button>
    <select data-base-v aria-label="Qual linha base comparar">${bases.map((b) => `<option value="${b.v}" ${b.v === (GV.base || bases.length) ? 'selected' : ''}>V${b.v} · ${hora(b.quando)} · ${U(b.quem).nome}</option>`).join('')}</select>` : '<span class="dim">Guarda as datas de hoje para comparar depois.</span>'}</div>`;
}
function resumoBase() {
  const b = baseVista(); if (!b) return '';
  const cont = { prazo: 0, adiantou: 0, atrasou: 0 };
  P.etapas.filter((e) => e.prog).forEach((e) => { const c = comparar(e, b, trecho(e)); if (c.k in cont) cont[c.k]++; });
  const n = entrega() ? saltos(deIso(b.entrega), entrega(), P.uteis) : 0;
  return `<p class="gt-resumo">A sombra atrás de cada barra é a <b>V${b.v}</b> (${hora(b.quando)}). Entrega: era ${fmt(deIso(b.entrega))}, agora ${fmt(entrega())}
    <b class="${n > 0 ? 'atrasou' : n < 0 ? 'adiantou' : ''}">${n > 0 ? `atrasou ${n} ${palavraDias(n)}` : n < 0 ? `adiantou ${-n} ${palavraDias(-n)}` : 'sem mudança'}</b>.
    Tarefas mãe: ${cont.prazo} no prazo, <b class="adiantou">${cont.adiantou} ${cont.adiantou === 1 ? 'adiantou' : 'adiantaram'}</b>, <b class="atrasou">${cont.atrasou} ${cont.atrasou === 1 ? 'atrasou' : 'atrasaram'}</b>.</p>`;
}
function salvarBase() {
  if (!entrega()) return avisar('Nenhuma tarefa mãe tem data ainda: não há o que guardar.');
  const bases = basesDe(), v = bases.length ? bases[bases.length - 1].v + 1 : 1, antes = GV.base;
  bases.push({ v, quando: new Date(), quem: EU, entrega: iso(entrega()), itens: fotoBase() });
  if (GV.base) GV.base = v;
  registrar(`salvou a linha do tempo base V${v}`); desenhar();
  desfazer(`Linha do tempo base V${v} salva.`, () => { bases.pop(); GV.base = antes; registrar(`desfez a linha do tempo base V${v}`); desenhar(); });
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-base]'); if (!b) return;
  if (b.dataset.base === 'salvar') return salvarBase();
  GV.base = GV.base ? null : +document.querySelector('[data-base-v]').value; desenhar();
});
document.addEventListener('change', (ev) => { if (ev.target.matches?.('[data-base-v]')) { GV.base = +ev.target.value; desenhar(); } });
// a primeira linha base do exemplo é o plano do começo
function baseDoExemplo(p, quando) {
  const itens = fotoBase();
  p.etapas.forEach((e, i) => {
    if (!e.prog) return;
    const k = saltos(e.de, e.planoDe, p.uteis);
    itens[e.id] = { ini: iso(e.planoDe), fim: iso(e.planoAte) };
    daEtapa(i).filter((t) => !t.feita).forEach((t) => { const g = itens[t.id]; if (g && k) itens[t.id] = { ini: iso(andar(deIso(g.ini), k, p.uteis)), fim: iso(andar(deIso(g.fim), k, p.uteis)) }; });
  });
  // uma que ficou pronta antes do previsto, para aparecer o "adiantou"
  const cedo = p.etapas.find((e) => e.prog && /^conceitual$/i.test(e.nome));
  const pronto = cedo && daEtapa(+cedo.id.slice(1)).map((t) => t.feitaEm).filter(Boolean).sort().pop();
  if (pronto && itens[cedo.id]) itens[cedo.id].fim = iso(andar(deIso(pronto), 2, p.uteis));
  p.bases = [{ v: 1, quando, quem: 'rk', entrega: iso(entregaPlano()), itens }];
}

// ---------------- a tarefa aberta tem duas abas: ela mesma e as entregas ao cliente
let abaGav = 'tarefa', abaDe = null;
function entregasDe(t) {
  const { acoes } = avisos(t);
  if (!t.cliente || !t.cliente.length) return `<div class="g-par"><p class="dim">Nenhuma entrega ainda. Cada vez que o status vira "Entregue / Cliente", ela aparece aqui, com a data em que foi e a que voltou.</p>
    ${t.feita ? '' : `<div><button class="peq pri" data-entregar="${t.id}">Entregar ao cliente agora</button></div>`}</div>`;
  const r = rodadaAberta(t);
  return `<div class="g-par">${r ? `<div class="avisos"><p class="av-lin cliente">${iconeNivel('cliente')}<span>${esc(comCliente(t).txt)}. O seu prazo está parado.</span></p><div>${acoes}</div></div>` : t.feita ? '' : `<div><button class="peq" data-entregar="${t.id}">Entregar de novo ao cliente</button></div>`}${secaoTempo(t)}</div>`;
}
gaveta = ((base) => function (t) {
  if (abaDe !== t.id) { abaDe = t.id; abaGav = 'tarefa'; }
  const h = base(t), corte = h.indexOf('</header>') + 9, n = (t.cliente || []).length;
  const botao = (v, nome) => `<button role="tab" aria-selected="${abaGav === v}" class="${abaGav === v ? 'on' : ''}" data-gaba="${v}">${nome}</button>`;
  const abas = `<div class="g-abas" role="tablist">${botao('tarefa', 'Tarefa')}${botao('entregas', `Entregas${n ? ` <i>${n}</i>` : ''}${rodadaAberta(t) ? '<span class="g-ponto" title="Está com o cliente"></span>' : ''}`)}</div>`;
  return h.slice(0, corte) + abas + (abaGav === 'entregas' ? entregasDe(t) + '</aside>' : h.slice(corte));
})(gaveta);
// antes do clique que abre a tarefa: já escolhe a aba certa
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-ac="abrir"]');
  if (b && b.dataset.t) { abaDe = tarefa(b.dataset.t)?.id ?? b.dataset.t; abaGav = b.dataset.ir === 'tempo' ? 'entregas' : 'tarefa'; }
}, true);
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-gaba],[data-entregar]'); if (!b) return;
  if (b.dataset.gaba) { abaGav = b.dataset.gaba; desenhar(); const g = document.querySelector('.gaveta'); if (g) g.scrollTop = 0; return; }
  entregar(tarefa(b.dataset.entregar));
});

// ---------------- reuniões e visitas: um dia só, com horário
const reuData = (t) => `<span class="rot">Data</span><input type="date" data-reu="data" data-t="${t.id}" value="${t.prazo || ''}" aria-label="Data de ${esc(t.nome)}">`;
const reuHora = (t) => `<span class="rot">Horário</span><input type="time" data-reu="hora" data-t="${t.id}" value="${t.hora?.de || ''}" aria-label="Horário de ${esc(t.nome)}">`;
document.addEventListener('change', (ev) => {
  const c = ev.target; if (!c.dataset || !c.dataset.reu) return;
  const t = tarefa(c.dataset.t);
  if (c.dataset.reu === 'data') {
    t.ini = ''; t.prazo = c.value;
    if (!c.value) { t.repete = ''; t.rep = null; } else if (t.repete) t.ancora = c.value;
    registrar(c.value ? `marcou "${t.nome}" para ${fmt(deIso(c.value))}` : `tirou a data de "${t.nome}"`);
  } else {
    // mudou o começo: o fim anda junto, a reunião continua com a mesma duração
    const min = (x) => +x.slice(0, 2) * 60 + +x.slice(3), dura = t.hora && t.hora.de && t.hora.ate ? min(t.hora.ate) - min(t.hora.de) : 0;
    const fim = c.value && dura ? Math.min(min(c.value) + dura, 1439) : 0;
    t.hora = c.value ? { de: c.value, ate: fim ? `${String(Math.floor(fim / 60)).padStart(2, '0')}:${String(fim % 60).padStart(2, '0')}` : '' } : null;
    registrar(c.value ? `marcou o horário de "${t.nome}": ${c.value}` : `tirou o horário de "${t.nome}"`);
  }
  desenhar();
});

// o que o cliente vê: só as etapas e as reuniões, sem subtarefas, nomes ou status internos
function textoComVoce(e) {
  if (!e.cliente || !e.cliente.length) return '';
  const n = diasDe(e.cliente, P.uteis), total = `${n} ${palavraDias(n)} com você`;
  return !rodadaAberta(e) ? total : n ? `aguardando você · ${total}` : 'aguardando você desde hoje';
}
function ganttCliente() {
  const etapas = P.etapas.map((e, i) => ({ e, i })).filter((x) => x.e.prog);
  const reunioes = vivas().filter((t) => t.grupo === 'reuniao' && t.prazo);
  const eixo = eixoGantt([HOJE, ...etapas.flatMap((x) => [x.e.de, x.e.ate]), ...reunioes.map((t) => deIso(t.prazo))], GV.zoomCli), { px, larg, x } = eixo;
  const nomes2 = { feito: 'Concluída', andamento: 'Em andamento', seguir: 'A seguir' };
  let bloco = '';
  const linhas = etapas.map(({ e, i }) => {
    const k = etapaFeita(i) ? 'feito' : e.de <= HOJE ? 'andamento' : 'seguir', w = (difDias(e.de, e.ate) + 1) * px;
    const cab = e.bloco !== bloco ? `<div class="gt-bloco"><span>${bloco = e.bloco}</span></div>` : '';
    const voce = textoComVoce(e);
    const faixas = (e.cliente || []).map((r) => ({ de: deIso(r.de), ate: r.ate ? deIso(r.ate) : HOJE })).filter((r) => r.ate > r.de).map((r) => `<i class="gt-cli" style="left:${x(r.de) + px}px;width:${x(r.ate) - x(r.de)}px"></i>`).join('');
    return cab + linhaGantt(larg, 'topo', `<span class="gt-tit mae">${esc(e.nome)}</span>`,
      `<div class="gt-barra sove st-${k}" title="${esc(e.nome)}: ${nomes2[k].toLowerCase()}, ${periodo(e.de, e.ate)}" style="left:${x(e.de)}px;width:${w}px">${w >= 108 && !voce ? `<span>${nomes2[k]}</span>` : ''}</div>${faixas}<span class="gt-data" style="left:${Math.max(x(e.de) + w, rodadaAberta(e) ? x(HOJE) + px : 0) + 9}px">${periodo(e.de, e.ate)}${voce ? ` · ${voce}` : ''}</span>`);
  }).join('') + (reunioes.length ? `<div class="gt-bloco"><span>Encontros</span></div>${linhaGantt(larg, 'topo', '<span class="gt-tit">Reuniões e visitas</span>', reunioes.map((t) => `<i class="gt-marco sove st-andamento" title="${esc(t.nome)}: ${fmt(deIso(t.prazo))}" style="left:${x(deIso(t.prazo)) + px / 2 - 7}px"></i>`).join(''))}` : '');
  return `<div class="gt-ferr">${botoesZoom(GV.zoomCli)}</div>
    <div class="gt-leg">${Object.entries(nomes2).map(([k, n]) => `<span class="gt-chip"><i class="st-${k}"></i>${n}</span>`).join('')}${etapas.some((x) => textoComVoce(x.e)) ? '<span class="gt-chip"><i class="q tcli"></i>Tempo com você</span>' : ''}</div>
    ${rolo(eixo, linhas, 'data-cli="1"')}`;
}

// setas entre as barras ligadas
function desenharSetas() {
  const corpo = $('.gt-corpo'); if (!corpo) return;
  corpo.querySelector('.gt-setas')?.remove();
  const onde2 = (el) => { const f = el.parentElement; return { x1: f.offsetLeft + el.offsetLeft, x2: f.offsetLeft + el.offsetLeft + el.offsetWidth, y: f.offsetTop + el.offsetTop + el.offsetHeight / 2 }; };
  let traco = '', ponta = '';
  corpo.querySelectorAll('[data-liga]').forEach((el) => {
    const b = onde2(el);
    el.dataset.liga.split(',').forEach((par) => {
      const [id, tipo] = par.split(':');
      const o = corpo.querySelector(`.gt-barra[data-t="${id}"]`); if (!o) return;
      const a = onde2(o), meio = a.y + (b.y > a.y ? 16 : -16);
      if (tipo === 'SS') { const xx = Math.min(a.x1, b.x1) - 9; traco += `M${a.x1} ${a.y}H${xx}V${b.y}H${b.x1 - 4}`; ponta += `M${b.x1 - 6} ${b.y - 4}L${b.x1} ${b.y}L${b.x1 - 6} ${b.y + 4}Z`; return; }
      if (tipo === 'FF') { const xx = Math.max(a.x2, b.x2) + 9; traco += `M${a.x2} ${a.y}H${xx}V${b.y}H${b.x2 + 4}`; ponta += `M${b.x2 + 6} ${b.y - 4}L${b.x2} ${b.y}L${b.x2 + 6} ${b.y + 4}Z`; return; }
      traco += b.x1 >= a.x2 + 10 ? `M${a.x2} ${a.y}H${a.x2 + 5}V${b.y}H${b.x1 - 4}` : `M${a.x2} ${a.y}H${a.x2 + 5}V${meio}H${b.x1 - 10}V${b.y}H${b.x1 - 4}`;
      ponta += `M${b.x1 - 6} ${b.y - 4}L${b.x1} ${b.y}L${b.x1 - 6} ${b.y + 4}Z`;
    });
  });
  if (traco) corpo.insertAdjacentHTML('beforeend', `<svg class="gt-setas" style="width:${corpo.scrollWidth}px;height:${corpo.offsetHeight}px" aria-hidden="true"><path class="t" d="${traco}"/><path class="p" d="${ponta}"/></svg>`);
}

// mantém a posição da rolagem; na primeira vez, mostra o dia de hoje
function ajustarGantt() {
  dica(null);
  const r = $('.gt-rolo'); if (!r) return;
  const cli = !!r.dataset.cli, px = LARG[cli ? GV.zoomCli : GV.zoom], de = deIso(r.dataset.de), livre = () => r.clientWidth - r.querySelector('.gt-canto').offsetWidth;
  const guardado = cli ? GV.xCli : GV.x;
  if (GV.foco) { r.scrollLeft = difDias(de, GV.foco) * px - livre() / 2; GV.foco = null; }
  else r.scrollLeft = guardado === null ? difDias(de, HOJE) * px - livre() * 0.3 : guardado;
  if (!cli) r.scrollTop = GV.y;
  const anotar = () => { if (cli) GV.xCli = r.scrollLeft; else { GV.x = r.scrollLeft; GV.y = r.scrollTop; } };
  anotar();
  r.addEventListener('scroll', () => { anotar(); dica(null); });
  if (!cli) desenharSetas();
}
function zoomGantt(v) {
  const r = $('.gt-rolo'), cli = !!r?.dataset.cli;
  if (r) GV.foco = soma(deIso(r.dataset.de), Math.round((r.scrollLeft + (r.clientWidth - r.querySelector('.gt-canto').offsetWidth) / 2) / LARG[cli ? GV.zoomCli : GV.zoom]));
  GV[cli ? 'zoomCli' : 'zoom'] = v;
}
function hojeGantt() { if ($('.gt-rolo')?.dataset.cli) GV.xCli = null; else GV.x = null; }

// cartãozinho de datas ao passar o mouse
function dica(ev, html) {
  let d = extra.querySelector('.gt-dica');
  if (!ev) { d?.remove(); return; }
  if (!d) { d = document.createElement('div'); d.className = 'gt-dica'; extra.appendChild(d); }
  d.innerHTML = html;
  d.style.left = Math.max(8, Math.min(ev.clientX + 14, innerWidth - d.offsetWidth - 8)) + 'px';
  d.style.top = (ev.clientY + 18 + d.offsetHeight > innerHeight ? ev.clientY - d.offsetHeight - 12 : ev.clientY + 18) + 'px';
}
function textoDica(id) {
  const t = tarefa(id), mae = !!t.ehEtapa, i = mae ? +t.id.slice(1) : t.etapa, tr = trecho(t);
  const k = mae ? stEtapa(i) : stTarefa(t), quem = mae ? respsEtapa(i) : respsDe(t);
  const datas = !tr ? '' : +tr.ini === +tr.fim ? `<div><span class="dim">Dia</span> <b>${extenso(tr.fim)}</b></div>`
    : `<div><span class="dim">Começa</span> <b>${extenso(tr.ini)}</b></div><div><span class="dim">Termina</span> <b>${extenso(tr.fim)}</b></div><div class="dim">${nDias(tr.ini, tr.fim)}</div>`;
  const l = mae || t.etapa === null ? [] : ligacoes(t);
  const lig = mae ? (t.apos !== '' && t.depois >= 0 ? `<div class="dim">${t.manda ? textoLag(t.manda.tipo, t.manda.ref.lag) : textoLag(t.tipo, t.lag)} · com ${esc(P.etapas[t.manda ? t.manda.j : t.depois].nome)}</div>` : '') : l.length ? `<div class="dim">${textoLag(mandante(l).tipo, mandante(l).lag - mandante(l).extra)} · com ${esc(mandante(l).p.nome)}</div>` : '';
  return `<b class="${mae ? 'mae' : ''}">${esc(t.nome)}</b><span><i class="gt-tag st-${k}">${STATUS[k]}</i></span>${datas}${lig}<div class="dim">${quem.length ? esc(nomes(quem)) : 'Sem responsável'}</div>`;
}

// arrastar a barra muda o início; a ponta direita muda o fim. Com "desfazer"
const tirarDesfazer = () => extra.querySelector('.avisoT button')?.parentElement.remove();
function desfazer(txt, fn) {
  extra.querySelector('.avisoT')?.remove();
  const d = document.createElement('div'); d.className = 'avisoT'; d.innerHTML = `${esc(txt)} <button class="peq" style="margin-left:10px">Desfazer</button>`;
  d.querySelector('button').onclick = () => { d.remove(); fn(); };
  extra.appendChild(d); setTimeout(() => d.remove(), 9000);
}
function fotoDatas() {
  const et = P.etapas.map((e) => ({ dur: e.dur, tipo: e.tipo, lag: e.lag, apos: e.apos, fixo: e.fixo, prog: e.prog, tambem: (e.tambem || []).map((l) => ({ ...l })), antes: e.antes || null, status: e.status || '', cliente: (e.cliente || []).map((r) => ({ ...r })), pausas: (e.pausas || []).map((r) => ({ ...r })), pontes: [...(e.pontes || [])] }));
  const lista = [...P.tarefas], ta = lista.map((t) => ({ di: t.di, df: t.df, sem: t.sem, dur: t.dur, lag: { ...t.lag }, tipo: { ...t.tipo }, pred: [...t.pred], ini: t.ini, prazo: t.prazo, ancora: t.ancora, status: t.status, cliente: (t.cliente || []).map((r) => ({ ...r })), pausas: (t.pausas || []).map((r) => ({ ...r })), pontes: [...(t.pontes || [])] }));
  return { txt: JSON.stringify([et, ta]), volta: () => { et.forEach((v, i) => Object.assign(P.etapas[i], v)); ta.forEach((v, i) => Object.assign(lista[i], v, { tipo: { ...v.tipo }, lag: { ...v.lag }, pred: [...v.pred] })); } };
}
// arrastar a barra inteira leva o início e o fim juntos, com a mesma duração
function moverInteira(t, era, ini) {
  const fim = andar(ini, contar(era.ini, era.fim, P.uteis) - 1, P.uteis);
  const txt = `mudou "${t.nome}" para ${periodo(ini, fim)}`;
  if (t.etapa === null) {
    t.ini = +ini === +fim ? '' : iso(ini); t.prazo = iso(fim); if (t.repete) t.ancora = t.prazo;
    return fecharMudanca(txt);
  }
  cabeNaMae(t, ini, fim, () => { guardar(t, ini, fim); fecharMudanca(txt); });
}
function ajustar(id, campo, d) {
  const t = tarefa(id), antes = fotoDatas();
  if (campo === 'ini' && t.cliente?.length && iso(passoP(d)) > t.cliente[0].de) { desenhar(); return avisar(`Ela foi entregue ao cliente em ${fmt(deIso(t.cliente[0].de))}: o início não passa dessa data.`); }
  const era = t.ehEtapa || t.feita ? null : datasDe(t);
  if (campo === 'ini' && era && !era.lig) moverInteira(t, era, passoP(d));
  else mudarData(t, campo, iso(campo === 'fim' ? voltaP(d) : passoP(d)));
  if (dialogo.innerHTML) return; // está perguntando se aumenta a tarefa mãe
  if (fotoDatas().txt === antes.txt) return desenhar();
  const tr = trecho(t);
  desfazer(`"${t.nome}": ${periodo(tr.ini, tr.fim)} · entrega prevista ${fmt(entrega())}`, () => { antes.volta(); registrar(`desfez o ajuste de datas de "${t.nome}"`); desenhar(); });
}
document.addEventListener('pointerdown', (ev) => {
  const alca = ev.target.closest?.('.gt-alca'), corpo = ev.target.closest?.('.gt-barra[data-mover]');
  // no toque, só a ponta arrasta: o resto continua rolando a tela
  if (ev.button || (!alca && !corpo) || (!alca && ev.pointerType === 'touch')) return;
  const el = alca || corpo, b = alca ? alca.parentElement : corpo, campo = alca ? 'fim' : 'ini';
  ev.preventDefault();
  const px = LARG[GV.zoom], ini = deIso(b.dataset.ini), fim = deIso(b.dataset.fim), x0 = ev.clientX, esq = b.style.left, largura = b.style.width, esq0 = b.offsetLeft;
  let novo = campo === 'fim' ? fim : ini, andou = false;
  el.setPointerCapture(ev.pointerId);
  const mover = (e) => {
    if (!andou && Math.abs(e.clientX - x0) < 4) return;
    andou = GV.arrastando = true;
    const n = Math.round((e.clientX - x0) / px);
    if (campo === 'fim') { novo = soma(fim, n); if (novo < ini) novo = ini; b.style.width = (difDias(ini, novo) + 1) * px + 'px'; dica(e, `<span class="dim">Termina</span><b>${extenso(novo)}</b><span class="dim">${nDias(ini, novo)}</span>`); }
    else { novo = soma(ini, n); b.style.left = esq0 + n * px + 'px'; dica(e, `<span class="dim">Começa</span><b>${extenso(novo)}</b>`); }
  };
  const parar = (e) => {
    el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', parar); el.removeEventListener('pointercancel', parar);
    if (!andou) return;
    GV.arrastando = false; GV.arrastou = Date.now(); dica(null);
    if (e.type === 'pointercancel' || +novo === +(campo === 'fim' ? fim : ini)) { b.style.left = esq; b.style.width = largura; } else ajustar(b.dataset.t, campo, novo);
  };
  el.addEventListener('pointermove', mover); el.addEventListener('pointerup', parar); el.addEventListener('pointercancel', parar);
});
document.addEventListener('click', (ev) => { if (Date.now() - GV.arrastou < 300 && ev.target.closest('.gt-barra')) ev.stopPropagation(); }, true);
document.addEventListener('pointermove', (ev) => {
  if (GV.arrastando || ev.pointerType === 'touch') return;
  const b = ev.target.closest?.('.gt-barra[data-t],.gt-marco[data-t]');
  if (b && P && EU !== 'cli') dica(ev, textoDica(b.dataset.t)); else dica(null);
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches?.('.gt-barra[data-t],.gt-marco[data-t]')) ev.target.click(); });

function painel() {
  const g = progresso();
  const atual = P.etapas.findIndex((e, i) => e.prog && e.ate >= HOJE && !etapaFeita(i));
  const conta = (k) => vivas().filter((t) => !t.aniv && sit(t).k === k).length;
  const paraMim = vivas().filter((t) => !t.aniv && ehMeu(t) && (['atrasada', 'semana'].includes(sit(t).k) || (t.feita && recem.has(t.id)))).sort((a, b) => prazoDe(a).localeCompare(prazoDe(b)));
  const num = (k, rot) => `<button class="num" data-ac="filtrar" data-v="${k}"><span class="sem ${k}">${rot}</span><b>${conta(k)}</b><span class="dim">tarefas · clique para ver</span></button>`;
  return `<div class="nums"><div class="caixa"><span class="dim">Andamento</span><b>${g.pct}%</b><span class="dim">${g.ok} de ${g.total} tarefas</span><div class="barra"><i style="width:${g.pct}%"></i></div></div>
    <div class="caixa"><span class="dim">Etapa atual</span><b class="mae">${atual >= 0 ? esc(P.etapas[atual].nome) : 'Concluído'}</b><span class="dim">${atual >= 0 ? 'prazo ' + fmt(P.etapas[atual].prazo) : ''}</span></div>
    <div class="caixa"><span class="dim">Entrega prevista</span><b>${fmt(entrega())}</b><span class="dim">${entrega() > entregaPlano() ? `pelo plano era ${fmt(entregaPlano())}` : entrega() ? `${Math.max(0, Math.round((entrega() - HOJE) / 864e5))} dias a partir de hoje` : 'nenhuma tarefa mãe tem data'}</span></div></div>
    <div class="nums">${num('atrasada', 'Passou do prazo')}${num('semana', 'Vence em até 7 dias')}${num('noprazo', 'Com tempo')}</div>
    ${niversPerto().map((t) => linhaNiver(t, null, '')).join('')}
    <div class="caixa" style="margin-bottom:12px"><h2>Cronograma</h2>${gantt()}</div>
    <div class="caixa"><h2>Para você resolver, ${U(EU).nome}</h2>${paraMim.length ? cabecaColunas() + paraMim.slice(0, 8).map((t) => linha(t, true)).join('') : '<p class="dim">Nada atrasado nem vencendo.</p>'}</div>`;
}

const adicionar = (g, i) => `<div class="add"><input id="add-${g}-${i}" data-enter="add" data-g="${g}" data-v="${i}" placeholder="Nova tarefa" aria-label="Nome da nova tarefa"><button class="peq" data-ac="add" data-g="${g}" data-v="${i}">Adicionar</button></div>`;

function tarefas() {
  const filtrando = filtro.quem !== 'todos' || filtro.sit !== 'todas' || filtro.st !== 'todos';
  const passa = (t) => (filtro.quem === 'todos' || (filtro.quem === 'nenhum' ? !respsDe(t).length : respsDe(t).includes(filtro.quem))) &&
    (filtro.sit === 'todas' || (filtro.sit === 'abertas' ? !t.feita : sit(t).k === filtro.sit)) &&
    (filtro.st === 'todos' || stTarefa(t) === filtro.st);
  const op = (v, t, atual) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${t}</option>`;
  const atual = P.etapas.findIndex((e, i) => e.prog && !etapaFeita(i) && e.ate >= HOJE);
  let bl = '', n = 0;
  const etapas = P.etapas.map((e, i) => {
    const l = daEtapa(i).filter(passa); n += l.length;
    if (filtrando && !l.length) return '';
    const cab = e.bloco !== bl ? cabecaColunas(bl = e.bloco) : '';
    return cab + caixaEtapa(i, l, 'T' + i, estaAberto('T' + i, filtrando || i === atual));
  }).join('');
  const soltas = ordemDosGrupos().map((g) => {
    const l = vivas().filter((t) => t.grupo === g && passa(t)); n += l.length;
    return filtrando && !l.length ? '' : caixaGrupo(g, l, 'T' + g, estaAberto('T' + g, filtrando || g === 'avulsa'));
  }).join('');
  return `<div class="filtros"><div><label for="fq">Responsável</label><select id="fq" data-mudar="fquem">${op('todos', 'Todos', filtro.quem)}${P.pessoas.map((id) => op(id, U(id).nome + (id === EU ? ' (eu)' : ''), filtro.quem)).join('')}${op('nenhum', 'Sem responsável', filtro.quem)}</select></div>
    <div><label for="fst">Status</label><select id="fst" data-mudar="fst">${op('todos', 'Todos', filtro.st)}${Object.entries(STATUS).map(([v, n]) => op(v, n, filtro.st)).join('')}</select></div>
    <div><label for="fs">Prazo</label><select id="fs" data-mudar="fsit">${[['todas', 'Todas'], ['abertas', 'Em aberto'], ['atrasada', 'Passou do prazo'], ['semana', 'Vence em até 7 dias'], ['noprazo', 'Com tempo'], ['sem-data', 'Sem data'], ['nao-prog', 'Não programadas'], ['cliente', 'Com o cliente'], ['parado', 'Parado'], ['feita', 'Feitas']].map(([v, t]) => op(v, t, filtro.sit)).join('')}</select></div>
    <button class="peq" data-ac="todas" data-v="1">Abrir todas</button><button class="peq" data-ac="todas" data-v="0">Fechar todas</button>
    <span class="dim">${n} tarefas</span></div>
    <div class="maes-lista" data-ordem-mae>${etapas}</div>${NO_MODELO ? '<button class="peq mod-nova-mae" data-mod="porMae">+ Tarefa mãe</button>' : ''}${cabecaColunas('Fora do cronograma')}<div class="maes-lista" data-ordem-grupo>${soltas}</div>`;
}

function grupo(g) {
  const nome = { reuniao: 'Reuniões e visitas', cx: 'CX' }[g];
  return `${g === 'cx' ? caixaAniversarios() : ''}<div class="caixa"><h2>${nome}</h2>${agendaBarra(g)}${g === 'reuniao' ? cabecaColunas().replace('<span>Início</span><span>Fim</span>', '<span>Data</span><span>Horário</span>') : cabecaColunas()}<div data-ordem>${vivas().filter((t) => t.grupo === g && !t.aniv).map((t) => linha(t, false, true)).join('') || '<p class="dim">Nada aqui.</p>'}</div>${adicionar(g, -1)}</div>`;
}

function referencias() {
  return `<div class="caixa" style="margin-bottom:12px"><h2>Referências do projeto</h2><p class="dim" style="margin-bottom:10px">O cliente envia pelo botão "Enviar referências" na Pasta do Cliente, e o responsável é avisado.</p>${galeriaRefs(P.refs)}</div>
    <div class="caixa"><h2>Adicionar pela equipe</h2><div style="display:flex;flex-direction:column;gap:10px;max-width:560px"><div><label for="amb">Ambiente</label><input id="amb" style="width:100%"></div><div><label for="arq">Imagens</label><input id="arq" type="file" accept="image/*" multiple style="width:100%"></div><div><label for="com">Comentário</label><textarea id="com" rows="2"></textarea></div><button class="pri" data-ac="enviar">Adicionar</button></div></div>`;
}

// a foto da equipe, quando tem; se o endereço vencer, ficam as iniciais
const avatar = (id) => `<span class="av" style="background:${U(id).cor}">${U(id).nome.slice(0, 2).toUpperCase()}${U(id).foto ? `<img src="${esc(U(id).foto)}" alt="" onerror="this.remove()">` : ''}</span>`;
function pessoas() {
  const adm = U(EU).admin;
  const regras = [['Ver o projeto (se participa)', 1], ['Preencher itens e checklists', 1], ['Comentar e colocar fotos', 1], ['Mudar datas e responsável', 1], ['Criar tarefas', 1], ['Excluir tarefas (vai para o histórico)', 1], ['Escolher quem participa', 0], ['Ver o histórico', 0], ['Restaurar o que foi excluído', 0], ['Apagar comentário de outra pessoa', 0], ['Financeiro e configurações', 0]];
  return `<div class="caixa" style="margin-bottom:12px"><label for="rp">Arquiteto responsável (fica com as tarefas sem dono)</label><select id="rp" data-mudar="respProj" ${adm ? '' : 'disabled'}>${P.pessoas.map((id) => `<option value="${id}" ${P.responsavel === id ? 'selected' : ''}>${U(id).nome}</option>`).join('')}</select></div><div class="duas"><div class="caixa"><h2>Quem participa</h2>${USUARIOS.filter((u) => u.ativo || P.pessoas.includes(u.id)).map((u) => `<label class="pessoa">${avatar(u.id)}<span style="flex:1">${u.nome} <span class="dim">· ${u.admin ? 'admin' : 'equipe'}</span></span><input type="checkbox" data-mudar="participa" data-v="${u.id}" ${P.pessoas.includes(u.id) ? 'checked' : ''} ${!adm || u.admin ? 'disabled' : ''}></label>`).join('')}${adm ? '' : '<p class="dim" style="margin-top:8px">Só um admin muda esta lista.</p>'}</div>
    <div class="caixa"><h2>O que cada um pode</h2><table><tr><th></th><th>Admin</th><th>Equipe</th></tr>${regras.map(([t, e]) => `<tr><td>${t}</td><td>sim</td><td class="${e ? '' : 'dim'}">${e ? 'sim' : 'não'}</td></tr>`).join('')}</table></div></div>`;
}

function historico() { return telaHistorico(); } // o histórico é o do servidor (app.js)

function painelSino() {
  const l = meusAvisos();
  return `<div class="painel-sino" role="dialog" aria-label="Avisos"><div class="botoes" style="justify-content:space-between;align-items:center"><b>Avisos de ${U(EU).nome}</b><span><button class="peq" data-ac="lerTudo">Marcar todos como lidos</button> <button class="peq" data-ac="sino">Fechar</button></span></div>
    ${l.map((n) => `<div class="nt ${n.lida ? '' : 'nova'}">${avatar(n.de)}<div>${esc(n.txt)}<br><span class="dim">${hora(n.quando)}${n.lida ? ' · lido' : ''}</span></div><button class="peq" data-ac="verAviso" data-v="${P.notifs.indexOf(n)}">Abrir</button></div>`).join('') || '<p class="dim" style="margin-top:8px">Nenhum aviso.</p>'}</div>`;
}

const fotos = (imgs) => imgs.length ? `<div class="fotos">${imgs.map((i) => `<button data-ac="ver" title="${i.quem ? `${esc(U(i.quem).nome)} em ${hora(i.quando)}` : 'Do modelo'}"><img src="${i.url}" alt="Imagem anexada"></button>`).join('')}</div>` : '';
const comArroba = (t) => esc(t).replace(new RegExp('@(' + USUARIOS.map((u) => u.nome).join('|') + ')(?![\\wÀ-ú])', 'gi'), '<span class="arroba">@$1</span>');

const chaveR = (t) => `${P.nome}|${t.id}`;
const rascunho = (t) => rasc[chaveR(t)] || (rasc[chaveR(t)] = { texto: '', imgs: [], titulo: '', itens: null });
const minis = (imgs, attrs) => imgs.length ? `<div class="minis">${imgs.map((im, j) => `<span class="mf"><button data-ac="ver" aria-label="Ampliar"><img src="${im.url}" alt="Foto anexada"></button><button class="tira" ${attrs(j)} aria-label="Tirar a foto">${ico.x}</button></span>`).join('')}</div>` : '';
function compositor(t) {
  const r = rascunho(t);
  const lista = !r.itens ? '' : `<div class="ck-caixa">
    <div class="ck-cab"><input id="ckTit" data-t="${t.id}" value="${esc(r.titulo)}" placeholder="Nome do checklist (opcional)" aria-label="Nome do checklist"><button class="link" data-ac="tirarCk" data-t="${t.id}">remover checklist</button></div>
    ${r.itens.map((x, k) => `<div class="ck-item novo"><span class="bola" aria-hidden="true"></span><input class="ri" data-t="${t.id}" data-k="${k}" value="${esc(x.t)}" placeholder="Item ${k + 1}" aria-label="Item ${k + 1}">
      <label class="anexar" title="Foto deste item">${ico.img}<input type="file" accept="image/*" multiple data-mudar="imgItemR" data-t="${t.id}" data-k="${k}" aria-label="Foto do item ${k + 1}"></label>
      <button class="x" data-ac="menosItemC" data-t="${t.id}" data-n="${k}" aria-label="Tirar o item">${ico.x}</button>
      ${minis(x.imgs, (j) => `data-ac="tirarImgItemR" data-t="${t.id}" data-k="${k}" data-j="${j}"`)}</div>`).join('')}
    <button class="link" data-ac="maisItemC" data-t="${t.id}">+ adicionar item</button></div>`;
  return `<div class="escrever">
    <textarea id="coment" rows="3" data-t="${t.id}" placeholder="Escreva um comentário. Use @ para avisar alguém." aria-label="Novo comentário">${esc(r.texto)}</textarea><div class="sugestoes" id="sug"></div>
    ${minis(r.imgs, (j) => `data-ac="tirarImgR" data-t="${t.id}" data-j="${j}"`)}${lista}
    <div class="esc-barra"><label class="anexar">${ico.img} Foto<input type="file" accept="image/*" multiple data-mudar="imgComent" data-t="${t.id}"></label>${r.itens ? '' : `<button class="peq" data-ac="maisItemC" data-t="${t.id}">${ico.lista} Checklist</button>`}<span class="esp"></span><button class="pri" data-ac="comentar" data-t="${t.id}">Publicar</button></div></div>`;
}
function comentarioPronto(t, c) {
  const itens = c.itens || [];
  const lista = !itens.length ? '' : `<div class="ck-caixa">
    <div class="ck-cab"><b>${esc(c.titulo || 'Checklist')}</b><span class="dim">${itens.filter((i) => i.feito).length}/${itens.length}</span></div>
    ${itens.map((i) => `<div class="ck-item ${i.feito ? 'ok' : ''}"><input type="checkbox" data-mudar="itemC" data-t="${t.id}" data-c="${c.id}" data-n="${i.id}" ${i.feito ? 'checked' : ''} aria-label="Marcar item">
      <div><span class="t">${esc(i.t)}</span>${regItem(i)}${fotos(i.imgs)}</div>
      <label class="anexar" title="Foto deste item">${ico.img}<input type="file" accept="image/*" multiple data-mudar="imgItemC" data-t="${t.id}" data-c="${c.id}" data-n="${i.id}" aria-label="Foto deste item"></label></div>`).join('')}
    <div class="add"><input id="ic-${c.id}" data-enter="itemC" data-t="${t.id}" data-c="${c.id}" placeholder="Novo item" aria-label="Novo item deste checklist"><button class="peq" data-ac="addItemC" data-t="${t.id}" data-c="${c.id}">Adicionar</button></div></div>`;
  const novo = !!VISTOS && VISTOS.sids.has(c.sid); // marcou a pessoa e ela ainda não tinha lido
  return `<article class="com ${novo ? 'nao-lido' : ''}"><header>${avatar(c.quem)}<b>${U(c.quem).nome}</b><span class="dim">${hora(c.quando)}</span>${novo ? '<span class="selo-novo">Novo · marcou você</span>' : ''}${c.quem === EU || U(EU).admin ? `<button class="x" data-ac="tirarComent" data-t="${t.id}" data-i="${c.id}" aria-label="Excluir comentário">${ico.x}</button>` : ''}</header>
    ${c.texto ? `<p>${comArroba(c.texto)}</p>` : ''}${fotos(c.imgs)}${lista}</article>`;
}
function secaoComentarios(t) {
  return `<section data-sec="com"><h2>Comentários</h2>${compositor(t)}
    ${[...t.comentarios].sort((a, b) => b.quando - a.quando).map((c) => comentarioPronto(t, c)).join('')}</section>`;
}
function adicionarItemC(t, idC) {
  const campo = $(`#ic-${idC}`), txt = campo.value.trim();
  if (!txt) return;
  t.comentarios.find((c) => c.id === +idC).itens.push({ id: proxId++, t: txt, imgs: [], feito: false, por: '', criado: { quem: EU, quando: new Date() } });
  desenhar(); $(`#ic-${idC}`).focus();
}

const campoG = (rot, conteudo) => `<div><label>${rot}</label>${conteudo}</div>`;
function gavetaEtapa(e) {
  const i = +e.id.slice(1), l = daEtapa(i);
  return `<div class="fundo" data-ac="fechar"></div><aside class="gaveta" role="dialog" aria-label="Tarefa mãe">
    <header class="g-topo"><div class="g-cab">${NO_MODELO ? `${num(e)}<input data-mod="nomeMae" data-v="${i}" value="${esc(e.nome)}" aria-label="Nome da tarefa mãe">` : `<h2 class="mae">${num(e)}${esc(e.nome)}</h2>`}<button class="peq" data-ac="fechar">Fechar</button></div>
      <p class="dim">Tarefa mãe · ${e.bloco} · ${l.filter((t) => t.feita).length} de ${l.length} atividades feitas</p><p class="reg">${esc(registroDe(e))}</p></header>
    <div class="g-par">${blocoAvisos(e, true)}
      <div class="campos">${campoG('Status', pilula(e))}${campoG('Responsáveis', botaoResp(e, true))}${campoG(`<span title="${P.uteis ? 'Dias úteis' : 'Dias corridos'}">Prazo</span>`, `<input type="number" min="1" max="400" value="${e.prog ? diasMae(e) : ''}" placeholder="${e.prog ? '' : e.dur}" data-mudar="dur" data-v="${i}" aria-label="Dias de ${esc(e.nome)}">`)}${campoG('Início', `<span class="c-data">${campoData(e, 'ini')}</span>`)}${campoG('Fim', `<span class="c-data">${campoData(e, 'fim')}</span>`)}${campoRel(e)}</div>
      ${ligacaoEtapa(e)}${NO_MODELO ? ferramentasDaMae(e) : ''}</div>
    ${NO_MODELO ? '' : secaoComentarios(e)}</aside>`;
}

function gaveta(t) {
  if (t.ehEtapa) return gavetaEtapa(t);
  const e = t.etapa === null ? null : P.etapas[t.etapa];
  const repetir2 = campoRel(t);
  return `<div class="fundo" data-ac="fechar"></div><aside class="gaveta" role="dialog" aria-label="Tarefa">
    <header class="g-topo"><div class="g-cab">${num(t)}<input data-mudar="nomeT" data-t="${t.id}" value="${esc(t.nome)}" aria-label="Nome da tarefa"><button class="peq" data-ac="fechar">Fechar</button></div>
      <p class="dim">${esc(onde(t))}${e && e.prog ? ` · a tarefa mãe vai de ${curta(e.de)} a ${fmt(e.prazo)}` : ''}</p><p class="reg">${esc(registroDe(t))}</p></header>
    <div class="g-par"><div class="g-acoes"><button class="${t.feita ? '' : 'pri'}" data-ac="concluir" data-t="${t.id}">${t.feita ? 'Reabrir tarefa' : 'Concluir tarefa'}</button>${t.aniv ? `<button data-ac="cartao" data-t="${t.id}">${ico.bolo} Criar cartão</button>` : ''}</div>
      ${blocoAvisos(t, true)}
      <div class="campos">${campoG('Status', pilula(t))}${campoG('Responsáveis', botaoResp(t, true))}${t.grupo === 'reuniao' ? campoG('Data', `<span class="c-data">${reuData(t)}</span>`) + campoG('Horário', `<span class="c-data">${reuHora(t)}</span>`) + (agendaBotao(t) ? campoG('Google Agenda', agendaBotao(t)) : '') : campoG('Início', `<span class="c-data">${campoData(t, 'ini')}</span>`) + campoG('Fim', `<span class="c-data">${campoData(t, 'fim')}</span>`) + (t.aniv && agendaBotao(t) ? campoG('Google Agenda', agendaBotao(t)) : '')}${repetir2}</div>
      ${t.etapa !== null ? dependencias(t) : ''}</div>
    ${campoLevar(t)}
    ${t.vezes.length ? `<section><h2>Vezes que foi feita</h2>${t.vezes.map((v) => `<p class="dim">A de ${fmt(v.ref)}: ${U(v.quem).nome}, em ${hora(v.quando)}</p>`).join('')}</section>` : ''}
    ${NO_MODELO ? '' : secaoComentarios(t)}
    <section data-sec="ck"><h2>Checklist</h2>${t.doModelo && t.checklist.some((c) => !c.criado) ? `<small class="reg">Itens do modelo: ${esc(criadoTxt(t, 'criados'))}</small>` : ''}
      ${t.checklist.map((c) => `<div class="ci ${c.feito ? 'ok' : ''}">${c.marca ? `<input type="checkbox" data-mudar="item" data-t="${t.id}" data-i="${c.id}" ${c.feito ? 'checked' : ''} aria-label="Marcar item">` : '<span style="width:18px;flex:none"></span>'}<div><span class="t">${esc(c.t)}</span>${c.orig ? '<span class="velho">do modelo antigo: confirmar</span>' : ''}${regItem(c)}${fotos(c.imgs)}</div>
        <label class="anexar" title="Colocar imagem neste item">${ico.img}<input type="file" accept="image/*" multiple data-mudar="imgItem" data-t="${t.id}" data-i="${c.id}" aria-label="Colocar imagem neste item"></label><button class="x" data-ac="tirarItem" data-t="${t.id}" data-i="${c.id}" aria-label="Excluir item">${ico.x}</button></div>`).join('')}
      ${t.anexos.length ? `<div style="padding:8px 0"><small class="dim">Imagens anexadas nesta atividade</small>${fotos(t.anexos)}</div>` : ''}
      <div class="add"><input id="novoItem" data-enter="addItem" data-t="${t.id}" placeholder="Novo item do checklist" aria-label="Novo item do checklist"><button class="peq" data-ac="addItem" data-t="${t.id}">Adicionar</button></div></section>
    <div><button class="peq" data-ac="apagar" data-t="${t.id}">Excluir tarefa</button></div></aside>`;
}

// ---------------- ações
// a imagem aparece na hora; o envio acontece junto com a gravação (app.js)
const imagens = (arquivos) => [...arquivos].filter((a) => a.type.startsWith('image/')).map((a) => ({ url: URL.createObjectURL(a), arquivo: a, quem: EU, quando: new Date() }));
function adicionarTarefa(g, i) {
  const c = $(`#add-${g}-${i}`), nome = c.value.trim();
  if (!nome) { avisar('Escreva o nome da tarefa.'); return; }
  const t = novaTarefa(g === 'etapa' ? 'etapa' : g, g === 'etapa' ? +i : null, nome);
  t.resps = [EU]; // quem cria fica responsável
  P.tarefas.push(t);
  if (g !== 'etapa') t.prazo = iso(HOJE);
  else { const e = P.etapas[+i]; if (e.prog) { let d = passoP(HOJE); if (d < e.de) d = e.de; if (d > e.teto) d = e.teto; guardar(t, d, d); } }
  registrar(`criou a tarefa "${nome}" em ${onde(t)}`);
  desenhar(); $(`#add-${g}-${i}`)?.focus(); // volta ao campo para criar a próxima em sequência
}

function tirarDoPrazo(i) {
  const e = P.etapas[i], n = daEtapa(i).length;
  confirmar('Tirar do prazo?', `${n === 1 ? 'A atividade dela continua guardada' : `As ${n} atividades dela continuam guardadas`}, com responsáveis, checklists e comentários. Ficam sem data (as já concluídas guardam as datas delas), e as outras etapas ficam onde estão: a ligação continua, só não conta enquanto ela estiver sem data.<br><br>Para desfazer, use <b>voltar ao prazo</b>, na própria linha.`, 'Tirar do prazo', false, () => {
    const antes = P.etapas.map((f) => f.de), fora = daEtapa(i).map((t) => t.id);
    const ligadas = vivas().filter((x) => x.etapa !== null && x.etapa !== i && !x.feita && x.pred.some((id) => fora.includes(id))).map((x) => ({ x, d: datasDe(x) })).filter((y) => y.d);
    e.antes = { lag: e.lag, apos: e.apos, fixo: e.fixo, status: e.status || '' }; e.status = ''; delete e.parada; fecharRodada(e); daEtapa(i).filter((x) => !x.feita).forEach((x) => { fecharRodada(x); if (x.status === 'entregue') x.status = ''; }); daEtapa(i).filter((x) => x.status === 'parado').forEach((x) => { x.status = ''; }); e.prog = false; calcular(P);
    const parar = () => P.etapas.forEach((f, j) => {
      if (j === i || !f.prog || f.apos === '' || !antes[j]) return;
      f.pontes = (f.pontes || []).filter((x) => x.i !== i); calcular(P);
      if (+f.de !== +antes[j]) { f.pontes.push({ i, n: saltos(f.de, antes[j], P.uteis) }); calcular(P); }
    });
    parar();
    if (ligadas.length) { ligadas.forEach(({ x, d }) => manterNoLugar(x, d, fora)); calcular(P); parar(); }
    registrar(`tirou "${e.nome}" do prazo`); desenhar();
  });
}
function adicionarItem(t) {
  const txt = $('#novoItem').value.trim();
  if (!txt) return;
  t.checklist.push({ id: proxId++, t: txt, marca: true, feito: false, por: '', criado: { quem: EU, quando: new Date() }, imgs: [] });
  registrar(`incluiu o item "${txt.slice(0, 60)}" em "${t.nome}"`); desenhar(); $('#novoItem').focus();
}
function propor(mudanca) {
  const antes = entrega();
  const copia = { inicio: P.inicio, uteis: P.uteis, etapas: P.etapas.map((e) => ({ ...e })), tarefas: P.tarefas.map((t) => ({ ...t })) };
  mudanca(copia); calcular(copia);
  const nova = copia.etapas.reduce((m, e) => (e.ate && (!m || e.ate > m) ? e.ate : m), null); // a última com data (a última da lista pode estar sem)
  const aplicar = () => { mudanca(P); calcular(P); registrar(`mudou o cronograma: entrega de ${fmt(antes)} para ${fmt(nova)}`); desenhar(); };
  if (!antes || !nova || iso(antes) === iso(nova)) return aplicar();
  confirmar('Mudar o cronograma?', `A entrega final vai de <b>${fmt(antes)}</b> para <b>${fmt(nova)}</b>. As etapas seguintes andam junto.`, 'Aplicar', false, aplicar);
  desenhar();
}

document.addEventListener('click', (ev) => {
  if (menu && !ev.target.closest('.menu-quem,[data-ac=quem]')) { menu = null; desenharMenu(); }
  if (menuSt && !ev.target.closest('.menu-st,[data-ac=stMenu]')) fecharMenuStatus();
  if (pop && !ev.target.closest('.pop,[data-ac=pop]')) fecharPop();
  const b = ev.target.closest('[data-ac]'); if (!b) return;
  if (b.dataset.p !== undefined) P = PROJETOS[+b.dataset.p];
  const ac = b.dataset.ac, v = b.dataset.v, t = P && b.dataset.t ? tarefa(b.dataset.t) : null;
  if (ac === 'nao') { dialogo.innerHTML = ''; return desenhar(); }
  if (ac === 'stMenu') return abrirMenuStatus(b);
  if (['stPor', 'stNovo', 'stCor', 'stCriar', 'stEditar', 'stPintar', 'stApagar', 'stFim'].includes(ac)) return acaoStatus(ac, b);
  if (ac === 'pop') return alternarPop(b);
  if (ac === 'sim') { const dia = dialogo.querySelector('#diaCliente')?.value; dialogo.innerHTML = ''; return confirmar.fn(dia); }
  if (ac === 'outra') { dialogo.innerHTML = ''; return confirmar.outra(); }
  if (ac === 'fecharVer') { dialogo.innerHTML = ''; return; }
  if (ac === 'ver') { dialogo.innerHTML = `<div class="veu" data-ac="fecharVer"><img src="${b.querySelector('img').src}" alt="Imagem ampliada"></div>`; return; }
  if (ac === 'concluir') return concluir(t, !t.feita);
  if (ac === 'quem') {
    const r = b.getBoundingClientRect();
    menu = menu && menu.id === b.dataset.t ? null : { id: b.dataset.t, x: r.left, y: r.bottom + 4, topo: r.top };
    return desenharMenu();
  }
  if (ac === 'quemFechar') { menu = null; return desenharMenu(); }
  if (ac === 'quemAuto') { t.resps = null; registrar(`voltou "${t.nome}" para o responsável automático`); return desenhar(); }
  if (ac === 'desprogramar') return tirarDoPrazo(+v);
  if (ac === 'maisItemC') { const r = rascunho(t); (r.itens = r.itens || []).push({ t: '', imgs: [] }); desenhar(); [...document.querySelectorAll('.ri')].pop()?.focus(); return; }
  if (ac === 'menosItemC') { const r = rascunho(t); r.itens.splice(+b.dataset.n, 1); if (!r.itens.length) r.itens = null; return desenhar(); }
  if (ac === 'tirarCk') { const r = rascunho(t); r.itens = null; r.titulo = ''; return desenhar(); }
  if (ac === 'tirarImgR') { rascunho(t).imgs.splice(+b.dataset.j, 1); return desenhar(); }
  if (ac === 'tirarImgItemR') { rascunho(t).itens[+b.dataset.k].imgs.splice(+b.dataset.j, 1); return desenhar(); }
  if (ac === 'addItemC') return adicionarItemC(t, b.dataset.c);
  if (ac === 'relogio') return abrirRelogio(t);
  if (ac === 'tirarData') { if (t.etapa === null) { t.prazo = ''; t.ini = ''; t.repete = ''; } else semDataTarefa(t); registrar(`tirou a data de "${t.nome}"`); return desenhar(); }
  if (ac === 'dataMae') { t.sem = false; t.di = t.df = null; delete t.parada; registrar(`voltou "${t.nome}" para a data da tarefa mãe`); return desenhar(); }
  if (ac === 'voltarPrazo') { const e = P.etapas[+v]; e.prog = true; Object.assign(e, e.antes); e.antes = null; registrar(`voltou "${e.nome}" para o prazo`); return desenhar(); }
  if (ac === 'cartao') return abrirCartao(t);
  if (ac === 'enviei') { dialogo.innerHTML = ''; mudarFeita(t, true); desenhar(); return avisar(t.repete ? `Marcado como enviado. O próximo aviso é o de ${fmt(deIso(t.prazo))}.` : 'Marcado como enviado.'); }
  if (ac === 'amanha') { (t.adiado = t.adiado || {})[EU] = iso(soma(HOJE, 1)); dialogo.innerHTML = ''; return avisar('Combinado: este aviso volta amanhã.'); }
  if (ac === 'testarAviso') return verificarAviso(true);
  if (ac === 'baixarCartao') { const a = document.createElement('a'); a.href = $('#cv').toDataURL('image/png'); a.download = `aniversario-${cartaoDe.aniv.nome.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`; a.click(); return; }
  if (ac === 'copiarMsg') { copiarTexto($('#cMsg').value); return avisar('Mensagem copiada.'); }
  if (ac === 'copiarImg') { return $('#cv').toBlob((bl) => { Promise.resolve().then(() => navigator.clipboard.write([new ClipboardItem({ 'image/png': bl })])).then(() => avisar('Imagem copiada. Cole no WhatsApp com Ctrl+V.'), () => avisar('O navegador não deixou copiar. Use Baixar imagem.')); }); }
  if (ac === 'linkCliente') { dialogo.innerHTML = '<div class="veu" role="dialog" aria-modal="true"><div class="caixa"><h2>Link para o cliente</h2><input id="lk" readonly style="width:100%" value="https://ver.apprenderia.com.br/p/exemplo/andamento" aria-label="Link"><p class="dim">O cliente vê o resumo da semana, o cronograma e as datas das tarefas mãe, as reuniões marcadas e as referências que ele enviou. Não vê subtarefas nem as datas delas, comentários, nomes da equipe, follow-up nem aniversários. (Link de exemplo: nada está no ar.)</p><div class="botoes"><button data-ac="fecharVer">Fechar</button><button data-ac="copiarLink">Copiar link</button><button class="pri" data-ac="verCliente">Ver como o cliente</button></div></div></div>'; return; }
  if (ac === 'copiarLink') { copiarTexto($('#lk').value); return avisar('Link copiado.'); }
  if (ac === 'verCliente') { dialogo.innerHTML = ''; EU = 'cli'; abaCli = 'andamento'; aberta = null; sino = false; return desenhar(); }
  if (ac === 'verEtapa') { aba = 'tarefas'; filtro.sit = 'todas'; filtro.st = 'todos'; filtro.quem = 'todos'; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); ABERTOS['T' + v] = true; desenhar(); $(`[data-ac=abre][data-v=T${v}]`).scrollIntoView({ block: 'center' }); return; }
  else if (ac === 'aba') { if (v === 'tarefas' && aba !== 'tarefas') filtro.sit = 'todas'; aba = v; aberta = null; sino = false; } // o filtro de prazo sempre volta para "Todas"
  else if (ac === 'geral') { GERAL = true; aberta = null; sino = false; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); }
  else if (ac === 'abaGeral') abaGeral = v;
  else if (ac === 'abrirProj') { GERAL = false; aba = 'painel'; GV.x = null; GV.y = 0; GV.quem = 'todos'; GV.bloco = 'todos'; GV.fora.clear(); GV.abertas.clear(); Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); }
  else if (ac === 'irPara') { GERAL = false; aba = 'minhas'; aberta = t.id; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); desenhar(); $('.gaveta').scrollTop = 0; return; }
  else if (ac === 'filtrar') { aba = 'tarefas'; filtro.sit = v; filtro.st = 'todos'; filtro.quem = 'todos'; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); }
  else if (ac === 'abre') { if (ev.target.closest('select,input')) return; ABERTOS[v] = b.dataset.a !== '1'; }
  else if (ac === 'todas') [...P.etapas.map((e, i) => 'T' + i), ...Object.keys(OUTROS).map((g) => 'T' + g)].forEach((k) => { ABERTOS[k] = v === '1'; });
  else if (ac === 'abrir') { aberta = t.id; sino = false; desenhar(); $('.gaveta').scrollTop = 0; return; }
  else if (ac === 'fechar') aberta = null;
  else if (ac === 'sino') sino = !sino;
  else if (ac === 'lerTudo') meusAvisos().forEach(lerAviso);
  else if (ac === 'verAviso') { const n = P.notifs[+v]; if (!n.csid) n.lida = true; sino = false; const alvo = tarefa(n.tid); if (n.tid == null) { aba = n.destino || 'painel'; aberta = null; } else if (alvo && !alvo.removida) aberta = alvo.id; else { lerAviso(n); avisar('Essa tarefa foi excluída.'); } }
  else if (ac === 'add') return adicionarTarefa(b.dataset.g, v);
  else if (ac === 'addItem') return adicionarItem(t);
  else if (ac === 'apagar') {
    return confirmar('Excluir a tarefa?', `"${esc(t.nome)}" sai do projeto. Fica no histórico e um admin pode restaurar.`, 'Excluir', true, () => {
      t.removida = true; if (aberta === t.id) aberta = null;
      registrar(`excluiu a tarefa "${t.nome}"`, () => { t.removida = false; }); desenhar();
    });
  }
  else if (ac === 'abaCli') abaCli = v;
  else if (ac === 'gtZoom') zoomGantt(v);
  else if (ac === 'gtHoje') hojeGantt();
  else if (ac === 'gtAbre') { if (GV.abertas.has(v)) GV.abertas.delete(v); else GV.abertas.add(v); }
  else if (ac === 'gtTodas') { GV.abertas = new Set(v === '1' ? [...P.etapas.map((e) => e.id), 'soltas'] : []); GV.y = 0; }
  else if (ac === 'gtStatus') { if (GV.fora.has(v)) GV.fora.delete(v); else GV.fora.add(v); }
  else if (ac === 'tirarDep') return desligar(t, +b.dataset.i);
  else if (ac === 'maeTirar') return mudarMais(t, `tirou uma ligação de "${t.nome}"`, (l) => l.splice(+b.dataset.k, 1));
  else if (ac === 'addAniv') {
    const nome = $('#anNome').value.trim(), data = $('#anData').value;
    if (!nome || !data) return avisar('Escreva o nome e a data de nascimento.');
    const nova = novoAniversario(nome, $('#anQuem').value, data); nova.resps = [EU]; registrar(`cadastrou o aniversário de ${nome}`);
    desenhar(); avisar(`Aniversário salvo: ${fmt(deIso(nova.prazo))}.`); return verificarAviso();
  }
  else if (ac === 'tirarItem') {
    const pos = t.checklist.findIndex((c) => c.id === +b.dataset.i), c = t.checklist[pos];
    return confirmar('Excluir o item?', `"${esc(c.t.slice(0, 120))}"`, 'Excluir', true, () => {
      t.checklist.splice(pos, 1);
      registrar(`excluiu o item "${c.t.slice(0, 60)}" de "${t.nome}"`, () => { t.checklist.splice(pos, 0, c); }); desenhar();
    });
  }
  else if (ac === 'tirarComent') {
    const pos = t.comentarios.findIndex((c) => c.id === +b.dataset.i), c = t.comentarios[pos];
    return confirmar('Excluir o comentário?', `"${esc(c.texto.slice(0, 120))}"`, 'Excluir', true, () => {
      t.comentarios.splice(pos, 1);
      registrar(`excluiu um comentário de ${U(c.quem).nome} em "${t.nome}"`, () => { t.comentarios.splice(pos, 0, c); }); desenhar();
    });
  }
  else if (ac === 'comentar') {
    const r = rascunho(t), texto = r.texto.trim(), itens = (r.itens || []).map((x) => ({ t: x.t.trim(), imgs: x.imgs })).filter((x) => x.t || x.imgs.length);
    if (!texto && !r.imgs.length && !itens.length) { avisar('Escreva algo, anexe uma imagem ou um checklist.'); return; }
    const fora = comentar(t, texto, r.imgs, EU, new Date(), itens, r.titulo.trim());
    delete rasc[chaveR(t)]; desenhar();
    if (fora.length) avisar(`${fora.join(', ')} não participa deste projeto e não foi avisado.`);
    return;
  }
  else if (ac === 'restaurar') { const l = P.log[+v]; l.volta(); l.volta = null; registrar(`restaurou o que foi excluído: ${l.txt.replace(/^excluiu /, '')}`); }
  else if (ac === 'enviar') {
    const f = $('#arq').files, amb = $('#amb').value.trim(), com = $('#com').value.trim();
    if (!amb) { avisar('Escreva o ambiente.'); return; }
    if (!f.length && !com) { avisar('Escolha as imagens ou escreva um comentário.'); return; }
    const base = { ambiente: amb, comentario: com, de: EU, quando: new Date() };
    if (!f.length) P.refs.push({ ...base, url: '' });
    else [...f].forEach((a) => P.refs.push({ ...base, url: URL.createObjectURL(a) }));
    registrar(`enviou referências de "${amb}"`);
    if (EU === 'cli') { notificar(P.responsavel, `O cliente enviou referências de "${amb}"`, null, 'cli', null, 'referencias'); desenhar(); return avisar('Enviado. A equipe foi avisada.'); }
  }
  desenhar();
});

document.addEventListener('change', (ev) => {
  const c = ev.target, m = c.dataset.mudar; if (!m) return;
  if (c.dataset.p !== undefined) P = PROJETOS[+c.dataset.p];
  if (c.type === 'date' && c.value && c.value < '2000-01-01') return; // ano ainda sendo digitado
  if (m.startsWith('novo-')) {
    const k = m.slice(5);
    if (k === 'pessoa') NOVO.pessoas = c.checked ? [...NOVO.pessoas, c.dataset.v] : NOVO.pessoas.filter((x) => x !== c.dataset.v);
    else NOVO[k] = ['arq', 'int', 'exemplo'].includes(k) ? c.checked : k === 'uteis' ? c.value === '1' : c.value || NOVO[k];
    return desenhar();
  }
  if (m === 'quem') {
    const t = tarefa(c.dataset.t), id = c.dataset.v, ids = semEscolha(t) ? [] : respsDe(t);
    const novos = c.checked ? [...ids, id] : ids.filter((x) => x !== id);
    t.resps = NO_MODELO && !novos.length ? null : novos; registrar(novos.length ? `deu "${t.nome}" para ${nomes(novos)}` : `deixou "${t.nome}" sem responsável`);
    return desenhar();
  }
  if (m === 'eu') { menu = null; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); EU = c.value; aberta = null; sino = false; filtro.quem = 'todos'; abaCli = 'andamento'; desenhar(); return verificarAviso(); }
  if (m === 'letra') { document.documentElement.dataset.letra = c.value; return desenhar(); }
  if (m === 'tema') { document.documentElement.dataset.tema = c.value; return desenhar(); }
  if (m === 'fundo') { const a = c.files[0]; if (!a) return; const img = new Image(); img.onload = () => { fundoCartao = img; desenharCartao(); }; img.src = URL.createObjectURL(a); return; }
  if (m === 'respProj') { P.responsavel = c.value; registrar(`passou o projeto para ${U(c.value).nome}`); return desenhar(); }
  if (m === 'fquem' || m === 'fsit' || m === 'fst') { filtro[{ fquem: 'quem', fsit: 'sit', fst: 'st' }[m]] = c.value; Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]); return desenhar(); }
  if (m === 'inicio') { const val = c.value; if (val) propor((p) => { p.inicio = val; }); else desenhar(); return; }
  if (m === 'dur') {
    const e = P.etapas[+c.dataset.v], nova = !e.prog;
    if (!c.value) { desenhar(); if (e.prog && ALTERACAO.test(e.nome) && !daEtapa(+c.dataset.v).some((t) => t.feita)) return tirarDoPrazo(+c.dataset.v); return avisar('A tarefa mãe monta o cronograma e precisa de datas. Mude a data ou os dias.'); }
    if (nova) programar(e);
    soltar(e);
    e.dur = Math.min(400, Math.max(1, parseInt(c.value, 10) || 1)); calcular(P);
    return fecharMudanca(`${nova ? 'programou' : 'mudou o prazo de'} "${e.nome}": ${e.dur} ${palavraDias(e.dur)}`), avisarEsticada(e);
  }
  if (m === 'ini' || m === 'fim') return mudarData(tarefa(c.dataset.t), m, c.value);
  if (m === 'tipo') return mudarTipo(tarefa(c.dataset.t), +c.dataset.i, c.value);
  if (m === 'stNome') { if (!U(EU).admin) return; const nome = c.value.trim(); if (nome) { STATUS[c.dataset.v] = nome; } return editorStatus(); }
  if (m === 'lag') return mudarLag(tarefa(c.dataset.t), +c.dataset.i, Math.max(-200, Math.min(200, parseInt(c.value, 10) || 0)));
  if (m === 'apos') return mudarApos(tarefa(c.dataset.t), c.value);
  if (m === 'maeAdd') {
    const e = tarefa(c.dataset.t); if (c.value === '') return;
    maisLig = ''; return mudarMais(e, `"${e.nome}" passou a vir também depois de "${P.etapas[+c.value].nome}"`, (l) => l.push({ i: +c.value, tipo: 'FS', lag: 0 }));
  }
  if (m === 'maeQuem' || m === 'maeTipo' || m === 'maeLag') {
    const e = tarefa(c.dataset.t), k = +c.dataset.k;
    return mudarMais(e, `mudou a ligação de "${e.nome}"`, (l) => {
      if (m === 'maeQuem') l[k].i = +c.value;
      else if (m === 'maeTipo') l[k].tipo = c.value;
      else l[k].lag = Math.max(-200, Math.min(200, parseInt(c.value, 10) || 0));
    });
  }

  if (m === 'gtQuem' || m === 'gtBloco') { GV[m === 'gtQuem' ? 'quem' : 'bloco'] = c.value; GV.y = 0; return desenhar(); }
  if (m === 'participa') {
    const id = c.dataset.v; P.pessoas = c.checked ? [...P.pessoas, id] : P.pessoas.filter((x) => x !== id);
    if (!c.checked) {
      [...P.etapas, ...P.tarefas].forEach((t) => { if (t.resps) { t.resps = t.resps.filter((x) => x !== id); if (!t.resps.length) t.resps = null; } });
      if (P.responsavel === id) P.responsavel = (USUARIOS.find((u) => u.admin) || {}).id || P.pessoas[0] || '';
    }
    registrar(`${c.checked ? 'incluiu' : 'tirou'} ${U(id).nome} do projeto`);
    return desenhar();
  }
  const t = tarefa(c.dataset.t); if (!t) return;
  const item = c.dataset.i ? t.checklist.find((x) => x.id === +c.dataset.i) : null;
  if (m === 'addPred') { if (c.value) { maisLig = ''; return ligar(t, tarefa(c.value)); } }
  else if (m === 'trocaPred') return trocarPred(t, tarefa(c.dataset.i), tarefa(c.value));
  else if (m === 'trocaSuc') return trocarSuc(t, tarefa(c.dataset.i), tarefa(c.value));
  else if (m === 'addSuc') { if (c.value) { maisLig = ''; return ligar(tarefa(c.value), t); } }
  else if (m === 'status') return mudarStatus(t, c.value);
  else if (m === 'itemC') { const i = t.comentarios.find((x) => x.id === +c.dataset.c).itens.find((x) => x.id === +c.dataset.n); i.feito = c.checked; i.por = c.checked ? `feito por ${U(EU).nome} em ${hora(new Date())}` : ''; }
  else if (m === 'imgItemC') { t.comentarios.find((x) => x.id === +c.dataset.c).itens.find((x) => x.id === +c.dataset.n).imgs.push(...imagens(c.files)); }
  else if (m === 'imgItemR') { rascunho(t).itens[+c.dataset.k].imgs.push(...imagens(c.files)); }
  else if (m === 'nomeT') { const antes = t.nome; t.nome = c.value.trim() || antes; if (t.nome !== antes) registrar(`renomeou "${antes}" para "${t.nome}"`); }
  else if (m === 'item') {
    item.feito = c.checked; item.por = c.checked ? `feito por ${U(EU).nome} em ${hora(new Date())}` : '';
    registrar(`${c.checked ? 'marcou' : 'desmarcou'} "${item.t.slice(0, 60)}" em "${t.nome}"`);
  }
  else if (m === 'imgItem') { const n = imagens(c.files); if (n.length) { item.imgs.push(...n); registrar(`colocou imagem em "${item.t.slice(0, 60)}" de "${t.nome}"`); } }
  else if (m === 'imgComent') { rascunho(t).imgs.push(...imagens(c.files)); }
  desenhar();
});

function sugerir(caixa) {
  const antes = caixa.value.slice(0, caixa.selectionStart), m = antes.match(/@([\wÀ-ú]*)$/);
  const alvo = $('#sug'); if (!alvo) return;
  // todo mundo que participa do projeto, com o nome completo ao lado (no texto entra o primeiro nome)
  alvo.innerHTML = m ? P.pessoas.filter((id) => U(id).nome.toLowerCase().startsWith(m[1].toLowerCase())).map((id) => `<button class="peq" data-nome="${esc(U(id).nome)}">@${esc(U(id).nome)}${U(id).completo && U(id).completo !== U(id).nome ? ` <small class="dim">${esc(U(id).completo)}</small>` : ''}${id === EU ? ' <small class="dim">(você)</small>' : ''}</button>`).join('') : '';
}
document.addEventListener('input', (ev) => { if (ev.target.id === 'coment') { rascunho(tarefa(ev.target.dataset.t)).texto = ev.target.value; sugerir(ev.target); }
  if (ev.target.classList.contains('ri')) rascunho(tarefa(ev.target.dataset.t)).itens[+ev.target.dataset.k].t = ev.target.value;
  if (ev.target.id === 'ckTit') rascunho(tarefa(ev.target.dataset.t)).titulo = ev.target.value; });
document.addEventListener('input', (ev) => { if (['cNome', 'cTexto'].includes(ev.target.id)) desenharCartao(); });
addEventListener('scroll', (ev) => { if (menu && !ev.target.closest?.('.menu-quem')) { menu = null; desenharMenu(); } }, true);
document.addEventListener('mousedown', (ev) => { if (ev.target.closest('#sug button')) ev.preventDefault(); });
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('#sug button'); if (!b) return;
  const caixa = $('#coment'), pos = caixa.selectionStart;
  const antes = caixa.value.slice(0, pos).replace(/@[\wÀ-ú]*$/, '@' + b.dataset.nome + ' ');
  caixa.value = antes + caixa.value.slice(pos); rascunho(tarefa(caixa.dataset.t)).texto = caixa.value;
  caixa.focus(); caixa.setSelectionRange(antes.length, antes.length); $('#sug').innerHTML = '';
});
document.addEventListener('paste', (ev) => {
  const noItem = ev.target.classList.contains('ri');
  if (ev.target.id !== 'coment' && !noItem) return;
  const n = imagens(ev.clipboardData.files);
  if (n.length) { ev.preventDefault(); const r = rascunho(tarefa(ev.target.dataset.t)), k = ev.target.dataset.k; (noItem ? r.itens[+k] : r).imgs.push(...n); desenhar(); (noItem ? $(`.ri[data-k="${k}"]`) : $('#coment')).focus(); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (menuSt) fecharMenuStatus();
    else if (pop) fecharPop();
    else if (menu) { menu = null; desenharMenu(); }
    else if (dialogo.innerHTML) { dialogo.innerHTML = ''; desenhar(); }
    else if (sino) { sino = false; desenhar(); }
    else if (aberta !== null) { aberta = null; desenhar(); }
  }
  if (ev.key === 'Enter' && ev.target.dataset.enter === 'add') adicionarTarefa(ev.target.dataset.g, ev.target.dataset.v);
  if (ev.key === 'Enter' && ev.target.classList.contains('ri')) { const r = rascunho(tarefa(ev.target.dataset.t)); r.itens.push({ t: '', imgs: [] }); desenhar(); [...document.querySelectorAll('.ri')].pop().focus(); }
  if (ev.key === 'Enter' && ev.target.dataset.enter === 'itemC') adicionarItemC(tarefa(ev.target.dataset.t), ev.target.dataset.c);
  if (ev.key === 'Enter' && ev.target.dataset.enter === 'addItem') adicionarItem(tarefa(ev.target.dataset.t));
});

// ---------------- avisos e ligação viram um ícone: a linha não muda de altura
const SVG_ALERTA = '<svg viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
const SVG_INFO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
const SVG_CLIENTE = '<svg viewBox="0 0 24 24"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>';
const SVG_PAUSA = '<svg viewBox="0 0 24 24"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>';
const iconeNivel = (n) => n === 'cliente' ? SVG_CLIENTE : n === 'parado' ? SVG_PAUSA : n === 'espera' ? ico.cadeado : n === 'info' ? SVG_INFO : SVG_ALERTA;
function avisos(t) {
  const lista = [], add = (nivel, txt) => lista.push({ nivel, txt });
  let acoes = '';
  const mae = !!t.ehEtapa, i = mae ? +t.id.slice(1) : null, s = mae ? sitEtapa(i) : sit(t);
  if (s.k === 'atrasada' || s.k === 'sem-data') add('ruim', s.txt); else if (s.k === 'semana') add('atencao', s.txt);
  if (mae) {
    const feitas = daEtapa(i).some((x) => x.feita);
    if (!t.prog) { add('info', 'Digite os dias ou a data para programar.'); if (t.antes) acoes = `<button class="peq" data-ac="voltarPrazo" data-v="${i}">Voltar ao prazo</button>`; }
    else {
      if (t.estica) add('atencao', `Passou de ${curta(t.combinado)} para ${curta(t.prazo)} por causa de "${tarefa(t.estica).nome}"`);
      if (t.ate > t.prazo) add('info', `${etapaFeita(i) ? 'Terminou' : 'Previsão'}: ${curta(t.ate)}`);
      if (ALTERACAO.test(t.nome) && !feitas) acoes = `<button class="peq" data-ac="desprogramar" data-v="${i}">Tirar do prazo</button>`;
    }
  } else {
    if (passaDaMae(t)) add('ruim', `Passa do fim da tarefa mãe (${fmt(P.etapas[t.etapa].ate)})`);
    const esp = t.feita ? [] : pendentes(t);
    if (esp.length) add('espera', `Aguardando: ${esp.map((x) => x.nome).join(', ')}`);
    const emp = quemEmpurra(t);
    if (emp) add('espera', `"${emp.nome}" ${emp.feita ? 'terminou com atraso' : 'está atrasada'} e empurrou esta`);
  }
  const lt = t.cliente && t.cliente.length ? linhaDoTempo(t) : null;
  if (lt) {
    const r = rodadaAberta(t);
    if (r) { add('cliente', `${comCliente(t).txt}. O seu prazo está parado.`); acoes = `<button class="peq pri" data-resp="aprovou" data-t="${t.id}">Cliente aprovou</button> <button class="peq" data-resp="mudar" data-t="${t.id}">Pediu alterações</button>`; }
    add('cliente', `Seu tempo: ${lt.eu} ${palavraDias(lt.eu)} · Cliente: ${lt.cli} ${palavraDias(lt.cli)}`);
  }
  const pz = (mae ? !etapaFeita(i) : !t.feita) && pausaAberta(t);
  if (pz) {
    add('parado', `${comParado(pz).txt}. Esse tempo não conta como atraso.`);
    acoes = `<button class="peq pri" data-andou data-t="${t.id}">Voltou a andar</button> <label class="par-desde">parado desde <input type="date" data-pausa="${t.id}" value="${pz.de}" max="${iso(HOJE)}"></label>`;
  }
  return { lista, acoes };
}
function iconeAviso(t) {
  const { lista, acoes } = avisos(t);
  if (!lista.length && !acoes) return '<span class="aviso-vaga"></span>';
  const nivel = ['ruim', 'atencao', 'cliente', 'parado', 'espera'].find((n) => lista.some((x) => x.nivel === n)) || 'info';
  const texto = lista.map((x) => x.txt).join('. ') || 'Opções';
  return `<button class="aviso ${nivel}" data-ac="pop" data-v="aviso" data-t="${t.id}" aria-label="${esc(texto)}">${iconeNivel(nivel)}</button>`;
}
function blocoAvisos(t, semCliente) {
  let { lista, acoes } = avisos(t);
  if (semCliente) { lista = lista.filter((x) => x.nivel !== 'cliente'); acoes = ''; }
  if (!lista.length && !acoes) return '';
  return `<div class="avisos">${lista.map((x) => `<p class="av-lin ${x.nivel}">${iconeNivel(x.nivel)}<span>${esc(x.txt)}</span></p>`).join('')}${acoes ? `<div>${acoes}</div>` : ''}</div>`;
}

// cartãozinho do ícone: aparece ao passar o mouse; clicando, fica aberto
let pop = null, popFecha = 0;
function fecharPop() { clearTimeout(popFecha); document.querySelector('.pop')?.remove(); pop = null; }
function mostrarPop(b, preso) {
  clearTimeout(popFecha); document.querySelector('.pop')?.remove();
  const t = tarefa(b.dataset.t); if (!t) { pop = null; return; }
  pop = { t: b.dataset.t, v: b.dataset.v, preso };
  const d = document.createElement('div');
  d.className = 'pop'; d.setAttribute('role', 'dialog');
  const titulo = `<b class="${t.ehEtapa ? 'mae' : ''}">${num(t)}${esc(t.nome)}</b>`;
  d.innerHTML = titulo + (pop.v === 'aviso' ? blocoAvisos(t) : t.ehEtapa ? camposLigEtapa(t) : dependencias(t));
  document.body.appendChild(d);
  const r = b.getBoundingClientRect(), larg = d.offsetWidth, alt = d.offsetHeight;
  d.style.left = Math.max(8, Math.min(r.left - 20, innerWidth - larg - 8)) + 'px';
  d.style.top = Math.max(8, r.bottom + 6 + alt > innerHeight - 8 ? r.top - alt - 6 : r.bottom + 6) + 'px';
}
function alternarPop(b) { if (pop?.preso && pop.t === b.dataset.t && pop.v === b.dataset.v) return fecharPop(); mostrarPop(b, true); }
function reabrirPop() {
  if (!pop) return;
  const b = pop.preso && !dialogo.innerHTML && document.querySelector(`[data-ac=pop][data-t="${pop.t}"][data-v="${pop.v}"]`);
  if (b) mostrarPop(b, true); else fecharPop();
}
document.addEventListener('pointerover', (ev) => {
  if (ev.pointerType === 'touch') return;
  if (ev.target.closest?.('.pop')) return clearTimeout(popFecha);
  const b = ev.target.closest?.('[data-ac=pop]');
  if (b && !pop?.preso && !menuSt && !b.matches('.lig:not(.on)')) mostrarPop(b, false);
});
document.addEventListener('pointerout', (ev) => {
  if (!pop || pop.preso || !ev.target.closest?.('.pop,[data-ac=pop]')) return;
  if (ev.relatedTarget?.closest?.('.pop')) return;
  clearTimeout(popFecha); popFecha = setTimeout(fecharPop, 220);
});


// ---------------- status: menu colorido, e a lista dá para mudar
const CORES = { np: '#c4c4c4', afazer: '#ff6d3b', andamento: '#579bfc', parado: '#bb3354', entregue: '#66ccff', feito: '#00c875' };
const ST_FIXOS = new Set(Object.keys(CORES)); // o programa usa estes sozinho: mudam de nome e cor, mas não saem
const PALETA = ['#ff6d3b', '#fdab3d', '#ffcb00', '#00c875', '#037f4c', '#66ccff', '#579bfc', '#784bd1', '#9d50dd', '#ff158a', '#bb3354', '#7f5347', '#c4c4c4', '#333333'];
const luz = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const tinta = (hex) => (luz(hex) + 0.05) / (luz('#14161a') + 0.05) >= 1.05 / (luz(hex) + 0.05) ? '#14161a' : '#ffffff';
function pintarStatus() {
  let el = document.getElementById('cores-status');
  if (!el) { el = document.createElement('style'); el.id = 'cores-status'; document.head.appendChild(el); }
  el.textContent = Object.keys(STATUS).map((k) => `.st-${k}{background:${CORES[k]};color:${tinta(CORES[k])}}`).join('');
}
function pilula(t) {
  const mae = !!t.ehEtapa, k = mae ? stEtapa(+t.id.slice(1)) : stTarefa(t);
  return `<button class="st st-${k}" data-ac="stMenu" data-t="${t.id}" aria-haspopup="true" aria-label="Status de ${esc(t.nome)}: ${esc(STATUS[k])}">${esc(STATUS[k])}</button>`;
}
let menuSt = null;
function fecharMenuStatus() { menuSt = null; document.querySelector('.menu-st')?.remove(); }
function abrirMenuStatus(b) {
  const r = b.getBoundingClientRect(), mesmo = menuSt && menuSt.id === b.dataset.t;
  fecharPop(); fecharMenuStatus();
  if (mesmo) return;
  menuSt = { id: b.dataset.t, x: r.left, y: r.bottom + 4, topo: r.top, novo: false, cor: PALETA[2], nome: '' };
  desenharMenuStatus();
}
function desenharMenuStatus() {
  document.querySelector('.menu-st')?.remove();
  if (!menuSt) return;
  const t = tarefa(menuSt.id); if (!t) return fecharMenuStatus();
  const mae = !!t.ehEtapa, k = mae ? stEtapa(+t.id.slice(1)) : stTarefa(t);
  const d = document.createElement('div');
  d.className = 'menu-st'; d.setAttribute('role', 'menu'); d.setAttribute('aria-label', 'Status');
  d.innerHTML = [...Object.keys(STATUS).filter((x) => x !== 'np'), 'np'].map((x) => `<button class="st st-${x}" role="menuitem" data-ac="stPor" data-v="${x}">${x === k ? '✓ ' : ''}${esc(STATUS[x])}</button>`).join('') +
    (mae && t.status ? '<button class="peq" data-ac="stPor" data-v="auto">Voltar ao automático</button>' : '') +
    (menuSt.novo ? `<div class="st-novo"><input id="novoSt" placeholder="Nome do status" aria-label="Nome do novo status" value="${esc(menuSt.nome)}"><span class="cores">${PALETA.map((c) => `<button class="cor ${c === menuSt.cor ? 'on' : ''}" style="background:${c}" data-ac="stCor" data-v="${c}" aria-label="Cor ${c}"></button>`).join('')}</span><button class="peq pri" data-ac="stCriar">Criar e usar</button></div>`
      : U(EU).admin ? '<div class="st-pe"><button class="link" data-ac="stNovo">+ Novo status</button><button class="link" data-ac="stEditar">Editar status</button></div>' : '');
  document.body.appendChild(d);
  const larg = d.offsetWidth, alt = d.offsetHeight;
  d.style.left = Math.max(8, Math.min(menuSt.x, innerWidth - larg - 8)) + 'px';
  d.style.top = Math.max(8, menuSt.y + alt > innerHeight - 8 ? menuSt.topo - alt - 4 : menuSt.y) + 'px';
  $('#novoSt')?.focus();
}
function editorStatus() {
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true"><div class="caixa grande"><h2>Status</h2><p class="dim">A lista vale para todos os projetos do escritório.</p>
    ${Object.keys(STATUS).filter((k) => k !== 'np').map((k) => `<div class="st-lin"><input data-mudar="stNome" data-v="${k}" value="${esc(STATUS[k])}" aria-label="Nome do status"><i class="st-${k}"></i><span class="cores">${PALETA.map((c) => `<button class="cor ${CORES[k] === c ? 'on' : ''}" style="background:${c}" data-ac="stPintar" data-v="${k}" data-c="${c}" aria-label="Cor ${c}"></button>`).join('')}</span>${ST_FIXOS.has(k) ? '<span class="st-fixo dim">do sistema</span>' : `<button class="x" data-ac="stApagar" data-v="${k}" aria-label="Apagar ${esc(STATUS[k])}">${ico.x}</button>`}</div>`).join('')}
    <div class="botoes"><button class="pri" data-ac="stFim">Pronto</button></div></div></div>`;
}
const todosOsStatus = () => (PROJETOS.length ? PROJETOS : [P]).flatMap((p) => [...p.tarefas, ...p.etapas]);
function acaoStatus(ac, b) {
  const v = b.dataset.v;
  if (ac === 'stPor') { const t = tarefa(menuSt.id); fecharMenuStatus(); return mudarStatus(t, v); }
  if (ac !== 'stFim' && !U(EU).admin) return; // criar e editar status: só admin
  if (ac === 'stNovo') { menuSt.novo = true; return desenharMenuStatus(); }
  if (ac === 'stCor') { menuSt.nome = $('#novoSt').value; menuSt.cor = v; return desenharMenuStatus(); }
  if (ac === 'stCriar') {
    const nome = $('#novoSt').value.trim();
    if (!nome) return avisar('Escreva o nome do status.');
    let k = Object.keys(STATUS).find((x) => STATUS[x].toLowerCase() === nome.toLowerCase());
    if (!k) { k = 'novo' + Date.now().toString(36); STATUS[k] = nome; CORES[k] = menuSt.cor; pintarStatus(); }
    const t = tarefa(menuSt.id); fecharMenuStatus(); return mudarStatus(t, k);
  }
  if (ac === 'stEditar') { fecharMenuStatus(); return editorStatus(); }
  if (ac === 'stPintar') { CORES[v] = b.dataset.c; pintarStatus(); return editorStatus(); }
  if (ac === 'stApagar') {
    const usando = todosOsStatus().filter((x) => x.status === v);
    const apagar = () => { usando.forEach((x) => { x.status = ''; }); delete STATUS[v]; delete CORES[v]; pintarStatus(); desenhar(); editorStatus(); };
    if (!usando.length) return apagar();
    return confirmar('Apagar o status?', `"${esc(STATUS[v])}" está em ${usando.length} ${usando.length === 1 ? 'tarefa, que volta' : 'tarefas, que voltam'} para o automático.`, 'Apagar', true, apagar);
  }
  if (ac === 'stFim') { dialogo.innerHTML = ''; return desenhar(); }
}

// ---------------- sem data: as ligadas ficam onde estavam
function manterNoLugar(s, d, semData) {
  if (P.etapas[s.etapa].prog) { if (ligacoes(s).length) guardar(s, d.ini, d.fim); else segurar(s, d); }
  semData.forEach((id) => {
    if (!s.pred.includes(id)) return;
    s.pontes = (s.pontes || []).filter((x) => x.i !== id);
    const l = ligacoes(s).find((x) => x.p.id === id);
    if (l) s.pontes.push({ i: id, n: saltos(inicioPela(l), d.ini, P.uteis) });
  });
}
function semDataTarefa(t) {
  if (t.etapa === null) return;
  const segs = sucessoras(t).filter((s) => !s.feita && s.etapa !== null).map((s) => ({ s, d: datasDe(s) })).filter((x) => x.d);
  t.sem = true; t.di = t.df = null; t.status = ''; fecharRodada(t); delete t.parada;
  segs.forEach(({ s, d }) => manterNoLugar(s, d, [t.id]));
}
// a etapa a que esta está ligada, tenha ela data ou não
const antDecl = (i) => { const a = paraTras(P.etapas[i].apos, i); return typeof a === 'number' ? a : a === '' ? -1 : i - 1; };

// ---------------- entregue ao cliente
const comCliente = (t) => { const n = diasRodada(rodadaAberta(t), P.uteis); return { k: 'cliente', txt: (n ? `Com o cliente há ${n} ${palavraDias(n)}` : 'Entregue ao cliente hoje') + (t.cliente.length > 1 ? ` · ${t.cliente.length}ª entrega` : '') }; };
function abrirRodada(t, dia = iso(HOJE)) {
  fecharPausa(t, dia);
  if (rodadaAberta(t)) return;
  const l = (t.cliente = t.cliente || []), ult = l[l.length - 1], pen = l[l.length - 2];
  // um dia igual ou anterior ao da última entrega corrige essa entrega: ela continua com o cliente desde esse dia
  if (ult && dia <= ult.de && dia < ult.ate && !(pen && dia < pen.ate)) { ult.de = dia; ult.ate = null; return; }
  l.push({ de: ult && ult.ate > dia ? ult.ate : dia, ate: null }); // não começa antes de a entrega anterior ter voltado
}
// o dia em que foi ou em que voltou: vem com hoje preenchido e aceita um dia que já passou
function pedirDia(tit, texto, rotulo, min, fn, valor) {
  const hoje = iso(HOJE), m = min && min <= hoje ? min : '';
  desenhar();
  confirmar(tit, `${texto}<input type="date" id="diaCliente" class="dia-cliente" value="${valor || hoje}" max="${hoje}" ${m ? `min="${m}"` : ''} aria-label="${esc(tit)}">`, rotulo, false, (dia) => {
    dia = dia || hoje;
    if (dia > hoje || (m && dia < m)) { desenhar(); return avisar(m ? `Escolha um dia entre ${fmt(deIso(m))} e hoje.` : 'Escolha um dia até hoje.'); }
    fn(dia);
  });
}
const desdeQuando = (t) => {
  // o piso é o início e a volta da penúltima entrega: a última ainda pode ser corrigida
  const l = t.cliente || [], pen = l.length > 1 ? l[l.length - 2].ate || '' : '';
  const d = t.ehEtapa ? t.de : datasDe(t)?.ini;
  return [pen, d ? iso(d) : ''].sort().pop();
};
// cada entrega fica registrada, mesmo que volte no mesmo dia (marcou sem querer: apaga na linha do tempo)
function fecharRodada(t, dia = iso(HOJE)) {
  fecharPausa(t, dia); // quem conclui, tira a data ou entrega também encerra o tempo parado
  const r = rodadaAberta(t); if (!r) return 0;
  r.ate = dia < r.de ? r.de : dia;
  return diasRodada(r, P.uteis);
}
// quando tudo o que falta na tarefa mãe está com o cliente, ela também está
function sincMae(i, dia) {
  const e = P.etapas[i], abertas = daEtapa(i).filter((x) => !x.feita);
  if (!e.prog || !abertas.length || e.status === 'feito') return;
  // ela vai para o cliente no dia em que a última subtarefa foi
  if (abertas.every((x) => x.status === 'entregue')) { abrirRodada(e, abertas.map((x) => rodadaAberta(x)?.de || iso(HOJE)).sort().pop()); e.status = 'entregue'; }
  else if (rodadaAberta(e)) { fecharRodada(e, dia); e.status = ''; }
}
function entregar(t, dia, corrigir) {
  if (t.ehEtapa ? !t.prog : naoProg(t)) { desenhar(); return avisar('Coloque primeiro o prazo: o tempo do cliente conta a partir da entrega.'); }
  if (rodadaAberta(t)) { t.status = 'entregue'; return desenhar(); }
  if (!dia) return pedirDia('Entregue ao cliente', 'Em que dia você entregou? O tempo do cliente conta a partir desse dia.', 'Registrar entrega', desdeQuando(t), (d) => entregar(t, d));
  const ult = t.cliente && t.cliente[t.cliente.length - 1];
  if (ult && dia < ult.ate && !corrigir) {
    const foi = fmt(deIso(ult.de)), voltou = fmt(deIso(ult.ate));
    desenhar();
    if (dia > ult.de) return avisar(`Em ${fmt(deIso(dia))} ela ainda estava com o cliente (foi em ${foi} e voltou em ${voltou}). Se ela voltou antes, corrija o "voltou em" na aba Entregas da tarefa.`);
    return confirmar('Ela ainda está com o cliente?', `Esta tarefa já tem uma entrega, de ${foi} a ${voltou}. Posso trocar por: entregue em ${fmt(deIso(dia))} e ainda com o cliente.`, 'Trocar', false, () => entregar(t, dia, true));
  }
  if (t.ehEtapa) daEtapa(+t.id.slice(1)).filter((x) => !x.feita).forEach((x) => { x.status = 'entregue'; abrirRodada(x, dia); });
  abrirRodada(t, dia); t.status = 'entregue';
  if (!t.ehEtapa && t.etapa !== null) sincMae(t.etapa);
  calcular(P);
  registrar(`entregou "${t.nome}" ao cliente`); desenhar();
  avisar(`${t.cliente.length}ª entrega registrada. O seu prazo para aqui e o do cliente começa a contar.`);
}
function voltouDoCliente(t, dia) {
  if (!rodadaAberta(t)) return null;
  const n = fecharRodada(t, dia); t.status = '';
  if (t.ehEtapa) daEtapa(+t.id.slice(1)).filter((x) => !x.feita && x.status === 'entregue').forEach((x) => { fecharRodada(x, dia); x.status = ''; });
  else if (t.etapa !== null) sincMae(t.etapa, dia);
  else if (t.prazo && n) t.prazo = iso(avancar(deIso(t.prazo), n, P.uteis));
  calcular(P);
  registrar(`"${t.nome}" voltou do cliente depois de ${n} ${palavraDias(n)}`);
  return n;
}
const textoVoltou = (n) => n ? `O cliente ficou ${n} ${palavraDias(n)}.` : 'Voltou do cliente no mesmo dia.';

// ---------------- parado (o cliente pediu para parar): não conta como atraso nem como tempo com o cliente
function fecharPausa(t, dia = iso(HOJE)) {
  const r = pausaAberta(t); if (!r) return 0;
  r.ate = dia < r.de ? r.de : dia;
  return diasRodada(r, P.uteis);
}
function podeParar(t) {
  if (t.ehEtapa) return t.prog && !etapaFeita(+t.id.slice(1));
  return !t.feita && !naoProg(t) && !(t.sem && t.etapa !== null) && !ficouDeFora(t) && !!datasDe(t);
}
function parar(t, dia) {
  const d = t.ehEtapa ? { ini: t.de, fim: t.prazo } : datasDe(t);
  if (!dia) {
    const voltas = [...(t.cliente || []), ...(t.pausas || [])].map((r) => r.ate || '');
    return pedirDia('Parado', 'Desde que dia está parado? Desse dia em diante não conta como atraso.', 'Marcar como parado', [iso(d.ini), ...voltas].sort().pop(), (x) => parar(t, x), d.fim < HOJE ? iso(d.fim) : '');
  }
  const alvos = [t, ...(t.ehEtapa ? daEtapa(+t.id.slice(1)).filter((x) => !x.feita && !x.sem && !pausaAberta(x) && datasDe(x)) : [])];
  alvos.forEach((x) => { fecharRodada(x, dia); abrirPausa(x, null, dia); x.status = 'parado'; });
  if (!t.ehEtapa && t.etapa !== null) sincMae(t.etapa, dia);
  calcular(P);
  registrar(`marcou "${t.nome}" como parado desde ${fmt(deIso(dia))}`); desenhar();
}
function voltouAAndar(t, dia) {
  const n = fecharPausa(t, dia); t.status = '';
  if (t.ehEtapa) daEtapa(+t.id.slice(1)).filter((x) => pausaAberta(x)).forEach((x) => { fecharPausa(x, dia); x.status = ''; });
  else if (t.etapa !== null) { const e = P.etapas[t.etapa]; if (pausaAberta(e) || e.status === 'parado') { fecharPausa(e, dia); e.status = ''; } }
  else if (t.prazo && n) t.prazo = iso(avancar(deIso(t.prazo), n, P.uteis));
  calcular(P);
  registrar(`"${t.nome}" voltou a andar depois de ${n} ${palavraDias(n)} parada`);
  return n;
}
const textoAndou = (n) => (n ? `Ficou ${n} ${palavraDias(n)} parado. Esse tempo não conta como atraso: o Fim andou junto.` : 'Voltou a andar.');
const comParado = (r) => { const n = diasRodada(r, P.uteis); return { k: 'parado', txt: n ? `Parado há ${n} ${palavraDias(n)}` : 'Parado desde hoje' }; };
// a mãe está parada quando ela foi parada, ou quando tudo o que falta nela está
function pausaDaMae(i) {
  if (etapaFeita(i)) return null;
  const dela = pausaAberta(P.etapas[i]); if (dela) return dela;
  const abertas = daEtapa(i).filter((x) => !x.feita && !x.sem);
  return abertas.length && abertas.every(pausaAberta) ? abertas.map(pausaAberta).sort((a, b) => (a.de < b.de ? -1 : 1)).pop() : null;
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-andou]'); if (!b) return;
  const t = tarefa(b.dataset.t), r = t && pausaAberta(t); fecharPop();
  if (!r) return desenhar();
  pedirDia('Voltou a andar', 'Em que dia voltou a andar?', 'Registrar', r.de, (dia) => { const n = voltouAAndar(t, dia); desenhar(); avisar(textoAndou(n)); });
});
document.addEventListener('change', (ev) => {
  const c = ev.target; if (!c.dataset || !c.dataset.pausa || !c.value) return;
  const t = tarefa(c.dataset.pausa), r = t && pausaAberta(t); if (!r) return;
  const antes = t.pausas[t.pausas.length - 2], de = r.de;
  if (c.value > iso(HOJE) || (antes && c.value < antes.ate)) { desenhar(); return avisar('Essa data não encaixa na linha do tempo.'); }
  r.de = c.value;
  if (t.ehEtapa) daEtapa(+t.id.slice(1)).forEach((x) => { const s = pausaAberta(x); if (s && s.de === de) s.de = c.value; });
  calcular(P); registrar(`corrigiu desde quando "${t.nome}" está parado`); desenhar();
});

// ---------------- linha do tempo: o seu tempo e o do cliente, um depois do outro
function linhaDoTempo(t) {
  const tr = trecho(t); if (!tr || !t.cliente || !t.cliente.length) return null;
  const segs = []; let cur = tr.ini;
  t.cliente.forEach((r, k) => {
    const d = deIso(r.de), a = r.ate ? deIso(r.ate) : HOJE;
    segs.push({ eu: true, de: cur, ate: d, dias: Math.max(0, saltos(cur, d, P.uteis) + (k ? 0 : 1)) });
    segs.push({ eu: false, k, de: d, ate: a, dias: diasRodada(r, P.uteis), aberta: !r.ate });
    cur = a;
  });
  const feitas = t.ehEtapa ? daEtapa(+t.id.slice(1)).map((x) => x.feitaEm) : [t.feitaEm];
  const feita = t.ehEtapa ? etapaFeita(+t.id.slice(1)) : t.feita;
  if (!rodadaAberta(t)) {
    const ultima = feitas.filter(Boolean).sort().pop(), fim = feita && ultima ? deIso(ultima) : tr.fim;
    if (fim > cur) segs.push({ eu: true, de: cur, ate: fim, dias: saltos(cur, fim, P.uteis), atual: !feita });
  }
  const soma2 = (eu) => segs.filter((s) => s.eu === eu).reduce((n, s) => n + s.dias, 0);
  return { segs, eu: soma2(true), cli: soma2(false) };
}
function secaoTempo(t) {
  const lt = linhaDoTempo(t); if (!lt) return '';
  const campo = (s, qual, valor, rotulo) => `<label>${rotulo}<input type="date" data-rod="${qual}" data-t="${t.id}" data-k="${s.k}" value="${valor}"></label>`;
  const n = lt.segs.filter((s) => !s.eu).length;
  return `<section data-sec="tempo" class="tempo"><h3>Idas e voltas com o cliente <span class="dim">· ${n} ${n === 1 ? 'entrega' : 'entregas'}</span></h3>
    <p class="tempo-tot"><span><i class="q teu"></i>Seu: <b>${lt.eu} ${palavraDias(lt.eu)}</b></span><span><i class="q tcli"></i>Cliente: <b>${lt.cli} ${palavraDias(lt.cli)}</b></span><span>Total: <b>${lt.eu + lt.cli}</b></span></p>
    <div class="tempo-barra" aria-hidden="true">${lt.segs.map((s) => `<i class="${s.eu ? 'teu' : 'tcli'} ${s.atual ? 'atual' : ''}" style="flex:${Math.max(s.dias, 0.4)}"></i>`).join('')}</div>
    ${lt.segs.filter((s) => !s.eu || s.ate >= s.de).map((s) => s.eu ? `<div class="tempo-lin"><i class="q teu"></i><span class="quem-t">Você</span><span class="quando-t">${periodo(s.de, s.ate)}${s.atual ? ' (em andamento)' : ''}</span><b>${s.dias} d</b></div>`
      : `<div class="rodada ${s.aberta ? 'aberta' : ''}"><div class="rod-cab"><i class="q tcli"></i><b>${s.k + 1}ª entrega</b><span class="rod-tag">${s.aberta ? 'com o cliente' : 'voltou'}</span><b class="rod-d">${s.dias ? `${s.dias} d` : 'mesmo dia'}</b><button class="x" data-rodx="${s.k}" data-t="${t.id}" aria-label="Apagar a ${s.k + 1}ª entrega" title="Apagar esta entrega (marcou sem querer)">${ico.x}</button></div>
        <div class="rod-datas">${campo(s, 'de', iso(s.de), 'entregue em')}${s.aberta ? '<span class="dim">ainda não voltou</span>' : campo(s, 'ate', iso(s.ate), 'voltou em')}</div></div>`).join('')}</section>`;
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-rodx]'); if (!b) return;
  const t = tarefa(b.dataset.t), k = +b.dataset.rodx, r = t.cliente[k]; if (!r) return;
  const alvos = [t, ...(t.ehEtapa ? daEtapa(+t.id.slice(1)) : [])].map((x) => ({ x, i: x === t ? k : (x.cliente || []).findIndex((y) => y.de === r.de && y.ate === r.ate), status: x.status })).filter((a) => a.i >= 0);
  const tirados = alvos.map((a) => ({ ...a, r: a.x.cliente.splice(a.i, 1)[0] }));
  if (!r.ate) tirados.forEach((a) => { if (a.x.status === 'entregue') a.x.status = ''; });
  calcular(P); registrar(`apagou a ${k + 1}ª entrega de "${t.nome}"`); desenhar();
  desfazer(`${k + 1}ª entrega apagada.`, () => { tirados.forEach((a) => { a.x.cliente.splice(a.i, 0, a.r); a.x.status = a.status; }); calcular(P); desenhar(); });
});

document.addEventListener('change', (ev) => {
  const c = ev.target; if (!c.dataset || !c.dataset.rod || !c.value) return;
  const t = tarefa(c.dataset.t), k = +c.dataset.k, r = t.cliente[k], antes = t.cliente[k - 1], depois = t.cliente[k + 1];
  const novo = { ...r, [c.dataset.rod]: c.value };
  if (c.value > iso(HOJE) || (novo.ate && novo.de > novo.ate) || (antes && novo.de < antes.ate) || (depois && novo.ate > depois.de)) { desenhar(); return avisar('Essa data não encaixa na linha do tempo.'); }
  Object.assign(r, novo); calcular(P); registrar(`corrigiu a linha do tempo de "${t.nome}"`); desenhar();
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-resp]'); if (!b) return;
  const t = tarefa(b.dataset.t), r = rodadaAberta(t); fecharPop();
  if (!r) return desenhar();
  if (b.dataset.resp === 'aprovou') return pedirDia('Cliente aprovou', 'Em que dia o cliente aprovou?', 'Concluir', r.de, (dia) => {
    const subs = t.ehEtapa ? daEtapa(+t.id.slice(1)).filter((x) => !x.feita) : [];
    subs.forEach((x) => fecharRodada(x, dia)); fecharRodada(t, dia);
    if (t.ehEtapa) { subs.forEach((x) => mudarFeita(x, true)); t.status = ''; desenhar(); } else { if (t.etapa !== null) sincMae(t.etapa, dia); concluir(t, true); }
    avisar(`Aprovado. ${textoVoltou(diasDe(t.cliente, P.uteis))}`);
  });
  pedirDia('Pediu alterações', 'Em que dia ela voltou para você?', 'Registrar', r.de, (dia) => {
    const n = voltouDoCliente(t, dia); desenhar();
    avisar(n ? `${textoVoltou(n)} Esse tempo não conta no seu prazo: o Fim andou junto.` : textoVoltou(n));
  });
});


// ---------------- numeração: 01 na tarefa mãe, 01.01 nas subtarefas, na ordem em que estão
const doisD = (n) => String(n).padStart(2, '0');
function numero(t, p = P) {
  if (t.ehEtapa) return doisD(+t.id.slice(1) + 1);
  if (t.etapa === null) return '';
  const k = p.tarefas.filter((x) => x.etapa === t.etapa && !x.removida).findIndex((x) => x.id === t.id);
  return k < 0 ? '' : `${doisD(t.etapa + 1)}.${doisD(k + 1)}`;
}
const num = (t, p) => { const n = numero(t, p); return n ? `<span class="num">${n}</span>` : ''; };

// ---------------- quem fez e quando (bem discreto)
const criadoTxt = (x, rotulo) => x.criadaEm ? `${rotulo} por ${U(x.criadaPor).nome} em ${hora(x.criadaEm)}` : '';
function registroDe(t) {
  const feita = t.feita && t.feitaPor ? `concluída por ${U(t.feitaPor).nome} em ${t.feitaHora ? hora(t.feitaHora) : curta(deIso(t.feitaEm))}` : '';
  return [criadoTxt(t, 'criada') + (t.doModelo ? ' (do modelo)' : ''), feita].filter(Boolean).join(' · ');
}
const regItem = (c) => {
  const txt = [c.criado ? `incluído por ${U(c.criado.quem).nome}, ${hora(c.criado.quando)}` : '', c.por || ''].filter(Boolean).join(' · ');
  return txt ? `<small class="reg">${esc(txt)}</small>` : '';
};


pintarStatus();
desenhar = ((base) => function (...a) { fecharMenuStatus(); const r = base(...a); reabrirPop(); return r; })(desenhar);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'novoSt') $('[data-ac=stCriar]')?.click(); });

