// Reuniões e Visitas (etapa 2): cada nota tem título e checklist; página antiga (em cache) não apaga o que não conhece.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const acomp = require('../lib/acompanhamento');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visitas-'));
  const dados = path.join(dir, 'dados.json');
  galeria.salvarEstado(dados, { galerias: [{ projetoId: 'p1', licencaUsuario: 'a', nomeProjeto: 'Casa', fotos: [], categorias: [] }] });
  const r = acomp.criarRegistro(dados, 'p1', { data: '2026-12-07', loja: 'Loja X' }, 'a');
  const ler = () => acomp.obterRegistro(dados, 'p1', r.id, 'a');
  const id = (await ler()).blocos[0].id;
  const salvar = (bloco) => acomp.salvarRegistro(dados, 'p1', r.id, { blocos: [Object.assign({ id, tipo: 'texto' }, bloco)] }, 'a');

  salvar({ texto: 'oi', titulo: 'Pisos', checklist: [{ texto: 'pedir amostra', feito: false }, { texto: 'medir', feito: true }] });
  let b = (await ler()).blocos[0];
  assert.strictEqual(b.titulo, 'Pisos');
  assert.deepStrictEqual(b.checklist.map((c) => [c.texto, c.feito]), [['pedir amostra', false], ['medir', true]]);

  salvar({ texto: 'só o texto, como a página antiga manda' });
  b = (await ler()).blocos[0];
  assert.strictEqual(b.titulo, 'Pisos', 'título mantido');
  assert.strictEqual(b.checklist.length, 2, 'checklist mantido');

  salvar({ texto: 'x', titulo: '', checklist: [] });
  b = (await ler()).blocos[0];
  assert.strictEqual(b.titulo, ''); assert.deepStrictEqual(b.checklist, [], 'apagar de propósito funciona');
  assert.throws(() => salvar({ texto: '', checklist: 'errado' }));
  assert.throws(() => salvar({ texto: '', checklist: Array.from({ length: 101 }, () => ({ texto: 'a' })) }));
  console.log('OK  título e checklist das notas das visitas');

  const ler2 = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
  const html = ler2('public', 'acompanhamento.html'), js = ler2('public', 'assets', 'js', 'acompanhamento.js');
  ['btnPdfVisitas', 'pdfDe', 'pdfAte', 'btnPdfGerar', 'btnPdfRegistro', 'btnPdfEnviar', 'btnPdfBaixar', 'pdfPronto', 'painelPdf', 'btnPdfTodos', 'btnPdfCancelar', 'pdfNome'].forEach((i) => assert.ok(html.includes(`id="${i}"`) && js.includes(`'${i}'`), i));
  assert.ok(html.includes('visitas-pdf.js') && html.includes('pdf-arquivo.js') && html.includes('Reuniões e Visitas'));
  console.log('OK  página das visitas com o PDF');
})().catch((e) => { console.error(e); process.exit(1); });
