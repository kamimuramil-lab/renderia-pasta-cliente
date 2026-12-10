// Resumo da revisão: texto longo do arquiteto, guardado por documento e mostrado fechado na página do cliente.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const hubLib = require('../lib/hub');
const ok = (m) => console.log('OK  ' + m);

const C = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'resumo-')), 'galerias.json');
galeria.criarOuAtualizarGaleria(C, { projetoId: 'p1', nomeProjeto: 'Teste', clienteUsuario: 'cli', clienteSenha: 'segredo123', licencaUsuario: 'arq' });
const LINK = 'https://drive.google.com/file/d/abc/view';
const longo = '*1. Cozinha*\r\n\r\n- Mesa de 8 lugares;\r\n- Lava-louças ao lado da pia.\r\n' + 'x'.repeat(2000);
const novo = hubLib.adicionarDocumento(C, 'p1', { secao: 'conceitual', titulo: 'Conceitual', url: LINK, resumo: longo }, 'arq').documento;
assert.ok(novo.resumo.length > 2000 && novo.resumo.includes('\n- Mesa') && !novo.resumo.includes('\r'), 'guarda o texto longo com as quebras de linha');
const paraCliente = () => hubLib.documentosParaCliente(galeria.buscarGaleriaPorProjeto(C, 'p1').hub.documentos).find((d) => d.id === novo.id);
assert.strictEqual(paraCliente().resumo, novo.resumo);
ok('resumo longo é guardado e chega ao cliente');

hubLib.editarDocumento(C, 'p1', novo.id, { observacao: 'curta' }, 'arq');
assert.strictEqual(paraCliente().resumo, novo.resumo, 'programa antigo (sem o campo) não apaga o resumo');
assert.throws(() => hubLib.editarDocumento(C, 'p1', novo.id, { resumo: 'a'.repeat(6001) }, 'arq'), /Resumo da revisão passa de 6000/);
hubLib.editarDocumento(C, 'p1', novo.id, { resumo: '' }, 'arq');
assert.ok(!('resumo' in paraCliente()), 'apagar o texto remove o campo');
ok('edição: preserva, limita e apaga');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'hub.js'), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const textoDoResumo = new Function('esc', 'return ' + js.match(/function textoDoResumo\(texto\) \{[\s\S]*?\n  \}/)[0])(esc);
const html = textoDoResumo('Intro:\n\n*1. Cozinha*\n\n- Mesa de *8 lugares*;\n- Pia.\n\nPor fim.');
assert.strictEqual(html, '<p>Intro:</p><h4>1. Cozinha</h4><ul><li>Mesa de <b>8 lugares</b>;</li><li>Pia.</li></ul><p>Por fim.</p>');
assert.ok(!/<img|<script/.test(textoDoResumo('<img src=x onerror=alert(1)>\n- <script>x</script>\n*<img>*')), 'HTML digitado vira texto');
ok('página: título, lista, negrito e parágrafos, sem aceitar HTML');
console.log('\nTudo certo: resumo da revisão.');
