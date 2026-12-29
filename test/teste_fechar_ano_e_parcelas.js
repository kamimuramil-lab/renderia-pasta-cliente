// 23/12/2026, por HTTP de verdade e com valores INVENTADOS: fechar o ano com o saldo do banco, várias parcelas de uma vez, contrato
// ligado ao projeto e proposta nova completa. A conta B nunca alcança o que é da A.
const assert = require('assert');
const calculo = require('../public/financeiro/calculo');
const { MASCARAS } = require('../public/assets/js/mascara-campos');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

// ---- parcelas de um sistema antigo, só pelo nome "(3/4)"
{
  const p = (id, desc, venc, extra = {}) => ({ id, origem: 'avulso', tipo: 'S', desc, proj: '', valor: 100, venc, pagoEm: '', ...extra });
  const l = [p('a1', 'Seguro (1/3)', '2025-10-10'), p('a2', 'Seguro (2/3)', '2025-11-10'), p('a3', 'Seguro (3/3)', '2025-12-10'),
    p('b1', 'Seguro (1/3)', '2026-10-10'), p('b2', 'Seguro (2/3)', '2026-11-10'), p('b3', 'Seguro (3/3)', '2026-12-10'), p('c1', 'Seguro (1/2)', '2026-10-10'), p('d', 'Luz', '2026-10-10')];
  assert.deepStrictEqual(calculo.parcelasDe(l[4], l).map((x) => x.id), ['b1', 'b2', 'b3'], 'a mesma conta do ano anterior não se mistura');
  assert.deepStrictEqual(calculo.parcelasDe(l[2], l).map((x) => x.id), ['a1', 'a2', 'a3']);
  assert.deepStrictEqual([calculo.parcelasDe(l[6], l), calculo.parcelasDe(l[7], l)], [[], []], 'sozinha não vira série');
  assert.deepStrictEqual(calculo.parcelasDe({ ...l[4], origem: 'fixo' }, l), []);
  ok('parcelas de outro sistema: junta a série certa pelo nome e pelo mês');
}
// ---- formatação
assert.deepStrictEqual(['1', '11', '119', '1132345678', '11912345678', '+351 912 345 678', '11912345678 / 1132345678', 'Ana 11912345678'].map(MASCARAS.fone), ['(1', '(11', '(11) 9', '(11) 3234-5678', '(11) 91234-5678', '+351 912 345 678', '11912345678 / 1132345678', 'Ana 11912345678']);
assert.deepStrictEqual([MASCARAS.doc('52998224725'), MASCARAS.doc('11222333000181'), MASCARAS.cep('01310100')], ['529.982.247-25', '11.222.333/0001-81', '01310-100']);
ok('telefone, CPF, CNPJ e CEP formatados');

