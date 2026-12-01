// O SINO do arquiteto: avisos do que o cliente fez. A regra principal conferida aqui é a do Rodrigo: NENHUM comentário já feito
// pode ser apagado ou alterado -- antes e depois de cada operação os comentários são comparados um a um.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria.js');
const orcLib = require('../lib/orcamentos.js');
const avisosLib = require('../lib/avisos.js');
const ok = (m) => console.log('OK -', m);

// Todos os comentários gravados, sem o campo "lido" (a única coisa que o sino pode mudar).
function retrato(caminho) {
  const bruto = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  const saida = new Map();
  bruto.galerias.forEach((g) => {
    (g.fotos || []).forEach((f) => (f.comentarios || []).forEach((c) => { const { lido, ...resto } = c; saida.set(`${g.projetoId}/foto/${f.id}/${c.id}`, JSON.stringify(resto)); }));
    ((g.orcamentos || {}).itens || []).forEach((i) => (i.comentarios || []).forEach((c) => { const { lido, ...resto } = c; saida.set(`${g.projetoId}/orc/${i.id}/${c.id}`, JSON.stringify(resto)); }));
  });
  return saida;
}
function nadaPerdido(antes, caminho, onde) {
  const depois = retrato(caminho);
  for (const [chave, valor] of antes) assert.strictEqual(depois.get(chave), valor, `${onde}: o comentário ${chave} sumiu ou mudou`);
  return depois;
}

const LONGO = 'Olha esse produto https://www.lojaexemplo.com.br/produto/poltrona-giratoria-boucle-off-white?utm_source=' + 'x'.repeat(300) + ' o que acha?';

// ---------- 1) dados de ANTES do sino ----------
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-sino-'));
const ARQ = path.join(TMP, 'dados-galerias.json');
const antigo = {
  galerias: [{
    projetoId: 'velho', licencaUsuario: 'arqA', linkToken: 'a'.repeat(32), nomeProjeto: 'Projeto antigo', temComentarioNaoLido: true, categorias: [], sessoesClienteAtivas: [],
    fotos: [{
      id: 'f1', nomeExibicao: 'Sala 01', r2Key: 'x/f1.webp', aprovada: true, comentarios: [
        { id: 'com_1', texto: 'comentário já lido', desenhoR2Key: null, criadoEm: '2026-11-01T10:00:00.000Z', lido: true },
        { id: 'com_2', texto: LONGO, desenhoR2Key: null, criadoEm: '2026-11-20T10:00:00.000Z', lido: false },
        { id: 'com_3', texto: null, desenhoR2Key: 'x/comentarios/d.png', criadoEm: '2026-11-21T10:00:00.000Z', lido: false }
      ]
    }],
    orcamentos: {
      acesso: null, temNovidadeNaoLida: true,
      itens: [{ id: 'orc_1', item: 'Marcenaria', status: 'evf', comentarios: [
        { id: 'com_o1', autor: 'arquiteto', texto: 'segue o orçamento', criadoEm: '2026-11-19T09:00:00.000Z', lido: true },
        { id: 'com_o2', autor: 'cliente', texto: 'pode fazer em carvalho?', criadoEm: '2026-11-22T09:00:00.000Z', lido: false }
      ] }],
      notificacoes: [
        { id: 'not_velha', tipo: 'status', itemId: 'orc_1', de: 'a_fazer', para: 'evf', quando: '2026-11-10T09:00:00.000Z', lida: true },
        { id: 'not_com', tipo: 'comentario', itemId: 'orc_1', texto: 'pode fazer em carvalho?', quando: '2026-11-22T09:00:00.400Z', lida: false }
      ]
    }
  }]
};
fs.writeFileSync(ARQ, JSON.stringify(antigo, null, 2));
const original = retrato(ARQ);
assert.strictEqual(original.size, 5);

