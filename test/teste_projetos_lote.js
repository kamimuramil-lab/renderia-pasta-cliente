// MUDAR VÁRIAS TAREFAS DE UMA VEZ (public/projetos/lote.js) e criar tarefa direto em "Minhas tarefas", na tela de verdade
// (utilitarios_tela_projetos) falando com lib/projetos.js. Também: "Desfazer" devolve tudo, e o que não dá diz por quê.
const assert = require('assert');
const { novo } = require('./utilitarios_tela_projetos');
const ok = (m) => console.log('OK  ' + m);
const HOJE = '2026-12-16'; // uma quarta-feira
const t = (sid) => `P.tarefas.find((x) => x.sid === '${sid}')`, e = (sid) => `P.etapas.find((x) => x.sid === '${sid}')`;
const marcar = (c, alvos) => c.ev(`SEL.clear(); [${alvos.join(',')}].forEach((x) => SEL.add(chaveSel(P, x))); desenharLote()`);
const rodar = (c, passos, dia) => c.ev(`rodarLote((t) => ${passos}, ${dia ? `'${dia}'` : 'undefined'})`);
const foto = (w) => JSON.stringify({ t: w.doc().tarefas.map(({ alt, mudou, quando, por, ...x }) => x), e: w.doc().etapas.map(({ alt, mudou, quando, por, ...x }) => x) });
const campo = (w, id, k) => { const d = w.doc(), x = d.tarefas.find((y) => y.id === id) || d.etapas.find((y) => y.id === id); return x[k]; };

