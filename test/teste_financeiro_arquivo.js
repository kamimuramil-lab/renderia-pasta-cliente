// O retrato do Financeiro para outro programa ler: os mesmos números da tela, nada sigiloso e só na conta liberada. Tudo INVENTADO.
// EXEMPLO=<arquivo>: guarda o exemplo gerado aqui.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const calculo = require('../public/financeiro/calculo'), financeiro = require('../lib/financeiro'), equipe = require('../lib/equipe');
const { montar, limpo, pastaDaConta } = require('../lib/financeiro-arquivo');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

function exemplo() {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finarq-')), arq = path.join(DIR, 'dados.json'), L = 'escritorio';
  const eq = equipe.iniciar(arq, L, { nome: 'Dono Exemplo', senha: 'senha-do-admin' }), adm = { pessoa: eq.token, admin: eq.tokenAdmin };
  const ana = equipe.salvarPessoa(arq, L, adm, '', { nome: 'Ana Exemplo', cpf: '52998224725' }), bia = equipe.salvarPessoa(arq, L, adm, '', { nome: 'Bia Exemplo' });
  let agora = Date.parse('2026-11-10T15:00:00Z');
  const f = (op, dados) => financeiro.mudar(arq, L, adm, { op, dados }, agora);
  let r = f('conta.salvar', { nome: 'Banco Um', saldo: 1500000, desde: '2026-10-01', tipoPix: 'E-mail', pix: 'segredo-pix@exemplo.com', receber: true });
  const um = r.dados.contas[0].id; r = f('conta.salvar', { nome: 'Banco Dois', saldo: 200000, desde: '2026-10-01' }); const dois = r.dados.contas[1].id;
  r = f('regras.salvar', { regras: [{ nome: 'Divisão da equipe', pct: 4, modo: 'time' }, { nome: 'Responsável', pct: 2, modo: 'pessoa' }] }); const resp = r.dados.regras[1].id;
  const contrato = (proj, cliente, valor, n, primeiro, assinado) => { const x = f('contrato.criar', { proj, cliente, valor, parcelas: n, primeiro, time: [ana, bia], quem: { [resp]: ana } }); if (assinado) { const doc = financeiro.ler(arq, L); doc.contratos.find((c) => c.id === x.contrato).passos.assinado = '2026-10-20'; financeiro.gravar(arq, L, doc); } return x.dados.contratos.find((c) => c.id === x.contrato); };
  const c1 = contrato('CASA Exemplo', 'Cliente Exemplo', 3000000, 3, '2026-11-05', true); contrato('APTO Exemplo', 'Outro Cliente', 1200000, 2, '2027-01-15', false);
  f('parcela.pagar', { contrato: c1.id, parcela: c1.parcelas[0].id, data: '2026-11-06', conta: um });
  const l = (d) => f('lanc.criar', d);
  l({ tipo: 'S', cat: 'Custo variável', desc: 'Gráfica, CPF 529.982.247-25', fav: 'Gráfica Exemplo', proj: 'CASA Exemplo', valor: 18050, venc: '2026-11-07', pago: true, conta: um });
  l({ tipo: 'S', cat: 'Impostos', desc: 'Imposto do mês', fav: 'Contador Exemplo', valor: 41129, venc: '2026-11-20' });
  l({ tipo: 'T', desc: 'Reserva', valor: 100000, venc: '2026-11-08', pago: true, conta: um, destino: dois });
  l({ tipo: 'E', cat: 'Empréstimo', desc: 'Empréstimo recebido', fav: 'Empresa Exemplo', valor: 1000000, venc: '2026-11-03', pago: true, conta: um });
  l({ tipo: 'S', cat: 'Empréstimo', desc: 'Devolução', fav: 'Empresa Exemplo', valor: 250000, venc: '2026-11-09', pago: true, conta: um });
  l({ tipo: 'S', cat: 'Empréstimo', desc: 'Emprestado', fav: 'Pessoa Exemplo', valor: 50000, venc: '2026-11-04', pago: true, conta: um });
  f('fixo.criar', { desc: 'Aluguel', cat: 'Custo fixo', valor: 280000, dia: 5, conta: um }); f('fixo.criar', { desc: 'Site (anual)', cat: 'Custo fixo', valor: 60000, dia: 12, cada: 'ano', conta: um });
  agora = Date.parse('2026-12-30T21:15:00Z');
  const v = financeiro.ver(arq, L, adm, agora); fs.rmSync(DIR, { recursive: true, force: true });
  return { v, a: montar(v, agora) };
}