let r = galeria.lerAvisos(ARQ, 'velho', 'arqA');
assert.deepStrictEqual(r.avisos.map((a) => [a.tipo, a.comentarioId]), [['orc_comentario', 'com_o2'], ['foto_comentario', 'com_3'], ['foto_comentario', 'com_2']], 'só o que não foi lido, mais novo primeiro');
assert.strictEqual(r.naoLidos, 3);
assert.strictEqual(r.avisos[2].texto, LONGO, 'texto inteiro, lido da origem');
assert.strictEqual(r.avisos[1].temDesenho, true);
assert.deepStrictEqual(galeria.lerAvisos(ARQ, 'velho', 'arqA').avisos.map((a) => a.id), r.avisos.map((a) => a.id), 'ids estáveis antes de gravar');
assert.deepStrictEqual(galeria.resumoDeAvisos(ARQ, 'arqA'), { velho: 3 });
assert.deepStrictEqual(galeria.resumoDeAvisos(ARQ, 'outra'), {});
assert.ok(!fs.readFileSync(ARQ, 'utf8').includes('"avisos"'), 'ler não grava nada');
ok('dados antigos: o sino nasce só com o que não foi lido; ler não grava');

// programa antigo abre a Pasta do Cliente (marca tudo como lido): o sino novo continua aceso
const copia = path.join(TMP, 'copia.json'); fs.copyFileSync(ARQ, copia);
galeria.marcarComentariosLidos(copia, 'velho', 'arqA');
orcLib.marcarNovidadesLidas(copia, 'velho', 'arqA');
assert.strictEqual(galeria.lerAvisos(copia, 'velho', 'arqA').naoLidos, 3);
nadaPerdido(original, copia, 'programa antigo');
ok('programa antigo marcando como lido não esvazia o sino nem mexe nos comentários');

assert.throws(() => galeria.lerAvisos(ARQ, 'velho', 'outra'), /não pertence/);
assert.throws(() => galeria.marcarAvisosLidos(ARQ, 'velho', 'outra', { ids: ['x'] }), /não pertence/);
assert.throws(() => galeria.limparAvisos(ARQ, 'velho', 'outra', { ids: ['x'] }), /não pertence/);
assert.throws(() => galeria.marcarAvisosLidos(ARQ, 'velho', 'arqA', {}), /Informe/);
assert.throws(() => galeria.limparAvisos(ARQ, 'velho', 'arqA', { ids: [] }), /Informe/);

r = galeria.marcarAvisosLidos(ARQ, 'velho', 'arqA', { ids: [r.avisos[2].id] });
assert.strictEqual(r.naoLidos, 2); assert.strictEqual(r.avisos.length, 3, 'lido continua na lista');
let g = galeria.buscarGaleriaPorProjeto(ARQ, 'velho');
assert.deepStrictEqual(g.fotos[0].comentarios.map((c) => c.lido), [true, true, false], 'o selo NOVO daquele comentário acompanha');
assert.strictEqual(g.temComentarioNaoLido, true, 'ainda há um sem ler');
nadaPerdido(original, ARQ, 'marcar um como lido');

r = galeria.marcarAvisosLidos(ARQ, 'velho', 'arqA', { comentarioIds: ['com_3', 'com_o2'] }); // botão "Marcar como lidas" da janela de mensagens
assert.strictEqual(r.naoLidos, 0);
g = galeria.buscarGaleriaPorProjeto(ARQ, 'velho');
assert.strictEqual(g.temComentarioNaoLido, false); assert.strictEqual(g.orcamentos.temNovidadeNaoLida, false);
assert.ok(g.orcamentos.notificacoes.every((n) => n.lida));
assert.strictEqual(g.orcamentos.notificacoes.length, 2, 'o histórico de novidades continua inteiro');
nadaPerdido(original, ARQ, 'marcar pela janela de mensagens');

r = galeria.limparAvisos(ARQ, 'velho', 'arqA', { ids: r.avisos.map((a) => a.id) });
assert.deepStrictEqual([r.avisos.length, r.naoLidos], [0, 0]);
g = galeria.buscarGaleriaPorProjeto(ARQ, 'velho');
assert.strictEqual(g.fotos[0].comentarios.length, 3); assert.strictEqual(g.fotos[0].aprovada, true); assert.strictEqual(g.orcamentos.itens[0].comentarios.length, 2);
nadaPerdido(original, ARQ, 'limpar tudo');
assert.strictEqual(galeria.lerAvisos(ARQ, 'velho', 'arqA').avisos.length, 0, 'o que foi limpo não volta a ser semeado');
ok('marcar como lido e LIMPAR: os 5 comentários continuam idênticos (texto, desenho, data); a aprovação continua');

