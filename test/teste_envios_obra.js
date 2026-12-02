// Registro de fotos pelo CELULAR: as duas portas (link do projeto e dashboard), reserva entre computadores, confirmação,
// limpeza 1 dia depois e posse. Parte por HTTP real (sobe o server.js em porta livre, armazenamento local), parte pela lib
// (prazos, com o relógio passado por parâmetro).
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const envios = require('../lib/envios-obra');
const galeria = require('../lib/galeria');
const dash = require('../lib/dashboard');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'envios-obra-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);
const jpeg = (n, tam = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(tam, n)]);
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const arquivos = () => { const saida = []; const andar = (d) => { if (fs.existsSync(d)) fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? andar(path.join(d, e.name)) : saida.push(path.join(d, e.name)))); }; andar(path.join(ARM, 'envios-obra')); return saida; };
const PASTA = { local: 'projeto', caminho: 'Registro de Fotos/2026-12-01 - Visita' };
const PC_A = 'computador-aaaa'; const PC_B = 'computador-bbbb';

(async () => {
  // sessão: o token diz quem é a conta ("tokA" -> arqA)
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
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  const CAMINHO = path.join(TMP, 'dados-galerias.json');
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { arq, dashToken, corpo, form } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (dashToken) headers['x-dashboard-token'] = dashToken;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const mandar = (base, envioId, bytes, chave, nome = 'IMG_0001.jpg', extra = {}) => {
      const form = new FormData();
      form.append('chave', chave); form.append('nome', nome);
      form.append('arquivo', new Blob([bytes], { type: 'image/jpeg' }), nome);
      return api('POST', `${base}/registros/${envioId}/fotos`, Object.assign({ form }, extra));
    };
    const criada = await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const linkCliente = criada.json.linkToken;
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p2', nomeProjeto: 'OUTRA CASA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });

    // ---------- link do projeto ----------
    let r = await api('GET', '/api/app/galeria/p1/link-envio', { arq: true });
    assert.strictEqual(r.json.link, null);
    r = await api('POST', '/api/app/galeria/p1/link-envio', { arq: true, corpo: {} });
    const url = r.json.link;
    assert.ok(/^\/enviar-fotos\?l=[0-9a-f]{36}$/.test(url), url);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/link-envio', { arq: true, corpo: {} })).json.link, url, 'pedir de novo devolve o mesmo');
    const L = `/api/envio/${url.split('=')[1]}`;
    r = await api('GET', L);
    assert.deepStrictEqual([r.status, r.json.nomeProjeto, r.json.envios], [200, 'CASA TESTE', []]);
    assert.strictEqual((await api('GET', '/api/envio/' + 'a'.repeat(36))).status, 404);
    assert.notStrictEqual((await api('POST', '/api/app/galeria/p1/link-envio', { arq: 'tokB', corpo: {} })).status, 200, 'outra conta não cria link do meu projeto');
    ok('link do projeto: criado pelo dono, abre só o envio daquele projeto');

    // ---------- enviar pelo link ----------
    r = await api('POST', `${L}/registros`, { corpo: { titulo: 'Visita', data: '2026-12-01', pavimento: 'Térreo', chave: 'chave-registro-1' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const id = r.json.envio.id;
    assert.strictEqual((await api('POST', `${L}/registros`, { corpo: { titulo: 'Visita', data: '2026-12-01', chave: 'chave-registro-1' } })).json.envio.id, id, 'repetir o pedido não duplica');
    assert.notStrictEqual((await api('POST', `${L}/registros`, { corpo: { titulo: '', data: '2026-12-01' } })).status, 200);
    assert.notStrictEqual((await api('POST', `${L}/registros`, { corpo: { titulo: 'X', data: '01/12/2026' } })).status, 200);
    assert.notStrictEqual((await api('POST', `${L}/registros/${id}/concluir`, { corpo: {} })).status, 200, 'sem foto não conclui');
    const f1 = jpeg(1); const f2 = jpeg(2, 3000);
    assert.strictEqual((await mandar(L, id, f1, 'foto-0000001')).status, 200);
    r = await mandar(L, id, f1, 'foto-0000001');
    assert.deepStrictEqual([r.status, r.json.repetida, r.json.envio.nFotos], [200, true, 1], 'mesma foto não duplica');
    assert.strictEqual((await mandar(L, id, f2, 'foto-0000002')).json.envio.nFotos, 2);
    assert.notStrictEqual((await mandar(L, id, Buffer.from('<svg onload=alert(1)>'), 'foto-0000003')).status, 200, 'só JPEG de verdade');
    assert.strictEqual((await mandar(L, id, jpeg(3, envios.LIMITE_BYTES_FOTO + 10), 'foto-0000004')).status, 413);
    assert.strictEqual(arquivos().length, 2, 'nada recusado nem repetido ficou no armazenamento');
    assert.strictEqual((await api('GET', `/api/app/envios-obra?computador=${PC_A}`, { arq: true })).json.envios.length, 0, 'enviando ainda não vai pro computador');
    assert.strictEqual((await api('POST', `${L}/registros/${id}/concluir`, { corpo: {} })).json.envio.estado, 'pronto');
    assert.strictEqual((await api('POST', `${L}/registros/${id}/concluir`, { corpo: {} })).status, 200);
    assert.strictEqual((await mandar(L, id, jpeg(5), 'foto-0000005')).status, 409, 'concluído não recebe mais');
    assert.strictEqual((await api('DELETE', `${L}/registros/${id}`)).status, 409, 'concluído não se cancela pela tela de envio');
    ok('celular: envia, não duplica, recusa o que não é foto e conclui');

    // ---------- o cliente nunca vê nada disso ----------
    const token = (await api('POST', `/api/cliente/${linkCliente}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } })).json.token;
    const doCliente = async () => JSON.stringify((await (await fetch(`${BASE}/api/cliente/${linkCliente}/galeria`, { headers: { 'x-cliente-token': token } })).json()));
    const segredos = [url.split('=')[1], 'envios-obra', 'enviosObra', 'envioObraLink', id];
    let c = await doCliente();
    segredos.forEach((s) => assert.ok(!c.includes(s), 'vazou pro cliente: ' + s));
    const g = await api('GET', '/api/app/galeria/p1', { arq: true });
    segredos.forEach((s) => assert.ok(!JSON.stringify(g.json).includes(s), 'a resposta da galeria não carrega: ' + s));
    ok('link de envio e fotos em espera não saem na galeria (cliente nem app)');

    // ---------- computadores: reserva, download e confirmação ----------
    r = await api('GET', `/api/app/envios-obra?computador=${PC_A}`, { arq: true });
    assert.strictEqual(r.json.envios.length, 1);
    const p = r.json.envios[0];
    assert.deepStrictEqual([p.projetoId, p.titulo, p.fotos.length, p.reservadoPor, p.incompleto], ['p1', 'Visita', 2, null, false]);
    assert.ok(!('r2Key' in p.fotos[0]), 'a chave do armazenamento não sai');
    const baixado = Buffer.from(await (await fetch(BASE + p.fotos[0].url)).arrayBuffer());
    assert.deepStrictEqual([baixado.length, sha1(baixado)], [p.fotos[0].bytes, p.fotos[0].sha1], 'o computador consegue conferir a foto');
    assert.strictEqual((await api('GET', `/api/app/envios-obra?computador=${PC_A}`, { arq: 'tokB' })).json.envios.length, 0, 'outra conta não vê');
    const rota = `/api/app/galeria/p1/envios-obra/${id}`;
    assert.notStrictEqual((await api('POST', `${rota}/reservar`, { arq: 'tokB', corpo: { computador: PC_B, nome: 'B' } })).status, 200);
    assert.strictEqual((await api('POST', `${rota}/confirmar`, { arq: true, corpo: { computador: PC_A, fotos: p.fotos.map((f) => f.id), pastaRegistro: PASTA } })).status, 409, 'confirmar sem a vez');
    assert.strictEqual((await api('POST', `${rota}/reservar`, { arq: true, corpo: { computador: PC_A, nome: 'PC-A' } })).status, 200);
    r = await api('POST', `${rota}/reservar`, { arq: true, corpo: { computador: PC_B, nome: 'PC-B' } });
    assert.strictEqual(r.status, 409); assert.ok(r.json.erro.includes('PC-A'));
    assert.strictEqual((await api('GET', `/api/app/envios-obra?computador=${PC_B}`, { arq: true })).json.envios[0].reservadoPor, 'PC-A');
    assert.strictEqual((await api('POST', `${rota}/reservar`, { arq: true, corpo: { computador: PC_A, nome: 'PC-A' } })).status, 200, 'o dono da vez renova');
    assert.strictEqual((await api('POST', `${rota}/confirmar`, { arq: true, corpo: { computador: PC_A, fotos: [p.fotos[0].id], pastaRegistro: PASTA } })).status, 409, 'faltando foto não confirma');
    assert.notStrictEqual((await api('POST', `${rota}/confirmar`, { arq: true, corpo: { computador: PC_A, fotos: p.fotos.map((f) => f.id), pastaRegistro: { local: 'projeto', caminho: '../x' } } })).status, 200);
    assert.strictEqual(g.json.hub.documentos.length, 0);
    r = await api('POST', `${rota}/confirmar`, { arq: true, corpo: { computador: PC_A, fotos: p.fotos.map((f) => f.id), pastaRegistro: PASTA } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const docId = r.json.docId;
    r = await api('POST', `${rota}/confirmar`, { arq: true, corpo: { computador: PC_A, fotos: p.fotos.map((f) => f.id), pastaRegistro: PASTA } });
    assert.deepStrictEqual([r.json.docId, r.json.repetido], [docId, true]);
    assert.strictEqual((await api('POST', `${rota}/reservar`, { arq: true, corpo: { computador: PC_B, nome: 'PC-B' } })).status, 409);
    const docs = (await api('GET', '/api/app/galeria/p1', { arq: true })).json.hub.documentos;
    assert.strictEqual(docs.length, 1);
    assert.deepStrictEqual([docs[0].id, docs[0].secao, docs[0].titulo, docs[0].data, docs[0].pavimento, docs[0].url, docs[0].pastaRegistro], [docId, 'visitas', 'Visita', '2026-12-01', 'Térreo', '', PASTA]);
    c = await doCliente();
    assert.ok(!c.includes('Registro de Fotos') && !c.includes(docId), 'sem link o cliente não vê o registro');
    assert.strictEqual((await api('GET', L)).json.envios[0].computador, 'PC-A');
    assert.strictEqual(arquivos().length, 2, 'as fotos continuam na nuvem depois de confirmar');
    ok('um computador por vez; a confirmação cria UM registro sem link');

    // ---------- 1 dia ----------
    const D = 24 * 3600 * 1000;
    assert.strictEqual(envios.listarParaApagar(CAMINHO, Date.now() + 23 * D / 24).length, 0);
    const apagar = envios.listarParaApagar(CAMINHO, Date.now() + 25 * D / 24);
    assert.strictEqual(apagar.length, 1);
    assert.strictEqual(await envios.limpar(CAMINHO, async () => { throw new Error('R2 fora do ar'); }, Date.now() + 25 * D / 24), 0, 'se não apagar o arquivo, o cadastro fica pra tentar depois');
    assert.strictEqual(envios.listarParaApagar(CAMINHO, Date.now() + 25 * D / 24).length, 1);
    assert.strictEqual(await envios.limpar(CAMINHO, async (k) => fs.unlinkSync(path.join(ARM, k)), Date.now() + 25 * D / 24), 1);
    assert.strictEqual(arquivos().length, 0);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1', { arq: true })).json.hub.documentos.length, 1, 'o registro continua');
    ok('apaga só 1 dia depois da confirmação; o registro fica');

    // ---------- nunca baixado nunca é apagado; abandonado no meio é liberado ----------
    const novo = envios.criarEnvio(CAMINHO, 'p1', { titulo: 'Abandonado', data: '2026-12-01' }, 'arqA');
    const vazio = envios.criarEnvio(CAMINHO, 'p1', { titulo: 'Vazio', data: '2026-12-01' }, 'arqA');
    assert.strictEqual((await mandar(L, novo.id, jpeg(7), 'foto-0000007')).status, 200);
    assert.strictEqual(envios.pendentesDaConta(CAMINHO, 'arqA', PC_A, Date.now() + 11 * 3600e3).length, 0);
    const liberados = envios.pendentesDaConta(CAMINHO, 'arqA', PC_A, Date.now() + 13 * 3600e3);
    assert.deepStrictEqual(liberados.map((e) => [e.titulo, e.incompleto]), [['Abandonado', true]]);
    assert.deepStrictEqual(envios.listarParaApagar(CAMINHO, Date.now() + 400 * D).map((x) => x.envioId), [vazio.id], 'um ano depois: só o vazio sai');
    envios.reservar(CAMINHO, 'p1', novo.id, { computador: PC_A, nome: 'PC-A' }, 'arqA', Date.now() + 13 * 3600e3);
    envios.reservar(CAMINHO, 'p1', novo.id, { computador: PC_B, nome: 'PC-B' }, 'arqA', Date.now() + 14 * 3600e3); // a vez do A venceu
    assert.throws(() => envios.conferirPodeReceberFoto(CAMINHO, 'p1', novo.id, { chave: 'foto-0000008', bytes: 10 }, 'arqA'), /concluído/);
    ok('o que não foi baixado nunca é apagado; envio abandonado não fica preso; reserva vencida passa adiante');

    // ---------- dashboard ----------
    await api('PUT', '/api/app/dashboard/senha', { arq: true, corpo: { senha: 'mestra123' } });
    const linkDash = (await api('GET', '/api/app/dashboard', { arq: true })).json.linkToken;
    const sessao = (await api('POST', `/api/dashboard/${linkDash}/login`, { corpo: { senha: 'mestra123' } })).json.token;
    const DE = `/api/dashboard/${linkDash}/projetos/p2/envio`;
    assert.strictEqual((await api('GET', DE)).status, 401);
    assert.strictEqual((await api('GET', DE, { dashToken: sessao })).json.nomeProjeto, 'OUTRA CASA');
    r = await api('POST', `${DE}/registros`, { dashToken: sessao, corpo: { titulo: 'Pelo dashboard', data: '2026-12-01' } });
    const idDash = r.json.envio.id;
    assert.strictEqual((await mandar(DE, idDash, jpeg(9), 'foto-0000009', 'a.jpg', { dashToken: sessao })).status, 200);
    assert.strictEqual((await api('DELETE', `${DE}/registros/${idDash}`, { dashToken: sessao })).status, 200, 'desistir apaga o que subiu');
    assert.ok(!arquivos().some((a) => a.includes(idDash)));
    const LE = `/api/dashboard/${linkDash}/projetos/p1/link-envio`;
    assert.strictEqual((await api('GET', LE, { dashToken: sessao })).json.link, url);
    const trocado = (await api('POST', LE, { dashToken: sessao, corpo: { trocar: true } })).json.link;
    assert.notStrictEqual(trocado, url);
    assert.strictEqual((await api('GET', L)).status, 404, 'o link antigo para na hora');
    assert.strictEqual((await api('GET', '/api/envio/' + trocado.split('=')[1])).status, 200);
    assert.strictEqual((await api('DELETE', LE, { dashToken: sessao })).status, 200);
    assert.strictEqual((await api('GET', '/api/envio/' + trocado.split('=')[1])).status, 404);
    // conta de outra pessoa nunca alcança, mesmo com sessão válida do dashboard dela
    await api('POST', '/api/app/galeria', { arq: 'tokB', corpo: { projetoId: 'pB', nomeProjeto: 'DE OUTRO', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    assert.strictEqual((await api('GET', `/api/dashboard/${linkDash}/projetos/pB/envio`, { dashToken: sessao })).status, 404);
    assert.notStrictEqual((await api('GET', `/api/dashboard/${linkDash}/projetos/pB/link-envio`, { dashToken: sessao })).status, 200);
    ok('dashboard: envia, gerencia o link (trocar/desativar) e não alcança outra conta');

    // ---------- login do dashboard sem prazo ----------
    const estado = galeria.lerEstado(CAMINHO);
    estado.dashboards.arqA.sessoes.forEach((s) => { s.criadaEm = '2020-01-01T00:00:00.000Z'; });
    galeria.salvarEstado(CAMINHO, estado);
    assert.strictEqual(dash.validarSessao(CAMINHO, linkDash, sessao), 'arqA');
    await api('PUT', '/api/app/dashboard/senha', { arq: true, corpo: { senha: 'outra12345' } });
    assert.strictEqual((await api('GET', DE, { dashToken: sessao })).status, 401, 'trocar a senha desconecta');
    ok('login do dashboard não vence; trocar a senha mestra desconecta');

    // ---------- excluir a Pasta do Cliente leva as fotos em espera ----------
    const chaves = galeria.chavesDoProjeto(CAMINHO, 'p1', 'arqA').chaves.filter((k) => k.startsWith('envios-obra/'));
    assert.strictEqual(chaves.length, 1);
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1', { arq: true, corpo: { confirmacao: 'CASA TESTE' } })).status, 200);
    assert.strictEqual(arquivos().length, 0);
    ok('excluir a Pasta do Cliente apaga também as fotos em espera');

    const pagina = await fetch(BASE + '/enviar-fotos?l=x');
    assert.strictEqual(pagina.status, 200);
    assert.strictEqual(pagina.headers.get('referrer-policy'), 'no-referrer');
    console.log('\nTudo certo: registro de fotos pelo celular no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
