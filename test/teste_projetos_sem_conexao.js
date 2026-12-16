// TAREFAS do RENDERIA 3.0: a tela trava quando a internet cai e destrava sozinha (public/projetos/conexao.js).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { novo } = require('./utilitarios_tela_projetos');

const ok = (m) => console.log('OK  ' + m);
const PASTA = path.join(__dirname, '..', 'public', 'projetos');
const ler = (f) => fs.readFileSync(path.join(PASTA, f), 'utf8');
const T = (sid) => `P.tarefas.find((t) => t.sid === '${sid}')`;

(async () => {
  // ---------- as listas do que é livre ----------
  {
    const html = ler('index.html');
    assert.ok(html.indexOf('/projetos/conexao.js') > 0 && html.indexOf('/projetos/conexao.js') < html.indexOf('/projetos/ordem.js'), 'quem trava precisa escutar antes de todos');
    const w = novo(), A = await w.abrir(w.tkA);
    const livres = JSON.parse(A.ev('JSON.stringify([...VER_BOTOES])')), campos = JSON.parse(A.ev('JSON.stringify([...VER_CAMPOS])'));
    const tela = ler('tela.js');
    for (const b of livres) assert.ok(tela.includes(`'${b}'`), `${b} existe na tela`);
    const mudam = ['add', 'addItem', 'addItemC', 'apagar', 'comentar', 'concluir', 'dataMae', 'desprogramar', 'irPara', 'abrirProj', 'lerTudo', 'maeTirar', 'outra', 'quem', 'quemAuto', 'relogio', 'restaurar', 'sim', 'stMenu', 'stPor', 'tirarComent', 'tirarData', 'tirarDep', 'tirarItem', 'voltarPrazo'];
    for (const b of mudam) { assert.ok(tela.includes(`'${b}'`), b); assert.ok(!livres.includes(b), `${b} muda alguma coisa`); }
    for (const c of ['feita', 'ini', 'fim', 'dur', 'nomeT', 'item', 'itemC', 'inicio', 'apos', 'participa', 'respProj']) assert.ok(!campos.includes(c), c);
    ok('só o que mostra fica livre; o resto trava');
  }

  // ---------- cai, trava, volta, destrava ----------
  {
    const w = novo(), A = await w.abrir(w.tkA), B = await w.abrir(w.tkB);
    assert.strictEqual(A.ev('SEM_CONEXAO'), false);
    A.red.fora = true; A.rel.agora += 13000; await A.intervalo(5000); await A.espera(60);
    assert.strictEqual(A.ev('SEM_CONEXAO'), true, 'percebe sozinha, sem ninguém clicar');
    assert.strictEqual(A.ev('TELA'), 'projeto'); assert.ok(A.ev('!!P'), 'o projeto continua na tela');
    for (const a of ['tarefas', 'painel', 'pessoas', 'minhas']) A.ev(`aba = '${a}'; desenhar()`);
    B.ev(`${T('t0_0')}.nome = 'da Bia'`); await B.ev('gravar()');
    A.red.fora = false; await A.intervalo(5000); await A.espera(60); await A.espera(200);
    assert.strictEqual(A.ev('SEM_CONEXAO'), false);
    assert.strictEqual(A.ev(`${T('t0_0')}.nome`), 'da Bia', 'ao voltar, já traz o que a outra mudou');
    ok('a queda é percebida sozinha, o projeto continua à vista, e a volta destrava e atualiza');
  }

  // ---------- o que estava sendo salvo na hora da queda ----------
  {
    const w = novo(), A = await w.abrir(w.tkA);
    A.red.fora = true; A.ev(`${T('t1_0')}.nome = 'no último instante'; desenhar()`); await A.espera(250);
    assert.strictEqual(A.ev('SEM_CONEXAO'), true, 'a gravação que falha também avisa');
    A.red.fora = false; await A.intervalo(5000); await A.espera(60); await A.espera(250);
    assert.strictEqual(w.doc().tarefas.find((t) => t.id === 't1_0').nome, 'no último instante');
    assert.strictEqual(A.ev('temMudanca()'), false);
    ok('a mudança feita no instante da queda é salva quando a internet volta');
  }

  // ---------- comentário com @ visto sem conexão ----------
  {
    const w = novo(), A = await w.abrir(w.tkA);
    A.ev(`comentar(${T('t0_0')}, '@Bia veja', [], EU, new Date(), [], '')`); await A.ev('gravar()');
    const B = await w.abrir(w.tkB); B.red.fora = true; await B.ev('sondar()');
    B.ev(`aberta = ${T('t0_0')}.id; desenhar()`);
    assert.strictEqual(B.ev('temMudanca()'), false, 'só olhar não deixa nada pendente');
    B.red.fora = false; await B.ev('sondar()'); await B.espera(300);
    assert.strictEqual(w.doc().tarefas.find((t) => t.id === 't0_0').comentarios[0].lidoPor.length, 1, 'conta como lido quando volta');
    ok('abrir uma tarefa sem conexão não deixa nada por salvar');
  }

  // ---------- abrir sem internet, e "Minhas tarefas" ----------
  {
    const w = novo(), A = await w.abrir(w.tkA, undefined, '');
    assert.strictEqual(A.ev('TELA'), 'minhas');
    A.red.fora = true; await A.ev('mexerDaLista(PROJETOS[0].sid, PROJETOS[0].tarefas[0].id, () => {})');
    assert.deepStrictEqual([A.ev('TELA'), A.ev('SEM_CONEXAO'), A.ev('PROJETOS.length')], ['minhas', true, 1], 'a lista não some');
    await A.ev('rkAtualizar()'); assert.strictEqual(A.ev('TELA'), 'minhas');
    A.red.fora = false; await A.ev('sondar()'); await A.espera(150); assert.strictEqual(A.ev('TELA'), 'minhas');
    A.red.fora = true; await A.ev('abrirMinhas()');
    assert.deepStrictEqual([A.ev('TELA'), A.ev('AVISO.titulo')], ['aviso', 'Sem conexão']);
    A.red.fora = false; await A.intervalo(5000); await A.espera(60); await A.espera(200);
    assert.strictEqual(A.ev('TELA'), 'minhas', 'abre sozinha quando volta');
    ok('em "Minhas tarefas" a lista continua à vista, e o que abriu sem internet abre sozinho depois');
  }

  // ---------- internet lenta não é queda ----------
  {
    const w = novo(), A = await w.abrir(w.tkA);
    A.ev("fetch = () => Promise.reject(new Error('demorou')); AbortController = class { constructor() { this.signal = { aborted: true }; } abort() {} }");
    await A.ev('sondar()'); assert.strictEqual(A.ev('SEM_CONEXAO'), false);
    await A.ev('sondar()'); assert.strictEqual(A.ev('SEM_CONEXAO'), true);
    ok('uma demora só não trava; duas seguidas, sim');
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
