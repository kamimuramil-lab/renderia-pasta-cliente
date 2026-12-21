// FINANCEIRO, etapa 2: lançamentos, contas, fixos, RT e reembolsos. Valores, percentuais e nomes INVENTADOS.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const calculo = require('../public/financeiro/calculo');
const financeiro = require('../lib/financeiro');
const equipe = require('../lib/equipe');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

const quando = (dia) => Date.parse(dia + 'T15:00:00Z');
const recusa = (fn, trecho, status) => assert.throws(fn, (e) => (trecho ? e.message.includes(trecho) : true) && (status ? e.status === status : e instanceof financeiro.ErroFinanceiro));
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const PDF = Buffer.from('%PDF-1.4\n% inventado\n%%EOF\n');

function mundoLocal() {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin2-'));
  const caminho = path.join(DIR, 'dados-galerias.json');
  const eq = equipe.iniciar(caminho, 'escritorio', { nome: 'Alfa', senha: 'senha-do-admin' });
  const adm = { pessoa: eq.token, admin: eq.tokenAdmin };
  const pessoa = (nome) => {
    const id = equipe.salvarPessoa(caminho, 'escritorio', adm, '', { nome });
    equipe.salvarPessoa(caminho, 'escritorio', adm, id, { pin: '1234' });
    return { id, tokens: { pessoa: equipe.entrar(caminho, 'escritorio', { pessoaId: id, pin: '1234' }).token } };
  };
  const m = { DIR, caminho, adm, A: pessoa('Ana'), B: pessoa('Bia'), agora: quando('2026-03-10') };
  m.fazer = (op, dados) => financeiro.mudar(caminho, 'escritorio', adm, { op, dados }, m.agora);
  m.ver = () => financeiro.ver(caminho, 'escritorio', adm, m.agora);
  m.pedir = (quem, op, dados) => financeiro.pedir(caminho, 'escritorio', quem.tokens, { op, dados }, m.agora);
  m.meus = (quem) => financeiro.vistaDeQuemPede(caminho, 'escritorio', quem.tokens, m.agora);
  m.anexo = (tokens, bytes = FOTO) => {
    const a = financeiro.prepararAnexo(caminho, 'escritorio', tokens, bytes);
    financeiro.registrarAnexo(caminho, 'escritorio', a.quem.id, a.chave, m.agora);
    return a.chave;
  };
  return m;
}
const lista = (r, ate) => calculo.lancamentos(r.dados, ate || r.hoje.slice(0, 7), (id) => (r.pessoas.find((p) => p.id === id) || {}).nome);

