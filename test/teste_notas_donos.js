// Dono das notas da equipe (dez/2026): o servidor carimba quem criou; só o admin e o dono apagam; ler, mudar e concluir é de todos.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const notasLib = require('../lib/notas');
const notasMinhas = require('../lib/notas-minhas');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-notas-donos-'));
const arq = path.join(TMP, 'galerias.json');
const est = galeria.lerEstado(arq);
for (const [projetoId, licencaUsuario] of [['p1', 'arq'], ['p2', 'arq'], ['px', 'outra']]) est.galerias.push({ projetoId, licencaUsuario, nomeProjeto: projetoId, fotos: [], categorias: [] });
galeria.salvarEstado(arq, est);

const ana = { id: 'pes_ana', nome: 'Ana', admin: false }, bia = { id: 'pes_bia', nome: 'Bia', admin: false };
const chefe = { id: 'pes_adm', nome: 'Chefe', admin: true };
const nota = (id, extra) => Object.assign({ id, titulo: '', data: '2026-12-17', cor: '', aba: '', texto: id, itens: [] }, extra || {});
const salvar = (quem, notas, removidas, projeto = 'p1', mesclar = true) => notasLib.salvar(arq, projeto, 'arq', notas, new Date(), { mesclar, removidas, quem }).notas;
const ids = (l) => l.map((n) => n.id).sort();
const de = (l, id) => l.find((n) => n.id === id);

// o dono é quem o servidor diz, não o que o aparelho manda
let l = salvar(ana, [nota('nt_a', { autor: { id: 'pes_bia', nome: 'Falso' } })]);
assert.deepStrictEqual(de(l, 'nt_a').autor, { id: 'pes_ana', nome: 'Ana' });
l = salvar(bia, [nota('nt_b', { editada: true })]);
// outra pessoa muda e conclui: pode, e o dono continua o mesmo
l = salvar(bia, [{ ...de(l, 'nt_a'), texto: 'mudado', feita: true, editada: true, autor: undefined }]);
assert.strictEqual(de(l, 'nt_a').texto, 'mudado');
assert.strictEqual(de(l, 'nt_a').autor.id, 'pes_ana');
console.log('ok dono carimbado e todos mudam');

// quem não é dono não apaga (nem com a lista nova, nem substituindo a lista inteira, nem sem dizer quem é)
const rem = (id) => [{ id, rev: de(l, id).rev }];
l = salvar(bia, [], rem('nt_a'));
assert.ok(de(l, 'nt_a'), 'não dona não apaga');
l = salvar(bia, [], [], 'p1', false);
assert.deepStrictEqual(ids(l), ['nt_a', 'nt_b'].filter((x) => x === 'nt_a'), 'na lista substituída saem só as dela');
l = salvar({ antigo: true }, [], rem('nt_a'));
assert.ok(de(l, 'nt_a'), 'programa antigo não apaga nota com dono');
l = salvar(ana, [], rem('nt_a'));
assert.ok(!de(l, 'nt_a'), 'a dona apaga');
l = salvar(ana, [nota('nt_c', { editada: true })]);
l = salvar(chefe, [], rem('nt_c'));
assert.ok(!de(l, 'nt_c'), 'o admin apaga');
console.log('ok só o dono e o admin apagam');

// nota de antes deste controle (sem dono): só o admin, ou o programa antigo como sempre foi
l = salvar(undefined, [nota('nt_velha', { editada: true }), nota('nt_velha2', { editada: true })]);
assert.ok(!de(l, 'nt_velha').autor);
l = salvar(bia, [], rem('nt_velha'));
assert.ok(de(l, 'nt_velha'));
l = salvar(chefe, [], rem('nt_velha'));
assert.ok(!de(l, 'nt_velha'));
l = salvar({ antigo: true }, [], rem('nt_velha2'));
assert.ok(!de(l, 'nt_velha2'));
// celular (senha mestra) e conta sem equipe apagam tudo
l = salvar({ livre: true, celular: true }, [nota('nt_cel', { editada: true })]);
assert.deepStrictEqual(de(l, 'nt_cel').autor, { id: '', nome: 'Celular' });
l = salvar(ana, [nota('nt_d', { editada: true })]);
l = salvar({ livre: true }, [], rem('nt_d'));
assert.ok(!de(l, 'nt_d'));
console.log('ok notas antigas, celular e conta sem equipe');

// mudar de projeto não troca o dono; "veioDe" de outra conta não vale
l = salvar(ana, [nota('nt_m', { editada: true })]);
const criada = de(l, 'nt_m').criadaEm;
let l2 = salvar(chefe, [nota('nt_m', { editada: true, veioDe: { projetoId: 'p1', id: 'nt_m' } })], [], 'p2');
assert.strictEqual(de(l2, 'nt_m').autor.id, 'pes_ana');
assert.strictEqual(de(l2, 'nt_m').criadaEm, criada);
notasLib.salvar(arq, 'px', 'outra', [nota('nt_x', { editada: true })], new Date(), { mesclar: true, quem: { id: 'pes_z', nome: 'Z' } });
l2 = salvar(bia, [nota('nt_y', { editada: true, veioDe: { projetoId: 'px', id: 'nt_x' } })], [], 'p2');
assert.strictEqual(de(l2, 'nt_y').autor.id, 'pes_bia');
console.log('ok mudar de projeto mantém o dono');

// a nota que volta a ser só da pessoa leva título, prazo e a data em que nasceu
const minha = notasMinhas.criar(arq, 'arq', {}, { id: 'nm_volta', texto: 'x', titulo: 'T', prazo: '2026-12-20', criadaEm: criada }).nota;
assert.deepStrictEqual([minha.titulo, minha.prazo, minha.criadaEm], ['T', '2026-12-20', criada]);
console.log('ok volta para a pessoa');

fs.rmSync(TMP, { recursive: true, force: true });
console.log('OK teste_notas_donos');
