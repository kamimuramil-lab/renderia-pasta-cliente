// SUBTAREFA ATRASADA EMPURRA O CRONOGRAMA: a atrasada leva a ligada a ela, a ligada leva a tarefa mãe e a mãe leva as seguintes (calculo.js).
// Roda a página de verdade (simulada) com duas pessoas. Dias corridos, para as contas ficarem à vista. T = hoje.
const assert = require('assert');
const { novo, lib } = require('./utilitarios_tela_projetos');
const ok = (m) => console.log('OK  ' + m);
const HOJE = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const T = (n) => { const d = new Date(HOJE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dias = (d) => Math.round((new Date(d + 'T12:00:00Z') - new Date(HOJE + 'T12:00:00Z')) / 864e5);
const t = (sid) => `P.tarefas.find((x) => x.sid === '${sid}')`, e = (sid) => `P.etapas.find((x) => x.sid === '${sid}')`;
// as datas em "dias a partir de hoje"
const sub = (c, sid) => { const [a, b] = JSON.parse(c.ev(`(() => { const d = datasDe(${t(sid)}); return JSON.stringify([iso(d.ini), iso(d.fim)]); })()`)); return [dias(a), dias(b)]; };
const mae = (c, sid) => JSON.parse(c.ev(`JSON.stringify([${e(sid)}.de, ${e(sid)}.prazo, ${e(sid)}.ate].map(iso))`)).map(dias);
const avisosDe = (c, x) => c.ev(`avisos(${x}).lista.map((a) => a.txt).join(' / ')`);
// três tarefas mãe de 10, 5 e 5 dias, começando há 6 dias. Na primeira: Planta (2 dias, já devia ter acabado) e Cortes (5 dias, depois dela)
const casa = (mexer = () => {}) => novo(3, 2, (d) => {
  d.uteis = false; d.inicio = T(-6); d.etapas[0].dur = 10;
  Object.assign(d.tarefas[0], { nome: 'Planta', di: 0, df: 1 });
  Object.assign(d.tarefas[1], { nome: 'Cortes', dur: 5, ligacoes: { t0_0: { tipo: 'FS', lag: 0 } } });
  mexer(d);
});
const espiar = (c) => { c.ev('globalThis.perguntas = []; globalThis.volta = null; confirmar = (tit) => perguntas.push(tit); desfazer = (txt, f) => { volta = f; perguntas.push("desfazer: " + txt); };'); return c; };

(async () => {
  {
    const w = casa(), dia = async (n, tk = w.tkA) => espiar(await w.abrir(tk, T(n)));
    // no prazo: nada muda
    const cedo = await dia(-5);
    assert.deepStrictEqual([sub(cedo, 't0_0'), sub(cedo, 't0_1'), mae(cedo, 'e0'), mae(cedo, 'e1')], [[-6, -5], [-4, 0], [-6, 3, 3], [4, 8, 8]]);
    // um pouco atrasada: a de depois anda, e a mãe ainda tem folga
    const folga = await dia(-3);
    assert.deepStrictEqual([sub(folga, 't0_1'), mae(folga, 'e0')], [[-2, 2], [-6, 3, 3]]);
    // hoje: Cortes passa do fim da mãe, e tudo anda 2 dias
    const A = await dia(0);
    assert.deepStrictEqual([sub(A, 't0_0'), sub(A, 't0_1'), mae(A, 'e0'), mae(A, 'e1'), mae(A, 'e2')], [[-6, -5], [1, 5], [-6, 5, 5], [6, 10, 10], [11, 15, 15]]);
    assert.ok(avisosDe(A, e('e0')).includes('por causa de "Cortes"'), avisosDe(A, e('e0'))); assert.ok(avisosDe(A, t('t0_1')).includes('"Planta" está atrasada e empurrou esta'));
    assert.strictEqual(A.ev(`sit(${t('t0_0')}).k + ' ' + sit(${t('t0_1')}).k + ' ' + diasMae(${e('e0')}) + ' ' + ${e('e0')}.dur`), 'atrasada semana 12 10');
    const rev = w.doc().rev; await A.ev('gravar()'); assert.strictEqual(w.doc().rev, rev, 'só olhar não grava nada');
    ok('a subtarefa atrasada leva a seguinte, a tarefa mãe e o resto do cronograma; com folga, só a seguinte');

    // concluída com atraso: as seguintes param de andar, e fica igual para todo mundo
    A.ev(`mudarFeita(${t('t0_0')}, true); desenhar()`); await A.ev('gravar()');
    assert.deepStrictEqual(w.doc().tarefas.find((x) => x.id === 't0_0').parada, { ini: T(-6), fim: T(-5), ate: HOJE });
    for (const c of [A, await dia(0, w.tkB), await dia(1, w.tkB)]) assert.deepStrictEqual([sub(c, 't0_0'), sub(c, 't0_1'), mae(c, 'e1')], [[-6, -5], [1, 5], [6, 10, 10]]);
    assert.ok(avisosDe(A, t('t0_1')).includes('terminou com atraso'));
    // corrigiu o Fim à mão (terminou antes do que foi marcado): vale o dia escolhido
    A.ev(`mudarData(${t('t0_0')}, 'fim', '${T(-3)}')`); await A.ev('gravar()');
    assert.deepStrictEqual([sub(A, 't0_1'), mae(A, 'e0'), mae(A, 'e1')], [[-2, 2], [-6, 3, 3], [4, 8, 8]]);
    assert.strictEqual(w.doc().tarefas.find((x) => x.id === 't0_0').parada.ate, undefined);
    // reaberta: volta a contar como atrasada
    A.ev(`mudarFeita(${t('t0_0')}, false); desenhar()`); assert.deepStrictEqual(sub(A, 't0_1'), [1, 5]);
    ok('concluída com atraso, vale o dia em que terminou; corrigir o Fim ou reabrir refaz a conta');
  }

  // ---------- mudar a data à mão ----------
  {
    const w = casa((d) => { d.tarefas[0].di = 6; d.tarefas[0].df = 6; }), c = espiar(await w.abrir(w.tkA, HOJE));
    assert.deepStrictEqual([sub(c, 't0_0'), sub(c, 't0_1'), mae(c, 'e0'), mae(c, 'e1')], [[0, 0], [1, 5], [-6, 5, 5], [6, 10, 10]]);
    // sem ligação com outra antes: o Fim escolhido passa da mãe, sem pergunta, e dá para desfazer
    c.ev(`mudarData(${t('t0_0')}, 'fim', '${T(7)}')`);
    assert.deepStrictEqual([sub(c, 't0_0'), sub(c, 't0_1'), mae(c, 'e0'), mae(c, 'e1')], [[0, 7], [8, 12], [-6, 12, 12], [13, 17, 17]]);
    assert.ok(c.ev('perguntas.length === 1 && perguntas[0].startsWith("desfazer: \\"Mae 0\\" agora vai até") && perguntas[0].includes("entrega prevista")'), c.ev('perguntas.join()'));
    c.ev('volta()'); assert.deepStrictEqual([sub(c, 't0_0'), sub(c, 't0_1'), mae(c, 'e0'), mae(c, 'e2')], [[0, 0], [1, 5], [-6, 5, 5], [11, 15, 15]]);
    // a ligada
    c.ev(`mudarData(${t('t0_1')}, 'fim', '${T(9)}')`); assert.deepStrictEqual([sub(c, 't0_1'), mae(c, 'e0'), mae(c, 'e1'), c.ev(`${e('e0')}.dur`)], [[1, 9], [-6, 9, 9], [10, 14, 14], 10]);
    c.ev(`mudarData(${t('t0_1')}, 'fim', '${T(2)}')`); assert.deepStrictEqual([mae(c, 'e0'), mae(c, 'e1')], [[-6, 3, 3], [4, 8, 8]], 'encurtou: a mãe volta ao fim dela');
    // delay da ligação
    c.ev(`mudarLag(${t('t0_1')}, ${t('t0_0')}.id, 4)`); assert.deepStrictEqual([sub(c, 't0_1'), mae(c, 'e1')], [[5, 6], [7, 11, 11]]);
    // a mãe não termina antes da que a empurrou, e isso é explicado
    c.avisos.length = 0; c.ev(`mudarData(${e('e0')}, 'fim', '${T(1)}')`); assert.deepStrictEqual(mae(c, 'e0'), [-6, 6, 6]); assert.ok(c.avisos.some((a) => a.includes('"Cortes" termina em')));
    c.ev(`mudarData(${e('e0')}, 'fim', '${T(8)}')`); assert.deepStrictEqual([mae(c, 'e0'), c.ev(`${e('e0')}.estica`)], [[-6, 8, 8], null]);
    await c.ev('gravar()'); const B = await w.abrir(w.tkB, HOJE); assert.deepStrictEqual(['e0', 'e1', 'e2'].map((x) => mae(B, x)), ['e0', 'e1', 'e2'].map((x) => mae(c, x)));
    // começar antes da mãe continua perguntando
    c.ev(`perguntas.length = 0; mudarData(${t('t1_0')}, 'ini', '${T(2)}')`); assert.strictEqual(c.ev('perguntas.join()'), 'Começa antes da tarefa mãe');
    ok('mudar o Fim à mão leva a mãe e o cronograma sem perguntar, com "Desfazer"');
  }

  // ---------- tirar a ligação, tirar a data: ninguém sai do lugar ----------
  {
    const foto = (c) => [sub(c, 't0_1'), mae(c, 'e0'), mae(c, 'e1'), mae(c, 'e2')];
    for (const acao of [`desligar(${t('t0_1')}, ${t('t0_0')}.id)`, `semDataTarefa(${t('t0_0')}); desenhar()`]) {
      const w = casa(), c = espiar(await w.abrir(w.tkA, HOJE)), antes = foto(c);
      c.ev(acao); assert.deepStrictEqual(foto(c), antes, acao);
    }
    // a primeira mãe sai do prazo: Cortes mora na segunda, e ninguém anda
    const w = casa((d) => { d.tarefas[1].etapa = 'e1'; d.tarefas[1].dur = 9; }), c = espiar(await w.abrir(w.tkA, HOJE)), antes = [sub(c, 't0_1'), mae(c, 'e1'), mae(c, 'e2')];
    assert.ok(antes[1][1] > 8, 'Cortes precisa estar esticando a segunda mãe');
    c.ev('confirmar = (a, b, r, p, f) => f(); tirarDoPrazo(0)'); assert.deepStrictEqual([sub(c, 't0_1'), mae(c, 'e1'), mae(c, 'e2')], antes);
    ok('tirar a ligação ou a data deixa todo mundo onde estava');
  }

  // ---------- o que não empurra ----------
  {
    // sem ligação e dentro do tempo da mãe; mãe já concluída; tarefa que sobrou numa mãe concluída
    const w = casa((d) => { d.tarefas[1].ligacoes = {}; }), c = await w.abrir(w.tkA, HOJE);
    assert.deepStrictEqual([mae(c, 'e0'), mae(c, 'e1')], [[-6, 3, 3], [4, 8, 8]]);
    const w2 = casa((d) => { d.etapas[0].status = 'feito'; }), c2 = await w2.abrir(w2.tkA, HOJE);
    assert.deepStrictEqual([mae(c2, 'e0'), mae(c2, 'e1')], [[-6, 3, 3], [4, 8, 8]]);
    // já entregue ao cliente: não vai para depois da entrega
    const w3 = casa(), c3 = await w3.abrir(w3.tkA, HOJE); c3.ev(`entregar(${t('t0_1')}, '${T(-1)}')`);
    assert.deepStrictEqual(sub(c3, 't0_1')[0], -1); assert.ok(!avisosDe(c3, t('t0_1')).includes('Passa do fim'));
    // ligação que aponta para uma mãe de depois, e ligação em círculo: não trava nem anda sem parar
    const w4 = casa((d) => { d.tarefas[0].ligacoes = { t1_0: { tipo: 'FS', lag: 0 } }; }), c4 = await w4.abrir(w4.tkA, HOJE);
    const antes = mae(c4, 'e2'); for (let i = 0; i < 5; i++) c4.ev('desenhar()'); assert.deepStrictEqual(mae(c4, 'e2'), antes);
    c4.ev(`${t('t0_0')}.pred = [${t('t0_1')}.id]; desenhar()`); assert.strictEqual(mae(c4, 'e0').length, 3);
    ok('folga, mãe concluída, entrega ao cliente e ligações estranhas não empurram errado');
  }

  // ---------- o tempo com o cliente não conta no prazo, com ou sem data própria ----------
  {
    // a mãe vai até -2; "Planta" usa a data da mãe
    const simples = (mexer = () => {}) => casa((d) => { d.etapas[0].dur = 5; d.tarefas[0].di = d.tarefas[0].df = null; d.tarefas[1].ligacoes = {}; mexer(d); });
    const w = simples(), c = espiar(await w.abrir(w.tkA, T(-3)));
    c.ev(`entregar(${t('t0_0')}, '${T(-3)}')`); assert.deepStrictEqual([sub(c, 't0_0'), mae(c, 'e0')], [[-6, -2], [-6, -2, -2]], 'no dia da entrega nada muda');
    await c.ev('gravar()');
    const A = espiar(await w.abrir(w.tkA, HOJE));
    assert.deepStrictEqual([sub(A, 't0_0'), sub(A, 't0_1'), mae(A, 'e0'), mae(A, 'e1'), A.ev(`${e('e0')}.dur`)], [[-6, 1], [-6, -2], [-6, 1, 1], [2, 6, 6], 5], 'com o cliente há 3 dias: a mãe e as seguintes andam');
    A.ev(`voltouDoCliente(${t('t0_0')}, '${HOJE}'); desenhar()`); await A.ev('gravar()');
    assert.deepStrictEqual([sub(A, 't0_0'), A.ev(`sit(${t('t0_0')}).txt`)], [[-6, 1], 'Vence amanhã']);
    // passou do prazo novo: aí sim atrasa
    const D = await w.abrir(w.tkB, T(3)); assert.strictEqual(D.ev(`sit(${t('t0_0')}).txt`), 'Atrasada 2 dias');
    // escolher uma data à mão, inclusive a do fim da mãe, deixa exatamente a data escolhida
    for (const n of [1, 4, -1, -2]) { A.ev(`mudarData(${t('t0_0')}, 'fim', '${T(n)}')`); assert.strictEqual(sub(A, 't0_0')[1], n, 'fim ' + n); }
    // apagar a entrega volta tudo
    const w1 = simples(), x = espiar(await w1.abrir(w1.tkA, HOJE)), antes = [sub(x, 't0_0'), mae(x, 'e0')];
    x.ev(`entregar(${t('t0_0')}, '${T(-4)}')`); assert.deepStrictEqual(sub(x, 't0_0'), [-6, 2]);
    x.ev(`${t('t0_0')}.cliente = []; ${t('t0_0')}.status = ''; desenhar()`); assert.deepStrictEqual([sub(x, 't0_0'), mae(x, 'e0')], antes);
    // com data própria no fim da mãe
    const w2 = simples((d) => { Object.assign(d.tarefas[0], { di: 2, df: 4 }); }), y = await w2.abrir(w2.tkA, HOJE);
    y.ev(`entregar(${t('t0_0')}, '${T(-3)}')`); assert.deepStrictEqual([sub(y, 't0_0'), mae(y, 'e0')[1]], [[-4, 1], 1]);
    // a mãe inteira entregue: os dias do cliente contam uma vez só
    const w3 = simples(), z = await w3.abrir(w3.tkA, HOJE); z.ev(`entregar(${e('e0')}, '${T(-3)}')`);
    assert.deepStrictEqual([sub(z, 't0_0'), sub(z, 't0_1'), mae(z, 'e0'), mae(z, 'e1')[0], z.ev(`${e('e0')}.estica`)], [[-6, 1], [-6, 1], [-6, 1, 1], 2, null]);
    ok('o tempo com o cliente soma no prazo também da subtarefa que usa a data da mãe, e leva o cronograma');
  }

  // ---------- regras que valem sempre, em projetos sorteados ----------
  {
    let semente = 11; const ac = (n) => { semente = (semente * 48271) % 2147483647; return Math.floor((semente / 2147483647) * n); };
    let esticadas = 0, ligadas = 0;
    for (let v = 0; v < 60; v++) {
      const w = novo(5, 5, (d) => {
        d.uteis = !!ac(2); d.inicio = T(-ac(30)); d.etapas.forEach((x) => { x.dur = 1 + ac(10); });
        d.tarefas.forEach((x, i) => { x.dur = 1 + ac(5); x.feita = !ac(4); for (const k of [1, 2, 6]) if (i >= k && !ac(4)) x.ligacoes[d.tarefas[i - k].id] = { tipo: ['FS', 'FS', 'SS', 'FF'][ac(4)], lag: ac(4) - 1 }; });
      });
      const c = await w.abrir(w.tkA, HOJE);
      if (v % 2) { // idas e voltas com o cliente
        for (let k = 0; k < 5; k++) { const x = `t${ac(5)}_${ac(5)}`, n = -ac(8); c.ev(`(() => { const s = ${t(x)}; if (s.feita || rodadaAberta(s) || etapaFeita(s.etapa)) return; entregar(s, '${T(n)}'); if (${ac(2)} && rodadaAberta(s)) { voltouDoCliente(s, iso(HOJE)); desenhar(); } })()`); }
        await c.ev('gravar()');
      }
      const r = JSON.parse(c.ev(`(() => { const erros = []; let est = 0, lig = 0;
        P.etapas.forEach((x, i) => { if (x.estica) est++; const fechada = etapaFeita(i);
          if (!fechada && HOJE > x.ate) erros.push('mãe aberta terminando no passado'); if (x.ate < x.prazo) erros.push('ate < prazo');
          if (i && x.apos === 'auto' && !etapaFeita(i) && x.de <= P.etapas[i - 1].ate) erros.push('mãe ' + i + ' começou antes da anterior acabar');
          if (!fechada) daEtapa(i).forEach((s) => { const d = datasDe(s); if (d && d.fim > x.prazo && !s.feita) erros.push('subtarefa passa da mãe'); }); });
        vivas().forEach((s) => { const d = datasDe(s); if (!d || !d.lig || s.feita) return; lig++;
          ligacoes(s).forEach((l) => { if (l.tipo === 'FS' && l.lag >= 0 && !s.cliente?.length && d.ini <= l.d.ate) erros.push('começou antes de a anterior acabar'); if (l.d.ate < l.d.fim) erros.push('ate'); }); });
        const f = () => JSON.stringify([P.etapas.map((x) => [x.de, x.prazo, x.ate]), vivas().map(datasDe)]); const a = f(); calcular(P); congelar(); if (a !== f()) erros.push('a conta muda sozinha');
        return JSON.stringify({ erros, est, lig }); })()`));
      assert.deepStrictEqual(r.erros, [], 'projeto sorteado ' + v); esticadas += r.est; ligadas += r.lig;
      // o servidor (sino) chega às mesmas datas
      const tela = c.ev("vivas().filter((x) => respsDe(x).includes(EU) && !x.feita && !ficouDeFora(x) && !naoProg(x) && !rodadaAberta(x) && prazoDe(x) && prazoDe(x) <= iso(HOJE)).map((x) => x.sid + prazoDe(x)).sort().join()");
      assert.strictEqual(lib.sino(w.estado, 'a', w.tkA).resumo.tarefas.map((x) => x.tarefaId + x.data).sort().join(), tela);
    }
    assert.ok(esticadas > 20 && ligadas > 200, `sorteio fraco: ${esticadas} ${ligadas}`);
    ok(`60 projetos sorteados: ${ligadas} ligações abertas, ${esticadas} mães empurradas, sempre coerentes e iguais no servidor`);
  }

  // ---------- muitas ligações cruzadas não deixam a tela lenta ----------
  {
    const w = novo(1, 60, (d) => { d.tarefas.forEach((x, i) => { for (const k of [1, 2, 3]) if (i >= k) x.ligacoes[d.tarefas[i - k].id] = { tipo: 'FS', lag: 0 }; }); });
    const c = await w.abrir(w.tkA, HOJE), t0 = Date.now(); c.ev('calcular(P)'); const ms = Date.now() - t0;
    assert.ok(ms < 500, ms + ' ms'); ok(`corrente de 60 com 3 ligações cada: ${ms} ms`);
  }
  console.log('\nTUDO OK (teste_projetos_empurra)'); process.exit(0);
})().catch((x) => { console.error(x); process.exit(1); });
