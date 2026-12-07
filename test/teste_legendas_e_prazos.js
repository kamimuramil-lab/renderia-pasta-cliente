// Legenda por foto (visitas, relatório e item da obra) e campos novos das notas (texto, prazo, concluída):
// quem não manda o campo (página ou programa antigo) não apaga o que já estava guardado.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const galeria = require('../lib/galeria');
const notas = require('../lib/notas');
const obra = require('../lib/obra');
const acomp = require('../lib/acompanhamento');

const caminho = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'leg-')), 'dados.json');
const estado = galeria.lerEstado(caminho);
estado.galerias.push({ projetoId: 'p1', licencaUsuario: 'arq', nomeProjeto: 'CASA', fotos: [], categorias: [] });
galeria.salvarEstado(caminho, estado);
const ok = (m) => console.log('OK  ' + m);

(async () => {
  // notas
  notas.salvar(caminho, 'p1', 'arq', [{ id: 'nt_1', titulo: 'A', texto: 'livre', prazo: '2026-12-01', feita: true, itens: [] }]);
  const antiga = [{ id: 'nt_1', titulo: 'B', itens: [] }];
  let n = notas.salvar(caminho, 'p1', 'arq', antiga).notas[0];
  assert.deepStrictEqual([n.titulo, n.texto, n.prazo, n.feita], ['B', 'livre', '2026-12-01', true]);
  n = notas.salvar(caminho, 'p1', 'arq', [{ id: 'nt_1', titulo: 'B', texto: '', prazo: '', feita: false, itens: [] }]).notas[0];
  assert.deepStrictEqual([n.texto, n.prazo, n.feita], ['', '', false]);
  ok('notas: texto, prazo e concluída; programa antigo não apaga');

  // visitas
  const r = acomp.criarRegistro(caminho, 'p1', { data: '2026-12-01' }, 'arq');
  acomp.registrarFoto(caminho, 'p1', r.id, { fotoId: 'ft_00000001', r2Key: 'k', nome: 'a.jpg', bytes: 10, sha1: 'x' }, 'arq');
  const blocos = (leg) => [{ id: 'bl_00000001', tipo: 'texto', texto: '' }, Object.assign({ id: 'ft_00000001', tipo: 'foto' }, leg === undefined ? {} : { legenda: leg })];
  acomp.salvarRegistro(caminho, 'p1', r.id, { blocos: blocos('Porta da loja') }, 'arq');
  acomp.salvarRegistro(caminho, 'p1', r.id, { blocos: blocos(undefined) }, 'arq');
  const lido = await acomp.obterRegistro(caminho, 'p1', r.id, 'arq');
  assert.strictEqual(lido.blocos.find((b) => b.tipo === 'foto').legenda, 'Porta da loja');
  ok('visitas: legenda guardada e preservada');

  // obra: relatório e item
  const rel = obra.criarRelatorio(caminho, 'p1', { data: '2026-12-01' }, 'arq');
  obra.registrarFotoRelatorio(caminho, 'p1', rel.id, { fotoId: 'ft_00000002', r2Key: 'k2', nome: 'b.jpg', bytes: 10, sha1: 'x' }, 'arq');
  obra.salvarRelatorio(caminho, 'p1', rel.id, { blocos: [{ id: 'ft_00000002', tipo: 'foto', legenda: 'Fachada' }] }, 'arq');
  obra.salvarRelatorio(caminho, 'p1', rel.id, { blocos: [{ id: 'ft_00000002', tipo: 'foto' }] }, 'arq');
  assert.strictEqual((await obra.obterRelatorio(caminho, 'p1', rel.id, 'arq')).blocos.find((b) => b.tipo === 'foto').legenda, 'Fachada');
  const item = await obra.criarItem(caminho, 'p1', { titulo: 'Pedra' }, 'arq');
  obra.registrarFotoItem(caminho, 'p1', item.id, { fotoId: 'ft_00000003', r2Key: 'k3', nome: 'c.jpg', bytes: 10, sha1: 'x' }, 'arq');
  await obra.salvarItem(caminho, 'p1', item.id, { legendas: { ft_00000003: 'Amostra' } }, 'arq');
  await obra.salvarItem(caminho, 'p1', item.id, { titulo: 'Pedra 2' }, 'arq');
  assert.strictEqual((await obra.obterItem(caminho, 'p1', item.id, 'arq')).fotos[0].legenda, 'Amostra');
  ok('obra: legenda no relatório e no item');
})().catch((e) => { console.error(e); process.exit(1); });
