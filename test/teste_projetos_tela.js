// TAREFAS do RENDERIA 3.0 (etapa 2): a conta entre a tela e o servidor (public/projetos/sincronia.js com lib/projetos.js, sem HTTP),
// o modelo do escritório e as fotos (só as da própria conta; a faxina não apaga o que está em uso).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const equipe = require('../lib/equipe');
const projetos = require('../lib/projetos');
const fotos = require('../lib/projetos-fotos');
const modelo = require('../lib/projetos-modelo');
const S = require('../public/projetos/sincronia');

const ok = (m) => console.log('OK  ' + m);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-projetos-tela-'));
const ESTADO = path.join(TMP, 'dados-galerias.json');

(async () => {
  const eq = equipe.iniciar(ESTADO, 'contaA', { nome: 'Ana Souza', senha: 'segredo1' });
  const tk = { pessoa: eq.token, admin: eq.tokenAdmin };
  const ana = equipe.ler(ESTADO, 'contaA').pessoas[0].id;

  let proximo = 1;
  const numeros = new Map();
  const ctx = { numero: (sid) => { if (!numeros.has(sid)) numeros.set(sid, proximo++); return numeros.get(sid); }, url: () => 'u', marcado: () => 'feito' };
  const registrar = (sid, n) => numeros.set(sid, n);
  const ler = (id) => projetos.ver(ESTADO, 'contaA', tk, id).projeto;

  const chave = fotos.novaChave('contaA', 'jpg'), chaveDoutro = fotos.novaChave('contaB', 'jpg');
  fotos.anotarEnvio(ESTADO, 'contaA', chave, Date.now() - 3 * fotos.CARENCIA);
  const chaveSolta = fotos.novaChave('contaA', 'jpg');
  fotos.anotarEnvio(ESTADO, 'contaA', chaveSolta, Date.now() - 3 * fotos.CARENCIA);
  const chaveNova = fotos.novaChave('contaA', 'jpg');
  fotos.anotarEnvio(ESTADO, 'contaA', chaveNova);

  // ---------- o projeto nasce como a tela manda ----------
  const item = (t, extra = {}) => ({ id: proximo++, t, marca: true, feito: false, imgs: [], ...extra });
  const tarefa = (nome, etapa, extra = {}) => ({
    id: proximo++, grupo: 'etapa', etapa, nome, resps: null, padrao: null, ini: '', prazo: '', di: null, df: null, sem: false, dur: 0, status: '', feita: false,
    repete: '', rep: null, ancora: '', hora: null, vezes: [], pontes: [], pred: [], tipo: {}, lag: {}, checklist: [], comentarios: [], anexos: [], removida: false, ...extra
  });
  const etapa = (i, nome) => ({ id: 'E' + i, ehEtapa: true, nome, bloco: 'Arquitetura', dur: 5, resps: null, prog: true, lag: 0, tipo: 'FS', apos: 'auto', fixo: '', comentarios: [], checklist: [] });
  const P = {
    nome: 'Casa Teste', inicio: '2026-12-14', uteis: true, arq: true, int: false, responsavel: ana, pessoas: [ana],
    etapas: [etapa(0, 'Conceitual'), etapa(1, 'Executivo')],
    tarefas: [tarefa('Briefing', 0, { checklist: [item('Visitar o terreno', { imgs: [{ k: chave, url: 'u' }] })] }), tarefa('Planta', 0), tarefa('Detalhes', 1)]
  };
  projetos.criar(ESTADO, 'contaA', tk, { id: 'pj_teste000001', ...S.paraCriar(P, registrar), responsavel: ana });
  let doc = ler('pj_teste000001');
  assert.deepStrictEqual(doc.tarefas.map((t) => [t.nome, t.ordem, t.doModelo]), [['Briefing', 0, true], ['Planta', 1, true], ['Detalhes', 0, true]]);
  assert.strictEqual(doc.tarefas[0].checklist[0].fotos[0].k, chave);
  assert.strictEqual(doc.tarefas[0].checklist[0].fotos[0].quem, '', 'foto do modelo não tem autor');
  ok('o projeto novo vai inteiro, com a ordem das tarefas e a foto do checklist');

  // ---------- ler e não mexer = nada para salvar ----------
  const abrir = () => { const p = S.deServidor(ler('pj_teste000001'), ctx); return { P: p, base: S.paraServidor(p, registrar) }; };
  const igualAoServidor = (a) => { S.ajustarOrdem(a.P); assert.deepStrictEqual(S.diferencas(a.base, S.paraServidor(a.P, registrar)), []); };
  let a = abrir();
  igualAoServidor(a);
  ok('abrir um projeto não gera nenhuma mudança');

  // ---------- cada coisa que a tela faz vira operação e volta igual ----------
  const salvar = (x) => {
    S.ajustarOrdem(x.P);
    const novo = S.paraServidor(x.P, registrar), ops = S.diferencas(x.base, novo);
    if (ops.length) projetos.mudar(ESTADO, 'contaA', tk, 'pj_teste000001', { operacoes: ops, rev: 0 });
    return ops;
  };
  const de = (nome) => a.P.tarefas.find((t) => t.nome === nome); // a lista vem pela ordem dentro de cada etapa
  const briefing = de('Briefing'), planta = de('Planta'), detalhes = de('Detalhes');
  planta.pred = [briefing.id]; planta.tipo = { [briefing.id]: 'SS' }; planta.lag = { [briefing.id]: 2 };
  briefing.status = 'andamento';
  briefing.checklist[0].feito = true;
  briefing.checklist.push(item('Medir'));
  briefing.comentarios.push({ id: proximo++, quem: ana, quando: new Date(), texto: 'oi', titulo: 'Lista', imgs: [{ k: chave }], itens: [item('um'), item('dois', { feito: true })] });
  a.P.etapas[0].comentarios.push({ id: proximo++, quem: ana, quando: new Date(), texto: 'da etapa', titulo: '', imgs: [], itens: [] });
  a.P.etapas[1].lag = 3; a.P.etapas[1].antes = { lag: 0, apos: 0, fixo: '', status: '' };
  detalhes.cliente = [{ de: '2026-12-14', ate: null }];
  const nova = tarefa('Maquete', 1); nova.checklist.push(item('render', { feito: true }));
  a.P.tarefas.push(nova);
  a.P.tarefas = [planta, ...a.P.tarefas.filter((t) => t !== planta)]; // arrastou "Planta" para cima
  const ops = salvar(a);
  assert.ok(ops.some((o) => o.op === 'tarefa.criar') && ops.some((o) => o.op === 'ligacao.por') && ops.some((o) => o.op === 'comentario.criar'));
  doc = ler('pj_teste000001');
  const d = (nome) => doc.tarefas.find((t) => t.nome === nome);
  assert.strictEqual(d('Briefing').status, 'andamento');
  assert.deepStrictEqual(d('Planta').ligacoes[d('Briefing').id], { tipo: 'SS', lag: 2 });
  assert.deepStrictEqual(d('Briefing').checklist.map((i) => [i.t, i.feito, i.por]), [['Visitar o terreno', true, ana], ['Medir', false, '']]);
  assert.deepStrictEqual(d('Briefing').comentarios[0].itens.map((i) => i.feito), [false, true]);
  assert.strictEqual(d('Briefing').comentarios[0].fotos[0].quem, ana);
  assert.strictEqual(doc.etapas[1].lag, 3);
  assert.strictEqual(doc.etapas[1].antes.apos, doc.etapas[0].id);
  assert.strictEqual(d('Detalhes').entregas[0].de, '2026-12-14');
  assert.ok(d('Planta').ordem < d('Briefing').ordem);
  ok('status, ligação, checklist, comentários, fotos, entrega, tarefa nova e ordem chegam ao servidor');

  let b = abrir();
  assert.deepStrictEqual(b.P.tarefas.filter((t) => t.etapa === 0).map((t) => t.nome), ['Planta', 'Briefing']);
  assert.deepStrictEqual(b.P.tarefas.find((t) => t.nome === 'Planta').pred, [briefing.id], 'o número da tarefa continua o mesmo depois de recarregar');
  igualAoServidor(b);
  ok('recarregar mostra o mesmo e não manda nada de volta');

  // ---------- desfazer: excluir, inverter ligação, apagar item e comentário ----------
  const x = (nome) => b.P.tarefas.find((t) => t.nome === nome);
  x('Planta').pred = []; x('Planta').tipo = {}; x('Planta').lag = {};
  x('Briefing').pred = [x('Planta').id]; x('Briefing').tipo = { [x('Planta').id]: 'FS' }; x('Briefing').lag = { [x('Planta').id]: 0 };
  x('Briefing').checklist.splice(1, 1);
  x('Briefing').comentarios.splice(0, 1);
  x('Detalhes').removida = true;
  x('Detalhes').cliente = [];
  salvar(b);
  doc = ler('pj_teste000001');
  assert.deepStrictEqual(Object.keys(d('Planta').ligacoes), []);
  assert.deepStrictEqual(Object.keys(d('Briefing').ligacoes), [d('Planta').id]);
  assert.strictEqual(d('Briefing').checklist.length, 1);
  assert.strictEqual(d('Briefing').comentarios.length, 0);
  assert.strictEqual(d('Detalhes').removida, true);
  ok('inverter uma ligação, apagar item e comentário e excluir tarefa');

  // ---------- duas pessoas: cada uma manda só o seu ----------
  const um = abrir(), dois = abrir();
  um.P.tarefas.find((t) => t.nome === 'Briefing').status = 'revisao';
  dois.P.tarefas.find((t) => t.nome === 'Planta').checklist.push(item('da segunda pessoa'));
  salvar(um); salvar(dois);
  doc = ler('pj_teste000001');
  assert.strictEqual(d('Briefing').status, 'revisao');
  assert.strictEqual(d('Planta').checklist.length, 1);
  ok('duas telas abertas não se apagam');

  // ---------- @: os avisos saem dos comentários e o "lido" é de cada pessoa ----------
  const comAviso = ler('pj_teste000001');
  comAviso.tarefas.find((t) => t.nome === 'Planta').comentarios.push({ id: 'c_aviso1', quem: ana, quando: '2026-12-14T10:00:00.000Z', texto: '@Bia olha', titulo: '', itens: [], fotos: [], marcados: ['p_bia', 'p_caio'], lidoPor: ['p_caio'] });
  const pAviso = S.deServidor(comAviso, { ...ctx, nome: (id) => (id === ana ? 'Ana' : id) });
  assert.deepStrictEqual(pAviso.notifs.map((n) => [n.para, n.lida, n.txt, n.csid]), [['p_bia', false, 'Ana marcou você em "Planta"', 'c_aviso1'], ['p_caio', true, 'Ana marcou você em "Planta"', 'c_aviso1']]);
  const baseAviso = S.paraServidor(pAviso, registrar);
  pAviso.tarefas.find((t) => t.nome === 'Planta').comentarios[0].lidoPor.push('p_bia'); // a Bia abriu a tarefa
  assert.deepStrictEqual(S.diferencas(baseAviso, S.paraServidor(pAviso, registrar)).map((o) => [o.op, o.id]), [['comentario.ler', 'c_aviso1']]);
  const novoCom = { id: proximo++, quem: ana, quando: new Date(), texto: '@Bia', titulo: '', imgs: [], itens: [], marcados: ['p_bia'], lidoPor: [] };
  pAviso.tarefas.find((t) => t.nome === 'Planta').comentarios.push(novoCom);
  const opNova = S.diferencas(S.paraServidor(S.deServidor(comAviso, ctx), registrar), S.paraServidor(pAviso, registrar)).find((o) => o.op === 'comentario.criar');
  assert.deepStrictEqual(opNova.marcados, ['p_bia']);
  ok('aviso de "marcou você" vem do comentário, o "lido" vira operação própria e o comentário novo leva quem foi marcado');

  // ---------- ordem dos grupos de fora do cronograma ----------
  const comGrupos = ler('pj_teste000001'); comGrupos.ordemGrupos = ['cx', 'avulsa'];
  const pGrupos = S.deServidor(comGrupos, ctx);
  assert.deepStrictEqual(pGrupos.ordemGrupos, ['cx', 'avulsa']);
  const baseGrupos = S.paraServidor(pGrupos, registrar);
  assert.deepStrictEqual(S.diferencas(baseGrupos, S.paraServidor(pGrupos, registrar)), []);
  pGrupos.ordemGrupos = ['reuniao', 'cx', 'avulsa'];
  const opGrupos = S.diferencas(baseGrupos, S.paraServidor(pGrupos, registrar));
  assert.deepStrictEqual(opGrupos.map((o) => [o.op, Object.keys(o.campos || {})]), [['projeto.mudar', ['ordemGrupos']]]);
  assert.deepStrictEqual(S.deServidor(ler('pj_teste000001'), ctx).ordemGrupos, []); // projeto antigo: sem ordem, vale a de sempre
  ok('ordem dos grupos de fora do cronograma: ida, volta e projeto antigo'); 

  // ---------- fotos: só da própria conta ----------
  const alvo = doc.tarefas[0].id;
  assert.throws(() => projetos.mudar(ESTADO, 'contaA', tk, 'pj_teste000001', { operacoes: [{ op: 'foto.por', alvo, k: chaveDoutro }] }), /Imagem inválida/);
  assert.throws(() => projetos.mudar(ESTADO, 'contaA', tk, 'pj_teste000001', { operacoes: [{ op: 'comentario.criar', alvo, id: 'c_x1', texto: 'a', fotos: [{ k: chaveDoutro }] }] }), /Imagem inválida/);
  assert.throws(() => projetos.mudar(ESTADO, 'contaA', tk, 'pj_teste000001', { operacoes: [{ op: 'foto.por', alvo, k: 'equipes/x/foto.jpg' }] }), /Imagem inválida/);
  assert.strictEqual(fotos.tipoDaImagem(Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpg');
  assert.strictEqual(fotos.tipoDaImagem(Buffer.from('<svg onload=alert(1)>')), null);
  ok('foto de outra conta ou de outra pasta é recusada, e só imagem de verdade passa');

  // ---------- o modelo do escritório ----------
  const M = {
    combinado: { etapas: [{ nome: '01 - ATIVIDADES INICIAIS', bloco: 'arq', dias: 2, atividades: [{ nome: '01 - Reunião', checklist: [{ t: 'item', img: [chave] }], anexos: [chave] }] }], outros: { reuniao: [{ nome: 'R', itens: ['a'] }] } },
    interiores: null
  };
  assert.throws(() => modelo.salvar(ESTADO, 'contaA', tk, { modelo: { ...M, combinado: { etapas: [{ nome: 'x', atividades: [{ nome: 'y', checklist: [], anexos: [chaveDoutro] }] }] } } }), /não é da sua conta/);
  assert.throws(() => modelo.salvar(ESTADO, 'contaA', tk, { modelo: {} }), /nenhuma etapa/);
  modelo.salvar(ESTADO, 'contaA', tk, { modelo: M });
  assert.strictEqual(modelo.ver(ESTADO, 'contaA', tk).modelo.combinado.etapas[0].atividades[0].checklist[0].img[0], chave);
  const bruno = equipe.salvarPessoa(ESTADO, 'contaA', tk, null, { nome: 'Bruno' });
  const tkBruno = { pessoa: equipe.entrar(ESTADO, 'contaA', { pessoaId: bruno }).token, admin: '' };
  const visto = modelo.ver(ESTADO, 'contaA', tkBruno);
  assert.strictEqual(visto.modelo, undefined, 'quem não é admin não recebe o modelo');
  assert.throws(() => modelo.salvar(ESTADO, 'contaA', tkBruno, { modelo: M }), /Só o admin/);
  assert.throws(() => modelo.salvarAjustes(ESTADO, 'contaA', tkBruno, { quem: {} }), /Só o admin/);
  modelo.salvarAjustes(ESTADO, 'contaA', tk, { quem: { executivo: bruno } });
  modelo.salvarAjustes(ESTADO, 'contaA', tk, { status: { novo1: 'Aguardando' }, cores: { novo1: '#ff0000', x: 'red' } });
  const aj = modelo.ver(ESTADO, 'contaA', tk).ajustes;
  assert.deepStrictEqual([aj.quem.executivo, aj.status.novo1, aj.cores], [bruno, 'Aguardando', { novo1: '#ff0000' }]);
  assert.ok(!projetos.listar(ESTADO, 'contaA', tk).ilegiveis, 'o modelo não pode aparecer como projeto');
  ok('modelo e ajustes: só o admin troca; o que não veio fica como estava');

  // ---------- faxina ----------
  const apagadas = [];
  const n = await fotos.faxina(ESTADO, equipe.idConta('contaA'), async (k) => apagadas.push(k));
  assert.deepStrictEqual([n, apagadas], [1, [chaveSolta]], 'sai só a que ninguém usa e já passou um dia');
  assert.deepStrictEqual(fotos.chavesDaConta(ESTADO, 'contaA').sort(), [chave, chaveNova].sort());
  fs.writeFileSync(path.join(projetos.pastaDaConta(ESTADO, 'contaA'), 'pj_estragado1.json'), '{');
  fotos.anotarEnvio(ESTADO, 'contaA', chaveSolta, Date.now() - 3 * fotos.CARENCIA);
  assert.strictEqual(await fotos.faxina(ESTADO, equipe.idConta('contaA'), async () => { throw new Error('não era para apagar'); }), 0);
  ok('a faxina poupa o que está em uso e o que é recente, e para se algum arquivo estiver estragado');

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('\nTUDO OK (teste_projetos_tela)');
})().catch((e) => { console.error(e); process.exit(1); });
