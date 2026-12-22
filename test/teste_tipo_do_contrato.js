// O "Tipo" do contrato em caixinhas: ler e montar o texto (serviços, outro e pacote). Sem servidor.
const assert = require('assert');
const K = require('../public/financeiro/calculo.js');
const ok = (m) => console.log('OK -', m);

assert.deepStrictEqual(K.partesDoTipo('Interiores + Acompanhamento (Gold)'), { servicos: ['Interiores', 'Acompanhamento'], outro: '', pacote: 'Gold' });
assert.deepStrictEqual(K.partesDoTipo('acompanhamento + interiores'), { servicos: ['Interiores', 'Acompanhamento'], outro: '', pacote: '' });
assert.deepStrictEqual(K.partesDoTipo('Comercial'), { servicos: [], outro: 'Comercial', pacote: '' });
assert.deepStrictEqual(K.partesDoTipo(''), { servicos: [], outro: '', pacote: '' });
assert.deepStrictEqual(K.partesDoTipo(undefined), { servicos: [], outro: '', pacote: '' });
ok('lê o tipo antigo (texto livre) e o novo');

assert.strictEqual(K.montarTipo({ servicos: ['Acompanhamento', 'Arquitetura'], pacote: 'Black' }), 'Arquitetura + Acompanhamento (Black)');
assert.strictEqual(K.montarTipo({ servicos: ['Interiores'], outro: ' Comercial ', pacote: '' }), 'Interiores + Comercial');
assert.strictEqual(K.montarTipo({ servicos: [], pacote: 'Gold' }), '(Gold)');
assert.strictEqual(K.montarTipo({ servicos: ['Consultoria'], pacote: 'Start (x)' }), 'Consultoria (Start x)');
assert.strictEqual(K.montarTipo({}), '');
ok('monta o texto na ordem fixa, sem parênteses dentro do pacote');

for (const tipo of ['Arquitetura + Interiores + Acompanhamento (Premium)', 'Interiores + Comercial', 'Consultoria']) assert.strictEqual(K.montarTipo(K.partesDoTipo(tipo)), tipo);
ok('ler e montar de novo dá o mesmo texto');
