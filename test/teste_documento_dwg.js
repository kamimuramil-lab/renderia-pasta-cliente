// DWG no mesmo documento (dez/2026): o documento da Pasta do Cliente (Original, Conceitual, Executivo) pode ter, além do PDF
// (`url`), o link do arquivo em DWG (`urlDwg`). Mesma revisão e mesmo status; a revisão nova traz os dois links dela.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const galeria = require('../lib/galeria'); const hub = require('../lib/hub');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-dwg-'));
const C = path.join(TMP, 'dados.json'); const DONO = 'arq@teste.com';
galeria.criarOuAtualizarGaleria(C, { projetoId: 'p1', licencaUsuario: DONO, nomeProjeto: 'Casa', clienteUsuario: 'c', clienteSenha: 'senha1234' });
const PDF1 = 'https://drive.google.com/file/d/PDF1/view', DWG1 = 'https://drive.google.com/file/d/DWG1/view';
const PDF2 = 'https://drive.google.com/file/d/PDF2/view', DWG2 = 'https://drive.google.com/file/d/DWG2/view';
const docs = () => galeria.buscarGaleriaPorProjeto(C, 'p1').hub.documentos;

console.log('== 1. PDF + DWG na mesma revisão ==');
const r1 = hub.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'Layout', url: PDF1, urlDwg: DWG1, revisao: 1 }, DONO);
assert.strictEqual(r1.documento.url, PDF1); assert.strictEqual(r1.documento.urlDwg, DWG1); assert.strictEqual(r1.documento.revisao, 1);
assert.strictEqual(docs().length, 1, 'o DWG não cria outro documento');
console.log('OK');

console.log('== 2. Revisão nova com os dois links: a anterior (com os dois) vira ANTIGA ==');
const r2 = hub.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'Layout', url: PDF2, urlDwg: DWG2, substituirIds: [r1.documento.id] }, DONO);
assert.strictEqual(r2.documento.revisao, 2, 'revisão sugerida = 2');
const antigo = docs().find((d) => d.id === r1.documento.id);
assert.strictEqual(antigo.status, 'ANTIGA'); assert.strictEqual(antigo.urlDwg, DWG1, 'a REV.1 guarda o DWG dela');
console.log('OK');

console.log('== 3. Só DWG, depois o PDF; tirar o DWG; não pode ficar sem nenhum ==');
const r3 = hub.adicionarDocumento(C, 'p1', { secao: 'planta_original', titulo: 'Levantamento', url: '', urlDwg: DWG1 }, DONO);
assert.strictEqual(r3.documento.url, ''); assert.strictEqual(r3.documento.urlDwg, DWG1);
let e = hub.editarDocumento(C, 'p1', r3.documento.id, { url: PDF1 }, DONO);
assert.strictEqual(e.documento.url, PDF1); assert.strictEqual(e.documento.urlDwg, DWG1, 'editar só o PDF mantém o DWG');
assert.strictEqual(e.documento.revisao, 0, 'colocar o outro formato não muda a revisão');
e = hub.editarDocumento(C, 'p1', r3.documento.id, { titulo: 'Levantamento atual' }, DONO); // app antigo: não manda urlDwg
assert.strictEqual(e.documento.urlDwg, DWG1, 'quem não manda o campo não apaga o DWG');
e = hub.editarDocumento(C, 'p1', r3.documento.id, { urlDwg: '' }, DONO);
assert.ok(!('urlDwg' in e.documento), 'DWG vazio some do documento');
assert.throws(() => hub.editarDocumento(C, 'p1', r3.documento.id, { url: '' }, DONO), /pelo menos um link|obrigatório/);
assert.strictEqual(docs().find((d) => d.id === r3.documento.id).url, PDF1, 'recusado = nada gravado');
assert.throws(() => hub.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'X', url: '', urlDwg: '' }, DONO), /obrigatório/);
assert.throws(() => hub.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'X', url: PDF1, urlDwg: 'javascript:alert(1)' }, DONO), /DWG inválido/);
assert.throws(() => hub.adicionarDocumento(C, 'p1', { secao: 'visitas', titulo: 'Fotos', url: PDF1, urlDwg: DWG1 }, DONO), /Fotos não tem/);
const ex = hub.adicionarDocumento(C, 'p1', { secao: 'executivo', grupo: 'Pontos e Acionadores', titulo: 'Pontos', url: PDF1, urlDwg: DWG1 }, DONO);
assert.strictEqual(ex.documento.urlDwg, DWG1, 'executivo também aceita');
console.log('OK');

{ const est = JSON.parse(fs.readFileSync(C, 'utf8')); est.galerias[0].vistoCliente = { base: '2020-01-01T00:00:00.000Z', secoes: {} }; fs.writeFileSync(C, JSON.stringify(est)); } // cliente já visitou antes
console.log('== 4. O cliente recebe o DWG (e o documento só com DWG) e vê a novidade ==');
const soDwg = hub.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'Só DWG', url: '', urlDwg: DWG2 }, DONO);
const paraCliente = hub.documentosParaCliente(docs());
assert.ok(paraCliente.find((d) => d.id === soDwg.documento.id), 'documento só com DWG aparece pro cliente');
assert.strictEqual(paraCliente.find((d) => d.id === r2.documento.id).urlDwg, DWG2);
assert.ok(paraCliente.every((d) => !('controleInterno' in d)), 'controle interno continua fora');
const g = galeria.buscarGaleriaPorProjeto(C, 'p1');
const nov = JSON.stringify(galeria.novidadesDoCliente(g));
assert.ok(nov.includes(soDwg.documento.id), 'documento só com DWG conta como novidade');
console.log('OK');

console.log('== 5. Página do cliente: botões PDF e DWG ==');
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'hub.js'), 'utf8');
assert.ok(/hrefSeguro\(d\.urlDwg\)/.test(js), 'lê o link do DWG com a mesma proteção de endereço');
assert.ok(/hrefDwg \? 'PDF' : 'Abrir'/.test(js), 'com DWG o botão do PDF se chama PDF');
assert.ok(/hub-doc-dwg[\s\S]{0,200}DWG ↗/.test(js), 'botão DWG');
assert.ok(/href && \(d\.secao === 'planta_original'/.test(js), 'Apresentar só com PDF');
console.log('OK');
console.log('\nTODOS OS TESTES DO DWG PASSARAM');
