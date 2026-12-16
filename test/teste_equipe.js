// EQUIPE do escritório: HTTP de verdade (server.js + licença FALSA com duas contas). Primeiro admin, PIN, senha de admin,
// quem vê o quê, travas (último admin, tentativas), posse entre escritórios, arquivo ilegível e backup.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-equipe-'));
const ARMAZ = path.join(TMP, 'armazenamento');
const ok = (m) => console.log('OK  ' + m);
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]);

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'escritorioA', tokB: 'escritorioB' }[token];
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 50, recursos: { paginaProjeto: true } } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARMAZ, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` })
  });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  await new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + saida)); }
    }, 100);
  });
  const BASE = `http://127.0.0.1:${porta}`;
  const api = async (metodo, caminho, quem = {}, corpo) => {
    const headers = {};
    if (quem.lic !== null) headers['x-sessao-token'] = quem.lic || 'tokA';
    if (quem.p) headers['x-pessoa-token'] = quem.p;
    if (quem.a) headers['x-admin-token'] = quem.a;
    const o = { method: metodo, headers };
    if (corpo instanceof FormData) o.body = corpo;
    else if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corpo); }
    const r = await fetch(BASE + '/api/app/equipe' + caminho, o);
    let json = null; try { json = await r.json(); } catch (e) { /* sem corpo */ }
    return { status: r.status, json };
  };

  try {
    assert.strictEqual((await api('GET', '', { lic: null })).status, 401);
    let r = await api('GET', '');
    assert.deepStrictEqual([r.json.existe, r.json.pessoas.length, r.json.admin], [false, 0, false]);
    ok('sem sessão = 401; escritório novo não tem equipe');

    assert.strictEqual((await api('POST', '/iniciar', {}, { nome: 'Ana', senha: '123' })).status, 400);
    r = await api('POST', '/iniciar', {}, { nome: 'Ana', senha: 'segredo1' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const ana = { p: r.json.token, a: r.json.tokenAdmin };
    const anaId = r.json.pessoaId;
    assert.strictEqual((await api('POST', '/iniciar', {}, { nome: 'Outra', senha: 'segredo1' })).status, 409);
    ok('a primeira pessoa nasce admin, e só uma vez');

    const ficha = { nome: 'Bia Souza', cargo: 'Arquiteta', setor: 'Projetos', tag: 'Bia', telefone: '11 9', email: 'b@x.com', endereco: 'Rua 1', nascimento: '1995-03-10', cpf: '111.222.333-44', pix: 'chave-da-bia', pin: '1234', ferias: [{ de: '2027-01-04', ate: '2027-01-15' }, { de: 'xx' }] };
    assert.strictEqual((await api('POST', '/pessoas', { p: ana.p }, ficha)).status, 403);
    r = await api('POST', '/pessoas', ana, ficha);
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const biaId = r.json.id;
    ok('só o admin (com a senha digitada) cadastra');

    r = await api('GET', '', ana);
    let bia = r.json.pessoas.find((x) => x.id === biaId);
    assert.deepStrictEqual([bia.cpf, bia.pix, bia.nascimento, bia.ferias.length, bia.temPin], ['111.222.333-44', 'chave-da-bia', '1995-03-10', 1, true]);
    r = await api('GET', '');
    bia = r.json.pessoas.find((x) => x.id === biaId);
    assert.deepStrictEqual([bia.nome, bia.cargo, bia.tag, bia.telefone], ['Bia Souza', 'Arquiteta', 'Bia', '11 9']);
    for (const c of ['cpf', 'pix', 'email', 'endereco', 'nascimento', 'ferias', 'pinHash', 'senhaHash', 'sigilo']) assert.strictEqual(bia[c], undefined, c);
    const bruto = JSON.stringify(r.json);
    assert.ok(!bruto.includes('111.222') && !bruto.includes('chave-da-bia'));
    ok('sem admin: só nome, foto, telefone, tag, cargo e setor');

    const equipes = path.join(TMP, 'equipes');
    const arquivo = path.join(equipes, fs.readdirSync(equipes).find((n) => n.endsWith('.json')));
    const disco = fs.readFileSync(arquivo, 'utf8');
    for (const s of ['111.222.333-44', 'chave-da-bia', 'segredo1', '"1234"', ana.p, ana.a]) assert.ok(!disco.includes(s), 'no disco: ' + s);
    assert.ok(!fs.existsSync(path.join(TMP, 'dados-galerias.json')) || !fs.readFileSync(path.join(TMP, 'dados-galerias.json'), 'utf8').includes('Bia'));
    ok('no disco: documentos cifrados, senha/PIN/tokens só como resumo, fora do arquivo das galerias');

    r = await api('POST', '/entrar', {}, { pessoaId: biaId });
    assert.deepStrictEqual([r.status, r.json.precisaPin], [401, true]);
    assert.strictEqual((await api('POST', '/entrar', {}, { pessoaId: biaId, pin: '9999' })).status, 401);
    r = await api('POST', '/entrar', {}, { pessoaId: biaId, pin: '1234' });
    const tkBia = { p: r.json.token };
    assert.strictEqual((await api('GET', '', tkBia)).json.eu, biaId);
    assert.strictEqual((await api('POST', '/admin', tkBia, { senha: 'segredo1' })).status, 403);
    assert.strictEqual((await api('GET', '', { p: tkBia.p, a: ana.a })).json.admin, false);
    ok('PIN para entrar; quem não é admin não abre admin, nem com o token de outra pessoa');

    r = await api('POST', '/admin', ana, { senha: 'segredo1' });
    assert.ok(r.json.tokenAdmin);
    for (let i = 0; i < 5; i++) assert.strictEqual((await api('POST', '/admin', ana, { senha: 'errada' })).status, 401);
    assert.strictEqual((await api('POST', '/admin', ana, { senha: 'segredo1' })).status, 429);
    ok('senha de admin trava depois de 5 erros');

    assert.strictEqual((await api('DELETE', '/pessoas/' + anaId, ana)).status, 400);
    assert.strictEqual((await api('PUT', '/pessoas/' + anaId, ana, { admin: false })).status, 400);
    assert.strictEqual((await api('PUT', '/pessoas/' + anaId, ana, { ativo: false })).status, 400);
    ok('o último admin não pode sair, deixar de ser admin nem ser desativado');

    assert.strictEqual((await api('PUT', '/pessoas/' + biaId, ana, { cargo: 'Coordenadora' })).status, 200);
    bia = (await api('GET', '', ana)).json.pessoas.find((x) => x.id === biaId);
    assert.deepStrictEqual([bia.cargo, bia.cpf, bia.tag], ['Coordenadora', '111.222.333-44', 'Bia']);
    ok('editar um campo não apaga os outros');

    const foto = (b) => { const f = new FormData(); f.append('arquivo', new Blob([b], { type: 'image/jpeg' }), 'f.jpg'); return f; };
    assert.strictEqual((await api('POST', `/pessoas/${anaId}/foto`, tkBia, foto(JPG))).status, 403);
    assert.strictEqual((await api('POST', `/pessoas/${biaId}/foto`, tkBia, foto(Buffer.from('nao e foto')))).status, 400);
    assert.strictEqual((await api('POST', `/pessoas/${biaId}/foto`, tkBia, foto(JPG))).status, 200);
    assert.ok((await api('GET', '', tkBia)).json.pessoas.find((x) => x.id === biaId).foto);
    ok('a pessoa troca só a própria foto');

    r = await api('POST', '/importar', ana, { nomes: ['bia', 'Carla', 'Carla', ''] });
    assert.strictEqual(r.json.criadas, 1);
    ok('importar tags pula quem já está cadastrado');

    assert.strictEqual((await api('POST', '/segredo', tkBia, { pin: '4321', atual: '0000' })).status, 401);
    assert.strictEqual((await api('POST', '/segredo', tkBia, { pin: '4321', atual: '1234' })).status, 200);
    assert.strictEqual((await api('POST', '/entrar', {}, { pessoaId: biaId, pin: '4321' })).status, 200);
    ok('a pessoa troca o próprio PIN provando o atual');

    assert.strictEqual((await api('PUT', '/pessoas/' + anaId, ana, { pin: '7777' })).status, 200);
    assert.strictEqual((await api('POST', '/entrar', {}, { pessoaId: anaId, pin: 'segredo1' })).status, 200);
    ok('admin que esqueceu o PIN entra com a senha de admin');
    for (let i = 0; i < 5; i++) await api('POST', '/entrar', {}, { pessoaId: anaId, pin: '0000' });
    assert.strictEqual((await api('POST', '/entrar', {}, { pessoaId: anaId, pin: 'segredo1' })).status, 429);
    ok('travado por tentativas, nem a senha certa passa');

    assert.strictEqual((await api('PUT', '/pessoas/' + biaId, ana, { ativo: false })).status, 200);
    assert.strictEqual((await api('GET', '', tkBia)).json.eu, null);
    assert.strictEqual((await api('POST', '/entrar', {}, { pessoaId: biaId, pin: '4321' })).status, 403);
    assert.ok(!(await api('GET', '')).json.pessoas.some((x) => x.id === biaId));
    ok('desativada: sai na hora e some da escolha');

    const b = { lic: 'tokB' };
    assert.deepStrictEqual((await api('GET', '', { ...ana, lic: 'tokB' })).json.pessoas, []);
    assert.strictEqual((await api('PUT', '/pessoas/' + anaId, { ...ana, lic: 'tokB' }, { nome: 'X' })).status, 403);
    assert.strictEqual((await api('POST', '/entrar', b, { pessoaId: anaId })).status, 404);
    ok('um escritório não enxerga nem mexe na equipe do outro');

    process.env.ARMAZENAMENTO_LOCAL_TESTE = '1';
    process.env.ARMAZENAMENTO_LOCAL_DIR = ARMAZ;
    const backup = require('../lib/backup');
    const bk = await backup.garantirBackupDaEquipe(path.join(TMP, 'dados-galerias.json'));
    assert.strictEqual(bk.criado, true);
    assert.ok(!fs.readFileSync(path.join(ARMAZ, bk.chave), 'utf8').includes('111.222.333-44'));
    ok('backup diário da equipe (sem documento legível)');

    fs.writeFileSync(arquivo, '{quebrado');
    fs.writeFileSync(arquivo + '.bak', '{quebrado');
    r = await api('POST', '/iniciar', {}, { nome: 'Invasor', senha: 'segredo1' });
    assert.strictEqual(r.status, 500);
    assert.strictEqual(fs.readFileSync(arquivo, 'utf8'), '{quebrado');
    ok('arquivo ilegível não vira equipe vazia (ninguém vira admin por engano)');
    console.log('\nTudo certo.');
  } finally {
    filho.kill();
    licenca.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