(async () => {
  const W = await montarMundo();
  try {
    const { deve, api, ids } = W;
    const conta = (letra, t) => {
      const f = { app: t, pessoa: ids[letra].pessoa, admin: ids[letra].admin };
      return {
        op: (o, dados) => deve('POST', '/api/app/financeiro', { ...f, corpo: { op: o, dados } }),
        recusa: async (o, dados, trecho) => { const r = await api('POST', '/api/app/financeiro', { ...f, corpo: { op: o, dados } }); assert.ok(r.status >= 400 && r.texto.includes(trecho), `${o}: ${r.status} ${r.texto.slice(0, 200)}`); },
        ver: async () => (await deve('GET', '/api/app/financeiro', f)),
        prop: (o, dados) => deve('POST', '/api/app/financeiro/propostas', { ...f, corpo: { op: o, dados } })
      };
    };
    const A = conta('A', 'tokA'), B = conta('B', 'tokB');
    const hoje = (await A.ver()).hoje, ano = hoje.slice(0, 4), passado = String(Number(ano) - 1), antigo = String(Number(ano) - 2);
    const saldo = async (dia, id) => calculo.saldos((await A.ver()).dados, dia)[id];

    // ---- fechar o ano com o que tem no banco
    await A.op('conta.salvar', { nome: 'Banco Um', saldo: 10000, desde: antigo + '-01-01' });
    const c1 = (await A.ver()).dados.contas.find((c) => c.nome === 'Banco Um').id;
    const lanca = async (tipo, valor, venc) => (await A.op('lanc.criar', { tipo, desc: 'X', cat: tipo === 'E' ? 'Outras entradas' : 'Custo variável', valor, venc, pago: true, conta: c1 })).lancamento;
    await lanca('E', 5000, antigo + '-06-10'); await lanca('S', 2000, passado + '-06-10'); await lanca('E', 700, ano + '-01-01');
    assert.deepStrictEqual([await saldo(passado + '-12-31', c1), await saldo(hoje, c1)], [13000, 13700]);
    if (!hoje.endsWith('-12-31')) await A.recusa('ano.fechar', { ano, saldos: { [c1]: 1 } }, 'ainda não acabou');
    await A.recusa('ano.fechar', { ano: passado, saldos: { [c1]: 1.5 } }, 'saldo');
    assert.deepStrictEqual((await A.ver()).dados.anosFechados || [], [], 'recusado não fecha');
    await A.op('ano.fechar', { ano: passado, saldos: { [c1]: 12500, inexistente: 5 } });
    let d = (await A.ver()).dados;
    assert.deepStrictEqual(d.fechamentos[passado].contas, [{ conta: c1, nome: 'Banco Um', calculado: 13000, banco: 12500 }]);
    assert.strictEqual(await saldo(hoje, c1), 13200, 'o ano novo parte do banco: 12500 + 700');
    assert.deepStrictEqual([await saldo(passado + '-12-31', c1), await saldo(antigo + '-12-31', c1)], [13000, 15000], 'o ano velho continua como era');
    assert.strictEqual(d.lancamentos.length, 3, 'nenhum lançamento inventado para a diferença');
    // o histórico do gráfico da Saúde não perde os meses do ano fechado
    const sd = calculo.saude(d, ano + '-02-10').historico; assert.ok(sd.every((x) => x.saldo !== null) && sd.find((x) => x.mes === passado + '-12').saldo === 13000);
    const daTela = (c) => ({ ...c, id: c.id });
    await A.recusa('conta.salvar', { ...daTela(d.contas.find((c) => c.id === c1)), desde: antigo + '-01-01' }, 'ano fechado');
    await A.op('conta.salvar', { ...daTela(d.contas.find((c) => c.id === c1)), nome: 'Banco 1' });
    await A.op('ano.fechar', { ano: antigo }); // um ano mais velho, sem saldo: não mexe nas contas
    assert.strictEqual(await saldo(hoje, c1), 13200);
    await A.op('ano.fechar', { ano: passado, fechado: false });
    d = (await A.ver()).dados;
    const um = d.contas.find((c) => c.id === c1);
    assert.deepStrictEqual([um.saldo, um.desde, um.nome, d.fechamentos], [10000, antigo + '-01-01', 'Banco 1', {}], 'reabrir devolve o começo de antes');
    assert.strictEqual(await saldo(hoje, c1), 13700);
    // dois anos fechados com o saldo do banco: só o mais novo reabre
    await A.op('ano.fechar', { ano: antigo, fechado: false });
    await A.op('ano.fechar', { ano: antigo, saldos: { [c1]: 14000 } }); await A.op('ano.fechar', { ano: passado, saldos: { [c1]: -300 } });
    assert.deepStrictEqual([await saldo(antigo + '-12-31', c1), await saldo(passado + '-12-31', c1), await saldo(hoje, c1)], [15000, 12000, 400]);
    await A.recusa('ano.fechar', { ano: antigo, fechado: false }, 'mais novo');
    ok('fechar o ano: o novo parte do banco, a diferença fica no velho, reabrir desfaz');

    // ---- várias parcelas de uma vez
    const depois = String(Number(ano) + 1);
    const r = await A.op('lanc.criar', { tipo: 'S', desc: 'Curso', cat: 'Investimento', valor: 40000, venc: depois + '-01-31', vezes: 4 });
    const itens = r.lancamentos.map((id, i) => ({ id, venc: `${depois}-0${i + 3}-15`, valor: 9000 + i }));
    await A.recusa('parcelas.mudar', { itens: [itens[0], { id: itens[1].id, valor: 0 }] }, 'valor');
    const dela = async () => (await A.ver()).dados.lancamentos.filter((x) => r.lancamentos.includes(x.id)).sort((x, y) => x.np - y.np);
    assert.strictEqual((await dela())[0].valor, 10000, 'uma errada: nenhuma muda');
    await A.op('parcelas.mudar', { itens });
    assert.deepStrictEqual((await dela()).map((x) => [x.venc, x.valor]), itens.map((i) => [i.venc, i.valor]));
    await A.recusa('parcelas.mudar', { itens: [{ id: itens[0].id, venc: passado + '-05-01' }] }, 'fechado');
    assert.strictEqual(calculo.parcelasDe({ ...(await dela())[1], origem: 'avulso' }, calculo.lancamentos((await A.ver()).dados, ano + '-12')).length, 4);
    await A.op('regras.salvar', { regras: [{ nome: 'Etapa', pct: 2, modo: 'pessoa' }] });
    const ct = (await A.op('contrato.criar', { proj: 'CASA Inventada', valor: 30000, parcelas: 3, primeiro: hoje })).contrato;
    const contrato = async () => (await A.ver()).dados.contratos.find((c) => c.id === ct);
    const ps = (await contrato()).parcelas;
    await A.op('parcela.pagar', { contrato: ct, parcela: ps[0].id, data: hoje, conta: c1 });
    await A.recusa('parcelas.mudar', { contrato: ct, itens: ps.map((p) => ({ id: p.id, venc: depois + '-09-01' })) }, 'já paga');
    await A.op('parcelas.mudar', { contrato: ct, itens: ps.slice(1).map((p) => ({ id: p.id, venc: depois + '-09-01' })) });
    assert.deepStrictEqual((await contrato()).parcelas.map((p) => p.venc), [ps[0].venc, depois + '-09-01', depois + '-09-01']);
    ok('parcelas em conjunto: todas ou nenhuma, a paga não muda, ano fechado recusa');

    // ---- contrato ligado ao projeto, e a conta B longe de tudo
    await A.recusa('contrato.ligar', { contrato: ct, projetoId: '../x', nome: 'x' }, 'inválido');
    await A.op('contrato.ligar', { contrato: ct, projetoId: 'pj_abc', nome: 'CASA' });
    assert.deepStrictEqual((await contrato()).projeto, { id: 'pj_abc', nome: 'CASA' });
    await B.recusa('contrato.ligar', { contrato: ct, projetoId: 'pj_b', nome: 'B' }, 'não encontrado');
    await B.recusa('parcelas.mudar', { contrato: ct, itens: [{ id: ps[1].id, valor: 1 }] }, 'não encontrado');
    await B.recusa('parcelas.mudar', { itens: [{ id: itens[0].id, valor: 1 }] }, 'não encontrado');
    await B.op('ano.fechar', { ano: passado, saldos: { [c1]: 1 } });
    assert.deepStrictEqual([(await contrato()).projeto.id, await saldo(hoje, c1), (await dela())[0].valor], ['pj_abc', 10400, 9000]);
    await A.op('contrato.ligar', { contrato: ct });
    assert.ok(!(await contrato()).projeto);
    ok('contrato ligado e desligado do projeto; a outra conta não alcança nada');

    // ---- proposta nova com tudo o que o Monday tinha
    const campos = { nome: 'Cliente Inventado', proj: 'APTO Teste', fone: '(11) 91234-5678', prof: 'Médica', niver: '1980-05-04', invest: 'até 200 mil', quer: 'Reforma', porque: 'Indicação', valor: 1500000, prazo: depois + '-01-10', chegou: passado + '-11-20' };
    const pr = await A.prop('prop.nova', campos), nova = pr.propostas.find((p) => p.id === pr.proposta);
    assert.deepStrictEqual(Object.fromEntries(Object.keys(campos).map((k) => [k, nova[k]])), campos);
    const p2 = await A.prop('prop.nova', { nome: 'Só o nome' }); // programa e página antigos
    assert.deepStrictEqual([p2.propostas.find((p) => p.id === p2.proposta).chegou, p2.propostas.find((p) => p.id === p2.proposta).valor], [hoje, 0]);
    ok('proposta nova: projeto, profissão, aniversário, investimento, valor, prazo e data');
    console.log('TUDO OK - fechar o ano, parcelas, contrato e proposta');
  } finally { W.fechar(); }
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
