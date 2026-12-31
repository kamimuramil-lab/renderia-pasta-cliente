// As versões do programa (lib/programa.js): só pedido assinado publica e libera, a versão nova nasce só para quem testa, e "liberar" leva a todos.
const assert = require('assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const par = () => crypto.generateKeyPairSync('ed25519');
const { publicKey, privateKey } = par(), falsa = par().privateKey;
process.env.PROGRAMA_CHAVE_PUBLICA = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const { montarMundo } = require('./utilitarios_mundo');
const programa = require('../lib/programa');

const assinar = (d, chave = privateKey) => { const texto = JSON.stringify(d); return { texto, assinatura: crypto.sign(null, Buffer.from(texto), chave).toString('base64') }; };
let pedidos = 0, relogio = Date.now() - 60000;
const pedido = (acao, resto = {}, chave) => assinar({ tipo: 'pedido', acao, quando: ++relogio, ...resto }, chave);
const exe = (n) => Buffer.alloc(3000 + n, n);
const versao = (v, buf, chave) => assinar({ tipo: 'versao', versao: v, tamanho: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), novidades: ['Coisa nova'] }, chave);

(async () => {
  assert.strictEqual(programa.comparar('3.8.10', '3.8.9'), 1);
  assert.strictEqual(programa.comparar('4.0.0', '3.99.99'), 1);
  assert.strictEqual(programa.comparar('3.8.2', '3.8.2'), 0);
  assert.strictEqual(programa.comparar('3.8.2', ''), 1);
  assert.strictEqual(programa.comparar('', '3.8.2'), -1);

  const m = await montarMundo();
  try {
    const mandar = async (corpo) => { const r = await fetch(m.BASE + '/api/programa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.' + (++pedidos % 9) }, body: JSON.stringify(corpo) }); return { status: r.status, ...(await r.json()) }; };
    const pergunta = async (token) => { const r = await fetch(m.BASE + '/api/app/programa/versao', { headers: token ? { 'x-sessao-token': token } : {} }); return { status: r.status, ...(await r.json()) }; };
    const qual = async (token) => { const r = await pergunta(token); assert.strictEqual(r.status, 200); return r.versao && JSON.parse(r.versao.texto).versao; };
    const publicar = async (v, n) => {
      const buf = exe(n), r = await mandar(pedido('enviar', { versao: versao(v, buf) }));
      assert.strictEqual(r.status, 200, JSON.stringify(r));
      assert.ok((await fetch(m.BASE + r.url, { method: 'PUT', body: buf })).ok);
      const c = await mandar(pedido('conferir', { versao: v }));
      assert.ok(Buffer.from(await (await fetch(m.BASE + c.url)).arrayBuffer()).equals(buf));
      return mandar(pedido('testar', { versao: v, contas: ['ARQA'] }));
    };

    // sem nada publicado, e sem sessão
    assert.strictEqual(await qual('tokA'), null);
    assert.strictEqual((await pergunta('')).status, 401);

    // sem assinatura, com a chave de outra pessoa, mexido depois de assinar, vencido ou repetido: nada acontece
    assert.strictEqual((await mandar({})).status, 403);
    assert.strictEqual((await mandar(pedido('ver', {}, falsa))).status, 403);
    const mexido = pedido('ver'); mexido.texto = mexido.texto.replace('ver', 'liberar');
    assert.strictEqual((await mandar(mexido)).status, 403);
    assert.strictEqual((await mandar(assinar({ tipo: 'pedido', acao: 'ver', quando: Date.now() - 3600e3 }))).status, 403);
    const uma = pedido('ver');
    assert.strictEqual((await mandar(uma)).status, 200);
    assert.strictEqual((await mandar(uma)).status, 403, 'o mesmo pedido não vale duas vezes');
    // a assinatura de uma versão não serve de pedido, e versão assinada por outro não entra
    assert.strictEqual((await mandar(versao('9.9.9', exe(1)))).status, 403);
    assert.strictEqual((await mandar(pedido('enviar', { versao: versao('3.8.3', exe(1), falsa) }))).status, 400);

    // enviada e não testada: ninguém recebe; arquivo incompleto não passa
    const r0 = await mandar(pedido('enviar', { versao: versao('3.8.3', exe(3)) }));
    await fetch(m.BASE + r0.url, { method: 'PUT', body: exe(3).subarray(0, 100) });
    assert.strictEqual((await mandar(pedido('testar', { versao: '3.8.3', contas: ['arqA'] }))).status, 409);
    assert.strictEqual((await mandar(pedido('liberar', { versao: '3.8.3' }))).status, 409, 'não libera o que não passou pelo teste');
    assert.strictEqual(await qual('tokA'), null);

    // em teste: só a conta de teste
    assert.strictEqual((await publicar('3.8.3', 3)).status, 200);
    assert.strictEqual(await qual('tokA'), '3.8.3');
    assert.strictEqual(await qual('tokB'), null, 'quem não testa não recebe');
    // liberada: todos
    assert.strictEqual((await mandar(pedido('liberar', { versao: '3.8.3' }))).todos, '3.8.3');
    assert.strictEqual(await qual('tokB'), '3.8.3');

    // a próxima em teste não muda nada para os outros
    await publicar('3.8.4', 4);
    assert.strictEqual(await qual('tokA'), '3.8.4');
    assert.strictEqual(await qual('tokB'), '3.8.3');
    assert.strictEqual((await mandar(pedido('enviar', { versao: versao('3.8.4', exe(9)) }))).status, 409, 'número repetido');
    assert.strictEqual((await mandar(pedido('enviar', { versao: versao('3.8.1', exe(9)) }))).status, 409, 'número menor');
    // deu ruim: sai do teste e a conta de teste volta a ver a de todos; o mesmo número pode ser enviado de novo
    await mandar(pedido('retirar', { versao: '3.8.4' }));
    assert.strictEqual(await qual('tokA'), '3.8.3');
    assert.strictEqual((await mandar(pedido('testar', { versao: '3.8.4', contas: ['arqA'] }))).status, 409, 'o arquivo da retirada não existe mais');
    await publicar('3.8.4', 44); await mandar(pedido('liberar', { versao: '3.8.4' }));
    await publicar('3.8.10', 10); const fim = await mandar(pedido('liberar', { versao: '3.8.10' }));
    assert.strictEqual(await qual('tokB'), '3.8.10');
    assert.deepStrictEqual(fim.versoes.map((v) => v.versao), ['3.8.4', '3.8.10'], 'fica a atual e a anterior');
    assert.strictEqual(fs.readdirSync(path.join(m.DIR, 'arm', 'programa')).length, 2, 'os arquivos antigos saem do armazenamento');
    // retirada depois de liberada: volta a anterior
    assert.strictEqual((await mandar(pedido('retirar', { versao: '3.8.10' }))).todos, '3.8.4');
    assert.strictEqual(await qual('tokB'), '3.8.4');
    console.log('teste_programa_versoes: ok');
  } finally { await m.fechar(); }
})().catch((e) => { console.error(e); process.exit(1); });
