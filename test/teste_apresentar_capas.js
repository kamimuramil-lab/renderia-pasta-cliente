// Apresentação do Projeto criativo: roteiro (capa do projeto, plantas, capa + imagens de cada ambiente), grupos da coluna de miniaturas,
// quebra do título das capas e renovação dos links das capas. O desenho das capas e a coluna foram conferidos no navegador.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../public/assets/js/lousa-capas.js');
const A = require('../public/assets/js/apresentar.js');
const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', 'public', ...p), 'utf8');
const ok = (m) => console.log('OK  ' + m);

const foto = (id, extra) => Object.assign({ id, nomeExibicao: 'Foto ' + id, url: 'u-' + id, tipo: 'fixa' }, extra);
const base = {
  nomeProjeto: ' CASA ESF ', escritorio: 'Estúdio X', logoUrl: 'u-logo', quando: new Date(2026, 10, 30),
  plantas: [{ id: 'p1', nome: 'Térreo', url: 'u-p1' }],
  nomeDaFoto: (f) => f.nomeExibicao,
  ambientes: [
    { id: 'c1', nome: 'Sala', moodUrl: 'u-mood1', fotos: [foto('a'), foto('b', { tipo: '360' }), foto('c')] },
    { id: 'c2', nome: 'Só 360', moodUrl: 'u-mood2', fotos: [foto('d', { tipo: '360' })] },
    { id: 'c3', nome: 'Cozinha', moodUrl: null, fotos: [foto('e')] },
    { id: null, nome: 'Outras fotos', moodUrl: null, fotos: [foto('f')] }
  ]
};
const r = C.montarRoteiro(base);
assert.deepStrictEqual(r.map((i) => i.chave), ['capa_projeto', 'planta_p1', 'capa_c1', 'foto_a', 'foto_b', 'foto_c', 'capa_c2', 'foto_d', 'capa_c3', 'foto_e', 'capa_soltas', 'foto_f']);
assert.deepStrictEqual(r.filter((i) => i.tipo === 'capa').map((i) => [i.capa.modelo, i.capa.titulo, i.capa.rotulo || '', i.capa.rodape]), [
  ['projeto', 'CASA ESF', '', '30 de novembro de 2026 · 4 ambientes · 6 imagens'],
  ['ambiente', 'Sala', 'Ambiente 01', '3 imagens'],
  ['ambiente', 'Só 360', 'Ambiente 02', '1 imagem'],
  ['ambiente', 'Cozinha', 'Ambiente 03', '1 imagem'],
  ['ambiente', 'Outras fotos', 'Ambiente 04', '1 imagem']
]);
ok('roteiro: capa do projeto, plantas e cada ambiente com a sua capa; e o 360° como página própria');
assert.deepStrictEqual(r.filter((i) => i.tipo === '360').map((i) => i.chave), ['foto_b', 'foto_d']);
assert.deepStrictEqual(r[0].imagem, { chave: 'foto_a', url: 'u-a' }); assert.deepStrictEqual(r[0].logo, { chave: 'logo', url: 'u-logo' }); assert.strictEqual(r[0].capa.escritorio, 'Estúdio X');
assert.deepStrictEqual(r[2].imagem, { chave: 'mood_c1', url: 'u-mood1' }); assert.strictEqual(r[8].imagem, null, 'ambiente sem foto de capa: só o nome');
assert.deepStrictEqual(A.agrupar(r).map((g) => [g.grupo, g.indices]), [['Início', [0]], ['Plantas', [1]], ['Sala', [2, 3, 4, 5]], ['Só 360', [6, 7]], ['Cozinha', [8, 9]], ['Outras fotos', [10, 11]]]);
ok('capas: foto do projeto, foto de capa do ambiente e logo; a coluna agrupa por ambiente');

const soSoltas = C.montarRoteiro({ nomeProjeto: 'X', quando: new Date(2026, 0, 1), ambientes: [{ id: null, nome: 'Outras fotos', fotos: [foto('a'), foto('b')] }] });
assert.deepStrictEqual(soSoltas.map((i) => i.chave), ['capa_projeto', 'foto_a', 'foto_b']);
assert.strictEqual(soSoltas[0].capa.rodape, '1 de janeiro de 2026 · 2 imagens'); assert.strictEqual(soSoltas[1].grupo, 'Imagens'); assert.strictEqual(soSoltas[0].logo, null);
assert.deepStrictEqual(C.montarRoteiro({ nomeProjeto: 'X', plantas: [{ id: 'p', url: 'u' }], ambientes: [] }).map((i) => i.chave), ['planta_p'], 'sem imagens não há capa');
assert.deepStrictEqual(C.montarRoteiro({ nomeProjeto: 'X', plantas: [], ambientes: [{ id: 'c', nome: 'Só 360', fotos: [foto('z', { tipo: '360' })] }] }).map((i) => i.chave), ['capa_projeto', 'capa_c', 'foto_z']);
ok('sem ambientes criados não há capa "Outras fotos"; sem imagens não há capa do projeto');

