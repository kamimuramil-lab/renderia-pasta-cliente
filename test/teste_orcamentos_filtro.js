// Orçamentos na página do cliente: categoria em bloco (tarja) e filtro dos aprovados. A regra do filtro é rodada de verdade; o visual é conferido no navegador.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', ...p), 'utf8').replace(/\r\n/g, '\n');
const ok = (m) => console.log('OK  ' + m);
const js = ler('js', 'orcamentos.js');
const css = ler('css', 'style.css');

const m = js.match(/const passaNoFiltro = \(i\) => (.*);\n/);
assert.ok(m, 'regra do filtro');
const passa = (filtro) => new Function('filtro', 'i', 'return ' + m[1]).bind(null, filtro);
const itens = ['a_fazer', 'evf', 'em_andamento', 'analise_cliente', 'fechado', 'recusado'].map((status) => ({ status }));
assert.strictEqual(itens.filter(passa('todos')).length, 6);
assert.deepStrictEqual(itens.filter(passa('so_aprovados')).map((i) => i.status), ['fechado']);
assert.ok(itens.filter(passa('sem_aprovados')).every((i) => i.status !== 'fechado') && itens.filter(passa('sem_aprovados')).length === 5);
ok('filtro: Todos, Só aprovados e Ocultar aprovados');
['Todos', 'Ocultar aprovados', 'Só aprovados', 'data-filtro=', 'renderia_orc_filtro_', 'fora do filtro', 'Total do que está aparecendo', 'itensVisiveis().filter(temValor)'].forEach((t) => assert.ok(js.includes(t), t));
ok('botões, lembrança no aparelho, totais e "Somar todos" só do que está na tela');
assert.ok(js.includes('<section class="orc-bloco"><div class="orc-grupo-cab') && js.includes('</section>`;'));
assert.ok(css.includes('.orc-bloco .orc-grupo-cab{ border:0;') && css.includes('.orc-filtro button.ativo'));
ok('cada categoria é um bloco, com a tarja sem linha separando os orçamentos');
console.log('\nTudo certo: orçamentos em bloco e filtro dos aprovados.');
