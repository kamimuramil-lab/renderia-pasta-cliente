// As reuniões no Google Agenda (lib/projetos-agenda.js), contra um Google de mentira: conectar, lançar, o vai e volta e o que não pode acontecer.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subirGoogle } = require('./utilitarios_google_falso');
const ok = (m) => console.log('OK -', m);

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-'));
process.env.DADOS_DIR = DIR;
process.env.RENDERIA_SEGREDO_SERVIDORES = 'segredo-so-de-teste';
const ESTADO = path.join(DIR, 'dados-galerias.json');
fs.writeFileSync(ESTADO, JSON.stringify({ galerias: [] }));
const equipe = require('../lib/equipe');
const projetos = require('../lib/projetos');
const agenda = require('../lib/projetos-agenda');

const CONTA = 'escritorio';
const amanha = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const D1 = amanha(5), D2 = amanha(6), D3 = amanha(7);

(async () => {
  const g = await subirGoogle();
  try {
    const eq = equipe.iniciar(ESTADO, CONTA, { nome: 'Ana', senha: 'senha-de-teste' });
    const admin = { pessoa: eq.token, admin: eq.tokenAdmin };
    const PJ = 'pj_casateste1';
    projetos.criar(ESTADO, CONTA, admin, { id: PJ, nome: 'CASA TESTE', tarefas: [
      { id: 't_reu1', nome: 'Reunião de briefing', grupo: 'reuniao', prazo: D1, hora: { de: '14:00', ate: '15:30' } },
      { id: 't_reu2', nome: 'Visita à loja', grupo: 'reuniao', prazo: D2 },
      { id: 't_reu3', nome: 'Apresentação', grupo: 'reuniao', prazo: D3, hora: { de: '09:00', ate: '' } },
      { id: 't_semdata', nome: 'Sem data', grupo: 'reuniao' },
      { id: 't_avulsa', nome: 'Comprar café', grupo: 'avulsa', prazo: D1 },
      { id: 't_monday', nome: 'Entrega final', grupo: 'reuniao', prazo: D2 }
    ] });
    const base = [ESTADO, CONTA, admin];
    const tarefa = (id) => projetos.lerParaAgenda(ESTADO, CONTA, PJ).tarefas.find((t) => t.id === id);
    const mudar = (id, campos) => projetos.mudar(...base, PJ, { operacoes: [{ op: 'tarefa.mudar', id, campos }] });
    const conferir = () => agenda.conferir(ESTADO, CONTA);
    const doc = () => JSON.parse(fs.readFileSync(path.join(DIR, 'agendas-google', equipe.idConta(CONTA) + '.json'), 'utf8'));
    const mexerNoDoc = (f) => { const d = doc(); f(d); fs.writeFileSync(path.join(DIR, 'agendas-google', equipe.idConta(CONTA) + '.json'), JSON.stringify(d)); };

    // ---- desligada: sem as chaves do Google a função não existe
    delete process.env.GOOGLE_AGENDA_CLIENT_ID; delete process.env.GOOGLE_AGENDA_CLIENT_SECRET;
    assert.deepStrictEqual(agenda.doProjeto(...base, PJ), { agenda: { disponivel: false } });
    assert.throws(() => agenda.conectar(...base), /ainda não está ativada/);
    ok('sem as chaves do Google, nada aparece e nada conecta');

    Object.assign(process.env, { GOOGLE_AGENDA_CLIENT_ID: 'cliente-de-teste', GOOGLE_AGENDA_CLIENT_SECRET: 'chave-de-teste', RENDERIA_AGENDA_GOOGLE_URL_BASE: g.url, GOOGLE_AGENDA_SITE: 'http://127.0.0.1:1' });

    // ---- conectar
    const bia = { id: equipe.salvarPessoa(ESTADO, CONTA, admin, '', { nome: 'Bia', pin: '1234' }) };
    const sessaoBia = { pessoa: equipe.entrar(ESTADO, CONTA, { pessoaId: bia.id, pin: '1234' }).token };
    assert.throws(() => agenda.conectar(ESTADO, CONTA, sessaoBia), /admin/i);
    const stateDe = () => new URL(agenda.conectar(...base).url).searchParams.get('state');
    await assert.rejects(agenda.voltouDoGoogle({ state: 'inventado', code: 'codigo-bom' }), /venceu/);
    await assert.rejects(agenda.voltouDoGoogle({ state: stateDe(), error: 'access_denied' }), /cancelada/);
    g.estado.semAgenda = true;
    await assert.rejects(agenda.voltouDoGoogle({ state: stateDe(), code: 'codigo-bom' }), /Faltou permitir/);
    g.estado.semAgenda = false;
    const state = stateDe();
    const volta = await agenda.voltouDoGoogle({ state, code: 'codigo-bom' });
    assert.strictEqual(volta.email, 'escritorio@exemplo.com');
    assert.strictEqual(volta.escritorio, CONTA);
    assert.ok(!fs.existsSync(path.join(DIR, 'agendas-google')), 'nada pode ser guardado antes do clique de confirmação');
    await assert.rejects(agenda.voltouDoGoogle({ state, code: 'codigo-bom' }), /venceu/);
    await agenda.confirmar(ESTADO, volta.confirmacao);
    assert.throws(() => agenda.confirmar(ESTADO, volta.confirmacao), /venceu/);
    assert.ok(!JSON.stringify(doc()).includes('REFRESH-DO-GOOGLE'), 'o acesso ao Google tem de ficar cifrado');
    ok('conectar: só admin, link de uso único, confirmação antes de guardar, acesso cifrado');

    await assert.rejects(agenda.lancar(...base, PJ, 't_reu1'), /escolher em qual agenda/);
    const c = await agenda.daConta(...base);
    assert.deepStrictEqual(c.agendas.map((a) => a.nome), ['Minha agenda', 'Agenda do time']);
    await assert.rejects(agenda.daConta(ESTADO, CONTA, sessaoBia), /admin/i);
    await assert.rejects(agenda.escolher(ESTADO, CONTA, sessaoBia, 'time@exemplo.com'), /admin/i);
    await assert.rejects(agenda.escolher(...base, 'de-outra-pessoa@exemplo.com'), /não está entre/);
    await agenda.escolher(...base, 'time@exemplo.com');
    ok('escolher a agenda: só admin, e só entre as que a conta pode editar');

    // ---- lançar
    await assert.rejects(agenda.lancar(...base, PJ, 't_avulsa'), /Só as reuniões, as visitas e os aniversários/);
    await assert.rejects(agenda.lancar(...base, PJ, 't_semdata'), /Coloque a data primeiro/);
    await assert.rejects(agenda.lancar(...base, PJ, 't_naoexiste'), /não existe/);
    let r = await agenda.lancar(ESTADO, CONTA, sessaoBia, PJ, 't_reu1').catch((e) => e);
    if (r instanceof Error) { assert.ok(r.status === 403 || r.status === 404, r.message); r = await agenda.lancar(...base, PJ, 't_reu1'); }
    assert.strictEqual(g.lista().length, 1);
    let ev1 = g.lista()[0];
    assert.strictEqual(ev1.summary, 'Reunião de briefing - CASA TESTE');
    assert.deepStrictEqual([ev1.start.dateTime, ev1.end.dateTime], [`${D1}T14:00:00-03:00`, `${D1}T15:30:00-03:00`]);
    assert.ok(r.url.startsWith('https://calendar.google.com/'));
    await agenda.lancar(...base, PJ, 't_reu1');
    assert.strictEqual(g.lista().length, 1, 'clicar duas vezes não cria dois eventos');
    await Promise.all([agenda.lancar(...base, PJ, 't_reu2'), agenda.lancar(...base, PJ, 't_reu2')]);
    const ev2 = g.lista().find((e) => e.summary.startsWith('Visita'));
    assert.strictEqual(g.lista().length, 2, 'dois cliques ao mesmo tempo também não');
    assert.deepStrictEqual([ev2.start.date, ev2.end.date], [D2, D3], 'sem horário vira evento de dia inteiro');
    await agenda.lancar(...base, PJ, 't_reu3');
    const ev3 = g.lista().find((e) => e.summary.startsWith('Apresentação'));
    assert.strictEqual(ev3.end.dateTime, `${D3}T10:00:00-03:00`, 'sem hora de fim vai com 1 hora');
    assert.deepStrictEqual(Object.keys(agenda.doProjeto(...base, PJ).agenda.tarefas).sort(), ['t_reu1', 't_reu2', 't_reu3']);
    ok('lançar: com horário, dia inteiro, sem hora de fim, sem duplicar');

    // ---- conferir sem nada mudado não mexe em nada
    let rev = projetos.lerParaAgenda(ESTADO, CONTA, PJ).rev;
    await conferir(); await conferir();
    assert.strictEqual(projetos.lerParaAgenda(ESTADO, CONTA, PJ).rev, rev);
    assert.strictEqual(tarefa('t_reu3').hora.ate, '', 'a hora de fim em branco continua em branco');
    ok('sem mudança de nenhum lado, nada é regravado');

    // ---- RENDERIA -> Google
    mudar('t_reu1', { prazo: D2, hora: { de: '16:00', ate: '17:00' } });
    await conferir();
    ev1 = g.lista().find((e) => e.id === ev1.id);
    assert.deepStrictEqual([ev1.start.dateTime, ev1.end.dateTime], [`${D2}T16:00:00-03:00`, `${D2}T17:00:00-03:00`]);
    mudar('t_reu1', { nome: 'Reunião de conceito' });
    await conferir();
    assert.strictEqual(g.lista().find((e) => e.id === ev1.id).summary, 'Reunião de conceito - CASA TESTE');
    mudar('t_reu1', { hora: null });
    await conferir();
    assert.strictEqual(g.lista().find((e) => e.id === ev1.id).start.date, D2);
    assert.ok(!g.lista().find((e) => e.id === ev1.id).start.dateTime);
    ok('mudou no RENDERIA (dia, hora, nome, tirar a hora): muda na agenda');

    // ---- Google -> RENDERIA
    g.editar(ev1.id, { start: { dateTime: `${D3}T13:00:00Z` }, end: { dateTime: `${D3}T14:15:00Z` } }); // 10:00 às 11:15 em São Paulo
    await conferir();
    assert.deepStrictEqual([tarefa('t_reu1').prazo, tarefa('t_reu1').hora], [D3, { de: '10:00', ate: '11:15' }]);
    g.editar(ev1.id, { summary: 'Reunião de materiais - CASA TESTE' });
    await conferir();
    assert.strictEqual(tarefa('t_reu1').nome, 'Reunião de materiais');
    g.editar(ev2.id, { start: { date: D1 }, end: { date: D2 } });
    await conferir();
    assert.deepStrictEqual([tarefa('t_reu2').prazo, tarefa('t_reu2').hora], [D1, null]);
    ok('mudou no Google (dia, hora em outro fuso, nome, dia inteiro): muda na tarefa');

    // ---- os dois mudaram
    mudar('t_reu1', { hora: { de: '08:00', ate: '09:00' } });
    g.editar(ev1.id, { start: { dateTime: `${D3}T18:00:00-03:00` }, end: { dateTime: `${D3}T19:00:00-03:00` } });
    await conferir();
    assert.deepStrictEqual(tarefa('t_reu1').hora, { de: '08:00', ate: '09:00' });
    assert.strictEqual(g.lista().find((e) => e.id === ev1.id).start.dateTime, `${D3}T08:00:00-03:00`);
    mudar('t_reu1', { nome: 'Reunião final' });
    g.editar(ev1.id, { start: { dateTime: `${D3}T11:00:00-03:00` }, end: { dateTime: `${D3}T12:00:00-03:00` } });
    await conferir();
    assert.deepStrictEqual([tarefa('t_reu1').nome, tarefa('t_reu1').hora], ['Reunião final', { de: '11:00', ate: '12:00' }]);
    assert.strictEqual(g.lista().find((e) => e.id === ev1.id).summary, 'Reunião final - CASA TESTE');
    ok('os dois mudaram: a mesma coisa vale o RENDERIA; coisas diferentes, ficam as duas');

    // ---- nome do projeto
    projetos.mudar(...base, PJ, { operacoes: [{ op: 'projeto.mudar', campos: { nome: 'CASA NOVA' } }] });
    await conferir();
    assert.strictEqual(g.lista().find((e) => e.id === ev1.id).summary, 'Reunião final - CASA NOVA');
    assert.strictEqual(tarefa('t_reu1').nome, 'Reunião final');
    ok('trocou o nome do projeto: o título do evento acompanha');

    // ---- apagar de um lado e do outro
    g.apagar(ev3.id);
    await conferir();
    assert.ok(tarefa('t_reu3') && !tarefa('t_reu3').removida, 'apagar no Google nunca apaga a tarefa');
    assert.ok(!('t_reu3' in agenda.doProjeto(...base, PJ).agenda.tarefas), 'o botão de lançar volta');
    await agenda.lancar(...base, PJ, 't_reu3');
    const ev3b = g.lista().find((e) => e.summary.startsWith('Apresentação'));
    g.estado.apagadoSemMarca = true;
    g.apagar(ev3b.id);
    g.estado.apagadoSemMarca = false;
    mexerNoDoc((d) => { d.varrido = 0; });
    await conferir();
    assert.ok(!('t_reu3' in agenda.doProjeto(...base, PJ).agenda.tarefas), 'mesmo quando o Google devolve o apagado sem a marca');
    ok('apagou o evento no Google: a tarefa fica e o botão volta');

    mudar('t_reu2', { prazo: '' });
    await conferir();
    assert.ok(!g.lista().some((e) => e.id === ev2.id), 'tarefa sem data sai da agenda');
    projetos.mudar(...base, PJ, { operacoes: [{ op: 'tarefa.excluir', id: 't_reu1' }] });
    await conferir();
    assert.ok(!g.lista().some((e) => e.id === ev1.id), 'tarefa excluída sai da agenda');
    assert.deepStrictEqual(doc().eventos, {});
    ok('tirou a data ou excluiu a tarefa: o evento sai da agenda');

    // ---- o evento que já existia (criado pelo Monday ou à mão)
    const velho = g.criar({ summary: 'entrega final - CASA NOVA', start: { dateTime: `${D2}T15:00:00-03:00` }, end: { dateTime: `${D2}T16:00:00-03:00` } });
    const alheio = g.criar({ summary: 'Dentista', start: { dateTime: `${D2}T09:00:00-03:00` }, end: { dateTime: `${D2}T10:00:00-03:00` } });
    r = await agenda.lancar(...base, PJ, 't_monday');
    assert.strictEqual(r.jaEstava, true);
    assert.strictEqual(g.lista().length, 2, 'não criou outro');
    assert.deepStrictEqual(tarefa('t_monday').hora, { de: '15:00', ate: '16:00' }, 'a tarefa sem horário pegou o do evento');
    ok('evento que já existia com o mesmo nome e dia: liga nele e traz o horário');

    const antesAlheio = JSON.stringify(alheio);
    g.editar(velho.id, { start: { dateTime: `${D2}T15:30:00-03:00` }, end: { dateTime: `${D2}T16:30:00-03:00` } });
    await conferir();
    assert.deepStrictEqual(tarefa('t_monday').hora, { de: '15:30', ate: '16:30' });
    assert.strictEqual(JSON.stringify(g.eventos.get('time@exemplo.com').get(alheio.id)), antesAlheio);
    assert.ok(!projetos.lerParaAgenda(ESTADO, CONTA, PJ).tarefas.some((t) => t.nome === 'Dentista'));
    ok('evento que não foi lançado por aqui não é mexido nem vira tarefa');

    // ---- Google fora do ar: nada se perde
    mudar('t_monday', { hora: { de: '17:00', ate: '18:00' } });
    g.estado.foraDoAr = true;
    const errar = console.error; console.error = () => {};
    try { await conferir(); } finally { console.error = errar; }
    assert.deepStrictEqual(tarefa('t_monday').hora, { de: '17:00', ate: '18:00' });
    assert.strictEqual(Object.keys(doc().eventos).length, 1);
    g.estado.foraDoAr = false;
    await conferir();
    assert.strictEqual(g.lista().find((e) => e.id === velho.id).start.dateTime, `${D2}T17:00:00-03:00`);
    ok('Google fora do ar: a mudança espera e vai na conferência seguinte');

    // ---- tirar da agenda pelo botão
    await agenda.tirar(...base, PJ, 't_monday');
    assert.ok(!g.lista().some((e) => e.id === velho.id));
    assert.ok(tarefa('t_monday'));
    ok('tirar da agenda: sai o evento, fica a tarefa');

    // ---- um compromisso solto (a apresentação de uma proposta)
    const pedido = { titulo: 'Apresentação - CASA NOVA', dia: D1, de: '23:30' };
    const um = await agenda.avulso(ESTADO, CONTA, pedido);
    const criado = g.lista().find((e) => e.id === um.ev);
    assert.deepStrictEqual([criado.summary, criado.start.dateTime, criado.end.dateTime], ['Apresentação - CASA NOVA', `${D1}T23:30:00-03:00`, `${D1}T23:59:00-03:00`], 'uma hora, sem passar da meia-noite');
    const total = g.lista().length;
    const dois = await agenda.avulso(ESTADO, CONTA, { ...pedido, dia: D2, de: '10:00', anterior: um });
    assert.ok(dois.ev === um.ev && g.lista().length === total && g.lista().find((e) => e.id === um.ev).start.dateTime.startsWith(`${D2}T10:00`), 'mudar a data muda o mesmo evento');
    g.eventos.get(um.cal).delete(um.ev);
    const tres = await agenda.avulso(ESTADO, CONTA, { ...pedido, anterior: um });
    assert.ok(tres.ev !== um.ev && g.lista().some((e) => e.id === tres.ev), 'apagado no Google: cria de novo');
    g.eventos.get(tres.cal).delete(tres.ev); // não entra nas contas do resto do teste
    ok('a apresentação da proposta vai para a agenda, muda e volta se for apagada');

    // os três passos da rota: ler a proposta, falar com o Google e anotar nela
    const propostas = require('../lib/propostas');
    const idProp = propostas.mudar(...base, { op: 'prop.nova', dados: { nome: 'Cliente Inventada' } }).proposta;
    assert.throws(() => propostas.paraAgenda(...base, idProp), /Marque o dia/);
    propostas.mudar(...base, { op: 'prop.mudar', dados: { id: idProp, reuniao: `${D1}T14:00`, status: 'agendada' } });
    const antesDeIr = propostas.paraAgenda(...base, idProp);
    assert.deepStrictEqual([antesDeIr.titulo, antesDeIr.dia, antesDeIr.de, antesDeIr.anterior], ['Apresentação - Cliente Inventada', D1, '14:00', null]);
    const posto = await agenda.avulso(ESTADO, CONTA, antesDeIr);
    const naTela = propostas.anotarAgenda(...base, idProp, { ...posto, quando: antesDeIr.quando });
    assert.strictEqual(naTela.propostas.find((x) => x.id === idProp).agenda.quando, `${D1}T14:00`);
    assert.strictEqual(propostas.paraAgenda(...base, idProp).anterior.ev, posto.ev, 'o próximo envio muda o mesmo evento');
    g.eventos.get(posto.cal).delete(posto.ev);

    // ---- excluir o projeto deixa os eventos
    await agenda.lancar(...base, PJ, 't_monday');
    projetos.excluir(...base, PJ, 'CASA NOVA');
    await conferir();
    assert.strictEqual(g.lista().filter((e) => e.summary.includes('CASA NOVA')).length, 1);
    assert.deepStrictEqual(doc().eventos, {});
    projetos.restaurar(...base, PJ);
    ok('projeto excluído: os eventos continuam na agenda, só a ligação acaba');

    await agenda.lancar(...base, PJ, 't_monday');
    assert.strictEqual(g.lista().filter((e) => e.summary.includes('CASA NOVA')).length, 1, 'relançar acha o próprio evento de antes');
    ok('relançar depois de perder a ligação não duplica o evento');

    // ---- aniversário: todo ano, e sai quando o projeto é arquivado
    const ano = new Date().getFullYear() + 1, DIA = ano + '-06-10';
    projetos.mudar(...base, PJ, { operacoes: [{ op: 'tarefa.criar', id: 't_aniv', campos: { nome: 'Aniversário de Fulano', grupo: 'cx', prazo: DIA, repete: 'ano', ancora: '1990-06-10', aniv: { nome: 'Fulano', quem: 'Cliente' } } }] });
    await agenda.lancar(...base, PJ, 't_aniv');
    let an = g.lista().find((e) => e.summary.startsWith('Aniversário'));
    assert.strictEqual(an.summary, 'Aniversário de Fulano - CASA NOVA');
    assert.deepStrictEqual([an.start.date, an.recurrence], [DIA, ['RRULE:FREQ=YEARLY']]);
    mudar('t_aniv', { prazo: (ano + 1) + '-06-10' });
    let antesDe = g.estado.pedidos.filter((p) => p.startsWith('PATCH')).length;
    await conferir();
    assert.strictEqual(g.estado.pedidos.filter((p) => p.startsWith('PATCH')).length, antesDe, 'passar para o ano seguinte não mexe na agenda');
    assert.strictEqual(tarefa('t_aniv').prazo, (ano + 1) + '-06-10', 'nem a agenda puxa a tarefa de volta');
    mudar('t_aniv', { prazo: ano + '-06-12' });
    await conferir();
    assert.deepStrictEqual([g.lista().find((e) => e.id === an.id).start.date, g.lista().find((e) => e.id === an.id).recurrence], [ano + '-06-12', ['RRULE:FREQ=YEARLY']]);
    g.editar(an.id, { start: { date: '2020-08-20' }, end: { date: '2020-08-21' } });
    await conferir();
    assert.strictEqual(tarefa('t_aniv').prazo.slice(4), '-08-20');
    assert.ok(tarefa('t_aniv').prazo >= new Date().toISOString().slice(0, 10), 'a tarefa fica no próximo aniversário, não no ano em que a série começa');
    assert.strictEqual(tarefa('t_aniv').ancora, '1990-08-20');
    ok('aniversário: entra todo ano, compara dia e mês, e muda dos dois lados');

    const soltas = g.lista().filter((e) => e.summary.includes('CASA NOVA') && !e.recurrence).length;
    assert.ok(soltas > 0);
    assert.deepStrictEqual(await agenda.arquivado(...base, PJ), { tirados: 1 });
    assert.ok(!g.lista().some((e) => e.id === an.id), 'o aniversário saiu da agenda');
    assert.strictEqual(g.lista().filter((e) => e.summary.includes('CASA NOVA') && !e.recurrence).length, soltas, 'as reuniões normais ficam');
    assert.ok(tarefa('t_aniv') && !tarefa('t_aniv').removida);
    assert.ok(!('t_aniv' in agenda.doProjeto(...base, PJ).agenda.tarefas));
    assert.deepStrictEqual(await agenda.arquivado(...base, PJ), { tirados: 0 });
    ok('arquivou o projeto: o que repete sai da agenda, o resto fica, a tarefa fica');

    await agenda.lancar(...base, PJ, 't_aniv');
    an = g.lista().find((e) => e.summary.startsWith('Aniversário'));
    g.estado.foraDoAr = true;
    const calar = console.error; console.error = () => {};
    try { assert.deepStrictEqual(await agenda.arquivado(...base, PJ), { tirados: 1 }); } finally { console.error = calar; }
    g.estado.foraDoAr = false;
    assert.ok(g.lista().some((e) => e.id === an.id));
    await conferir();
    assert.ok(!g.lista().some((e) => e.id === an.id), 'sai assim que o Google volta');
    assert.strictEqual(Object.values(doc().eventos).filter((l) => l.anual).length, 0);
    ok('arquivou com o Google fora do ar: sai na conferência seguinte');

    // aniversário que já existia na agenda, repetindo (os do Monday): liga na série
    const serie = g.criar({ summary: 'Aniversário de Fulano', start: { date: '2019-08-20' }, end: { date: '2019-08-21' }, recurrence: ['RRULE:FREQ=YEARLY'] });
    const ocorrencia = g.criar({ summary: 'Aniversário de Fulano', recurringEventId: serie.id, start: { date: tarefa('t_aniv').prazo }, end: { date: tarefa('t_aniv').prazo } });
    r = await agenda.lancar(...base, PJ, 't_aniv');
    assert.strictEqual(r.jaEstava, true);
    assert.strictEqual(Object.values(doc().eventos).find((l) => l.anual).ev, serie.id);
    await agenda.arquivado(...base, PJ);
    g.eventos.get('time@exemplo.com').delete(ocorrencia.id);
    ok('aniversário que já repetia na agenda: liga na série inteira, sem criar outro');

    // ---- acesso caiu
    g.estado.revogado = true;
    mexerNoDoc((d) => { d.refresh = 'estragado'; });
    agenda.apagarConta(ESTADO, 'outra-conta-qualquer'); // não pode mexer nesta
    assert.ok(doc().eventos);
    await conferir().catch(() => {});
    await agenda.daConta(...base);
    g.estado.revogado = false;
    ok('conta vizinha não é afetada');

    // ---- desconectar
    const v2 = await agenda.voltouDoGoogle({ state: stateDe(), code: 'codigo-bom' });
    await agenda.confirmar(ESTADO, v2.confirmacao);
    assert.strictEqual(doc().calendario.id, 'time@exemplo.com', 'reconectar a mesma conta mantém a agenda escolhida');
    assert.strictEqual(Object.keys(doc().eventos).length, 1, 'e as reuniões já lançadas');
    await agenda.desligar(...base);
    assert.ok(!fs.existsSync(path.join(DIR, 'agendas-google', equipe.idConta(CONTA) + '.json')));
    assert.ok(g.estado.revogados.includes('REFRESH-DO-GOOGLE-SIGILO'), 'desconectar retira o acesso no Google');
    assert.strictEqual(g.lista().filter((e) => e.summary.includes('CASA NOVA')).length, 1, 'os eventos ficam');
    ok('reconectar mantém tudo; desconectar apaga o acesso aqui e no Google e deixa os eventos');
  } finally { g.fechar(); }
})().then(() => { fs.rmSync(DIR, { recursive: true, force: true }); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