function contasELancamentos() {
  const m = mundoLocal();
  const { fazer, A, B } = m;
  let r = fazer('conta.salvar', { nome: 'Um', saldo: 100000, desde: '2026-03-01', tipoPix: 'E-mail', pix: 'conta@exemplo.com', receber: true });
  const c1 = r.dados.contas[0].id;
  r = fazer('conta.salvar', { nome: 'Dois', saldo: -500, desde: '2026-03-01', receber: true });
  const c2 = r.dados.contas[1].id;
  assert.deepStrictEqual(r.dados.contas.map((c) => c.receber), [false, true], 'uma conta só vai na cobrança');
  recusa(() => fazer('conta.salvar', { nome: 'X', tipoPix: 'E-mail', pix: 'sem-arroba' }), 'Pix');
  recusa(() => fazer('conta.salvar', { nome: 'X', saldo: 1.5 }), 'saldo');
  ok('contas com chave Pix conferida e uma só para os clientes');

  recusa(() => fazer('lanc.criar', { tipo: 'S', desc: 'Papel', cat: 'Comissões', valor: 100, venc: '2026-03-10' }), 'categoria');
  recusa(() => fazer('lanc.criar', { tipo: 'E', desc: 'X', cat: 'Custo fixo', valor: 100, venc: '2026-03-10' }), 'categoria');
  recusa(() => fazer('lanc.criar', { tipo: 'S', desc: 'Papel', cat: 'Custo variável', valor: 100, venc: '2026-03-10', pago: true }), 'conta');
  recusa(() => fazer('lanc.criar', { tipo: 'S', desc: 'Papel', cat: 'Custo variável', valor: 100, venc: '2026-03-20', pago: true, conta: c1 }), 'não chegou');
  r = fazer('lanc.criar', { tipo: 'S', desc: 'Papel', cat: 'Custo variável', valor: 2500, venc: '2026-03-09', pago: true, conta: c1, nota: 'primeira anotação' });
  const papel = r.lancamento;
  r = fazer('lanc.criar', { tipo: 'E', desc: 'Consulta', cat: 'Consultoria', valor: 40000, venc: '2026-03-30', conta: c1 });
  const consulta = r.lancamento;
  r = fazer('lanc.criar', { tipo: 'T', desc: 'Guardar', valor: 30000, venc: '2026-03-10', conta: c1, destino: c2 });
  recusa(() => fazer('lanc.criar', { tipo: 'T', desc: 'Guardar', valor: 1, venc: '2026-03-10', conta: c1, destino: c1 }), 'diferentes');
  let s = calculo.saldos(r.dados, r.hoje);
  assert.deepStrictEqual([s[c1], s[c2]], [100000 - 2500 - 30000, -500 + 30000], 'transferência muda as contas, não o total');
  assert.strictEqual(r.dados.notas[papel][0].texto, 'primeira anotação');
  r = fazer('lanc.pagar', { id: consulta, data: '2026-03-10', conta: c2 });
  assert.strictEqual(calculo.saldos(r.dados, r.hoje)[c2], -500 + 30000 + 40000);
  r = fazer('lanc.desfazer', { id: consulta });
  assert.strictEqual(calculo.saldos(r.dados, r.hoje)[c2], -500 + 30000);
  ok('entrada, saída e transferência; o saldo acompanha o que foi pago');

  // fixo: aparece sozinho; o valor novo vale do mês seguinte em diante
  r = fazer('fixo.criar', { desc: 'Aluguel', valor: 100000, dia: 31, cada: 'mes' });
  const fx = r.dados.fixos[0].id;
  r = fazer('fixo.valor', { id: fx, valor: 110000 });
  assert.strictEqual(r.dados.fixos[0].valores.length, 1, 'nada pago e criado agora: é correção');
  r = fazer('lanc.pagar', { id: `fx|${fx}|2026-03`, data: '2026-03-10', conta: c1 });
  recusa(() => fazer('lanc.pagar', { id: `fx|${fx}|2026-03`, data: '2026-03-10', conta: c1 }), '', 409);
  r = fazer('fixo.valor', { id: fx, valor: 120000 });
  const meses = lista(r, '2026-05').filter((x) => x.origem === 'fixo').map((x) => [x.venc, x.valor, !!x.pagoEm]).sort();
  assert.deepStrictEqual(meses, [['2026-03-31', 110000, true], ['2026-04-30', 120000, false], ['2026-05-31', 120000, false]]);
  r = fazer('fixo.encerrar', { id: fx });
  assert.strictEqual(lista(r, '2026-12').filter((x) => x.origem === 'fixo').length, 1, 'encerrado: o que já foi pago continua');
  recusa(() => fazer('fixo.excluir', { id: fx }), 'Encerrar', 409);
  recusa(() => fazer('lanc.pagar', { id: `fx|${fx}|9999-12`, data: '2026-03-10', conta: c1 }), '', 404);
  ok('fixo aparece sozinho e o que já passou não muda');

  // parcela de contrato e pagamento à equipe aparecem sozinhos
  r = fazer('regras.salvar', { regras: [{ nome: 'Chefia', pct: 2, modo: 'pessoa' }] });
  r = fazer('contrato.criar', { proj: 'PROJ 9', valor: 200000, parcelas: 2, primeiro: '2026-03-05', quem: { [r.dados.regras[0].id]: A.id } });
  const ct = r.contrato, p1 = r.dados.contratos[0].parcelas[0].id;
  recusa(() => fazer('lanc.pagar', { id: `pa|${ct}|${p1}`, data: '2026-03-10' }), 'conta');
  r = fazer('lanc.pagar', { id: `pa|${ct}|${p1}`, data: '2026-03-10', conta: c1 });
  assert.strictEqual(r.dados.contratos[0].parcelas[0].conta, c1);
  assert.deepStrictEqual(lista(r).filter((x) => x.origem === 'parcela').map((x) => [x.desc, !!x.pagoEm]).length, 2);
  let cp = lista(r).find((x) => x.origem === 'comissao');
  assert.deepStrictEqual([cp.desc, cp.valor, cp.pagoEm, cp.id], ['Comissões Ana', 2000, '', `cp|${A.id}|2026-04`]);
  r = fazer('nota.criar', { chave: calculo.chaveDaNota(cp), texto: 'conferir' });
  recusa(() => fazer('nota.criar', { chave: 'inventada', texto: 'x' }), '', 404);
  recusa(() => fazer('nota.criar', { chave: '__proto__', texto: 'x' }), '', 404);
  m.agora = quando('2026-04-01');
  recusa(() => fazer('pagamento.fazer', { pessoa: A.id, mes: '2026-04', data: '2026-04-01', esperado: 2000 }), 'conta');
  const comprovante = m.anexo(m.adm, PDF);
  r = fazer('pagamento.fazer', { pessoa: A.id, mes: '2026-04', data: '2026-04-01', esperado: 2000, conta: c1, anexo: comprovante });
  cp = lista(r).find((x) => x.origem === 'comissao');
  assert.deepStrictEqual([cp.pagoEm, cp.conta, cp.anexo, r.dados.notas[calculo.chaveDaNota(cp)].length], ['2026-04-01', c1, comprovante, 1]);
  assert.strictEqual(r.dados.anexos, undefined, 'a lista de arquivos não vai para a tela');
  r = fazer('pagamento.desfazer', { id: cp.id });
  assert.deepStrictEqual(r.apagar, [comprovante]);
  ok('parcela e pagamento à equipe aparecem nos lançamentos, com conta e comprovante');

  // RT: a % é do total, divide entre o time do dia, e trava depois de paga à equipe
  r = fazer('pessoa.salvar', { pessoa: A.id, noTime: true });
  r = fazer('pessoa.salvar', { pessoa: B.id, noTime: true });
  r = fazer('rt.ajustar', { liga: true, pct: 10 });
  r = fazer('lanc.criar', { tipo: 'E', cat: 'RT', desc: 'Loja', valor: 100001, venc: '2026-04-01', pago: true, conta: c1 });
  const rt = r.lancamento;
  assert.strictEqual(r.dados.lancamentos.find((a) => a.id === rt).desc, 'RT Loja');
  const doRT = () => calculo.comissoes(r.dados).filter((x) => x.rt === rt);
  assert.deepStrictEqual(doRT().map((x) => [x.quem, x.valor, x.mes]), [[A.id, 5000, '2026-05'], [B.id, 5000, '2026-05']]);
  r = fazer('rt.ajustar', { liga: true, pct: 20 });
  assert.strictEqual(doRT()[0].valor, 5000, 'a RT guarda a % do dia');
  r = fazer('lanc.mudar', { id: rt, rtPct: 0 });
  assert.strictEqual(doRT().length, 0, '0%: tudo fica no escritório');
  r = fazer('lanc.mudar', { id: rt, rtPct: 30 });
  r = fazer('pagamento.fazer', { pessoa: A.id, mes: '2026-05', data: '2026-04-01', esperado: calculo.soma(calculo.aPagar(calculo.comissoes(r.dados), A.id, '2026-05')), conta: c1 });
  recusa(() => fazer('lanc.mudar', { id: rt, valor: 5 }), 'já foram pagas', 409);
  recusa(() => fazer('lanc.desfazer', { id: rt }), 'comissão paga', 409);
  recusa(() => fazer('lanc.excluir', { id: rt }), 'não dá para excluir', 409);
  r = fazer('lanc.mudar', { id: rt, desc: 'RT Loja nova' });
  ok('RT divide entre o time do dia em que entrou e não muda depois de paga');

  r = fazer('lanc.excluir', { id: papel });
  assert.strictEqual(r.dados.notas[papel], undefined);
  recusa(() => fazer('conta.salvar', { id: c1, nome: 'Um', fora: true }) && fazer('conta.salvar', { id: c2, nome: 'Dois', fora: true }), 'pelo menos uma');
  fs.rmSync(m.DIR, { recursive: true, force: true });
}