function conteudo() {
  const { v, a } = exemplo(), hoje = '2026-12-30', cent = (l) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100);
  if (process.env.EXEMPLO) fs.writeFileSync(process.env.EXEMPLO, JSON.stringify(a, null, 1));
  assert.deepStrictEqual(Object.keys(a), ['arquivo', 'versao', 'gravadoEm', 'gravadoEmBrasilia', 'hoje', 'moeda', 'comoLer', 'contas', 'lancamentos', 'parcelasDosContratos', 'custosFixos', 'emprestimos', 'comissoesAPagar']);
  assert.deepStrictEqual([a.gravadoEm, a.hoje, /30\/12\/2026.*18:15:00/.test(a.gravadoEmBrasilia)], ['2026-12-30T21:15:00.000Z', hoje, true]);
  const s = calculo.saldos(v.dados, hoje); assert.deepStrictEqual(a.contas.map((c) => Math.round(c.saldo * 100)), v.dados.contas.map((c) => s[c.id]));
  assert.deepStrictEqual(a.contas.map((c) => c.saldo), [15000 + 10000 - 180.5 - 1000 + 10000 - 2500 - 500, 3000], 'saldo conferido à mão');
  const tela = calculo.lancamentos(v.dados, '2027-12'); assert.deepStrictEqual([a.lancamentos.length, cent(a.lancamentos)], [tela.length, tela.reduce((x, y) => x + y.valor, 0)], 'os mesmos lançamentos da tela');
  assert.strictEqual(new Set(a.lancamentos.map((x) => x.id)).size, a.lancamentos.length);
  assert.deepStrictEqual(Object.keys(a.lancamentos[0]).filter((k) => k !== 'contratoSemAssinatura'), ['id', 'tipo', 'categoria', 'descricao', 'projeto', 'favorecido', 'valor', 'vencimento', 'pagoEm', 'situacao', 'contaOrigem', 'contaDestino']);
  const t = a.lancamentos.find((x) => x.tipo === 'transferencia'); assert.deepStrictEqual([t.contaOrigem.nome, t.contaDestino.nome], ['Banco Um', 'Banco Dois']);
  const ids = new Set(a.lancamentos.map((x) => x.id)); assert.ok(a.parcelasDosContratos.length === 5 && a.parcelasDosContratos.every((p) => ids.has(p.id)), 'a parcela é o mesmo lançamento');
  assert.deepStrictEqual(a.parcelasDosContratos.map((p) => p.contratoAssinado), [true, true, true, false, false]);
  assert.deepStrictEqual(a.emprestimos.map((e) => [e.nome, e.falta, e.situacao]), [['Empresa Exemplo', 7500, 'o escritorio deve'], ['Pessoa Exemplo', 500, 'devem ao escritorio']]);
  assert.deepStrictEqual(a.custosFixos.map((x) => [x.descricao, x.valor, x.repete]), [['Aluguel', 2800, 'todo mes'], ['Site (anual)', 600, 'todo ano']]);
  assert.deepStrictEqual(a.comissoesAPagar.map((x) => [x.pessoa, x.valor, x.pagarEm]), [['Ana Exemplo', 200, '2026-12-01'], ['Ana Exemplo', 200, '2026-12-01'], ['Bia Exemplo', 200, '2026-12-01']]);
  assert.strictEqual(cent(a.comissoesAPagar), cent(a.lancamentos.filter((x) => x.id.startsWith('cp|'))), 'as comissões batem com os lançamentos');
  ok('os mesmos números da tela: saldos, lançamentos, parcelas, fixos, empréstimos e comissões');
  const txt = JSON.stringify(a); assert.ok(!/529|segredo-pix|senha|pix|anexo|token/i.test(txt) && txt.includes('[removido]'), 'nada sigiloso');
  ok('sem CPF (nem o digitado na descrição), chave Pix, senha ou anexo');
}

function sigilo() {
  for (const x of ['529.982.247-25', '52998224725', '12.345.678/0001-90', '12345678000190', 'fulano@exemplo.com.br', '(11) 98765-4321', '11 98765-4321', '+55 11 98765-4321', '123e4567-e89b-12d3-a456-426614174000', 'RG 12.345.678-9', 'senha: abc123', 'chave pix: 11987654321'])
    assert.ok(limpo('Nota ' + x + ' fim').includes('[removido]') && !limpo('Nota ' + x + ' fim').includes(x.replace(/^\D+ /, '')), x);
  for (const x of ['Parcela 3/12', 'NF 12345', 'CAU boleto 07/02/2027', 'Aluguel (12/12)', 'CASA 2026', 'Energia 12/2026', 'Pagamento via pix', 'R$ 1.234,56']) assert.strictEqual(limpo(x), x);
  assert.deepStrictEqual([pastaDaConta('Um', 'um|C:\\A B;dois|D:\\x'), pastaDaConta('dois', 'um|C:\\A B;dois|D:\\x'), pastaDaConta('tres', 'um|C:\\A'), pastaDaConta('', '|C:\\A'), pastaDaConta('um', '')], ['C:\\A B', 'D:\\x', '', '', '']);
  ok('números de documento, contato e chave digitados no texto saem; o resto fica');
}

async function rotas() {
  for (const liga of [true, false]) {
    process.env.TESTE_FINANCEIRO_ARQUIVO = liga ? 'arqA|C:\\pasta-do-A' : '';
    const m = await montarMundo();
    try {
      const ir = (t, h = {}) => fetch(m.BASE + '/api/app/financeiro/arquivo', { headers: { ...(t ? { 'x-sessao-token': t } : {}), ...h } }).then(async (r) => ({ status: r.status, cache: r.headers.get('cache-control'), corpo: await r.json() }));
      const A = m.ids.A || m.ids, adm = { 'x-pessoa-token': A.pessoa, 'x-admin-token': A.admin };
      const bom = await ir('tokA', adm);
      if (!liga) { assert.strictEqual(bom.status, 404); continue; }
      assert.deepStrictEqual([bom.status, bom.cache, bom.corpo.pasta, bom.corpo.conteudo.parcelasDosContratos.length], [200, 'no-store', 'C:\\pasta-do-A', 2]);
      assert.deepStrictEqual([(await ir('')).status, (await ir('tokA')).status, (await ir('tokA', { 'x-pessoa-token': A.pessoa })).status, (await ir('tokB', adm)).status], [401, 401, 403, 404], 'sem sessão, sem pessoa, sem senha de admin, outra conta');
    } finally { m.fechar(); delete process.env.TESTE_FINANCEIRO_ARQUIVO; }
  }
  ok('só a conta liberada, só o admin com a senha; sem a variável a função não existe');
}

(async () => { conteudo(); sigilo(); if (!process.env.SO_CONTEUDO) await rotas(); })().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
