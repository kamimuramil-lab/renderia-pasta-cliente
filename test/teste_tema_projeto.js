// Tema do projeto no site do cliente: contas de contraste de todas as paletas, o botão 60/30 na página (página falsa) e o servidor de verdade.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');
const ok = (m) => console.log('OK -', m);

const TC = require('../public/assets/js/tema-cores.js');
const TP = require('../public/assets/js/tema-projeto.js');

// ---------- 1) paletas iguais às do app ----------
const noApp = path.join(__dirname, '..', '..', 'skp-to-360-ia', 'renderer', 'cores-app.js');
if (fs.existsSync(noApp)) {
  assert.deepStrictEqual(TP.PALETAS, require(noApp).PALETAS, 'as paletas do site são as mesmas do app (mesmos ids, nomes e cores)');
  ok('42 paletas idênticas às do app');
}
assert.strictEqual(TP.PALETAS.length, 42);

// ---------- 2) contraste nas 44 variações (página e barra de cima) ----------
const pior = (cor, fundos) => Math.min(...fundos.map((f) => TC.contraste(cor, f)));
for (const p of TP.PALETAS) {
  const lados = [TP.calcular(p.id, 60), TP.calcular(p.id, 30)];
  assert.notStrictEqual(lados[0].pagina.clara, lados[1].pagina.clara, p.id + ': um fundo é claro e o outro escuro (é o que o sol/lua alterna)');
  for (const c of lados) {
    for (const [nome, a] of [['página', c.pagina], ['barra', c.topo]]) {
      const v = a.vars, onde = `${p.id} ${nome} ${c.base}`;
      assert.ok(pior(v.text, a.fundos) >= 7, onde + ' texto');
      assert.ok(pior(v['text-dim'], a.fundos) >= 4.5, onde + ' texto apagado');
      assert.ok(pior(v['steel-300'], a.fundos) >= 4.5, onde + ' destaque como letra');
      for (const k of ['green', 'hub-vermelho', 'hub-amarelo']) assert.ok(pior(v[k], a.fundos) >= 4.5, onde + ' ' + k);
      // botão cheio = cor da paleta; onde nem branco nem preto leem, ela escurece/clareia um fio
      assert.ok(v.destaque === p.cores[2] || TC.contraste(v.destaque, p.cores[2]) < 1.15, onde + ' botão cheio com a cor da paleta (ajuste quase imperceptível, se houver)');
      assert.ok(TC.contraste(v['on-destaque'], v.destaque) >= 4.5 && v['on-steel'] === v['on-destaque'], onde + ' letra do botão');
    }
  }
}
ok('contraste: texto >= 7, apagado, destaque, status e letra dos botões >= 4,5 nas 44 variações');

