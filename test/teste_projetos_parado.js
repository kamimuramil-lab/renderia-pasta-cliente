// O status Parado (o cliente pediu para parar): o tempo parado não conta como atraso nem como tempo com o cliente.
const assert = require('assert');
const { novo } = require('./utilitarios_tela_projetos');
const ok = (m) => console.log('OK  ' + m);
const HOJE = '2026-12-16'; // uma quarta-feira
const T = (n) => { const d = new Date(HOJE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const t = (sid) => `P.tarefas.find((x) => x.sid === '${sid}')`, e = (sid) => `P.etapas.find((x) => x.sid === '${sid}')`;
const DE = -60, FIM = -51;
// uma mãe de 10 dias que venceu há 51, com uma subtarefa feita e uma por fazer
const casa = (mexer = () => {}) => novo(3, 2, (d) => {
  d.uteis = false; d.inicio = T(DE); d.etapas.forEach((x) => { x.dur = 10; });
  Object.assign(d.tarefas[0], { feita: true, feitaEm: T(FIM), parada: { ini: T(DE), fim: T(FIM) } });
  mexer(d);
});
const sit = (c, x) => c.ev(`(() => { const x = ${x}; return (x.ehEtapa ? sitEtapa(+x.id.slice(1)) : sit(x)).txt; })()`);
const fim = (c, x) => c.ev(`(() => { const x = ${x}; return iso(x.ehEtapa ? x.prazo : datasDe(x).fim); })()`);
(async () => {
  // ---- o que já estava como Parado
  let w = casa((d) => { d.tarefas[1].status = 'parado'; }), c = await w.abrir(w.tkA, HOJE);
  assert.strictEqual(sit(c, t('t0_1')), 'Parado há 51 dias');
  assert.strictEqual(fim(c, t('t0_1')), HOJE);
  ok('o que já estava como Parado conta desde o fim dela: nenhum dia de atraso');
  assert.strictEqual(fim(c, e('e0')), HOJE);
  assert.strictEqual(sit(c, e('e0')), 'Parado há 51 dias');
  ok('a tarefa mãe em que só falta ela aparece parada, não atrasada');
  assert.strictEqual(c.ev(`iso(${e('e1')}.de)`), T(1));
  ok('a tarefa mãe seguinte começa depois: o cronograma anda junto');
  assert.strictEqual(c.ev(`!rodadaAberta(${t('t0_1')}) && !(${t('t0_1')}.cliente || []).length`), true);
  ok('não entra como tempo com o cliente');
  assert.strictEqual(c.ev(`grupoDe({ cli: false, par: !!pausaAberta(${t('t0_1')}), data: prazoDe(${t('t0_1')}) })`), 'parado');
  ok('em Minhas tarefas vai para o grupo Parado');

  // ---- o dia em que parou vai para o servidor, e a outra pessoa vê igual
  await c.ev('gravar()');
  const guardada = w.doc().tarefas.find((x) => x.id === 't0_1').entregas;
  assert.deepStrictEqual(guardada.map((r) => [r.de, r.ate, r.tipo]), [[T(FIM), '', 'parado']]);
  let b = await w.abrir(w.tkB, HOJE);
  assert.strictEqual(sit(b, t('t0_1')), 'Parado há 51 dias');
  assert.strictEqual(b.ev(`${t('t0_1')}.pausas.length + ' ' + ${t('t0_1')}.cliente.length`), '1 0');
  ok('fica gravado no servidor e a outra pessoa vê igual, sem duplicar');

  // ---- o dia vira: continua sem atrasar
  b = await w.abrir(w.tkB, T(7));
  assert.strictEqual(sit(b, t('t0_1')), 'Parado há 58 dias');
  assert.strictEqual(fim(b, t('t0_1')), T(7));
  ok('uma semana depois continua parada e o Fim andou a semana');

  // ---- o sino não cobra
  const sino = w.lib.sino(w.estado, 'a', w.tkA);
  assert.ok(!sino.resumo.tarefas.some((x) => x.tarefaId === 't0_1'));
  ok('o sino não lista a parada como atrasada');

  // ---- voltou a andar
  c.ev(`voltouAAndar(${t('t0_1')}, '${HOJE}'); desenhar()`);
  assert.strictEqual(c.ev(`${t('t0_1')}.status + '|' + ${t('t0_1')}.pausas.map((r) => r.de + ' ' + r.ate).join()`), `|${T(FIM)} ${HOJE}`);
  assert.strictEqual(fim(c, t('t0_1')), HOJE);
  assert.notStrictEqual(sit(c, t('t0_1')).slice(0, 8), 'Atrasada');
  ok('ao voltar a andar, o tempo parado fica registrado e o Fim vai junto');
  await c.ev('gravar()');
  b = await w.abrir(w.tkB, T(3));
  assert.strictEqual(fim(b, t('t0_1')), HOJE);
  assert.strictEqual(sit(b, t('t0_1')), 'Atrasada 3 dias');
  ok('depois que voltou, se passar do novo Fim aí sim atrasa');

  // ---- marcar agora, dizendo o dia
  w = casa(); c = await w.abrir(w.tkA, HOJE);
  assert.strictEqual(sit(c, t('t0_1')), 'Atrasada 51 dias');
  c.ev(`parar(${t('t0_1')}, '${T(FIM)}')`);
  assert.strictEqual(sit(c, t('t0_1')), 'Parado há 51 dias');
  assert.strictEqual(c.ev(`stTarefa(${t('t0_1')})`), 'parado');
  ok('marcar como Parado dizendo desde que dia tira o atraso');
  w = casa(); c = await w.abrir(w.tkA, HOJE);
  c.ev(`parar(${t('t0_1')}, '${T(-10)}')`);
  assert.strictEqual(fim(c, t('t0_1')), T(FIM + 10));
  ok('se parou depois de já ter vencido, só os dias parados saem da conta');

  // ---- concluir encerra a pausa
  c.ev(`mudarFeita(${t('t0_1')}, true); desenhar()`);
  assert.strictEqual(c.ev(`!pausaAberta(${t('t0_1')}) && ${t('t0_1')}.pausas[0].ate`), HOJE);
  ok('concluir a tarefa encerra o tempo parado');

  // ---- entregar ao cliente encerra a pausa
  w = casa((d) => { d.tarefas[1].status = 'parado'; }); c = await w.abrir(w.tkA, HOJE);
  c.ev(`entregar(${t('t0_1')}, '${T(-2)}')`);
  assert.strictEqual(c.ev(`!pausaAberta(${t('t0_1')}) && !!rodadaAberta(${t('t0_1')}) && stTarefa(${t('t0_1')})`), 'entregue');
  ok('entregar ao cliente encerra o tempo parado e começa o do cliente');

  // ---- a tarefa mãe inteira
  w = casa((d) => { d.etapas[0].status = 'parado'; d.tarefas[0].feita = false; d.tarefas[0].feitaEm = ''; d.tarefas[0].parada = null; }); c = await w.abrir(w.tkA, HOJE);
  assert.strictEqual(c.ev(`daEtapa(0).every((x) => x.status === 'parado' && !!pausaAberta(x))`), true);
  assert.strictEqual(sit(c, e('e0')), 'Parado há 51 dias');
  ok('a tarefa mãe parada leva as subtarefas abertas');
  c.ev(`voltouAAndar(${e('e0')}, '${HOJE}'); desenhar()`);
  assert.strictEqual(c.ev(`!pausaAberta(${e('e0')}) && daEtapa(0).every((x) => !x.status && !pausaAberta(x))`), true);
  ok('e ao voltar a andar, todas voltam');

  // ---- o que não está parado não muda
  w = casa(); c = await w.abrir(w.tkA, HOJE);
  assert.strictEqual(c.ev(`P.tarefas.concat(P.etapas).every((x) => !(x.pausas || []).length)`), true);
  ok('tarefa que não está parada continua atrasando como sempre');
  process.exit(0);
})().catch((x) => { console.error(x); process.exit(1); });
