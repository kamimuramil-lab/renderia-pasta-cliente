// Trazer um projeto de tarefas pronto (lib/projetos-importar.js) e voltar para uma cópia de segurança (lib/projetos-copias.js), por HTTP
// de verdade, com duas contas. Mais a restauração completa pelo restaurar-backup.js.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-importar-')), ARMAZ = path.join(TMP, 'armazenamento');
const RAIZ = path.join(__dirname, '..');
const ok = (m) => console.log('OK  ' + m);
const portaLivre = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const copiar = (x) => JSON.parse(JSON.stringify(x));

(async () => {
  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let token = null; try { token = JSON.parse(corpo).token; } catch (e) { /* vazio */ }
      const usuario = { tokA: 'escritorioA', tokB: 'escritorioB' }[token];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(usuario ? { valida: true, usuario, nivel: 'completo', limiteFotos: 50, recursos: { paginaProjeto: true } } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const porta = await portaLivre();
  const env = { ...process.env, PORT: String(porta), DADOS_DIR: TMP, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: ARMAZ, LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}`, PROJETOS_CONTAS: 'escritorioA,escritorioB' };
  const filho = spawn(process.execPath, [path.join(RAIZ, 'server.js')], { cwd: RAIZ, env });
  let saida = ''; filho.stdout.on('data', (d) => { saida += d; }); filho.stderr.on('data', (d) => { saida += d; });
  for (let i = 0; i < 150 && !/rodando na porta/.test(saida); i++) await new Promise((r) => setTimeout(r, 100));
  const api = async (metodo, caminho, quem, corpo) => {
    const headers = { 'x-sessao-token': quem.lic || 'tokA' };
    if (quem.p) headers['x-pessoa-token'] = quem.p;
    if (quem.a) headers['x-admin-token'] = quem.a;
    const o = { method: metodo, headers };
    if (corpo instanceof FormData) o.body = corpo; else if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corpo); }
    const r = await fetch(`http://127.0.0.1:${porta}/api/app/${caminho}`, o);
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const deve = async (...a) => { const r = await api(...a); assert.strictEqual(r.status, 200, `${a[0]} ${a[1]} -> ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
  try {
    const eqA = await deve('POST', 'equipe/iniciar', {}, { nome: 'Ana', senha: 'segredo1' });
    const ana = { p: eqA.token, a: eqA.tokenAdmin };
    const pessoas0 = (await deve('GET', 'equipe', ana)).pessoas;
    const beto = (await deve('POST', 'equipe/pessoas', ana, { nome: 'Beto' }));
    const pessoas = (await deve('GET', 'equipe', ana)).pessoas;
    const idAna = pessoas0[0].id, idBeto = pessoas.find((p) => p.nome === 'Beto').id;
    assert.ok(beto && idBeto);
    const eqB = await deve('POST', 'equipe/iniciar', { lic: 'tokB' }, { nome: 'Bruno', senha: 'segredo3' });
    const bruno = { lic: 'tokB', p: eqB.token, a: eqB.tokenAdmin };

    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const foto = async (quem) => { const f = new FormData(); f.append('arquivo', new Blob([PNG], { type: 'image/png' }), 'a.png'); return (await deve('POST', 'projetos-fotos', quem, f)).k; };
    const kA = await foto(ana), kB = await foto(bruno);
    const VELHA = 'p_00000000000000aa', OUTRA = 'p_00000000000000bb';
    const quandoVelho = '2025-03-04T15:00:00.000Z';
    const item = (id, feito) => ({ id, t: 'Medir ' + id, marca: true, feito, por: feito ? VELHA : '', feitoEm: feito ? quandoVelho : '', criadoPor: VELHA, criadoEm: quandoVelho, fotos: [] });
    const projeto = {
      v: 1, id: 'proj_do_teste', rev: 40, criadoPor: VELHA, criadoEm: quandoVelho, nome: 'Nome antigo', inicio: '2025-03-03', responsavel: VELHA, pessoas: [VELHA, OUTRA], campoInventado: 'x',
      etapas: [{ id: 'e_1', nome: 'Briefing', duracao: 10, resps: [VELHA], criadaPor: VELHA, criadaEm: quandoVelho, checklist: [], comentarios: [], entregas: [{ id: 'en_1', de: '2025-03-05', ate: '2025-03-07' }] }],
      tarefas: [
        { id: 't_1', nome: 'Reunião', etapa: 'e_1', resps: [OUTRA], feita: true, feitaEm: '2025-03-06', feitaPor: OUTRA, criadaPor: VELHA, criadaEm: quandoVelho, checklist: [item('i_1', true), item('i_2', false)], entregas: [],
          comentarios: [
            { id: 'c_1', quem: VELHA, quando: quandoVelho, texto: 'Primeira fala', titulo: '', itens: [], fotos: [{ k: kA, quem: VELHA, quando: quandoVelho }], marcados: [OUTRA], lidoPor: [VELHA] },
            { id: 'c_2', quem: OUTRA, quando: '2025-03-05T10:00:00.000Z', texto: 'Segunda fala', titulo: '', itens: [], fotos: [], marcados: [], lidoPor: [] }],
          avisos: [{ id: 'a_1', para: VELHA }], ligacoes: {} },
        { id: 't_2', nome: 'Planta', etapa: 'e_1', resps: [VELHA], checklist: [], comentarios: [], entregas: [], ligacoes: { t_1: { tipo: 'FS', lag: 2 }, t_sumiu: { tipo: 'FS', lag: 0 } } }]
    };
    const ID = 'proj_1234567890123_456', cam = `projetos/${ID}`;
    const pacote = { nome: 'Casa Importada', projeto, mapa: { [VELHA]: idAna, [OUTRA]: '' }, nomes: { [VELHA]: 'Ana Antiga', [OUTRA]: 'Carla Ex' } };

    // ---------- quem pode
    assert.strictEqual((await api('POST', cam + '/importar', { p: ana.p }, pacote)).status, 403, 'sem a senha de admin não');
    assert.strictEqual((await api('POST', cam + '/importar', {}, pacote)).status, 401, 'sem pessoa não');
    const comFotoAlheia = copiar(pacote); comFotoAlheia.projeto.tarefas[0].comentarios[0].fotos[0].k = kB;
    assert.strictEqual((await api('POST', cam + '/importar', ana, comFotoAlheia)).status, 400, 'foto de outra conta não entra');
    for (const estraga of [(p) => { p.projeto.tarefas[1].etapa = 'e_9'; }, (p) => { p.projeto.tarefas[1].id = 't_1'; }, (p) => { p.projeto.tarefas = []; p.projeto.etapas = []; }, (p) => { p.projeto.inicio = ''; }, (p) => { p.projeto.tarefas[0].id = '../fora'; }]) {
      const p = copiar(pacote); estraga(p);
      assert.strictEqual((await api('POST', cam + '/importar', ana, p)).status, 400);
    }
    assert.strictEqual((await api('POST', 'projetos/modelo_completo/importar', ana, pacote)).status, 400, 'modelo não');
    assert.strictEqual((await api('GET', cam, ana)).status, 404, 'nenhuma tentativa recusada deixou nada');
    ok('só o admin traz, só com foto da própria conta, e arquivo estragado não deixa nada pela metade');

    // ---------- entra inteiro
    const r = await deve('POST', cam + '/importar', ana, pacote);
    assert.deepStrictEqual(r.conta, { etapas: 1, tarefas: 2, comentarios: 2, itens: 2, fotos: 1 });
    const d = (await deve('GET', cam, ana)).projeto, [t1, t2] = d.tarefas;
    assert.deepStrictEqual([d.id, d.nome, d.inicio, d.responsavel, d.campoInventado], [ID, 'Casa Importada', '2025-03-03', idAna, undefined]);
    assert.deepStrictEqual([t1.feita, t1.feitaEm, t1.feitaPor, t1.resps], [true, '2025-03-06', '', []], 'a data de conclusão é a de antes; quem não está na equipe fica vazio');
    assert.deepStrictEqual([t1.comentarios[0].quem, t1.comentarios[0].quando, t1.comentarios[0].texto], [idAna, quandoVelho, 'Primeira fala']);
    assert.deepStrictEqual([t1.comentarios[1].quem, t1.comentarios[1].texto], ['', '(Carla Ex) Segunda fala'], 'o nome de quem escreveu não se perde');
    assert.deepStrictEqual([t1.checklist[0].por, t1.checklist[0].feitoEm, t1.checklist[1].feito], [idAna, quandoVelho, false]);
    assert.ok(!t1.avisos || !t1.avisos.length, 'os avisos de lá não vêm');
    assert.deepStrictEqual(t2.ligacoes, { t_1: { tipo: 'FS', lag: 2 } });
    assert.deepStrictEqual(d.etapas[0].entregas, [{ id: 'en_1', de: '2025-03-05', ate: '2025-03-07' }]);
    let rep = await api('POST', cam + '/importar', ana, pacote);
    assert.deepStrictEqual([rep.status, rep.json.jaTem], [409, true], 'nunca por cima de tarefas');
    ok('entra com autores, datas, conclusões, entregas e ligações; a segunda vez é recusada');

    await deve('DELETE', cam, ana, { confirmacao: 'Casa Importada' });
    rep = await api('POST', cam + '/importar', ana, pacote);
    assert.deepStrictEqual([rep.status, rep.json.naLixeira], [409, true]);
    await deve('POST', cam + '/restaurar', ana, {});
    // num projeto que já nasceu vazio, entra
    await deve('POST', 'projetos', ana, { id: 'proj_vazio_1', nome: 'Vazio', inicio: '2026-01-05' });
    await deve('POST', 'projetos/proj_vazio_1/importar', ana, pacote);
    assert.strictEqual((await deve('GET', 'projetos/proj_vazio_1', ana)).projeto.tarefas.length, 2);
    ok('projeto na lixeira é recusado; projeto criado sem tarefas aceita');

    // ---------- cópias
    const mudar = (op) => deve('POST', cam + '/mudancas', ana, { operacoes: [op] });
    process.env.DADOS_DIR = TMP; process.env.ARMAZENAMENTO_LOCAL_TESTE = '1'; process.env.ARMAZENAMENTO_LOCAL_DIR = ARMAZ;
    const backup = require('../lib/backup'), fotos = require('../lib/projetos-fotos');
    const ESTADO = path.join(TMP, 'dados-galerias.json');
    assert.deepStrictEqual((await deve('GET', cam + '/copias', ana)), { ok: true, dias: [], guardadas: [] });
    await backup.garantirBackupDosProjetos(ESTADO, new Date('2026-12-10T03:00:00Z'));
    await mudar({ op: 'tarefa.mudar', id: 't_2', campos: { nome: 'Nome errado' } });
    await mudar({ op: 'tarefa.excluir', id: 't_1' });
    await deve('POST', 'projetos', ana, { id: 'proj_depois_1', nome: 'Depois', inicio: '2026-01-05' });
    const bErrado = await api('POST', 'projetos/proj_vazio_1/mudancas', ana, { operacoes: [{ op: 'tarefa.mudar', id: 't_2', campos: { nome: 'Do outro projeto' } }] });
    assert.strictEqual(bErrado.status, 200);
    const revAntes = (await deve('GET', cam, ana)).projeto.rev;

    const l = await deve('GET', cam + '/copias', ana);
    assert.deepStrictEqual(l.dias.map((x) => x.qual), ['2026-12-10']);
    assert.ok(!JSON.stringify(l).includes('_backups'), 'a tela não recebe o endereço do arquivo');
    assert.deepStrictEqual(await deve('GET', cam + '/copias/2026-12-10', ana), { ok: true, copia: { tarefas: 2, feitas: 1, comentarios: 2 }, agora: { tarefas: 1, feitas: 0, comentarios: 0 } });
    for (const [m, c] of [['GET', '/copias'], ['GET', '/copias/2026-12-10'], ['POST', '/copias/2026-12-10/voltar']]) {
      assert.strictEqual((await api(m, cam + c, bruno, m === 'POST' ? {} : undefined)).status, 404, 'a outra conta não alcança');
      assert.ok([403, 404].includes((await api(m, cam + c, { p: ana.p }, m === 'POST' ? {} : undefined)).status), 'sem ser admin não');
    }
    assert.strictEqual((await api('GET', 'projetos/proj_depois_1/copias/2026-12-10', ana)).status, 404, 'projeto que ainda não existia nesse dia');
    for (const ruim of ['2026-12-09', '..%2F..%2Fx', 'antes-1111111111111', '__proto__']) assert.strictEqual((await api('POST', `${cam}/copias/${ruim}/voltar`, ana, {})).status, 404, ruim);

    const v = await deve('POST', cam + '/copias/2026-12-10/voltar', ana, {});
    let dep = (await deve('GET', cam, ana)).projeto;
    assert.deepStrictEqual(dep.tarefas.map((t) => [t.nome, !!t.removida]), [['Reunião', false], ['Planta', false]]);
    assert.ok(dep.rev === revAntes + 1, 'as outras telas percebem');
    assert.strictEqual((await deve('GET', 'projetos/proj_vazio_1', ana)).projeto.tarefas.find((t) => t.id === 't_2').nome, 'Do outro projeto', 'os outros projetos não mudam');
    const linha = (await deve('GET', cam + '/historico', ana)).historico[0];
    assert.deepStrictEqual([linha.op, linha.nome], ['projeto.copia', l.dias[0].em], 'o histórico diz a mesma data que a lista mostrou');
    await deve('POST', `${cam}/copias/${v.guardada}/voltar`, ana, {});
    dep = (await deve('GET', cam, ana)).projeto;
    assert.strictEqual(dep.tarefas.find((t) => t.id === 't_2').nome, 'Nome errado', 'desfazer a volta');
    for (let i = 0; i < 7; i++) await deve('POST', cam + '/copias/2026-12-10/voltar', ana, {});
    assert.strictEqual((await deve('GET', cam + '/copias', ana)).guardadas.length, 5);
    ok('volta para o dia escolhido só neste projeto, guarda o de antes (5) e dá para desfazer');

    // foto que só a guardada cita não é apagada; a pasta das guardadas não vai para a cópia do dia
    const contaA = fs.readdirSync(path.join(TMP, 'projetos')).find((x) => fs.existsSync(path.join(TMP, 'projetos', x, ID + '.json')));
    const apagadas = [];
    await fotos.faxina(ESTADO, contaA, async (k) => { apagadas.push(k); }, Date.now() + 10 * 86400000);
    assert.ok(!apagadas.includes(kA));
    const b2 = await backup.garantirBackupDosProjetos(ESTADO, new Date('2026-12-11T03:00:00Z'));
    assert.ok(!fs.readFileSync(path.join(ARMAZ, b2.chave), 'utf8').includes('/copias/'));
    ok('a faxina das imagens respeita as guardadas, e elas não engordam a cópia do dia');

    // ---------- restauração completa, pelo servidor
    const rodar = (...a) => spawnSync(process.execPath, [path.join(RAIZ, 'restaurar-backup.js'), ...a], { env, encoding: 'utf8' });
    const arq = path.join(TMP, 'projetos', contaA, ID + '.json'), outro = path.join(TMP, 'projetos', contaA, 'proj_vazio_1.json');
    assert.ok(rodar().stdout.includes('projetos-2026-12-11.json'), 'lista também os projetos');
    fs.writeFileSync(arq, '{estragado'); fs.writeFileSync(arq + '.bak', '{estragado'); fs.writeFileSync(outro, fs.readFileSync(outro, 'utf8').replace('Do outro projeto', 'Mexido depois'));
    assert.strictEqual((await api('GET', cam, ana)).status, 500);
    let s = rodar(b2.chave, ID);
    assert.strictEqual(s.status, 0, s.stderr);
    assert.strictEqual((await deve('GET', cam, ana)).projeto.tarefas.length, 2, 'o arquivo estragado voltou');
    assert.ok(fs.readFileSync(outro, 'utf8').includes('Mexido depois'), 'com um trecho, só ele');
    s = rodar(b2.chave);
    assert.ok(s.status === 0 && fs.readFileSync(outro, 'utf8').includes('Do outro projeto'));
    assert.strictEqual(fs.readdirSync(TMP).filter((n) => n.startsWith('projetos.antes-da-restauracao-')).length, 2, 'o que estava lá fica guardado');
    const eq = await backup.garantirBackupDaEquipe(ESTADO);
    fs.rmSync(path.join(TMP, 'equipes'), { recursive: true });
    assert.strictEqual(rodar(eq.chave).status, 0);
    assert.strictEqual((await deve('GET', 'equipe', ana)).pessoas.length, 2);
    fs.writeFileSync(path.join(ARMAZ, b2.chave), JSON.stringify({ '../../fora.json': {} }));
    s = rodar(b2.chave);
    assert.ok(s.status === 1 && !fs.existsSync(path.join(TMP, '..', 'fora.json')), 'nome que sai da pasta é recusado');
    ok('restaurar-backup.js traz projetos e equipe inteiros, ou um só arquivo');

    console.log('\nTUDO OK (teste_projetos_importar_copias)');
  } finally { filho.kill(); licenca.close(); licenca.closeAllConnections && licenca.closeAllConnections(); }
})().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
