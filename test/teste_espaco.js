// ESPAÇO NA NUVEM por conta (dez/2026): uso = soma dos arquivos de todos os projetos da conta (+ ícone/logo da conta), medido pelo
// índice de tamanhos do armazenamento; limite (GB) vem do servidor de licença. A TRAVA só existe com TRAVA_ESPACO=1 e só barra envios
// NOVOS (nada é apagado); limite desconhecido nunca bloqueia. HTTP real: servidor com arquivo já guardado antes de ligar (medição inicial).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const espaco = require('../lib/espaco');
const galeria = require('../lib/galeria');

const ok = (m) => console.log('OK  ' + m);
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const GB = espaco.GB;

(async () => {
  // ---------- lógica pura ----------
  {
    const estado = {
      galerias: [
        { projetoId: 'p1', licencaUsuario: 'arqA', fotos: [{ r2Key: 'a/1.webp', comentarios: [{ desenhoR2Key: 'a/d.png' }] }, { r2Key: 'a/1.webp' }], plantas: [{ r2Key: 'a/planta.webp' }],
          memorial: { itens: [{ fotoR2Key: 'a/m.webp', fotosExtras: [{ r2Key: 'a/m2.webp' }] }], plantas: { SALA: [{ r2Key: 'a/mp.webp' }] } },
          orcamentos: { itens: [{ fotoR2Key: 'a/o.webp' }] }, acompanhamento: [{ fotos: [{ r2Key: 'a/ac.jpg' }] }],
          obraRelatorios: [{ fotos: [{ r2Key: 'a/ob.jpg' }] }], obraLixeira: [{ tipo: 'foto', dados: { r2Key: 'a/lx.jpg' } }],
          reunioes: [{ prints: [{ r2Key: 'a/print.png' }] }], marcaDagua: { r2Key: 'a/logo.png' } },
        { projetoId: 'p2', licencaUsuario: 'arqB', fotos: [{ r2Key: 'b/1.webp' }] }
      ],
      perfis: { arqA: { icone: { r2Key: 'perfis/x/icone.png' }, marca: { r2Key: null } } }
    };
    const tam = { 'a/1.webp': 100, 'a/d.png': 5, 'a/planta.webp': 200, 'a/m.webp': 10, 'a/m2.webp': 20, 'a/mp.webp': 30, 'a/o.webp': 40, 'a/ac.jpg': 50, 'a/ob.jpg': 60, 'a/lx.jpg': 70, 'a/print.png': 80, 'a/logo.png': 7, 'perfis/x/icone.png': 3, 'b/1.webp': 999 };
    const u = espaco.usoDaConta(estado, 'arqA', (k) => tam[k] || 0);
    assert.strictEqual(u.bytes, 100 + 5 + 200 + 10 + 20 + 30 + 40 + 50 + 60 + 70 + 80 + 7 + 3, 'tudo somado, foto repetida conta uma vez, outra conta fora');
    assert.deepStrictEqual(u.porTipo, { fotos: 105, plantas: 200, memorial: 60, orcamentos: 40, obra: 180, reunioes: 80, marca: 10, projetos: 0 });
    // fotos dos projetos (RENDERIA 3.0) não são de galeria nenhuma: entram à parte
    assert.strictEqual(espaco.usoDaConta(estado, 'arqA', (k) => 5, { projetos: ['projetos/x/a.jpg'] }).porTipo.projetos, 5);
    // a lista de arquivos por tipo é a MESMA da exclusão do projeto (LGPD)
    const doProjeto = new Set(Object.values(galeria.chavesDaGaleriaPorTipo(estado.galerias[0])).flat());
    assert.strictEqual(doProjeto.size, 12);
    ok('uso por conta: todos os tipos somados, sem repetir arquivo, sem misturar contas, mesma lista da exclusão do projeto');

    const situ = { medido: true };
    const um = (gb) => espaco.resumo(estado, 'arqA', gb, (k) => tam[k] || 0, situ);
    assert.strictEqual(um(null).nivel, 'ok');
    assert.strictEqual(um(null).pct, null, 'limite desconhecido = sem porcentagem');
    assert.strictEqual(um(675 / 0.79 / GB).nivel, 'ok');
    assert.strictEqual(um(675 / 0.85 / GB).nivel, 'aviso');
    assert.strictEqual(um(675 / 0.96 / GB).nivel, 'alerta');
    assert.strictEqual(um(675 / 1.2 / GB).nivel, 'cheio');
    assert.strictEqual(um(0).nivel, 'cheio');
    ok('resumo: ok / aviso 80% / alerta 95% / cheio 100%; sem limite = sem %');

    delete process.env.TRAVA_ESPACO;
    espaco.conferirEnvio(estado, 'arqA', 0, 10 ** 9, (k) => tam[k] || 0, situ); // trava desligada: nunca bloqueia
    process.env.TRAVA_ESPACO = '1';
    assert.throws(() => espaco.conferirEnvio(estado, 'arqA', 700 / GB, 100, (k) => tam[k] || 0, situ), (e) => e instanceof espaco.ErroEspaco && /espaço na nuvem da sua conta está cheio/.test(e.message));
    espaco.conferirEnvio(estado, 'arqA', 800 / GB, 100, (k) => tam[k] || 0, situ); // cabe
    espaco.conferirEnvio(estado, 'arqA', null, 10 ** 9, (k) => tam[k] || 0, situ); // limite desconhecido
    espaco.conferirEnvio(estado, 'arqA', 0, 10, (k) => tam[k] || 0, { medido: false }); // ainda não mediu
    assert.throws(() => espaco.conferirEnvio(estado, 'arqA', 0, 10, (k) => tam[k] || 0, situ, { doEngenheiro: true }), /Avise o escritório/);
    delete process.env.TRAVA_ESPACO;
    ok('trava: só com TRAVA_ESPACO=1; limite desconhecido ou medição não feita nunca bloqueiam; mensagem própria para o engenheiro');
  }

  // ---------- HTTP real, trava ligada ----------
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'espaco-'));
  const ARM = path.join(TMP, 'arm');
  // projeto que JÁ existia com um arquivo de 700 bytes no armazenamento (a medição ao ligar tem de achá-lo)
  fs.mkdirSync(path.join(ARM, 'p0'), { recursive: true });
  fs.writeFileSync(path.join(ARM, 'p0', 'antiga.webp'), Buffer.alloc(700, 1));
  fs.writeFileSync(path.join(ARM, 'solto.bin'), Buffer.alloc(5000, 1)); // arquivo de ninguém: não conta para conta nenhuma
  const LIMITE = { arqA: 2000 / GB, arqB: 50 }; // arqA: ~2000 bytes; arqB: 50 GB
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB/.test(corpo) ? 'arqB' : 'arqA';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 500, limiteEspacoGB: LIMITE[usuario], recursos: { paginaProjeto: true, obra: true } }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const BASE_ENV = { DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` };
  async function subir(extra) {
    const porta = await portaLivre();
    const env = Object.assign({}, process.env, BASE_ENV, { PORT: String(porta) }, extra);
    if (!extra.TRAVA_ESPACO) delete env.TRAVA_ESPACO;
    const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env });
    let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    return { filho, base: `http://127.0.0.1:${porta}`, saida: () => saida };
  }
  // a galeria p0 de arqA, que já tem o arquivo de 700 bytes
  galeria.criarOuAtualizarGaleria(path.join(TMP, 'dados-galerias.json'), { projetoId: 'p0', licencaUsuario: 'arqA', nomeProjeto: 'ANTIGO', exigirLogin: false });
  galeria.adicionarFoto(path.join(TMP, 'dados-galerias.json'), 'p0', { nomeExibicao: 'a', r2Key: 'p0/antiga.webp' });

  let srv = await subir({ TRAVA_ESPACO: '1' });
  try {
    const api = async (metodo, caminho, { tok = 'tokA', corpo, form } = {}) => {
      const headers = { 'x-sessao-token': tok };
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(srv.base + caminho, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const foto = (pid, bytes, tok) => { const f = new FormData(); f.append('nomeExibicao', 'x'); f.append('arquivo', new Blob([Buffer.alloc(bytes, 2)], { type: 'image/webp' }), 'x.webp'); return api('POST', `/api/app/galeria/${pid}/fotos`, { tok, form: f }); };
    // a medição ao ligar é assíncrona: espera ela aparecer
    let r;
    for (let i = 0; i < 50; i++) { r = await api('GET', '/api/app/espaco'); if (r.json.medido) break; await new Promise((x) => setTimeout(x, 100)); }
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual([r.json.medido, r.json.usadoBytes, r.json.porTipo.fotos, r.json.trava], [true, 700, 700, true], JSON.stringify(r.json));
    assert.strictEqual(r.json.limiteGB, LIMITE.arqA);
    ok('ao ligar mede o que já estava guardado (700 bytes do projeto antigo; o arquivo solto de ninguém não conta)');

    r = await foto('p0', 1000);
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    r = await api('GET', '/api/app/espaco');
    assert.strictEqual(r.json.usadoBytes, 1700, 'envio novo entra na conta na hora');
    assert.strictEqual(r.json.nivel, 'aviso', '1700 de ~2000 = 85%');
    r = await foto('p0', 1000);
    assert.deepStrictEqual([r.status, r.json.espacoCheio], [403, true], JSON.stringify(r.json));
    assert.ok(/espaço na nuvem da sua conta está cheio/.test(r.json.erro));
    assert.strictEqual((await api('GET', '/api/app/espaco')).json.usadoBytes, 1700, 'recusado não grava nada');
    ok('trava ligada: envio que passa do limite é recusado (403 espacoCheio) sem gravar; o que cabe entra');

    // outra conta não é afetada
    await api('POST', '/api/app/galeria', { tok: 'tokB', corpo: { projetoId: 'pb', nomeProjeto: 'B', exigirLogin: false } });
    r = await foto('pb', 3000, 'tokB');
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    assert.strictEqual((await api('GET', '/api/app/espaco', { tok: 'tokB' })).json.usadoBytes, 3000);
    ok('cada conta tem o seu uso e o seu limite');

    // link do engenheiro (sem sessão): usa o limite que a conta mostrou na última sessão do app
    const link = (await api('POST', '/api/app/galeria/p0/link-obra')).json.link;
    assert.ok(link, 'link da obra');
    const L = srv.base + '/api/obra/' + link.split('=')[1];
    const rel = (await (await fetch(L + '/relatorios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: '2026-12-04' }) })).json()).relatorio;
    const f = new FormData(); f.append('chave', 'ft_esp00000001'); f.append('arquivo', new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(900, 1)])], { type: 'image/jpeg' }), 'a.jpg');
    const re = await fetch(L + `/relatorios/${rel.id}/fotos`, { method: 'POST', body: f });
    const rj = await re.json();
    assert.deepStrictEqual([re.status, rj.espacoCheio], [403, true], JSON.stringify(rj));
    assert.ok(/Avise o escritório/.test(rj.erro));
    ok('link do engenheiro também respeita o espaço da conta dona, com mensagem para avisar o escritório');

    // painel do servidor de licença
    const pu = await (await fetch(srv.base + '/api/espaco-uso/arqA')).json();
    assert.deepStrictEqual([pu.usadoBytes, pu.medido, pu.trava], [1700, true, true]);
    ok('painel: /api/espaco-uso devolve só os números');
  } finally { srv.filho.kill(); }

  // ---------- HTTP real, trava DESLIGADA (1ª entrega): mede mas nunca barra ----------
  srv = await subir({});
  try {
    const f = new FormData(); f.append('nomeExibicao', 'x'); f.append('arquivo', new Blob([Buffer.alloc(5000, 3)], { type: 'image/webp' }), 'x.webp');
    const r = await fetch(srv.base + '/api/app/galeria/p0/fotos', { method: 'POST', headers: { 'x-sessao-token': 'tokA' }, body: f });
    assert.strictEqual(r.status, 200, 'sem a trava o envio passa mesmo acima do limite');
    let e;
    for (let i = 0; i < 50; i++) { e = await (await fetch(srv.base + '/api/app/espaco', { headers: { 'x-sessao-token': 'tokA' } })).json(); if (e.medido) break; await new Promise((x) => setTimeout(x, 100)); }
    assert.deepStrictEqual([e.trava, e.usadoBytes, e.nivel], [false, 6700, 'cheio'], JSON.stringify(e));
    ok('trava desligada: o envio passa, mas o uso é medido e mostrado (6.700 bytes, "cheio")');
  } finally { srv.filho.kill(); licenca.close(); }

  // dashboard online: linha com barra acima da lista (o dado vem junto da lista de projetos)
  {
    const js = fs.readFileSync(path.join(__dirname, '..', 'public/assets/js/dashboard.js'), 'utf8');
    const html = fs.readFileSync(path.join(__dirname, '..', 'public/dashboard.html'), 'utf8');
    const srvJs = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    assert.ok(html.includes('id="dashEspaco"'));
    assert.strictEqual((js.match(/mostrarEspaco\(r\.espaco\)/g) || []).length, 2, 'ao carregar e ao atualizar');
    assert.ok(/espaco/.test(srvJs.slice(srvJs.indexOf('/api/dashboard/:linkDash/projetos'))));
    ok('dashboard: mostra o espaço ao carregar e ao atualizar');
  }
  console.log('\nTudo certo: espaço na nuvem por conta.');
})().catch((e) => { console.error(e); process.exit(1); });
