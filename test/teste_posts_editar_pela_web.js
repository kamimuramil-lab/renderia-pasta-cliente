// Editar textos e capa do post pelo celular/web: regras no servidor e cópia idêntica do desenho da capa.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const nuvem = require('../lib/posts-nuvem');

const banco = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edweb-')), 'g.json');
galeria.salvarEstado(banco, { galerias: [{ projetoId: 'p1', licencaUsuario: 'ana', nomeProjeto: 'P', fotos: [], categorias: [] }] });
const envia = (nome, r2Key) => nuvem.guardarArquivo(banco, 'ana', 'p1', 'post_1', { nome, r2Key });
envia('capa.jpg', 'k-capa'); envia('base.jpg', 'k-base'); envia('a.jpg', 'k-a');
const itens = [{ nome: 'capa.jpg', frase: 'f0', capa: { base: 'base.jpg', titulo: 'T', estilo: { fonte: 'nao-existe' } } }, { nome: 'a.jpg', frase: 'f1' }];
assert.deepStrictEqual(nuvem.publicar(banco, 'ana', 'p1', 'post_1', { itens, legenda: 'velha' }), [], 'a foto sem texto não é apagada');
const ver = () => nuvem.listar(banco, 'ana', 'p1')[0];
assert.strictEqual(ver().arquivos[0].capa.estilo.fonte, 'playfair', 'valor estranho vira o padrão');

// outra conta não edita
assert.throws(() => nuvem.editarTextos(banco, 'bia', 'p1', 'post_1', { legenda: 'x' }));
assert.throws(() => nuvem.trocarCapa(banco, 'bia', 'p1', 'post_1', { r2Key: 'k', capa: {} }));

nuvem.editarTextos(banco, 'ana', 'p1', 'post_1', { legenda: 'nova', hashtags: 'a b c d e f g', frases: ['n0', 'n1'] });
assert.strictEqual(ver().legenda, 'nova');
assert.deepStrictEqual(ver().hashtags, ['#a', '#b', '#c', '#d', '#e']);
assert.strictEqual(nuvem.trocarCapa(banco, 'ana', 'p1', 'post_1', { r2Key: 'k-nova', capa: { titulo: 'Novo' } }), 'k-capa', 'devolve a imagem antiga para apagar');
assert.strictEqual(ver().arquivos[0].capa.base.r2Key, 'k-base');
assert.strictEqual(ver().arquivos[0].frase, 'n0');

// programa que não viu a edição (inclusive o antigo, que não manda edicaoWeb) reenvia: o editado continua
envia('capa.jpg', 'k-capa2');
const apagar = nuvem.publicar(banco, 'ana', 'p1', 'post_1', { itens, legenda: 'velha' });
assert.strictEqual(ver().legenda, 'nova');
assert.strictEqual(ver().arquivos[0].r2Key, 'k-nova');
assert.strictEqual(ver().arquivos[0].capa.titulo, 'Novo');
assert.ok(!apagar.includes('k-nova') && !apagar.includes('k-base'));
// depois que viu, o que ele manda vale
envia('capa.jpg', 'k-capa3');
nuvem.publicar(banco, 'ana', 'p1', 'post_1', { itens, legenda: 'do computador', edicaoWeb: ver().edicaoWeb });
assert.strictEqual(ver().legenda, 'do computador');

// post sem a foto sem texto não aceita capa nova
nuvem.guardarArquivo(banco, 'ana', 'p1', 'post_2', { nome: 'a.jpg', r2Key: 'z' });
nuvem.publicar(banco, 'ana', 'p1', 'post_2', { itens: [{ nome: 'a.jpg' }] });
assert.throws(() => nuvem.conferirPodeTrocarCapa(banco, 'ana', 'p1', 'post_2'), /capa editável/);

// o desenho da capa e as fontes do site são os mesmos do programa
const app = path.join(__dirname, '..', '..', 'RENDERIA APP', 'renderer');
if (fs.existsSync(app)) {
  const ler = (a) => fs.readFileSync(a);
  assert.ok(ler(path.join(app, 'post-capa.js')).equals(ler(path.join(__dirname, '..', 'public', 'assets', 'js', 'post-capa.js'))), 'post-capa.js igual ao do app');
  const fontes = path.join(app, 'vendor', 'fontes');
  fs.readdirSync(fontes).forEach((n) => assert.ok(ler(path.join(fontes, n)).equals(ler(path.join(__dirname, '..', 'public', 'assets', 'fontes', n))), 'fonte igual: ' + n));
}
console.log('TODOS OS TESTES DE EDITAR O POST PELA WEB PASSARAM');
