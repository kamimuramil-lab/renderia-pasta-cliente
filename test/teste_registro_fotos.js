// Registro de fotos (aba Fotos), por HTTP real: data e pasta guardadas, link opcional; sem link (e a pasta) nunca chega ao cliente.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'registro-fotos-'));
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);
const LINK = 'https://drive.google.com/drive/folders/abc';
const PASTA = { local: 'projeto', caminho: 'Registro de Fotos/2026-11-30 - Visita' };

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario: 'arqA', limiteFotos: 50, recursos: { paginaProjeto: true, obra: true } }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(TMP, 'arm'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const api = async (metodo, caminho, { arq, cliente, corpo } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = 'tok';
      if (cliente) headers['x-cliente-token'] = cliente;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const link = (await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'Apto', clienteUsuario: 'cli', clienteSenha: 'senha1234' } })).json.linkToken;
    const token = (await api('POST', `/api/cliente/${link}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } })).json.token;
    const doCliente = async () => (await api('GET', `/api/cliente/${link}/galeria`, { cliente: token })).json;
    const doArq = async () => (await api('GET', '/api/app/galeria/p1', { arq: true })).json;
    const criar = (extra) => api('POST', '/api/app/galeria/p1/documentos', { arq: true, corpo: Object.assign({ secao: 'visitas', titulo: 'Visita' }, extra) });
    const editar = (id, corpo) => api('PUT', `/api/app/galeria/p1/documentos/${id}`, { arq: true, corpo });
    assert.strictEqual((await doArq()).hub.registroFotos, true, 'o servidor avisa o app que sabe guardar o registro');
    await doCliente(); // primeiro acesso: nasce a base das novidades

    let r = await criar({ data: '2026-11-30', pastaRegistro: PASTA, url: '', pavimento: 'Térreo' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const id = r.json.documento.id;
    let d = (await doArq()).hub.documentos[0];
    assert.deepStrictEqual([d.url, d.data, d.pastaRegistro], ['', '2026-11-30', PASTA]);
    let c = await doCliente();
    assert.deepStrictEqual(c.hub.documentos, [], 'sem link o cliente não vê');
    assert.ok(!JSON.stringify(c).includes('Registro de Fotos'), 'o caminho da pasta não sai');
    assert.ok(!c.novidadesCliente.visitas, 'sem link não acende novidade');
    ok('registro sem link: guardado pro escritório, invisível pro cliente');

    await api('POST', `/api/cliente/${link}/visto`, { cliente: token, corpo: { secao: 'visitas' } });
    await new Promise((res) => setTimeout(res, 20));
    r = await editar(id, { url: LINK });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    c = await doCliente();
    assert.deepStrictEqual([c.hub.documentos.length, c.hub.documentos[0].url, c.hub.documentos[0].data], [1, LINK, '2026-11-30']);
    assert.ok(!('pastaRegistro' in c.hub.documentos[0]) && !JSON.stringify(c).includes('Registro de Fotos'));
    assert.deepStrictEqual(c.novidadesCliente.visitas, [{ id, tag: 'NOVO' }], 'quando o link chega, é NOVO pro cliente (não "atualizado")');
    ok('colou o link: o cliente vê, marcado como NOVO, sem o caminho da pasta');

    assert.strictEqual((await editar(id, { url: '' })).status, 200);
    assert.deepStrictEqual((await doCliente()).hub.documentos, []);
    ok('tirar o link esconde de novo');

    assert.notStrictEqual((await criar({ url: '' })).status, 200, 'link vazio sem pasta continua recusado (regra antiga)');
    assert.notStrictEqual((await criar({ url: 'javascript:alert(1)', pastaRegistro: PASTA })).status, 200);
    assert.notStrictEqual((await editar(id, { url: 'G:\\Drive\\fotos' })).status, 200, 'caminho do computador não vale como link');
    for (const caminho of ['../fora', 'C:/x', '/x', 'a//b', 'a\\b', 'a/..', '']) assert.notStrictEqual((await criar({ pastaRegistro: { local: 'projeto', caminho } })).status, 200, caminho);
    assert.notStrictEqual((await criar({ pastaRegistro: { local: 'outra', nome: 'C:\\x' } })).status, 200);
    assert.notStrictEqual((await criar({ data: '30/11/2026', pastaRegistro: PASTA })).status, 200);
    assert.notStrictEqual((await api('POST', '/api/app/galeria/p1/documentos', { arq: true, corpo: { secao: 'conceitual', titulo: 'X', url: '', pastaRegistro: PASTA } })).status, 200, 'as outras seções continuam exigindo link');
    assert.strictEqual((await doArq()).hub.documentos.length, 1, 'nada inválido foi gravado');
    r = await criar({ pastaRegistro: { local: 'outra', nome: 'Visita fora' }, url: '' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    ok('pasta e data inválidas são recusadas; as outras seções não mudaram');

    r = await criar({ titulo: 'Link antigo', url: LINK });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual((await doCliente()).hub.documentos.map((x) => x.titulo), ['Link antigo']);
    // um registro guardado antes desta mudança (sem publicadoEm) segue contando pela criação
    const nov = galeria.novidadesDoCliente({ vistoCliente: { base: '2020-01-01T00:00:00Z', secoes: {} }, hub: { documentos: [{ id: 'v', secao: 'visitas', url: LINK, criadoEm: '2026-01-01T00:00:00Z' }] } });
    assert.deepStrictEqual(nov.visitas, [{ id: 'v', tag: 'NOVO' }]);
    ok('link comum (app antigo) continua funcionando');

    const pagina = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'hub.js'), 'utf8');
    assert.ok(pagina.includes("d.data.split('-').reverse().join('/')"));
    ok('a página do cliente mostra a data do registro');
    console.log('\nTudo certo: registro de fotos no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
