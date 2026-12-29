// FINANCEIRO, etapa 3: propostas, formulário de pedido e ficha para o contrato. Nomes, valores e documentos INVENTADOS.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const propostas = require('../lib/propostas');
const financeiro = require('../lib/financeiro');
const equipe = require('../lib/equipe');
const conferir = require('../public/formulario/conferir');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

const quando = (dia) => Date.parse(dia + 'T15:00:00Z');
const recusa = (fn, trecho, status) => assert.throws(fn, (e) => (trecho ? e.message.includes(trecho) : true) && (status ? e.status === status : true));
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const PDF = Buffer.from('%PDF-1.4\n% inventado\n%%EOF\n');
const PEDIDO = { nome: 'Fulana de Teste', email: 'fulana@exemplo.com', fone: '(11) 98765-4321', tipo: 'Interiores', como: 'Indicação', end: 'Rua Inventada, 1', invest: 'a combinar', quer: 'Reformar a sala.', m2: '80' };
const FICHA = { papel: 'Cliente em contrato', nome: 'Fulana de Teste', rg: '12.345.678-9', cpf: '529.982.247-25', nasc: '1980-05-05', fone: '(11) 98765-4321', end: 'Rua Inventada, 2', obra: 'Rua Inventada, 3' };

function regrasDosCampos() {
  const o = { hoje: '2026-03-10', listas: { tipos: ['Interiores'], como: ['Indicação'], papeis: conferir.PAPEIS } };
  assert.deepStrictEqual(conferir.conferir(conferir.PEDIDO, PEDIDO, o), {});
  assert.deepStrictEqual(conferir.conferir(conferir.FICHA, FICHA, o), {});
  const ruim = conferir.conferir(conferir.PEDIDO, { ...PEDIDO, nome: 'Fulana', email: 'a@gmail.con', fone: '98765-4321', tipo: 'Outra coisa', invest: '' }, o);
  assert.deepStrictEqual(Object.keys(ruim).sort(), ['email', 'fone', 'invest', 'nome', 'tipo']);
  assert.ok(ruim.email.includes('gmail.com'));
  assert.ok(conferir.cpfOk('529.982.247-25') && !conferir.cpfOk('529.982.247-24') && !conferir.cpfOk('111.111.111-11'));
  assert.ok(conferir.cnpjOk('11.222.333/0001-81') && !conferir.cnpjOk('11.222.333/0001-80'));
  assert.ok(conferir.cnpjOk('12.ABC.345/01DE-35'), 'o CNPJ com letras vale');
  assert.deepStrictEqual(conferir.conferir(conferir.FICHA, { papel: 'Filho(a)', nome: 'Beltrano de Teste', nasc: '2015-01-01' }, o), {}, 'para filho só nome e nascimento');
  ok('campos: e-mail, telefone com DDD, CPF, CNPJ (com letras), CEP e o que é obrigatório');
}

function mundoLocal() {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin3-'));
  const caminho = path.join(DIR, 'dados-galerias.json');
  const eq = equipe.iniciar(caminho, 'escritorio', { nome: 'Alfa Um', senha: 'senha-do-admin' });
  const adm = { pessoa: eq.token, admin: eq.tokenAdmin };
  const pessoa = (nome, extra) => {
    const id = equipe.salvarPessoa(caminho, 'escritorio', adm, '', { nome, ...extra });
    equipe.salvarPessoa(caminho, 'escritorio', adm, id, { pin: '1234' });
    return { id, tokens: { pessoa: equipe.entrar(caminho, 'escritorio', { pessoaId: id, pin: '1234' }).token } };
  };
  const m = { DIR, caminho, adm, eu: equipe.identificar(equipe.ler(caminho, 'escritorio'), adm).pessoa.id, B: pessoa('Beta Dois', { admin: true }), C: pessoa('Caio Tres'), agora: quando('2026-03-10') };
  m.fazer = (op, dados) => propostas.mudar(caminho, 'escritorio', adm, { op, dados }, m.agora);
  m.ver = () => propostas.ver(caminho, 'escritorio', adm, m.agora);
  m.fin = (op, dados) => financeiro.mudar(caminho, 'escritorio', adm, { op, dados }, m.agora);
  m.meus = (quem) => propostas.paraQuemPede(caminho, 'escritorio', quem.tokens);
  return m;
}

