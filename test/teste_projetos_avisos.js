// SINO das TAREFAS: "colocou você", "está liberada", as marcações com @ e o resumo do dia (lib/projetos-avisos.js e calculo.js).
// Duas pessoas de verdade (Ana, admin, e Bia), com a tela (simulada) gravando pelo mesmo caminho de sempre.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { novo, lib } = require('./utilitarios_tela_projetos');

const ok = (m) => console.log('OK  ' + m);
const ID = 'pj_teste1';
const HOJE = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const maisDias = (n) => { const d = new Date(HOJE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const T = (sid) => `P.tarefas.find((t) => t.sid === '${sid}')`;
// ops direto no servidor, como cada pessoa
const pessoa = (w, tk) => ({
  sino: () => lib.sino(w.estado, 'a', tk),
  avisos: () => lib.sino(w.estado, 'a', tk).avisos.map((a) => [a.tipo, a.tarefaId, a.lida]),
  faz: (...operacoes) => lib.mudar(w.estado, 'a', tk, ID, { operacoes }),
  ler: (ids) => lib.lerDoSino(w.estado, 'a', tk, ids)
});
const mudarT = (id, campos) => ({ op: 'tarefa.mudar', id, campos });
const mudarE = (id, campos) => ({ op: 'etapa.mudar', id, campos });
const ligar = (alvo, pred, tipo) => ({ op: 'ligacao.por', alvo, pred, tipo });
const duas = (...a) => { const w = novo(...a); return { w, ana: pessoa(w, w.tkA), bia: pessoa(w, w.tkB) }; };

(async () => {
  // ---------- colocou você ----------
  {
    const { w, ana, bia } = duas();
    assert.deepStrictEqual([ana.sino().avisos, bia.sino().avisos], [[], []], 'projeto novo não avisa ninguém');
    const A = await w.abrir(w.tkA);
    A.ev(`${T('t0_1')}.resps = ['${w.ana}', '${w.bia}']`); await A.ev('gravar()');
    const [a] = bia.sino().avisos;
    assert.deepStrictEqual([a.tipo, a.tarefaId, a.tarefaNome, a.projetoNome, a.nomeDe, a.lida], ['posto', 't0_1', 'Tar 0.1', 'Casa', 'Ana Souza', false]);
    assert.deepStrictEqual(ana.avisos(), [], 'quem já era responsável, e quem fez a mudança, não recebe');
    // abrir a tarefa conta como lido, só para ela
    const B = await w.abrir(w.tkB);
    assert.strictEqual(B.ev('meusAvisos().length'), 1);
    B.ev(`aberta = ${T('t0_1')}.id; desenhar()`); await B.ev('gravar()');
    assert.deepStrictEqual(bia.avisos(), [['posto', 't0_1', true]]);
    assert.ok(!lib.historico(w.estado, 'a', w.tkA, ID).some((l) => l.op === 'aviso.ler'), 'ler não é história');
    // saiu da tarefa: o aviso some; voltou: é novo
    ana.faz(mudarT('t0_1', { resps: [w.ana] })); assert.deepStrictEqual(bia.avisos(), []);
    ana.faz(mudarT('t0_1', { resps: [w.bia] })); assert.deepStrictEqual(bia.avisos(), [['posto', 't0_1', false]]);
    // concluída: não há mais o que avisar
    ana.faz(mudarT('t0_1', { feita: true })); assert.deepStrictEqual(bia.avisos(), []);
    // a própria pessoa se colocou
    bia.faz(mudarT('t1_0', { resps: [w.bia] })); assert.deepStrictEqual(bia.avisos(), []);
    // tarefa mãe: um aviso só, o dela
    ana.faz(mudarE('e2', { resps: [w.bia] })); assert.deepStrictEqual(bia.avisos(), [['posto', 'e2', false]]);
    // tarefa nova já no nome dela; e quem não participa do projeto não recebe
    ana.faz({ op: 'tarefa.criar', id: 't_nova', campos: { nome: 'Nova', grupo: 'avulsa', prazo: maisDias(9), resps: [w.bia, 'p_de_fora'] } });
    assert.deepStrictEqual(bia.avisos().map((x) => x[1]).sort(), ['e2', 't_nova']);
    assert.strictEqual(w.doc().tarefas.find((t) => t.id === 't_nova').avisos.length, 1);
    ok('"colocou você" chega a quem foi colocado, some quando deixa de valer, e conta como lido ao abrir a tarefa');
  }

  // ---------- está liberada ----------
  {
    const { w, ana, bia } = duas(3, 4);
    ana.faz(ligar('t0_2', 't0_0'), ligar('t0_2', 't0_1'), ligar('t0_3', 't0_0', 'SS'), mudarT('t0_2', { resps: [w.bia] }), mudarT('t0_3', { resps: [w.bia] }));
    bia.ler(bia.sino().avisos.map((a) => a.id));
    const livres = () => bia.sino().avisos.filter((a) => a.tipo === 'livre').map((a) => [a.tarefaId, a.ant, a.nomeDe]);
    ana.faz(mudarT('t0_0', { feita: true })); assert.deepStrictEqual(livres(), [], 'ainda falta a outra; e "começam juntas" não espera término');
    ana.faz(mudarT('t0_1', { feita: true })); assert.deepStrictEqual(livres(), [['t0_2', 'Tar 0.1', 'Ana Souza']]);
    ana.faz(mudarT('t0_1', { feita: false })); assert.deepStrictEqual(livres(), [], 'reaberta a anterior, o aviso deixa de valer');
    bia.faz(mudarT('t0_1', { feita: true })); assert.deepStrictEqual(livres(), [], 'quem concluiu a anterior já sabe');
    ana.faz(mudarT('t0_1', { feita: false }), mudarT('t0_2', { status: 'andamento' })); ana.faz(mudarT('t0_1', { feita: true }));
    assert.deepStrictEqual(livres(), [], 'a que já começou não precisa de aviso');
    ok('"está liberada" só depois da última anterior, e nunca para quem concluiu ou já começou');
  }
  {
    // tarefa mãe concluída libera a seguinte: um aviso por pessoa, também para quem só tem subtarefa nela
    const { w, ana, bia } = duas(3, 2);
    ana.faz(mudarT('t1_1', { resps: [w.bia] })); bia.ler(bia.sino().avisos.map((a) => a.id));
    const livres = () => bia.sino().avisos.filter((a) => a.tipo === 'livre').map((a) => [a.tarefaId, a.ant]);
    ana.faz(mudarT('t0_0', { feita: true })); assert.deepStrictEqual(livres(), []);
    ana.faz(mudarT('t0_1', { feita: true })); assert.deepStrictEqual(livres(), [['e1', 'Mae 0']], 'a última subtarefa conclui a mãe');
    ana.faz(mudarT('t0_1', { feita: false })); assert.deepStrictEqual(livres(), []);
    ana.faz(mudarE('e0', { status: 'feito' })); assert.deepStrictEqual(livres(), [['e1', 'Mae 0']], 'concluída com subtarefa sem fazer');
    // duas mães antes: só quando a última terminar
    ana.faz(mudarE('e2', { apos: 'e0', tambem: [{ i: 'e1', tipo: 'FS', lag: 0 }], resps: [w.bia] }));
    ana.faz(mudarE('e0', { status: '' })); ana.faz(mudarE('e0', { status: 'feito' }));
    assert.ok(!livres().some((x) => x[0] === 'e2'));
    ana.faz(mudarE('e1', { status: 'feito' })); assert.deepStrictEqual(livres(), [['e2', 'Mae 1']]);
    ok('a tarefa mãe concluída libera a seguinte, com um aviso por pessoa');
  }

  // ---------- resumo do dia ----------
  {
    const avulsa = (id, nome, prazo, resps, mais) => ({ id, nome, grupo: 'avulsa', prazo, resps, ordem: 0, ligacoes: {}, ...mais });
    const { w, ana, bia } = duas(1, 1, (d) => {
      d.inicio = maisDias(20);
      const b = d.pessoas[1];
      d.tarefas.push(avulsa('a1', 'Hoje', HOJE, [b]), avulsa('a2', 'Ontem', maisDias(-1), [b]), avulsa('a3', 'Semana passada', maisDias(-7), [b]), avulsa('a4', 'Amanhã', maisDias(1), [b]),
        avulsa('a5', 'Feita', maisDias(-3), [b], { feita: true }), avulsa('a6', 'Com o cliente', maisDias(-2), [b]), avulsa('a7', 'Da Ana', HOJE, [d.pessoas[0]]));
    });
    ana.faz({ op: 'entrega.criar', alvo: 'a6', id: 'n1', de: maisDias(-2) });
    const r = bia.sino().resumo;
    assert.deepStrictEqual([r.dia, r.hoje, r.atrasadas, r.tarefas.map((t) => t.tarefaNome)], [HOJE, 1, 2, ['Hoje', 'Semana passada', 'Ontem']]);
    assert.deepStrictEqual(ana.sino().resumo.tarefas.map((t) => t.tarefaId), ['a7']);
    // excluída ou concluída sai na hora (o que fica guardado em memória não pode envelhecer)
    ana.faz({ op: 'tarefa.excluir', id: 'a3' }); bia.faz(mudarT('a1', { feita: true }));
    assert.deepStrictEqual(bia.sino().resumo.tarefas.map((t) => t.tarefaId), ['a2']);
    // saiu do projeto: não vê mais nada dele
    ana.faz({ op: 'projeto.mudar', campos: { pessoas: [w.ana] } });
    assert.deepStrictEqual([bia.sino().avisos, bia.sino().resumo.atrasadas], [[], 0]);
    ok('o resumo traz só o que é da pessoa, sem o que está com o cliente, e acompanha cada mudança');
  }

  // ---------- o sino e a tela dizem a mesma coisa ----------
  {
    let semente = 7; const ac = (n) => { semente = (semente * 48271) % 2147483647; return Math.floor((semente / 2147483647) * n); };
    let total = 0;
    for (let volta = 0; volta < 80; volta++) {
      const { w, bia } = duas(4, 4, (d) => {
        d.inicio = maisDias(-ac(40));
        d.etapas.forEach((e) => { e.dur = 1 + ac(12); if (!ac(6)) e.prog = false; });
        d.tarefas.forEach((t, i) => { t.resps = ac(3) ? [d.pessoas[1]] : null; t.feita = !ac(4); t.di = ac(2) ? ac(5) : null; t.df = t.di === null ? null : t.di + ac(4); if (i && !ac(3)) t.ligacoes[d.tarefas[i - 1].id] = { tipo: 'FS', lag: ac(3) - 1 }; t.dur = 1 + ac(3); });
      });
      const B = await w.abrir(w.tkB, HOJE, '');
      const daTela = JSON.parse(B.ev("JSON.stringify(coletarMinhas().filter((x) => !x.t.feita && ['hoje', 'atrasadas'].includes(grupoDe(x))).map((x) => x.t.sid + ' ' + x.data).sort())"));
      const s = bia.sino().resumo;
      assert.deepStrictEqual(s.tarefas.map((t) => `${t.tarefaId} ${t.data}`).sort(), daTela); total += daTela.length;
    }
    assert.ok(total > 50, 'o sorteio precisa ter tarefas: ' + total);
    ok(`em 80 projetos sorteados o resumo bate com "Minhas tarefas" (${total} tarefas)`);
  }

  // ---------- marcar todas como lidas ----------
  {
    const { w, ana, bia } = duas();
    ana.faz(mudarT('t0_0', { resps: [w.bia] }), mudarT('t0_1', { resps: [w.bia] }), { op: 'comentario.criar', alvo: 't0_2', id: 'c1', texto: '@Bia olhe', marcados: [w.bia] });
    assert.deepStrictEqual(bia.avisos().map((a) => [a[0], a[2]]).sort(), [['arroba', false], ['posto', false], ['posto', false]]);
    const ids = bia.sino().avisos.map((a) => a.id);
    ana.ler(ids); assert.ok(bia.avisos().every((a) => !a[2]), 'uma pessoa não lê pela outra');
    const rev = w.doc().rev;
    bia.ler(['lixo', 'pj_nao_tem1:t:v', `${ID}:t0_0:__proto__`, `${ID}:nao_tem:v_1`, '../../x:y:z', null]); assert.strictEqual(w.doc().rev, rev);
    const r = bia.ler(ids);
    assert.ok(r.avisos.length === 3 && r.avisos.every((a) => a.lida)); assert.strictEqual(w.doc().rev, rev + 1);
    bia.ler(ids); assert.strictEqual(w.doc().rev, rev + 1, 'repetir não muda nada');
    // quem está com o projeto aberto não apaga o "lido" nem cria aviso pela tela
    const A = await w.abrir(w.tkA); A.ev(`${T('t2_0')}.nome = 'x'`); await A.ev('gravar()');
    assert.ok(bia.avisos().every((a) => a[2]));
    ok('"Marcar como lidas" vale só para quem pediu, e pedido estranho não muda nada');
  }

  // ---------- não atrapalha o resto ----------
  {
    const { w, ana, bia } = duas();
    ana.faz(mudarT('t0_0', { resps: [w.bia] }));
    const pasta = path.dirname(fs.readdirSync(path.join(path.dirname(w.estado), 'projetos'), { recursive: true }).map((f) => path.join(path.dirname(w.estado), 'projetos', String(f))).find((f) => f.endsWith(ID + '.json')));
    const erro = console.error; console.error = () => {};
    try { fs.writeFileSync(path.join(pasta, 'pj_estragado1.json'), '{'); assert.strictEqual(bia.avisos().length, 1, 'um projeto ilegível não derruba o sino'); } finally { console.error = erro; }
    // um defeito na conta do aviso não impede de salvar
    const avisos = require('../lib/projetos-avisos'), antes = avisos.antes; avisos.antes = () => { throw new Error('defeito'); };
    console.error = () => {};
    try { ana.faz(mudarT('t0_1', { resps: [w.bia] })); } finally { avisos.antes = antes; console.error = erro; }
    assert.deepStrictEqual(w.doc().tarefas.find((t) => t.id === 't0_1').resps, [w.bia]);
    // modelo do escritório: nunca avisa
    lib.criar(w.estado, 'a', w.tkA, { id: 'modelo_completo', nome: 'Modelo', inicio: HOJE, pessoas: [w.ana, w.bia], etapas: [{ id: 'e0', nome: 'Mae', dur: 1 }], tarefas: [{ id: 'm1', nome: 'x', grupo: 'etapa', etapa: 'e0' }] });
    lib.mudar(w.estado, 'a', w.tkA, 'modelo_completo', { operacoes: [mudarT('m1', { resps: [w.bia] })] });
    assert.ok(!bia.sino().avisos.some((a) => a.projetoId === 'modelo_completo'));
    ok('projeto ilegível, defeito na conta e modelo não atrapalham');
  }

  // ---------- peso: o programa pergunta de 3 em 3 minutos ----------
  {
    const { w, bia } = duas(20, 15);
    const pasta = path.join(path.dirname(w.estado), 'projetos'), arq = fs.readdirSync(pasta, { recursive: true }).map((f) => path.join(pasta, String(f))).find((f) => f.endsWith(ID + '.json'));
    const doc = fs.readFileSync(arq, 'utf8');
    for (let i = 0; i < 59; i++) fs.writeFileSync(path.join(path.dirname(arq), `pj_copia${String(i).padStart(4, '0')}.json`), doc.replace(`"id":"${ID}"`, `"id":"pj_copia${String(i).padStart(4, '0')}"`));
    const t0 = process.hrtime.bigint(); bia.sino(); const t1 = process.hrtime.bigint(); const r = bia.sino(); const t2 = process.hrtime.bigint();
    const ms = (a, b) => Number(b - a) / 1e6, kb = Buffer.byteLength(JSON.stringify(r)) / 1024;
    assert.ok(ms(t1, t2) < ms(t0, t1), 'a segunda pergunta aproveita a primeira'); assert.ok(kb < 40, `resposta de ${kb} KB`);
    ok(`60 projetos de 300 tarefas: ${ms(t0, t1).toFixed(0)} ms na primeira vez, ${ms(t1, t2).toFixed(0)} ms depois, ${kb.toFixed(1)} KB`);
  }
  console.log('\nTUDO OK (teste_projetos_avisos)');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
