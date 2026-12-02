// Etapa 2 do Briefing (modelos da CONTA: duplicar, editar, salvar do projeto, padrão, excluir) e NOTAS do projeto (post-its).
// HTTP real: sobe o server.js em porta livre com armazenamento local e uma licença FALSA de 2 contas.
const assert = require('assert');
const modelosConta = require('../lib/briefing-modelos-conta');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'modelos-notas-'));
const ARM = path.join(TMP, 'arm');
const portaLivre = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const ok = (m) => console.log('OK  ' + m);

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const usuario = /tokB/.test(corpo) ? 'arqB' : 'arqA';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valida: true, usuario, limiteFotos: 50, recursos: { paginaProjeto: true, obra: true } }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARM, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}` })
  });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(saida)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('servidor não subiu: ' + saida)); } }, 100); });
    const BASE = `http://127.0.0.1:${porta}`;
    const api = async (metodo, caminho, { arq, corpo } = {}) => {
      const headers = {};
      if (arq) headers['x-sessao-token'] = arq === true ? 'tokA' : arq;
      if (corpo !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p1', nomeProjeto: 'CASA TESTE', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });
    await api('POST', '/api/app/galeria', { arq: true, corpo: { projetoId: 'p2', nomeProjeto: 'OUTRA CASA', clienteUsuario: 'cli', clienteSenha: 'senha1234' } });

    // ======================= MODELOS DA CONTA (etapa 2) =======================
    let r = await api('GET', '/api/app/briefing-modelos', { arq: true });
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.editorModelos === true && r.json.limites && r.json.limites.modelos === 30, 'avisa que o servidor tem o editor');
    assert.deepStrictEqual(r.json.modelos.map((m) => [m.id, m.fabrica]), ['residencial-interiores', 'residencial-arquitetura', 'corporativo', 'comercial', 'saude-clinica'].map((id) => [id, true]));
    // os 4 modelos trazidos do Monday passam na mesma validação do editor (ids únicos, textos e limites)
    for (const id of ['residencial-interiores', 'residencial-arquitetura', 'corporativo', 'comercial', 'saude-clinica']) assert.ok(modelosConta.validarEstrutura(require('../lib/briefing-modelos').obter(id)), id);
    ok('5 modelos de fábrica (Interiores, Arquitetura, Corporativo, Comercial, Saúde) e todos válidos');

    // modelo NOVO do zero (janela Templates)
    const rv = await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { vazio: true } });
    assert.strictEqual(rv.status, 200, JSON.stringify(rv.json));
    assert.ok(rv.json.modelo.nome === 'Novo modelo' && rv.json.modelo.baseId === null && rv.json.modelo.estrutura.secoes.length === 1 && rv.json.modelo.estrutura.conversa.length === 2);
    assert.strictEqual((await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { vazio: true } })).json.modelo.nome, 'Novo modelo (2)');
    for (const m of (await api('GET', '/api/app/briefing-modelos', { arq: true })).json.modelos.filter((x) => /^Novo modelo/.test(x.nome))) assert.strictEqual((await api('DELETE', '/api/app/briefing-modelos/' + m.id, { arq: true })).status, 200);
    ok('modelo novo em branco: nasce válido, nome sem repetir');
    assert.strictEqual(r.json.padrao, null);

    // duplicar o de fábrica
    r = await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { deModeloId: 'residencial-interiores' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const cop = r.json.modelo;
    assert.ok(/^mc_/.test(cop.id) && cop.nome === 'Residencial — Interiores (cópia)' && cop.fabrica === false && cop.baseId === 'residencial-interiores');
    assert.strictEqual(cop.estrutura.secoes.length, 7);
    r = await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { deModeloId: 'residencial-interiores' } });
    assert.strictEqual(r.json.modelo.nome, 'Residencial — Interiores (cópia) (2)', 'nome repetido ganha número');
    const cop2 = r.json.modelo;
    assert.strictEqual((await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { deModeloId: 'nao-existe' } })).status, 404);
    ok('duplicar modelo (nome único)');

    // o de fábrica não muda
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/residencial-interiores', { arq: true, corpo: { nome: 'X' } })).status, 403);
    assert.strictEqual((await api('DELETE', '/api/app/briefing-modelos/residencial-interiores', { arq: true })).status, 403);
    ok('o modelo de fábrica não pode ser alterado nem excluído');

    // editar: renomear + estrutura nova (pergunta nova, pergunta apagada, bloco novo, item novo)
    const est = JSON.parse(JSON.stringify(cop.estrutura));
    const apagada = est.conversa.find((q) => q.tipo === 'texto');
    est.conversa = est.conversa.filter((q) => q.id !== apagada.id);
    est.conversa.push({ id: 'q-pet', tipo: 'texto', titulo: 'Tem pet?', dica: 'porte e espaço' });
    est.secoes[0].linhas.push({ id: 'lin-novo-1', nome: 'Cama para hóspede' });
    est.secoes.push({ id: 'sec-area-ext', titulo: 'Área externa', colunas: [{ id: 'col-quintal', nome: 'Quintal' }], linhas: [{ id: 'lin-piscina', nome: 'Piscina' }] });
    r = await api('PUT', '/api/app/briefing-modelos/' + cop.id, { arq: true, corpo: { nome: 'Interiores 2027', descricao: 'meu modelo', estrutura: est } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    assert.strictEqual(r.json.modelo.nome, 'Interiores 2027');
    assert.strictEqual(r.json.modelo.versao, 2);
    assert.strictEqual(r.json.modelo.estrutura.secoes.length, 8);
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/' + cop2.id, { arq: true, corpo: { nome: 'interiores 2027' } })).status, 400, 'nome de outro modelo');
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/' + cop2.id, { arq: true, corpo: { nome: '  ' } })).status, 400, 'nome vazio');
    const ruins = [
      { conversa: [{ id: 'a1', tipo: 'texto', titulo: 'x' }, { id: 'a1', tipo: 'texto', titulo: 'y' }], secoes: [] },
      { conversa: [{ id: 'm1', tipo: 'moradores', titulo: 'x' }, { id: 'm2', tipo: 'moradores', titulo: 'y' }], secoes: [] },
      { conversa: [{ id: 'a1', tipo: 'texto', titulo: '' }], secoes: [] },
      { conversa: [{ id: 'a1', tipo: 'outro', titulo: 'x' }], secoes: [] },
      { conversa: [], secoes: [{ id: 's1', titulo: 'S', colunas: [], linhas: [{ id: 's1', nome: 'mesmo id do bloco' }] }] },
      { conversa: [], secoes: [{ id: 's1', titulo: 'S', colunas: Array.from({ length: 17 }, (_, i) => ({ id: 'c' + i + 'x', nome: 'c' })), linhas: [] }] }
    ];
    for (const e of ruins) assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/' + cop2.id, { arq: true, corpo: { estrutura: e } })).status, 400, JSON.stringify(e).slice(0, 80));
    ok('editar modelo da conta: nome, perguntas, blocos e itens; recusa estrutura inválida');

    // criar briefing a partir do modelo da conta
    r = await api('POST', '/api/app/galeria/p1/briefing', { arq: true, corpo: { modeloId: cop.id } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    assert.strictEqual(r.json.briefing.modeloNome, 'Interiores 2027');
    assert.ok(r.json.briefing.estrutura.conversa.some((q) => q.id === 'q-pet'));
    assert.ok(!r.json.briefing.estrutura.conversa.some((q) => q.id === apagada.id));
    const b1 = r.json.briefing;
    await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: { dados: { conversa: { 'q-pet': 'Um gato' } } } });
    const est2 = JSON.parse(JSON.stringify(r.json.briefing.estrutura)); est2.conversa = est2.conversa.filter((q) => q.id !== 'q-pet');
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/' + cop.id, { arq: true, corpo: { estrutura: est2 } })).status, 200);
    const b1b = (await api('GET', '/api/app/galeria/p1/briefing', { arq: true })).json.briefing;
    assert.ok(b1b.estrutura.conversa.some((q) => q.id === 'q-pet') && b1b.dados.conversa['q-pet'] === 'Um gato', 'briefing já criado continua com a pergunta e a resposta');
    assert.strictEqual(b1b.estrutura.conversa.length, b1.estrutura.conversa.length);
    ok('briefing criado do modelo da conta; mudar o modelo depois não mexe no briefing nem nas respostas');

    // salvar como modelo a partir do projeto (com item próprio do projeto): leva a estrutura, nunca as respostas
    const secP = b1b.estrutura.secoes.map((s) => ({ id: s.id, colunas: s.colunas, linhas: s.linhas }));
    secP[0].linhas.push({ id: 'it-proprio1', nome: 'Item só deste projeto', custom: true });
    await api('PUT', '/api/app/galeria/p1/briefing', { arq: true, corpo: { estrutura: { secoes: secP }, dados: { conversa: { 'q-pet': 'Um gato' } } } });
    r = await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { deProjetoId: 'p1', nome: 'Do projeto Casa' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const doProj = r.json.modelo;
    assert.strictEqual(doProj.nome, 'Do projeto Casa');
    const itP = doProj.estrutura.secoes[0].linhas.find((l) => l.id === 'it-proprio1');
    assert.ok(itP && itP.custom === undefined, 'item próprio vira item comum do modelo');
    assert.ok(!JSON.stringify(doProj).includes('Um gato'), 'as respostas nunca vão para o modelo');
    assert.strictEqual((await api('POST', '/api/app/briefing-modelos', { arq: true, corpo: { deProjetoId: 'p2' } })).status, 404, 'projeto sem briefing');
    assert.notStrictEqual((await api('POST', '/api/app/briefing-modelos', { arq: 'tokB', corpo: { deProjetoId: 'p1' } })).status, 200, 'outra conta não copia o briefing alheio');
    ok('salvar como modelo a partir do briefing do projeto (sem respostas; posse conferida)');

    // padrão
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos-padrao', { arq: true, corpo: { id: 'nada' } })).status, 404);
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos-padrao', { arq: true, corpo: { id: cop.id } })).json.padrao, cop.id);
    r = await api('GET', '/api/app/briefing-modelos', { arq: true });
    assert.strictEqual(r.json.padrao, cop.id); assert.strictEqual(r.json.modelos[0].id, cop.id, 'o padrão vem primeiro');
    assert.strictEqual((await api('GET', '/api/app/galeria/p2/briefing', { arq: true })).json.padrao, cop.id, 'a aba Briefing também sabe o padrão');
    ok('modelo padrão (vem primeiro)');

    // outra conta não vê nem mexe
    r = await api('GET', '/api/app/briefing-modelos', { arq: 'tokB' });
    assert.deepStrictEqual(r.json.modelos.map((m) => m.id), ['residencial-interiores', 'residencial-arquitetura', 'corporativo', 'comercial', 'saude-clinica']);
    assert.strictEqual((await api('PUT', '/api/app/briefing-modelos/' + cop.id, { arq: 'tokB', corpo: { nome: 'roubado' } })).status, 404);
    assert.strictEqual((await api('DELETE', '/api/app/briefing-modelos/' + cop.id, { arq: 'tokB' })).status, 404);
    assert.strictEqual((await api('POST', '/api/app/briefing-modelos', { arq: 'tokB', corpo: { deModeloId: cop.id } })).status, 404);
    assert.strictEqual((await api('GET', '/api/app/briefing-modelos')).status, 401);
    ok('modelos são da conta: outra conta não vê, não edita, não exclui');

    // excluir (o padrão volta a nenhum; o briefing criado continua)
    assert.strictEqual((await api('DELETE', '/api/app/briefing-modelos/' + cop.id, { arq: true })).status, 200);
    r = await api('GET', '/api/app/briefing-modelos', { arq: true });
    assert.ok(!r.json.modelos.some((m) => m.id === cop.id) && r.json.padrao === null);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/briefing', { arq: true })).json.briefing.modeloNome, 'Interiores 2027');
    ok('excluir modelo: some da lista, o padrão é limpo e o briefing já criado continua');

    // ======================= NOTAS =======================
    r = await api('GET', '/api/app/galeria/p1/notas', { arq: true });
    assert.deepStrictEqual([r.status, r.json.notas], [200, []]);
    assert.strictEqual(r.json.limites.notas, 100);
    const notas = [
      { id: 'nt_a1', titulo: 'Reunião com marceneiro', data: '2026-12-02', cor: 'amarelo', aba: 'briefing', itens: [
        { id: 'ni_1', texto: 'Medir nicho da sala\nconferir tomada', status: 'aberto' },
        { id: 'ni_2', texto: 'Enviar desenho', status: 'andamento' },
        { id: 'ni_3', texto: 'Aprovar orçamento', status: 'concluido' }] },
      { titulo: 'Sem id e sem data', data: 'xx', cor: 'roxo', aba: 'NÃO VALE', itens: [{ texto: 'a', status: 'inventado' }] }
    ];
    r = await api('PUT', '/api/app/galeria/p1/notas', { arq: true, corpo: { notas } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const salvas = (await api('GET', '/api/app/galeria/p1/notas', { arq: true })).json.notas;
    assert.strictEqual(salvas.length, 2);
    assert.deepStrictEqual(salvas[0].itens.map((i) => i.status), ['aberto', 'andamento', 'concluido']);
    assert.strictEqual(salvas[0].itens[0].texto, 'Medir nicho da sala\nconferir tomada');
    assert.ok(/^nt_/.test(salvas[1].id) && /^\d{4}-\d{2}-\d{2}$/.test(salvas[1].data) && salvas[1].cor === '' && salvas[1].itens[0].status === 'aberto', 'valores estranhos viram o padrão');
    assert.deepStrictEqual(salvas.map((n) => n.aba), ['briefing', ''], 'a aba da nota é guardada; valor estranho vira sem aba');
    ok('notas: salvar e ler (status, texto com linhas, aba, valores inválidos corrigidos)');
    assert.strictEqual((await api('PUT', '/api/app/galeria/p1/notas', { arq: true, corpo: { notas: 'x' } })).status, 400);
    assert.strictEqual((await api('PUT', '/api/app/galeria/p1/notas', { arq: true, corpo: { notas: Array.from({ length: 101 }, () => ({})) } })).status, 400);
    assert.strictEqual((await api('PUT', '/api/app/galeria/p1/notas', { arq: true, corpo: { notas: [{ titulo: 'x'.repeat(121) }] } })).status, 400);
    assert.strictEqual((await api('PUT', '/api/app/galeria/p1/notas', { arq: true, corpo: { notas: [{ itens: Array.from({ length: 81 }, () => ({})) }] } })).status, 400);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/notas', { arq: true })).json.notas.length, 2, 'recusado = nada muda');
    ok('notas: limites (recusa sem apagar o que existe)');
    const g1 = await api('GET', '/api/app/galeria/p1', { arq: true });
    assert.ok(!JSON.stringify(g1.json).includes('marceneiro'), 'a resposta da galeria nunca leva as notas');
    assert.notStrictEqual((await api('GET', '/api/app/galeria/p1/notas', { arq: 'tokB' })).status, 200);
    assert.notStrictEqual((await api('PUT', '/api/app/galeria/p1/notas', { arq: 'tokB', corpo: { notas: [] } })).status, 200);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/notas')).status, 401);
    assert.strictEqual((await api('GET', '/api/app/galeria/p1/notas', { arq: true })).json.notas.length, 2, 'outra conta não apagou');
    assert.deepStrictEqual((await api('GET', '/api/app/galeria/p2/notas', { arq: true })).json.notas, [], 'notas são por projeto');
    ok('notas: privacidade (cliente não recebe), posse e por projeto');
    console.log('\nTudo certo: modelos da conta e notas no servidor.');
  } finally { filho.kill(); licenca.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
