// Pedido de post pelo celular: fila, um computador por vez, retomada, plano, posse e o que o cliente não vê. HTTP real + lib.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const pedidos = require('../lib/pedidos-post');
const galeria = require('../lib/galeria');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pedidos-post-'));
const ARM = path.join(TMP, 'arm');
const CAMINHO = path.join(TMP, 'dados-galerias.json');
const portaLivre = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const ok = (m) => console.log('OK  ' + m);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
const arquivos = () => (fs.existsSync(path.join(ARM, 'pedidos-post')) ? fs.readdirSync(path.join(ARM, 'pedidos-post')) : []);
const OPCOES = { google: { modelos: [{ id: 'm1', nome: 'Nano', brl: 0.3 }] } };

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB|arqB/.test(corpo) ? 'arqB' : 'arqA';
      const recursos = { paginaProjeto: true, instagram: usuario === 'arqA' };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 50, recursos, ativa: true }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}`, RENDERIA_SEGREDO_SERVIDORES: 'segredo-de-teste' }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error(saida)); } }, 100); });
    const api = async (metodo, caminho, { token, dash, corpo, form } = {}) => {
      const headers = {};
      if (token) headers['x-sessao-token'] = token;
      if (dash) headers['x-dashboard-token'] = dash;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const criada = await api('POST', '/api/app/galeria', { token: 'tokA', corpo: { projetoId: 'p1', nomeProjeto: 'CASA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const estado = galeria.lerEstado(CAMINHO);
    estado.galerias[0].fotos.push(
      { id: 'f1', tipo: 'normal', r2Key: 'x/1.webp', capturaIdOrigem: 'cap1', nomeExibicao: 'Sala', comentarios: [] },
      { id: 'f2', tipo: '360', r2Key: 'x/2.webp', capturaIdOrigem: 'cap2', nomeExibicao: '360', comentarios: [] },
      { id: 'f3', tipo: 'normal', r2Key: 'x/3.webp', capturaIdOrigem: 'cap3', nomeExibicao: 'Cozinha', comentarios: [] });
    galeria.salvarEstado(CAMINHO, estado);
    await api('PUT', '/api/app/dashboard/senha', { token: 'tokA', corpo: { senha: 'mestra1234' } });
    const info = await api('GET', '/api/app/dashboard', { token: 'tokA' });
    const link = info.json.linkToken;
    const dash = (await api('POST', `/api/dashboard/${link}/login`, { corpo: { senha: 'mestra1234' } })).json.token;
    assert.ok(dash, 'entrou no dashboard');
    const BASE = `/api/dashboard/${link}/projetos/p1/post`;

    let r = await api('GET', BASE, { dash });
    assert.deepStrictEqual(r.json.fotos.map((f) => f.id), ['f1', 'f3'], '360 fica de fora');
    assert.strictEqual(r.json.computadores.online, 0);
    assert.ok(!JSON.stringify(r.json).includes('r2Key') && !JSON.stringify(r.json).includes('cap1'), 'sem chaves nem ids internos');
    assert.strictEqual((await api('GET', BASE, {})).status, 401);

    const pc = { computador: 'pc-aaaaaaaa', nome: 'ESCRITORIO', provedores: OPCOES, projetos: ['p1'] };
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: pc })).json.pedido, null);
    r = await api('GET', BASE, { dash });
    assert.deepStrictEqual(r.json.computadores.comEsteProjeto, ['ESCRITORIO']);
    assert.strictEqual(r.json.provedores.google.modelos[0].id, 'm1');
    ok('fotos, computador no ar e opções chegam ao celular');

    const corpo = { fotoIds: ['f1', 'f3'], formato: 'carrossel', quantidade: 3, proporcao: '4:5', capa: true, provedor: 'google', modelo: 'm1', chave: 'toque-123456' };
    assert.strictEqual((await api('POST', BASE, { dash, corpo: { ...corpo, fotoIds: ['f2'], chave: 'outra-chave-1' } })).status, 400);
    const id = (await api('POST', BASE, { dash, corpo })).json.id;
    assert.strictEqual((await api('POST', BASE, { dash, corpo })).json.id, id, 'toque repetido não duplica');

    // quem não tem o provedor, o projeto ou o plano não leva
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: { ...pc, computador: 'pc-semprojeto', projetos: [] } })).json.pedido, null);
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: { ...pc, computador: 'pc-magnific1', provedores: { magnific: OPCOES.google } } })).json.pedido, null);
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokB', corpo: pc })).status, 403);
    const meu = (await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: pc })).json.pedido;
    assert.strictEqual(meu.id, id);
    assert.deepStrictEqual(meu.capturaIds, ['cap1', 'cap3']);
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: { ...pc, computador: 'pc-bbbbbbbb' } })).json.pedido, null, 'só um computador');
    ok('um computador por vez; os que não podem não levam');

    const ROTA = `/api/app/pedidos-post/p1/${id}`;
    const mandar = (ordem, computador = pc.computador) => { const f = new FormData(); f.append('computador', computador); f.append('ordem', String(ordem)); f.append('frase', 'frase ' + ordem); f.append('arquivo', new Blob([jpeg], { type: 'image/jpeg' }), 'i.jpg'); return api('POST', `${ROTA}/imagens`, { token: 'tokA', form: f }); };
    assert.strictEqual((await api('POST', `${ROTA}/andamento`, { token: 'tokA', corpo: { computador: pc.computador, texto: 'Gerando 1 de 3', postId: 'post_abc123' } })).status, 200);
    assert.strictEqual((await mandar(0)).status, 200);
    assert.strictEqual((await mandar(0)).status, 200);
    assert.strictEqual(arquivos().length, 1, 'a mesma posição substitui o arquivo');
    assert.strictEqual((await mandar(1, 'pc-bbbbbbbb')).status, 409);
    assert.strictEqual((await mandar(1)).status, 200);
    assert.strictEqual(arquivos().length, 2, 'o recusado não deixa sobra');
    assert.strictEqual((await api('POST', `${ROTA}/concluir`, { token: 'tokA', corpo: { computador: pc.computador, legenda: 'Linha 1\n\nLinha 2', hashtags: ['#a'], custoBRL: 0.9 } })).status, 200);
    r = await api('GET', BASE, { dash });
    assert.strictEqual(r.json.pedidos[0].estado, 'pronto');
    assert.strictEqual(r.json.pedidos[0].imagens.length, 2);
    assert.ok(r.json.pedidos[0].imagens[0].url && r.json.pedidos[0].resultado.legenda.includes('\n'));
    const cliente = await api('POST', `/api/cliente/${criada.json.linkToken}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } });
    const visao = await fetch(`http://127.0.0.1:${porta}/api/cliente/${criada.json.linkToken}/galeria`, { headers: { 'x-cliente-token': cliente.json.token } }).then((x) => x.json());
    assert.ok(JSON.stringify(visao).includes('CASA'), 'a galeria do cliente respondeu');
    assert.ok(!JSON.stringify(visao).includes('pedidosPost') && !JSON.stringify(visao).includes('Linha 1'), 'cliente não vê os posts');
    assert.strictEqual((await api('DELETE', `${BASE}/${id}`, { dash })).status, 200);
    assert.strictEqual(arquivos().length, 0, 'excluir apaga as imagens da nuvem');
    ok('imagens, legenda, privacidade e exclusão');

    // lib com relógio: reserva vencida volta para a fila, o outro continua o mesmo post, e desiste na 3ª
    const t0 = Date.now(), min = 60000;
    const p = pedidos.criar(CAMINHO, 'p1', { ...corpo, chave: 'nova-chave-123' }, 'arqA', t0);
    pedidos.proximo(CAMINHO, 'arqA', pc, t0);
    pedidos.andamento(CAMINHO, 'arqA', 'p1', p.id, { computador: pc.computador, postId: 'post_zz99' }, t0);
    const outro = pedidos.proximo(CAMINHO, 'arqA', { ...pc, computador: 'pc-bbbbbbbb' }, t0 + 13 * min);
    assert.strictEqual(outro.postId, 'post_zz99');
    pedidos.proximo(CAMINHO, 'arqA', pc, t0 + 26 * min);
    assert.strictEqual(pedidos.proximo(CAMINHO, 'arqA', pc, t0 + 40 * min), null);
    assert.strictEqual(pedidos.ler(CAMINHO, 'arqA', 'p1', t0 + 40 * min).pedidos[0].estado, 'erro');
    pedidos.repetir(CAMINHO, 'arqA', 'p1', p.id, t0 + 41 * min);
    assert.strictEqual(pedidos.proximo(CAMINHO, 'arqA', pc, t0 + 42 * min).postId, 'post_zz99');
    assert.throws(() => pedidos.ler(CAMINHO, 'arqB', 'p1'), /não pertence/);
    ok('retomada do mesmo post, limite de tentativas e posse');

    // vídeo: até 6 fotos, sempre 9:16; só vai para um computador que sabe fazer
    pedidos.excluir(CAMINHO, 'arqA', 'p1', p.id);
    const cv = { fotoIds: ['f1', 'f3'], formato: 'video', provedor: 'google', semCusto: false, ritmo: 'voando', logo: false, chave: 'video-chave-1' };
    assert.deepStrictEqual((await api('GET', BASE, { dash })).json.video, {}, 'programa antigo no ar: a tela não oferece vídeo');
    const idV = (await api('POST', BASE, { dash, corpo: cv })).json.id;
    assert.ok(idV);
    assert.strictEqual((await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: pc })).json.pedido, null, 'programa antigo não leva o pedido de vídeo');
    const novo = { ...pc, sabeVideo: true, provedores: { google: { ...OPCOES.google, videoBrl: 1.9 } } };
    const pv = (await api('POST', '/api/app/pedidos-post/proximo', { token: 'tokA', corpo: novo })).json.pedido;
    assert.deepStrictEqual([pv.id, pv.proporcao, pv.semCusto, pv.ritmo, pv.logo, pv.quantidade], [idV, '9:16', false, null, false, 2]);
    assert.deepStrictEqual((await api('GET', BASE, { dash })).json.video, { google: 1.9 });
    const RV = `/api/app/pedidos-post/p1/${idV}`;
    await api('POST', `${RV}/andamento`, { token: 'tokA', corpo: { computador: pc.computador, postId: 'post_video1' } });
    assert.strictEqual((await api('POST', `${RV}/concluir`, { token: 'tokA', corpo: { computador: pc.computador } })).status, 400, 'sem o vídeo na nuvem não conclui');
    const NV = '/api/app/galeria/p1/posts-nuvem/post_video1', f = new FormData();
    f.append('nome', 'v.mp4'); f.append('arquivo', new Blob([Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200)])], { type: 'video/mp4' }), 'v.mp4');
    assert.strictEqual((await api('POST', `${NV}/arquivos`, { token: 'tokA', form: f })).status, 200);
    assert.strictEqual((await api('PUT', NV, { token: 'tokA', corpo: { formato: 'video', proporcao: '9:16', criadoEm: new Date().toISOString(), legenda: 'x', hashtags: [], itens: [{ nome: 'v.mp4', frase: 'Vídeo completo' }] } })).status, 200);
    // publicar já tira o pedido da fila; concluir depois disso não pode dar erro no computador
    r = await api('POST', `${RV}/concluir`, { token: 'tokA', corpo: { computador: pc.computador } });
    assert.ok([200, 404].includes(r.status), 'concluir: ' + r.status);
    r = await api('GET', BASE, { dash });
    assert.ok(!r.json.pedidos.some((x) => x.id === idV) && r.json.posts.some((x) => x.id === 'post_video1' && x.itens[0].tipo === 'video'));
    ok('pedido de vídeo: computador certo, preço, entrega e fila limpa');
  } finally {
    filho.kill(); licenca.close();
  }
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
