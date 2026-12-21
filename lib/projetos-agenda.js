// lib/projetos-agenda.js -- as REUNIÕES das tarefas no Google Agenda, nos dois sentidos.
//
// Cada escritório liga UMA conta do Google (só o admin liga) e escolhe uma agenda. O botão "Lançar na agenda" cria o evento e guarda a
// ligação tarefa <-> evento, junto com o "como estava da última vez" (`base`). A conferência compara os três: o que mudou no RENDERIA
// vai para o Google, o que mudou no Google vem para a tarefa, e se os dois mudaram a mesma coisa vale o RENDERIA.
//
// Aniversário vira evento de dia inteiro que repete todo ano: o que se compara é o dia e o mês. Arquivar o projeto tira da agenda o que repete.
//
// Regras: evento apagado no Google NUNCA apaga a tarefa (só desfaz a ligação); tarefa apagada ou sem data tira o evento; projeto
// excluído deixa os eventos onde estão; evento que não foi lançado por aqui nunca é lido nem mexido.
//
// Sem GOOGLE_AGENDA_CLIENT_ID e GOOGLE_AGENDA_CLIENT_SECRET a função não existe. O acesso ao Google fica guardado cifrado.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const projetos = require('./projetos');
const equipe = require('./equipe');

const FUSO = 'America/Sao_Paulo';
const ESCOPOS = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'];
const LIMITE_EVENTOS = 5000;
const erro = (mensagem, status = 400, extra = {}) => new projetos.ErroProjeto(mensagem, status, extra);

function config() {
  const id = process.env.GOOGLE_AGENDA_CLIENT_ID, segredo = process.env.GOOGLE_AGENDA_CLIENT_SECRET;
  if (!id || !segredo) return null;
  const teste = process.env.RENDERIA_AGENDA_GOOGLE_URL_BASE; // só nos testes: um Google de mentira
  return {
    id, segredo, site: String(process.env.GOOGLE_AGENDA_SITE || 'https://ver.apprenderia.com.br').replace(/\/+$/, ''),
    auth: teste ? teste + '/auth' : 'https://accounts.google.com/o/oauth2/v2/auth',
    token: teste ? teste + '/token' : 'https://oauth2.googleapis.com/token',
    revogar: teste ? teste + '/revoke' : 'https://oauth2.googleapis.com/revoke',
    api: teste ? teste + '/calendar/v3' : 'https://www.googleapis.com/calendar/v3'
  };
}
const exigirConfig = () => { const c = config(); if (!c) throw erro('A ligação com o Google Agenda ainda não está ativada.', 404); return c; };

// ---------------- o que fica guardado: um arquivo por escritório
const pasta = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'agendas-google');
const arquivo = (caminhoEstado, conta) => path.join(pasta(caminhoEstado), equipe.idConta(conta) + '.json');
function ler(caminhoEstado, conta) {
  const arq = arquivo(caminhoEstado, conta);
  for (const t of [arq, arq + '.bak']) {
    if (!fs.existsSync(t)) continue;
    try { const d = JSON.parse(fs.readFileSync(t, 'utf8')); if (d && d.eventos) return d; } catch (e) { console.error('Agenda ilegível:', t, e.message); }
  }
  return null;
}
function gravar(caminhoEstado, doc) {
  const arq = arquivo(caminhoEstado, doc.conta);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq + '.tmp', JSON.stringify(doc));
  if (fs.existsSync(arq)) fs.copyFileSync(arq, arq + '.bak');
  fs.renameSync(arq + '.tmp', arq);
}
function esquecer(caminhoEstado, conta) {
  const arq = arquivo(caminhoEstado, conta);
  [arq, arq + '.bak', arq + '.tmp'].forEach((f) => fs.rmSync(f, { force: true }));
  ACESSOS.delete(equipe.idConta(conta));
}

