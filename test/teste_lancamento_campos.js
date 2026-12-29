// Lançamento (21/12/2026), por HTTP de verdade: favorecido, quem lançou, entrada/saída parcelada e ano fechado (só consulta).
const assert = require('assert');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

(async () => {
  const W = await montarMundo();
  try {
    const { deve, api, ids } = W;
    const A = ids.A;
    const fin = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const op = (o, dados) => deve('POST', '/api/app/financeiro', { ...fin, corpo: { op: o, dados } });
    const recusa = async (o, dados, trecho) => { const r = await api('POST', '/api/app/financeiro', { ...fin, corpo: { op: o, dados } }); assert.ok(r.status >= 400, o + ' devia recusar: ' + r.texto.slice(0, 200)); if (trecho) assert.ok(r.texto.includes(trecho), r.texto.slice(0, 200)); };
    const tela = () => deve('GET', '/api/app/financeiro', fin);
    const lanc = async (id) => (await tela()).dados.lancamentos.find((x) => x.id === id);
    const hoje = hojeBr(), ano = hoje.slice(0, 4), passado = String(Number(ano) - 1);

    // ---- favorecido e quem lançou
    const id1 = (await op('lanc.criar', { tipo: 'S', desc: 'Tinta', cat: 'Custo variável', valor: 5000, venc: hoje, fav: '  Loja de Tintas  ' })).lancamento;
    let a = await lanc(id1);
    assert.strictEqual(a.fav, 'Loja de Tintas');
    assert.ok(a.por && a.criadoEm === hoje, JSON.stringify(a));
    await op('lanc.mudar', { id: id1, fav: '' });
    assert.ok(!('fav' in (await lanc(id1))));
    const idT = (await tela()).dados.contas.length;
    assert.strictEqual(typeof idT, 'number');
    ok('favorecido gravado, limpo e apagado; quem lançou e quando ficam guardados');

    // ---- parcelado: o valor é o total, uma parcela por mês, só a 1ª paga
    const r = (await op('lanc.criar', { tipo: 'S', desc: 'Notebook', cat: 'Investimento', valor: 100000, venc: hoje, vezes: 3, pago: true, fav: 'Loja X' }));
    assert.strictEqual(r.lancamentos.length, 3);
    const ps = (await tela()).dados.lancamentos.filter((x) => r.lancamentos.includes(x.id)).sort((x, y) => x.np - y.np);
    assert.deepStrictEqual(ps.map((x) => x.desc), ['Notebook (1/3)', 'Notebook (2/3)', 'Notebook (3/3)']);
    assert.strictEqual(ps.reduce((s, x) => s + x.valor, 0), 100000);
    assert.ok(ps[0].pagoEm === hoje && !ps[1].pagoEm && !ps[2].pagoEm);
    assert.ok(ps.every((x) => x.grupo === ps[0].grupo && x.nParcelas === 3 && x.fav === 'Loja X'));
    assert.ok(ps[1].venc.slice(0, 7) > ps[0].venc.slice(0, 7) && ps[2].venc.slice(0, 7) > ps[1].venc.slice(0, 7));
    await recusa('lanc.criar', { tipo: 'T', desc: 'x', valor: 300, venc: hoje, vezes: 2 }, 'não se parcelam');
    await recusa('lanc.criar', { tipo: 'S', desc: 'x', cat: 'Custo fixo', valor: 300, venc: hoje, vezes: 200 }, 'de 1 a 120');
    ok('parcelado: total dividido, um por mês, só a 1ª paga; transferência e mais de 120 recusados');

    // ---- ano fechado
    const velho = (await op('lanc.criar', { tipo: 'E', desc: 'Antigo', cat: 'Outras entradas', valor: 1000, venc: passado + '-03-10', pago: true })).lancamento;
    const aberto = (await op('lanc.criar', { tipo: 'S', desc: 'Antigo em aberto', cat: 'Custo fixo', valor: 700, venc: passado + '-05-10' })).lancamento;
    await recusa('ano.fechar', { ano: String(Number(ano) + 1) }, 'já começou');
    await op('ano.fechar', { ano: passado, fechado: true });
    assert.deepStrictEqual((await tela()).dados.anosFechados, [passado]);
    await recusa('lanc.mudar', { id: velho, desc: 'Mudei' }, 'está fechado');
    await recusa('lanc.desfazer', { id: velho }, 'está fechado');
    await recusa('lanc.excluir', { id: velho }, 'está fechado');
    await recusa('lanc.criar', { tipo: 'S', desc: 'Novo no ano velho', cat: 'Custo fixo', valor: 100, venc: passado + '-06-01' }, 'está fechado');
    await recusa('lanc.mudar', { id: id1, venc: passado + '-06-01' }, 'está fechado');
    await recusa('lanc.pagar', { id: aberto, data: passado + '-12-30' }, 'está fechado');
    await op('lanc.pagar', { id: aberto, data: hoje }); // em aberto de um ano fechado: paga-se hoje, no ano aberto
    assert.strictEqual((await lanc(aberto)).pagoEm, hoje);
    assert.strictEqual((await lanc(velho)).desc, 'Antigo');
    await op('ano.fechar', { ano: passado, fechado: false });
    await op('lanc.mudar', { id: velho, desc: 'Mudei' });
    assert.strictEqual((await lanc(velho)).desc, 'Mudei');
    ok('ano fechado: nada muda nele (criar, mudar, pagar com data nele, desfazer, excluir); aberto de novo, volta a mudar');

    // ---- empréstimo: mexe no saldo, não é receita nem despesa, e diz quanto falta por pessoa
    const K = require('../public/financeiro/calculo');
    const saude0 = K.somaMeses(K.caixaMeses((await tela()).dados, hoje), [hoje.slice(0, 7)]);
    const emp = (tipo, valor, fav, pago = true) => op('lanc.criar', { tipo, desc: 'Empréstimo', cat: 'Empréstimo', valor, venc: hoje, pago, fav });
    await recusa('lanc.criar', { tipo: 'E', desc: 'x', cat: 'Empréstimo', valor: 100, venc: hoje }, 'Favorecido');
    await recusa('fixo.criar', { desc: 'x', cat: 'Empréstimo', valor: 100, dia: 5 }, 'não é fixo');
    await emp('E', 1000000, 'José Banco'); await emp('S', 300000, 'jose banco'); await emp('S', 200000, 'José Banco', false);
    await emp('S', 50000, 'Amigo'); await emp('E', 7000, 'Quitada'); const q = (await emp('S', 7000, 'Quitada')).lancamento;
    await recusa('lanc.mudar', { id: q, fav: '' }, 'Favorecido');
    const doc = (await tela()).dados;
    assert.deepStrictEqual(K.emprestimos(doc, hoje).map((x) => [x.nome, x.falta]), [['jose banco', 700000], ['Amigo', -50000], ['Quitada', 0]]);
    for (const x of K.emprestimos(doc, hoje)) {
      const soma = (t) => x.vezes.filter((v) => v.tipo === t).reduce((n, v) => n + v.valor, 0), dias = x.vezes.map((v) => v.dia);
      assert.deepStrictEqual([soma('E'), soma('S')], [x.entrou, x.saiu], 'as datas somam o total');
      assert.deepStrictEqual(dias, [...dias].sort(), 'do mais antigo para o mais novo');
    }
    const s1 = K.somaMeses(K.caixaMeses(doc, hoje), [hoje.slice(0, 7)]);
    assert.deepStrictEqual([s1.entrou, s1.saiu, s1.lucro], [saude0.entrou, saude0.saiu, saude0.lucro]);
    assert.strictEqual(s1.sobrou - saude0.sobrou, 650000);
    assert.ok(!s1.e['Empréstimo'] && !s1.s['Empréstimo']);
    ok('empréstimo: falta por pessoa (acento e maiúscula não separam; vale a grafia mais recente), em aberto não abate, fora do lucro, dentro do caixa; exige o nome');
  } finally { W.fechar(); }
})().catch((e) => { console.error(e); process.exit(1); });
