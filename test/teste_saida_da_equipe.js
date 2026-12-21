// SAÍDA DA EQUIPE (21/12/2026): a data de saída mora na Equipe, corta o acesso no dia (no Brasil) e é a mesma que o Financeiro
// usa; a revisão troca várias etapas de uma vez (tudo ou nada). Nomes e percentuais INVENTADOS.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const calculo = require('../public/financeiro/calculo');
const financeiro = require('../lib/financeiro');
const equipe = require('../lib/equipe');
const ok = (m) => console.log('OK -', m);
const quando = (dia, hora = '15:00') => Date.parse(`${dia}T${hora}:00Z`);
// a leitura do cadastro usa o relógio de verdade: as datas da parte do acesso ficam no futuro de verdade
const diaMais = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const SAI = diaMais(100), ANTES = diaMais(80);

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'saida-'));
const caminho = path.join(DIR, 'dados-galerias.json');
const CONTA = 'escritorio';
let agora = quando(ANTES);
const eq = equipe.iniciar(caminho, CONTA, { nome: 'Alfa', senha: 'senha-do-admin' }, agora);
const adm = { pessoa: eq.token, admin: eq.tokenAdmin };
const salvar = (id, dados) => equipe.salvarPessoa(caminho, CONTA, adm, id, dados, agora);
const A = salvar('', { nome: 'Ana' }), B = salvar('', { nome: 'Bia' }), C = salvar('', { nome: 'Cris' });
for (const id of [A, B, C]) salvar(id, { pin: '1234' });
const fazer = (op, dados) => financeiro.mudar(caminho, CONTA, adm, { op, dados }, agora);

// ---------------------------------------------------------------- 1. acesso
let sessaoB = equipe.entrar(caminho, CONTA, { pessoaId: B, pin: '1234' }, agora).token;
salvar(B, { saida: SAI }); // saída marcada para o futuro: continua entrando até lá
assert.ok(equipe.identificar(equipe.ler(caminho, CONTA), { pessoa: sessaoB }, agora).pessoa, 'antes da data ainda entra');
// 02:00 UTC do dia da saída ainda é a véspera no Brasil
assert.ok(equipe.identificar(equipe.ler(caminho, CONTA), { pessoa: sessaoB }, quando(SAI, '02:00')).pessoa, 'dia contado no Brasil');
assert.strictEqual(equipe.identificar(equipe.ler(caminho, CONTA), { pessoa: sessaoB }, quando(SAI, '12:00')).pessoa, null, 'no dia da saída a sessão cai');
agora = quando(SAI);
adm.admin = equipe.abrirAdmin(caminho, CONTA, adm, 'senha-do-admin', agora).tokenAdmin; // a senha de admin vale 12 h
assert.throws(() => equipe.entrar(caminho, CONTA, { pessoaId: B, pin: '1234' }, agora), /desativado/);
assert.strictEqual(equipe.visao(caminho, CONTA, adm, agora).pessoas.find((p) => p.id === B).ativo, false);
assert.throws(() => salvar(B, { ativo: true }), /apague a data de saída/);
const v = equipe.visao(caminho, CONTA, { pessoa: equipe.entrar(caminho, CONTA, { pessoaId: A, pin: '1234' }, agora).token }, agora);
assert.ok(!v.pessoas.some((p) => p.id === B), 'quem não é admin não vê mais quem saiu');
assert.strictEqual(equipe.visao(caminho, CONTA, adm, agora).pessoas.find((p) => p.id === B).saida, SAI, 'o admin vê a data');
assert.throws(() => salvar(C, { entrada: '2026-02-01', saida: '2026-01-01' }), /antes da data de entrada/);
ok('a saída corta o acesso no dia (contado no Brasil) e só se reativa apagando a data');

// o último admin nunca se tranca para fora
assert.throws(() => salvar(eq.pessoaId, { saida: SAI }), /pelo menos um admin/);
salvar(eq.pessoaId, { saida: diaMais(110) }); // futuro: aceita
assert.ok(equipe.identificar(equipe.ler(caminho, CONTA), adm, quando(diaMais(111))).pessoa, 'chegou o dia, mas é o único admin: continua entrando');
salvar(eq.pessoaId, { saida: '' });
ok('o único admin com senha não perde o acesso pela data');