const chaveDoCofre = (c) => Buffer.from(crypto.hkdfSync('sha256', c.segredo, 'renderia-agenda', 'acesso-google', 32));
function cifrar(c, texto) {
  const iv = crypto.randomBytes(12), x = crypto.createCipheriv('aes-256-gcm', chaveDoCofre(c), iv);
  const dados = Buffer.concat([x.update(texto, 'utf8'), x.final()]);
  return [iv, x.getAuthTag(), dados].map((b) => b.toString('base64')).join('.');
}
function decifrar(c, guardado) {
  try {
    const [iv, tag, dados] = String(guardado).split('.').map((s) => Buffer.from(s, 'base64'));
    const x = crypto.createDecipheriv('aes-256-gcm', chaveDoCofre(c), iv);
    x.setAuthTag(tag);
    return Buffer.concat([x.update(dados), x.final()]).toString('utf8');
  } catch (e) { return null; }
}

// Uma coisa por vez em cada escritório: o botão, a conferência de minuto em minuto e o desligar não se atropelam.
const FILAS = new Map();
function naFila(conta, fazer) {
  const k = equipe.idConta(conta), antes = FILAS.get(k) || Promise.resolve();
  const vez = antes.then(fazer, fazer), fim = vez.then(() => {}, () => {});
  FILAS.set(k, fim);
  fim.then(() => { if (FILAS.get(k) === fim) FILAS.delete(k); });
  return vez;
}

