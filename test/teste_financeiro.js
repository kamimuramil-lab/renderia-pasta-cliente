// FINANCEIRO: as contas (parcelas, quem recebe e quando), as operações e quem pode entrar. Percentuais e nomes INVENTADOS.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const calculo = require('../public/financeiro/calculo');
const financeiro = require('../lib/financeiro');
const equipe = require('../lib/equipe');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

const quando = (dia) => Date.parse(dia + 'T15:00:00Z');
const recusa = (fn, trecho, status) => assert.throws(fn, (e) => (trecho ? e.message.includes(trecho) : true) && (status ? e.status === status : e instanceof financeiro.ErroFinanceiro));

function contas() {
  assert.deepStrictEqual(calculo.parcelar(100000, 3, '2026-01-31').map((p) => [p.venc, p.valor]), [['2026-01-31', 33333], ['2026-02-28', 33333], ['2026-03-31', 33334]]);
  assert.strictEqual(calculo.soma(calculo.parcelar(100001, 7, '2026-05-10', 30000)), 100001);
  assert.strictEqual(calculo.parcelar(100000, 3, '2026-05-10', 40000)[0].valor, 40000);
  assert.strictEqual(calculo.mesMais('2026-12', 1), '2027-01');
  assert.strictEqual(calculo.parte(333333, 0.5), 1667);
  ok('parcelas somam o contrato e o mês vira o ano');
}