function aPropostaETarefa() {
  const m = mundoLocal();
  const { fazer, B, C } = m;
  let r = m.ver();
  assert.ok(/^[a-f0-9]{56}$/.test(r.formulario.token), 'o link nasce pronto');
  r = fazer('prop.nova', { nome: 'Cliente Inventado', fone: '(11) 98765-4321', tipo: 'Interiores', m2: '50' });
  const id = r.proposta;
  assert.strictEqual(r.propostas[0].quem, m.eu);
  recusa(() => fazer('prop.mudar', { id, quem: C.id }), 'admin');
  recusa(() => fazer('prop.mudar', { id, status: 'inventado' }), 'Situação');
  recusa(() => fazer('prop.mudar', { id, link: 'javascript:alert(1)' }), 'http');
  assert.deepStrictEqual(m.meus(C), { propostas: [], avisos: [] }, 'quem não é admin não vê proposta nenhuma');
  assert.strictEqual(m.meus(B).propostas.length, 0);

  r = fazer('prop.passar', { id, quem: B.id, valor: 1234500, recado: '@Beta pode marcar a apresentação', link: '' });
  let dele = m.meus(B);
  assert.strictEqual(dele.propostas[0].passo, 'Marcar a apresentação');
  assert.deepStrictEqual(Object.keys(dele.propostas[0]).sort(), ['chegou', 'id', 'nome', 'passo', 'prazo', 'reuniao', 'status'], 'sem valor nem contato');
  assert.deepStrictEqual(dele.avisos.map((a) => a.tipo), ['prop-marcou'], 'um aviso só, não dois');
  assert.ok(!JSON.stringify(dele).includes('1234500') && !JSON.stringify(dele).includes('98765'));
  r = fazer('prop.comentar', { id, texto: 'só uma anotação', itens: ['ligar', ''], anexos: [] });
  const c = r.propostas[0].comentarios[1];
  assert.deepStrictEqual(c.itens, [{ t: 'ligar', feito: false }]);
  r = fazer('prop.marcar', { id, comentario: c.id, i: 0, feito: true });
  assert.strictEqual(r.propostas[0].comentarios[1].itens[0].feito, true);
  recusa(() => propostas.mudar(m.caminho, 'escritorio', B.tokens, { op: 'prop.excluir', dados: { id } }, m.agora), 'senha', 403);
  ok('a proposta é de um admin, aparece para quem está com ela e avisa quem foi chamado com @');

  r = fazer('prop.mudar', { id, status: 'nao', obs: 'adiou' });
  assert.strictEqual(m.meus(B).propostas.length, 0, '"Não fechou" sai da frente');
  r = fazer('prop.mudar', { id, status: 'agendada', reuniao: '2026-03-20T15:00' });
  m.fin('regras.salvar', { regras: [{ nome: 'Item', pct: 1, modo: 'pessoa' }] });
  recusa(() => fazer('prop.fechar', { id, fechouEm: '2026-04-01', contrato: { proj: 'P1', valor: 100000, parcelas: 2, primeiro: '2026-04-10' } }), 'futuro');
  recusa(() => fazer('prop.fechar', { id, contrato: { proj: 'P1', valor: 0, parcelas: 2, primeiro: '2026-04-10' } }), 'valor');
  assert.strictEqual(m.ver().propostas[0].status, 'agendada', 'contrato recusado não marca a proposta');
  r = fazer('prop.fechar', { id, acomp: 50000, contrato: { proj: 'P1', cliente: 'Cliente Inventado', valor: 100000, parcelas: 2, primeiro: '2026-04-10' } });
  const p = r.propostas[0];
  assert.deepStrictEqual([p.status, p.contrato, p.fechouEm, p.valor, p.acomp], ['fechou', r.contrato, '2026-03-10', 100000, 50000]);
  assert.strictEqual(financeiro.ler(m.caminho, 'escritorio').contratos.length, 1);
  assert.ok(r.fichas[r.contrato].aberta && r.fichas[r.contrato].ate === '2026-04-09');
  recusa(() => fazer('prop.fechar', { id, contrato: { proj: 'P2', valor: 100, parcelas: 1, primeiro: '2026-04-10' } }), 'já virou', 409);
  ok('"Fechou" cria o contrato e abre a ficha, uma vez só');

  // a ficha: documento cifrado no disco; vence; some com o contrato
  const ct = r.contrato, token = r.fichas[ct].token;
  let achado = propostas.acharPorToken(m.caminho, token, 'ficha', m.agora);
  assert.ok(achado && !propostas.acharPorToken(m.caminho, token, 'pedido', m.agora), 'o link da ficha não abre o pedido');
  assert.deepStrictEqual(Object.keys(propostas.capaDaFicha(achado.doc, ct)).sort(), ['enviados', 'escritorio', 'jaTemos', 'papeis']);
  const prep = propostas.prepararFicha(m.caminho, achado, FICHA, [{ buffer: PDF, nome: 'rg.pdf' }], m.agora);
  propostas.gravarFicha(m.caminho, achado, prep, m.agora);
  const disco = fs.readFileSync(path.join(financeiro.pasta(m.caminho), equipe.idConta('escritorio'), 'propostas.json'), 'utf8');
  assert.ok(!disco.includes('529.982') && !disco.includes('12.345.678'), 'CPF e RG não ficam legíveis no disco');
  r = m.ver();
  assert.deepStrictEqual([r.fichas[ct].pessoas[0].cpf, r.fichas[ct].pessoas[0].rg], ['529.982.247-25', '12.345.678-9']);
  assert.ok(prep.arquivos[0].k.startsWith('fichas/'), 'o documento fica à parte');
  assert.deepStrictEqual(m.meus(B).avisos.filter((a) => a.tipo === 'prop-ficha').length, 1);
  assert.ok(!JSON.stringify(m.meus(B)).includes('529'));
  r = m.fazer('ficha.corrigir', { contrato: ct, pessoa: r.fichas[ct].pessoas[0].id, ...FICHA, nome: 'Fulana Corrigida' });
  assert.strictEqual(r.fichas[ct].pessoas[0].nome, 'Fulana Corrigida');
  recusa(() => m.fazer('ficha.corrigir', { contrato: ct, pessoa: r.fichas[ct].pessoas[0].id, ...FICHA, cpf: '123' }), 'CPF');
  assert.ok(!propostas.acharPorToken(m.caminho, token, 'ficha', quando('2026-04-20')), 'o link vence em 30 dias');
  m.fazer('ficha.encerrar', { contrato: ct });
  assert.ok(!propostas.acharPorToken(m.caminho, token, 'ficha', m.agora), 'encerrado não abre');
  r = m.fazer('ficha.abrir', { contrato: ct, novo: true });
  assert.ok(r.fichas[ct].token !== token && !propostas.acharPorToken(m.caminho, token, 'ficha', m.agora), 'link novo mata o antigo');
  assert.ok(propostas.chavesDaConta(m.caminho, 'escritorio').includes(prep.arquivos[0].k), 'conta no espaço');
  m.fin('contrato.excluir', { contrato: ct });
  assert.ok(!propostas.acharPorToken(m.caminho, r.fichas[ct].token, 'ficha', m.agora), 'contrato excluído fecha o link');
  assert.deepStrictEqual(propostas.esquecerContrato(m.caminho, 'escritorio', ct), [prep.arquivos[0].k], 'o documento é apagado junto');
  assert.strictEqual(m.ver().propostas[0].contrato, '');
  ok('ficha: CPF e RG cifrados, link que vence e encerra, documento apagado com o contrato');
}