// ---------------------------------------------------------------- 2. o Financeiro usa a mesma data
salvar(B, { saida: '', ativo: true });
agora = quando('2026-03-01');
let r = fazer('regras.salvar', { regras: [{ nome: 'Equipe', pct: 4, modo: 'time' }, { nome: 'Etapa um', pct: 2, modo: 'pessoa' }, { nome: 'Etapa dois', pct: 1, modo: 'pessoa' }] });
const [rTime, r1, r2] = r.dados.regras.map((x) => x.id);
const novo = (proj, quem) => fazer('contrato.criar', { proj, valor: 1000000, parcelas: 2, primeiro: '2026-03-01', time: [A, B], quem }).contrato;
const ids = [];
for (let i = 0; i < 10; i++) ids.push(novo('PROJ ' + i, { [r1]: B, [r2]: i < 3 ? B : C }));
// data antiga, posta nos Ajustes do Financeiro antes desta mudança, para C (que ainda não tem o campo na Equipe)
const doc = financeiro.ler(caminho, CONTA);
doc.pessoas[C] = { noTime: false, saiu: '2026-12-01' };
fs.writeFileSync(path.join(financeiro.pasta(caminho), equipe.idConta(CONTA), 'dados.json'), JSON.stringify(doc));
const docC = JSON.parse(fs.readFileSync(equipe.arquivoDaConta(caminho, CONTA), 'utf8'));
delete docC.pessoas.find((p) => p.id === C).saida;
fs.writeFileSync(equipe.arquivoDaConta(caminho, CONTA), JSON.stringify(docC));
assert.strictEqual(financeiro.ver(caminho, CONTA, adm, agora).dados.pessoas[C].saiu, '2026-12-01', 'sem o campo na Equipe, vale a data antiga');

agora = quando('2026-04-10');
salvar(B, { saida: '2026-04-10' });
r = financeiro.ver(caminho, CONTA, adm, agora);
assert.strictEqual(r.dados.pessoas[B].saiu, '2026-04-10', 'o Financeiro lê a saída da Equipe');
assert.strictEqual(r.pessoas.find((p) => p.id === B).saidaNaEquipe, true);
// a 1ª parcela paga ANTES da saída fica com ela; a 2ª, depois, não
r = fazer('parcela.pagar', { contrato: ids[0], parcela: r.dados.contratos.find((c) => c.id === ids[0]).parcelas[0].id, data: '2026-04-09' });
let l = calculo.comissoes(r.dados).filter((x) => x.contrato === ids[0]);
assert.strictEqual(l.find((x) => x.itemId === r1).quem, B, 'cliente pagou antes da saída: é dela');
assert.strictEqual(l.filter((x) => x.itemId === rTime).find((x) => x.caixa === '' && x.quem === B).valor, 10000);
r = fazer('parcela.pagar', { contrato: ids[0], parcela: r.dados.contratos.find((c) => c.id === ids[0]).parcelas[1].id, data: '2026-04-10' });
l = calculo.comissoes(r.dados).filter((x) => x.contrato === ids[0] && x.np === 2);
assert.strictEqual(l.find((x) => x.itemId === r1).sem, true, 'pagou no dia da saída: espera quem assumir');
assert.strictEqual(l.find((x) => x.caixa === B).valor, 10000, 'a parte dela na divisão vai para o caixa');
assert.strictEqual(l.find((x) => x.itemId === rTime && x.quem === A).valor, 10000, 'a dos outros não muda');
ok('o Financeiro usa a data da Equipe (e a antiga, de quem ainda não tem); antes dela é dela, depois espera ou vai para o caixa');

// ---------------------------------------------------------------- 3. a revisão: 4 contratos para A, 6 para C, de uma vez
const D2 = salvar('', { nome: 'Duda' });
const trocas = ids.map((id, i) => ({ contrato: id, item: r1, quem: i < 4 ? A : D2 }));
// tudo ou nada: uma troca para quem já saiu derruba o pedido inteiro
assert.throws(() => fazer('contrato.quemVarios', { trocas: trocas.concat({ contrato: ids[5], item: r2, quem: B }) }), /já saiu/);
r = financeiro.ver(caminho, CONTA, adm, agora);
assert.ok(r.dados.contratos.every((c) => c.itens.find((it) => it.id === r1).hist.slice(-1)[0].quem === B), 'nada mudou');
assert.throws(() => fazer('contrato.quemVarios', { trocas: [] }), /Escolha/);
assert.throws(() => fazer('contrato.quemVarios', { trocas: [{ contrato: ids[1], item: rTime, quem: A }] }), /Item não encontrado/);
r = fazer('contrato.quemVarios', { trocas });
const respDe = (id, item) => r.dados.contratos.find((c) => c.id === id).itens.find((it) => it.id === item).hist.slice(-1)[0].quem;
assert.deepStrictEqual(ids.map((id) => respDe(id, r1)), [A, A, A, A, D2, D2, D2, D2, D2, D2]);
assert.deepStrictEqual(ids.slice(0, 3).map((id) => respDe(id, r2)), [B, B, B], 'o que não foi escolhido continua com ela');
// o que o cliente pagou entre a saída e a troca vai para quem assumiu
l = calculo.comissoes(r.dados).filter((x) => x.contrato === ids[0] && x.np === 2 && x.itemId === r1);
assert.deepStrictEqual([l[0].quem, l[0].sem], [A, false]);
ok('revisão: 10 contratos trocados de uma vez (4 e 6), tudo ou nada, e o pagamento do meio vai para quem assumiu');

// ---------------------------------------------------------------- 4. quem não é admin não troca nada
const sessaoA = { pessoa: equipe.entrar(caminho, CONTA, { pessoaId: A, pin: '1234' }, agora).token };
assert.throws(() => financeiro.mudar(caminho, CONTA, sessaoA, { op: 'contrato.quemVarios', dados: { trocas } }, agora), /só do admin/);
ok('a troca em lote é só do admin');

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\nTudo certo: saída da equipe.');