function operacoes() {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-'));
  const caminho = path.join(DIR, 'dados-galerias.json');
  const eq = equipe.iniciar(caminho, 'escritorio', { nome: 'Alfa', senha: 'senha-do-admin' });
  const adm = { pessoa: eq.token, admin: eq.tokenAdmin };
  const nova = (nome) => equipe.salvarPessoa(caminho, 'escritorio', adm, '', { nome });
  const A = nova('Ana'), B = nova('Bia'), C = nova('Cris');
  let agora = quando('2026-03-10');
  const fazer = (op, dados) => financeiro.mudar(caminho, 'escritorio', adm, { op, dados }, agora);
  const linhas = (r) => calculo.comissoes(r.dados);

  recusa(() => fazer('contrato.criar', { proj: 'X', valor: 100, parcelas: 1, primeiro: '2026-04-01' }), 'regras');
  let r = fazer('regras.salvar', { regras: [{ nome: 'Time', pct: 4, modo: 'time' }, { nome: 'Chefia', pct: 2, modo: 'pessoa' }, { nome: 'Desenho', pct: 1, modo: 'pessoa' }] });
  const [rTime, rChefia, rDesenho] = r.dados.regras.map((x) => x.id);
  assert(rTime && rChefia && rDesenho);
  recusa(() => fazer('regras.salvar', { regras: [{ nome: 'Demais', pct: 101 }] }), 'porcentagem');
  recusa(() => fazer('contrato.criar', { proj: 'X', valor: 1000000, parcelas: 2, primeiro: '2026-04-01', time: [] }), 'divisão');
  recusa(() => fazer('contrato.criar', { proj: 'X', valor: 1000000, parcelas: 2, primeiro: '2026-04-01', time: ['p_inexistente'] }), 'equipe');
  recusa(() => fazer('contrato.criar', { proj: 'X', valor: 10.5, parcelas: 2, primeiro: '2026-04-01', time: [A] }), 'valor');
  r = fazer('contrato.criar', { proj: 'PROJ 1', cliente: 'Cliente', valor: 3000000, parcelas: 3, primeiro: '2026-03-01', time: [A, B], quem: { [rChefia]: C } });
  const id = r.contrato, c = () => r.dados.contratos.find((x) => x.id === id);
  const [p1, p2, p3] = c().parcelas.map((p) => p.id);
  assert.strictEqual(linhas(r).length, 0, 'sem cliente pagar não há comissão');
  ok('regras e contrato conferidos antes de gravar');

  recusa(() => fazer('parcela.pagar', { contrato: id, parcela: p1, data: '2026-03-11' }), 'futuro');
  r = fazer('parcela.pagar', { contrato: id, parcela: p1, data: '2026-03-10' });
  recusa(() => fazer('parcela.pagar', { contrato: id, parcela: p1, data: '2026-03-10' }), '', 409);
  let l = linhas(r);
  // 1.000.000 centavos: time 4% ÷ 2 = 20.000 cada; chefia 2% = 20.000; desenho 1% sem ninguém = 10.000 esperando
  assert.deepStrictEqual(l.map((x) => [x.item, x.quem, x.valor, x.mes, x.sem]), [['Time', A, 20000, '2026-04', false], ['Time', B, 20000, '2026-04', false], ['Chefia', C, 20000, '2026-04', false], ['Desenho', '', 10000, '2026-04', true]]);
  ok('a comissão nasce do recebimento e vence no mês seguinte; fase sem pessoa espera');

  // quem faz o desenho é dito depois: o que esperava sai no mês seguinte ao dia em que foi dito
  agora = quando('2026-05-20');
  r = fazer('contrato.quem', { contrato: id, item: rDesenho, quem: A });
  let d = linhas(r).find((x) => x.item === 'Desenho');
  assert.deepStrictEqual([d.quem, d.mes, d.sem], [A, '2026-06', false]);
  ok('fase definida depois: entra no dia 1º seguinte');

  // troca de pessoa: o que o cliente já pagou fica com quem estava
  r = fazer('contrato.quem', { contrato: id, item: rChefia, quem: B });
  assert.strictEqual(linhas(r).find((x) => x.item === 'Chefia').quem, C);
  agora = quando('2026-05-21');
  r = fazer('parcela.pagar', { contrato: id, parcela: p2, data: '2026-05-21' });
  l = linhas(r);
  assert.deepStrictEqual(l.filter((x) => x.item === 'Chefia').map((x) => x.quem), [C, B]);
  ok('troca de pessoa vale dali em diante');

  // alguém sai: a parte dela no time fica no caixa e a das outras não muda
  r = fazer('pessoa.salvar', { pessoa: B, saiu: '2026-05-01' });
  l = linhas(r).filter((x) => x.parcelaId === p2);
  assert.deepStrictEqual(l.filter((x) => x.item === 'Time').map((x) => [x.quem, x.caixa, x.valor]), [[A, '', 20000], ['', B, 20000]]);
  assert.strictEqual(l.find((x) => x.item === 'Chefia').sem, true, 'quem saiu não recebe a fase: espera outra pessoa');
  agora = quando('2026-05-22');
  r = fazer('contrato.quem', { contrato: id, item: rChefia, quem: C });
  assert.strictEqual(linhas(r).find((x) => x.parcelaId === p2 && x.item === 'Chefia').quem, C);
  r = fazer('pessoa.salvar', { pessoa: B, saiu: '' });
  ok('quem saiu: a parte fica no caixa');

  // pagar uma pessoa: o valor visto tem de bater; clicar duas vezes não paga duas
  const devido = calculo.soma(calculo.aPagar(linhas(r), A, '2026-07'));
  assert(devido > 0);
  recusa(() => fazer('pagamento.fazer', { pessoa: A, mes: '2026-07', data: '2026-05-22', esperado: devido - 1 }), 'mudaram', 409);
  r = fazer('pagamento.fazer', { pessoa: A, mes: '2026-07', data: '2026-05-22', esperado: devido });
  const pg = r.pagamento;
  recusa(() => fazer('pagamento.fazer', { pessoa: A, mes: '2026-07', data: '2026-05-22', esperado: devido }), 'nada', 409);
  assert.strictEqual(calculo.soma(calculo.pagasNoMes(linhas(r), A, '2026-07')), devido);
  ok('pagamento anotado uma vez só, pelo valor que estava na tela');

  // paga fica congelada; regra, valor, recebimento e contrato não a apagam
  recusa(() => fazer('parcela.desfazer', { contrato: id, parcela: p1 }), 'comissão paga', 409);
  recusa(() => fazer('contrato.excluir', { contrato: id }), '', 409);
  recusa(() => fazer('contrato.time', { contrato: id, time: [A] }), 'não muda', 409);
  recusa(() => fazer('parcela.mudar', { contrato: id, parcela: p1, valor: 5 }), '', 409);
  r = fazer('contrato.quem', { contrato: id, item: rDesenho, quem: C });
  assert.strictEqual(linhas(r).filter((x) => x.paga && x.item === 'Desenho').every((x) => x.quem === A), true);
  r = fazer('regras.salvar', { regras: [{ id: rTime, nome: 'Time', pct: 8, modo: 'time' }, { id: rChefia, nome: 'Chefia', pct: 2, modo: 'pessoa' }] });
  assert.strictEqual(c().itens.find((i) => i.id === rTime).pct, 4, 'o contrato guarda as regras do dia');
  ok('o que foi pago e combinado não muda');

  r = fazer('pagamento.desfazer', { id: pg });
  assert.strictEqual(calculo.soma(calculo.aPagar(linhas(r), A, '2026-07')), devido);
  r = fazer('parcela.desfazer', { contrato: id, parcela: p2 });
  assert.strictEqual(linhas(r).filter((x) => x.parcelaId === p2).length, 0);
  ok('desfazer o pagamento e o recebimento marcado por engano');

  // parcela antiga, com as comissões já pagas por fora: não entra no que pagar
  r = fazer('parcela.pagar', { contrato: id, parcela: p3, data: '2026-05-20', acertada: true });
  assert.strictEqual(linhas(r).filter((x) => x.parcelaId === p3).length, 0);
  ok('parcela de antes do sistema não vira comissão a pagar de novo');

  // operação inválida não grava nada
  const antes = fs.readFileSync(path.join(DIR, 'financeiro', equipe.idConta('escritorio'), 'dados.json'), 'utf8');
  for (const [op, dados] of [['constructor', {}], ['__proto__', {}], ['pessoa.salvar', { pessoa: '__proto__', noTime: true }], ['parcela.adicionar', { contrato: id, venc: '2026-02-30', valor: 1 }]]) recusa(() => fazer(op, dados));
  assert.strictEqual(fs.readFileSync(path.join(DIR, 'financeiro', equipe.idConta('escritorio'), 'dados.json'), 'utf8'), antes);
  // arquivo estragado: usa a cópia; os dois estragados: para com erro, nunca vira vazio
  const arq = path.join(DIR, 'financeiro', equipe.idConta('escritorio'), 'dados.json');
  fs.writeFileSync(arq, '{quebrado');
  assert.strictEqual(financeiro.ler(caminho, 'escritorio').contratos.length, 1);
  fs.writeFileSync(arq + '.bak', '{quebrado');
  recusa(() => financeiro.ler(caminho, 'escritorio'), 'ilegível', 500);
  ok('nada é gravado pela metade e arquivo estragado não vira financeiro vazio');
  fs.rmSync(DIR, { recursive: true, force: true });
}

