// FINANCEIRO, etapa 5: as contas da "Saúde da empresa". Números INVENTADOS, conferidos à mão.
const assert = require('assert');
const K = require('../public/financeiro/calculo');
const ok = (m) => console.log('OK -', m);

const HOJE = '2026-10-15';
const avulso = (id, tipo, cat, valor, venc, pagoEm, mais) => ({ id, tipo, cat, desc: id, proj: '', valor, venc, pagoEm, conta: pagoEm ? 'c1' : '', ...mais });
const parcela = (id, venc, valor, pagoEm) => ({ id, venc, valor, pagoEm: pagoEm || '', conta: pagoEm ? 'c1' : '' });
const item = { id: 'r', nome: 'Responsável', pct: 10, modo: 'pessoa', hist: [{ quem: 'p1', de: '2000-01-01' }] };
const DOC = {
  pessoas: {},
  contas: [{ id: 'c1', nome: 'Banco', saldo: 1000000, desde: '2026-07-01' }],
  contratos: [
    { id: 'a', proj: 'Projeto A', cliente: 'A', valor: 300000, time: [], itens: [item], passos: { assinado: '2026-08-01' },
      parcelas: [parcela('p1', '2026-08-10', 100000, '2026-08-10'), parcela('p2', '2026-10-01', 100000), parcela('p3', '2026-11-10', 100000)] },
    { id: 'b', proj: 'Projeto B', cliente: 'B', valor: 500000, time: [], itens: [item], passos: { gerado: '2026-10-01', assinado: '' }, parcelas: [parcela('q1', '2026-09-01', 500000)] }
  ],
  lancamentos: [
    avulso('aluguel', 'S', 'Custo fixo', 40000, '2026-08-05', '2026-08-05'),
    avulso('retirada', 'S', 'Retirada dos sócios', 20000, '2026-09-05', '2026-09-05'),
    avulso('grafica', 'S', 'Custo variável', 10000, '2026-09-20', '2026-09-20'),
    avulso('consultoria', 'E', 'Consultoria', 30000, '2026-09-02', '2026-09-02'),
    avulso('entre-contas', 'T', 'Transferência', 90000, '2026-09-03', '2026-09-03', { destino: 'c1' }),
    avulso('imposto', 'S', 'Impostos', 5000, '2026-11-20', '')
  ],
  fixos: [{ id: 'f', desc: 'Sistema', cat: 'Custo fixo', dia: 5, cada: 'mes', desde: '2026-11', ate: '', conta: 'c1', valores: [{ desde: '2026-11', valor: 7000 }] }],
  fixosPagos: {}, pagamentos: [], pagos: {}, reembolsos: []
};

const s = K.saude(DOC, HOJE);
assert.deepStrictEqual(s.cx['2026-08'], { e: { Projeto: 100000 }, s: { 'Custo fixo': 40000 } });
assert.deepStrictEqual(s.cx['2026-09'], { e: { Consultoria: 30000 }, s: { 'Retirada dos sócios': 20000, 'Custo variável': 10000 } });
assert.strictEqual(s.inicio, '2026-08');
const ano = K.somaMeses(s.cx, K.mesesDoAno('2026'));
assert.deepStrictEqual([ano.entrou, ano.saiu, ano.retirada, ano.sobrou, ano.lucro], [130000, 70000, 20000, 60000, 80000]);
ok('entrou, saiu, lucro antes da retirada e o que sobrou; transferência não conta');

assert.strictEqual(s.emContas, 1060000);
assert.strictEqual(s.mesesFolego, 2, 'só há dois meses inteiros de histórico');
assert.strictEqual(Math.round(s.folego * 100) / 100, Math.round(1060000 / 35000 * 100) / 100);
assert.strictEqual(Math.round(s.lucro), 62);
assert.strictEqual(Math.round(s.fixo), 31);
ok('fôlego, lucro e custo fixo saem só dos meses que o sistema viu');

assert.deepStrictEqual([s.atrasados, s.devendo], [100000, ['Projeto A']]);
assert.deepStrictEqual([s.aReceber, s.maior], [200000, { proj: 'Projeto A', pct: 100 }]);
assert.deepStrictEqual(s.semAssinar, { n: 1, valor: 500000 });
ok('contrato ainda sem assinatura não conta como atraso nem como dinheiro a receber');

const saldoDe = Object.fromEntries(s.historico.map((x) => [x.mes, x.saldo]));
assert.strictEqual(s.historico.length, 12);
assert.deepStrictEqual([saldoDe['2026-06'], saldoDe['2026-07'], saldoDe['2026-08'], saldoDe['2026-09'], saldoDe['2026-10']], [null, 1000000, 1060000, 1060000, 1060000]);
ok('o dinheiro nas contas começa no dia em que a conta foi cadastrada');

// nov: entram a atrasada e a do mês; saem a comissão que já era devida, a da atrasada, o imposto e o fixo. dez: a comissão da de novembro
assert.deepStrictEqual(s.futuro.map((x) => x.mes), ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
assert.deepStrictEqual(s.futuro.map((x) => x.saldo), [1228000, 1211000, 1204000, 1197000, 1190000, 1183000]);
ok('os próximos meses contam parcelas, fixos, contas em aberto e as comissões que vão nascer');

// comissão sem ninguém definido também vai sair; a parcela já acertada por fora não gera nada
const semPessoa = JSON.parse(JSON.stringify(DOC));
semPessoa.contratos[0].itens[0].hist = [];
assert.deepStrictEqual(K.saude(semPessoa, HOJE).futuro.map((x) => x.saldo), s.futuro.map((x) => x.saldo));
ok('comissão esperando alguém ser definido continua na previsão');

// um pagamento à equipe com reembolso junto aparece separado
const pago = JSON.parse(JSON.stringify(DOC));
pago.reembolsos = [{ id: 're1', sit: 'ok', quem: 'p1', valor: 3000, data: '2026-08-20', tipo: 'Uber', desc: 'Visita', proj: '' }];
pago.pagamentos = [{ id: 'pg1', quem: 'p1', nome: 'Pessoa', mes: '2026-09', valor: 13000, data: '2026-09-01', conta: 'c1' }];
pago.pagos = {
  'a|p1|r': { linha: { contrato: 'a', parcelaId: 'p1', proj: 'Projeto A', item: 'Responsável', mes: '2026-09' }, valor: 10000, quem: 'p1', mesPago: '2026-09', pg: 'pg1' },
  're|re1': { linha: { re: 're1', proj: 'Escritório', item: 'Reembolso', mes: '2026-09' }, valor: 3000, quem: 'p1', mesPago: '2026-09', pg: 'pg1' }
};
const c = K.saude(pago, HOJE).cx['2026-09'].s;
assert.deepStrictEqual([c['Comissões'], c.Reembolso], [10000, 3000]);
ok('pagamento à equipe entra como comissões e reembolso, cada um no seu lugar');

const vazio = K.saude({ contratos: [], lancamentos: [], contas: [], fixos: [], pagamentos: [], reembolsos: [], pessoas: {} }, HOJE);
assert.deepStrictEqual([vazio.emContas, vazio.folego, vazio.lucro, vazio.fixo, vazio.maior, vazio.inicio, vazio.atrasados], [null, null, null, null, null, '', 0]);
assert.ok(vazio.futuro.every((x) => x.saldo === null) && vazio.historico.every((x) => x.saldo === null));
ok('sem dados nenhum, nada é inventado');
console.log('\nTUDO OK - saúde da empresa');
