// TAREFAS do RENDERIA 3.0: duas pessoas com o mesmo projeto aberto, internet que cai, o dia que vira e datas em situações difíceis.
// São as 8 falhas da revisão de 16/12/2026 (docs/areas/projetos-3.0.md, §115). Roda a página de verdade no simulador.
const assert = require('assert');
const vm = require('vm');
const { novo, lib } = require('./utilitarios_tela_projetos');

const ok = (m) => console.log('OK  ' + m);
const T = (sid) => `P.tarefas.find((t) => t.sid === '${sid}')`;
const E = (sid) => `P.etapas.find((e) => e.sid === '${sid}')`;
const noServidor = (w, id) => w.doc().tarefas.find((t) => t.id === id);

(async () => {
  // ---------- 1: a resposta chega depois de a pessoa ter mexido ----------
  {
    const w = novo(), A = await w.abrir(w.tkA), B = await w.abrir(w.tkB);
    B.ev(`${T('t0_0')}.nome = 'da Bia'`); await B.ev('gravar()');
    let solta; A.red.volta = (m) => (m === 'GET' ? new Promise((k) => { solta = k; }) : null);
    const busca = A.intervalo(15000); await A.espera(20);
    A.ev(`${T('t1_2')}.nome = 'da Ana'; desenhar()`);
    A.red.volta = null; solta(); await busca; await A.espera(300);
    assert.deepStrictEqual([noServidor(w, 't1_2').nome, noServidor(w, 't0_0').nome], ['da Ana', 'da Bia']);
    assert.deepStrictEqual([A.ev(`${T('t1_2')}.nome`), A.ev(`${T('t0_0')}.nome`)], ['da Ana', 'da Bia']);
    // a gravação que traz o que a outra mudou também demora: o que for feito nesse meio-tempo fica
    B.ev(`${T('t0_0')}.nome = 'da Bia 2'`); await B.ev('puxar({ tudo: true })'); await B.ev('gravar()'); B.ev(`${T('t0_0')}.nome = 'da Bia 3'`); await B.ev('gravar()');
    solta = null; A.red.volta = (m) => (m === 'GET' ? new Promise((k) => { solta = k; }) : null);
    A.ev(`${T('t2_0')}.nome = 'primeira'; desenhar()`); await A.espera(150);
    A.ev(`${T('t2_1')}.nome = 'segunda'; desenhar()`); await A.espera(150);
    assert.ok(solta, 'a gravação foi buscar o que a outra pessoa mudou');
    A.red.volta = null; solta(); await A.espera(400);
    assert.deepStrictEqual([noServidor(w, 't2_0').nome, noServidor(w, 't2_1').nome], ['primeira', 'segunda']);
    assert.strictEqual(A.ev(`${T('t0_0')}.nome`), 'da Bia 3');
    // a busca antiga que chega DEPOIS de uma gravação não faz a tela andar para trás
    B.ev(`${T('t3_0')}.nome = 'mais uma'`); await B.ev('puxar({ tudo: true })'); B.ev(`${T('t3_0')}.nome = 'mais uma'`); await B.ev('gravar()');
    solta = null; A.red.volta = (m) => (m === 'GET' && !solta ? new Promise((k) => { solta = k; }) : null);
    const velha = A.intervalo(15000); await A.espera(20);
    A.ev(`${T('t3_1')}.nome = 'nova'`); const g = A.ev('gravar()'); await A.espera(50); solta(); await velha; await g; await A.espera(50);
    assert.deepStrictEqual([A.ev(`${T('t3_1')}.nome`), A.ev(`${T('t3_0')}.nome`), noServidor(w, 't3_1').nome], ['nova', 'mais uma', 'nova']);
    ok('1. mexer enquanto chega a mudança da outra pessoa não perde nada, e as duas mudanças ficam');
  }

  // ---------- 2: sem internet, e uma das mudanças não vale mais ----------
  {
    const w = novo(), A0 = await w.abrir(w.tkA);
    A0.ev(`comentar(${T('t0_0')}, 'ver isto', [], EU, new Date(), ['item 1'], '')`); await A0.ev('gravar()');
    const A = await w.abrir(w.tkA), B = await w.abrir(w.tkA);
    A.red.fora = true;
    A.ev(`${T('t1_0')}.nome = 'nome novo'; ${T('t0_0')}.comentarios[0].itens[0].feito = true; comentar(${T('t1_1')}, 'escrito sem internet', [], EU, new Date(), [], ''); concluir(${T('t2_0')}, true)`);
    await A.ev('gravar()');
    B.ev(`${T('t0_0')}.comentarios.splice(0, 1)`); await B.ev('gravar()');
    A.red.fora = false; await A.ev('gravar()'); await A.espera(100);
    assert.deepStrictEqual([noServidor(w, 't1_0').nome, noServidor(w, 't1_1').comentarios.length, noServidor(w, 't2_0').feita], ['nome novo', 1, true]);
    assert.strictEqual(A.ev(`${T('t0_0')}.comentarios.length`), 0, 'o que foi apagado pela outra some da tela');
    assert.ok(A.avisos.some((x) => /^1 mudança não pôde ser salva: .*O resto foi salvo\.$/.test(x)), A.avisos.join('|'));
    assert.strictEqual(A.ev('temMudanca()'), false);
    ok('2. uma mudança que não vale mais fica de fora com aviso; as outras são salvas');
  }
  {
    const w = novo(), A0 = await w.abrir(w.tkA);
    A0.ev(`comentar(${T('t0_0')}, '@Bia veja', [], EU, new Date(), [], '')`); await A0.ev('gravar()');
    const A = await w.abrir(w.tkA), B = await w.abrir(w.tkB);
    A.ev(`${T('t0_0')}.comentarios.splice(0, 1)`); await A.ev('gravar()');
    B.ev(`aberta = ${T('t0_0')}.id; desenhar()`); await B.ev('gravar()'); await B.espera(100);
    assert.ok(!B.avisos.some((x) => /salva/.test(x)), 'só ter lido um comentário já apagado não assusta ninguém');
    ok('2. ler um comentário que acabou de ser apagado não gera aviso');
  }

  // ---------- 3: o programa aberto de um dia para o outro ----------
  {
    const w = novo(), A = await w.abrir(w.tkA, '2026-12-18'); // a primeira vai de 14 a 18/12
    assert.strictEqual(A.ev('sitEtapa(0).txt'), 'Vence hoje');
    A.rel.agora += 3 * 864e5; await A.intervalo(30000);
    assert.deepStrictEqual([A.ev('iso(HOJE)'), A.ev('sitEtapa(0).txt'), A.ev('diaDesenhado')], ['2026-12-21', 'Atrasada 3 dias', '2026-12-21']);
    A.rel.agora += 864e5; A.ouvintes.click.find((f) => f.name === 'virarODia')(); // sem esperar: o próprio clique já vale no dia certo
    A.ev(`concluir(${T('t0_0')}, true)`);
    assert.strictEqual(A.ev(`${T('t0_0')}.feitaEm`), '2026-12-22');
    A.ev("NO_MODELO = true; HOJE = deIso('2026-12-14')"); await A.intervalo(30000);
    assert.strictEqual(A.ev('iso(HOJE)'), '2026-12-14', 'no modelo as datas são de exemplo');
    ok('3. "hoje" acompanha o relógio, sem recarregar a tela');
  }

  // ---------- 4: a ordem e as ligações das tarefas mãe mudam ao mesmo tempo ----------
  {
    const w = novo(), A = await w.abrir(w.tkA);
    lib.mudar(w.estado, 'a', w.tkB, 'pj_teste1', { rev: 1, operacoes: [['e1', 0], ['e2', 1], ['e3', 2], ['e0', 3]].map(([id, ordem]) => ({ op: 'etapa.mudar', id, campos: { ordem } })) });
    A.ev(`aberta = ${E('e1')}.id; ${E('e1')}.apos = 0; desenhar()`); await A.espera(300);
    assert.strictEqual(A.ev('TELA'), 'projeto');
    assert.deepStrictEqual(A.ev('JSON.stringify(P.etapas.map((e) => e.sid))'), '["e1","e2","e3","e0"]');
    assert.ok(A.ev('P.etapas.every((e) => e.de && e.ate)'));
    assert.strictEqual(A.ev('P.etapas[+aberta.slice(1)].sid'), 'e1', 'a que estava aberta continua sendo a mesma');
    // em círculo e sem data: não pode travar
    lib.mudar(w.estado, 'a', w.tkA, 'pj_teste1', { rev: 1, operacoes: [['e1', { apos: 'e2', prog: false }], ['e2', { apos: 'e1', prog: false }], ['e3', { apos: 'e2' }]].map(([id, campos]) => ({ op: 'etapa.mudar', id, campos })) });
    A.ctx.__d = w.doc();
    const datas = vm.runInContext("P = montar(__d).P; calcular(P); congelar(); ['tarefas', 'painel'].forEach((a) => { aba = a; desenhar(); }); P.etapas.map((e) => !!e.de).join()", A.ctx, { timeout: 5000 });
    assert.strictEqual(datas, 'false,false,true,true');
    ok('4. tarefa mãe apontando para a frente, ou em círculo, não trava nem dá erro');
  }

  // ---------- 5: tarefas mãe sem data ----------
  {
    const w = novo(4, 3, (d) => { d.etapas[3].prog = false; }), A = await w.abrir(w.tkA, '2026-12-14');
    A.ev("propor((p) => { p.inicio = '2027-01-11'; })");
    assert.ok(/Mudar o cronograma/.test(A.ev('dialogo.innerHTML')));
    A.ev("dialogo.innerHTML = ''; confirmar.fn()"); await A.ev('gravar()');
    assert.strictEqual(w.doc().inicio, '2027-01-11');
    const v = novo(2, 2, (d) => d.etapas.forEach((e) => { e.prog = false; })), B = await v.abrir(v.tkA);
    for (const a of ['minhas', 'tarefas', 'painel', 'pessoas']) B.ev(`aba = '${a}'; desenhar()`);
    B.ev("aba = 'painel'; desenhar()"); assert.ok(/sem data/.test(B.els['#tela'].innerHTML) && !/NaN|Invalid/.test(B.els['#tela'].innerHTML));
    B.ev('salvarBase()'); assert.strictEqual(B.ev('(P.bases || []).length'), 0);
    B.ev("propor((p) => { p.inicio = '2027-01-11'; })"); await B.ev('gravar()'); assert.strictEqual(v.doc().inicio, '2027-01-11');
    const G = await v.abrir(v.tkA, undefined, ''); G.ev("abaGeral = 'projetos'; desenhar()");
    assert.ok(/entrega prevista sem data/.test(G.els['#tela'].innerHTML));
    ok('5. a data inicial muda com a última sem data, e as abas abrem com todas sem data');
  }

  // ---------- 6: tarefa mãe atrasada e sem subtarefas ----------
  {
    const w = novo(3, 2, (d) => { d.tarefas = d.tarefas.filter((t) => t.etapa !== 'e0'); }), A = await w.abrir(w.tkA, '2027-01-11');
    const dias = () => A.ev('P.etapas.map((e) => iso(e.de)).join()');
    assert.strictEqual(dias(), '2026-12-14,2027-01-12,2027-01-19');
    assert.strictEqual(A.ev('iso(P.etapas[0].prazo)'), '2026-12-18', 'o prazo dela não muda: só empurra as outras');
    A.ev('fecharMae(0)'); assert.strictEqual(dias(), '2026-12-14,2027-01-12,2027-01-19', 'concluída hoje: vale o dia em que terminou');
    A.ev("HOJE = deIso('2027-01-14'); calcular(P)"); assert.ok(dias().startsWith('2026-12-14,2027-01-12,'), 'depois de concluída, para de empurrar');
    ok('6. a mãe atrasada sem subtarefas empurra as seguintes até ser concluída');
  }

  // ---------- 7: digitando ----------
  {
    const w = novo(), A = await w.abrir(w.tkA), B = await w.abrir(w.tkB);
    B.ev(`${T('t0_0')}.nome = 'da Bia'`); await B.ev('gravar()');
    A.ev('var __n = 0; desenhar = ((d) => (...a) => { __n++; return d(...a); })(desenhar)');
    A.ev(`${T('t1_2')}.nome = 'x'`); const g = A.ev('gravar()');
    A.ctx.document.activeElement = { tagName: 'TEXTAREA' }; await g; await A.espera(50); await A.intervalo(15000);
    assert.strictEqual(A.ev('__n'), 0, 'ninguém redesenha enquanto a pessoa escreve');
    A.ctx.document.activeElement = null; await A.intervalo(15000);
    assert.strictEqual(A.ev(`${T('t0_0')}.nome`), 'da Bia', 'quando ela termina, o que a outra mudou chega');
    // segura a busca que já estava no caminho quando a pessoa começou a escrever
    B.ev(`${T('t0_1')}.nome = 'outra da Bia'`); await B.ev('puxar({ tudo: true })'); B.ev(`${T('t0_1')}.nome = 'outra da Bia'`); await B.ev('gravar()');
    let solta; A.red.volta = () => new Promise((k) => { solta = k; }); const busca = A.intervalo(15000); await A.espera(20);
    const n = A.ev('__n'); A.ctx.document.activeElement = { tagName: 'INPUT', type: 'text' }; A.red.volta = null; solta(); await busca;
    assert.strictEqual(A.ev('__n'), n);
    ok('7. a tela não se redesenha enquanto a pessoa digita, e se atualiza depois');
  }

  // ---------- 8: desfazer ----------
  {
    const w = novo(), A = await w.abrir(w.tkA, '2026-12-14'), B = await w.abrir(w.tkB, '2026-12-14');
    const botao = { }; let naTela = false; const qs = A.ctx.document.querySelector;
    A.ctx.document.querySelector = (s) => (/avisoT button/.test(s) ? (naTela ? botao : null) : qs(s)); // o "Desfazer" na tela
    A.ev(`var __volta; desfazer = (t, f) => { __volta = f; }; ajustar(${T('t1_0')}.id, 'fim', soma(P.etapas[1].de, 1))`); naTela = true; await A.ev('gravar()');
    assert.strictEqual(noServidor(w, 't1_0').df, 1);
    await B.ev('puxar({ tudo: true })'); B.ev(`${T('t0_0')}.nome = 'da Bia'`); await B.ev('gravar()');
    await A.intervalo(15000);
    assert.notStrictEqual(A.ev(`${T('t0_0')}.nome`), 'da Bia', 'com o "Desfazer" na tela, a atualização espera');
    naTela = false; A.ev('__volta()'); await A.ev('gravar()'); await A.espera(100);
    assert.strictEqual(noServidor(w, 't1_0').df, null);
    assert.deepStrictEqual([noServidor(w, 't0_0').nome, A.ev(`${T('t0_0')}.nome`)], ['da Bia', 'da Bia']);
    ok('8. o "Desfazer" funciona mesmo que outra pessoa tenha mexido no projeto, e não desfaz o dela');
  }

  // ---------- tudo junto: mudanças ao acaso das duas, e no fim as duas telas são iguais ao servidor ----------
  let sem = 7; const rnd = (n) => { sem = (sem * 1103515245 + 12345) & 0x7fffffff; return (sem >> 8) % n; };
  for (let r = 0; r < 12; r++) {
    const w = novo(4, 3), A = await w.abrir(w.tkA), B = await w.abrir(w.tkB); const esperado = {};
    for (let k = 0; k < 14; k++) {
      const c = rnd(2) ? A : B, quem = c === A ? 0 : 1, sid = `t${rnd(4)}_${quem}`, e = rnd(4); // cada uma nas suas: nenhuma mudança pode sumir
      const acao = rnd(4);
      if (acao === 0) { c.ev(`${T(sid)}.nome = 'n${k}'; desenhar()`); esperado[sid] = `n${k}`; }
      else if (acao === 1) c.ev(`concluir(${T(sid)}, ${!!rnd(2)})`);
      else if (acao === 2) c.ev(`mudarDataEtapa(P.etapas[${e}], 'fim', iso(soma(P.etapas[${e}].de, ${rnd(15)})))`);
      else c.intervalo(15000);
      if (rnd(2)) await c.espera(rnd(100));
    }
    for (let k = 0; k < 2; k++) { await A.espera(120); for (const c of [A, B]) { await c.ev('gravar()'); await c.ev('puxar({ tudo: true })'); } }
    const foto = 'JSON.stringify([P.etapas.map((e) => [e.sid, iso(e.de), iso(e.ate)]), P.tarefas.map((t) => [t.sid, t.nome, t.feita]).sort()])';
    assert.strictEqual(A.ev(foto), B.ev(foto), `rodada ${r}`);
    for (const [id, nome] of Object.entries(esperado)) assert.strictEqual(noServidor(w, id).nome, nome, `rodada ${r}: ${id}`);
  }
  ok('12 rodadas ao acaso com duas pessoas: nada some e as duas telas terminam iguais');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
