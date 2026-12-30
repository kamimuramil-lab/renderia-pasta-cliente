// Nível "Financeiro" da licença: quem tem o recurso usa o Financeiro e as Tarefas sem estar em variável nenhuma; Basic, Pro e Black
// continuam sem; a conta escrita em FINANCEIRO_CONTAS continua com. Uma conta nunca vê o que é da outra. HTTP de verdade, licença falsa.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const { spawn } = require('child_process');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-nivel-fin-'));
const ok = (m) => console.log('OK - ' + m);
const portaLivre = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const tudo = { paginaProjeto: true, orcamentos: true, memorial: true, obra: true, instagram: true };
const CONTAS = {
  fin1: { nivel: 'financeiro', recursos: { ...tudo, financeiro: true } }, fin2: { nivel: 'financeiro', recursos: { ...tudo, financeiro: true } },
  black: { nivel: 'completo', recursos: { ...tudo, financeiro: false } }, blackAntigo: { nivel: 'completo', recursos: tudo }, // servidor de licença de antes: sem o campo
  pro: { nivel: 'pro', recursos: { paginaProjeto: true, memorial: true } }, basico: { nivel: 'basico', recursos: {} },
  naVariavel: { nivel: 'completo', recursos: tudo }
};
(async () => {
  let caiu = false;
  const licenca = http.createServer((req, res) => {
    let c = ''; req.on('data', (x) => { c += x; }); req.on('end', () => {
      const p = JSON.parse(c || '{}'), conta = CONTAS[p.token || p.usuario];
      if (caiu) { res.writeHead(500); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url === '/api/recursos-da-conta-servidor') return res.end(JSON.stringify({ encontrada: !!conta, recursos: (conta || {}).recursos || {}, ativa: true, limiteEspacoGB: 50 }));
      return res.end(JSON.stringify(conta ? { valida: true, usuario: p.token, limiteFotos: 50, limiteEspacoGB: 50, ...conta } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const subir = async (extra = {}) => {
    const porta = await portaLivre();
    const env = { ...process.env, PORT: String(porta), DADOS_DIR: DIR, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(DIR, 'arm'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}`, RENDERIA_SEGREDO_SERVIDORES: 'segredo-de-teste', FINANCEIRO_CONTAS: 'naVariavel', ...extra };
    if (!('PROJETOS_CONTAS' in extra)) delete env.PROJETOS_CONTAS;
    const f = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env }); let log = '';
    f.stdout.on('data', (d) => { log += d; }); f.stderr.on('data', (d) => { log += d; });
    for (let i = 0; !/rodando na porta/.test(log); i++) { if (i > 200) throw new Error(log); await new Promise((r) => setTimeout(r, 100)); }
    const api = async (quem, metodo, caminho, corpo, tk = {}) => {
      const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, { method: metodo, headers: { ...(quem ? { 'x-sessao-token': quem } : {}), 'Content-Type': 'application/json', ...tk }, body: corpo ? JSON.stringify(corpo) : undefined });
      return { status: r.status, ...(await r.json().catch(() => ({}))) };
    };
    return { api, fechar: () => new Promise((r) => { f.on('exit', r); f.kill(); }) };
  };
  let s = await subir();
  try {
    const entrar = async (quem) => { const r = await s.api(quem, 'POST', '/api/app/equipe/iniciar', { nome: 'Dono de ' + quem, senha: 'senha-do-admin' }); return { 'x-pessoa-token': r.token, 'x-admin-token': r.tokenAdmin }; };
    const tk = {};
    for (const [quem, tem] of Object.entries({ fin1: 1, fin2: 1, black: 0, blackAntigo: 0, pro: 0, basico: 0, naVariavel: 1 })) {
      tk[quem] = await entrar(quem);
      assert.strictEqual((await s.api(quem, 'GET', '/api/app/financeiro-acesso')).acesso, tem ? 'sim' : 'nao', quem);
      const v = await s.api(quem, 'GET', '/api/app/financeiro', null, tk[quem]); assert.strictEqual(v.status === 200, !!tem, quem + ' ' + v.status);
      const p = await s.api(quem, 'GET', '/api/app/financeiro/propostas', null, tk[quem]); assert.strictEqual(p.status === 200, !!tem, quem);
      if (tem) tk[quem].link = p.formulario.token;
      assert.strictEqual((await s.api(quem, 'GET', '/api/app/projetos-acesso')).acesso, quem.startsWith('fin') ? 'sim' : 'nao', 'tarefas de ' + quem);
    }
    ok('Financeiro e Tarefas só no nível Financeiro; Basic, Pro e Black continuam sem; a conta da variável continua com');
    assert.notStrictEqual((await s.api('fin1', 'GET', '/api/app/financeiro')).status, 200, 'sem a senha de admin não abre');
    const lancar = await s.api('fin1', 'POST', '/api/app/financeiro/propostas', { op: 'prop.nova', dados: { nome: 'Segredo do Primeiro', tipo: 'Interiores' } }, tk.fin1); assert.strictEqual(lancar.status, 200, JSON.stringify(lancar));
    assert(!JSON.stringify(await s.api('fin2', 'GET', '/api/app/financeiro/propostas', null, tk.fin2)).includes('Segredo do Primeiro'));
    assert.notStrictEqual((await s.api('fin2', 'GET', '/api/app/financeiro/propostas', null, tk.fin1)).status, 200, 'a senha de um escritório não abre o do outro');
    ok('duas contas do nível Financeiro não se enxergam');
    for (const q of ['fin1', 'naVariavel']) assert.strictEqual((await s.api('', 'GET', '/api/publico/pedido/' + tk[q].link)).status, 200, 'o formulário do cliente abre: ' + q);
    // desceu de nível: o link do cliente para (o servidor de licença é quem diz); nada é apagado
    await s.fechar(); CONTAS.fin2 = CONTAS.black; s = await subir();
    assert.strictEqual((await s.api('', 'GET', '/api/publico/pedido/' + tk.fin2.link)).status, 404);
    assert.strictEqual((await s.api('fin2', 'GET', '/api/app/financeiro-acesso')).acesso, 'nao');
    await s.fechar(); caiu = true; s = await subir();
    assert.strictEqual((await s.api('', 'GET', '/api/publico/pedido/' + tk.fin1.link)).status, 503, 'licença fora do ar: pede para tentar de novo, não diz que o link venceu');
    assert.strictEqual((await s.api('', 'GET', '/api/publico/pedido/' + tk.naVariavel.link)).status, 200, 'a conta da variável não depende disso');
    caiu = false; await s.fechar(); s = await subir({ PROJETOS_CONTAS: '*' });
    assert.deepStrictEqual(await Promise.all(['fin1', 'black', 'pro'].map(async (q) => (await s.api(q, 'GET', '/api/app/projetos-acesso')).acesso)), ['sim', 'sim', 'cadeado'], 'Tarefas para todo Black: continua igual');
    ok('formulário do cliente segue o nível; com a licença fora do ar pede para tentar de novo');
    const m = await s.api('fin1', 'GET', '/api/app/projetos-modelo', null, tk.fin1); assert.strictEqual(m.status, 200); assert.strictEqual(typeof m.escritorio, 'string');
    assert(!/equipe RK/.test(fs.readFileSync(path.join(__dirname, '../public/projetos/tela.js'), 'utf8')));
    ok('a mensagem de aniversário usa o nome do escritório');
    console.log('\nTudo certo: nível Financeiro.');
  } finally { await s.fechar(); licenca.close(); licenca.closeAllConnections(); }
})().catch((e) => { console.error(e); process.exit(1); });