// ---------------- falar com o Google
const ACESSOS = new Map(); // escritório -> { token, ate }
async function pedir(url, opcoes = {}) {
  try { return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw erro('Não consegui falar com o Google agora. Tente de novo em um minuto.', 502); }
}
const reconectar = () => erro('O acesso ao Google Agenda caiu. Um admin precisa conectar de novo.', 409, { reconectar: true });
async function acesso(c, caminhoEstado, doc) {
  const k = equipe.idConta(doc.conta), tem = ACESSOS.get(k);
  if (tem && tem.ate > Date.now()) return tem.token;
  const refresh = decifrar(c, doc.refresh);
  const marcarCaido = () => { gravar(caminhoEstado, { ...ler(caminhoEstado, doc.conta), erro: 'reconectar' }); doc.erro = 'reconectar'; };
  if (!refresh) { marcarCaido(); throw reconectar(); }
  const r = await pedir(c.token, { method: 'POST', body: new URLSearchParams({ client_id: c.id, client_secret: c.segredo, refresh_token: refresh, grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') { marcarCaido(); throw reconectar(); }
    throw erro('O Google não respondeu como esperado. Tente de novo em um minuto.', 502);
  }
  ACESSOS.set(k, { token: j.access_token, ate: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 });
  return j.access_token;
}
async function api(c, caminhoEstado, doc, metodo, caminho, corpo, deNovo = true) {
  const token = await acesso(c, caminhoEstado, doc);
  const r = await pedir(c.api + caminho, { method: metodo, headers: { authorization: 'Bearer ' + token, ...(corpo ? { 'content-type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  if (r.status === 401 && deNovo) { ACESSOS.delete(equipe.idConta(doc.conta)); return api(c, caminhoEstado, doc, metodo, caminho, corpo, false); }
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw erro('O Google Agenda recusou o pedido. Confira se a agenda escolhida ainda existe e se a conta pode editar.', 502, { google: r.status });
  return j;
}
const eventos = (cal) => `/calendars/${encodeURIComponent(cal)}/events`;
const umEvento = (cal, id) => `${eventos(cal)}/${encodeURIComponent(id)}`;
const sumiu = (e) => !!e.extra && [404, 410].includes(e.extra.google);

// ---------------- tarefa <-> evento
const maisUmaHora = (hm) => { const h = +hm.slice(0, 2); return h >= 23 ? '23:59' : String(h + 1).padStart(2, '0') + hm.slice(2); };
const diaSeguinte = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const daTarefa = (t) => (t.aniv || !t.hora ? { nome: t.nome, dia: t.prazo, de: '', ate: '' } : { nome: t.nome, dia: t.prazo, de: t.hora.de, ate: t.hora.ate || maisUmaHora(t.hora.de) });
const titulo = (nome, projeto) => `${nome} - ${projeto}`;
const mesmoAniversario = (a, b) => a.slice(5) === b.slice(5);
function proximoAniversario(dia) {
  const hoje = noFuso(new Date().toISOString()).dia, neste = hoje.slice(0, 4) + dia.slice(4);
  return neste >= hoje ? neste : (+hoje.slice(0, 4) + 1) + dia.slice(4);
}
function corpoDoEvento(s, projeto, anual) {
  const hora = (hm) => ({ dateTime: `${s.dia}T${hm}:00`, timeZone: FUSO, date: null });
  return { summary: titulo(s.nome, projeto), ...(anual ? { recurrence: ['RRULE:FREQ=YEARLY'] } : {}), ...(s.de ? { start: hora(s.de), end: hora(s.ate) } : { start: { date: s.dia, dateTime: null, timeZone: null }, end: { date: diaSeguinte(s.dia), dateTime: null, timeZone: null } }) };
}
function noFuso(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
function doEvento(ev, projeto, nomeAntes) {
  let nome = String(ev.summary || '').trim();
  const fim = ` - ${projeto}`;
  if (nome.endsWith(fim)) nome = nome.slice(0, -fim.length).trim();
  if (!nome) nome = nomeAntes;
  if (ev.start && ev.start.date) return { nome, dia: ev.start.date, de: '', ate: '' };
  const a = noFuso(ev.start.dateTime), b = noFuso(ev.end.dateTime);
  return { nome, dia: a.dia, de: a.hm, ate: b.dia === a.dia && b.hm > a.hm ? b.hm : maisUmaHora(a.hm) };
}
const mesmoQuando = (a, b) => a.dia === b.dia && a.de === b.de && a.ate === b.ate;
const igual = (a, b) => a.nome === b.nome && mesmoQuando(a, b);
function camposDaTarefa(t, s) {
  const campos = {}, atual = daTarefa(t);
  if (atual.nome !== s.nome) campos.nome = s.nome;
  if (!mesmoQuando(atual, s)) {
    campos.prazo = s.dia;
    if (t.ini) campos.ini = s.dia;
    // quem nunca escreveu a hora do fim continua sem ela (no Google ela vai com 1 hora)
    campos.hora = s.de ? { de: s.de, ate: t.hora && !t.hora.ate && s.ate === maisUmaHora(s.de) ? '' : s.ate } : null;
  }
  return campos;
}
const chave = (projeto, tarefa) => projeto + ':' + tarefa;

// ---------------- conectar (só admin)
const PEDIDOS = new Map(), CONFIRMACOES = new Map(); // em memória, valem 10 minutos
const VALE = 10 * 60 * 1000;
function guardarPor10(mapa, valor) {
  const agora = Date.now();
  for (const [k, v] of mapa) if (v.ate < agora || mapa.size > 500) mapa.delete(k);
  const k = crypto.randomBytes(24).toString('base64url');
  mapa.set(k, { ...valor, ate: agora + VALE });
  return k;
}
const valido = (mapa, k) => { const v = mapa.get(String(k || '')); return v && v.ate > Date.now() ? v : null; };

function conectar(caminhoEstado, conta, tokens) {
  const c = exigirConfig(), quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.exigirAdmin(quem, 'conectar o Google Agenda');
  const state = guardarPor10(PEDIDOS, { conta });
  const q = new URLSearchParams({ client_id: c.id, redirect_uri: c.site + '/agenda/google/retorno', response_type: 'code', scope: ['openid', 'email', ...ESCOPOS].join(' '), access_type: 'offline', prompt: 'consent select_account', state });
  return { url: c.auth + '?' + q };
}
// O Google devolve a pessoa aqui. Nada é guardado ainda: a página mostra QUAL conta vai para QUAL escritório e pede um clique
// (sem isso, alguém poderia mandar o próprio link de conexão para outra pessoa e receber a agenda dela).
async function voltouDoGoogle(q) {
  const c = exigirConfig(), p = valido(PEDIDOS, q.state);
  if (!p) throw erro('Este link venceu. Volte ao RENDERIA e clique em "Conectar com o Google" de novo.');
  PEDIDOS.delete(String(q.state));
  if (q.error || !q.code) throw erro('A conexão foi cancelada. Nada foi ligado.');
  const r = await pedir(c.token, { method: 'POST', body: new URLSearchParams({ client_id: c.id, client_secret: c.segredo, code: String(q.code), redirect_uri: c.site + '/agenda/google/retorno', grant_type: 'authorization_code' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) throw erro('O Google não completou a conexão. Volte ao RENDERIA e tente de novo.', 502);
  const deu = String(j.scope || '').split(' ');
  if (!ESCOPOS.every((e) => deu.includes(e))) throw erro('Faltou permitir o acesso à agenda. Volte ao RENDERIA, clique em conectar de novo e marque as duas caixinhas da agenda na tela do Google.');
  let email = '';
  try { email = String(JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString('utf8')).email || ''); } catch (e) { /* sem e-mail: mostra sem */ }
  return { email, escritorio: p.conta, confirmacao: guardarPor10(CONFIRMACOES, { conta: p.conta, email, refresh: cifrar(c, j.refresh_token) }) };
}
function confirmar(caminhoEstado, k) {
  exigirConfig();
  const p = valido(CONFIRMACOES, k);
  if (!p) throw erro('Este link venceu. Volte ao RENDERIA e clique em "Conectar com o Google" de novo.');
  CONFIRMACOES.delete(String(k));
  return naFila(p.conta, () => {
    const antes = ler(caminhoEstado, p.conta), mesma = antes && antes.email === p.email; // a mesma conta de novo: continua de onde parou
    gravar(caminhoEstado, { conta: p.conta, email: p.email, refresh: p.refresh, erro: '', calendario: mesma ? antes.calendario : null, desde: {}, eventos: mesma ? antes.eventos : {} });
    ACESSOS.delete(equipe.idConta(p.conta));
    return { email: p.email };
  });
}

async function daConta(caminhoEstado, conta, tokens) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens), c = config();
  projetos.exigirAdmin(quem, 'ver a ligação com o Google Agenda');
  const doc = c && ler(caminhoEstado, conta);
  if (!doc) return { disponivel: !!c, conectada: false };
  let agendas = [];
  if (!doc.erro) {
    try {
      const j = await naFila(conta, () => api(c, caminhoEstado, doc, 'GET', '/users/me/calendarList?minAccessRole=writer&maxResults=250'));
      agendas = (j.items || []).map((a) => ({ id: a.id, nome: a.summaryOverride || a.summary || a.id, principal: !!a.primary }));
    } catch (e) { if (!(e.extra && e.extra.reconectar)) throw e; }
  }
  return { disponivel: true, conectada: true, email: doc.email, reconectar: !!doc.erro, calendario: doc.calendario, agendas };
}
async function escolher(caminhoEstado, conta, tokens, id) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens), c = exigirConfig();
  projetos.exigirAdmin(quem, 'escolher a agenda do escritório');
  return naFila(conta, async () => {
    const doc = ler(caminhoEstado, conta);
    if (!doc) throw erro('Conecte o Google primeiro.', 409);
    const j = await api(c, caminhoEstado, doc, 'GET', '/users/me/calendarList?minAccessRole=writer&maxResults=250');
    const a = (j.items || []).find((x) => x.id === id);
    if (!a) throw erro('Essa agenda não está entre as que esta conta pode editar.');
    const calendario = { id: a.id, nome: a.summaryOverride || a.summary || a.id };
    gravar(caminhoEstado, { ...ler(caminhoEstado, conta), calendario });
    return { calendario };
  });
}
function desligar(caminhoEstado, conta, tokens) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.exigirAdmin(quem, 'desligar o Google Agenda');
  return naFila(conta, async () => {
    const doc = ler(caminhoEstado, conta), c = config(), refresh = doc && c && decifrar(c, doc.refresh);
    esquecer(caminhoEstado, conta);
    if (refresh) await pedir(c.revogar, { method: 'POST', body: new URLSearchParams({ token: refresh }) }).catch(() => {});
    return {};
  });
}

// ---------------- as reuniões de um projeto
function doProjeto(caminhoEstado, conta, tokens, id) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.abrir(caminhoEstado, conta, quem, id);
  if (!config()) return { agenda: { disponivel: false } };
  const doc = ler(caminhoEstado, conta), tarefas = {};
  if (doc) for (const l of Object.values(doc.eventos)) if (l.projeto === id && !l.sair) tarefas[l.tarefa] = l.url || '';
  return { agenda: { disponivel: true, admin: quem.admin, conectada: !!doc, reconectar: !!(doc && doc.erro), calendario: doc && doc.calendario ? doc.calendario.nome : '', tarefas } };
}

async function lancar(caminhoEstado, conta, tokens, id, tarefaId) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.abrir(caminhoEstado, conta, quem, id);
  const c = exigirConfig();
  return naFila(conta, async () => {
    const projeto = projetos.abrir(caminhoEstado, conta, quem, id);
    const t = projeto.tarefas.find((x) => x.id === tarefaId && !x.removida);
    if (projeto.modelo || !t) throw erro('Essa tarefa não existe mais.', 404);
    const anual = !!t.aniv;
    if (!anual && t.grupo !== 'reuniao') throw erro('Só as reuniões, as visitas e os aniversários vão para a agenda.');
    if (!t.prazo) throw erro('Coloque a data primeiro.');
    if (!anual && t.repete) throw erro('Reunião que se repete ainda não vai para a agenda.');
    const doc = ler(caminhoEstado, conta);
    if (!doc) throw erro('O Google Agenda ainda não foi conectado. Peça a um admin.', 409);
    if (doc.erro) throw reconectar();
    if (!doc.calendario) throw erro('Falta escolher em qual agenda as reuniões entram. Peça a um admin.', 409);
    const k = chave(id, tarefaId);
    if (doc.eventos[k]) {
      if (doc.eventos[k].sair) { delete doc.eventos[k].sair; gravar(caminhoEstado, doc); }
      return { url: doc.eventos[k].url || '' };
    }
    if (Object.keys(doc.eventos).length >= LIMITE_EVENTOS) throw erro('Reuniões demais na agenda.');
    const cal = doc.calendario.id, marca = { private: { renderia: equipe.idConta(conta) } };
    let base = daTarefa(t), ev = null;
    // o evento já pode estar lá (criado à mão ou pelo Monday): no mesmo dia e com o mesmo nome, liga nele em vez de criar outro
    const q = new URLSearchParams({ timeMin: t.prazo + 'T00:00:00-03:00', timeMax: diaSeguinte(t.prazo) + 'T00:00:00-03:00', singleEvents: 'true', maxResults: '250' });
    const noDia = await api(c, caminhoEstado, doc, 'GET', `${eventos(cal)}?${q}`);
    const nomes = [t.nome, titulo(t.nome, projeto.nome)].map((x) => x.trim().toLocaleLowerCase('pt-BR'));
    const ocupados = new Set(Object.values(doc.eventos).map((l) => l.ev));
    const dono = (x) => ((x.extendedProperties || {}).private || {}).renderia || marca.private.renderia; // sem marca, ou marcado por este escritório
    const achado = (noDia.items || []).find((x) => x.status !== 'cancelled' && (anual || !x.recurringEventId) && x.start && !ocupados.has(x.recurringEventId || x.id) && dono(x) === marca.private.renderia && nomes.includes(String(x.summary || '').trim().toLocaleLowerCase('pt-BR')) && doEvento(x, projeto.nome, t.nome).dia === t.prazo);
    if (achado && anual) {
      // já repetindo lá: liga na série inteira. Solto: passa a repetir.
      ev = achado.recurringEventId
        ? await api(c, caminhoEstado, doc, 'PATCH', umEvento(cal, achado.recurringEventId), { extendedProperties: marca })
        : await api(c, caminhoEstado, doc, 'PATCH', umEvento(cal, achado.id), { ...corpoDoEvento(base, projeto.nome, true), extendedProperties: marca });
    } else if (achado) {
      const la = doEvento(achado, projeto.nome, t.nome);
      // o horário escrito na tarefa manda; tarefa sem horário pega o do evento
      if (t.hora && !mesmoQuando(base, la)) ev = await api(c, caminhoEstado, doc, 'PATCH', umEvento(cal, achado.id), { ...corpoDoEvento(base, projeto.nome), extendedProperties: marca });
      else { ev = await api(c, caminhoEstado, doc, 'PATCH', umEvento(cal, achado.id), { extendedProperties: marca }); base = { ...la, nome: t.nome }; }
    } else {
      const corpo = corpoDoEvento(base, projeto.nome, anual);
      ev = await api(c, caminhoEstado, doc, 'POST', eventos(cal), { ...corpo, extendedProperties: marca });
    }
    const agora = ler(caminhoEstado, conta);
    agora.eventos[k] = { projeto: id, tarefa: tarefaId, cal, ev: ev.id, url: ev.htmlLink || '', base, proj: projeto.nome, ...(anual ? { anual: true } : {}) };
    gravar(caminhoEstado, agora);
    if (achado && !anual) {
      const campos = camposDaTarefa(t, base);
      if (Object.keys(campos).length) projetos.mudarPeloServidor(caminhoEstado, conta, id, tarefaId, campos, 'Google Agenda');
    }
    return { url: ev.htmlLink || '', jaEstava: !!achado };
  });
}

function tirar(caminhoEstado, conta, tokens, id, tarefaId) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.abrir(caminhoEstado, conta, quem, id);
  const c = exigirConfig();
  return naFila(conta, async () => {
    const doc = ler(caminhoEstado, conta), l = doc && doc.eventos[chave(id, tarefaId)];
    if (!l) return {};
    if (doc.erro) throw reconectar();
    try { await api(c, caminhoEstado, doc, 'DELETE', umEvento(l.cal, l.ev)); } catch (e) { if (!sumiu(e)) throw e; }
    const agora = ler(caminhoEstado, conta);
    delete agora.eventos[chave(id, tarefaId)];
    gravar(caminhoEstado, agora);
    return {};
  });
}

// O projeto foi arquivado: o que repete todo ano sai da agenda. Se o Google não responder agora, a conferência tenta de novo.
function arquivado(caminhoEstado, conta, tokens, id) {
  const quem = projetos.quemEsta(caminhoEstado, conta, tokens);
  projetos.abrir(caminhoEstado, conta, quem, id);
  const c = config();
  if (!c) return { tirados: 0 };
  return naFila(conta, async () => {
    const doc = ler(caminhoEstado, conta);
    const saem = doc ? Object.entries(doc.eventos).filter(([, l]) => l.projeto === id && l.anual && !l.sair) : [];
    if (!saem.length) return { tirados: 0 };
    saem.forEach(([, l]) => { l.sair = true; });
    gravar(caminhoEstado, doc);
    for (const [k, l] of saem) {
      if (doc.erro) break;
      try {
        try { await api(c, caminhoEstado, doc, 'DELETE', umEvento(l.cal, l.ev)); } catch (e) { if (!sumiu(e)) throw e; }
        const agora = ler(caminhoEstado, conta);
        delete agora.eventos[k];
        gravar(caminhoEstado, agora);
      } catch (e) { console.error('Agenda: um aniversário sai na próxima conferência.', e.message); }
    }
    return { tirados: saem.length };
  });
}

// ---------------- a conferência: o que mudou de cada lado
function conferir(caminhoEstado, conta) {
  return naFila(conta, async () => {
    const c = config(), doc = c && ler(caminhoEstado, conta);
    if (!doc || doc.erro || !Object.keys(doc.eventos).length) return;
    const desde = { ...(doc.desde || {}) }, mudaram = new Map(), comecou = new Date(Date.now() - 120000).toISOString();
    const listadas = [];
    for (const cal of new Set(Object.values(doc.eventos).map((l) => l.cal))) {
      try {
        let pagina = '', min = desde[cal] || '';
        do {
          const q = new URLSearchParams({ privateExtendedProperty: 'renderia=' + equipe.idConta(conta), showDeleted: 'true', maxResults: '2500', ...(min ? { updatedMin: min } : {}), ...(pagina ? { pageToken: pagina } : {}) });
          let j;
          try { j = await api(c, caminhoEstado, doc, 'GET', `${eventos(cal)}?${q}`); }
          catch (e) { if (min && e.extra && e.extra.google === 410) { min = ''; pagina = ''; continue; } throw e; }
          (j.items || []).forEach((ev) => mudaram.set(ev.id, ev));
          pagina = j.nextPageToken || '';
          if (!pagina) break;
        } while (true);
        listadas.push(cal);
      } catch (e) {
        if (e.extra && e.extra.reconectar) return;
        console.error('Agenda: não consegui ler as mudanças do Google.', e.message);
      }
    }
    // um evento apagado pode vir do Google sem a marca, e aí não aparece na lista acima: de hora em hora, olha um por um os que ainda vão acontecer
    let varrido = doc.varrido || 0;
    if (Date.now() - varrido > 3600000) {
      varrido = Date.now();
      const desdeQuando = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      for (const l of Object.values(doc.eventos).filter((x) => listadas.includes(x.cal) && !mudaram.has(x.ev) && (x.anual || x.base.dia >= desdeQuando)).slice(0, 400)) {
        try { mudaram.set(l.ev, await api(c, caminhoEstado, doc, 'GET', umEvento(l.cal, l.ev))); }
        catch (e) {
          if (e.extra && e.extra.reconectar) return;
          if (sumiu(e)) mudaram.set(l.ev, { id: l.ev, status: 'cancelled' });
        }
      }
    }
    const novos = { ...doc.eventos };
    let tudoCerto = true;
    for (const [k, l] of Object.entries(doc.eventos)) {
      if (!listadas.includes(l.cal)) { tudoCerto = false; continue; }
      try {
        let projeto = projetos.lerParaAgenda(caminhoEstado, conta, l.projeto);
        if (!projeto && !l.sair) { delete novos[k]; continue; } // projeto excluído: os eventos ficam na agenda
        let t = projeto && projeto.tarefas.find((x) => x.id === l.tarefa);
        if (l.sair || !t || t.removida || !t.prazo) {
          try { await api(c, caminhoEstado, doc, 'DELETE', umEvento(l.cal, l.ev)); } catch (e) { if (!sumiu(e)) throw e; }
          delete novos[k]; continue;
        }
        const ev = mudaram.get(l.ev);
        if (ev && ev.status === 'cancelled') { delete novos[k]; continue; } // apagado no Google: a tarefa fica
        if (l.anual) {
          const R = daTarefa(t), B = l.base, la = ev && ev.start ? doEvento(ev, l.proj, B.nome).dia : '';
          let fica = B;
          if (R.nome !== B.nome || !mesmoAniversario(R.dia, B.dia) || projeto.nome !== l.proj) {
            try { await api(c, caminhoEstado, doc, 'PATCH', umEvento(l.cal, l.ev), corpoDoEvento(R, projeto.nome, true)); }
            catch (e) { if (!sumiu(e)) throw e; delete novos[k]; continue; }
            fica = R;
          } else if (la && !mesmoAniversario(la, B.dia)) {
            projeto = projetos.lerParaAgenda(caminhoEstado, conta, l.projeto);
            t = projeto && projeto.tarefas.find((x) => x.id === l.tarefa);
            if (!t || !igual(daTarefa(t), R)) { tudoCerto = false; continue; }
            const dia = proximoAniversario(la);
            projetos.mudarPeloServidor(caminhoEstado, conta, l.projeto, l.tarefa, { prazo: dia, ...(t.ancora ? { ancora: t.ancora.slice(0, 4) + la.slice(4) } : {}) }, 'Google Agenda');
            fica = { ...R, dia };
          }
          novos[k] = { ...l, base: fica, proj: projeto.nome };
          continue;
        }
        const R = daTarefa(t), B = l.base, G = ev ? doEvento(ev, l.proj, B.nome) : B;
        const fica = { nome: R.nome !== B.nome ? R.nome : G.nome, ...(({ dia, de, ate }) => ({ dia, de, ate }))(!mesmoQuando(R, B) ? R : G) };
        if (!igual(fica, G) || projeto.nome !== l.proj) {
          try { await api(c, caminhoEstado, doc, 'PATCH', umEvento(l.cal, l.ev), corpoDoEvento(fica, projeto.nome)); }
          catch (e) { if (!sumiu(e)) throw e; delete novos[k]; continue; }
        }
        if (!igual(fica, R)) {
          // entre ler e agora houve espera: se alguém mexeu na tarefa nesse meio tempo, fica para a próxima conferência
          projeto = projetos.lerParaAgenda(caminhoEstado, conta, l.projeto);
          t = projeto && projeto.tarefas.find((x) => x.id === l.tarefa);
          if (!t || !igual(daTarefa(t), R)) { tudoCerto = false; continue; }
          projetos.mudarPeloServidor(caminhoEstado, conta, l.projeto, l.tarefa, camposDaTarefa(t, fica), 'Google Agenda');
        }
        novos[k] = { ...l, base: fica, proj: projeto.nome };
      } catch (e) {
        tudoCerto = false;
        if (e.extra && e.extra.reconectar) return;
        console.error('Agenda: uma reunião ficou para a próxima conferência.', e.message);
      }
    }
    const agora = ler(caminhoEstado, conta);
    if (!agora || agora.erro) return;
    if (tudoCerto) listadas.forEach((cal) => { desde[cal] = comecou; });
    gravar(caminhoEstado, { ...agora, eventos: novos, desde, varrido });
  });
}

// mudou alguma coisa nas tarefas: confere logo, sem esperar o minuto
const CUTUCADAS = new Map();
function cutucar(caminhoEstado, conta) {
  if (!config() || !fs.existsSync(arquivo(caminhoEstado, conta))) return;
  const k = equipe.idConta(conta);
  if (CUTUCADAS.has(k)) return;
  const t = setTimeout(() => { CUTUCADAS.delete(k); conferir(caminhoEstado, conta).catch((e) => console.error('Agenda:', e.message)); }, 1500);
  if (t.unref) t.unref();
  CUTUCADAS.set(k, t);
}
let relogio = null, rodando = false;
function iniciar(caminhoEstado, cadaMs = 60000) {
  if (relogio || !config()) return;
  relogio = setInterval(async () => {
    if (rodando) return;
    rodando = true;
    try {
      const dir = pasta(caminhoEstado);
      for (const n of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')) : []) {
        let conta = '';
        try { conta = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')).conta; } catch (e) { continue; }
        if (conta) await conferir(caminhoEstado, conta).catch((e) => console.error('Agenda:', e.message));
      }
    } finally { rodando = false; }
  }, cadaMs);
  relogio.unref();
}

// Um compromisso solto (a apresentação de uma proposta): cria o evento, ou muda o que já tinha criado. Não acompanha o que
// for mexido no Google depois.
function avulso(caminhoEstado, conta, { titulo: nome, dia, de, anterior }) {
  const c = exigirConfig();
  return naFila(conta, async () => {
    const doc = ler(caminhoEstado, conta);
    if (!doc) throw erro('O Google Agenda ainda não foi conectado. Um admin conecta nas Tarefas.', 409);
    if (doc.erro) throw reconectar();
    if (!doc.calendario) throw erro('Falta escolher em qual agenda as reuniões entram.', 409);
    const hora = (hm) => ({ dateTime: `${dia}T${hm}:00`, timeZone: FUSO, date: null });
    const corpo = { summary: nome, start: hora(de), end: hora(maisUmaHora(de)) };
    let ev = null;
    if (anterior && anterior.cal === doc.calendario.id) {
      try { ev = await api(c, caminhoEstado, doc, 'PATCH', umEvento(anterior.cal, anterior.ev), { ...corpo, status: 'confirmed' }); }
      catch (e) { if (!sumiu(e)) throw e; }
    }
    if (!ev) ev = await api(c, caminhoEstado, doc, 'POST', eventos(doc.calendario.id), corpo);
    return { ev: ev.id, cal: doc.calendario.id, url: ev.htmlLink || '' };
  });
}

module.exports = { avulso, config, conectar, voltouDoGoogle, confirmar, daConta, escolher, desligar, doProjeto, lancar, tirar, arquivado, conferir, cutucar, iniciar, apagarConta: esquecer };
