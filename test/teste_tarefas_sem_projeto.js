// TAREFAS DA PRÓPRIA PESSOA ("Minhas tarefas" e nota que vira tarefa), com o servidor de verdade: sem projeto só ela vê (nem o admin);
// com projeto entra nas avulsas; mover leva tudo; a foto da nota vira outra, da tarefa; outra conta não chega em nada.
const assert = require('assert');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

(async () => {
  const m = await montarMundo();
  try {
    const { api, deve, ids: { A, B } } = m;
    const ana = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const idBia = (await deve('POST', '/api/app/equipe/pessoas', { ...ana, corpo: { nome: 'Bia', pin: '1234' } })).id;
    const bia = { app: 'tokA', pessoa: (await deve('POST', '/api/app/equipe/entrar', { app: 'tokA', corpo: { pessoaId: idBia, pin: '1234' } })).token };
    const minhas = async (quem) => (await deve('GET', '/api/app/projetos-minhas', quem)).docs;
    const doPessoal = async (quem) => (await minhas(quem)).find((d) => d.pessoal);

    // sem projeto
    const r = await deve('POST', '/api/app/projetos-minhas', { ...bia, corpo: { id: 't_nota1', nome: 'Ligar para a loja', itens: [{ t: 'preço' }, { t: 'prazo', feito: true }, { t: ' ' }], texto: 'falar com a gerente', fotosDaNota: [A.fotoDeNota] } });
    assert.strictEqual(r.projetoId, 'pessoal_' + idBia);
    assert.strictEqual(r.semFoto, 0);
    const inteiro = (await deve('GET', '/api/app/projetos/' + r.projetoId, bia)).projeto, t = inteiro.tarefas[0];
    assert.deepStrictEqual([t.nome, t.grupo, t.resps, t.checklist.map((i) => [i.t, i.feito])], ['Ligar para a loja', 'avulsa', [idBia], [['preço', false], ['prazo', true]]]);
    assert.ok(t.comentarios[0].texto === 'falar com a gerente' && /^projetos\//.test(t.comentarios[0].fotos[0].k));
    ok('a nota virou tarefa sem projeto, com checklist, texto e a foto copiada');

    await deve('POST', '/api/app/projetos-minhas', { ...bia, corpo: { id: 't_nota1', nome: 'Ligar para a loja' } });
    assert.strictEqual((await doPessoal(bia)).tarefas.length, 1);
    assert.ok(!(await doPessoal(ana)), 'a Ana (admin) não recebe');
    for (const [met, c, corpo] of [['GET', ''], ['POST', '/mudancas', { operacoes: [{ op: 'tarefa.excluir', id: 't_nota1' }] }], ['GET', '/historico'], ['GET', '/copias'], ['DELETE', '', { confirmacao: 'Sem projeto' }]]) {
      assert.strictEqual((await api(met, '/api/app/projetos/' + r.projetoId + c, { ...ana, corpo })).status, 404, met + c);
    }
    assert.ok(!(await deve('GET', '/api/app/projetos', bia)).projetos.some((p) => /^pessoal_/.test(p.id)), 'não aparece na lista de projetos');
    ok('repetir não duplica; ninguém mais abre, nem o admin; não entra na lista de projetos');

    // o sino: prazo de hoje avisa só a dona
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    await deve('POST', `/api/app/projetos/${r.projetoId}/mudancas`, { ...bia, corpo: { operacoes: [{ op: 'tarefa.mudar', id: 't_nota1', campos: { prazo: hoje } }] } });
    const sino = async (q) => (await deve('GET', '/api/app/projetos-avisos', q)).resumo.tarefas.map((x) => x.tarefaId);
    assert.ok((await sino(bia)).includes('t_nota1') && !(await sino(ana)).includes('t_nota1'));
    for (const op of [{ op: 'projeto.mudar', campos: { pessoas: [idBia, 'p_x'] } }, { op: 'etapa.criar', id: 'e_1', campos: { nome: 'x' } }]) {
      assert.strictEqual((await api('POST', `/api/app/projetos/${r.projetoId}/mudancas`, { ...bia, corpo: { operacoes: [op] } })).status, 400);
    }
    assert.strictEqual((await api('POST', '/api/app/projetos', { ...ana, corpo: { id: 'pessoal_falso1', nome: 'x' } })).status, 400);
    ok('o prazo avisa só a dona; não dá para pôr gente nem tarefa mãe ali');

    // com projeto: só quem participa
    const alvo = A.projetoTarefasId;
    assert.strictEqual((await api('POST', '/api/app/projetos-minhas', { ...bia, corpo: { nome: 'x', projeto: alvo } })).status, 404);
    assert.strictEqual((await api('POST', '/api/app/projetos-minhas/mover', { ...bia, corpo: { tarefa: 't_nota1', projeto: alvo } })).status, 404);
    assert.strictEqual((await doPessoal(bia)).tarefas.length, 1, 'recusado não some');
    const doc = (await deve('GET', '/api/app/projetos/' + alvo, ana)).projeto;
    await deve('POST', `/api/app/projetos/${alvo}/mudancas`, { ...ana, corpo: { operacoes: [{ op: 'projeto.mudar', campos: { pessoas: [...doc.pessoas, idBia] } }] } });
    const n = await deve('POST', '/api/app/projetos-minhas', { ...bia, corpo: { nome: 'Direto no projeto', projeto: alvo, prazo: hoje } });
    assert.strictEqual(n.projetoId, alvo);
    await deve('POST', '/api/app/projetos-minhas/mover', { ...bia, corpo: { tarefa: 't_nota1', projeto: alvo } });
    const la = (await deve('GET', '/api/app/projetos/' + alvo, ana)).projeto.tarefas;
    const foi = la.find((x) => x.id === 't_nota1');
    assert.ok(la.some((x) => x.id === n.tarefaId && x.grupo === 'avulsa') && foi.checklist.length === 2 && foi.comentarios.length === 1 && foi.prazo === hoje);
    assert.strictEqual((await doPessoal(bia)).tarefas.length, 0);
    assert.strictEqual((await api('POST', '/api/app/projetos-minhas/mover', { ...bia, corpo: { tarefa: 't_nota1', projeto: alvo } })).status, 404);
    ok('com projeto vai para as avulsas só de quem participa; mover leva checklist, comentário, foto e data');

    const intrusa = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    for (const c of ['/api/app/projetos-minhas', '/api/app/projetos-minhas/mover']) {
      const x = await api('POST', c, { ...intrusa, corpo: { nome: 'x', tarefa: 't_nota1', projeto: alvo } });
      assert.ok(x.status >= 400 && x.status < 500, c + ' ' + x.status);
    }
    const notas = await deve('GET', '/api/app/notas-minhas', bia);
    assert.deepStrictEqual([notas.rico, notas.conclui, notas.tarefas], [true, true, true]);
    ok('outra conta é recusada, e o servidor avisa o programa do que sabe fazer');
    console.log('TUDO CERTO: tarefas sem projeto');
  } finally { await m.fechar(); }
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
