// O limite de tentativas é por endereço (projeto) e aparelho, com teto por endereço: um usuário não bloqueia os outros.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORTA = 4400 + Math.floor(Math.random() * 400);
const entrar = (link, ip) => fetch(`http://127.0.0.1:${PORTA}/api/cliente/${link}/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ usuario: 'x', senha: 'y' })
}).then((r) => r.status);

(async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-limite-'));
  const servidor = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), stdio: 'pipe',
    env: Object.assign({}, process.env, { PORT: String(PORTA), DADOS_DIR: pasta, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: pasta, LICENCA_SERVIDOR_URL: 'http://127.0.0.1:1' })
  });
  try {
    await new Promise((r) => setTimeout(r, 1500));
    let s;
    for (let i = 0; i < 21; i++) s = await entrar('projetoAAAAAA', '1.1.1.1');
    assert.strictEqual(s, 429);
    assert.notStrictEqual(await entrar('projetoAAAAAA', '2.2.2.2'), 429, 'outro aparelho não é atingido');
    assert.notStrictEqual(await entrar('projetoBBBBBB', '1.1.1.1'), 429, 'outro projeto não é atingido');
    for (let i = 0; i < 60; i++) s = await entrar('projetoCCCCCC', `9.9.${i}.1`);
    assert.notStrictEqual(s, 429);
    assert.strictEqual(await entrar('projetoCCCCCC', '8.8.8.8'), 429, 'teto por endereço vale mesmo trocando de IP');
    console.log('OK teste_limite_de_login');
  } finally { servidor.kill(); setTimeout(() => fs.rmSync(pasta, { recursive: true, force: true }), 200); }
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
