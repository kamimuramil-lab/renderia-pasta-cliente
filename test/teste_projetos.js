// PROJETOS do RENDERIA 3.0: HTTP de verdade (server.js + licença FALSA com duas contas). Quem pode o quê, duas pessoas mexendo ao
// mesmo tempo, checklists e comentários, lixeira, histórico, a conta que não foi ligada, arquivo estragado e backup.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-projetos-'));
const ARMAZ = path.join(TMP, 'armazenamento');
const ok = (m) => console.log('OK  ' + m);
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'EscritorioA', tokB: 'escritorioB', tokC: 'escritorioC' }[token];
      const nivel = { tokA: 'completo', tokB: 'pro', tokC: 'completo' }[token];
      res.end(JSON.stringify(usuario ? { valida: true, usuario, nivel, limiteFotos: 50, recursos: { paginaProjeto: true } } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, {
    PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARMAZ,
    LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}`, PROJETOS_CONTAS: ' escritorioa, escritorioB '
  });
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  await new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + saida)); }
    }, 100);
  });
  const BASE = `http://127.0.0.1:${porta}`;
  const api = async (metodo, caminho, quem = {}, corpo) => {
    const headers = {};
    if (quem.lic !== null) headers['x-sessao-token'] = quem.lic || 'tokA';
    if (quem.p) headers['x-pessoa-token'] = quem.p;
    if (quem.a) headers['x-admin-token'] = quem.a;
    const o = { method: metodo, headers };
    if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corpo); }
    const r = await fetch(BASE + '/api/app/' + caminho, o);
    let json = null; try { json = await r.json(); } catch (e) { /* sem corpo */ }
    return { status: r.status, json };
  };
  const deve = async (metodo, caminho, quem, corpo) => {
    const r = await api(metodo, caminho, quem, corpo);
    assert.strictEqual(r.status, 200, `${metodo} ${caminho} -> ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  };

  try {
    // ---------- portas ----------
    assert.strictEqual((await api('GET', 'projetos', { lic: null })).status, 401);
    let r = await api('GET', 'projetos', { lic: 'tokC' });
    assert.deepStrictEqual([r.status, r.json.semRecurso], [404, 'projetos']);
    ok('sem sessão = 401; conta que não está em PROJETOS_CONTAS = 404 (mesmo com a licença boa)');

    r = await api('GET', 'projetos', {});
    assert.deepStrictEqual([r.status, r.json.precisaEquipe], [409, true]);
    const eq = await deve('POST', 'equipe/iniciar', {}, { nome: 'Ana', senha: 'segredo1' });
    const ana = { p: eq.token, a: eq.tokenAdmin };
    r = await api('GET', 'projetos', {});
    assert.deepStrictEqual([r.status, r.json.precisaPessoa], [401, true]);
    ok('sem equipe ou sem dizer quem é, nada de projeto');

    const bia = { id: (await deve('POST', 'equipe/pessoas', ana, { nome: 'Bia', pin: '1111' })).id };
    bia.p = (await deve('POST', 'equipe/entrar', {}, { pessoaId: bia.id, pin: '1111' })).token;
    const caio = { id: (await deve('POST', 'equipe/pessoas', ana, { nome: 'Caio', pin: '2222' })).id };
    caio.p = (await deve('POST', 'equipe/entrar', {}, { pessoaId: caio.id, pin: '2222' })).token;
    const dora = { id: (await deve('POST', 'equipe/pessoas', ana, { nome: 'Dora (admin sem PIN)', admin: true, senha: 'segredo2' })).id };
    dora.p = (await deve('POST', 'equipe/entrar', {}, { pessoaId: dora.id })).token;

    // ---------- criar ----------
    const novo = {
      id: 'pj_casa000001', nome: 'Casa de teste', inicio: '2026-12-01', arq: true, pessoas: [bia.id, 'inventada'], responsavel: bia.id,
      etapas: [{ id: 'E0', nome: 'Conceitual', dur: 6 }, { id: 'E1', nome: 'Executivo', dur: 25, apos: 'E0' }],
      tarefas: [
        { id: 't1', nome: 'Primeiros passos', grupo: 'etapa', etapa: 'E0', checklist: [{ id: 'i1', t: 'Medir' }] },
        { id: 't2', nome: 'Caderno', grupo: 'etapa', etapa: 'E0', ligacoes: { t1: { tipo: 'FS', lag: 2 } } }
      ]
    };
    assert.strictEqual((await api('POST', 'projetos', { p: bia.p }, novo)).status, 403);
    assert.strictEqual((await api('POST', 'projetos', { p: dora.p }, novo)).status, 403);
    await deve('POST', 'projetos', ana, novo);
    assert.strictEqual((await deve('POST', 'projetos', ana, novo)).jaExistia, true);
    let doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto;
    assert.deepStrictEqual([doc.pessoas, doc.responsavel, doc.etapas.length, doc.tarefas.length], [[bia.id], bia.id, 2, 2]);
    assert.deepStrictEqual([doc.tarefas[0].checklist[0].t, doc.tarefas[1].ligacoes], ['Medir', { t1: { tipo: 'FS', lag: 2 } }]);
    ok('só admin (com PIN ou senha) cria; repetir o envio não duplica; participante inventado não entra');

    r = await deve('GET', 'projetos', { p: bia.p });
    assert.deepStrictEqual([r.projetos.length, r.projetos[0].tarefas, r.admin], [1, 2, false]);
    assert.strictEqual((await deve('GET', 'projetos', { p: caio.p })).projetos.length, 0);
    assert.strictEqual((await api('GET', 'projetos/pj_casa000001', { p: caio.p })).status, 404);
    assert.strictEqual((await deve('GET', 'projetos', { p: dora.p })).projetos.length, 0); // admin sem prova = equipe comum
    assert.strictEqual((await deve('GET', 'projetos', { p: ana.p })).projetos.length, 0); // nem a primeira admin, se não tem PIN
    assert.strictEqual((await deve('GET', 'projetos', ana)).projetos.length, 1); // com a senha de admin
    await deve('POST', 'equipe/segredo', { p: ana.p }, { pin: '9999' });
    assert.strictEqual((await deve('GET', 'projetos', { p: ana.p })).projetos.length, 1); // com PIN
    ok('quem não participa não vê; perfil admin sem PIN não ganha poderes sem a senha');

    // ---------- duas pessoas ao mesmo tempo ----------
    const M = 'projetos/pj_casa000001/mudancas';
    const rev = doc.rev;
    const juntas = await Promise.all([
      api('POST', M, { p: bia.p }, { rev, operacoes: [{ op: 'tarefa.mudar', id: 't1', campos: { status: 'andamento', prazo: '2026-12-10' } }] }),
      api('POST', M, ana, { rev, operacoes: [{ op: 'tarefa.mudar', id: 't1', campos: { nome: 'Primeiros passos e informações' } }, { op: 'tarefa.mudar', id: 't2', campos: { resps: [bia.id] } }] })
    ]);
    assert.deepStrictEqual(juntas.map((x) => x.status), [200, 200]);
    assert.ok(juntas.some((x) => x.json.projeto), 'quem estava atrasado recebe o projeto atualizado');
    doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto;
    const t1 = () => doc.tarefas.find((t) => t.id === 't1');
    assert.deepStrictEqual([t1().status, t1().prazo, t1().nome, doc.tarefas[1].resps, doc.rev], ['andamento', '2026-12-10', 'Primeiros passos e informações', [bia.id], rev + 2]);
    assert.deepStrictEqual(await deve('GET', `projetos/pj_casa000001?rev=${doc.rev}`, ana), { ok: true, igual: true, rev: doc.rev });
    ok('duas pessoas mexendo juntas: nada se apaga; quem está em dia não recebe o projeto de novo');

    // ---------- o que a equipe faz ----------
    await deve('POST', M, { p: bia.p }, { operacoes: [
      { op: 'tarefa.criar', id: 't3', campos: { nome: 'Nova da Bia', grupo: 'etapa', etapa: 'E1' } },
      { op: 'tarefa.mudar', id: 't3', campos: { feita: true, naoExiste: 'x', feitaPor: 'outro', criadaPor: 'outro' } },
      { op: 'item.criar', alvo: 't3', id: 'i2', t: 'Conferir' },
      { op: 'item.mudar', alvo: 't3', id: 'i2', campos: { feito: true } },
      { op: 'comentario.criar', alvo: 't3', id: 'c1', texto: 'Feito, @Ana', itens: [{ id: 'i3', t: 'Ver depois' }] },
      { op: 'item.mudar', alvo: 't3', comentario: 'c1', id: 'i3', campos: { feito: true } },
      { op: 'entrega.criar', alvo: 'E0', id: 'r1', de: '2026-12-10' },
      { op: 'entrega.mudar', alvo: 'E0', id: 'r1', campos: { ate: '2026-12-14' } }
    ] });
    doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto;
    const t3 = () => doc.tarefas.find((t) => t.id === 't3');
    assert.deepStrictEqual([t3().feita, t3().feitaPor, t3().criadaPor, t3().naoExiste, /^\d{4}-/.test(t3().feitaEm)], [true, bia.id, bia.id, undefined, true]);
    assert.deepStrictEqual([t3().checklist[0].por, t3().comentarios[0].quem, t3().comentarios[0].itens[0].por], [bia.id, bia.id, bia.id]);
    assert.deepStrictEqual(doc.etapas[0].entregas, [{ id: 'r1', de: '2026-12-10', ate: '2026-12-14' }]);
    ok('equipe cria, conclui, comenta e marca checklist; quem fez e quando é o servidor que diz');

    const revAntes = doc.rev;
    await deve('POST', M, { p: bia.p }, { operacoes: [{ op: 'comentario.criar', alvo: 't3', id: 'c1', texto: 'repetido' }, { op: 'tarefa.criar', id: 't3', campos: { nome: 'repetida' } }, { op: 'item.excluir', alvo: 't3', id: 'nao_tem' }] });
    doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto;
    assert.deepStrictEqual([doc.rev, t3().comentarios.length, t3().nome], [revAntes, 1, 'Nova da Bia']);
    ok('reenviar o mesmo pedido não duplica nada');

    // ---------- o que a equipe NÃO faz (e o pedido é inteiro ou nada) ----------
    for (const [operacoes, status] of [
      [[{ op: 'tarefa.mudar', id: 't1', campos: { nome: 'não pode ficar' } }, { op: 'projeto.mudar', campos: { pessoas: [] } }], 403],
      [[{ op: 'projeto.mudar', campos: { responsavel: caio.id } }], 403],
      [[{ op: 'tarefa.restaurar', id: 't1' }], 403],
      [[{ op: 'tarefa.mudar', id: 't1', campos: { nome: '' } }], 400],
      [[{ op: 'tarefa.mudar', id: 't1', campos: { etapa: 'E9' } }], 400],
      [[{ op: 'ligacao.por', alvo: 't1', pred: 't2', tipo: 'FS' }], 400], // t2 já vem depois de t1
      [[{ op: 'ligacao.por', alvo: 't1', pred: '__proto__' }], 404],
      [[{ op: 'tarefa.mudar', id: 'nao_tem', campos: {} }], 404],
      [[{ op: 'constructor' }], 400],
      [[{ op: 'tarefa.criar', id: '__proto__', campos: { nome: 'x' } }], 400]
    ]) {
      r = await api('POST', M, { p: bia.p }, { operacoes });
      assert.strictEqual(r.status, status, JSON.stringify([operacoes, r.json]));
    }
    await deve('POST', M, ana, { operacoes: [{ op: 'comentario.criar', alvo: 't1', id: 'c2', texto: 'da Ana' }] });
    assert.strictEqual((await api('POST', M, { p: bia.p }, { operacoes: [{ op: 'comentario.excluir', alvo: 't1', id: 'c2' }] })).status, 403);
    doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto;
    assert.deepStrictEqual([t1().nome, t1().comentarios.length, doc.pessoas], ['Primeiros passos e informações', 1, [bia.id]]);
    ok('equipe não muda participantes nem apaga comentário alheio; ligação em círculo e pedido estragado não gravam nada');

    // ---------- lixeira e histórico ----------
    await deve('POST', M, { p: bia.p }, { operacoes: [{ op: 'tarefa.excluir', id: 't2' }] });
    assert.ok(!(await deve('GET', 'projetos/pj_casa000001', { p: bia.p })).projeto.tarefas.some((t) => t.id === 't2'));
    assert.ok((await deve('GET', 'projetos/pj_casa000001', ana)).projeto.tarefas.find((t) => t.id === 't2').removida);
    await deve('POST', M, ana, { operacoes: [{ op: 'tarefa.restaurar', id: 't2' }] });
    assert.strictEqual((await api('GET', 'projetos/pj_casa000001/historico', { p: bia.p })).status, 403);
    const h = (await deve('GET', 'projetos/pj_casa000001/historico', ana)).historico;
    assert.strictEqual(h[0].op, 'tarefa.restaurar');
    assert.deepStrictEqual(h.find((x) => x.op === 'tarefa.mudar' && x.campos.status).campos.status, ['', 'andamento']);
    assert.strictEqual(h.find((x) => x.op === 'tarefa.excluir').n, 'Bia');
    ok('excluir vai para a lixeira, só admin restaura e vê o histórico (quem, quando e o valor de antes)');

    assert.strictEqual((await api('DELETE', 'projetos/pj_casa000001', { p: bia.p }, { confirmacao: 'Casa de teste' })).status, 403);
    assert.strictEqual((await api('DELETE', 'projetos/pj_casa000001', ana, { confirmacao: 'casa' })).status, 400);
    await deve('DELETE', 'projetos/pj_casa000001', ana, { confirmacao: 'Casa de teste' });
    assert.strictEqual((await api('GET', 'projetos/pj_casa000001', ana)).status, 404);
    assert.strictEqual((await deve('GET', 'projetos/lixeira', ana)).projetos[0].id, 'pj_casa000001');
    await deve('POST', 'projetos/pj_casa000001/restaurar', ana);
    assert.strictEqual((await deve('GET', 'projetos/pj_casa000001', ana)).projeto.tarefas.length, 3);
    ok('excluir o projeto pede o nome, vai para a lixeira e volta inteiro');

    // ---------- o vínculo: as tarefas têm o id do projeto do programa ----------
    await deve('POST', 'projetos', ana, { id: 'proj_1790000000000_7', nome: 'Casa do programa', tarefas: [{ id: 't1', nome: 'Começo', grupo: 'avulsa', checklist: [{ id: 'i1', t: 'Item pesado' }] }] });
    await deve('POST', 'projetos/proj_1790000000000_7/mudancas', ana, { operacoes: [{ op: 'comentario.criar', alvo: 't1', id: 'c1', texto: 'comentário pesado' }, { op: 'projeto.mudar', campos: { nome: 'Casa renomeada' } }] });
    await deve('DELETE', 'projetos/proj_1790000000000_7', ana, { confirmacao: 'Casa renomeada' });
    r = await api('GET', 'projetos/proj_1790000000000_7', ana);
    assert.deepStrictEqual([r.status, r.json.naLixeira], [404, true]);
    r = await api('GET', 'projetos/proj_1790000000000_7', { p: bia.p });
    assert.deepStrictEqual([r.status, r.json.naLixeira], [404, undefined]); // quem não é admin não fica sabendo
    r = await api('POST', 'projetos', ana, { id: 'proj_1790000000000_7', nome: 'Por cima' });
    assert.deepStrictEqual([r.status, r.json.naLixeira], [409, true]);
    await deve('POST', 'projetos/proj_1790000000000_7/restaurar', ana);
    assert.strictEqual((await deve('GET', 'projetos/proj_1790000000000_7', ana)).projeto.tarefas[0].checklist[0].t, 'Item pesado');
    ok('tarefas excluídas não são começadas por cima: o admin é avisado e restaura');

    // ---------- Minhas tarefas ----------
    r = await deve('GET', 'projetos-minhas', { p: bia.p });
    assert.deepStrictEqual([r.docs.map((d) => d.id), r.eu, r.admin], [['pj_casa000001'], bia.id, false]);
    assert.ok(r.docs[0].tarefas.length && r.docs[0].tarefas.every((t) => !t.checklist.length && !t.comentarios.length && !t.anexos.length));
    assert.ok(!JSON.stringify(r).includes('Conferir'));
    assert.strictEqual((await deve('GET', 'projetos-minhas', { p: caio.p })).docs.length, 0);
    assert.strictEqual((await deve('GET', 'projetos-minhas', ana)).docs.length, 2);
    assert.strictEqual((await api('GET', 'projetos-minhas', { lic: 'tokC' })).status, 404);
    assert.strictEqual((await api('GET', 'projetos-minhas', { lic: null })).status, 401);
    ok('Minhas tarefas traz só o que a pessoa participa, sem listas, comentários nem imagens');

    // ---------- o modelo editado em dois computadores ----------
    const parte = (nome) => ({ combinado: { etapas: [{ nome, atividades: [{ nome: 'Fazer' }] }] } });
    assert.strictEqual((await deve('GET', 'projetos-modelo', ana)).versao, '');
    const v1 = (await deve('PUT', 'projetos-modelo', ana, { modelo: parte('Primeira'), versao: '' })).versao;
    assert.strictEqual((await deve('GET', 'projetos-modelo', ana)).versao, v1);
    await deve('PUT', 'projetos-modelo', ana, { modelo: parte('Do outro computador'), versao: v1 });
    r = await api('PUT', 'projetos-modelo', ana, { modelo: parte('Atrasada'), versao: v1 });
    assert.deepStrictEqual([r.status, r.json.modeloMudou], [409, true]);
    assert.strictEqual((await deve('GET', 'projetos-modelo', ana)).modelo.combinado.etapas[0].nome, 'Do outro computador');
    ok('quem salva o modelo atrasado é avisado e não apaga o do outro');

    // ---------- outra conta ----------
    const eqB = await deve('POST', 'equipe/iniciar', { lic: 'tokB' }, { nome: 'Bruno', senha: 'segredo3' });
    const bruno = { lic: 'tokB', p: eqB.token, a: eqB.tokenAdmin };
    assert.strictEqual((await deve('GET', 'projetos', bruno)).projetos.length, 0);
    for (const [m, c, corpo] of [['GET', ''], ['GET', '/historico'], ['POST', '/mudancas', { operacoes: [{ op: 'tarefa.excluir', id: 't1' }] }], ['DELETE', '', { confirmacao: 'Casa de teste' }]]) {
      assert.strictEqual((await api(m, 'projetos/pj_casa000001' + c, bruno, corpo)).status, 404);
    }
    assert.strictEqual((await api('GET', 'projetos', { lic: 'tokB', p: ana.p, a: ana.a })).status, 401); // a pessoa de um escritório não vale no outro
    ok('outra conta não vê nem mexe, e a pessoa de um escritório não vale no outro');

    // ---------- disco ----------
    const conta = fs.readdirSync(path.join(TMP, 'projetos')).find((d) => fs.existsSync(path.join(TMP, 'projetos', d, 'pj_casa000001.json')));
    const arq = path.join(TMP, 'projetos', conta, 'pj_casa000001.json');
    fs.writeFileSync(arq, '{estragado');
    doc = (await deve('GET', 'projetos/pj_casa000001', ana)).projeto; // vale a cópia anterior
    assert.ok(doc.tarefas.length === 3);
    fs.writeFileSync(arq + '.bak', '{estragado');
    assert.strictEqual((await api('GET', 'projetos/pj_casa000001', ana)).status, 500);
    assert.strictEqual((await api('POST', 'projetos', ana, novo)).status, 500);
    assert.strictEqual(fs.readFileSync(arq, 'utf8'), '{estragado');
    assert.deepStrictEqual((await deve('GET', 'projetos', ana)).ilegiveis, ['pj_casa000001']);
    ok('arquivo estragado: usa a cópia anterior; sem cópia, avisa e não grava por cima');

    process.env.DADOS_DIR = TMP; process.env.ARMAZENAMENTO_LOCAL_TESTE = '1'; process.env.ARMAZENAMENTO_LOCAL_DIR = ARMAZ;
    await deve('POST', 'projetos', ana, { id: 'pj_outro00001', nome: 'Outro' });
    const backup = require('../lib/backup');
    const b = await backup.garantirBackupDosProjetos(path.join(TMP, 'dados-galerias.json'));
    assert.strictEqual(b.criado, true);
    const guardado = fs.readFileSync(path.join(ARMAZ, b.chave), 'utf8');
    assert.ok(guardado.includes('pj_outro00001') && guardado.includes('projeto.criar'));
    ok('o backup do dia leva os projetos e o histórico');

    // ---------- o modelo é um projeto à parte ----------
    const MD = 'projetos/modelo_arquitetura';
    const corpoDoModelo = { id: 'modelo_arquitetura', nome: 'Arquitetura', pessoas: [bia.id], etapas: [{ id: 'e1', nome: 'Início', ordem: 0 }, { id: 'e2', nome: 'Obra', ordem: 1, apos: 'e1' }],
      tarefas: [{ id: 't1', nome: 'Um', grupo: 'etapa', etapa: 'e1' }, { id: 't2', nome: 'Dois', grupo: 'etapa', etapa: 'e2', ligacoes: { t1: { tipo: 'FS', lag: 2 } } }] };
    const antes = (await deve('GET', 'projetos', ana)).projetos.length;
    await deve('POST', 'projetos', ana, corpoDoModelo);
    assert.strictEqual((await deve('GET', 'projetos', ana)).projetos.length, antes);
    assert.ok(!(await deve('GET', 'projetos-minhas', { p: bia.p })).docs.some((d) => d.id === 'modelo_arquitetura'));
    assert.strictEqual((await api('GET', MD, { p: bia.p })).status, 404); // mesmo estando na lista de pessoas
    assert.strictEqual((await api('POST', MD + '/mudancas', { p: bia.p }, { operacoes: [{ op: 'etapa.mudar', id: 'e1', campos: { nome: 'x' } }] })).status, 404);
    assert.strictEqual((await api('DELETE', MD, ana, { confirmacao: 'Arquitetura' })).status, 400);
    ok('o modelo não aparece nas listas, só admin lê e muda, e não pode ser excluído');

    await deve('POST', MD + '/mudancas', ana, { operacoes: [{ op: 'etapa.excluir', id: 'e1' }] });
    let md = (await deve('GET', MD, ana)).projeto;
    assert.deepStrictEqual([md.etapas.map((e) => e.id), md.tarefas.map((t) => t.id), md.tarefas[0].ligacoes, md.etapas[0].apos], [['e2'], ['t2'], {}, 'auto']);
    r = await api('POST', 'projetos/proj_1790000000000_7/mudancas', ana, { operacoes: [{ op: 'etapa.excluir', id: 'e1' }] });
    assert.strictEqual(r.status, 400);
    ok('excluir tarefa mãe leva as atividades e as ligações, e só existe no modelo');

    assert.strictEqual((await deve('POST', 'projetos', ana, { ...corpoDoModelo, nome: 'Outro' })).jaExistia, true);
    await deve('POST', 'projetos', ana, { ...corpoDoModelo, nome: 'Outro', substituir: true });
    md = (await deve('GET', MD, ana)).projeto;
    assert.deepStrictEqual([md.nome, md.etapas.length, md.modelo], ['Outro', 2, true]);
    // num projeto comum, "substituir" não vale
    assert.strictEqual((await deve('POST', 'projetos', ana, { id: 'proj_1790000000000_7', nome: 'Por cima', substituir: true })).jaExistia, true);
    ok('só o modelo pode ser trocado inteiro');

    // ---------- linha do tempo base ----------
    const C = 'projetos/proj_1790000000000_7';
    const base = { op: 'base.criar', id: 'b1', v: 1, entrega: '2026-12-20', itens: { t1: { ini: '2026-12-01', fim: '2026-12-02' }, t2: { ini: 'ontem', fim: '' }, '__proto__': { ini: '2026-12-01', fim: '2026-12-02' } } };
    await deve('POST', C + '/mudancas', ana, { operacoes: [base] });
    await deve('POST', C + '/mudancas', ana, { operacoes: [base] });
    let pj = (await deve('GET', C, ana)).projeto;
    assert.deepStrictEqual([pj.bases.length, pj.bases[0].v, !!pj.bases[0].quem, Object.keys(pj.bases[0].itens)], [1, 1, true, ['t1']]);
    await deve('POST', C + '/mudancas', ana, { operacoes: [{ op: 'base.excluir', id: 'b1' }] });
    assert.strictEqual((await deve('GET', C, ana)).projeto.bases.length, 0);
    ok('a linha base fica guardada, sem repetir, só com datas válidas, e dá para desfazer');

    // ---------- @: quem foi marcado e quem já leu (cada pessoa lê só por si) ----------
    await deve('POST', 'projetos', ana, { id: 'pj_aviso00001', nome: 'Avisos', inicio: '2026-12-01', arq: true, pessoas: [bia.id, caio.id, dora.id], responsavel: bia.id, etapas: [{ id: 'E0', nome: 'Conceitual', dur: 5 }], tarefas: [{ id: 't1', nome: 'Pranchas', grupo: 'etapa', etapa: 'E0' }] });
    const AV = 'projetos/pj_aviso00001', MA = AV + '/mudancas';
    const docAv = async (quem) => (await deve('GET', AV, quem)).projeto;
    const comAv = async (quem) => (await docAv(quem)).tarefas[0].comentarios[0];
    await deve('POST', MA, { p: bia.p }, { operacoes: [{ op: 'comentario.criar', alvo: 't1', id: 'c1', texto: '@Caio e @Dora, olhem', marcados: [caio.id, dora.id, bia.id, 'inventada', caio.id, '../x'] }] });
    let c = await comAv(ana);
    assert.deepStrictEqual([c.marcados, c.lidoPor], [[caio.id, dora.id], []]); // sem o autor, sem quem não participa, sem repetir
    // a Pasta de "Minhas tarefas" leva só os avisos de quem pergunta, sem o texto
    let min = (await deve('GET', 'projetos-minhas', { p: caio.p })).docs.find((d) => d.id === 'pj_aviso00001');
    assert.deepStrictEqual([min.tarefas[0].comentarios.length, min.tarefas[0].comentarios[0].texto, min.tarefas[0].comentarios[0].marcados], [1, '', [caio.id, dora.id]]);
    assert.strictEqual((await deve('GET', 'projetos-minhas', { p: bia.p })).docs.find((d) => d.id === 'pj_aviso00001').tarefas[0].comentarios.length, 0);
    const revAv = (await docAv(ana)).rev;
    await deve('POST', MA, { p: caio.p }, { operacoes: [{ op: 'comentario.ler', alvo: 't1', id: 'c1' }] });
    c = await comAv(ana);
    assert.deepStrictEqual([c.lidoPor, (await docAv(ana)).rev], [[caio.id], revAv + 1]);
    // ler de novo, ou ler sem ter sido marcado, não muda nada
    await deve('POST', MA, { p: caio.p }, { operacoes: [{ op: 'comentario.ler', alvo: 't1', id: 'c1' }] });
    await deve('POST', MA, { p: bia.p }, { operacoes: [{ op: 'comentario.ler', alvo: 't1', id: 'c1' }, { op: 'comentario.ler', alvo: 't1', id: 'nao_tem' }] });
    c = await comAv(ana);
    assert.deepStrictEqual([c.lidoPor, (await docAv(ana)).rev], [[caio.id], revAv + 1]);
    // a Dora também foi marcada e ainda não leu: o do Caio não vale para ela
    min = (await deve('GET', 'projetos-minhas', { p: dora.p })).docs.find((d) => d.id === 'pj_aviso00001');
    assert.deepStrictEqual(min.tarefas[0].comentarios[0].lidoPor, [caio.id]);
    await deve('POST', MA, { p: dora.p }, { operacoes: [{ op: 'comentario.ler', alvo: 't1', id: 'c1' }] });
    assert.deepStrictEqual((await comAv(ana)).lidoPor, [caio.id, dora.id]);
    // "li o aviso" não entra no histórico
    const hAv = (await deve('GET', AV + '/historico', ana)).historico;
    assert.ok(!hAv.some((x) => x.op === 'comentario.ler'));
    assert.ok(hAv.some((x) => x.op === 'comentario.criar'));
    // quem não participa não consegue nem ler
    const sem = await api('POST', MA, { p: (await deve('POST', 'equipe/entrar', {}, { pessoaId: (await deve('POST', 'equipe/pessoas', ana, { nome: 'Edu', pin: '3333' })).id, pin: '3333' })).token }, { operacoes: [{ op: 'comentario.ler', alvo: 't1', id: 'c1' }] });
    assert.strictEqual(sem.status, 404);
    ok('@ guarda quem foi marcado; o "lido" é de cada um, não repete, não vai para o histórico e quem não participa não lê');

    // ordem dos grupos de fora do cronograma e tarefa que muda de grupo (o grupo "Alterações" acabou: o follow-up vai para CX)
    await deve('POST', MA, { p: bia.p }, { operacoes: [{ op: 'tarefa.criar', id: 'tf1', campos: { nome: 'Follow-up com o Cliente', grupo: 'acomp' } }] });
    assert.strictEqual((await docAv(ana)).tarefas.find((t) => t.id === 'tf1').grupo, 'acomp');
    await deve('POST', MA, { p: bia.p }, { operacoes: [{ op: 'tarefa.mudar', id: 'tf1', campos: { grupo: 'cx' } }, { op: 'projeto.mudar', campos: { ordemGrupos: ['cx', 'reuniao', 'cx', 'inventado', 'avulsa'] } }] });
    let dv = await docAv(ana);
    assert.strictEqual(dv.tarefas.find((t) => t.id === 'tf1').grupo, 'cx');
    assert.deepStrictEqual(dv.ordemGrupos, ['cx', 'reuniao', 'avulsa']); // sem repetir e sem grupo que não existe
    const revG = dv.rev;
    await deve('POST', MA, { p: bia.p }, { operacoes: [{ op: 'projeto.mudar', campos: { nome: 'Avisos' } }] }); // campo não enviado FICA como está
    dv = await docAv(ana);
    assert.deepStrictEqual([dv.ordemGrupos, dv.rev], [['cx', 'reuniao', 'avulsa'], revG]);
    ok('ordem dos grupos de fora do cronograma é guardada, saneada e preservada; tarefa muda de grupo');

    require('../lib/projetos').apagarConta(path.join(TMP, 'dados-galerias.json'), 'EscritorioA');
    assert.strictEqual((await deve('GET', 'projetos', ana)).projetos.length, 0);
    ok('conta apagada por vencimento leva os projetos');

    // ---------- quem usa, quem vê o cadeado e quem não vê ----------
    const acesso = async (lic) => (await (await fetch(`${BASE}/api/app/projetos-acesso`, { headers: { 'x-sessao-token': lic } })).json()).acesso;
    assert.deepStrictEqual([await acesso('tokA'), await acesso('tokB'), await acesso('tokC')], ['sim', 'sim', 'nao']);
    assert.strictEqual((await fetch(`${BASE}/api/app/projetos-acesso`)).status, 401);
    const porta2 = await portaLivre();
    const geral = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: { ...env, PORT: String(porta2), PROJETOS_CONTAS: '*' } });
    try {
      await new Promise((resolve, reject) => { let t = ''; const m = setTimeout(() => reject(new Error('o 2º servidor não subiu: ' + t)), 15000); const olhar = (d) => { t += d; if (/rodando na porta/.test(t)) { clearTimeout(m); resolve(); } }; geral.stdout.on('data', olhar); geral.stderr.on('data', olhar); });
      const em2 = async (caminho, lic) => { const x = await fetch(`http://127.0.0.1:${porta2}/api/app/${caminho}`, { headers: { 'x-sessao-token': lic } }); return { status: x.status, json: await x.json() }; };
      assert.deepStrictEqual([(await em2('projetos-acesso', 'tokA')).json.acesso, (await em2('projetos-acesso', 'tokB')).json.acesso], ['sim', 'cadeado']);
      assert.strictEqual((await em2('projetos', 'tokB')).status, 404);
      assert.strictEqual((await em2('projetos-minhas', 'tokB')).status, 404);
    } finally { geral.kill(); }
    ok('com "*": plano Black usa; os outros veem o cadeado e o servidor recusa');

    console.log('\nTUDO OK (teste_projetos)');
  } finally {
    filho.kill(); licenca.close(); licenca.closeAllConnections && licenca.closeAllConnections();
  }
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
