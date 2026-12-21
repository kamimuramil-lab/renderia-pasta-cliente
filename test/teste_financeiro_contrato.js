// FINANCEIRO, etapa 4: o texto do contrato, os passos até "assinado", as parcelas acertadas ao conferir e o PDF assinado.
// Nomes, valores e documentos INVENTADOS.
const assert = require('assert');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

const PDF = Buffer.from('%PDF-1.4\n% inventado\n%%EOF\n');
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);

(async () => {
  const w = await montarMundo();
  try {
    const { A, B } = w.ids;
    const daA = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const daB = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    const rota = '/api/app/financeiro', prop = rota + '/propostas';
    const fazer = (quem, op, dados) => w.api('POST', rota, { ...quem, corpo: { op, dados } });
    const faz = async (op, dados) => { const r = await fazer(daA, op, dados); assert.strictEqual(r.status, 200, op + ': ' + r.texto); return JSON.parse(r.texto); };
    const recusa = async (op, dados, trecho, quem = daA) => { const r = await fazer(quem, op, dados); assert.ok(r.status >= 400, op + ' devia recusar: ' + r.texto.slice(0, 200)); if (trecho) assert.ok(r.texto.includes(trecho), op + ': ' + r.texto); return r.status; };
    const ct = (r, id) => r.dados.contratos.find((c) => c.id === id);
    const enviar = async (bytes, nome) => {
      const corpo = new FormData(); corpo.append('arquivo', new Blob([bytes]), nome);
      const r = await fetch(w.BASE + rota + '/anexo', { method: 'POST', headers: { 'x-sessao-token': 'tokA', 'x-pessoa-token': A.pessoa, 'x-admin-token': A.admin }, body: corpo });
      return (await r.json()).k;
    };

    // ---- o modelo do escritório
    await recusa('contrato.modelo', { texto: [] }, 'parágrafos');
    await recusa('contrato.modelo', { texto: 'texto corrido' }, 'parágrafos');
    let r = await faz('contrato.modelo', { texto: ['**CONTRATO**', 'Contratante: {{nome}}.', '  ', '{{lista}}'] });
    assert.deepStrictEqual(r.dados.modeloContrato, ['**CONTRATO**', 'Contratante: {{nome}}.', '{{lista}}']);
    r = await faz('contrato.modelo', { texto: null });
    assert.strictEqual(r.dados.modeloContrato, null);
    ok('o modelo do contrato é guardado, e dá para voltar ao de exemplo');

    // ---- contrato novo nasce sem passos feitos; texto corrigido vale só para ele
    const id = (await faz('contrato.criar', { proj: 'CASA 77', cliente: 'Fulana de Teste', valor: 100000, parcelas: 4, primeiro: '2026-03-10' })).contrato;
    r = await faz('contrato.texto', { contrato: id, texto: ['Só deste: {{valor}}', '{{lista}}'] });
    assert.deepStrictEqual(ct(r, id).texto, ['Só deste: {{valor}}', '{{lista}}']);
    assert.ok(ct(r, id).passos.gerado && !ct(r, id).passos.enviado);
    await recusa('contrato.passo', { contrato: id, passo: 'assinado' }, 'desconhecido');
    r = await faz('contrato.passo', { contrato: id, passo: 'enviado' });
    assert.ok(ct(r, id).passos.enviado);
    ok('gerar e enviar ficam anotados');

    // ---- acertar valor e parcelas: o recebido não muda, a soma confere, e quem foi enviado precisa ir de novo
    r = await faz('contrato.texto', { contrato: id });
    let p = ct(r, id).parcelas;
    await faz('parcela.pagar', { contrato: id, parcela: p[1].id, data: '2026-03-10', acertada: true });
    r = await faz('contrato.passo', { contrato: id, passo: 'enviado' });
    const abertas = (lista) => lista.map((x) => ({ id: x.id, venc: x.venc, valor: x.valor }));
    await recusa('contrato.parcelas', { contrato: id, valor: 100000, parcelas: abertas([p[1], p[0], p[2]]) }, 'recebida');
    await recusa('contrato.parcelas', { contrato: id, valor: 100000, parcelas: abertas([p[0], p[2]]) }, 'não somam');
    await recusa('contrato.parcelas', { contrato: id, valor: 100000, parcelas: abertas([p[0], p[0], p[2]]) });
    r = await faz('contrato.parcelas', { contrato: id, valor: 125000, parcelas: [{ id: p[0].id, venc: p[0].venc, valor: 25000 }, { id: p[2].id, venc: p[2].venc, valor: 25000 }, { id: p[3].id, venc: p[3].venc, valor: 25000 }, { id: '', venc: '2026-07-10', valor: 25000 }] });
    const c = ct(r, id);
    assert.deepStrictEqual([c.valor, c.parcelas.length, c.passos.enviado], [125000, 5, '']);
    assert.deepStrictEqual(c.parcelas.slice(0, 4).map((x) => x.id), p.map((x) => x.id), 'quem já existia fica no mesmo lugar');
    assert.ok(c.parcelas[1].pagoEm && c.parcelas[1].valor === 25000);
    ok('valor e parcelas acertados de uma vez, sem tocar no que já foi recebido');

    // ---- assinado: só PDF, o texto trava e o arquivo abre pelo endereço temporário
    const foto = await enviar(FOTO, 'x.jpg'), pdf = await enviar(PDF, 'assinado.pdf');
    await recusa('contrato.assinado', { contrato: id, anexo: foto }, 'PDF');
    await recusa('contrato.assinado', { contrato: id, anexo: 'financeiro/de-outro/' + 'a'.repeat(32) + '.pdf' });
    r = await faz('contrato.assinado', { contrato: id, anexo: pdf });
    assert.ok(ct(r, id).passos.assinado && ct(r, id).assinado.k === pdf && r.urls[pdf]);
    await recusa('contrato.texto', { contrato: id, texto: ['outro'] }, 'assinado');
    await recusa('contrato.passo', { contrato: id, passo: 'enviado' }, 'assinado');
    r = await faz('contrato.projeto', { contrato: id, projetoId: 'p123-abc', nome: 'CASA 77' });
    assert.ok(ct(r, id).passos.projeto && ct(r, id).projeto.id === 'p123-abc');
    await recusa('contrato.projeto', { contrato: id, projetoId: '../x', nome: 'CASA 77' }, 'inválido');
    await faz('contrato.assinado', { contrato: id });
    assert.ok((await fetch(w.BASE + new URL(r.urls[pdf], w.BASE).pathname + new URL(r.urls[pdf], w.BASE).search)).status >= 400, 'desfazer apaga o PDF');
    ok('o contrato assinado trava o texto, abre pelo link temporário e desfazer apaga o arquivo');

    // ---- contrato sem ficha do cliente: o escritório digita ao conferir
    const semFicha = (await faz('contrato.criar', { proj: 'CASA 78', valor: 50000, parcelas: 1, primeiro: '2026-03-10' })).contrato;
    const pessoa = { papel: 'Cliente em contrato', nome: 'Beltrano de Teste', cpf: '529.982.247-25', end: 'Rua Inventada, 9' };
    let s = await w.api('POST', prop, { ...daA, corpo: { op: 'ficha.corrigir', dados: { contrato: semFicha, ...pessoa } } });
    assert.strictEqual(s.status, 200, s.texto);
    const f = JSON.parse(s.texto).fichas[semFicha];
    assert.ok(f.pessoas.length === 1 && f.pessoas[0].cpf === pessoa.cpf && !f.aberta, 'sem abrir o link da ficha');
    assert.ok((await w.api('POST', prop, { ...daA, corpo: { op: 'ficha.corrigir', dados: { contrato: semFicha, ...pessoa } } })).status === 409);
    assert.ok((await w.api('POST', prop, { ...daA, corpo: { op: 'ficha.corrigir', dados: { contrato: 'ct_nao_existe', ...pessoa } } })).status === 404);
    ok('contrato feito à mão também é preenchido, e o CPF não abre o link do cliente');

    // ---- a outra conta não alcança nada disto
    for (const [op, dados] of [['contrato.texto', { contrato: id, texto: ['x'] }], ['contrato.passo', { contrato: id, passo: 'enviado' }], ['contrato.parcelas', { contrato: id, valor: 1, parcelas: [] }], ['contrato.assinado', { contrato: id, semArquivo: true }], ['contrato.projeto', { contrato: id, projetoId: 'p1', nome: 'x' }]]) {
      await recusa(op, dados, 'não encontrado', daB);
    }
    assert.ok((await w.api('POST', prop, { ...daB, corpo: { op: 'ficha.corrigir', dados: { contrato: semFicha, ...pessoa } } })).status === 404);
    ok('outra conta não mexe no contrato');
    console.log('\nTUDO OK - contrato, passos e assinatura');
  } finally { await w.fechar(); }
})().catch((e) => { console.error(e); process.exit(1); });
