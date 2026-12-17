// Notas "Só minhas": cada pessoa da equipe só recebe e só mexe nas dela (nem o admin vê as dos outros), e outra conta não chega nelas.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const equipe = require(path.join(__dirname, '..', 'lib', 'equipe'));
const notas = require(path.join(__dirname, '..', 'lib', 'notas-minhas'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-minhas-'));
const estado = path.join(dir, 'dados-galerias.json');
try {
  // conta sem equipe: uma gaveta só, a da conta
  const solo = notas.criar(estado, 'solo', {}, { texto: 'da conta sozinha' }).nota;
  assert.strictEqual(notas.ler(estado, 'solo', {}).notas.length, 1);
  assert.deepStrictEqual(notas.ler(estado, 'outraSolo', {}).notas, []);

  const ini = equipe.iniciar(estado, 'contaA', { nome: 'Ana', senha: 'senha-de-teste' });
  const ana = { pessoa: ini.token }, anaAdmin = { pessoa: ini.token, admin: ini.tokenAdmin };
  const idBia = equipe.salvarPessoa(estado, 'contaA', anaAdmin, null, { nome: 'Bia', pin: '1234' });
  const bia = { pessoa: equipe.entrar(estado, 'contaA', { pessoaId: idBia, pin: '1234' }).token };

  assert.throws(() => notas.ler(estado, 'contaA', {}), (e) => e.status === 401 && e.extra.precisaPessoa, 'com equipe, sem dizer quem é não abre');
  assert.throws(() => notas.ler(estado, 'contaA', { admin: ini.tokenAdmin }), (e) => e.status === 401, 'só o acesso de admin não abre nota de ninguém');

  const daBia = notas.criar(estado, 'contaA', bia, { id: 'nm_bia01', texto: 'segredo da Bia', projetoId: 'proj_1', projetoNome: 'Casa 1' }).nota;
  assert.deepStrictEqual(notas.ler(estado, 'contaA', ana).notas, []);
  assert.deepStrictEqual(notas.ler(estado, 'contaA', anaAdmin).notas, [], 'o admin não vê as da Bia');
  assert.throws(() => notas.salvar(estado, 'contaA', anaAdmin, daBia.id, { texto: 'x' }), (e) => e.status === 404);
  assert.throws(() => notas.excluir(estado, 'contaA', anaAdmin, daBia.id), (e) => e.status === 404);
  assert.strictEqual(notas.ler(estado, 'contaA', bia).notas[0].texto, 'segredo da Bia');

  // outra conta, com o token de uma pessoa da A
  assert.deepStrictEqual(notas.ler(estado, 'contaB', bia).notas, []);
  assert.throws(() => notas.excluir(estado, 'contaB', bia, daBia.id), (e) => e.status === 404);

  // pedido de criar repetido não duplica; campo que não veio continua como estava
  notas.criar(estado, 'contaA', bia, { id: 'nm_bia01', texto: 'segredo da Bia 2' });
  let dela = notas.ler(estado, 'contaA', bia).notas;
  assert.strictEqual(dela.length, 1);
  assert.strictEqual(dela[0].projetoNome, 'Casa 1');
  notas.salvar(estado, 'contaA', bia, daBia.id, { texto: 'mudou só o texto' });
  dela = notas.ler(estado, 'contaA', bia).notas;
  assert.deepStrictEqual([dela[0].texto, dela[0].projetoId], ['mudou só o texto', 'proj_1']);
  assert.throws(() => notas.salvar(estado, 'contaA', bia, daBia.id, { projetoId: '../fora' }), (e) => e.status === 400);
  assert.throws(() => notas.salvar(estado, 'contaA', bia, daBia.id, { texto: 'x'.repeat(9000) }), (e) => e.status === 400);

  // concluir, e a tarefa em que ela virou; app antigo (que não manda os campos) não apaga
  notas.salvar(estado, 'contaA', bia, daBia.id, { feita: true, tarefa: { id: 't_1', projetoId: 'proj_1', lixo: 1 } });
  dela = notas.ler(estado, 'contaA', bia).notas;
  assert.deepStrictEqual([dela[0].feita, dela[0].tarefa, !!dela[0].feitaEm], [true, { id: 't_1', projetoId: 'proj_1' }, true]);
  notas.salvar(estado, 'contaA', bia, daBia.id, { texto: 'programa antigo' });
  assert.strictEqual(notas.ler(estado, 'contaA', bia).notas[0].feita, true);
  notas.salvar(estado, 'contaA', bia, daBia.id, { feita: false, tarefa: { id: '../x' } });
  assert.deepStrictEqual(((n) => [n.feita, n.feitaEm, n.tarefa])(notas.ler(estado, 'contaA', bia).notas[0]), [false, '', null]);

  // arquivo estragado usa o .bak; os dois estragados não viram "nenhuma nota"
  const arq = path.join(notas.pastaDaConta(estado, 'contaA'), idBia + '.json');
  fs.writeFileSync(arq, '{quebrado');
  assert.strictEqual(notas.ler(estado, 'contaA', bia).notas.length, 1);
  fs.writeFileSync(arq + '.bak', '{quebrado');
  assert.throws(() => notas.ler(estado, 'contaA', bia), (e) => e.status === 500);

  notas.apagarConta(estado, 'contaA');
  assert.ok(!fs.existsSync(notas.pastaDaConta(estado, 'contaA')));
  assert.strictEqual(notas.ler(estado, 'solo', {}).notas[0].id, solo.id, 'apagar uma conta não mexe nas outras');
  console.log('ok notas minhas');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
