// Plano Pro (sem o recurso "obra"): nada de obra. Escrito a partir do teste do Acompanhamento (mesmo servidor real em porta livre).
// Acompanhamento de obra: link do projeto, registros (data + loja + blocos de texto e fotos em ordem), salvamento que nunca apaga foto,
// posse e privacidade (o cliente nunca vê). HTTP real: sobe o server.js em porta livre com armazenamento local.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'acomp-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);
const jpeg = (n, tam = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(tam, n)]);
const arquivos = () => { const saida = []; const andar = (d) => { if (fs.existsSync(d)) fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? andar(path.join(d, e.name)) : saida.push(path.join(d, e.name)))); }; andar(path.join(ARM, 'acompanhamento')); return saida; };

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB/.test(corpo) ? 'arqB' : 'arqA';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 50, recursos: { paginaProjeto: true, memorial: true } }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  const CAMINHO = path.join(TMP, 'dados-galerias.json');
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { arq, corpo, form } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const criada = await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    assert.strictEqual(criada.status, 200, JSON.stringify(criada.json));
    const recusado = (r, m) => { assert.strictEqual(r.status, 403, m + ' ' + JSON.stringify(r.json)); assert.ok(r.json.recurso === 'obra' || r.json.semRecurso === 'obra', m); };
    recusado(await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: {} }), 'criar link de acompanhamento');
    recusado(await api('GET', '/api/app/galeria/p1/acompanhamento', { arq: true }), 'listar acompanhamento');
    recusado(await api('POST', '/api/app/galeria/p1/link-envio', { arq: true, corpo: {} }), 'criar link de envio de fotos');
    recusado(await api('GET', '/api/app/envios-obra', { arq: true }), 'lista de envios');
    recusado(await api('POST', '/api/app/galeria/p1/documentos', { arq: true, corpo: { secao: 'visitas', nome: 'Visita', pastaRegistro: '2026-12-02 - Obra' } }), 'registro de fotos');
    ok('Pro: acompanhamento, link de envio, envios e registro de fotos recusados (403, recurso obra)');
    const hub = await api('PUT', '/api/app/galeria/p1/hub', { arq: true, corpo: {} });
    assert.notStrictEqual(hub.status, 403, 'a Página do projeto continua no Pro');
    ok('Pro: a Página do projeto continua liberada');
    console.log('\nTudo certo: Pro não alcança a obra.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
