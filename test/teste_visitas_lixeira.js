// Lixeira das visitas e atas pelo dashboard: lógica da lixeira e ligações das rotas/página.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const acomp = require('../lib/acompanhamento');

(async () => {
  const caminho = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lix-')), 'dados.json');
  galeria.salvarEstado(caminho, { galerias: [{ projetoId: 'p1', licencaUsuario: 'arqA', nomeProjeto: 'CASA', fotos: [], categorias: [] }] });
  const r = acomp.criarRegistro(caminho, 'p1', { chave: 'chave-um-12345', data: '2026-12-07' }, 'arqA');
  acomp.registrarFoto(caminho, 'p1', r.id, { fotoId: 'ft_12345678', r2Key: 'acompanhamento/x/a.jpg', nome: 'a.jpg', bytes: 10, sha1: 's' }, 'arqA');

  assert.throws(() => acomp.paraLixeira(caminho, 'p1', r.id, 'arqB', 'app'), 'outra conta não exclui');
  acomp.paraLixeira(caminho, 'p1', r.id, 'arqA', 'celular');
  acomp.paraLixeira(caminho, 'p1', r.id, 'arqA', 'celular'); // repetido não dá erro
  assert.strictEqual(acomp.listarDoProjeto(caminho, 'p1', 'arqA').length, 0);
  assert.strictEqual(acomp.listarLixeira(caminho, 'p1', 'arqA')[0].origem, 'celular');
  assert.ok(galeria.chavesDoProjeto(caminho, 'p1', 'arqA').chaves.includes('acompanhamento/x/a.jpg'), 'excluir o projeto leva a lixeira');

  acomp.restaurarDaLixeira(caminho, 'p1', r.id, 'arqA');
  assert.strictEqual(acomp.listarDoProjeto(caminho, 'p1', 'arqA')[0].nFotos, 1, 'volta com as fotos');

  const apagadas = [];
  acomp.paraLixeira(caminho, 'p1', r.id, 'arqA', 'app');
  assert.strictEqual(await acomp.limparVencidas(caminho, async (k) => apagadas.push(k), Date.now() + 29 * 86400000), 0);
  assert.strictEqual(await acomp.limparVencidas(caminho, async (k) => apagadas.push(k), Date.now() + 31 * 86400000), 1);
  assert.deepStrictEqual(apagadas, ['acompanhamento/x/a.jpg']);
  assert.strictEqual(acomp.listarLixeira(caminho, 'p1', 'arqA').length, 0);

  const ler = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const servidor = ler('server.js');
  assert.ok(/acompanhamentoLixeira, obraLink/.test(servidor), 'o cliente nunca recebe a lixeira');
  assert.ok(servidor.includes("'/api/dashboard/:linkDash/projetos/:projetoId/reunioes', exigirSessaoDashboard"), 'atas só com a sessão do dashboard');
  assert.ok(servidor.includes('app.delete(`${P}/registros/:registroId`'), 'o celular pode excluir');
  assert.ok(ler('public/assets/js/acompanhamento.js').includes('renderia_dash_token_'));
  console.log('OK teste_visitas_lixeira');
})().catch((e) => { console.error(e); process.exit(1); });
