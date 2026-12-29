// Aba "Prazos" do dashboard (lib/projetos-prazos.js): etapa atual, responsável, atraso, com o cliente e parado; modelo, arquivado e
// tarefa pessoal ficam de fora; nada de comentário, nota ou valor na resposta. Nomes INVENTADOS.
const assert = require('assert');
const { novo, lib } = require('./utilitarios_tela_projetos');
const arquivados = require('../lib/arquivados');
const ok = (m) => console.log('OK  ' + m);
const HOJE = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const mais = (n) => { const d = new Date(HOJE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const um = (w) => lib.prazos(w.estado, 'a').projetos[0];
const faz = (w, ...operacoes) => lib.mudar(w.estado, 'a', w.tkA, 'pj_teste1', { operacoes });

// começou há 30 dias, 4 etapas de 5 dias: as que já passaram estão atrasadas
let w = novo(4, 2, (d) => { d.inicio = mais(-30); d.uteis = false; });
let p = um(w);
assert.strictEqual(p.situacao, 'atrasado');
assert.deepStrictEqual([p.nome, p.etapas.length, p.feitas], ['Casa', 4, 0]);
assert.ok(p.etapas[0].situacao === 'atrasada' && p.etapas[0].dias > 0 && p.etapas[0].fim < HOJE && p.dias >= p.etapas[0].dias, JSON.stringify(p));
ok('etapa vencida: atrasada, com os dias de atraso');

// a data é a MESMA que a tela das Tarefas mostra
(async () => {
  const A = await w.abrir(w.tkA);
  assert.deepStrictEqual(JSON.parse(A.ev('JSON.stringify(P.etapas.map((e) => [iso(e.de), iso(e.prazo)]))')), p.etapas.map((e) => [e.de, e.fim]));
  ok('as datas são as da tela das Tarefas');

  // responsável pelo nome, nunca o id
  faz(w, { op: 'etapa.mudar', id: 'e0', campos: { resps: [w.bia] } });
  assert.deepStrictEqual(um(w).etapas[0].quem, ['Bia Lima']);
  // feita a primeira etapa
  faz(w, { op: 'tarefa.mudar', id: 't0_0', campos: { feita: true } }, { op: 'tarefa.mudar', id: 't0_1', campos: { feita: true } });
  p = um(w);
  assert.deepStrictEqual([p.etapas[0].feitas, p.etapas[0].total], [2, 2]);
  assert.strictEqual(p.etapas[0].situacao, 'concluida', JSON.stringify(p.etapas[0]));
  assert.ok(p.feitas === 1 && !p.agora.includes(0));
  ok('responsável pelo nome; etapa com tudo feito conta como feita');

  // em dia: começa hoje
  const d = novo(3, 2, (x) => { x.inicio = HOJE; x.uteis = false; });
  assert.deepStrictEqual([um(d).situacao, um(d).agora, um(d).dias, um(d).nAtrasadas], ['dia', [0], 0, 0]);
  // tarefas ainda sem data própria e projeto sem etapa programada
  const s = novo(2, 1, (x) => { x.etapas.forEach((e) => { e.prog = false; }); });
  assert.strictEqual(um(s).situacao, 'sem');
  ok('em dia e sem datas');

  // nada além do necessário, e o que fica de fora
  lib.mudar(d.estado, 'a', d.tkA, 'pj_teste1', { operacoes: [{ op: 'comentario.criar', alvo: 't0_0', id: 'c_segredo1', texto: 'SEGREDO do comentario' }] });
  const txt = JSON.stringify(lib.prazos(d.estado, 'a'));
  assert.ok(!txt.includes('SEGREDO') && !txt.includes(d.ana), txt.slice(0, 300));
  assert.deepStrictEqual(lib.prazos(d.estado, 'outra').projetos, [], 'outra conta não vê nada');
  lib.criarMinha(d.estado, 'a', d.tkA, { nome: 'Tarefa pessoal' });
  assert.strictEqual(lib.prazos(d.estado, 'a').projetos.length, 1, 'tarefa sem projeto não é projeto');
  arquivados.juntar(d.estado, 'a', { pj_teste1: { arquivado: true, em: new Date().toISOString() } });
  assert.strictEqual(lib.prazos(d.estado, 'a').projetos.length, 0, 'arquivado sai');
  ok('sem comentários nem ids; pessoal, arquivado e outra conta ficam de fora');
  console.log('TUDO OK - prazos no dashboard');
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
