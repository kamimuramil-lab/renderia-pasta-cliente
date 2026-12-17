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

  // ---------------- ordem dos botões, todos os status, comentário, ligação, horário e excluir
  w = novo(3, 3, (d) => { d.inicio = '2026-12-14'; }); c = await w.abrir(w.tkA, HOJE);
  c.ev('globalThis.__desf = null; desfazer = ((base) => (txt, fn) => { if (!LOTE) globalThis.__desf = { txt, fn }; base(txt, fn); })(desfazer)');
  const clique = async (dados) => { c.ouvintes.click.forEach((f) => f({ target: { closest: (s) => (s === '[data-lote]' && dados.lote) || (s === '[data-lote-painel]' && dados.lotePainel) ? { dataset: dados } : null } })); await c.espera(80); };
  const campos = {}; c.ev('globalThis.__campos = {}');
  c.ctx.document.getElementById = (id) => (id in c.ctx.__campos ? { value: c.ctx.__campos[id] } : null);
  const escrever = (o) => { c.ctx.__campos = o; };
  await marcar(c, [t('t0_0'), t('t0_1')]);
  const barra = c.ev('caixaLote.innerHTML'), ondeEsta = (x) => barra.indexOf(x);
  const ordem = ['data-lote-painel="quem"', 'data-lote-painel="data"', 'data-lote-painel="status"', 'data-lote-painel="coment"', 'data-lote-painel="liga"', 'data-lote="horario"', 'data-lote-painel="nome"', 'data-lote="concluir"', 'data-lote="excluir"'].map(ondeEsta);
  assert.ok(ordem.every((x) => x >= 0) && ordem.join() === [...ordem].sort((a, b) => a - b).join(), ordem.join());
  ok('a barra segue a ordem da tarefa: responsável, datas, status, e depois o resto');

  // comentário nas duas, e desfazer tira só o que o lote pôs
  c.ev(`comentar(${t('t0_0')}, 'já estava', [], EU, new Date())`); await c.ev('gravar()');
  escrever({ loteTexto: 'Cliente pediu para esperar' }); await clique({ lote: 'coment' }); await c.ev('gravar()');
  const textos = (x) => campo(w, x, 'comentarios').map((m) => m.texto);
  assert.deepStrictEqual([textos('t0_0'), textos('t0_1'), textos('t0_2')], [['já estava', 'Cliente pediu para esperar'], ['Cliente pediu para esperar'], []]);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual([textos('t0_0'), textos('t0_1')], [['já estava'], []]);
  ok('o mesmo comentário em todas as marcadas; "Desfazer" tira só ele');

  // ligação: as duas começam depois de outra, e tirar
  const sid = (n) => { const x = c.ev(`P.tarefas.find((y) => y.id === ${n}).sid`); return x; };
  const num = (s) => c.ev(`${t(s)}.id`);
  await marcar(c, [t('t1_0'), t('t1_1')]);
  escrever({ loteAntes: String(num('t0_0')) }); await clique({ lote: 'antes' }); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => Object.keys(campo(w, x, 'ligacoes'))), [['t0_0'], ['t0_0']]);
  await marcar(c, [t('t1_0'), t('t1_1')]);
  await clique({ lote: 'desligar' }); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => Object.keys(campo(w, x, 'ligacoes'))), [[], []]);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t1_0', 't1_1'].map((x) => Object.keys(campo(w, x, 'ligacoes'))), [['t0_0'], ['t0_0']]);
  ok('antecessora em lote, tirar as ligações e desfazer');
  await marcar(c, [t('t0_1'), t('t0_2')]);
  escrever({ loteDepois: String(num('t2_0')) }); await clique({ lote: 'depois' }); await c.ev('gravar()');
  assert.deepStrictEqual(Object.keys(campo(w, 't2_0', 'ligacoes')).sort(), ['t0_1', 't0_2']);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(Object.keys(campo(w, 't2_0', 'ligacoes')), []);
  ok('sucessora: a outra passa a esperar as marcadas; desfazer tira');

  // horário e repetição
  await marcar(c, [t('t2_1'), t('t2_2')]);
  await clique({ lote: 'horario' });
  assert.ok(/Horário e repetição/.test(c.els['#dialogo'].innerHTML) && /o que ficar em branco não muda/.test(c.els['#dialogo'].innerHTML), c.avisos.join());
  c.ev(`relT = null; dialogo.innerHTML = ''; horarioEmLote({ hora: { de: '09:00', ate: '10:00' }, repete: '', rep: null })`); await c.espera(80); await c.ev('gravar()');
  assert.deepStrictEqual(['t2_1', 't2_2'].map((x) => campo(w, x, 'hora')), [{ de: '09:00', ate: '10:00' }, { de: '09:00', ate: '10:00' }]);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t2_1', 't2_2'].map((x) => campo(w, x, 'hora')), [null, null]);
  ok('horário em lote, e desfazer');

  // status: parado e entregue em quem não tem data; concluir a mãe com tarefas em aberto
  await c.ev(`${t('t2_1')}.sem = true; gravar()`);
  await marcar(c, [t('t2_1'), t('t2_2')]);
  await c.ev(`rodarLote((x) => passosDeStatus(x, 'entregue', HOJE_ISO), HOJE_ISO)`.replace(/HOJE_ISO/g, "'" + HOJE + "'")); await c.ev('gravar()');
  assert.deepStrictEqual(['t2_1', 't2_2'].map((x) => campo(w, x, 'status')), ['entregue', 'entregue']);
  ok('entregue / cliente também em quem não tinha data (ganha a do dia escolhido)');
  await marcar(c, [e('e2')]);
  await c.ev(`rodarLote((x) => passosDeStatus(x, 'feito', '${HOJE}'), '${HOJE}', { mae: 'mae' })`); await c.ev('gravar()');
  assert.strictEqual(campo(w, 'e2', 'status'), 'feito');
  assert.ok(['t2_0', 't2_1', 't2_2'].every((x) => !campo(w, x, 'feita')), 'só a mãe');
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  await marcar(c, [e('e2')]);
  await c.ev(`rodarLote((x) => passosDeStatus(x, 'feito', '${HOJE}'), '${HOJE}', { mae: 'tudo' })`); await c.ev('gravar()');
  assert.ok(['t2_0', 't2_1', 't2_2'].every((x) => campo(w, x, 'feita')), 'tudo junto');
  ok('tarefa mãe com coisa em aberto: conclui só ela ou tudo junto, como a pessoa escolher');

  // excluir
  await marcar(c, [t('t0_0'), t('t0_1')]);
  await clique({ lote: 'excluir' });
  assert.ok(/Excluir 2 tarefas\?/.test(c.els['#dialogo'].innerHTML), c.els['#dialogo'].innerHTML.slice(0, 200));
  c.ouvintes.click.forEach((f) => f({ target: { closest: (s) => (s === '[data-ac]' || s === 'button[data-ac]' || /data-ac/.test(s) ? { dataset: { ac: 'sim' } } : null) } })); await c.espera(120); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1', 't0_2'].map((x) => !!(w.doc().tarefas.find((y) => y.id === x) || {}).removida), [true, true, false]);
  await c.ev('__desf.fn()'); await c.ev('gravar()');
  assert.deepStrictEqual(['t0_0', 't0_1'].map((x) => !!campo(w, x, 'removida')), [false, false]);
  ok('excluir várias, com confirmação; quem é admin desfaz');

  // ---------------- entrou num projeto por "Minhas tarefas" e pediu para voltar: a lista aparece na hora, mesmo com o servidor demorando
  w = novo(2, 2, (d) => { d.etapas.forEach((x) => { x.resps = [d.responsavel]; }); }); c = await w.abrir(w.tkA, HOJE, ''); await c.espera(60);
  assert.strictEqual(c.ev('TELA'), 'minhas');
  await c.ev('abrirProjeto("pj_teste1")'); assert.strictEqual(c.ev('TELA'), 'projeto');
  let soltar; const presa = new Promise((r) => { soltar = r; });
  c.red.ida = async (m, u) => { if (u.includes('projetos-minhas')) await presa; };
  c.ev('window.rkAtualizar()'); await c.espera(80);
  assert.strictEqual(c.ev('TELA'), 'minhas', 'voltou sem esperar o servidor');
  assert.ok(c.ev('PROJETOS.length') >= 1 && /Tar 0\.0/.test(c.els['#tela'].innerHTML));
  soltar(); c.red.ida = null; await c.espera(80);
  assert.strictEqual(c.ev('TELA'), 'minhas');
  ok('voltar para "Minhas tarefas" é na hora; o que os outros mudaram chega em seguida');
  console.log('\nTUDO CERTO');
  process.exit(0);
})().catch((err) => { console.error('FALHOU', err); process.exit(1); });
