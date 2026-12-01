// A aba Fotos (seção 'visitas') é só uma lista de links: sem revisão nem status. As outras seções continuam como eram.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const hub = require('../lib/hub');
const ok = (m) => console.log('OK  ' + m);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-sem-versoes-'));
const CAMINHO = path.join(TMP, 'galerias.json');
const DONO = 'dono';
const URL1 = 'https://drive.google.com/drive/folders/abc';
galeria.criarOuAtualizarGaleria(CAMINHO, { projetoId: 'p', licencaUsuario: DONO, nomeProjeto: 'P', clienteUsuario: 'c', clienteSenha: 'abcd' });

const a = hub.adicionarDocumento(CAMINHO, 'p', { secao: 'visitas', titulo: 'Visita 1', url: URL1, revisao: 7, status: 'ANTIGA' }, DONO).documento;
assert.deepStrictEqual([a.status, a.revisao], ['ATUAL', 0]);
const r = hub.adicionarDocumento(CAMINHO, 'p', { secao: 'visitas', titulo: 'Visita 2', url: URL1, substituirIds: [a.id] }, DONO);
assert.deepStrictEqual(r.substituidos, []);
assert.deepStrictEqual(hub.preverSubstituicao(CAMINHO, 'p', { secao: 'visitas' }, DONO), { substituiria: [], revisaoSugerida: 0 });
const docs = () => galeria.buscarGaleriaPorProjeto(CAMINHO, 'p').hub.documentos;
assert.ok(docs().every((d) => d.status === 'ATUAL' && d.revisao === 0));
ok('link novo nasce sem revisão; nenhum link substitui outro, mesmo que um app antigo peça');

// link antigo, guardado como ANTIGA/REV.3: ao editar o nome ele volta a ser um link comum (inclusive vindo de app antigo que manda status)
const estado = JSON.parse(fs.readFileSync(CAMINHO, 'utf8'));
Object.assign(estado.galerias[0].hub.documentos[0], { status: 'ANTIGA', revisao: 3 });
fs.writeFileSync(CAMINHO, JSON.stringify(estado));
const e = hub.editarDocumento(CAMINHO, 'p', a.id, { titulo: 'Visita 1 (fotos)', status: 'REVISAO', revisao: 9 }, DONO).documento;
assert.deepStrictEqual([e.titulo, e.status, e.revisao], ['Visita 1 (fotos)', 'ATUAL', 0]);
ok('editar um link das Fotos não aceita status nem revisão');

// novidade pro cliente: link das Fotos conta mesmo que tenha ficado marcado como antigo
const g = { vistoCliente: { base: '2020-01-01T00:00:00Z', secoes: {} }, hub: { documentos: [
  { id: 'v', secao: 'visitas', status: 'ANTIGA', criadoEm: '2026-01-01T00:00:00Z' },
  { id: 'x', secao: 'executivo', status: 'ANTIGA', criadoEm: '2026-01-01T00:00:00Z' }
] } };
const nov = galeria.novidadesDoCliente(g);
assert.deepStrictEqual(Object.keys(nov), ['visitas']);
ok('novidades: Fotos não olha status; o Executivo continua escondendo o antigo');

// as outras seções seguem com revisão e substituição
const c1 = hub.adicionarDocumento(CAMINHO, 'p', { secao: 'conceitual', titulo: 'A', url: URL1 }, DONO).documento;
const c2 = hub.adicionarDocumento(CAMINHO, 'p', { secao: 'conceitual', titulo: 'B', url: URL1, substituirIds: [c1.id] }, DONO);
assert.deepStrictEqual([c2.documento.revisao, c2.substituidos.length], [1, 1]);
ok('Projeto conceitual continua com revisão e ANTIGA');

const pagina = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'hub.js'), 'utf8');
assert.ok(pagina.includes("const SEM_VERSOES = 'visitas';") && pagina.includes("d.secao === SEM_VERSOES ? '' :") && pagina.includes("docs.map((d) => ({ ...d, status: 'ATUAL' }))"));
const ajuda = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'ajuda.js'), 'utf8');
assert.ok(ajuda.includes("visitas: 'links_fotos'") && ajuda.includes('links_fotos: {'));
const index = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
assert.ok(!index.includes('\u{1F5FA}') && !index.includes(String.fromCodePoint(0x1F5FA)), 'sem o ícone de mapa');
ok('página do cliente: sem REV/status nas Fotos, ajuda própria e sem o ícone de mapa');

fs.rmSync(TMP, { recursive: true, force: true });
console.log('\nTudo certo: aba Fotos sem revisão nem status.');
