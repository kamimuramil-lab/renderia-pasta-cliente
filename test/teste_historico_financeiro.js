// Trazer o histórico de outro sistema (21/12/2026), por HTTP de verdade: conferir não grava, trazer soma sem mexer no que há,
// repetido não entra, desfazer tira só o que veio, comparar aponta o que falta de cada lado, e uma conta não toca na outra.
const assert = require('assert');
const fs = require('fs');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

(async () => {
  const W = await montarMundo();
  try {
    const { deve, api, ids } = W, A = ids.A, hoje = hojeBr(), ano = String(Number(hoje.slice(0, 4)) - 1);
    const fin = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const op = (o, dados) => deve('POST', '/api/app/financeiro', { ...fin, corpo: { op: o, dados } });
    const recusa = async (o, dados, trecho, h = fin) => { const r = await api('POST', '/api/app/financeiro', { ...h, corpo: { op: o, dados } }); assert.ok(r.status >= 400 && r.status < 500, o + ': ' + r.status + r.texto.slice(0, 200)); if (trecho) assert.ok(r.texto.includes(trecho), r.texto.slice(0, 200)); return r.status; };
    const tela = async () => (await deve('GET', '/api/app/financeiro', fin)).dados, props = async () => (await deve('GET', '/api/app/financeiro/propostas', fin)).propostas;

    await op('conta.salvar', { nome: 'Banco daqui', saldo: 12345, desde: hoje });
    const idConta = (await tela()).contas.find((c) => c.nome === 'Banco daqui').id;
    await op('lanc.criar', { tipo: 'S', desc: 'Luz lançada aqui', cat: 'Custo fixo', valor: 7777, venc: ano + '-08-03', pago: true, conta: idConta });
    const arquivo = {
      formato: 'renderia-historico', versao: 1, de: 'Sistema X', anosFechados: [ano],
      contas: [{ nome: 'Banco X', saldo: 500, desde: hoje }, { nome: 'Cofre', saldo: 0, desde: hoje, fora: true }],
      lancamentos: [
        { orig: '1', tipo: 'S', desc: 'Luz', cat: 'Custo fixo', valor: 7777, venc: ano + '-08-01', pagoEm: ano + '-08-01', conta: 'Banco X' }, // parece a que já está aqui
        { orig: '2', tipo: 'E', desc: '<b>RT</b>', cat: 'RT', valor: 900, venc: ano + '-02-01', pagoEm: ano + '-02-02', conta: '', invasor: 'x' },
        { orig: '3', tipo: 'T', desc: 'Guardar', valor: 100, venc: ano + '-03-01', pagoEm: ano + '-03-01', conta: 'Banco X', destino: 'Cofre' },
        { orig: '4', tipo: 'S', desc: 'A pagar', cat: 'Impostos', valor: 300, venc: hoje, pagoEm: '' }],
      semPrevisao: [{ orig: 's1', desc: 'Projeto parado (4/6)', cat: 'Projeto', proj: 'CASA HIST', valor: 2600, obs: 'pausado', invasor: 'x' }],
      contratos: [{ orig: 'c1', proj: 'CASA HIST', cliente: 'Cliente Inventada', tipo: 'Interiores', criadoEm: ano + '-01-10', valor: 2000, parcelas: [{ orig: '5', venc: ano + '-01-10', valor: 1000, pagoEm: ano + '-01-11', conta: 'Banco X' }, { orig: '6', venc: hoje, valor: 1000, pagoEm: '' }] }],
      propostas: [
        { orig: 'p1', nome: 'Cliente Inventada', proj: 'CASA HIST', status: 'fechou', chegou: ano + '-01-02', fechouEm: ano + '-01-10', valor: 2000, m2: 80, contratoOrig: 'c1', comentarios: [{ n: 'Fulana', em: ano + '-01-03T10:00:00Z', texto: 'Ficou pronto' }] },
        { orig: 'p2', nome: 'Pessoa Que Desistiu', status: 'nao', chegou: ano + '-02-02', valor: 5000 }]
    };
    const antes = JSON.stringify(await tela()), antesP = JSON.stringify(await props());

    const { resumo: r } = await op('historico.conferir', { arquivo });
    assert.deepStrictEqual([r.lancamentos, r.nIguais, r.contratos, r.parcelas, r.propostas, r.naoFecharam], [3, 1, 1, 2, 2, 1]);
    assert.strictEqual(r.iguais[0].aqui, 'Luz lançada aqui');
    assert.strictEqual(JSON.stringify(await tela()), antes);
    ok('conferir: conta o que entra, aponta o repetido e não grava nada');

    const ruim = (muda) => { const a = JSON.parse(JSON.stringify(arquivo)); muda(a); return a; };
    await recusa('historico.trazer', { arquivo: { x: 1 } }, 'não é um arquivo');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.lancamentos[1].valor = -5; }) }, 'sem valor');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.lancamentos[1].orig = '1'; }) }, 'repetido');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.semPrevisao[0].orig = '1'; }) }, 'repetido');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.semPrevisao[0].valor = 0; }) }, 'sem valor');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.lancamentos[1].cat = '__proto__'; }) }, 'categoria');
    await recusa('historico.trazer', { arquivo: ruim((a) => { a.lancamentos[1].pagoEm = '2099-01-01'; }) }, 'futuro');
    await recusa('historico.trazer', { arquivo, contas: { 'Banco X': 'cb_naoexiste' } }, 'Conta não encontrada');
    assert.ok([401, 403].includes(await recusa('historico.trazer', { arquivo }, '', { app: 'tokA', pessoa: A.pessoa })), 'sem a senha');
    assert.strictEqual(JSON.stringify(await tela()), antes); assert.strictEqual(JSON.stringify(await props()), antesP);
    ok('arquivo com um item errado, ou sem a senha de admin: nada entra');

    await op('historico.trazer', { arquivo, contas: { 'Banco X': idConta } });
    let d = await tela(), p = await props();
    const velho = JSON.parse(antes);
    for (const x of velho.lancamentos) assert.deepStrictEqual(d.lancamentos.find((y) => y.id === x.id), x);
    for (const x of velho.contratos) assert.deepStrictEqual(d.contratos.find((y) => y.id === x.id), x);
    assert.deepStrictEqual(d.contas.find((c) => c.id === idConta), velho.contas.find((c) => c.id === idConta), 'a conta daqui não muda');
    assert.ok(!d.contas.some((c) => c.nome === 'Banco X') && d.contas.some((c) => c.nome === 'Cofre' && c.fora));
    const rt = d.lancamentos.find((x) => x.orig === '2');
    assert.ok(rt && !('invasor' in rt) && !d.lancamentos.some((x) => x.orig === '1'));
    const c = d.contratos.find((x) => x.orig === 'c1');
    assert.ok(c.parcelas[0].conta === idConta && !c.itens.length && p.find((x) => x.orig === 'p1').contrato === c.id);
    assert.strictEqual(p.find((x) => x.orig === 'p2').status, 'nao');
    assert.deepStrictEqual(d.anosFechados, [ano]);
    assert.deepStrictEqual(d.semPrevisao.map((x) => [x.orig, x.valor, x.cat, x.obs, 'invasor' in x]), [['s1', 2600, 'Projeto', 'pausado', false]]);
    assert.deepStrictEqual(require('../public/financeiro/calculo').comissoes({ ...d, contratos: [c], lancamentos: d.lancamentos.filter((x) => x.orig), reembolsos: [] }), [], 'não gera comissão');
    await recusa('historico.trazer', { arquivo }, 'Já há um histórico');
    assert.strictEqual((await op('historico.conferir', { arquivo })).resumo.jaTrazidos, 7);
    ok('trazer: soma sem mudar o que havia, usa a conta escolhida, liga proposta e contrato, sem comissão, uma vez só');

    const mudado = ruim((a) => { a.lancamentos.push({ orig: '9', tipo: 'S', desc: 'Só lá', cat: 'Custo fixo', valor: 4242, venc: ano + '-09-01', pagoEm: ano + '-09-01' }); });
    const { comparacao: k } = await op('historico.comparar', { arquivo: mudado, de: ano + '-01-01', ate: ano + '-12-31' });
    assert.deepStrictEqual([k.iguais, k.soLa.map((x) => x.desc), k.outroDia], [3, ['Só lá'], 1]);
    assert.ok(!k.soAqui.some((x) => /Luz|RT/.test(x.desc)));
    ok('comparar: acha o que só existe de um lado e o que mudou de dia');

    // o que é lançado aqui depois de trazer sobrevive ao desfazer
    const novo = (await op('lanc.criar', { tipo: 'S', desc: 'Depois', cat: 'Custo fixo', valor: 50, venc: hoje })).lancamento;
    await op('historico.desfazer', {});
    d = await tela(); p = await props();
    assert.deepStrictEqual(d.semPrevisao, []);
    assert.ok(!d.trazido && !d.lancamentos.some((x) => x.orig) && !d.contratos.some((x) => x.orig) && !p.some((x) => x.orig) && !d.contas.some((x) => x.nome === 'Cofre'));
    assert.ok(d.lancamentos.some((x) => x.id === novo) && !(d.anosFechados || []).length);
    assert.deepStrictEqual(d.lancamentos.filter((x) => x.id !== novo), velho.lancamentos); assert.deepStrictEqual(d.contratos, velho.contratos); assert.strictEqual(JSON.stringify(p), antesP);
    await recusa('historico.desfazer', {}, 'Não há histórico');
    ok('desfazer: volta como era, e o que foi lançado aqui fica');
  } finally { W.fechar(); }
  console.log('\nTudo certo: histórico do Financeiro.');
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
