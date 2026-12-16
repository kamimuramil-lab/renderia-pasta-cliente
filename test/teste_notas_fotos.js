// FOTO, CHECKLIST E COR nas notas (do projeto e "só minhas"), no servidor de verdade e com duas contas; e a faxina das fotos soltas.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { montarMundo } = require('./utilitarios_mundo');
const nf = require('../lib/notas-fotos');
const equipe = require('../lib/equipe');
const ok = (t) => console.log('  ok ' + t);

async function faxina() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-faxina-'));
  try {
    const caminho = path.join(dir, 'dados.json');
    fs.writeFileSync(caminho, '{}');
    const id = equipe.idConta('arqX');
    const doProjeto = nf.novaChave('arqX', 'jpg'), pessoal = nf.novaChave('arqX', 'png'), solta = nf.novaChave('arqX', 'webp'), nova = nf.novaChave('arqX', 'jpg');
    const velho = Date.now() - 3 * 24 * 3600 * 1000;
    for (const k of [doProjeto, pessoal, solta]) nf.anotarEnvio(caminho, 'arqX', k, velho);
    nf.anotarEnvio(caminho, 'arqX', nova);
    const estado = () => ({ galerias: [{ licencaUsuario: 'arqX', notas: [{ fotos: [doProjeto] }] }] });
    const pasta = path.join(dir, 'notas-minhas', id);
    fs.mkdirSync(pasta, { recursive: true });
    const apagadas = [], apagar = async (k) => { apagadas.push(k); };
    fs.writeFileSync(path.join(pasta, 'p1.json'), '{ quebrado');
    assert.strictEqual(await nf.faxina(caminho, id, estado, apagar), 0);
    assert.deepStrictEqual(apagadas, []);
    ok('faxina: se as notas de alguém não puderem ser lidas, não apaga nada');
    fs.writeFileSync(path.join(pasta, 'p1.json'), JSON.stringify({ notas: [{ fotos: [pessoal] }] }));
    assert.strictEqual(await nf.faxina(caminho, id, estado, apagar), 1);
    assert.deepStrictEqual(apagadas, [solta]);
    assert.deepStrictEqual(nf.chavesDaConta(caminho, 'arqX').sort(), [doProjeto, pessoal, nova].sort());
    ok('faxina: apaga só a foto que nenhuma nota usa; a recém-enviada espera um dia');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

(async () => {
  await faxina();
  const m = await montarMundo();
  const { api, deve, arquivo, ids } = m;
  const P = '/api/app/galeria/pA/notas', A = { app: 'tokA' }, B = { app: 'tokB' };
  const daAna = { app: 'tokA', pessoa: ids.A.pessoa };
  try {
    const foto = (await deve('POST', '/api/app/notas-fotos', { ...A, form: arquivo({}, 3) }));
    assert.ok(/^notas\/.+\.jpg$/.test(foto.k) && foto.url);
    const ruim = new FormData(); ruim.append('arquivo', new Blob(['isto não é imagem'], { type: 'image/jpeg' }), 'a.jpg');
    assert.strictEqual((await api('POST', '/api/app/notas-fotos', { ...A, form: ruim })).status, 400);
    ok('envio: aceita imagem e recusa arquivo que só diz que é imagem');

    let r = await deve('PUT', P, { ...A, corpo: { mesclar: true, notas: [{ id: 'nt_comfoto', editada: true, titulo: 'Com foto', fotos: [foto.k] }] } });
    assert.deepStrictEqual(r.notas.find((n) => n.id === 'nt_comfoto').fotos, [foto.k]);
    assert.ok(r.urls[foto.k]);
    r = await deve('GET', P, A);
    assert.ok(r.fotos === true && r.urls[foto.k]);
    ok('nota do projeto: guarda a foto e devolve o endereço temporário dela');

    let atual = r.notas.find((n) => n.id === 'nt_comfoto');
    r = await deve('PUT', P, { ...A, corpo: { mesclar: true, notas: [{ id: 'nt_comfoto', editada: true, rev: atual.rev, titulo: 'Programa antigo mexeu' }] } });
    assert.deepStrictEqual(r.notas.find((n) => n.id === 'nt_comfoto').fotos, [foto.k]);
    ok('nota do projeto: aparelho que não conhece fotos salva sem apagá-las');

    atual = r.notas.find((n) => n.id === 'nt_comfoto');
    r = await deve('PUT', P, { ...A, corpo: { mesclar: true, notas: [{ id: 'nt_comfoto', editada: true, rev: atual.rev, titulo: 'Sem foto agora', fotos: [] }] } });
    assert.ok(!r.notas.find((n) => n.id === 'nt_comfoto').fotos);
    ok('nota do projeto: tirar a última foto tira de verdade');

    const daB = (await deve('POST', '/api/app/notas-fotos', { ...B, form: arquivo({}, 4) })).k;
    for (const k of [daB, 'notas/../../dados-galerias.json', 'fotos/qualquer.jpg']) {
      assert.strictEqual((await api('PUT', P, { ...A, corpo: { mesclar: true, notas: [{ editada: true, titulo: 'x', fotos: [k] }] } })).status, 400, k);
      assert.strictEqual((await api('POST', '/api/app/notas-minhas', { ...daAna, corpo: { texto: 'x', fotos: [k] } })).status, 400, k);
    }
    ok('nenhuma das duas notas aceita foto de outro escritório nem caminho inventado');

    r = await deve('POST', '/api/app/notas-minhas', { ...daAna, corpo: { id: 'nm_rica0001', texto: 'comprar', cor: 'verde', itens: [{ id: 'ni_1', texto: 'tinta', status: 'andamento' }], fotos: [foto.k] } });
    assert.strictEqual(r.rico, true);
    assert.ok(r.urls[foto.k]);
    r = await deve('PUT', '/api/app/notas-minhas/nm_rica0001', { ...daAna, corpo: { texto: 'comprar hoje' } });
    assert.strictEqual(r.nota.cor, 'verde');
    assert.deepStrictEqual(r.nota.itens, [{ id: 'ni_1', texto: 'tinta', status: 'andamento' }]);
    assert.deepStrictEqual(r.nota.fotos, [foto.k]);
    ok('nota minha: cor, checklist e foto; salvar só o texto mantém o resto');
    r = await deve('PUT', '/api/app/notas-minhas/nm_rica0001', { ...daAna, corpo: { projetoId: 'pA', projetoNome: 'CASA A' } });
    assert.strictEqual(r.nota.projetoId, 'pA');
    r = await deve('PUT', '/api/app/notas-minhas/nm_rica0001', { ...daAna, corpo: { projetoId: '', projetoNome: '' } });
    assert.strictEqual(r.nota.projetoId, '');
    ok('nota minha: vincular a um projeto depois de criada, e desvincular');

    r = await deve('GET', '/api/app/notas-todas', A);
    assert.ok(r.projetos.length === 1 && r.projetos[0].projetoId === 'pA' && r.projetos[0].nome === 'CASA A' && r.projetos[0].notas.length >= 2);
    assert.ok(r.urls[ids.A.fotoDeNota]);
    assert.ok(!JSON.stringify(r).includes('MARCA-NOTA-PESSOAL-SIGILO'));
    r = await deve('GET', '/api/app/notas-todas', B);
    assert.deepStrictEqual(r.projetos, []);
    ok('todas juntas: só os projetos da própria conta, e nenhuma nota pessoal');

    const galeria = require('../lib/galeria');
    assert.ok(galeria.chavesDaGaleriaPorTipo(m.estado().galerias.find((g) => g.projetoId === 'pA')).fotos.includes(ids.A.fotoDeNota));
    ok('a foto da nota sai junto quando a Pasta do Cliente é excluída, e conta no espaço');
    console.log('OK teste_notas_fotos');
  } finally { m.fechar(); }
})().catch((e) => { console.error(e); process.exit(1); });