(async () => {
  // ---------------- dentro de um projeto
  let w = novo(3, 3, (d) => { d.inicio = '2026-12-14'; }), c = await w.abrir(w.tkA, HOJE);
  // o que o "Desfazer" mostra e faz
  c.ev('globalThis.__desf = null; desfazer = ((base) => (txt, fn) => { if (!LOTE) globalThis.__desf = { txt, fn }; base(txt, fn); })(desfazer)');
  const html = c.els['#tela'].innerHTML;
  assert.ok(html.includes('class="sel-ck"') && !html.includes('data-mudar="feita"'), 'o quadradinho seleciona, não conclui');
  ok('o quadradinho da esquerda virou caixa de seleção');

  await marcar(c, [t('t0_0'), t('t0_1'), t('t1_0')]);
  assert.ok(/3 selecionadas/.test(c.ev('caixaLote.innerHTML')));
  await rodar(c, `[() => mudarStatus(t, 'andamento')]`); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1', 't1_0', 't0_2'].map((x) => campo(w, x, 'status')), ['andamento', 'andamento', 'andamento', '']);
  assert.ok(/3 tarefas mudaram/.test(c.ev('__desf.txt')), c.ev('__desf.txt'));
  ok('status de três de uma vez, gravado no servidor; a que não foi marcada fica como estava');
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1', 't1_0'].map((x) => campo(w, x, 'status')), ['', '', '']);
  ok('"Desfazer" devolve as três');

  // entregue, parado e voltar usam o dia escolhido, sem uma pergunta por tarefa
  let antes = foto(w);
  await marcar(c, [t('t0_0'), t('t0_1')]);
  await rodar(c, `[() => mudarStatus(t, 'entregue')]`, '2026-12-15'); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1'].map((x) => campo(w, x, 'entregas').map((r) => [r.de, r.ate, r.tipo || ''])), [[['2026-12-15', '', '']], [['2026-12-15', '', '']]]);
  assert.strictEqual(c.els['#dialogo'].innerHTML, '', 'nenhuma janela aberta');
  await marcar(c, [t('t0_0'), t('t0_1')]);
  await rodar(c, `[() => mudarStatus(t, 'andamento')]`, '2026-12-16'); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1'].map((x) => campo(w, x, 'entregas')[0].ate), ['2026-12-16', '2026-12-16']);
  ok('entregue ao cliente e de volta, com o dia escolhido na barra e sem perguntar tarefa por tarefa');
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1'].map((x) => [campo(w, x, 'status'), campo(w, x, 'entregas')[0].ate]), [['entregue', ''], ['entregue', '']]);
  ok('desfazer a volta reabre a entrega');

  // concluir: usa o mesmo caminho de sempre
  await marcar(c, [t('t1_0'), t('t1_1')]);
  await rodar(c, `[() => mudarStatus(t, 'feito')]`); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1', 't1_2'].map((x) => campo(w, x, 'feita')), [true, true, false]);
  assert.ok(campo(w, 't1_0', 'feitaPor') === w.ana && campo(w, 't1_0', 'feitaEm'));
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => campo(w, x, 'feita')), [false, false]);
  ok('concluir várias registra quem e quando; desfazer reabre');

  // responsáveis, nome e datas
  await marcar(c, [t('t2_0'), t('t2_1'), e('e2')]);
  await rodar(c, `[() => { t.resps = ['${w.bia}']; }]`); await c.ev('gravar()');
  assert.deepStrictEqual(['t2_0', 't2_1', 'e2'].map((x) => campo(w, x, 'resps')), [[w.bia], [w.bia], [w.bia]]);
  ok('responsável de subtarefas e da tarefa mãe juntas');
  antes = foto(w);
  const de = c.ev(`iso(${e('e1')}.de)`), ate = c.ev(`iso(${e('e1')}.prazo)`), meio = c.ev(`iso(andar(${e('e1')}.de, 1, P.uteis))`);
  await marcar(c, [t('t1_0'), t('t1_1')]);
  await rodar(c, `passosDeData(t, '${de}', '${meio}')`); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => c.ev(`(() => { const d = datasDe(${t(x)}); return iso(d.ini) + ' ' + iso(d.fim); })()`)), [`${de} ${meio}`, `${de} ${meio}`]);
  assert.strictEqual(c.ev(`iso(${e('e1')}.prazo)`), ate, 'a mãe não andou');
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.ok(foto(w) === antes, 'voltou igual');
  ok('datas de duas juntas, sem empurrar a mãe; desfazer deixa o projeto igual ao que era');
  // antes da mãe: não muda, e diz por quê
  await marcar(c, [t('t1_0'), t('t1_1')]);
  c.ev('globalThis.__desf = null'); c.avisos.length = 0;
  await rodar(c, `passosDeData(t, '2026-12-01', '2026-12-02')`); await c.ev('gravar()');
  assert.ok(foto(w) === antes, 'não mudou nada');
  assert.ok(c.ev('__desf') === null && c.avisos.some((a) => /Nada mudou.*começaria antes da tarefa mãe/.test(a)), JSON.stringify(c.avisos));
  ok('data antes da tarefa mãe: nada muda e a tela diz por quê');
  // não programada: uma resposta só, e desfaz
  await marcar(c, [t('t1_0'), t('t1_1')]);
  await rodar(c, `[() => mudarStatus(t, 'np')]`); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => campo(w, x, 'sem')), [true, true]);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => campo(w, x, 'sem')), [false, false]);
  ok('não programada em lote, e desfazer devolve as datas');
  // a seleção não leva o que não está à vista
  c.ev(`ABERTOS.T1 = true; desenhar()`);
  await marcar(c, [t('t1_0'), t('t1_1')]);
  c.ev(`${t('t1_0')}.removida = true; desenhar()`);
  assert.strictEqual(c.ev('selecionadas().length'), 1);
  c.ev(`delete ${t('t1_0')}.removida; ABERTOS.T1 = false; desenhar()`);
  assert.strictEqual(c.ev('SEL.size'), 0, 'fechou o grupo: sai da seleção');
  ok('o que some da tela sai da seleção');
  assert.strictEqual(c.ev('LOTE'), null);

  // ---------------- em "Minhas tarefas", com dois projetos e uma tarefa sem projeto
  w = novo(2, 2, (d) => { d.etapas.forEach((x) => { x.resps = [d.responsavel]; }); });
  w.lib.criar(w.estado, 'a', w.tkA, { ...structuredClone(w.doc()), id: 'pj_teste2', nome: 'Loja', pessoas: [w.ana, w.bia], responsavel: w.ana });
  c = await w.abrir(w.tkA, HOJE, ''); await c.espera(60);
  c.ev('globalThis.__desf = null; desfazer = ((base) => (txt, fn) => { if (!LOTE) globalThis.__desf = { txt, fn }; base(txt, fn); })(desfazer)');
  assert.ok(c.els['#tela'].innerHTML.includes('id="novaMinha"'), 'o campo de tarefa nova aparece');
  assert.deepStrictEqual(c.ev('MEUS_PROJETOS.map((p) => p.nome).join()'), 'Casa,Loja');
  c.ev(`NOVA_MINHA.nome = 'Comprar trena'`); await c.ev('adicionarMinha()');
  c.ev(`NOVA_MINHA.nome = 'Ligar para o gesseiro'; NOVA_MINHA.projeto = 'pj_teste2'`); await c.ev('adicionarMinha()');
  const pessoal = () => w.lib.ver(w.estado, 'a', w.tkA, 'pessoal_' + w.ana).projeto, loja = () => w.lib.ver(w.estado, 'a', w.tkA, 'pj_teste2').projeto;
  assert.deepStrictEqual(pessoal().tarefas.map((x) => [x.nome, x.prazo]), [['Comprar trena', HOJE]]);
  assert.ok(loja().tarefas.some((x) => x.nome === 'Ligar para o gesseiro' && x.grupo === 'avulsa' && x.resps[0] === w.ana));
  assert.ok(c.els['#tela'].innerHTML.includes('Comprar trena') && c.els['#tela'].innerHTML.includes('Sem projeto'));
  assert.strictEqual(c.ev('NOVA_MINHA.nome'), '');
  ok('tarefa nova em Minhas tarefas: sem projeto fica só com a pessoa; com projeto entra nas avulsas dele');

  const chaves = () => c.ev(`[...document.querySelectorAll('#tela .sel-ck')].map((x) => x.dataset.sel)`);
  const de2 = (nome) => c.ev(`(() => { for (const p of PROJETOS) { const x = p.tarefas.find((y) => y.nome === '${nome}'); if (x) return chaveSel(p, x); } return ''; })()`);
  const trena = de2('Comprar trena'), gesso = de2('Ligar para o gesseiro');
  assert.ok(chaves().includes(trena) && chaves().includes(gesso));
  c.ev(`SEL.add('${trena}'); SEL.add('${gesso}'); desenharLote()`);
  await rodar(c, `[() => { t.nome = t.nome + ' (urgente)'; registrar('renomeou'); }, () => mudarStatus(t, 'andamento')]`);
  assert.deepStrictEqual([pessoal().tarefas[0], loja().tarefas.find((x) => /gesseiro/.test(x.nome))].map((x) => [x.nome, x.status]), [['Comprar trena (urgente)', 'andamento'], ['Ligar para o gesseiro (urgente)', 'andamento']]);
  assert.ok(c.ev('P === null && NA_LISTA === null && TELA') === 'minhas', 'continua na lista');
  ok('lote em Minhas tarefas mexe em dois projetos e continua na lista');
  await c.ev('__desf.fn()');
  assert.deepStrictEqual([pessoal().tarefas[0], loja().tarefas.find((x) => /gesseiro/.test(x.nome))].map((x) => [x.nome, x.status]), [['Comprar trena', ''], ['Ligar para o gesseiro', '']]);
  ok('"Desfazer" volta nos dois projetos');

  // levar a tarefa sem projeto para um projeto
  c.ev(`SEL.clear(); SEL.add('${trena}'); desenharLote()`);
  assert.ok(/data-lote-painel="projeto"/.test(c.ev('caixaLote.innerHTML')) && !/data-lote-painel="quem"/.test(c.ev('caixaLote.innerHTML')), 'a sem projeto oferece o projeto, e não o responsável');
  await c.ev(`levarSelecionadas('pj_teste1')`);
  assert.ok(w.doc().tarefas.some((x) => x.nome === 'Comprar trena' && x.grupo === 'avulsa'));
  assert.strictEqual(pessoal().tarefas.filter((x) => !x.removida).length, 0);
  ok('levar para um projeto: sai de "sem projeto" e entra nas avulsas');

  // sem internet no meio: diz que não deu e não perde o estado da tela
  const g2 = de2('Ligar para o gesseiro');
  c.ev(`SEL.clear(); SEL.add('${g2}'); desenharLote()`); c.avisos.length = 0; c.red.fora = true;
  await rodar(c, `[() => mudarStatus(t, 'andamento')]`); c.red.fora = false;
  assert.strictEqual(loja().tarefas.find((x) => /gesseiro/.test(x.nome)).status, '');
  assert.strictEqual(c.ev('LOTE'), null); assert.strictEqual(c.ev('loteIndo'), false);
  ok('sem internet nada muda e a tela não trava');
  console.log('\nTUDO CERTO');
  process.exit(0);
})().catch((err) => { console.error('FALHOU', err); process.exit(1); });
