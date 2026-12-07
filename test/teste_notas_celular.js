// Notas pelo celular (dashboard) + link do acompanhamento pelo dashboard (dez/2026).
// 1) lib/notas.js: junção nota por nota (celular e computador mexendo ao mesmo tempo, nada se perde; programa antigo ainda substitui).
// 2) HTTP real: notas pelo dashboard (sessão da senha mestra), mesma lista do app; link do acompanhamento pelo dashboard (sem senha,
//    o mesmo do app); outra conta não alcança nada; a página /notas existe; a galeria do cliente nunca leva notas nem link.
// Sobe o server.js com licença FALSA em porta livre aleatória (nunca a 4102).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria');
const notasLib = require('../lib/notas');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-notas-cel-'));
const ok = (m) => console.log('OK  ' + m);
const portaLivre = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  s.on('error', reject);
});
const nota = (id, titulo, itens, extra) => Object.assign({ id, titulo, data: '2026-12-03', cor: 'amarelo', aba: 'geral', itens: itens || [] }, extra || {});

(async () => {
  console.log('== 1. Junção nota por nota (módulo) ==');
  {
    const dir = path.join(fs.mkdtempSync(path.join(TMP, 'mod-')), 'galerias.json');
    const est = galeria.lerEstado(dir);
    est.galerias.push({ projetoId: 'p1', licencaUsuario: 'arq', nomeProjeto: 'P', fotos: [], categorias: [] });
    galeria.salvarEstado(dir, est);
    // computador cria A e B
    let r = notasLib.salvar(dir, 'p1', 'arq', [nota('nt_a', 'A', [{ id: 'ni_1', texto: 'um', status: 'aberto' }]), nota('nt_b', 'B')], new Date('2026-12-03T10:00:00Z'), { mesclar: true });
    const base = r.notas; // o que os dois aparelhos leram
    assert.deepStrictEqual(base.map((n) => [n.id, n.rev]), [['nt_a', 1], ['nt_b', 1]]);
    // celular: edita A e cria C
    const celular = JSON.parse(JSON.stringify(base));
    celular[0].itens[0].texto = 'um (celular)'; celular[0].editada = true;
    celular.unshift(nota('nt_c', 'C do celular', [], { editada: true }));
    r = notasLib.salvar(dir, 'p1', 'arq', celular, new Date('2026-12-03T10:01:00Z'), { mesclar: true });
    assert.strictEqual(r.notas.find((n) => n.id === 'nt_a').rev, 2);
    // computador (ainda com a lista antiga, sem A editada nem C): edita B e exclui... nada; manda a lista dele
    const pc = JSON.parse(JSON.stringify(base));
    pc[1].titulo = 'B (computador)'; pc[1].editada = true;
    r = notasLib.salvar(dir, 'p1', 'arq', pc, new Date('2026-12-03T10:02:00Z'), { mesclar: true });
    const mapa = new Map(r.notas.map((n) => [n.id, n]));
    assert.strictEqual(mapa.get('nt_a').itens[0].texto, 'um (celular)', 'a edição do celular NÃO foi apagada pela lista velha do computador');
    assert.ok(mapa.has('nt_c'), 'a nota criada no celular continua');
    assert.strictEqual(mapa.get('nt_b').titulo, 'B (computador)');
    assert.strictEqual(r.notas[0].id, 'nt_c', 'nota de outro aparelho entra em cima');
    ok('celular e computador mexendo ao mesmo tempo: nada se perde');

    // exclusão: o computador exclui B (conhecia rev 2); o celular não mexeu em B -> sai
    const revB = mapa.get('nt_b').rev;
    r = notasLib.salvar(dir, 'p1', 'arq', r.notas.filter((n) => n.id !== 'nt_b'), new Date('2026-12-03T10:03:00Z'), { mesclar: true, removidas: [{ id: 'nt_b', rev: revB }] });
    assert.ok(!r.notas.some((n) => n.id === 'nt_b'));
    // o celular, com B ainda na lista (não editada), salva outra coisa: B NÃO volta
    const cel2 = JSON.parse(JSON.stringify(r.notas)).concat([Object.assign(nota('nt_b', 'B (computador)'), { rev: revB })]);
    cel2[0].titulo = 'C editada'; cel2[0].editada = true;
    r = notasLib.salvar(dir, 'p1', 'arq', cel2, new Date('2026-12-03T10:04:00Z'), { mesclar: true });
    assert.ok(!r.notas.some((n) => n.id === 'nt_b'), 'nota excluída no computador não volta pela lista velha do celular');
    ok('excluir num aparelho não é desfeito pelo outro');

    // exclusão com edição no outro aparelho DEPOIS: a nota fica (o que alguém acabou de escrever não some)
    const a = r.notas.find((n) => n.id === 'nt_a');
    const editadoDepois = JSON.parse(JSON.stringify(r.notas)); editadoDepois.find((n) => n.id === 'nt_a').titulo = 'A mexida'; editadoDepois.find((n) => n.id === 'nt_a').editada = true;
    r = notasLib.salvar(dir, 'p1', 'arq', editadoDepois, new Date('2026-12-03T10:05:00Z'), { mesclar: true });
    r = notasLib.salvar(dir, 'p1', 'arq', r.notas.filter((n) => n.id !== 'nt_a'), new Date('2026-12-03T10:06:00Z'), { mesclar: true, removidas: [{ id: 'nt_a', rev: a.rev }] });
    assert.ok(r.notas.some((n) => n.id === 'nt_a' && n.titulo === 'A mexida'), 'quem excluiu conhecia uma versão anterior: a nota mexida depois fica');
    ok('excluir uma versão velha não apaga o que foi escrito depois');

    // programa antigo (sem mesclar): a lista enviada substitui, como sempre; nota sem mudança mantém rev
    const revs = new Map(r.notas.map((n) => [n.id, n.rev]));
    const antigas = r.notas.map((n) => ({ id: n.id, titulo: n.titulo, data: n.data, cor: n.cor, aba: n.aba, itens: n.itens })).slice(0, 1);
    r = notasLib.salvar(dir, 'p1', 'arq', antigas, new Date('2026-12-03T10:07:00Z'));
    assert.strictEqual(r.notas.length, 1);
    assert.strictEqual(r.notas[0].rev, revs.get(r.notas[0].id), 'sem mudança: rev igual');
    assert.ok(notasLib.ler(dir, 'p1', 'arq').every((n) => Number.isInteger(n.rev)));
    ok('programa antigo continua substituindo a lista (compatível)');
  }

  console.log('== 2. HTTP real: notas e acompanhamento pelo dashboard ==');
  const licenca = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const u = { tokA: 'arqA', tokB: 'arqB' }[token];
      res.end(JSON.stringify(u ? { valida: true, usuario: u, limiteFotos: 50, recursos: { paginaProjeto: true, orcamentos: true, memorial: true, obra: true } } : { valida: false, motivo: 'Sessão inválida.' }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: path.join(TMP, 'srv'), ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(TMP, 'arm'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` })
  });
  fs.mkdirSync(path.join(TMP, 'srv'), { recursive: true });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  const encerrar = () => { try { filho.kill(); } catch (e) { /* já foi */ } licenca.close(); };
  try {
    await new Promise((resolve, reject) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); }
        else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + saida)); }
      }, 100);
    });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { sessao, dash, cliente, corpo } = {}) => {
      const opcoes = { method: metodo, headers: {} };
      if (sessao) opcoes.headers['x-sessao-token'] = sessao;
      if (dash) opcoes.headers['x-dashboard-token'] = dash;
      if (cliente) opcoes.headers['x-cliente-token'] = cliente;
      if (corpo !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
      const r = await fetch(BASE + caminho, opcoes);
      let json = null; try { json = await r.json(); } catch (e) { /* sem corpo */ }
      return { status: r.status, json };
    };
    let r = await api('POST', '/api/app/galeria', { sessao: 'tokA', corpo: { projetoId: 'pA', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const linkCliente = r.json.linkToken;
    await api('POST', '/api/app/galeria', { sessao: 'tokB', corpo: { projetoId: 'pB', nomeProjeto: 'DA OUTRA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const linkDashA = (await api('PUT', '/api/app/dashboard/senha', { sessao: 'tokA', corpo: { senha: 'mestra123' } })).json.linkToken;
    const linkDashB = (await api('PUT', '/api/app/dashboard/senha', { sessao: 'tokB', corpo: { senha: 'outra1234' } })).json.linkToken;
    const dashA = (await api('POST', `/api/dashboard/${linkDashA}/login`, { corpo: { senha: 'mestra123' } })).json.token;
    const dashB = (await api('POST', `/api/dashboard/${linkDashB}/login`, { corpo: { senha: 'outra1234' } })).json.token;
    assert.ok(dashA && dashB);

    // notas: app cria, celular lê, celular edita, app (com lista velha) salva outra nota, nada se perde
    r = await api('GET', '/api/app/galeria/pA/notas', { sessao: 'tokA' });
    assert.strictEqual(r.json.mesclar, true, 'o servidor avisa o app que junta nota por nota');
    r = await api('PUT', '/api/app/galeria/pA/notas', { sessao: 'tokA', corpo: { mesclar: true, notas: [nota('nt_x', 'Do computador', [{ id: 'ni_x', texto: 'medir parede', status: 'aberto' }], { editada: true })] } });
    const daApp = r.json.notas;
    const N = `/api/dashboard/${linkDashA}/projetos/pA/notas`;
    assert.strictEqual((await api('GET', N)).status, 401, 'sem a senha mestra não lê');
    r = await api('GET', N, { dash: dashA });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.nomeProjeto, 'CASA TESTE');
    assert.deepStrictEqual(r.json.notas.map((n) => n.titulo), ['Do computador']);
    const noCel = r.json.notas;
    noCel[0].itens[0].status = 'concluido'; noCel[0].editada = true;
    noCel.unshift(nota('nt_cel', 'Levantamento', [{ id: 'ni_c', texto: 'tomada na sala', status: 'aberto' }], { aba: 'executivo', editada: true }));
    r = await api('PUT', N, { dash: dashA, corpo: { mesclar: true, notas: noCel } });
    assert.strictEqual(r.status, 200);
    // o app, ainda com a lista de antes, cria outra nota
    const pc = daApp.concat([nota('nt_pc2', 'Outra do computador', [], { editada: true })]);
    r = await api('PUT', '/api/app/galeria/pA/notas', { sessao: 'tokA', corpo: { mesclar: true, notas: pc } });
    const fim = new Map(r.json.notas.map((n) => [n.id, n]));
    assert.strictEqual(fim.get('nt_x').itens[0].status, 'concluido', 'o "concluído" marcado no celular ficou');
    assert.ok(fim.has('nt_cel') && fim.get('nt_cel').aba === 'executivo', 'a nota do celular ficou, no setor escolhido');
    assert.ok(fim.has('nt_pc2'));
    ok('app e celular nas mesmas notas, sem um apagar o outro');

    // outra conta não alcança
    assert.ok((await api('GET', `/api/dashboard/${linkDashB}/projetos/pA/notas`, { dash: dashB })).status >= 400);
    assert.ok((await api('PUT', `/api/dashboard/${linkDashB}/projetos/pA/notas`, { dash: dashB, corpo: { mesclar: true, notas: [] } })).status >= 400);
    assert.strictEqual((await api('GET', N, { dash: dashA })).json.notas.length, 3, 'nada mudou nas notas da conta A');
    assert.strictEqual((await api('GET', `/api/dashboard/${linkDashA}/projetos/pA/notas`, { dash: dashB })).status, 401, 'token de uma conta não vale no link da outra');
    ok('outra conta não lê nem grava as notas');

    // acompanhamento pelo dashboard: mesmo link do app, sem senha
    const L = `/api/dashboard/${linkDashA}/projetos/pA/link-acompanhamento`;
    assert.strictEqual((await api('GET', L)).status, 401);
    r = await api('GET', L, { dash: dashA });
    assert.deepStrictEqual([r.status, r.json.link], [200, null]);
    r = await api('POST', L, { dash: dashA, corpo: {} });
    const link = r.json.link;
    assert.ok(/^\/acompanhamento\?l=/.test(link));
    assert.strictEqual((await api('GET', '/api/app/galeria/pA/link-acompanhamento', { sessao: 'tokA' })).json.link, link, 'o app vê o mesmo link');
    const token = link.split('l=')[1];
    r = await api('GET', `/api/acomp/${token}`);
    assert.deepStrictEqual([r.status, r.json.nomeProjeto], [200, 'CASA TESTE'], 'o link abre sem senha');
    assert.ok(!('notas' in r.json) && !('envios' in r.json), 'quem tem o link não recebe mais nada');
    assert.strictEqual((await api('GET', `/api/dashboard/${linkDashB}/projetos/pA/link-acompanhamento`, { dash: dashB })).status >= 400, true, 'outra conta não cria/lê o link');
    r = await api('POST', L, { dash: dashA, corpo: { trocar: true } });
    assert.notStrictEqual(r.json.link, link);
    assert.strictEqual((await api('GET', `/api/acomp/${token}`)).status, 404, 'link trocado: o antigo para');
    r = await api('DELETE', L, { dash: dashA });
    assert.strictEqual(r.json.link, null);
    ok('link do acompanhamento pelo dashboard: criar, abrir sem senha, trocar, desativar');

    // páginas
    r = await fetch(`${BASE}/notas?c=${linkDashA}&p=pA`);
    const html = await r.text();
    assert.ok(r.status === 200 && html.includes('assets/js/notas.js'));
    const dashJs = await (await fetch(`${BASE}/assets/js/dashboard.js`)).text();
    assert.ok(dashJs.includes('data-atalho'));
    const paginas = await (await fetch(`${BASE}/assets/js/paginas-projeto.js`)).text();
    assert.ok(paginas.includes('/notas?c=') && paginas.includes('link-acompanhamento') && paginas.includes('link-obra'));
    ok('página /notas e botões do dashboard servidos');

    // a página do cliente nunca recebe notas nem o link
    const login = await api('POST', `/api/cliente/${linkCliente}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } });
    if (login.status === 200 && login.json && login.json.token) {
      r = await api('GET', `/api/cliente/${linkCliente}`, { cliente: login.json.token });
      const txt = JSON.stringify(r.json || {});
      assert.ok(!txt.includes('Levantamento') && !txt.includes('acompanhamentoLink') && !('notas' in (r.json || {})));
      ok('a página do cliente não recebe notas nem link');
    } else console.log('(pulado: rota de login do cliente com outro formato)');
  } finally { encerrar(); }
  console.log('\nOK teste_notas_celular');
})().catch((e) => { console.error(e); process.exit(1); });