function reembolsos() {
  const m = mundoLocal();
  const { fazer, pedir, meus, anexo, A, B } = m;
  fazer('conta.salvar', { nome: 'Um', saldo: 0, desde: '2026-01-01' });
  const conta = m.ver().dados.contas[0].id;
  const pedido = { tipo: 'Almoço', desc: 'Almoço na visita', valor: 4500, data: '2026-03-09', proj: 'PROJ 1' };

  recusa(() => pedir(A, 'reembolso.pedir', pedido), 'notinha');
  const foto = anexo(A.tokens);
  recusa(() => pedir(B, 'reembolso.pedir', { ...pedido, anexo: foto }), 'notinha');
  recusa(() => pedir(A, 'reembolso.pedir', { ...pedido, anexo: 'financeiro/outra/x.jpg' }), 'notinha');
  recusa(() => pedir(A, 'reembolso.pedir', { ...pedido, data: '2026-03-11', anexo: foto }), 'futuro');
  let r = pedir(A, 'reembolso.pedir', { ...pedido, sit: 'ok', quem: B.id, anexo: foto });
  const id = r.meus[0].id;
  assert.deepStrictEqual([r.meus.length, r.meus[0].sit, r.eu], [1, 'conferir', A.id], 'sempre no nome de quem pede e sem aprovação');
  recusa(() => pedir(A, 'reembolso.pedir', { ...pedido, anexo: foto }), 'notinha');
  recusa(() => pedir(A, 'reembolso.conferir', { id }), 'desconhecida');
  recusa(() => pedir(B, 'reembolso.cancelar', { id }), '', 404);
  assert.strictEqual(meus(B).meus.length, 0);
  assert.strictEqual(meus(B).avisos.length, 0);
  recusa(() => financeiro.ver(m.caminho, 'escritorio', A.tokens, m.agora), 'só do admin', 403);
  // o admin é avisado; o valor só com a senha
  assert.deepStrictEqual(financeiro.vistaDeQuemPede(m.caminho, 'escritorio', { pessoa: m.adm.pessoa }, m.agora).avisos.map((a) => [a.tipo, a.nome, a.valor]), [['pediu', 'Ana', null]]);
  assert.strictEqual(financeiro.vistaDeQuemPede(m.caminho, 'escritorio', m.adm, m.agora).avisos[0].valor, 4500);
  ok('cada pessoa pede com a notinha e só enxerga o que é dela');

  r = fazer('reembolso.recusar', { id, motivo: 'foto cortada' });
  let eu = meus(A);
  assert.deepStrictEqual([eu.meus[0].sit, eu.meus[0].motivo, eu.avisos[0].tipo], ['nao', 'foto cortada', 'recusado']);
  recusa(() => fazer('reembolso.recusar', { id }), 'motivo');
  r = fazer('reembolso.conferir', { id, ...pedido, valor: 4000 });
  eu = meus(A);
  assert.deepStrictEqual([eu.meus[0].sit, eu.meus[0].valor, eu.meus[0].entra, eu.avisos[0].tipo], ['ok', 4000, '2026-04', 'aprovado']);
  assert.strictEqual(pedir(A, 'visto', {}).avisos.length, 0);
  recusa(() => pedir(A, 'reembolso.cancelar', { id }), '', 409);
  let cp = calculo.aPagar(calculo.comissoes(r.dados), A.id, '2026-04');
  assert.deepStrictEqual(cp.map((x) => [x.re, x.valor, x.mes]), [[id, 4000, '2026-04']]);
  assert.strictEqual(lista(r).find((x) => x.origem === 'comissao').desc, 'Reembolsos Ana');
  ok('recusado volta com o motivo; aprovado vai para o dia 1º do mês seguinte ao do gasto');

  m.agora = quando('2026-04-01');
  r = fazer('pagamento.fazer', { pessoa: A.id, mes: '2026-04', data: '2026-04-01', esperado: 4000, conta });
  recusa(() => fazer('reembolso.recusar', { id, motivo: 'tarde' }), 'já foi pago', 409);
  recusa(() => fazer('reembolso.conferir', { id, ...pedido }), 'já foi pago', 409);
  assert.strictEqual(meus(A).meus[0].pagoEm, '2026-04-01');
  assert.strictEqual(calculo.saldos(r.dados, r.hoje)[conta], -4000, 'um pagamento só, uma saída só');
  assert.strictEqual(lista(r).filter((x) => x.origem === 'comissao').length, 1);
  ok('pago junto, uma saída só na conta, e não muda mais');

  // o admin lança pela pessoa; o pedido aprovado depois do dia 1º entra no próximo
  recusa(() => fazer('reembolso.lancar', { quem: B.id, ...pedido }), 'notinha');
  r = fazer('reembolso.lancar', { quem: B.id, ...pedido, data: '2026-02-01', anexo: anexo(m.adm) });
  assert.strictEqual(meus(B).meus[0].entra, '2026-05');
  const foto2 = anexo(B.tokens);
  r = pedir(B, 'reembolso.pedir', { ...pedido, anexo: foto2 });
  const cancelado = pedir(B, 'reembolso.cancelar', { id: r.meus[0].id });
  assert.deepStrictEqual(cancelado.apagar, [foto2]);
  assert(!financeiro.chavesDaConta(m.caminho, 'escritorio').includes(foto2));
  ok('o admin lança pela pessoa, e cancelar o pedido apaga a notinha');

  // arquivo que não é foto nem PDF não entra; envio que ninguém usou some depois de um dia
  recusa(() => financeiro.prepararAnexo(m.caminho, 'escritorio', A.tokens, Buffer.from('<html><script>x</script></html>')), 'PDF');
  recusa(() => financeiro.prepararAnexo(m.caminho, 'escritorio', {}, FOTO), '', 401);
  const sobra = anexo(A.tokens);
  m.agora = quando('2026-04-03');
  const a = financeiro.prepararAnexo(m.caminho, 'escritorio', A.tokens, FOTO);
  assert.deepStrictEqual(financeiro.registrarAnexo(m.caminho, 'escritorio', A.id, a.chave, m.agora), [sobra]);
  ok('só foto ou PDF, e o que foi enviado sem uso é limpo');
  fs.rmSync(m.DIR, { recursive: true, force: true });
}

