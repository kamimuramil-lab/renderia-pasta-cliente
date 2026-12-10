// Apresentação com mais de uma planta (cada planta seguida das imagens dela, escolha de quais apresentar, volta à planta)
// e capa automática do ambiente (a 1ª imagem, salvo "sem capa" ou outra escolhida).
const assert = require('assert');
const C = require('../public/assets/js/lousa-capas.js');
const A = require('../public/assets/js/apresentar.js');
const galeria = require('../lib/galeria.js');
const ok = (m) => console.log('OK  ' + m);

// ---------- capa ----------
const f = (id, extra) => Object.assign({ id, categoriaId: 'c1', ordem: 0, tipo: 'fixa' }, extra);
const fotos = [f('b', { ordem: 2 }), f('pano', { ordem: 0, tipo: '360' }), f('velha', { ordem: 0, arquivada: true }), f('a', { ordem: 1 }), f('outra', { categoriaId: 'c2', ordem: 0 })];
const capa = (moodFotoId) => { const r = galeria.capaDaCategoria({ id: 'c1', moodFotoId }, fotos); return r && r.id; };
assert.strictEqual(capa(null), 'a', 'sem escolha: a 1ª imagem (nem 360° nem arquivada)');
assert.strictEqual(capa(undefined), 'a');
assert.strictEqual(capa('b'), 'b', 'a escolhida vence');
assert.strictEqual(capa('sem'), null, '"sem capa" é respeitado');
assert.strictEqual(capa('apagada'), 'a', 'a escolhida foi apagada: volta ao automático');
assert.strictEqual(galeria.capaDaCategoria({ id: 'vazio' }, fotos), null);
ok('capa do ambiente: automática, escolhida ou sem capa');

// ---------- plantas ----------
const foto = (id, plantaId, extra) => Object.assign({ id, nomeExibicao: id, url: 'u-' + id, tipo: 'fixa' }, plantaId ? { plantaId } : {}, extra);
const base = {
  nomeProjeto: 'X', quando: new Date(2026, 0, 1),
  plantas: [{ id: 'p1', nome: 'Térreo', url: 'u-p1' }, { id: 'p2', nome: 'Superior', url: 'u-p2' }],
  ambientes: [
    { id: 'suite', nome: 'Suíte', moodUrl: 'm-suite', fotos: [foto('s1', 'p2'), foto('s2')] },
    { id: 'sala', nome: 'Sala', moodUrl: 'm-sala', fotos: [foto('a', 'p1'), foto('b', 'p1', { tipo: '360' })] },
    { id: 'escada', nome: 'Escada', moodUrl: null, fotos: [foto('e1', 'p1'), foto('e2', 'p2')] },
    { id: 'fachada', nome: 'Fachada', moodUrl: null, fotos: [foto('z')] }
  ]
};
const chaves = (r) => r.map((i) => i.chave);
const tudo = C.montarRoteiro(base);
assert.deepStrictEqual(chaves(tudo), ['capa_projeto',
  'planta_p1', 'capa_sala', 'foto_a', 'foto_b', 'capa_escada', 'foto_e1',
  'planta_p2', 'capa_suite', 'foto_s1', 'foto_s2', 'capa_escada@p2', 'foto_e2',
  'capa_fachada', 'foto_z']);
ok('cada planta seguida das imagens dela; imagem sem ícone acompanha o ambiente; sem planta vai para o final');
assert.deepStrictEqual(chaves(C.montarRoteiro({ ...base, escolha: ['p2'] })), ['capa_projeto', 'planta_p2', 'capa_suite', 'foto_s1', 'foto_s2', 'capa_escada', 'foto_e2']);
assert.deepStrictEqual(chaves(C.montarRoteiro({ ...base, escolha: ['sem'] })), ['capa_projeto', 'capa_fachada', 'foto_z']);
assert.ok(C.montarRoteiro({ ...base, escolha: ['p2'] })[0].capa.rodape.endsWith('2 ambientes · 3 imagens'));
ok('escolha: só uma planta, ou só as imagens sem planta');
const rot = (chave) => tudo.find((i) => i.chave === chave);
assert.strictEqual(rot('capa_escada').capa.rotulo, rot('capa_escada@p2').capa.rotulo, 'ambiente dividido mantém o número');
assert.deepStrictEqual(['foto_a', 'foto_b', 'foto_s2', 'foto_e2', 'foto_z'].map((k) => rot(k).plantaChave), ['planta_p1', 'planta_p1', 'planta_p2', 'planta_p2', undefined]);
const volta = (k) => { const i = A.indiceDaPlanta(tudo, tudo.findIndex((x) => x.chave === k)); return i < 0 ? null : tudo[i].chave; };
assert.deepStrictEqual(['foto_b', 'foto_e2', 'planta_p1', 'foto_z', 'capa_projeto'].map(volta), ['planta_p1', 'planta_p2', null, null, null]);
ok('botão: cada imagem (e 360°) volta para a planta dela; planta e imagem sem planta não têm botão');
assert.deepStrictEqual(A.agrupar(tudo).map((g) => g.grupo), ['Início', 'Térreo', 'Sala', 'Escada', 'Superior', 'Suíte', 'Escada', 'Fachada']);
const uma = C.montarRoteiro({ ...base, plantas: [base.plantas[0]] });
assert.deepStrictEqual(chaves(uma).slice(0, 3), ['capa_projeto', 'planta_p1', 'capa_suite'], 'com uma planta só, a ordem dos ambientes não muda');
assert.ok(uma.slice(2).every((i) => i.plantaChave === 'planta_p1'));
ok('coluna de miniaturas agrupada; com uma planta só continua como antes');
console.log('\nTudo certo: apresentação por planta e capa automática.');
