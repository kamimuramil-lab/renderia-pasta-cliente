// Briefing e Templates de briefing só no Pro e no Black (recurso paginaProjeto), dez/2026. HTTP real: Basic recebe 403, Pro passa.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-plano-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);

(async () => {
  // tokBasic = conta Basic (nenhum recurso); tokPro = conta Pro
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const pro = /tokPro/.test(corpo);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario: pro ? 'arqPro' : 'arqBasic', limiteFotos: 50, recursos: pro ? { paginaProjeto: true, memorial: true } : {} }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, token, corpo) => {
      const headers = { 'x-sessao-token': token };
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    for (const [tok, pid] of [['tokBasic', 'pB'], ['tokPro', 'pP']]) {
      const c = await api('POST', '/api/app/galeria', tok, { projetoId: pid, nomeProjeto: 'CASA ' + pid, clienteUsuario: 'cli', clienteSenha: 'senha1234' });
      assert.strictEqual(c.status, 200, JSON.stringify(c.json));
    }
    const recusado = (r, m) => { assert.strictEqual(r.status, 403, m + ' ' + JSON.stringify(r.json)); assert.strictEqual(r.json.recurso, 'paginaProjeto', m); };
    recusado(await api('GET', '/api/app/briefing-modelos', 'tokBasic'), 'listar modelos');
    recusado(await api('POST', '/api/app/briefing-modelos', 'tokBasic', { vazio: true }), 'novo modelo');
    recusado(await api('PUT', '/api/app/briefing-modelos-padrao', 'tokBasic', { id: null }), 'modelo padrão');
    recusado(await api('PUT', '/api/app/briefing-modelos/x', 'tokBasic', {}), 'salvar modelo');
    recusado(await api('DELETE', '/api/app/briefing-modelos/x', 'tokBasic'), 'excluir modelo');
    recusado(await api('GET', '/api/app/galeria/pB/briefing', 'tokBasic'), 'ler briefing');
    recusado(await api('POST', '/api/app/galeria/pB/briefing', 'tokBasic', { modeloId: 'residencial-interiores' }), 'criar briefing');
    recusado(await api('PUT', '/api/app/galeria/pB/briefing', 'tokBasic', {}), 'salvar briefing');
    recusado(await api('DELETE', '/api/app/galeria/pB/briefing', 'tokBasic'), 'excluir briefing');
    ok('Basic: Briefing e Templates recusados (403, recurso paginaProjeto) nas 9 rotas');
    const m = await api('GET', '/api/app/briefing-modelos', 'tokPro');
    assert.strictEqual(m.status, 200, JSON.stringify(m.json));
    assert.ok(m.json.editorModelos === true && Array.isArray(m.json.modelos) && m.json.modelos.length >= 1, 'Pro lista os modelos');
    const criado = await api('POST', '/api/app/galeria/pP/briefing', 'tokPro', { modeloId: m.json.modelos[0].id });
    assert.strictEqual(criado.status, 200, JSON.stringify(criado.json));
    const lido = await api('GET', '/api/app/galeria/pP/briefing', 'tokPro');
    assert.strictEqual(lido.status, 200); assert.ok(lido.json.briefing, 'Pro lê o briefing');
    ok('Pro: lista modelos, cria e lê o briefing');
    const notas = await api('GET', '/api/app/galeria/pB/notas', 'tokBasic');
    assert.strictEqual(notas.status, 200, 'Notas continuam no Basic');
    ok('Basic: Notas continuam liberadas');
    console.log('\nTudo certo: Briefing/Templates só no Pro e Black.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
