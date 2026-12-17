// PROJETOS ARQUIVADOS (lib/arquivados.js): a marca vale para a conta toda. As tarefas saem de "Minhas tarefas" e do sino, o dashboard sabe
// quais são, vale a mudança mais nova e uma conta nunca vê nem muda a lista da outra.
const assert = require('assert');
const path = require('path');
const arquivados = require('../lib/arquivados');
const { novo } = require('./utilitarios_tela_projetos');
const ok = (m) => console.log('OK  ' + m);

const w = novo(2, 2), { lib, estado, tkA } = w;
assert.ok(lib.minhas(estado, 'a', tkA).docs.some((d) => d.id === 'pj_teste1'));

arquivados.juntar(estado, 'a', { pj_teste1: { arquivado: true, em: '2026-12-10T10:00:00.000Z' } });
assert.deepStrictEqual([...arquivados.ids(estado, 'a')], ['pj_teste1']);
assert.ok(!lib.minhas(estado, 'a', tkA).docs.some((d) => d.id === 'pj_teste1'), 'saiu de Minhas tarefas');
assert.strictEqual(lib.listar(estado, 'a', tkA).projetos.find((p) => p.id === 'pj_teste1').arquivado, true);
assert.ok(lib.ver(estado, 'a', tkA, 'pj_teste1').projeto.tarefas.length, 'o projeto continua inteiro e abre');
assert.ok(!JSON.stringify(lib.sino(estado, 'a', tkA)).includes('pj_teste1'), 'saiu do sino');
ok('arquivado: fora das listas gerais, e nada é apagado');

arquivados.juntar(estado, 'a', { pj_teste1: { arquivado: false, em: '2026-12-09T10:00:00.000Z' } });
assert.strictEqual(arquivados.ids(estado, 'a').size, 1, 'mudança antiga não desfaz a nova');
arquivados.juntar(estado, 'a', { pj_teste1: { arquivado: false, em: '' } });
assert.strictEqual(arquivados.ids(estado, 'a').size, 1, 'marca sem hora não passa por cima');
arquivados.juntar(estado, 'a', { pj_teste1: { arquivado: false, em: '2026-12-11T10:00:00.000Z' } });
assert.strictEqual(arquivados.ids(estado, 'a').size, 0);
assert.ok(lib.minhas(estado, 'a', tkA).docs.some((d) => d.id === 'pj_teste1'), 'desarquivado volta');
arquivados.juntar(estado, 'a', { pj_teste1: { arquivado: true, em: '2999-01-01T00:00:00.000Z' } });
assert.ok(arquivados.ler(estado, 'a').pj_teste1.em < '2990', 'relógio adiantado não trava a marca');
ok('vale a mudança mais nova');

assert.deepStrictEqual(arquivados.ler(estado, 'outra conta'), {});
arquivados.juntar(estado, 'outra conta', { pj_teste1: { arquivado: false, em: new Date().toISOString() }, '../fora': { arquivado: true, em: '' }, __proto__x: null });
assert.strictEqual(arquivados.ids(estado, 'a').size, 1, 'a outra conta não mexe na minha');
assert.deepStrictEqual(Object.keys(arquivados.ler(estado, 'outra conta')), ['pj_teste1'], 'id estranho não entra');
ok('cada conta só enxerga e muda a própria lista');

const dash = require('../lib/dashboard'), galeria = require('../lib/galeria');
const g = galeria.lerEstado(estado);
g.galerias = [{ projetoId: 'pj_teste1', nomeProjeto: 'Casa', licencaUsuario: 'a', fotos: [] }, { projetoId: 'pj_dois', nomeProjeto: 'Loja', licencaUsuario: 'a', fotos: [] }];
galeria.salvarEstado(estado, g);
assert.deepStrictEqual(dash.listarProjetos(estado, 'a').map((p) => [p.nome, !!p.arquivado]), [['Casa', true], ['Loja', false]]);
ok('o dashboard sabe quais vão para a aba Arquivados');
console.log('\nTUDO CERTO');
process.exit(0);