async function rotas() {
  const w = await montarMundo();
  try {
    const { A, B } = w.ids;
    const daA = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    const bia = (await w.deve('POST', '/api/app/equipe/entrar', { app: 'tokA', corpo: { pessoaId: A.pessoaId, pin: '1234' } })).token;
    const daBia = { app: 'tokA', pessoa: bia };
    const daB = { app: 'tokB', pessoa: B.pessoa, admin: B.admin };
    const enviar = async (rota, quem, bytes) => {
      const corpo = new FormData();
      corpo.append('arquivo', new Blob([bytes]), 'nota.jpg');
      const r = await fetch(w.BASE + rota, { method: 'POST', headers: { 'x-sessao-token': quem.app, 'x-pessoa-token': quem.pessoa || '', 'x-admin-token': quem.admin || '' }, body: corpo });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };

    assert.strictEqual((await w.api('GET', '/api/app/projetos-minhas/reembolsos', {})).status, 401);
    assert.strictEqual((await w.api('GET', '/api/app/projetos-minhas/reembolsos', { app: 'tokA' })).status, 401, 'sem dizer quem é não entra');
    let r = await enviar('/api/app/projetos-minhas/reembolsos/anexo', daBia, FOTO);
    assert.strictEqual(r.status, 200);
    const chave = r.json.k;
    assert.strictEqual((await enviar('/api/app/financeiro/anexo', daBia, FOTO)).status, 200);
    assert.strictEqual((await enviar('/api/app/projetos-minhas/reembolsos/anexo', daBia, Buffer.from('oi, isto e um texto qualquer'))).status, 400);
    const pedido = { tipo: 'Uber', desc: 'Ida à obra', valor: 3200, data: '2026-01-05', proj: '' };
    r = await w.api('POST', '/api/app/projetos-minhas/reembolsos', { ...daB, corpo: { op: 'reembolso.pedir', dados: { ...pedido, anexo: chave } } });
    assert.strictEqual(r.status, 400, 'o anexo de outra conta não serve');
    r = await w.api('POST', '/api/app/projetos-minhas/reembolsos', { ...daBia, corpo: { op: 'reembolso.pedir', dados: { ...pedido, anexo: chave } } });
    assert.strictEqual(r.status, 200);
    assert(r.json.urls[chave], 'quem pediu vê a própria notinha');
    assert(!r.texto.includes('contratos') && !r.texto.includes('dados'), 'quem pede não recebe nada do resto do financeiro');
    const id = r.json.meus[0].id;
    const arquivo = await fetch(w.BASE + r.json.urls[chave]);
    assert.strictEqual(arquivo.status, 200);
    r = await w.api('GET', '/api/app/projetos-minhas/reembolsos', daB);
    assert.deepStrictEqual([r.json.meus.length, Object.keys(r.json.urls).length], [0, 0]);
    r = await w.api('POST', '/api/app/projetos-minhas/reembolsos', { ...daB, corpo: { op: 'reembolso.cancelar', dados: { id } } });
    assert.strictEqual(r.status, 404);
    r = await w.api('POST', '/api/app/financeiro', { ...daB, corpo: { op: 'reembolso.conferir', dados: { id, ...pedido } } });
    assert.strictEqual(r.status, 404);
    r = await w.api('GET', '/api/app/financeiro', daA);
    assert.deepStrictEqual([r.json.dados.reembolsos.length, !!r.json.urls[chave]], [1, true]);
    r = await w.api('GET', '/api/app/financeiro', daB);
    assert.strictEqual(r.json.dados.reembolsos.length, 0);
    ok('pedido pela pessoa, conferido pelo admin, e uma conta não alcança a outra');
  } finally { w.fechar(); }

  process.env.TESTE_FINANCEIRO_CONTAS = '';
  const n = await montarMundo();
  try {
    const daA = { app: 'tokA', pessoa: n.ids.A.pessoa, admin: n.ids.A.admin };
    assert.strictEqual((await n.api('GET', '/api/app/projetos-minhas/reembolsos', daA)).status, 404);
    assert.strictEqual((await n.api('POST', '/api/app/projetos-minhas/reembolsos', { ...daA, corpo: { op: 'visto' } })).status, 404);
    assert.strictEqual((await n.api('POST', '/api/app/financeiro/anexo', daA)).status, 404);
    ok('sem o Financeiro ligado não há reembolso');
  } finally { n.fechar(); delete process.env.TESTE_FINANCEIRO_CONTAS; }
}

(async () => {
  contasELancamentos();
  reembolsos();
  await rotas();
  console.log('\nLANÇAMENTOS E REEMBOLSOS: tudo certo.');
})().catch((e) => { console.error(e); process.exit(1); });