// links vencidos também nas capas
A.trocarLinks(r, { foto_a: 'n-a', mood_c1: 'n-mood', logo: 'n-logo' });
assert.deepStrictEqual([r[0].imagem.url, r[0].logo.url, r[2].imagem.url, r[3].url, r[4].url], ['n-a', 'n-logo', 'n-mood', 'n-a', 'u-b']);
assert.strictEqual(A.refDaMiniatura(r[0]).url, 'n-a'); assert.strictEqual(A.refDaMiniatura(r[3]).url, 'n-a'); assert.strictEqual(A.refDaMiniatura(r[8]), null);
assert.strictEqual(A.refDaMiniatura({ tipo: 'doc', url: 'rota-do-drive' }), null, 'documento do Drive não vira <img>');
ok('links vencidos: capas e miniaturas recebem o endereço novo');

// título comprido
const medir = (t) => t.length * 10;
assert.deepStrictEqual(C.quebrarLinhas(medir, 'Residência  da   família Silva', 120), ['Residência', 'da família', 'Silva']);
assert.deepStrictEqual(C.quebrarLinhas(medir, 'Supercalifragilistico ok', 100), ['Supercalifragilistico', 'ok']);
assert.deepStrictEqual(C.quebrarLinhas(medir, '', 100), []);
const medirCom = (tam) => (t) => t.length * tam * 0.6;
const curto = C.ajustarTitulo(medirCom, 'CASA', 680, 92, 44, 3);
assert.deepStrictEqual(curto, { tamanho: 92, linhas: ['CASA'] });
const longo = C.ajustarTitulo(medirCom, 'Apartamento de veraneio da família Albuquerque Vasconcelos', 680, 92, 44, 3);
assert.ok(longo.tamanho < 92 && longo.linhas.length <= 3 && longo.linhas.join(' ') === 'Apartamento de veraneio da família Albuquerque Vasconcelos' && longo.linhas.every((l) => medirCom(longo.tamanho)(l) <= 680), JSON.stringify(longo));
assert.ok(C.ajustarTitulo(medirCom, 'palavra '.repeat(80), 300, 92, 44, 3).linhas.length <= 3, 'nunca passa de 3 linhas');
ok('título das capas: quebra em linhas e diminui a letra quando é comprido');

// ligações
const html = ler('index.html'); const main = ler('assets', 'js', 'main.js'); const mod = ler('assets', 'js', 'apresentar.js'); const css = ler('assets', 'css', 'lousa.css');
assert.ok(html.indexOf('assets/js/lousa-capas.js') > 0 && html.indexOf('assets/js/lousa-capas.js') < html.indexOf('assets/js/apresentar.js'));
assert.ok(main.includes("mapa['mood_' + n.id] = n.moodUrl") && main.includes('mapa.logo = logoDaCapa(nova)'), 'a renovação entrega os links das capas e do logo');
assert.ok(mod.includes('id="lousaMinis"') && mod.includes('id="lousaMinisBtn"') && mod.includes('aoFalharMiniatura') && mod.includes('desenharMiniaturas();'), 'coluna de miniaturas ligada');
assert.ok(mod.includes('esc(g.grupo)') && mod.includes('esc(S.itens[i].rotulo)') && mod.includes('esc(item.capa.titulo)') && mod.includes('esc(ref.url)'), 'nomes digitados pelo arquiteto são escapados');
assert.ok(mod.includes('<img crossorigin="anonymous" loading="lazy"'), 'miniaturas só carregam quando aparecem, sem sujar o cache de CORS');
assert.ok(css.includes('.lousa.sem-miniaturas .lousa-minis, .lousa.uma-pagina .lousa-minis'), 'a coluna esconde pelo botão e quando há uma página só');
ok('ligações: script, renovação, coluna, textos escapados');
console.log('\nTudo certo: capas e miniaturas da apresentação.');
