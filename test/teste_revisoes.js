// Revisões de imagem (REV.02...): servidor de verdade. A anterior fica guardada, os comentários continuam, a aprovação zera.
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
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-rev-'));
  const ARMAZ = path.join(DIR, 'armazenamento');
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'arqA', tokB: 'arqB' }[token];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 1, recursos: { paginaProjeto: true } } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: DIR, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARMAZ, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` });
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
    const arquivo = (texto, extra) => { const f = new FormData(); f.append('arquivo', new Blob([Buffer.from(texto)], { type: 'image/webp' }), 'a.webp'); Object.entries(extra || {}).forEach(([k, v]) => f.append(k, v)); return f; };
    const gravado = () => JSON.parse(fs.readFileSync(path.join(DIR, 'dados-galerias.json'), 'utf8')).galerias[0];
    const existe = (chave) => fs.existsSync(path.join(ARMAZ, chave));

    await api('POST', '/api/app/galeria', 'tokA', { projetoId: 'p1', clienteUsuario: 'cli', clienteSenha: 'senha1234' });
    const foto = (await api('POST', '/api/app/galeria/p1/fotos', 'tokA', arquivo('um', { nomeExibicao: 'Sala', capturaIdOrigem: 'c1' }))).json.foto;
    const chave1 = gravado().fotos[0].r2Key;
    const link = gravado().linkToken;
    const tokCli = (await api('POST', `/api/cliente/${link}/login`, null, { usuario: 'cli', senha: 'senha1234' })).json.token;
    const cli = (m, c, corpo) => api(m, `/api/cliente/${link}${c}`, null, corpo, { 'x-cliente-token': tokCli });
    await cli('POST', `/fotos/${foto.id}/comentar`, { texto: 'trocar o sofá' });
    await cli('POST', `/fotos/${foto.id}/aprovar`, { aprovada: true });

    assert.strictEqual((await api('POST', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokB', arquivo('x'))).status, 404, 'outra conta não troca');
    const r2 = await api('POST', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokA', arquivo('dois', { capturaIdOrigem: 'c2' }));
    assert.deepStrictEqual([r2.status, r2.json.revisao], [200, 2], 'vale mesmo no limite de fotos: não é foto nova');
    let f = gravado().fotos[0];
    assert.strictEqual(gravado().fotos.length, 1);
    assert.deepStrictEqual([f.revisao, f.aprovada, f.capturaIdOrigem, f.versoes.length, f.versoes[0].r2Key, f.versoes[0].aprovada], [2, false, 'c2', 1, chave1, true]);
    assert.strictEqual(f.comentarios[0].texto, 'trocar o sofá');
    assert.ok(existe(chave1) && existe(f.r2Key), 'as duas imagens guardadas');
    await cli('POST', `/fotos/${foto.id}/comentar`, { texto: 'agora sim' });
    assert.deepStrictEqual(gravado().fotos[0].comentarios.map((c) => c.revisao), [1, 2]);

    const vista = (await cli('GET', '/galeria')).json;
    const fv = (vista.galeria || vista).fotos[0];
    assert.deepStrictEqual([fv.revisao, fv.versoes.length, !!fv.versoes[0].url, fv.versoes[0].r2Key], [2, 1, true, undefined], 'o cliente recebe endereço, nunca a chave');
    ok('nova versão: mesma foto, anterior guardada, comentários e revisão de cada um, aprovação zerada');

    const chave2 = gravado().fotos[0].r2Key;
    assert.strictEqual((await api('DELETE', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokB')).status, 400);
    assert.strictEqual((await api('DELETE', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokA')).json.revisao, 1);
    f = gravado().fotos[0];
    assert.deepStrictEqual([f.r2Key, f.aprovada, f.capturaIdOrigem, f.versoes.length, f.comentarios.length], [chave1, true, 'c1', 0, 2]);
    assert.ok(!existe(chave2) && existe(chave1));
    assert.strictEqual((await api('DELETE', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokA')).status, 400);
    ok('voltar à anterior: apaga só a nova e devolve a aprovação');

    await api('POST', `/api/app/galeria/p1/fotos/${foto.id}/versao`, 'tokA', arquivo('tres'));
    const chave3 = gravado().fotos[0].r2Key;
    await api('DELETE', `/api/app/galeria/p1/fotos/${foto.id}`, 'tokA');
    assert.ok(!existe(chave3) && !existe(chave1), 'excluir a foto leva as versões');
    ok('excluir a foto apaga todas as versões');

    // ---------- cada versão guarda as SUAS anotações ----------
    const f2 = (await api('POST', '/api/app/galeria/p1/fotos', 'tokA', arquivo('a', { nomeExibicao: 'Quarto' }))).json.foto;
    const anotar = (lista) => api('PUT', `/api/app/galeria/p1/fotos/${f2.id}/anotacoes`, 'tokA', { anotacoes: lista });
    const nota = (id, texto) => ({ id, texto, x: 0.3, y: 0.4, icone: 'alerta' });
    const textos = (lista) => (lista || []).map((a) => a.texto);
    const trocarImagem = (t) => api('POST', `/api/app/galeria/p1/fotos/${f2.id}/versao`, 'tokA', arquivo(t));
    assert.strictEqual((await anotar([nota('an1', 'da primeira')])).status, 200);
    await trocarImagem('b');
    let q = gravado().fotos[0];
    assert.deepStrictEqual([textos(q.anotacoes), textos(q.versoes[0].anotacoes)], [[], ['da primeira']], 'a imagem nova começa sem anotação; a antiga leva a dela');
    await anotar([nota('an2', 'da segunda')]);
    let doCliente = (await cli('GET', '/galeria')).json;
    let fc = (doCliente.galeria || doCliente).fotos[0];
    assert.deepStrictEqual([textos(fc.anotacoes), textos(fc.versoes[0].anotacoes)], [['da segunda'], ['da primeira']], 'o cliente recebe as duas, separadas');
    await trocarImagem('c');
    await api('DELETE', `/api/app/galeria/p1/fotos/${f2.id}/versoes/1`, 'tokA');
    await api('DELETE', `/api/app/galeria/p1/fotos/${f2.id}/versao`, 'tokA');
    q = gravado().fotos[0];
    assert.deepStrictEqual([q.revisao, textos(q.anotacoes), q.versoes.length], [2, ['da segunda'], 0], 'voltar à anterior traz as anotações dela');
    // versão guardada antes desta correção (sem o campo): voltar a ela NÃO apaga as anotações que estão na foto
    await trocarImagem('d');
    await anotar([nota('an3', 'ficou na foto')]);
    const arqDados = path.join(DIR, 'dados-galerias.json');
    const bruto = JSON.parse(fs.readFileSync(arqDados, 'utf8'));
    delete bruto.galerias[0].fotos[0].versoes[0].anotacoes;
    fs.writeFileSync(arqDados, JSON.stringify(bruto));
    await api('DELETE', `/api/app/galeria/p1/fotos/${f2.id}/versao`, 'tokA');
    assert.deepStrictEqual(textos(gravado().fotos[0].anotacoes), ['ficou na foto']);
    await api('DELETE', `/api/app/galeria/p1/fotos/${f2.id}`, 'tokA');
    ok('anotações ficam na versão em que foram feitas; versão antiga sem o campo não apaga nada');

    // ---------- anotações do cliente no projeto conceitual, com aviso no sino ----------
    const criado = await api('POST', '/api/app/galeria/p1/documentos', 'tokA', { secao: 'conceitual', titulo: 'Estudo inicial', url: 'https://exemplo.com/a.pdf', status: 'ATUAL', revisao: 1 });
    assert.strictEqual(criado.status, 200, JSON.stringify(criado.json));
    const docId = gravado().hub.documentos[0].id;
    assert.strictEqual((await cli('POST', `/documentos/${docId}/comentar`, { texto: '   ' })).status, 400);
    assert.strictEqual((await cli('POST', '/documentos/nao-existe/comentar', { texto: 'oi' })).status, 400);
    assert.strictEqual((await api('POST', `/api/cliente/${link}/documentos/${docId}/comentar`, null, { texto: 'sem login' })).status, 401);
    assert.strictEqual((await cli('POST', `/documentos/${docId}/comentar`, { texto: 'aumentar a varanda' })).status, 200);
    let sino = (await api('GET', '/api/app/galeria/p1/avisos', 'tokA')).json;
    assert.deepStrictEqual([sino.avisos[0].tipo, sino.avisos[0].titulo, sino.avisos[0].texto, sino.avisos[0].lida], ['doc_comentario', 'Estudo inicial', 'aumentar a varanda', false]);
    await api('PUT', `/api/app/galeria/p1/documentos/${docId}`, 'tokA', { titulo: 'Estudo inicial v2' });
    assert.strictEqual(gravado().hub.documentos[0].comentarios.length, 1, 'editar o documento não apaga as anotações');
    sino = (await api('POST', '/api/app/galeria/p1/avisos/ler', 'tokA', { comentarioIds: [sino.avisos[0].comentarioId] })).json;
    assert.strictEqual(sino.avisos.find((a) => a.tipo === 'doc_comentario').lida, true);
    assert.strictEqual(gravado().hub.documentos[0].comentarios[0].lido, true);
    ok('anotação no conceitual: valida, avisa no sino, marca como lida e sobrevive à edição');

    // ---------- apagar anotações e planta original ----------
    await api('POST', '/api/app/galeria/p1/documentos', 'tokA', { secao: 'planta_original', titulo: 'Planta', url: 'https://exemplo.com/p.pdf', status: 'ATUAL', revisao: 1 });
    const plantaDoc = gravado().hub.documentos.find((d) => d.secao === 'planta_original').id;
    const c1 = (await cli('POST', '/documentos/' + plantaDoc + '/comentar', { texto: 'um' })).json.comentario;
    const c2 = (await cli('POST', '/documentos/' + plantaDoc + '/comentar', { texto: 'dois' })).json.comentario;
    assert.strictEqual((await cli('DELETE', '/documentos/' + plantaDoc + '/comentarios/' + c1.id)).status, 200);
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1/documentos/' + plantaDoc + '/comentarios/' + c2.id, 'tokB')).status, 400, 'outra conta não apaga');
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1/documentos/' + plantaDoc + '/comentarios/' + c2.id, 'tokA')).status, 200);
    assert.strictEqual(gravado().hub.documentos.find((d) => d.id === plantaDoc).comentarios.length, 0);
    assert.ok(!gravado().avisos.some((a) => a.comentarioId === c1.id || a.comentarioId === c2.id), 'o aviso sai junto');
    assert.strictEqual(gravado().hub.documentos.find((d) => d.id === docId).comentarios.length, 1, 'os outros documentos não mudam');
    ok('apagar anotação: cliente e arquiteto, com posse; planta original também aceita');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
