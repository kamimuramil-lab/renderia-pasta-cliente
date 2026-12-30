// Modelo básico de tarefas (public/projetos/modelo-basico.js): o servidor aceita inteiro, serve para os três tipos de projeto,
// não leva nada de um escritório para outro e nunca passa por cima de um modelo que já existe.
const assert = require('assert'), fs = require('fs'), path = require('path');
const ModeloBasico = require('../public/projetos/modelo-basico.js');
const { arrumarModelo } = require('../lib/projetos-modelo');
const m = ModeloBasico();
const arrumado = arrumarModelo(m, 'conta');
for (const parte of ['combinado', 'interiores']) {
  assert.deepStrictEqual(arrumado[parte].etapas.map((e) => [e.nome, e.bloco, e.dias, e.atividades.length]), m[parte].etapas.map((e) => [e.nome, e.bloco, e.dias, e.atividades.length]), 'nada foi cortado: ' + parte);
  assert(/ATIVIDADES INICIAIS/.test(m[parte].etapas[0].nome), 'a primeira etapa junta os dois tipos');
  assert.strictEqual(m[parte].etapas.filter((e) => /ATIVIDADES INICIAIS/.test(e.nome)).length, 1);
  for (const e of m[parte].etapas) { assert(e.atividades.length, e.nome); for (const a of e.atividades) assert(a.checklist.length, `${e.nome}: ${a.nome} sem lista`); }
  for (const g of ['reuniao', 'acomp', 'cx']) assert(arrumado[parte].outros[g].length && arrumado[parte].outros[g].every((x) => x.itens.length), g);
}
assert(m.combinado.etapas.some((e) => e.bloco === 'arq') && m.combinado.etapas.some((e) => e.bloco === 'int'), 'o combinado tem as duas partes');
// cada chamada devolve uma cópia: mexer numa não muda a outra
ModeloBasico().combinado.etapas[0].nome = 'x'; assert.strictEqual(ModeloBasico().combinado.etapas[0].nome, m.combinado.etapas[0].nome);
// nada que aponte para fora ou para um escritório
assert(!/https?:|www\.|@|\bRK\b|monday|notion|kuula|whatsapp|R\$/i.test(JSON.stringify(m)), 'só etapas comuns');
// a tela carrega o arquivo antes de quem usa
const pagina = fs.readFileSync(path.join(__dirname, '../public/projetos/index.html'), 'utf8');
assert(pagina.indexOf('/projetos/modelo-basico.js') > 0 && pagina.indexOf('/projetos/modelo-basico.js') < pagina.indexOf('/projetos/modelo.js'));
console.log('teste_modelo_basico OK');
