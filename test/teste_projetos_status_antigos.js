// Os status "Em análise" e "Em revisão" saíram: o que estava neles vira "Entregue cliente" (contando o tempo do cliente) e "Em andamento".
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { novo, lib } = require('./utilitarios_tela_projetos');
const ok = (m) => console.log('OK  ' + m);
const t = (sid) => `P.tarefas.find((x) => x.sid === '${sid}')`, e = (sid) => `P.etapas.find((x) => x.sid === '${sid}')`;
(async () => {
  const w = novo(3, 2, (d) => {
    d.etapas[0].status = 'revisao';
    d.tarefas[0].status = 'revisao';
    d.tarefas[1].status = 'analise';
    d.etapas[1].status = 'analise';
  });
  const c = await w.abrir(w.tkA);
  const v = (x) => c.ev(x);
  assert.strictEqual(v(`${e('e0')}.status + ' ' + ${t('t0_0')}.status`), 'andamento andamento');
  ok('Em revisão vira Em andamento, na tarefa mãe e na subtarefa');
  assert.strictEqual(v(`${t('t0_1')}.status + ' ' + JSON.stringify(${t('t0_1')}.cliente.map((r) => [r.de, r.ate]))`), 'entregue [["2026-12-16",null]]');
  assert.strictEqual(v(`${e('e1')}.status + ' ' + JSON.stringify(${e('e1')}.cliente.map((r) => [r.de, r.ate]))`), 'entregue [["2026-12-16",null]]');
  assert.strictEqual(v(`daEtapa(1).every((x) => x.status === 'entregue' && !!rodadaAberta(x))`), true);
  ok('Em análise vira Entregue cliente, com o tempo do cliente contando; a mãe leva as subtarefas abertas');
  assert.strictEqual(v(`daEtapa(2).every((x) => !x.status && !(x.cliente || []).length)`), true);
  ok('o que não estava em nenhum dos dois não muda');
  assert.deepStrictEqual(v(`Object.keys(STATUS).join()`).split(','), ['np', 'afazer', 'andamento', 'parado', 'entregue', 'feito']);
  ok('o menu não oferece mais os dois');
  const rev = w.doc().rev; await c.ev('gravar()');
  assert.strictEqual(w.doc().rev, rev);
  ok('só abrir o projeto não grava nada');
  process.exit(0);
})().catch((x) => { console.error(x); process.exit(1); });
