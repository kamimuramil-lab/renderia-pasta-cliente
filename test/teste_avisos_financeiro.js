// Avisos do Financeiro (21/12/2026), por HTTP de verdade:
//  - vencimentos de 5, 3 e 1 dia e no dia chegam ao sino (rota de "Minhas tarefas") só para admin, e o valor só com a senha;
//  - item de orçamento que vira "fechado" (pelo escritório ou pelo cliente) cai em "RT para conferir"; os fechados antes não;
//  - "Não tem RT" e "Tem RT: lançar" tiram da lista; o aviso vai só para quem confere (Ajustes).
const assert = require('assert');
const calculo = require('../public/financeiro/calculo');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mais = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

(async () => {
  // ---- contas (sem servidor)
  const doc = { regras: [], pessoas: {}, pagos: {}, pagamentos: [], reembolsos: [], fixos: [], fixosPagos: {}, lancamentos: [
    { id: 'a1', tipo: 'S', desc: 'Aluguel', cat: 'Custo fixo', valor: 100, venc: '2027-01-04', pagoEm: '' },
    { id: 'a2', tipo: 'S', desc: 'Luz', cat: 'Custo fixo', valor: 100, venc: '2027-01-03', pagoEm: '' },
    { id: 'a3', tipo: 'E', desc: 'Paga', cat: 'Projeto', valor: 100, venc: '2026-12-31', pagoEm: '2026-12-20' }],
  contratos: [
    { id: 'c1', proj: 'CASA', parcelas: [{ id: 'p1', venc: '2026-12-31', valor: 500 }, { id: 'p2', venc: '2026-12-30', valor: 500 }], itens: [], time: [] },
    { id: 'c2', proj: 'SEM ASSINAR', passos: { gerado: '', enviado: '', assinado: '', projeto: '' }, parcelas: [{ id: 'p1', venc: '2026-12-26', valor: 1 }], itens: [], time: [] }] };
  const v = calculo.vencendo(doc, '2026-12-26');
  assert.deepStrictEqual(v.map((x) => [x.id, x.faltam]), [['pa|c1|p1', 5]]);
  assert.deepStrictEqual(calculo.vencendo(doc, '2026-12-29').map((x) => [x.id, x.faltam]), [['pa|c1|p2', 1], ['a2', 5]]);
  assert.deepStrictEqual(calculo.vencendo(doc, '2027-01-03').map((x) => [x.id, x.faltam]), [['a2', 0], ['a1', 1]]);
  ok('vencendo: só 5, 3, 1 dia e no dia; pago e contrato sem assinatura ficam de fora');

  const W = await montarMundo();
  try {
    const { deve, api, ids } = W;
    const A = ids.A;
    const fin = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const op = (o, dados) => deve('POST', '/api/app/financeiro', { ...fin, corpo: { op: o, dados } });
    const sino = (h = fin) => deve('GET', '/api/app/projetos-minhas/reembolsos', h);
    const hoje = hojeBr();

    // ---- vencimentos no sino
    const ct = (await op('contrato.criar', { proj: 'CASA Avisos', valor: 300000, parcelas: 3, primeiro: mais(hoje, 3) })).contrato;
    await op('contrato.passo', { contrato: ct, passo: 'antigo' });
    await op('lanc.criar', { tipo: 'S', desc: 'Conta de luz', cat: 'Custo fixo', valor: 25000, venc: hoje });
    let s = await sino();
    const receber = s.vencimentos.find((x) => x.contrato === ct);
    assert.ok(receber && receber.faltam === 3 && receber.tipo === 'E' && receber.valor === 100000 && receber.np === 1 && receber.nParcelas === 3, JSON.stringify(s.vencimentos));
    assert.ok(s.vencimentos.some((x) => x.desc === 'Conta de luz' && x.faltam === 0 && x.tipo === 'S'));
    const semSenha = await sino({ app: 'tokA', pessoa: A.pessoa });
    assert.ok(semSenha.vencimentos.length && semSenha.vencimentos.every((x) => x.valor === null), 'sem a senha, sem valor');
    const tokBia = (await deve('POST', '/api/app/equipe/entrar', { app: 'tokA', corpo: { pessoaId: A.pessoaId, pin: '1234' } })).token;
    assert.deepStrictEqual((await sino({ app: 'tokA', pessoa: tokBia })).vencimentos, [], 'quem não é admin não recebe');
    ok('vencimentos no sino: a receber e a pagar, valor só com a senha, nada para quem não é admin');

    // ---- RT para conferir
    const P = '/api/app/galeria/pA';
    let tela = await deve('GET', '/api/app/financeiro', fin);
    const antes = tela.rtsParaConferir.length;
    // o que já estava fechado antes não entra: simulado com um item fechado sem a marca de hora
    const est = W.estado(); const gA = est.galerias.find((g) => g.projetoId === 'pA');
    assert.ok(gA.orcamentos.itens.every((i) => i.status !== 'fechado' || !i.fechadoEm));
    await deve('PUT', `${P}/orcamentos/itens/${A.orcItemId}`, { app: 'tokA', corpo: { status: 'fechado' } });
    tela = await deve('GET', '/api/app/financeiro', fin);
    assert.strictEqual(tela.rtsParaConferir.length, antes + 1);
    const rt = tela.rtsParaConferir.find((x) => x.chave === 'pA|' + A.orcItemId);
    assert.ok(rt && rt.empresa === 'Loja X' && rt.item === 'Armário' && rt.proj === 'CASA A', JSON.stringify(rt));
    s = await sino();
    assert.ok(s.rts.some((x) => x.chave === rt.chave), 'todo admin recebe enquanto ninguém foi escolhido');
    assert.deepStrictEqual((await sino({ app: 'tokA', pessoa: tokBia })).rts, []);
    // a outra conta não vê nada disto
    const B = ids.B, finB = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    const rB = await api('GET', '/api/app/financeiro', finB);
    if (rB.status === 200) assert.ok(!(rB.json.rtsParaConferir || []).some((x) => x.chave === rt.chave));
    ok('item fechado pelo escritório cai em "RT para conferir", com empresa e projeto; só na conta dele');

    // "Tem RT: lançar" marca o item
    const r = await op('lanc.criar', { tipo: 'E', cat: 'RT', desc: 'Loja X', proj: 'CASA A', valor: 50000, venc: hoje, pago: true, rtDe: rt.chave });
    assert.ok(!r.rtsParaConferir.some((x) => x.chave === rt.chave));
    assert.strictEqual(r.dados.rtConferir.feitas[rt.chave].sit, 'tem');
    assert.strictEqual(r.dados.rtConferir.feitas[rt.chave].lanc, r.lancamento);
    ok('"Tem RT: lançar" lança a RT e tira o item da lista');

    // o cliente fecha outro pelo link dos orçamentos; "Não tem RT"; desfazer
    const outro = (await deve('POST', `${P}/orcamentos/itens`, { app: 'tokA', corpo: { item: 'Cortina', empresa: 'Loja Y', valor: '1.000,00', status: 'analise_cliente', categoriaId: A.orcCategoriaId } })).item.id;
    await deve('PUT', `/api/orcamentos/${A.linkOrc}/itens/${outro}/status`, { orc: A.tokOrc, corpo: { status: 'fechado' } });
    tela = await deve('GET', '/api/app/financeiro', fin);
    const rt2 = tela.rtsParaConferir.find((x) => x.chave === 'pA|' + outro);
    assert.ok(rt2 && rt2.valor === 100000, JSON.stringify(rt2));
    let m = await op('rt.conferir', { chave: rt2.chave, sit: 'sem' });
    assert.ok(!m.rtsParaConferir.some((x) => x.chave === rt2.chave));
    m = await op('rt.conferir', { chave: rt2.chave, sit: '' });
    assert.ok(m.rtsParaConferir.some((x) => x.chave === rt2.chave), 'desfazer volta para a lista');
    ok('fechado pelo cliente também entra; "Não tem RT" tira e dá para desfazer');

    // só quem confere recebe o aviso
    const ana = tela.pessoas.find((p) => p.admin).id;
    await assert.rejects(op('rt.quemConfere', { quem: A.pessoaId }), /admin/);
    await op('rt.quemConfere', { quem: ana });
    assert.ok((await sino()).rts.length > 0);
    // outro admin
    const caio = (await deve('POST', '/api/app/equipe/pessoas', { app: 'tokA', pessoa: A.pessoa, admin: A.admin, corpo: { nome: 'Caio Admin', admin: true, pin: '4321' } })).id;
    await op('rt.quemConfere', { quem: caio });
    assert.deepStrictEqual((await sino()).rts, [], 'a Ana não é mais quem confere');
    ok('o aviso vai só para quem confere (Ajustes); quem não é admin não pode ser escolhido');
  } finally { W.fechar(); }
  console.log('\nTudo certo: avisos do Financeiro.');
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
