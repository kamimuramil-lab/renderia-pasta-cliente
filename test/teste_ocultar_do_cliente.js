// Ocultar do cliente (pavimento, ambiente, "Sem categoria", documento): servidor de verdade. O cliente não recebe o que está
// oculto; o modo escritório recebe tudo; ao liberar, aparece como novidade.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');
const ok = (m) => console.log('OK -', m);
const portaLivre = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

(async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-oculto-'));
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'arqA', tokB: 'arqB' }[token];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 100, recursos: { paginaProjeto: true } } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: DIR, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(DIR, 'arm'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` });
  delete env.RENDERIA_SEGREDO_SERVIDORES;
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env });
  let log = ''; filho.stdout.on('data', (d) => { log += d; }); filho.stderr.on('data', (d) => { log += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(log)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + log)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, token, corpo, cab) => {
      const o = { method: metodo, headers: { ...(cab || {}) } };
      if (token) o.headers['x-sessao-token'] = token;
      if (corpo instanceof FormData) o.body = corpo;
      else if (corpo !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corpo); }
      const r = await fetch(BASE + caminho, o); let json = null; try { json = await r.json(); } catch (e) { /* sem corpo */ }
      return { status: r.status, json };
    };
    const arquivo = (extra) => { const f = new FormData(); f.append('arquivo', new Blob([Buffer.from('x')], { type: 'image/webp' }), 'a.webp'); Object.entries(extra || {}).forEach(([k, v]) => f.append(k, v)); return f; };
    const arqDados = path.join(DIR, 'dados-galerias.json');
    const gravado = () => JSON.parse(fs.readFileSync(arqDados, 'utf8')).galerias[0];

    await api('POST', '/api/app/galeria', 'tokA', { projetoId: 'p1', clienteUsuario: 'cli', clienteSenha: 'senha1234' });
    const cat = async (nome) => (await api('POST', '/api/app/galeria/p1/categorias', 'tokA', { nome })).json.categoria.id;
    const planta = async (nome) => { const r = await api('POST', '/api/app/galeria/p1/plantas', 'tokA', arquivo({ nome })); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); return r.json.planta.id; };
    const foto = async (nome, categoriaId) => (await api('POST', '/api/app/galeria/p1/fotos', 'tokA', arquivo({ nomeExibicao: nome, ...(categoriaId ? { categoriaId } : {}) }))).json.foto.id;
    const pav1 = await planta('Pavimento 1'), pav2 = await planta('Pavimento 2');
    const sala = await cat('Sala'), suite = await cat('Suíte'), varanda = await cat('Varanda');
    const f1 = await foto('Sala 1', sala), f2 = await foto('Suíte com ícone', suite);
    await foto('Suíte sem ícone', suite); await foto('Varanda 1', varanda); await foto('Solta', null);
    const por = async (fotoId, plantaId) => { const r = await api('PUT', `/api/app/galeria/p1/fotos/${fotoId}/posicao`, 'tokA', { plantaId, x: 0.5, y: 0.5 }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); };
    await por(f1, pav1); await por(f2, pav2);
    for (const titulo of ['Layout', 'Estudo do pav. 2']) assert.strictEqual((await api('POST', '/api/app/galeria/p1/documentos', 'tokA', { secao: 'conceitual', titulo, url: 'https://exemplo.com/a.pdf', status: 'ATUAL', revisao: 1 })).status, 200);
    const doc2 = gravado().hub.documentos.find((d) => d.titulo === 'Estudo do pav. 2').id;
    // projeto antigo (para a liberação contar como novidade)
    const bruto = JSON.parse(fs.readFileSync(arqDados, 'utf8'));
    const antes = new Date(Date.now() - 5 * 86400000).toISOString();
    bruto.galerias[0].criadoEm = antes;
    bruto.galerias[0].fotos.forEach((f) => { f.criadoEm = antes; });
    bruto.galerias[0].plantas.forEach((p) => { p.criadaEm = antes; });
    bruto.galerias[0].hub.documentos.forEach((d) => { d.criadoEm = antes; d.atualizadoEm = antes; });
    fs.writeFileSync(arqDados, JSON.stringify(bruto));

    const link = gravado().linkToken;
    const tokCli = (await api('POST', `/api/cliente/${link}/login`, null, { usuario: 'cli', senha: 'senha1234' })).json.token;
    const ver = async (token) => {
      const r = (await api('GET', `/api/cliente/${link}/galeria`, null, undefined, { 'x-cliente-token': token || tokCli })).json;
      const g = r.galeria || r;
      return { g, fotos: g.fotos.map((f) => f.nomeExibicao).sort(), plantas: g.plantas.map((p) => p.nome), categorias: g.categorias.map((c) => c.nome).sort(), docs: g.hub.documentos.map((d) => d.titulo).sort(), novas: JSON.stringify(g.novidadesCliente || {}) };
    };
    const ocultar = (tipo, id, oculto, token) => api('PUT', '/api/app/galeria/p1/visibilidade', token || 'tokA', { tipo, id, oculto });
    const tudo = ['Solta', 'Sala 1', 'Suíte com ícone', 'Suíte sem ícone', 'Varanda 1'].sort();
    assert.deepStrictEqual((await ver()).fotos, tudo);

    assert.strictEqual((await ocultar('planta', pav2, true, 'tokB')).status, 400, 'outra conta não mexe');
    assert.strictEqual((await ocultar('foto', f1, true)).status, 400);
    assert.strictEqual((await ocultar('planta', pav2, true)).status, 200);
    let v = await ver();
    assert.deepStrictEqual(v.plantas, ['Pavimento 1']);
    assert.deepStrictEqual(v.fotos, ['Sala 1', 'Solta', 'Varanda 1'], 'some a imagem com ícone E a sem ícone do mesmo ambiente');
    assert.deepStrictEqual(v.categorias, ['Sala', 'Varanda'], 'nem o nome do ambiente aparece');
    assert.ok(!JSON.stringify(v.g).includes('Suíte') && !JSON.stringify(v.g).includes('Pavimento 2'), 'nada do pavimento oculto sai');
    ok('ocultar o pavimento esconde a planta, as imagens e o ambiente dele');

    await ocultar('categoria', varanda, true);
    await ocultar('categoria', 'sem', true);
    await ocultar('documento', doc2, true);
    v = await ver();
    assert.deepStrictEqual([v.fotos, v.categorias, v.docs], [['Sala 1'], ['Sala'], ['Layout']]);
    ok('ocultar ambiente, "Sem categoria" e documento');

    await api('PUT', '/api/app/dashboard/senha', 'tokA', { senha: 'mestra123' });
    const dash = (await api('GET', '/api/app/dashboard', 'tokA')).json;
    const tokDash = (await api('POST', `/api/dashboard/${dash.linkToken}/login`, null, { senha: 'mestra123' })).json.token;
    const escritorio = (await api('POST', `/api/dashboard/${dash.linkToken}/projetos/p1/abrir`, null, {}, { 'x-dashboard-token': tokDash })).json;
    const e = await ver(escritorio.token);
    assert.deepStrictEqual([e.g.modoEscritorio, e.fotos, e.plantas.length, e.docs.length], [true, tudo, 2, 2]);
    const doApp = (await api('GET', '/api/app/galeria/p1', 'tokA')).json;
    assert.deepStrictEqual([doApp.aceitaOcultar, doApp.fotos.length, doApp.plantas.find((p) => p.id === pav2).oculto, doApp.semCategoria.oculto], [true, 5, true, true]);
    ok('o escritório (dashboard e programa) continua vendo tudo');

    const comoCli = (await api('GET', `/api/cliente/${link}/galeria?comoCliente=1`, null, undefined, { 'x-cliente-token': escritorio.token })).json;
    assert.deepStrictEqual([comoCli.comoCliente, comoCli.modoEscritorio, comoCli.fotos.map((f) => f.nomeExibicao), comoCli.plantas.length, comoCli.hub.documentos.length], [true, true, ['Sala 1'], 1, 1]);
    const forcado = (await api('GET', `/api/cliente/${link}/galeria?comoCliente=1`, null, undefined, { 'x-cliente-token': tokCli })).json;
    assert.ok(!forcado.comoCliente && !forcado.modoEscritorio, 'o parâmetro não muda nada para o cliente');
    ok('"Ver como o cliente": o escritório recebe exatamente a visão dele');

    await ocultar('planta', pav2, false);
    await ocultar('documento', doc2, false);
    v = await ver();
    assert.deepStrictEqual(v.fotos, ['Sala 1', 'Suíte com ícone', 'Suíte sem ícone']);
    assert.ok(v.novas.includes('planta:' + pav2) && v.novas.includes(f2) && v.novas.includes(doc2), 'o liberado aparece como novidade');
    assert.ok(!v.novas.includes(f1), 'o que já estava à mostra não vira novidade');
    ok('liberar: volta a aparecer, marcado como novo');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