async function pelaInternet() {
  const w = await montarMundo();
  try {
    const { A, B } = w.ids;
    const daA = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const daB = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    const rota = '/api/app/financeiro/propostas';
    const ver = (quem) => w.deve('GET', rota, quem);
    const fazer = (quem, op, dados) => w.api('POST', rota, { ...quem, corpo: { op, dados } });
    const form = (campos, arquivos = []) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.append(k, v); for (const [buffer, nome] of arquivos) f.append('arquivos', new Blob([buffer]), nome); return f; };

    const tokenA = (await ver(daA)).formulario.token, tokenB = (await ver(daB)).formulario.token;
    assert.ok(tokenA !== tokenB);
    const capa = await w.deve('GET', '/api/publico/pedido/' + tokenA);
    assert.deepStrictEqual(Object.keys(capa).sort(), ['campos', 'como', 'escritorio', 'logo', 'ok', 'texto', 'tipos']);
    const pagina = await w.api('GET', '/pedido/' + tokenA);
    assert.ok(pagina.status === 200 && pagina.texto.includes('formulario.js') && !pagina.texto.includes(tokenB));
    for (const ruim of ['0'.repeat(56), tokenA.slice(0, 55) + (tokenA[55] === '0' ? '1' : '0'), tokenB.slice(0, 24) + tokenA.slice(24)]) {
      assert.strictEqual((await w.api('GET', '/api/publico/pedido/' + ruim)).status, 404, 'link errado não abre');
    }

    const antes = (await ver(daA)).propostas.length;
    let r = await w.api('POST', '/api/publico/pedido/' + tokenA, { form: form({ ...PEDIDO, email: 'errado' }) });
    assert.strictEqual(r.status, 400);
    assert.ok(JSON.parse(r.texto).erros.email);
    r = await w.api('POST', '/api/publico/pedido/' + tokenA, { form: form(PEDIDO, [[Buffer.from('<html>nada</html>'), 'x.jpg']]) });
    assert.strictEqual(r.status, 400, 'só foto ou PDF, pelo conteúdo');
    r = await w.api('POST', '/api/publico/pedido/' + tokenA, { form: form({ ...PEDIDO, site: 'http://robo' }) });
    assert.strictEqual(r.status, 200);
    assert.strictEqual((await ver(daA)).propostas.length, antes, 'recusados e robô não gravam nada');
    r = await w.api('POST', '/api/publico/pedido/' + tokenA, { form: form(PEDIDO, [[FOTO, 'sala.jpg'], [PDF, 'planta.pdf']]) });
    assert.strictEqual(r.status, 200, r.texto);
    assert.deepStrictEqual(Object.keys(JSON.parse(r.texto)), ['ok'], 'a resposta não devolve nada');
    const depois = await ver(daA);
    const nova = depois.propostas[depois.propostas.length - 1];
    assert.deepStrictEqual([nova.nome, nova.origem, nova.status, nova.anexos.length, nova.quem], ['Fulana de Teste', 'formulario', 'fazer', 2, A.pessoaId ? nova.quem : '']);
    assert.ok(nova.quem && nova.anexos.every((a) => depois.urls[a.k]), 'fica com um admin e o admin abre os anexos');
    assert.strictEqual((await ver(daB)).propostas.length, 0, 'a outra conta não recebe nada');
    const sino = await w.deve('GET', '/api/app/projetos-minhas/reembolsos', daA);
    assert.ok(sino.avisos.some((a) => a.tipo === 'prop-pedido' && a.texto.includes('Fulana')) && sino.propostas.some((p) => p.id === nova.id));
    const semAdmin = (await w.deve('POST', '/api/app/equipe/entrar', { app: 'tokA', corpo: { pessoaId: A.pessoaId, pin: '1234' } })).token;
    const dela = await w.deve('GET', '/api/app/projetos-minhas/reembolsos', { app: 'tokA', pessoa: semAdmin });
    assert.ok(dela.propostas.length === 0 && !JSON.stringify(dela).includes('Fulana'));
    ok('um pedido pela internet chega, avisa o admin e não devolve nada a quem mandou');

    // sem senha de admin, nada; a outra conta não alcança a proposta nem o contrato desta
    assert.strictEqual((await w.api('GET', rota, { app: 'tokA', pessoa: A.pessoa })).status, 403);
    assert.strictEqual((await w.api('GET', rota, { app: 'tokA', pessoa: semAdmin })).status, 403);
    for (const [op, dados] of [['prop.mudar', { id: nova.id, nome: 'Invadida' }], ['prop.excluir', { id: nova.id }], ['prop.comentar', { id: nova.id, texto: 'oi' }], ['ficha.abrir', { contrato: A.contratoId }], ['ficha.encerrar', { contrato: A.contratoId }]]) {
      assert.strictEqual((await fazer(daB, op, dados)).status, 404, 'B não faz ' + op);
    }
    // um anexo da A não entra num comentário da B
    const daB1 = JSON.parse((await fazer(daB, 'prop.nova', { nome: 'Da B' })).texto).proposta;
    assert.strictEqual((await fazer(daB, 'prop.comentar', { id: daB1, texto: 'x', anexos: [{ k: nova.anexos[0].k, nome: 'x' }] })).status, 400);
    ok('posse: só a própria conta, e só admin com a senha');

    await fazer(daA, 'form.salvar', { ligado: false });
    assert.strictEqual((await w.api('GET', '/api/publico/pedido/' + tokenA)).status, 404, 'formulário desligado');
    await fazer(daA, 'form.salvar', { ligado: true, escritorio: 'Estúdio Inventado' });
    assert.strictEqual((await w.deve('GET', '/api/publico/pedido/' + tokenA)).escritorio, 'Estúdio Inventado');
    const trocado = JSON.parse((await fazer(daA, 'form.novoLink', {})).texto).formulario.token;
    assert.strictEqual((await w.api('GET', '/api/publico/pedido/' + tokenA)).status, 404);
    assert.strictEqual((await w.api('GET', '/api/publico/pedido/' + trocado)).status, 200);
    ok('desligar e trocar o link valem na hora');

    // o escritório escolhe o que o cliente preenche e o que é obrigatório
    const pub = '/api/publico/pedido/' + trocado, quantas = (await ver(daA)).propostas.length;
    assert.strictEqual((await fazer(daA, 'form.salvar', { campos: { fone: 'sim', email: 'nao' } })).status, 400, 'sem telefone nem e-mail obrigatório não dá para responder');
    assert.strictEqual((await fazer(daA, 'form.salvar', { campos: { nome: 'nao', email: 'nao', tipo: 'nao', invest: 'sim', porque: 'ob', arquivos: 'ob', inventado: 'ob', quer: 'qualquer' } })).status, 200);
    assert.deepStrictEqual((await w.deve('GET', pub)).campos, { email: 'nao', tipo: 'nao', invest: 'sim', porque: 'ob', arquivos: 'ob' });
    let q = await w.api('POST', pub, { form: form({ ...PEDIDO, email: '', tipo: '', invest: '' }) });
    assert.deepStrictEqual([q.status, Object.keys(JSON.parse(q.texto).erros).sort()], [400, ['arquivos', 'porque']]);
    q = await w.api('POST', pub, { form: form({ ...PEDIDO, nome: '', email: '', tipo: '', invest: '', porque: 'indicação' }, [[FOTO, 'sala.jpg']]) });
    assert.deepStrictEqual(Object.keys(JSON.parse(q.texto).erros), ['nome'], 'o nome é sempre obrigatório');
    q = await w.api('POST', pub, { form: form({ ...PEDIDO, email: '', tipo: '', invest: '', porque: 'indicação' }, [[FOTO, 'sala.jpg']]) });
    assert.strictEqual(q.status, 200, q.texto);
    assert.strictEqual((await ver(daA)).propostas.length, quantas + 1);
    assert.strictEqual((await fazer(daA, 'form.salvar', { texto: 'Oi' })).status, 200);
    assert.strictEqual((await w.deve('GET', pub)).campos.email, 'nao', 'programa antigo, que não manda os campos, não apaga a escolha');
    ok('o escritório escolhe os campos do formulário e quais são obrigatórios');

    const antesDeExcluir = (await ver(daA)).fichas[A.contratoId];
    assert.strictEqual(antesDeExcluir.pessoas[0].cpf, '529.982.247-25');
    assert.strictEqual((await w.api('POST', '/api/app/financeiro', { ...daA, corpo: { op: 'contrato.excluir', dados: { contrato: A.contratoId } } })).status, 200);
    assert.strictEqual((await ver(daA)).fichas[A.contratoId], undefined);
    assert.strictEqual((await w.api('GET', '/api/publico/ficha/' + antesDeExcluir.token)).status, 404);
    ok('excluir o contrato leva a ficha do cliente junto');

    // muitos envios do mesmo aparelho são barrados
    let barrou = false;
    for (let i = 0; i < 30 && !barrou; i++) barrou = (await w.api('GET', '/api/publico/pedido/' + trocado, { cab: { 'x-forwarded-for': '10.9.9.9' } })).status === 429;
    assert.ok(barrou, 'limite de pedidos');
    ok('há limite de pedidos no link sem senha');
  } finally { w.fechar(); }
}

(async () => {
  regrasDosCampos();
  aPropostaETarefa();
  await pelaInternet();
  console.log('TUDO OK - propostas e formulários');
})().catch((e) => { console.error(e); process.exit(1); });
