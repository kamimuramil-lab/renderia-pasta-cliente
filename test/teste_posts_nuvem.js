// Posts prontos na nuvem: envio, publicação, pedido do celular que não duplica e exclusão que não volta.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const nuvem = require('../lib/posts-nuvem');
const galeria = require('../lib/galeria');

const base = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'postnuvem-')), 'galerias.json');
galeria.salvarEstado(base, { galerias: [{ projetoId: 'p1', licencaUsuario: 'ana', nomeProjeto: 'P', fotos: [], categorias: [], pedidosPost: [{ id: 'ped_1', postId: 'post_1_1', estado: 'pronto', imagens: [{ r2Key: 'pedido.jpg' }] }] }] });
assert.throws(() => nuvem.guardarArquivo(base, 'outro', 'p1', 'post_1_1', { nome: 'a.jpg', r2Key: 'k' }), 'outra conta não grava');
assert.strictEqual(nuvem.guardarArquivo(base, 'ana', 'p1', 'post_1_1', { nome: 'a.jpg@1', r2Key: 'k1' }), null);
assert.deepStrictEqual(nuvem.listar(base, 'ana', 'p1'), [], 'incompleto não aparece');
assert.throws(() => nuvem.publicar(base, 'ana', 'p1', 'post_1_1', { itens: [{ nome: 'falta.jpg' }] }), /Falta enviar/);
let apagar = nuvem.publicar(base, 'ana', 'p1', 'post_1_1', { formato: 'foto', legenda: 'oi', itens: [{ nome: 'a.jpg@1', frase: 'f' }] });
assert.deepStrictEqual(apagar, ['pedido.jpg'], 'o pedido do celular sai e não duplica');
assert.strictEqual(nuvem.listar(base, 'ana', 'p1')[0].legenda, 'oi');
assert(galeria.chavesDaGaleriaPorTipo(galeria.lerEstado(base).galerias[0]).fotos.includes('k1'), 'conta no espaço e na exclusão');
nuvem.guardarArquivo(base, 'ana', 'p1', 'post_1_1', { nome: 'a.jpg@2', r2Key: 'k2' });
apagar = nuvem.publicar(base, 'ana', 'p1', 'post_1_1', { itens: [{ nome: 'a.jpg@2' }] });
assert.deepStrictEqual(apagar, ['k1'], 'imagem refeita: a antiga sai');
assert.deepStrictEqual(nuvem.excluir(base, 'ana', 'p1', 'post_1_1'), ['k2']);
assert.throws(() => nuvem.guardarArquivo(base, 'ana', 'p1', 'post_1_1', { nome: 'a.jpg@3', r2Key: 'k3' }), (e) => e.status === 410, 'excluído não volta');
console.log('TODOS OS TESTES DOS POSTS NA NUVEM PASSARAM');

// refazer uma imagem pelo celular
const pedidos = require('../lib/pedidos-post');
nuvem.guardarArquivo(base, 'ana', 'p1', 'post_2_2', { nome: 'a.jpg@1', r2Key: 'r1' });
nuvem.publicar(base, 'ana', 'p1', 'post_2_2', { itens: [{ nome: 'a.jpg@1', refazivel: true }] });
assert.throws(() => pedidos.criarRefazer(base, 'p1', 'post_2_2', { nome: 'x', provedor: 'google', modelo: 'm' }, 'ana'), /não pode ser refeita/);
const ped = pedidos.criarRefazer(base, 'p1', 'post_2_2', { nome: 'a.jpg@1', provedor: 'google', modelo: 'm' }, 'ana');
assert.strictEqual(pedidos.criarRefazer(base, 'p1', 'post_2_2', { nome: 'a.jpg@1', provedor: 'google', modelo: 'm' }, 'ana').id, ped.id, 'toque repetido não paga duas vezes');
const perg = { computador: 'pc-teste-0001', projetos: ['p1'], provedores: { google: { modelos: [{ id: 'm' }] } } };
assert.strictEqual(pedidos.proximo(base, 'ana', perg), null, 'programa antigo não recebe');
assert.strictEqual(pedidos.proximo(base, 'ana', Object.assign({ sabeRefazer: true }, perg)).id, ped.id);
pedidos.concluir(base, 'ana', 'p1', ped.id, { computador: 'pc-teste-0001' });
assert(!galeria.lerEstado(base).galerias[0].pedidosPost.some((p) => p.id === ped.id));
console.log('REFAZER PELO CELULAR: OK');

// marca de "postado" e lista da conta
assert.throws(() => nuvem.marcarPostado(base, 'outro', 'p1', 'post_2_2', true), 'outra conta não marca');
assert.throws(() => nuvem.marcarPostado(base, 'ana', 'p1', 'post_9_9', true), (e) => e.status === 404);
const quando = nuvem.marcarPostado(base, 'ana', 'p1', 'post_2_2', true);
assert(quando && nuvem.listarDaConta(base, 'ana')[0].posts[0].postadoEm === quando);
nuvem.publicar(base, 'ana', 'p1', 'post_2_2', { itens: [{ nome: 'a.jpg@1' }] });
assert.strictEqual(nuvem.listar(base, 'ana', 'p1')[0].postadoEm, quando, 'reenviar o post não apaga a marca');
assert.strictEqual(nuvem.marcarPostado(base, 'ana', 'p1', 'post_2_2', false), null);
assert(!('postadoEm' in nuvem.listar(base, 'ana', 'p1')[0]));
assert.deepStrictEqual(nuvem.listarDaConta(base, 'outro'), []);
console.log('MARCA DE POSTADO: OK');

// o gerador com que o post foi feito (o "Refazer" do celular usa o mesmo)
const geradorDe = () => nuvem.listar(base, 'ana', 'p1').find((p) => p.id === 'post_2_2').provedor;
assert.strictEqual(geradorDe(), null, 'post sem a informação');
nuvem.publicar(base, 'ana', 'p1', 'post_2_2', { provedor: 'magnific', itens: [{ nome: 'a.jpg@1' }] });
assert.strictEqual(geradorDe(), 'magnific');
nuvem.publicar(base, 'ana', 'p1', 'post_2_2', { itens: [{ nome: 'a.jpg@1' }] });
assert.strictEqual(geradorDe(), 'magnific', 'programa antigo não apaga');
nuvem.publicar(base, 'ana', 'p1', 'post_2_2', { provedor: 'outro', itens: [{ nome: 'a.jpg@1' }] });
assert.strictEqual(geradorDe(), 'magnific', 'valor estranho não entra');
console.log('GERADOR DO POST: OK');
