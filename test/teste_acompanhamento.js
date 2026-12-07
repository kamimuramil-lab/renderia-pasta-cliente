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
    const api = async (metodo, caminho, { arq, corpo, form } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const foto = (L, regId, bytes, chave, extra = {}) => {
      const form = new FormData();
      form.append('chave', chave); form.append('nome', extra.nome || 'IMG_0001.jpg');
      if (extra.apos) form.append('apos', extra.apos);
      form.append('arquivo', new Blob([bytes], { type: 'image/jpeg' }), 'x.jpg');
      return api('POST', `${L}/registros/${regId}/fotos`, { form });
    };
    const criada = await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const linkCliente = criada.json.linkToken;
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p2', nomeProjeto: 'OUTRA CASA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });

    // ---------- link ----------
    let r = await api('GET', '/api/app/galeria/p1/link-acompanhamento', { arq: true });
    assert.strictEqual(r.json.link, null);
    r = await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: {} });
    const url = r.json.link;
    assert.ok(/^\/acompanhamento\?l=[0-9a-f]{36}$/.test(url), url);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: {} })).json.link, url, 'pedir de novo devolve o mesmo');
    const L = `/api/acomp/${url.split('=')[1]}`;
    r = await api('GET', L);
    assert.deepStrictEqual([r.status, r.json.nomeProjeto, r.json.registros], [200, 'CASA TESTE', []]);
    assert.strictEqual((await api('GET', '/api/acomp/' + 'a'.repeat(36))).status, 404);
    assert.notStrictEqual((await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: 'tokB', corpo: {} })).status, 200, 'outra conta não cria link do meu projeto');
    ok('link do projeto: criado pelo dono, sem senha, abre só aquele projeto');

    // ---------- registro: criar, salvar texto, quebras de linha ----------
    r = await api('POST', `${L}/registros`, { corpo: { chave: 'chave-reg-0001', data: '2026-12-02', loja: 'Loja Centro' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const id = r.json.registro.id;
    assert.strictEqual((await api('POST', `${L}/registros`, { corpo: { chave: 'chave-reg-0001', data: '2026-12-02', loja: 'Loja Centro' } })).json.registro.id, id, 'repetir o pedido não duplica');
    assert.notStrictEqual((await api('POST', `${L}/registros`, { corpo: { data: '02/12/2026' } })).status, 200, 'data inválida');
    r = await api('GET', `${L}/registros/${id}`);
    assert.strictEqual(r.json.registro.blocos.length, 1);
    const idTexto1 = r.json.registro.blocos[0].id;
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { data: '2026-12-02', loja: 'Loja Centro', blocos: [{ id: idTexto1, tipo: 'texto', texto: 'Piso \n assentado.\n\nFalta rejunte.' }] } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    r = await api('GET', `${L}/registros/${id}`);
    assert.strictEqual(r.json.registro.blocos[0].texto, 'Piso \n assentado.\n\nFalta rejunte.', 'o texto vale como veio, com as quebras de linha');
    ok('registro: criado com data e loja, texto salvo com as quebras de linha, pedido repetido não duplica');

    // ---------- fotos entram abaixo do texto, na ordem ----------
    const A = 'ft_aaaaaaaa0001'; const B = 'ft_bbbbbbbb0002'; const C = 'ft_cccccccc0003';
    assert.strictEqual((await foto(L, id, jpeg(1), A, { apos: idTexto1 })).status, 200);
    assert.strictEqual((await foto(L, id, jpeg(2), B, { apos: A })).status, 200);
    r = await foto(L, id, jpeg(1), A, { apos: idTexto1 });
    assert.deepStrictEqual([r.status, r.json.repetida], [200, true], 'mesma foto não duplica');
    assert.notStrictEqual((await foto(L, id, Buffer.from('<svg onload=1>'), C)).status, 200, 'só JPEG de verdade');
    assert.strictEqual(arquivos().length, 2, 'nada recusado nem repetido ficou no armazenamento');
    r = await api('GET', `${L}/registros/${id}`);
    assert.deepStrictEqual(r.json.registro.blocos.map((b) => b.tipo), ['texto', 'foto', 'foto'], 'uma nota: texto e as fotos dela embaixo');
    assert.ok(r.json.registro.blocos[1].url && !JSON.stringify(r.json).includes('r2Key'), 'a foto vem por endereço temporário, sem o campo da chave do armazenamento');
    // segundo texto depois das fotos
    const idTexto2 = 'bl_segundanota001'; // a 2ª nota é criada pelo aparelho
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { blocos: [
      { id: idTexto1, tipo: 'texto', texto: 'Piso assentado.' }, { id: A, tipo: 'foto' }, { id: B, tipo: 'foto' }, { id: idTexto2, tipo: 'texto', texto: 'Depois das fotos.' }] } });
    assert.strictEqual(r.status, 200);
    r = await api('GET', `${L}/registros/${id}`);
    assert.deepStrictEqual(r.json.registro.blocos.map((b) => b.id), [idTexto1, A, B, idTexto2]);
    assert.strictEqual(r.json.registro.blocos[3].texto, 'Depois das fotos.');
    ok('notas (texto + fotos embaixo) ficam na ordem em que foram feitas');

    // ---------- salvar NUNCA apaga foto ----------
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { blocos: [{ id: idTexto1, tipo: 'texto', texto: 'celular com lista velha' }, { id: 'ft_inexistente00', tipo: 'foto' }, { tipo: 'texto', texto: 'sem id' }] } });
    assert.strictEqual(r.status, 200);
    r = await api('GET', `${L}/registros/${id}`);
    assert.strictEqual(r.json.registro.blocos.filter((b) => b.tipo === 'foto').length, 2, 'lista velha/incompleta não apagou as fotos');
    assert.ok(r.json.registro.blocos.length >= 3 && r.json.registro.blocos[0].tipo === 'texto', 'o texto continua e as fotos não saem');
    assert.strictEqual(arquivos().length, 2, 'os arquivos continuam no armazenamento');
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { blocos: 'lixo' } });
    assert.notStrictEqual(r.status, 200);
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { concluido: true, data: '2026-12-03', loja: 'Loja Norte' } });
    assert.strictEqual(r.status, 200);
    r = await api('GET', `${L}/registros/${id}`);
    assert.deepStrictEqual([r.json.registro.concluido, r.json.registro.data, r.json.registro.loja], [true, '2026-12-03', 'Loja Norte']);
    assert.strictEqual(r.json.registro.blocos.filter((b) => b.tipo === 'foto').length, 2, 'concluir e voltar a editar mantém tudo');
    r = await api('PUT', `${L}/registros/${id}`, { corpo: { concluido: false } });
    assert.strictEqual(r.status, 200);
    ok('salvar nunca apaga foto (lista velha, bloco inválido); concluir e reabrir mantém tudo');

    // ---------- tirar uma foto ----------
    assert.strictEqual((await api('DELETE', `${L}/registros/${id}/fotos/${B}`)).status, 200);
    r = await api('GET', `${L}/registros/${id}`);
    assert.strictEqual(r.json.registro.blocos.filter((b) => b.tipo === 'foto').length, 1);
    assert.strictEqual(arquivos().length, 1, 'o arquivo da foto tirada saiu do armazenamento');
    assert.strictEqual((await api('DELETE', `${L}/registros/${id}/fotos/${B}`)).status, 200, 'repetir não dá erro');
    ok('tirar uma foto apaga só ela');

    // ---------- lista, app, posse ----------
    r = await api('GET', L);
    assert.deepStrictEqual([r.json.registros.length, r.json.registros[0].nFotos, r.json.registros[0].loja], [1, 1, 'Loja Norte']);
    assert.ok(r.json.registros[0].trecho.includes('celular com lista velha'));
    r = await api('GET', '/api/app/galeria/p1/acompanhamento', { arq: true });
    assert.strictEqual(r.json.registros[0].blocos.find((b) => b.tipo === 'foto').sha1.length, 40, 'o app recebe o SHA-1 para conferir a cópia');
    assert.notStrictEqual((await api('GET', '/api/app/galeria/p1/acompanhamento', { arq: 'tokB' })).status, 200, 'outra conta não lê');
    assert.notStrictEqual((await api('DELETE', `/api/app/galeria/p1/acompanhamento/${id}`, { arq: 'tokB' })).status, 200, 'outra conta não exclui');
    ok('lista e leitura pelo app; outra conta não alcança');

    // ---------- o cliente nunca vê ----------
    const token = (await api('POST', `/api/cliente/${linkCliente}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } })).json.token;
    const doCliente = JSON.stringify(await (await fetch(`${BASE}/api/cliente/${linkCliente}/galeria`, { headers: { 'x-cliente-token': token } })).json());
    assert.ok(!/acompanh|Loja Norte|lista velha|ft_aaaaaaaa/.test(doCliente), 'a página do cliente não leva nada do acompanhamento');
    ok('o cliente nunca recebe o acompanhamento');

    // ---------- link trocado / desativado ----------
    r = await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: { trocar: true } });
    assert.notStrictEqual(r.json.link, url);
    assert.strictEqual((await api('GET', L)).status, 404, 'o link antigo para de valer na hora');
    const L2 = `/api/acomp/${r.json.link.split('=')[1]}`;
    assert.strictEqual((await api('GET', L2)).status, 200);
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1/link-acompanhamento', { arq: true })).status, 200);
    assert.strictEqual((await api('GET', L2)).status, 404);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/acompanhamento', { arq: true })).json.registros.length, 1, 'desativar o link não apaga os registros');
    ok('trocar e desativar o link; os registros continuam');

    // ---------- excluir o registro (app) e o projeto ----------
    assert.strictEqual((await api('DELETE', `/api/app/galeria/p1/acompanhamento/${id}`, { arq: true })).status, 200);
    assert.ok(arquivos().length > 0, 'excluir manda para a lixeira: as fotos continuam');
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/acompanhamento-lixeira', { arq: true })).json.itens.length, 1);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/acompanhamento-lixeira/' + id + '/restaurar', { arq: true })).status, 200);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/acompanhamento', { arq: true })).json.registros.length, 1, 'restaurou');
    const lk = (await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: {} })).json.link.split('=')[1];
    assert.strictEqual((await api('DELETE', '/api/acomp/' + lk + '/registros/' + id)).status, 200, 'o celular exclui');
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/acompanhamento-lixeira', { arq: true })).json.itens[0].origem, 'celular');
    assert.strictEqual((await api('GET', '/api/dashboard/qualquer/projetos/p1/reunioes')).status, 401, 'atas pedem a sessão do dashboard');
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1/acompanhamento-lixeira/' + id, { arq: true })).status, 200);
    assert.strictEqual(arquivos().length, 0, 'apagar de vez tira as fotos da nuvem');
    r = await api('POST', '/api/app/galeria/p1/link-acompanhamento', { arq: true, corpo: {} });
    const L3 = `/api/acomp/${r.json.link.split('=')[1]}`;
    const novo = (await api('POST', `${L3}/registros`, { corpo: { data: '2026-12-04', loja: '' } })).json.registro;
    await foto(L3, novo.id, jpeg(7), 'ft_dddddddd0004');
    assert.strictEqual(arquivos().length, 1);
    assert.strictEqual(galeria.chavesDoProjeto(CAMINHO, 'p1', 'arqA').chaves.filter((k) => k.startsWith('acompanhamento/')).length, 1, 'a exclusão do projeto enxerga as fotos');
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1', { arq: true, corpo: { confirmacao: 'CASA TESTE' } })).status, 200);
    assert.strictEqual(arquivos().length, 0, 'excluir a Pasta do Cliente apaga as fotos do acompanhamento');
    ok('excluir registro e excluir o projeto apagam as fotos');

    const pagina = await fetch(BASE + '/acompanhamento?l=x');
    assert.strictEqual(pagina.status, 200);
    assert.strictEqual(pagina.headers.get('referrer-policy'), 'no-referrer');
    console.log('\nTudo certo: acompanhamento de obra no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
