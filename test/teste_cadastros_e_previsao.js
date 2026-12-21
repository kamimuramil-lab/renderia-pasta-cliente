// Cadastros do cliente e previsão de comissões (21/12/2026), por HTTP de verdade:
//  - a prévia dos links (Instagram, WhatsApp) leva o nome do link e do escritório e a imagem da conta, já no HTML;
//  - o 2º cadastro (ficha do contrato) não pergunta de novo o que o 1º já tem: a página recebe só QUAIS campos (nunca o valor);
//  - o Financeiro oferece os projetos das Tarefas também (lista de projeto da RT);
//  - a previsão de comissões das parcelas ainda não pagas (não entra no "a pagar").
const assert = require('assert');
const calculo = require('../public/financeiro/calculo');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

(async () => {
  const W = await montarMundo();
  try {
    const { BASE, deve, ids } = W;
    const A = ids.A;
    const fin = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const prop = (op, dados) => deve('POST', '/api/app/financeiro/propostas', { ...fin, corpo: { op, dados } });
    const pagina = async (url) => (await fetch(BASE + url)).text();
    const meta = (html, p) => (new RegExp(`property="og:${p}" content="([^"]*)"`).exec(html) || [])[1];

    // ---- o pedido virou contrato: a ficha dele
    const pid = (await prop('prop.nova', { nome: 'Carla Teste Silva', fone: '(11) 91234-5678', email: 'carla@teste.invalid', end: 'Rua Exemplo, 10' })).proposta;
    const fechou = await prop('prop.fechar', { id: pid, contrato: { proj: 'CASA Complemento', cliente: 'Carla Teste Silva', valor: 100000, parcelas: 1, primeiro: '2026-12-30' } });
    const token = fechou.fichas[fechou.contrato].token;
    assert.ok(token, 'a ficha nasce aberta quando a proposta fecha');

    // ---- 1. prévia do link
    let html = await pagina('/ficha/' + token);
    assert.strictEqual(meta(html, 'title'), 'Cadastro para o contrato · Escritório A');
    assert.ok(/\/marca\?h=/.test(meta(html, 'image')) || /logo\.jpg$/.test(meta(html, 'image')), meta(html, 'image'));
    assert.ok(html.includes('<title>Cadastro para o contrato · Escritório A</title>'));
    const formToken = (await deve('GET', '/api/app/financeiro/propostas', fin)).formulario.token;
    html = await pagina('/pedido/' + formToken);
    assert.strictEqual(meta(html, 'title'), 'Cadastro · Escritório A');
    html = await pagina('/ficha/' + 'f'.repeat(56));
    assert.strictEqual(meta(html, 'title'), 'Cadastro para o contrato', 'link que não vale: título sem nome de ninguém');
    const marca = await fetch(BASE + '/marca?h=' + token + '&l=1', { redirect: 'manual' });
    assert.ok([200, 302].includes(marca.status));
    ok('prévia dos dois cadastros com o nome do link e do escritório, já no HTML (o Instagram não roda script)');

    // ---- 2. o 2º cadastro completa o 1º
    let capa = await deve('GET', '/api/publico/ficha/' + token);
    assert.deepStrictEqual([...capa.jaTemos].sort(), ['email', 'fone', 'nome', 'obra']);
    assert.strictEqual(capa.escritorio, 'Escritório A');
    const texto = JSON.stringify(capa);
    for (const valor of ['Carla', '91234', 'carla@', 'Rua Exemplo']) assert.ok(!texto.includes(valor), 'a página não recebe o que já foi enviado: ' + valor);
    const form = new FormData();
    for (const [k, v] of Object.entries({ papel: 'Cliente em contrato', rg: '12.345.678-9', cpf: '529.982.247-25', nasc: '1985-02-03', end: 'Rua de Casa, 5' })) form.append(k, v);
    await deve('POST', '/api/publico/ficha/' + token, { form });
    const ficha = (await deve('GET', '/api/app/financeiro/propostas', fin)).fichas[fechou.contrato];
    const p = ficha.pessoas[0];
    assert.deepStrictEqual([p.nome, p.fone, p.email, p.obra, p.end], ['Carla Teste Silva', '(11) 91234-5678', 'carla@teste.invalid', 'Rua Exemplo, 10', 'Rua de Casa, 5']);
    capa = await deve('GET', '/api/publico/ficha/' + token);
    assert.deepStrictEqual(capa.jaTemos, [], 'o cônjuge (ou o segundo cliente) preenche tudo');
    const semNome = new FormData();
    for (const [k, v] of Object.entries({ papel: 'Cliente em contrato', rg: '1', cpf: '529.982.247-25', nasc: '1985-02-03', end: 'x' })) semNome.append(k, v);
    const r = await fetch(BASE + '/api/publico/ficha/' + token, { method: 'POST', body: semNome });
    assert.strictEqual(r.status, 400, 'o segundo "cliente em contrato" não herda o nome do primeiro');
    ok('2º cadastro: pede só o que falta, o servidor completa com o 1º, e a página nunca recebe os valores');

    // ---- 3. projetos da RT: os das Tarefas também
    const v = await deve('GET', '/api/app/financeiro', fin);
    assert.ok(v.projetos.includes('Projeto do A') && v.projetos.includes('CASA Complemento'), JSON.stringify(v.projetos));
    ok('a lista de projeto do Financeiro traz os projetos das Tarefas e os dos contratos');
    // projeto arquivado sai da lista, também o contrato com o mesmo nome
    await deve('POST', '/api/app/projetos', { ...fin, corpo: { id: 'pj_arquivado01', nome: 'CASA Arquivada', etapas: [{ id: 'E0', nome: 'Conceitual' }], tarefas: [] } });
    await prop('prop.fechar', { id: (await prop('prop.nova', { nome: 'Outro Cliente' })).proposta, contrato: { proj: 'CASA Arquivada', cliente: 'Outro Cliente', valor: 100000, parcelas: 1, primeiro: '2026-12-30' } });
    assert.ok((await deve('GET', '/api/app/financeiro', fin)).projetos.includes('CASA Arquivada'));
    await deve('POST', '/api/app/arquivados', { app: 'tokA', corpo: { projetos: { pj_arquivado01: { arquivado: true, em: new Date().toISOString() } } } });
    const depois = (await deve('GET', '/api/app/financeiro', fin)).projetos;
    assert.ok(!depois.includes('CASA Arquivada') && depois.includes('Projeto do A'), JSON.stringify(depois));
    ok('projeto arquivado não aparece na lista (nem pelo nome do contrato)');
  } finally { W.fechar(); }

  // ---- 4. previsão de comissões (contas, sem servidor)
  const doc = {
    regras: [], pessoas: {}, pagos: {}, reembolsos: [], lancamentos: [],
    contratos: [{ id: 'c1', proj: 'CASA', time: ['a', 'b'], itens: [{ id: 'i1', nome: 'Etapa', pct: 2, modo: 'pessoa', hist: [{ quem: 'a', de: '2026-01-01' }] }, { id: 'i2', nome: 'Equipe', pct: 4, modo: 'time', hist: [] }],
      parcelas: [{ id: 'p1', venc: '2026-11-10', valor: 100000, pagoEm: '2026-11-10' }, { id: 'p2', venc: '2027-01-10', valor: 100000 }, { id: 'p3', venc: '2026-12-01', valor: 100000 }] }]
  };
  const prev = calculo.comissoesPrevistas(doc, '2026-12-21');
  assert.ok(prev.every((x) => x.previsao && !x.paga));
  assert.deepStrictEqual(prev.filter((x) => x.parcelaId === 'p2').map((x) => [x.quem, x.valor, x.mes]), [['a', 2000, '2027-02'], ['a', 2000, '2027-02'], ['b', 2000, '2027-02']]);
  assert.strictEqual(prev.find((x) => x.parcelaId === 'p3').mes, '2027-01', 'parcela atrasada: conta como paga hoje');
  assert.ok(!prev.some((x) => x.parcelaId === 'p1'), 'parcela já paga não é previsão');
  assert.ok(calculo.aPagar(calculo.comissoes(doc), 'a', '2027-12').every((x) => x.parcelaId === 'p1'), 'a previsão não entra no "a pagar"');
  assert.strictEqual(calculo.saude(doc, '2026-12-21').comissoesPrevistas, calculo.soma(prev));
  ok('previsão: as parcelas não pagas geram comissões em cinza, fora do "a pagar", e somam na Saúde');
  console.log('\nTudo certo: cadastros e previsão.');
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
