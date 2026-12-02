// Briefing do projeto: modelos, criar, preencher, estrutura editável por projeto, limites, posse e privacidade (o cliente nunca vê).
// HTTP real: sobe o server.js em porta livre com armazenamento local e uma licença FALSA de 2 contas.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const modelosLib = require('../lib/briefing-modelos');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB/.test(corpo) ? 'arqB' : 'arqA';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 50, recursos: { paginaProjeto: true, obra: true } }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` })
  });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { arq, corpo } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p2', nomeProjeto: 'OUTRA CASA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });

    // ---------- modelos ----------
    let r = await api('GET', '/api/app/briefing-modelos', { arq: true });
    assert.strictEqual(r.status, 200);
    const mod = r.json.modelos.find((m) => m.id === 'residencial-interiores');
    assert.ok(mod && mod.perguntas >= 23 && mod.itens > 100, JSON.stringify(mod && { p: mod.perguntas, i: mod.itens }));
    assert.ok(mod.estrutura && mod.estrutura.secoes.length === 7, 'a lista de modelos leva a estrutura (tela de Templates)');
    assert.strictEqual((await api('GET', '/api/app/briefing-modelos')).status, 401, 'sem sessão não lista');
    const m0 = modelosLib.obter('residencial-interiores');
    const ids = [...m0.conversa.map((c) => c.id), ...m0.secoes.map((s) => s.id), ...m0.secoes.flatMap((s) => [...s.colunas.map((c) => c.id), ...s.linhas.map((l) => l.id)])];
    assert.strictEqual(new Set(ids).size, ids.length, 'ids do modelo repetidos');
    assert.ok(ids.every((i) => /^[\w.-]{2,80}$/.test(i)), 'ids dentro do formato aceito');
    ok('modelos: lista, ids únicos e no formato aceito');

    // ---------- criar ----------
    r = await api('GET', '/api/app/galeria/p1/briefing', { arq: true });
    assert.deepStrictEqual([r.status, r.json.briefing], [200, null]);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/briefing', { arq: true, corpo: { modeloId: 'nao-existe' } })).status, 404);
    r = await api('POST', '/api/app/galeria/p1/briefing', { arq: true, corpo: { modeloId: 'residencial-interiores' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const b = r.json.briefing;
    assert.strictEqual(b.modeloNome, 'Residencial — Interiores');
    assert.strictEqual(b.estrutura.secoes.length, 7);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/briefing', { arq: true, corpo: { modeloId: 'residencial-interiores' } })).status, 409, 'não cria por cima');
    ok('criar: copia a estrutura do modelo e recusa criar por cima');

    // ---------- preencher ----------
    const sec = b.estrutura.secoes[0];
    const lin = sec.linhas[6].id; const col = sec.colunas[0].id;
    const dados = {
      conversa: { rotina: 'Acordam cedo.\nGostam de TV.', orcamento: '200K' },
      moradores: [{ nome: 'Liliana', nascimento: '1968-11-04', profissao: 'Química' }],
      levar: [{ item: 'Cristaleira', decisao: 'fica', obs: 'verificar medidas' }],
      celulas: { [lin + '|' + col]: 'sim' },
      linhas: { [lin]: { obs: 'confirmar tamanho', aberto: true } },
      obsSecao: { [sec.id]: 'Piso vinílico nos quartos' }
    };
    r = await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: { dados } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    r = await api('GET', '/api/app/galeria/p1/briefing', { arq: true });
    const salvo = r.json.briefing.dados;
    assert.strictEqual(salvo.conversa.rotina, 'Acordam cedo.\nGostam de TV.', 'mantém quebra de linha');
    assert.strictEqual(salvo.moradores[0].nome, 'Liliana');
    assert.ok(salvo.moradores[0].id, 'morador ganha id');
    assert.deepStrictEqual([salvo.levar[0].item, salvo.levar[0].decisao], ['Cristaleira', 'fica']);
    assert.strictEqual(salvo.celulas[lin + '|' + col], 'sim');
    assert.deepStrictEqual(salvo.linhas[lin], { obs: 'confirmar tamanho', aberto: true });
    assert.strictEqual(salvo.obsSecao[sec.id], 'Piso vinílico nos quartos');
    ok('preencher: respostas, moradores, levar, checklist, pendência e observações gerais voltam iguais');

    await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: { dados: { conversa: { rotina: 'x' } } } });
    const vazio = (await api('GET', '/api/app/galeria/p1/briefing', { arq: true })).json.briefing.dados;
    assert.deepStrictEqual([Object.keys(vazio.conversa), vazio.moradores.length, Object.keys(vazio.celulas).length], [['rotina'], 0, 0]);
    ok('último a gravar vale');

    // ---------- entradas inválidas ----------
    const ruins = [
      { dados: { conversa: { rotina: 'a'.repeat(8001) } } },
      { dados: { moradores: 'x' } },
      { dados: { celulas: { 'aa|bb': 'valor-estranho' } }, esperar200: true }, // valor desconhecido é ignorado, não derruba
      { dados: null },
      { dados: {}, estrutura: { secoes: [{ id: 'nao-existe', colunas: [], linhas: [] }] } },
      { dados: {}, estrutura: { secoes: [{ id: 'dormir', colunas: [{ id: 'c1', nome: '' }], linhas: [] }] } },
      { dados: {}, estrutura: { secoes: [{ id: 'dormir', colunas: [{ id: 'c1', nome: 'A' }, { id: 'c1', nome: 'B' }], linhas: [] }] } }
    ];
    for (const c of ruins) {
      const x = await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: c });
      assert.strictEqual(x.status === 200, !!c.esperar200, JSON.stringify(c).slice(0, 90) + ' -> ' + x.status);
    }
    ok('entradas inválidas são recusadas');

    // ---------- estrutura editável por projeto ----------
    const colNova = { id: 'colnova123', nome: 'Suíte 2' };
    const linNova = { id: 'linnova123', nome: 'Aparelho de som', custom: true };
    r = await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: {
      estrutura: { secoes: [{ id: sec.id, colunas: [...sec.colunas, colNova], linhas: [...sec.linhas, linNova] }] },
      dados: { celulas: { 'linnova123|colnova123': 'avaliar' } }
    } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const e2 = (await api('GET', '/api/app/galeria/p1/briefing', { arq: true })).json.briefing;
    assert.strictEqual(e2.estrutura.secoes[0].colunas.length, sec.colunas.length + 1);
    assert.strictEqual(e2.estrutura.secoes[0].linhas[e2.estrutura.secoes[0].linhas.length - 1].custom, true);
    assert.strictEqual(e2.estrutura.secoes[1].id, 'higiene', 'os outros blocos ficam como estavam');
    assert.strictEqual(e2.dados.celulas['linnova123|colnova123'], 'avaliar');
    assert.strictEqual(modelosLib.obter('residencial-interiores').secoes[0].colunas.length, sec.colunas.length, 'o modelo não muda');
    ok('colunas e itens próprios do projeto (o modelo continua igual)');

    // ---------- privacidade e posse ----------
    const g1 = await api('GET', '/api/app/galeria/p1', { arq: true });
    assert.ok(!JSON.stringify(g1.json).includes('briefing'), 'a resposta da galeria nunca leva o briefing');
    for (const [m, corpoB] of [['GET'], ['POST', { modeloId: 'residencial-interiores' }], ['PUT', { dados: {} }], ['DELETE']]) {
      const x = await api(m, '/api/app/galeria/p1/briefing', { arq: 'tokB', corpo: corpoB });
      assert.notStrictEqual(x.status, 200, m + ' por outra conta deveria falhar');
    }
    for (const m of ['GET', 'PUT', 'DELETE']) assert.strictEqual((await api(m, '/api/app/galeria/p1/briefing', { corpo: m === 'PUT' ? { dados: {} } : undefined })).status, 401, m + ' sem sessão');
    assert.strictEqual((await api('GET', '/api/app/galeria/p2/briefing', { arq: true })).json.briefing, null, 'o outro projeto não ganhou briefing');
    ok('privacidade: o cliente não recebe o briefing e outra conta não mexe');

    // ---------- excluir ----------
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1/briefing', { arq: true })).status, 200);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/briefing', { arq: true })).json.briefing, null);
    assert.strictEqual((await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: { dados: {} } })).status, 404, 'salvar sem briefing não cria um');
    ok('excluir briefing');
    console.log('\nTudo certo: briefing no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