// ---------- 3) CSS e valores estranhos ----------
const css = TP.css('uva-gema', 60);
assert.ok(css.startsWith('body.tema-paleta.tema-paleta.tema-paleta{--bg:#2f1858;'), 'fundo de 60% na página');
assert.ok(TP.css('uva-gema', 30).startsWith('body.tema-paleta.tema-paleta.tema-paleta{--bg:#d5ccf4;'), 'fundo de 30% na página');
assert.ok(/\.topo-galeria, [^{]*\.hub-capa:not\(\.com-foto\)\{--bg:#d5ccf4;/.test(css), 'a barra de cima leva a outra cor');
assert.ok(css.includes('.visualizador, ') && !/\.visualizador[^{]*\{[^}]*--bg:/.test(css), 'a foto em tela cheia não muda de fundo, só de destaque');
assert.strictEqual(TP.css('nao-existe', 60), '');
for (const ruim of [null, undefined, 'x', {}, { paleta: 'url(x)' }, { paleta: null, fundo: 60 }]) assert.strictEqual(TP.normalizar(ruim), null);
assert.deepStrictEqual(TP.normalizar({ paleta: 'uva-gema', fundo: '30', chave: '"><x' }), { paleta: 'uva-gema', fundo: 30, chave: '' });
ok('CSS: seletor próprio, barra com a outra cor, visualizador segue escuro; lixo não vira tema');

// ---------- 4) a página: aplicar, sol/lua, lembrar no aparelho ----------
const guarda = {};
globalThis.localStorage = { getItem: (k) => (k in guarda ? guarda[k] : null), setItem: (k, v) => { guarda[k] = String(v); } };
function paginaFalsa() {
  const estilos = {};
  const classes = new Set();
  let eventos = 0;
  const d = {
    body: { dataset: {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
    head: { appendChild: (el) => { estilos[el.id] = el; el.parentNode = { removeChild: () => { delete estilos[el.id]; } }; } },
    createElement: () => ({}), getElementById: (id) => estilos[id] || null, dispatchEvent: () => { eventos++; }
  };
  return { d, estilos, classes, eventos: () => eventos };
}
const conta = { destaque: '#d2764f' };
const tema = { paleta: 'uva-gema', fundo: 60, chave: 'abc123' };
let pg = paginaFalsa();
assert.strictEqual(TP.aplicarCores(conta, null, pg.d), false);
assert.ok(pg.estilos['cores-conta'] && !pg.estilos['tema-projeto'] && !pg.classes.has('tema-paleta'), 'sem tema: só a cor da conta, como antes');
assert.strictEqual(pg.eventos(), 0, 'sem tema nada avisa a página');
assert.strictEqual(TP.alternar(pg.d), false, 'sem tema o sol/lua continua sendo o antigo');
TP.aplicarCores(conta, tema, pg.d);
assert.ok(pg.estilos['tema-projeto'] && !pg.estilos['cores-conta'] && pg.classes.has('tema-paleta'), 'com tema: a paleta substitui a cor da conta');
assert.strictEqual(pg.d.body.dataset.tema, 'escuro');
assert.strictEqual(TP.claro(), false);
assert.strictEqual(TP.alternar(pg.d), true);
assert.strictEqual(pg.d.body.dataset.tema, 'claro');
assert.ok(pg.estilos['tema-projeto'].textContent.includes('{--bg:#d5ccf4;'));
assert.ok(!('renderia_tema_hub' in guarda), 'a escolha claro/escuro dos outros projetos não é tocada');
pg = paginaFalsa(); TP.aplicarCores(conta, tema, pg.d);
assert.strictEqual(pg.d.body.dataset.tema, 'claro', 'o aparelho lembra o fundo que o cliente escolheu');
pg = paginaFalsa(); TP.aplicarCores(conta, { ...tema, fundo: 30 }, pg.d);
assert.strictEqual(TP.claro(), true);
pg = paginaFalsa(); TP.aplicarCores(conta, { ...tema, paleta: 'marinho-ouro' }, pg.d);
assert.strictEqual(TP.claro(), false, 'arquiteto mudou o tema: vale de novo o que ele escolheu');
pg = paginaFalsa(); TP.aplicarCores(conta, { ...tema, chave: 'outro' }, pg.d);
assert.strictEqual(TP.claro(), false, 'outro projeto não herda a escolha');
TP.aplicarCores(conta, null, pg.d);
assert.ok(!pg.estilos['tema-projeto'] && pg.estilos['cores-conta'] && !pg.classes.has('tema-paleta'), 'tirar o tema volta ao de antes');
// aparelho sem armazenamento: ainda alterna
globalThis.localStorage = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
pg = paginaFalsa(); TP.aplicarCores(null, { ...tema, chave: 'semguarda' }, pg.d); TP.alternar(pg.d);
assert.strictEqual(TP.claro(), true); TP.aplicarCores(null, { ...tema, chave: 'semguarda' }, pg.d); assert.strictEqual(TP.claro(), true);
ok('página: sem tema nada muda; com tema o sol/lua alterna 60/30, lembra por projeto e não mexe nos outros');

// ligações nas páginas
const ler = (...c) => fs.readFileSync(path.join(__dirname, '..', 'public', ...c), 'utf8').replace(/\r\n/g, '\n');
for (const h of ['index.html', 'orcamentos.html']) assert.ok(ler(h).includes('tema-cores.js"></script>\n<script src="assets/js/tema-projeto.js"></script>'), h);
assert.ok(ler('assets', 'js', 'main.js').includes('TemaProjeto.aplicarCores(galeria.coresEscritorio, galeria.temaProjeto)'));
assert.ok(ler('assets', 'js', 'main.js').includes('TemaProjeto.aplicarCores(info.cores, info.temaProjeto)'));
assert.ok(ler('assets', 'js', 'orcamentos.js').includes('TemaProjeto.aplicarCores(info.cores, info.temaProjeto)'));
for (const js of ['hub.js', 'orcamentos.js']) assert.ok(ler('assets', 'js', js).includes('window.TemaProjeto.alternar()') && ler('assets', 'js', js).includes("addEventListener('renderia:tema', aplicarTema)"), js);
assert.ok(!ler('dashboard.html').includes('tema-projeto'), 'o dashboard não muda');
ok('páginas ligadas: login, galeria e orçamentos aplicam; dashboard não');

// ---------- 5) servidor de verdade ----------
function portaLivre() {
  return new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
}
(async () => {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-tema-projeto-'));
  const completo = { paginaProjeto: true, orcamentos: true };
  const recursos = { arqA: { ...completo }, arqB: { ...completo }, arqBasico: {} };
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'arqA', tokB: 'arqB', tokBasico: 'arqBasico' }[token];
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 50, recursos: recursos[usuario] } : { valida: false, motivo: 'Sessão inválida.' }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(TMP, 'armazenamento'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` });
  delete env.RENDERIA_SEGREDO_SERVIDORES;
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  const encerrar = () => { try { filho.kill(); } catch (e) { /* já foi */ } licenca.close(); };
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, token, corpo, cabecalhos) => {
      const opcoes = { method: metodo, headers: { ...(cabecalhos || {}) } };
      if (token) opcoes.headers['x-sessao-token'] = token;
      if (corpo !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
      const r = await fetch(BASE + caminho, opcoes); let json = null; try { json = await r.json(); } catch (e) { /* sem corpo */ }
      return { status: r.status, json };
    };
    const criar = async (token, projetoId) => (await api('POST', '/api/app/galeria', token, { projetoId, nomeProjeto: 'P ' + projetoId, clienteUsuario: 'cli-' + projetoId, clienteSenha: 'senha1234' })).json;
    const gA = await criar('tokA', 'projA'); const gA2 = await criar('tokA', 'projA2'); await criar('tokB', 'projB'); const gBas = await criar('tokBasico', 'projBas');
    await api('PUT', '/api/app/perfil/cores', 'tokA', { destaque: '#d2764f', modelo: 'terracota' });

    let r = await api('GET', '/api/app/galeria/projA', 'tokA');
    assert.strictEqual(r.json.aceitaTemaProjeto, true); assert.strictEqual(r.json.temaProjetoEscolhido, null, 'projeto existente começa no padrão');
    assert.strictEqual(r.json.temaProjeto, null);

    const pedido = { paleta: 'uva-gema', fundo: 30 };
    assert.strictEqual((await api('PUT', '/api/app/galeria/projA/tema', null, pedido)).status, 401, 'sem sessão');
    r = await api('PUT', '/api/app/galeria/projA/tema', 'tokB', pedido);
    assert.strictEqual(r.status, 400, 'outra conta não mexe no projeto');
    r = await api('PUT', '/api/app/galeria/projBas/tema', 'tokBasico', pedido);
    assert.strictEqual(r.status, 403, 'licença sem Página do projeto');
    for (const ruim of [{}, { paleta: 'nao-existe' }, { paleta: 123 }, { paleta: 'uva-gema', fundo: 45 }, { paleta: 'uva-gema', fundo: '30' }]) {
      assert.strictEqual((await api('PUT', '/api/app/galeria/projA/tema', 'tokA', ruim)).status, 400, JSON.stringify(ruim));
    }
    assert.strictEqual((await api('GET', '/api/app/galeria/projA', 'tokA')).json.temaProjetoEscolhido, null, 'nada recusado foi gravado');
    ok('HTTP: sem sessão = 401; outra conta, valor inválido = 400; sem o recurso = 403; nada gravado');

    r = await api('PUT', '/api/app/galeria/projA/tema', 'tokA', pedido);
    assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.json.tema, pedido);
    r = await api('GET', '/api/app/galeria/projA', 'tokA');
    assert.strictEqual(r.json.temaProjetoEscolhido.paleta, 'uva-gema');
    const chave = r.json.temaProjeto.chave;
    assert.match(chave, /^[0-9a-f]{16}$/);
    // salvar de novo o nome/login do projeto (o app faz isso) não pode apagar o tema
    await api('POST', '/api/app/galeria', 'tokA', { projetoId: 'projA', nomeProjeto: 'Novo nome', clienteUsuario: 'cli-projA' });
    assert.strictEqual((await api('GET', '/api/app/galeria/projA', 'tokA')).json.temaProjeto.fundo, 30);

    const esperado = { paleta: 'uva-gema', fundo: 30, chave };
    let info = (await api('GET', `/api/cliente/${gA.linkToken}/info-publica`)).json;
    assert.deepStrictEqual(info.temaProjeto, esperado, 'a tela de login já recebe o tema');
    const token = (await api('POST', `/api/cliente/${gA.linkToken}/login`, null, { usuario: 'cli-projA', senha: 'senha1234' })).json.token;
    const gCli = (await api('GET', `/api/cliente/${gA.linkToken}/galeria`, null, undefined, { 'x-cliente-token': token })).json;
    assert.deepStrictEqual(gCli.temaProjeto, esperado);
    assert.ok(!('temaProjetoEscolhido' in gCli) && !('aceitaTemaProjeto' in gCli), 'o cliente não recebe os campos do app');
    assert.strictEqual(gCli.coresEscritorio.destaque, '#d2764f', 'a cor da conta continua indo (a página é que dá prioridade ao tema)');
    assert.strictEqual((await api('GET', `/api/cliente/${gA2.linkToken}/info-publica`)).json.temaProjeto, null, 'outro projeto da mesma conta não muda');
    ok('HTTP: o tema vale só no projeto escolhido, chega no login e na galeria, e sobrevive a salvar o projeto');

    await api('PUT', '/api/app/galeria/projA/orcamentos/acesso', 'tokA', { usuario: 'orc-a', senha: 'senha1234' });
    const orc = (await api('GET', '/api/app/galeria/projA/orcamentos', 'tokA')).json;
    const linkOrc = (orc.orcamentos || orc).linkToken || ((orc.orcamentos || orc).acesso || {}).linkToken;
    assert.ok(linkOrc, 'link dos orçamentos: ' + JSON.stringify(orc).slice(0, 300));
    info = (await api('GET', `/api/orcamentos/${linkOrc}/info-publica`)).json;
    assert.deepStrictEqual(info.temaProjeto, esperado, 'orçamentos: mesmo tema e mesma chave (a escolha do cliente vale nas duas páginas)');
    ok('HTTP: a página de orçamentos do projeto recebe o mesmo tema');

    // sem o recurso (a conta caiu pra básica): o tema não sai pro cliente, mas fica guardado
    recursos.arqA = {};
    await api('GET', '/api/app/galeria/projA', 'tokA'); // o app abre o projeto e o servidor atualiza a cópia dos recursos
    assert.strictEqual((await api('GET', `/api/cliente/${gA.linkToken}/info-publica`)).json.temaProjeto, null);
    recursos.arqA = { ...completo };
    r = await api('GET', '/api/app/galeria/projA', 'tokA');
    assert.strictEqual(r.json.temaProjeto.paleta, 'uva-gema', 'voltou a ter o recurso: o tema continua lá');

    r = await api('PUT', '/api/app/galeria/projA/tema', 'tokA', { paleta: null });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.json.tema, null);
    assert.strictEqual((await api('GET', `/api/cliente/${gA.linkToken}/info-publica`)).json.temaProjeto, null);
    assert.strictEqual((await fetch(`${BASE}/assets/js/tema-projeto.js`)).status, 200);
    assert.ok(/tema-projeto\.js\?v=\d+/.test(await (await fetch(`${BASE}/?g=${gA.linkToken}`)).text()), 'a página pede o script com versão');
    assert.strictEqual(gBas.linkToken.length > 0, true);
    ok('HTTP: sem o recurso o tema não sai (e não se perde); "Padrão" volta ao site de antes');
    encerrar();
    console.log('\nTudo certo: tema do projeto no site do cliente.');
  } catch (e) {
    console.error(saida.slice(-1500));
    encerrar();
    console.error(e);
    process.exit(1);
  }
})();
