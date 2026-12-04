// OBRA (painel do engenheiro): link sem senha, relatórios numerados (o número nunca se repete), enviar/corrigir, salvar nunca apaga foto,
// lista de controle (status, prazo/atrasado, checklist, capa, comentários), LIXEIRA (excluir manda pra lá, restaurar, esvaziar, 30 dias),
// posse, plano (sem a obra = 403), privacidade (o cliente nunca vê), exclusão do projeto e o PDF (mesmo arquivo no app).
// HTTP real: sobe o server.js em porta livre com armazenamento local.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const galeria = require('../lib/galeria');
const obraLib = require('../lib/obra');
const Pdf = require('../public/assets/js/obra-relatorio-pdf.js');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'obra-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);
const jpeg = (n, tam = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(tam, n)]);
const arquivos = () => { const saida = []; const andar = (d) => { if (fs.existsSync(d)) fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? andar(path.join(d, e.name)) : saida.push(path.join(d, e.name)))); }; andar(path.join(ARM, 'obra')); andar(path.join(ARM, 'obra-controle')); return saida; };

(async () => {
  // ---------- PDF (puro) ----------
  {
    const rel = { numero: 7, data: '2026-12-03', hora: '14:30', clima: 'chuva', enviado: true, enviadoEm: '2026-12-03T17:40:00Z', corrigidoEm: null,
      blocos: [{ id: 'b1', tipo: 'texto', texto: 'Alvenaria <b>ok</b>' }, { id: 'f1', tipo: 'foto' }, { id: 'b2', tipo: 'texto', texto: '' }, { id: 'f2', tipo: 'foto' }] };
    const m = Pdf.montar({ nomeProjeto: 'CASA', nomeEscritorio: 'Escritório', cliente: { nome: 'Ana', endereco: '' }, relatorio: rel, fotos: { f1: 'data:image/jpeg;base64,AAAA', f2: 'javascript:alert(1)' } });
    assert.ok(m.html.includes('Nº 007') && m.html.includes('Chuvoso') && m.html.includes('14:30') && m.html.includes('Ana'));
    assert.ok(!m.html.includes('<b>ok</b>') && m.html.includes('&lt;b&gt;ok'), 'texto escapado');
    assert.ok(!m.html.includes('javascript:'), 'endereço perigoso não entra');
    assert.ok(!m.html.includes('Endereço'), 'campo vazio não aparece');
    assert.strictEqual(m.fotos, 1);
    const soFotos = Pdf.montar({ relatorio: { numero: 1, data: '2026-12-03', blocos: [{ id: 'b', tipo: 'texto', texto: '  ' }, { id: 'f', tipo: 'foto' }] }, fotos: { f: 'https://x.y/z.jpg' } });
    assert.ok(soFotos.html.includes('Registro fotográfico') && !soFotos.html.includes('Registros da visita'), 'só fotos: mantém a diagramação, sem seção de texto');
    assert.ok(!soFotos.html.includes('Situação'), 'rascunho não diz "enviado"');
    const app = path.join(__dirname, '..', '..', 'skp-to-360-ia', 'lib', 'obra-relatorio-pdf.js');
    if (fs.existsSync(app)) { assert.strictEqual(fs.readFileSync(app, 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'js', 'obra-relatorio-pdf.js'), 'utf8'), 'cópia do app idêntica'); ok('PDF: cópia do app idêntica'); }
    ok('PDF técnico: número, data/hora, tempo, escapado, seções vazias somem, só fotos vira registro fotográfico');
  }

  const recursosPorConta = { arqA: { paginaProjeto: true, obra: true }, arqB: { paginaProjeto: true, obra: true }, arqC: { paginaProjeto: true, obra: false } };
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB/.test(corpo) ? 'arqB' : (/tokC/.test(corpo) ? 'arqC' : 'arqA');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 50, recursos: recursosPorConta[usuario] }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` }) });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  const CAMINHO = path.join(TMP, 'dados-galerias.json');
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { arq, corpo, form } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: form || (corpo === undefined ? undefined : JSON.stringify(corpo)) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    const foto = (caminho, bytes, chave, extra = {}) => {
      const form = new FormData();
      form.append('chave', chave); form.append('nome', extra.nome || 'IMG_0001.jpg');
      if (extra.apos) form.append('apos', extra.apos);
      form.append('arquivo', new Blob([bytes], { type: 'image/jpeg' }), 'x.jpg');
      return api('POST', caminho, { form });
    };
    const criada = await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    const linkCliente = criada.json.linkToken;
    await api('POST', '/api/app/galeria', { arq: 'tokC', corpo: { projetoId: 'pc', nomeProjeto: 'CASA PRO', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });

    // ---------- link e plano ----------
    let r = await api('GET', '/api/app/galeria/p1/link-obra', { arq: true });
    assert.deepStrictEqual([r.status, r.json.link], [200, null]);
    r = await api('POST', '/api/app/galeria/p1/link-obra', { arq: true, corpo: {} });
    const url = r.json.link;
    assert.ok(/^\/obra\?l=[0-9a-f]{36}$/.test(url), url);
    const L = `/api/obra/${url.split('=')[1]}`;
    r = await api('GET', L);
    assert.deepStrictEqual([r.status, r.json.nomeProjeto, r.json.relatorios], [200, 'CASA TESTE', []]);
    assert.strictEqual((await api('GET', '/api/obra/' + 'a'.repeat(36))).status, 404);
    assert.notStrictEqual((await api('POST', '/api/app/galeria/p1/link-obra', { arq: 'tokB', corpo: {} })).status, 200, 'outra conta não cria');
    assert.strictEqual((await api('POST', '/api/app/galeria/pc/link-obra', { arq: 'tokC', corpo: {} })).status, 403, 'sem a obra (Pro) = 403');
    assert.strictEqual((await api('GET', '/api/app/galeria/pc/obra', { arq: 'tokC' })).status, 403);
    ok('link do engenheiro: só o dono cria, abre só aquele projeto; Pro recebe 403');

    // ---------- relatórios ----------
    r = await api('POST', `${L}/relatorios`, { corpo: { chave: 'chave-rel-0001', data: '2026-12-03', hora: '09:15', clima: 'sol' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const r1 = r.json.relatorio;
    assert.strictEqual(r1.numero, 1);
    assert.strictEqual((await api('POST', `${L}/relatorios`, { corpo: { chave: 'chave-rel-0001', data: '2026-12-03' } })).json.relatorio.id, r1.id, 'repetir não duplica');
    assert.notStrictEqual((await api('POST', `${L}/relatorios`, { corpo: { data: '2026-12-03', hora: '25:00' } })).status, 200, 'hora inválida');
    const r2 = (await api('POST', `${L}/relatorios`, { corpo: { data: '2026-12-04' } })).json.relatorio;
    assert.strictEqual(r2.numero, 2);
    const txt = (await api('GET', `${L}/relatorios/${r1.id}`)).json.relatorio.blocos[0].id;
    assert.strictEqual((await foto(`${L}/relatorios/${r1.id}/fotos`, jpeg(1), 'ft_aaaaaaaa0001', { apos: txt })).status, 200);
    assert.strictEqual((await foto(`${L}/relatorios/${r1.id}/fotos`, jpeg(1), 'ft_aaaaaaaa0001')).json.repetida, true, 'mesma foto não duplica');
    assert.strictEqual((await foto(`${L}/relatorios/${r1.id}/fotos`, jpeg(2, 3.2 * 1024 * 1024))).status, 413, 'acima de 3 MB recusa');
    assert.strictEqual(arquivos().length, 1);
    // salvar com lista velha (sem a foto) não apaga a foto
    r = await api('PUT', `${L}/relatorios/${r1.id}`, { corpo: { blocos: [{ id: txt, tipo: 'texto', texto: 'Alvenaria do 2º pavimento.' }] } });
    assert.strictEqual(r.json.relatorio.nFotos, 1, 'salvar nunca apaga foto');
    assert.strictEqual(r.json.relatorio.enviado, false);
    r = await api('PUT', `${L}/relatorios/${r1.id}`, { corpo: { enviado: true } });
    assert.ok(r.json.relatorio.enviado && r.json.relatorio.enviadoEm && !r.json.relatorio.corrigidoEm);
    r = await api('PUT', `${L}/relatorios/${r1.id}`, { corpo: { clima: 'chuva' } });
    assert.ok(r.json.relatorio.corrigidoEm, 'mudar depois de enviado = corrigido');
    r = await api('PUT', `${L}/relatorios/${r1.id}`, { corpo: { enviado: false } });
    assert.strictEqual(r.json.relatorio.enviado, true, 'enviado não volta a rascunho');
    r = await api('GET', L);
    assert.deepStrictEqual(r.json.relatorios.map((x) => x.numero), [2, 1], 'mais novo primeiro');
    ok('relatórios: numerados, enviar uma vez, corrigir depois, salvar nunca apaga foto, teto de 3 MB');

    // ---------- lixeira dos relatórios ----------
    const fotoId = 'ft_aaaaaaaa0001';
    assert.strictEqual((await api('DELETE', `${L}/relatorios/${r1.id}/fotos/${fotoId}`)).status, 200);
    assert.strictEqual(arquivos().length, 1, 'tirar a foto NÃO apaga o arquivo (vai para a lixeira)');
    assert.strictEqual((await api('GET', `${L}/relatorios/${r1.id}`)).json.relatorio.nFotos, 0);
    let tudo = (await api('GET', '/api/app/galeria/p1/obra', { arq: true })).json;
    assert.strictEqual(tudo.lixeira.length, 1);
    assert.ok(/Foto do relatório nº 001/.test(tudo.lixeira[0].descricao), tudo.lixeira[0].descricao);
    assert.strictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${tudo.lixeira[0].id}/restaurar`, { arq: true, corpo: {} })).status, 200);
    let rel1 = (await api('GET', `${L}/relatorios/${r1.id}`)).json.relatorio;
    assert.deepStrictEqual(rel1.blocos.map((b) => b.tipo), ['texto', 'foto'], 'a foto volta no mesmo lugar');
    // excluir o relatório 2 e criar outro: o número não se repete
    assert.strictEqual((await api('DELETE', `${L}/relatorios/${r2.id}`)).status, 200);
    const r3 = (await api('POST', `${L}/relatorios`, { corpo: { data: '2026-12-05' } })).json.relatorio;
    assert.strictEqual(r3.numero, 3, 'número de relatório excluído não é reaproveitado');
    // excluir o relatório 1 (com foto) e tentar restaurar só a foto depois
    await api('DELETE', `${L}/relatorios/${r1.id}/fotos/${fotoId}`);
    await api('DELETE', `${L}/relatorios/${r1.id}`);
    tudo = (await api('GET', '/api/app/galeria/p1/obra', { arq: true })).json;
    const lxFoto = tudo.lixeira.find((x) => x.tipo === 'foto');
    r = await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxFoto.id}/restaurar`, { arq: true, corpo: {} });
    assert.ok(r.status === 409 && /restaure o relatório primeiro/.test(r.json.erro), JSON.stringify(r.json));
    const lxRel1 = tudo.lixeira.find((x) => x.tipo === 'relatorio' && /001/.test(x.descricao));
    assert.strictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxRel1.id}/restaurar`, { arq: true, corpo: {} })).status, 200);
    assert.strictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxFoto.id}/restaurar`, { arq: true, corpo: {} })).status, 200);
    assert.strictEqual((await api('GET', `${L}/relatorios/${r1.id}`)).json.relatorio.nFotos, 1);
    assert.notStrictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxRel1.id}/restaurar`, { arq: 'tokB', corpo: {} })).status, 200, 'outra conta não mexe na lixeira');
    // esvaziar apaga os arquivos
    await api('DELETE', `${L}/relatorios/${r1.id}`);
    assert.strictEqual(arquivos().length, 1);
    assert.strictEqual((await api('POST', '/api/app/galeria/p1/obra/lixeira/esvaziar', { arq: true, corpo: {} })).status, 200);
    assert.strictEqual(arquivos().length, 0, 'esvaziar a lixeira apaga as fotos da nuvem');
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/obra', { arq: true })).json.lixeira.length, 0);
    ok('lixeira: excluir não apaga, restaurar volta no lugar, foto espera o relatório, número não se repete, esvaziar apaga');

    // ---------- lista de controle ----------
    r = await api('POST', `${L}/controle`, { corpo: { chave: 'chave-ctl-0001', titulo: 'Painel da marmoraria', prazo: '2020-01-01' } });
    const it = r.json.item;
    assert.deepStrictEqual([it.status, it.atrasado], ['aberto', true], 'prazo passado e não concluído = atrasado');
    assert.strictEqual((await api('POST', `${L}/controle`, { corpo: { chave: 'chave-ctl-0001', titulo: 'x' } })).json.item.id, it.id, 'repetir não duplica');
    await foto(`${L}/controle/${it.id}/fotos`, jpeg(3), 'ft_cccccccc0001');
    await foto(`${L}/controle/${it.id}/fotos`, jpeg(4), 'ft_cccccccc0002');
    r = await api('PUT', `${L}/controle/${it.id}`, { corpo: { status: 'aguardando', texto: 'Medir de novo', checklist: [{ id: 'ck_00000001', texto: 'Medição', feito: true }, { id: 'ck_00000002', texto: 'Aprovar pedra' }], ordemFotos: ['ft_cccccccc0002'] } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    let lista = (await api('GET', `${L}/controle`)).json.itens;
    assert.deepStrictEqual(lista[0].fotos.map((f) => f.id), ['ft_cccccccc0002', 'ft_cccccccc0001'], 'capa trocada; a que faltou na ordem vai para o fim');
    assert.deepStrictEqual(lista[0].checklist.map((c) => c.feito), [true, false]);
    r = await api('POST', `${L}/controle/${it.id}/comentarios`, { corpo: { chave: 'cm_comentario01', texto: 'A marmoraria pediu mais 5 dias.' } });
    assert.strictEqual(r.json.item.comentarios.length, 1);
    assert.ok(r.json.item.comentarios[0].criadoEm && !('autor' in r.json.item.comentarios[0]), 'comentário com data, sem autor');
    assert.strictEqual((await api('POST', `${L}/controle/${it.id}/comentarios`, { corpo: { chave: 'cm_comentario01', texto: 'A marmoraria pediu mais 5 dias.' } })).json.item.comentarios.length, 1, 'repetir não duplica');
    r = await api('PUT', `${L}/controle/${it.id}`, { corpo: { status: 'concluida' } });
    assert.strictEqual(r.json.item.atrasado, false, 'concluída não fica atrasada');
    const it2 = (await api('POST', `${L}/controle`, { corpo: { titulo: 'Rodapé' } })).json.item;
    lista = (await api('GET', `${L}/controle`)).json.itens;
    assert.deepStrictEqual(lista.map((i) => i.id), [it2.id, it.id], 'em aberto antes de concluída');
    assert.strictEqual((await api('DELETE', `${L}/controle/${it.id}/fotos/ft_cccccccc0002`)).status, 200);
    assert.strictEqual(arquivos().length, 2, 'foto do item vai para a lixeira (arquivo fica)');
    await api('DELETE', `${L}/controle/${it.id}`);
    tudo = (await api('GET', '/api/app/galeria/p1/obra', { arq: true })).json;
    assert.deepStrictEqual(tudo.controle.map((i) => i.id), [it2.id]);
    const lxItem = tudo.lixeira.find((x) => x.tipo === 'controle');
    assert.strictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxItem.id}/restaurar`, { arq: true, corpo: {} })).status, 200);
    const lxFotoItem = tudo.lixeira.find((x) => x.tipo === 'foto');
    assert.strictEqual((await api('POST', `/api/app/galeria/p1/obra/lixeira/${lxFotoItem.id}/restaurar`, { arq: true, corpo: {} })).status, 200);
    assert.strictEqual((await api('GET', `${L}/controle/${it.id}`)).json.item.fotos[0].id, 'ft_cccccccc0002', 'a foto volta como capa (posição de antes)');
    ok('lista de controle: atrasado, checklist, capa, comentários sem autor, ordem, lixeira e restaurar');

    // ---------- separada das Notas ----------
    const notas = (await api('GET', '/api/app/galeria/p1/notas', { arq: true })).json.notas;
    assert.deepStrictEqual(notas, [], 'a lista de controle não aparece nas Notas');
    ok('lista de controle separada das Notas do projeto');

    // ---------- o cliente nunca vê ----------
    const token = (await api('POST', `/api/cliente/${linkCliente}/login`, { corpo: { usuario: 'cli', senha: 'senha1234' } })).json.token;
    const doCliente = JSON.stringify(await (await fetch(`${BASE}/api/cliente/${linkCliente}/galeria`, { headers: { 'x-cliente-token': token } })).json());
    assert.ok(!/obraRel|obraControle|obraLixeira|obraLink|marmoraria|Rodapé/.test(doCliente), 'a página do cliente não leva nada da obra');
    ok('o cliente nunca recebe nada da obra');

    // ---------- limpeza automática (30 dias) ----------
    await api('DELETE', `${L}/relatorios/${r3.id}`);
    const estado = galeria.lerEstado(CAMINHO);
    const g = estado.galerias.find((x) => x.projetoId === 'p1');
    const antes = g.obraLixeira.length;
    assert.ok(antes >= 1);
    const apagadas = [];
    await obraLib.limparVencidas(CAMINHO, async (k) => apagadas.push(k), Date.now() + 29 * 86400000);
    assert.strictEqual(galeria.lerEstado(CAMINHO).galerias.find((x) => x.projetoId === 'p1').obraLixeira.length, antes, 'antes de 30 dias nada sai');
    await obraLib.limparVencidas(CAMINHO, async (k) => apagadas.push(k), Date.now() + 31 * 86400000);
    assert.strictEqual(galeria.lerEstado(CAMINHO).galerias.find((x) => x.projetoId === 'p1').obraLixeira.length, 0, 'depois de 30 dias sai de vez');
    ok('lixeira: sai sozinha depois de 30 dias');

    // ---------- link trocado / desativado; exclusão do projeto ----------
    r = await api('POST', '/api/app/galeria/p1/link-obra', { arq: true, corpo: { trocar: true } });
    assert.strictEqual((await api('GET', L)).status, 404, 'o link antigo para de valer');
    await api('DELETE', '/api/app/galeria/p1/link-obra', { arq: true });
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/obra', { arq: true })).json.controle.length, 2, 'desativar o link não apaga nada');
    const restantes = arquivos().length;
    assert.ok(restantes >= 1);
    assert.strictEqual(galeria.chavesDoProjeto(CAMINHO, 'p1', 'arqA').chaves.filter((k) => k.startsWith('obra')).length, restantes, 'a exclusão do projeto enxerga as fotos da obra');
    assert.strictEqual((await api('DELETE', '/api/app/galeria/p1', { arq: true, corpo: { confirmacao: 'CASA TESTE' } })).status, 200);
    assert.strictEqual(arquivos().length, 0, 'excluir a Pasta do Cliente apaga as fotos da obra');
    ok('trocar/desativar o link; excluir o projeto apaga tudo da obra');

    for (const pg of ['/obra?l=x', '/obra-pdf?l=x&r=y']) {
      const p = await fetch(BASE + pg);
      assert.strictEqual(p.status, 200, pg);
      assert.strictEqual(p.headers.get('referrer-policy'), 'no-referrer');
    }
    ok('páginas /obra e /obra-pdf');
    console.log('\nTudo certo: obra no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