// limite da lista: sai o aviso lido mais antigo, nunca um comentário
const cheio = { fotos: [{ id: 'f', comentarios: [] }], avisos: [] };
for (let i = 0; i < avisosLib.LIMITE_AVISOS_POR_PROJETO + 5; i++) {
  cheio.fotos[0].comentarios.push({ id: 'c' + i, texto: 't' + i, lido: false });
  avisosLib.registrar(cheio, { tipo: 'foto_comentario', fotoId: 'f', comentarioId: 'c' + i });
}
assert.strictEqual(cheio.avisos.length, avisosLib.LIMITE_AVISOS_POR_PROJETO);
assert.strictEqual(cheio.fotos[0].comentarios.length, avisosLib.LIMITE_AVISOS_POR_PROJETO + 5);
ok('lista cheia corta só aviso antigo; os comentários ficam todos');

// ---------- 2) servidor de verdade ----------
function portaLivre() {
  return new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
}
(async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-sino-http-'));
  // o servidor sobe já com um projeto antigo gravado (migração de verdade)
  fs.writeFileSync(path.join(DIR, 'dados-galerias.json'), JSON.stringify(antigo, null, 2));
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'arqA', tokB: 'arqB' }[token];
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 50, recursos: { paginaProjeto: true, orcamentos: true } } : { valida: false, motivo: 'Sessão inválida.' }));
    });
  });
  await new Promise((res) => licenca.listen(0, '127.0.0.1', res));
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: DIR, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(DIR, 'armazenamento'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` });
  delete env.RENDERIA_SEGREDO_SERVIDORES;
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env });
  let log = ''; filho.stdout.on('data', (d) => { log += d; }); filho.stderr.on('data', (d) => { log += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(log)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + log)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const dados = path.join(DIR, 'dados-galerias.json');
    const api = async (metodo, caminho, token, corpo, cabecalhos) => {
      const opcoes = { method: metodo, headers: { ...(cabecalhos || {}) } };
      if (token) opcoes.headers['x-sessao-token'] = token;
      if (corpo !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
      const resp = await fetch(BASE + caminho, opcoes); let json = null; try { json = await resp.json(); } catch (e) { /* sem corpo */ }
      return { status: resp.status, json };
    };
    const sino = async () => (await api('GET', '/api/app/galeria/velho/avisos', 'tokA')).json;
    let guardado = retrato(dados);
    assert.strictEqual((await sino()).naoLidos, 3);
    assert.deepStrictEqual((await api('GET', '/api/app/avisos', 'tokA')).json.projetos, { velho: 3 });
    assert.deepStrictEqual((await api('GET', '/api/app/avisos', 'tokB')).json.projetos, {}, 'outra conta não vê nada');
    assert.strictEqual((await api('GET', '/api/app/avisos', null)).status, 401);
    assert.strictEqual((await api('GET', '/api/app/galeria/velho/avisos', 'tokB')).status, 400);
    assert.strictEqual((await api('POST', '/api/app/galeria/velho/avisos/limpar', 'tokB', { ids: ['x'] })).status, 400);
    assert.strictEqual((await api('GET', '/api/app/galeria/nao-existe/avisos', 'tokA')).status, 404);
    ok('HTTP: resumo numa chamada só; sem sessão = 401; outra conta não lê nem limpa');

    // o cliente comenta, aprova, desfaz, aprova de novo (foto) e comenta/muda status (orçamento)
    await api('POST', '/api/app/galeria', 'tokA', { projetoId: 'velho', clienteUsuario: 'cli', clienteSenha: 'senha1234' });
    const acesso = (await api('PUT', '/api/app/galeria/velho/orcamentos/acesso', 'tokA', { usuario: 'orc', exigirLogin: false }));
    const tokCli = (await api('POST', `/api/cliente/${'a'.repeat(32)}/login`, null, { usuario: 'cli', senha: 'senha1234' })).json.token;
    const cli = (m, c, corpo) => api(m, `/api/cliente/${'a'.repeat(32)}${c}`, null, corpo, { 'x-cliente-token': tokCli });
    assert.strictEqual((await cli('POST', '/fotos/f1/comentar', { texto: 'novo comentário pelo site' })).status, 200);
    guardado = nadaPerdido(guardado, dados, 'comentário novo');
    assert.strictEqual(guardado.size, 6);
    let s = await sino();
    assert.deepStrictEqual([s.naoLidos, s.avisos[0].tipo, s.avisos[0].texto, s.avisos[0].titulo], [4, 'foto_comentario', 'novo comentário pelo site', 'Sala 01']);

    await cli('POST', '/fotos/f1/aprovar', { aprovada: true }); // já estava aprovada: não avisa
    assert.strictEqual((await sino()).naoLidos, 4);
    await cli('POST', '/fotos/f1/aprovar', { aprovada: false });
    await cli('POST', '/fotos/f1/aprovar', { aprovada: true });
    s = await sino();
    assert.deepStrictEqual([s.naoLidos, s.avisos[0].tipo, s.avisos.filter((a) => /foto_(des)?aprovada/.test(a.tipo)).length], [5, 'foto_aprovada', 1], 'vai e volta = um aviso só');

    const galCli = (await cli('GET', '/galeria')).json;
    assert.ok(galCli.fotos && !('avisos' in galCli), 'o cliente nunca recebe o sino');
    const doApp = (await api('GET', '/api/app/galeria/velho', 'tokA')).json;
    assert.strictEqual(doApp.aceitaAvisos, true); assert.ok(!('avisos' in doApp));
    assert.strictEqual(doApp.fotos[0].comentarios.length, 4, 'o app continua recebendo todos os comentários');

    assert.ok(acesso.status === 200, 'acesso aos orçamentos: ' + JSON.stringify(acesso.json));
    const orcLink = JSON.parse(fs.readFileSync(dados, 'utf8')).galerias[0].orcamentos.acesso.linkToken;
    r = await api('POST', `/api/orcamentos/${orcLink}/itens/orc_1/comentarios`, null, { texto: 'e o prazo?' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    r = await api('PUT', `/api/orcamentos/${orcLink}/itens/orc_1/status`, null, { status: 'fechado' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    s = await sino();
    assert.ok(s.avisos.some((a) => a.tipo === 'orc_comentario' && a.texto === 'e o prazo?' && a.titulo === 'Marcenaria'));
    assert.ok(s.avisos.some((a) => a.tipo === 'orc_status' && a.para === 'fechado'));
    guardado = nadaPerdido(guardado, dados, 'ações nos orçamentos');
    ok('ações do cliente viram aviso (comentário, aprovação sem repetir, orçamento); o sino não vai pro cliente');

    r = await api('POST', '/api/app/galeria/velho/avisos/ler', 'tokA', { ids: s.avisos.map((a) => a.id) });
    assert.deepStrictEqual([r.status, r.json.naoLidos, r.json.avisos.length], [200, 0, s.avisos.length]);
    guardado = nadaPerdido(guardado, dados, 'marcar todos');
    assert.strictEqual((await api('GET', '/api/app/status/velho', 'tokA')).json.temComentarioNaoLido, false, 'o selo do programa antigo apaga junto');
    r = await api('POST', '/api/app/galeria/velho/avisos/limpar', 'tokA', { ids: s.avisos.map((a) => a.id) });
    assert.deepStrictEqual([r.status, r.json.avisos.length], [200, 0]);
    const final = nadaPerdido(guardado, dados, 'limpar tudo');
    assert.strictEqual(final.size, guardado.size);
    assert.deepStrictEqual((await api('GET', '/api/app/avisos', 'tokA')).json.projetos, {});
    for (const [chave, valor] of original) assert.strictEqual(final.get(chave), valor, 'comentário original intacto: ' + chave);
    ok(`HTTP: depois de tudo, os ${final.size} comentários continuam gravados e os 5 originais estão idênticos`);
    console.log('\nTudo certo: sino do arquiteto.');
  } finally { try { filho.kill(); } catch (e) { /* já foi */ } licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
