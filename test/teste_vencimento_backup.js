// "Baixar tudo" (só o dono, sem segredos, funciona com a conta bloqueada) e a exclusão das contas vencidas.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria');
const vencimento = require('../lib/vencimento');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-vencimento-pc-'));
const CAMINHO = galeria.caminhoPadrao(TMP).includes(TMP) ? galeria.caminhoPadrao(TMP) : path.join(TMP, 'dados.json');

function montar(arquivo) {
  for (const [projetoId, dono] of [['p1', 'arqA'], ['p2', 'arqB']]) galeria.criarOuAtualizarGaleria(arquivo, { projetoId, licencaUsuario: dono, nomeProjeto: 'Casa ' + projetoId, clienteUsuario: 'cli' + projetoId, clienteSenha: 'segredo123' });
  const e = galeria.lerEstado(arquivo);
  const g = e.galerias.find((x) => x.projetoId === 'p1');
  g.fotos = [{ id: 'f1', r2Key: 'p1/foto.webp', nomeExibicao: 'Sala', comentarios: [{ id: 'c1', texto: 'gostei' }] }];
  g.obraLink = 'a'.repeat(36);
  e.perfis = { arqA: { icone: { r2Key: 'perfis/a/icone.png' }, marca: { r2Key: null }, nomeEscritorio: 'A' } };
  e.dashboards = { arqA: { linkToken: 'x', senhaHash: 'y', sessoes: [] }, arqB: { linkToken: 'z', senhaHash: 'w', sessoes: [] } };
  galeria.salvarEstado(arquivo, e);
}

(async () => {
  const A = path.join(TMP, 'lib.json');
  montar(A);
  const b = vencimento.backupDoProjeto(galeria.lerEstado(A), 'arqA', 'p1');
  const texto = JSON.stringify(b);
  assert.ok(texto.includes('gostei') && b.arquivos.some((a) => a.chave === 'p1/foto.webp'));
  assert.ok(!/senha|linkToken|obraLink|sessoes|segredo123|\$2[aby]\$/i.test(texto), 'nenhum segredo no backup');
  assert.throws(() => vencimento.backupDoProjeto(galeria.lerEstado(A), 'arqB', 'p1'), /não encontrado/);

  const apagados = [];
  const rodar = (resposta, ligada, excluir = async (k) => { apagados.push(k); }) => vencimento.varrerVencidos({ caminho: A, consultar: async (c) => { if (resposta instanceof Error) throw resposta; return c === 'arqA' ? resposta : { encontrada: true, fase: 'em-dia' }; }, excluirArquivo: excluir, ligada });
  // dúvida nunca apaga
  for (const r of [new Error('fora do ar'), { encontrada: false, fase: 'excluir' }, { encontrada: true }, { encontrada: true, fase: 'bloqueada' }, null]) assert.deepStrictEqual(await rodar(r, true), []);
  assert.deepStrictEqual(await rodar({ encontrada: true, fase: 'excluir' }, false), [{ conta: 'arqA', simulada: true }]);
  assert.strictEqual(apagados.length, 0);
  assert.strictEqual(galeria.lerEstado(A).galerias.length, 2);
  // arquivo que falha: o cadastro fica para tentar de novo
  const falhou = await rodar({ encontrada: true, fase: 'excluir' }, true, async () => { throw new Error('R2'); });
  assert.strictEqual(falhou[0].apagada, false);
  assert.strictEqual(galeria.lerEstado(A).galerias.length, 2);
  const feito = await rodar({ encontrada: true, fase: 'excluir' }, true);
  assert.strictEqual(feito[0].apagada, true);
  const depois = galeria.lerEstado(A);
  assert.deepStrictEqual(depois.galerias.map((g) => g.projetoId), ['p2'], 'a outra conta fica intacta');
  assert.ok(apagados.includes('p1/foto.webp') && apagados.includes('perfis/a/icone.png'));
  assert.deepStrictEqual([Object.keys(depois.dashboards), Object.keys(depois.perfis || {})], [['arqB'], []]);
  console.log('OK  backup sem segredos e exclusão só com certeza');

  // HTTP real: conta bloqueada só passa quando o servidor pede "paraBackup"
  montar(CAMINHO);
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const j = JSON.parse(corpo || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const ok = j.token === 'tokA' && j.paraBackup === true;
      res.end(JSON.stringify(ok ? { valida: true, usuario: 'arqA' } : { valida: false, motivo: 'bloqueada' }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(TMP, 'armaz'), LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` } });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    for (let i = 0; !/rodando na porta/.test(saida); i++) { if (i > 150) throw new Error('não subiu: ' + saida); await new Promise((r) => setTimeout(r, 100)); }
    const api = async (rota, token) => { const r = await fetch(`http://127.0.0.1:${porta}${rota}`, { headers: token ? { 'x-sessao-token': token } : {} }); return { status: r.status, json: await r.json().catch(() => null) }; };
    assert.strictEqual((await api('/api/app/backup')).status, 401);
    assert.strictEqual((await api('/api/app/galerias', 'tokA')).status, 401, 'o resto continua bloqueado');
    assert.deepStrictEqual((await api('/api/app/backup', 'tokA')).json.projetos, [{ projetoId: 'p1', nomeProjeto: 'Casa p1' }]);
    const p = await api('/api/app/backup/p1', 'tokA');
    assert.strictEqual(p.status, 200);
    assert.ok(p.json.arquivos[0].url);
    assert.strictEqual((await api('/api/app/backup/p2', 'tokA')).status, 404, 'projeto de outra conta');
    console.log('OK  rotas do backup');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