async function rotas() {
  const m = await montarMundo();
  try {
    const { A, B } = m.ids;
    const daA = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    assert.strictEqual((await m.api('GET', '/api/app/financeiro', {})).status, 401);
    let r = await m.api('GET', '/api/app/financeiro', { app: 'tokA', pessoa: A.pessoa });
    assert.deepStrictEqual([r.status, r.json.precisaAdmin], [403, true], 'admin sem a senha não entra');
    const bia = (await m.deve('POST', '/api/app/equipe/entrar', { app: 'tokA', corpo: { pessoaId: A.pessoaId, pin: '1234' } })).token;
    r = await m.api('GET', '/api/app/financeiro', { app: 'tokA', pessoa: bia, admin: A.admin });
    assert.deepStrictEqual([r.status, r.json.precisaAdmin], [403, false], 'quem não é admin não entra, nem com o token de outra pessoa');
    r = await m.api('POST', '/api/app/financeiro', { app: 'tokA', pessoa: bia, corpo: { op: 'contrato.excluir', dados: { contrato: A.contratoId } } });
    assert.strictEqual(r.status, 403);
    r = await m.api('GET', '/api/app/financeiro', daA);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.dados.contratos.length, 1);
    assert(!r.texto.includes('11122233344') && !r.texto.includes('cpf') && !r.texto.includes('pinHash'), 'da equipe só nome e cargo');
    // a outra conta vê o próprio (vazio) e não alcança o contrato da primeira
    const daB = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    r = await m.api('GET', '/api/app/financeiro', daB);
    assert.strictEqual(r.json.dados.contratos.length, 0);
    r = await m.api('POST', '/api/app/financeiro', { ...daB, corpo: { op: 'contrato.excluir', dados: { contrato: A.contratoId } } });
    assert.strictEqual(r.status, 404);
    r = await m.api('GET', '/api/app/financeiro', { app: 'tokB', pessoa: A.pessoa, admin: A.admin });
    assert.strictEqual(r.status, 401, 'token da equipe de uma conta não vale na outra');
    assert.strictEqual((await m.api('GET', '/financeiro/', {})).status, 200);
    ok('só o admin com senha, e só na própria conta');
  } finally { m.fechar(); }

  // sem a variável ligada, ninguém tem Financeiro (é como o servidor sobe para todo mundo)
  process.env.TESTE_FINANCEIRO_CONTAS = '';
  const n = await montarMundo();
  try {
    const daA = { app: 'tokA', pessoa: n.ids.A.pessoa, admin: n.ids.A.admin };
    assert.strictEqual((await n.deve('GET', '/api/app/financeiro-acesso', daA)).acesso, 'nao');
    assert.strictEqual((await n.api('GET', '/api/app/financeiro', daA)).status, 404);
    assert.strictEqual((await n.api('POST', '/api/app/financeiro', { ...daA, corpo: { op: 'regras.salvar', dados: { regras: [] } } })).status, 404);
    ok('desligado por padrão');
  } finally { n.fechar(); delete process.env.TESTE_FINANCEIRO_CONTAS; }
}

(async () => {
  contas();
  operacoes();
  await rotas();
  console.log('\nFINANCEIRO: tudo certo.');
})().catch((e) => { console.error(e); process.exit(1); });
