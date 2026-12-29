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

  // recusado: quem pediu apaga da lista. Aprovado e não pago: só o admin exclui. Pago: ninguém
  const foto3 = anexo(B.tokens), foto4 = anexo(B.tokens), novo = (x) => pedir(B, 'reembolso.pedir', { ...pedido, anexo: x }).meus.find((y) => y.sit === 'conferir').id;
  const n3 = novo(foto3);
  fazer('reembolso.recusar', { id: n3, motivo: 'teste' });
  recusa(() => pedir(A, 'reembolso.cancelar', { id: n3 }), '', 404);
  assert.deepStrictEqual(pedir(B, 'reembolso.cancelar', { id: n3 }).apagar, [foto3]);
  const n4 = novo(foto4);
  fazer('reembolso.conferir', { id: n4, ...pedido });
  recusa(() => pedir(B, 'reembolso.cancelar', { id: n4 }), 'aprovado', 409);
  recusa(() => pedir(B, 'reembolso.excluir', { id: n4 }), 'desconhecida');
  r = fazer('reembolso.excluir', { id: n4 });
  assert.deepStrictEqual(r.apagar, [foto4]);
  assert.ok(!r.dados.reembolsos.some((x) => x.id === n3 || x.id === n4) && !calculo.comissoes(r.dados).some((x) => x.re === n4), 'some das contas e da lista');
  recusa(() => fazer('reembolso.excluir', { id }), 'já foi pago', 409);
  ok('recusado se apaga da lista; não pago o admin exclui; pago não some');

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
    assert.strictEqual((await w.api('POST', '/api/app/financeiro', { ...daB, corpo: { op: 'reembolso.excluir', dados: { id } } })).status, 404, 'outra conta não exclui');
    r = await w.api('POST', '/api/app/financeiro', { ...daA, corpo: { op: 'semprev.criar', dados: { desc: 'Parado', cat: 'Consultoria', valor: 5000 } } });
    assert.strictEqual(r.status, 200);
    for (const [op, dados] of [['semprev.mudar', { valor: 1 }], ['semprev.datar', { data: '2026-01-05' }], ['semprev.excluir', {}]]) assert.strictEqual((await w.api('POST', '/api/app/financeiro', { ...daB, corpo: { op, dados: { id: r.json.semPrevisao, ...dados } } })).status, 404, op);
    assert.ok([401, 403].includes((await w.api('POST', '/api/app/financeiro', { ...daBia, corpo: { op: 'semprev.excluir', dados: { id: r.json.semPrevisao } } })).status), 'só admin com a senha');
    assert.strictEqual((await w.api('GET', '/api/app/financeiro', daA)).json.dados.semPrevisao.length, 1);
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

// A RECEBER SEM PREVISÃO: fora de tudo até ganhar data
function semPrevisao() {
  const m = mundoLocal(), { fazer } = m;
  let r = fazer('conta.salvar', { nome: 'Um', saldo: 100000, desde: '2026-03-01' });
  const c1 = r.dados.contas[0].id;
  const contas = (x) => JSON.stringify([calculo.saldos(x.dados, '2026-12-31'), lista(x, '2027-12'), calculo.vencendo(x.dados, x.hoje, () => ''), calculo.saude(x.dados, x.hoje)]);
  const antes = contas(r);
  recusa(() => fazer('semprev.criar', { desc: 'X', cat: 'RT', valor: 100 }), 'RT');
  recusa(() => fazer('semprev.criar', { desc: 'X', cat: calculo.EMPRESTIMO, valor: 100 }), 'empréstimo');
  recusa(() => fazer('semprev.criar', { desc: 'X', cat: 'Custo fixo', valor: 100 }), 'categoria');
  recusa(() => fazer('semprev.criar', { desc: 'X', cat: 'Consultoria', valor: 0 }), 'valor');
  recusa(() => fazer('semprev.criar', { cat: 'Consultoria', valor: 100 }), 'Diga');
  r = fazer('semprev.criar', { desc: 'Obra parada', cat: 'Acompanhamento', proj: 'CASA X', fav: 'Fulano', valor: 90000, obs: 'cliente viajou' });
  const id = r.semPrevisao;
  assert.strictEqual(contas(r), antes, 'não mexe em saldo, mês, aviso nem Saúde');
  r = fazer('semprev.mudar', { id, valor: 100000, desc: 'Obra pausada', fav: '' });
  assert.deepStrictEqual([r.dados.semPrevisao[0].valor, r.dados.semPrevisao[0].desc, r.dados.semPrevisao[0].fav, r.dados.semPrevisao[0].obs], [100000, 'Obra pausada', undefined, 'cliente viajou']);
  ok('a receber sem previsão não entra em conta nenhuma');

  recusa(() => fazer('semprev.datar', { id, data: '2026-03-20', pago: true, conta: c1 }), 'não chegou');
  recusa(() => fazer('semprev.datar', { id, data: '', conta: c1 }), 'data');
  recusa(() => fazer('semprev.datar', { id, data: '2026-03-09', pago: true }), 'conta');
  recusa(() => fazer('semprev.datar', { id, data: '2026-03-09', pago: true, conta: c1, valor: 100001 }), 'maior');
  // recebeu uma parte: o resto continua na lista
  r = fazer('semprev.datar', { id, data: '2026-03-09', pago: true, conta: c1, valor: 30000 });
  const parte = r.dados.lancamentos.find((x) => x.id === r.lancamento);
  assert.deepStrictEqual([parte.valor, parte.pagoEm, parte.conta, parte.cat, parte.proj, r.dados.semPrevisao[0].valor, 'obs' in parte], [30000, '2026-03-09', c1, 'Acompanhamento', 'CASA X', 70000, false]);
  assert.strictEqual(calculo.saldos(r.dados, r.hoje)[c1], 130000);
  assert.strictEqual(r.dados.notas[parte.id][0].texto, 'cliente viajou');
  // marcou a data do resto: vira um lançamento a vencer
  r = fazer('semprev.datar', { id, data: '2026-04-15' });
  assert.deepStrictEqual([r.lancamento, r.dados.semPrevisao.length], [id, 0]);
  assert.deepStrictEqual(lista(r, '2026-04').filter((x) => x.id === id).map((x) => [x.valor, x.venc, x.pagoEm, x.origem]), [[70000, '2026-04-15', '', 'avulso']]);
  assert.strictEqual(calculo.saldos(r.dados, r.hoje)[c1], 130000, 'com data mas sem receber, não muda o saldo');
  // perdeu a data: volta para a lista, com as anotações
  r = fazer('semprev.tirarData', { id });
  assert.deepStrictEqual([r.dados.lancamentos.some((x) => x.id === id), r.dados.semPrevisao[0].valor, 'venc' in r.dados.semPrevisao[0], r.dados.notas[id].length], [false, 70000, false, 1]);
  recusa(() => fazer('semprev.tirarData', { id: parte.id }), 'não recebida', 409);
  r = fazer('lanc.criar', { tipo: 'S', desc: 'Luz', cat: 'Custo fixo', valor: 100, venc: '2026-03-10' });
  recusa(() => fazer('semprev.tirarData', { id: r.lancamento }), 'entrada', 409);
  r = fazer('lanc.criar', { tipo: 'E', desc: 'Emp', cat: calculo.EMPRESTIMO, fav: 'Beltrano', valor: 100, venc: '2026-03-10' });
  recusa(() => fazer('semprev.tirarData', { id: r.lancamento }), 'empréstimo');
  // projeto pausado: várias parcelas de uma vez, todas ou nenhuma
  r = fazer('lanc.criar', { tipo: 'E', desc: 'Visitas', cat: 'Acompanhamento', valor: 40000, vezes: 4, venc: '2026-03-20' });
  const serie = r.lancamentos;
  recusa(() => fazer('semprev.tirarData', { ids: [...serie, parte.id] }), 'não recebida', 409);
  recusa(() => fazer('semprev.tirarData', { ids: [] }), 'Nada');
  assert.strictEqual(m.ver().dados.lancamentos.filter((x) => serie.includes(x.id)).length, 4, 'uma recusada: nenhuma sai');
  r = fazer('semprev.tirarData', { ids: serie });
  assert.deepStrictEqual([r.dados.lancamentos.some((x) => serie.includes(x.id)), r.dados.semPrevisao.filter((x) => serie.includes(x.id)).map((x) => [x.desc, x.np])], [false, [1, 2, 3, 4].map((n) => [`Visitas (${n}/4)`, n])]);
  r = fazer('semprev.datar', { id: serie[1], data: '2026-05-20' });
  assert.deepStrictEqual([r.dados.lancamentos.find((x) => x.id === serie[1]).np, r.dados.semPrevisao.length], [2, 4]);
  for (const x of serie) if (x !== serie[1]) fazer('semprev.excluir', { id: x });
  // com comprovante: vai e volta junto; excluir apaga o arquivo e as anotações
  const k = m.anexo(m.adm);
  r = fazer('lanc.criar', { tipo: 'E', desc: 'Com nota', cat: 'Consultoria', valor: 500, venc: '2026-03-25', anexo: k });
  const comNota = r.lancamento;
  r = fazer('semprev.tirarData', { id: comNota });
  recusa(() => fazer('lanc.criar', { tipo: 'E', desc: 'Outro', cat: 'Consultoria', valor: 500, venc: '2026-03-25', anexo: k }), 'Anexe');
  assert.deepStrictEqual(fazer('semprev.excluir', { id: comNota }).apagar, [k]);
  r = fazer('semprev.excluir', { id });
  assert.deepStrictEqual([r.dados.semPrevisao.length, r.dados.notas[id]], [0, undefined]);
  recusa(() => fazer('semprev.excluir', { id }), 'não encontrado', 404);
  ok('ganhou data ou recebeu (tudo ou parte): vira lançamento; perdeu a data: volta para a lista');

  // arquivo gravado antes desta lista existir abre igual
  const arq = path.join(m.DIR, 'financeiro', equipe.idConta('escritorio'), 'dados.json'), velho = JSON.parse(fs.readFileSync(arq, 'utf8'));
  delete velho.semPrevisao; fs.writeFileSync(arq, JSON.stringify(velho));
  assert.deepStrictEqual(m.ver().dados.semPrevisao, []);
  ok('dados antigos, sem a lista, abrem igual');
}

// baixa de vários de uma vez: avulso, fixo e parcela juntos, cada um com a sua conta; um que não pode e nenhum muda
function baixaDeVarios() {
  const m = mundoLocal(), fazer = m.fazer;
  const c1 = fazer('conta.salvar', { nome: 'Banco 1', saldo: 100000, desde: '2026-01-01' }).dados.contas[0].id;
  const c2 = fazer('conta.salvar', { nome: 'Banco 2', saldo: 0, desde: '2026-01-01' }).dados.contas[1].id;
  const cria = (desc, valor, mais = {}) => fazer('lanc.criar', { tipo: 'S', desc, cat: 'Custo variável', valor, venc: '2026-03-05', conta: c2, ...mais }).lancamento;
  const a = cria('Um', 3110), b = cria('Dois', 181), e = cria('Entrou', 5000, { tipo: 'E', cat: 'Consultoria' }), pago = cria('Já pago', 100, { pago: true });
  fazer('fixo.criar', { desc: 'Contador', valor: 41129, dia: 5, cada: 'mes', cat: 'Custo fixo', conta: c1 });
  const fx = lista(m.ver()).find((x) => x.origem === 'fixo' && x.mesFixo === '2026-03').id, foto = () => JSON.stringify(m.ver().dados), antes = foto();
  const varios = (itens, data = '2026-03-09') => fazer('lanc.pagarVarios', { data, itens });
  recusa(() => varios([]), 'pelo menos um');
  recusa(() => varios([{ id: a, conta: c1 }, { id: pago, conta: c1 }]), 'Nada foi marcado. Já pago', 409);
  recusa(() => varios([{ id: a, conta: c1 }, { id: a, conta: c1 }]), 'Já está como pago', 409);
  recusa(() => varios([{ id: a, conta: c1 }, { id: b, conta: '' }]), 'Escolha a conta');
  recusa(() => varios([{ id: a, conta: c1 }, { id: b, conta: 'cb_outra' }]), 'Conta não encontrada', 404);
  recusa(() => varios([{ id: a, conta: c1 }, { id: 'cp|2026-03|x', conta: c1 }]), 'Comissões');
  recusa(() => varios([{ id: a, conta: c1 }, null]), 'Nada foi marcado');
  recusa(() => varios([{ id: a, conta: c1 }], '2026-03-11'), 'ainda não chegou');
  recusa(() => varios(Array.from({ length: 201 }, () => ({ id: a, conta: c1 }))), 'até 200');
  assert.strictEqual(foto(), antes, 'nada mudou');
  const r = varios([{ id: a, conta: c1 }, { id: b, conta: c2 }, { id: e, conta: c2 }, { id: fx, conta: c1 }]);
  assert.strictEqual(r.mudados, 4);
  const l = lista(r), de = (id) => { const x = l.find((y) => y.id === id); return [x.pagoEm, x.conta, x.valor]; };
  assert.deepStrictEqual([de(a), de(b), de(e), de(fx)], [['2026-03-09', c1, 3110], ['2026-03-09', c2, 181], ['2026-03-09', c2, 5000], ['2026-03-09', c1, 41129]]);
  const s = calculo.saldos(r.dados, r.hoje);
  assert.deepStrictEqual([s[c1], s[c2]], [100000 - 3110 - 41129, 5000 - 181 - 100]);
  // já pagos: conta e dia de vários, e voltar para em aberto; parcela de contrato junto
  fazer('regras.salvar', { regras: [{ nome: 'Conceitual', pct: 3, modo: 'pessoa' }] });
  const ct = fazer('contrato.criar', { proj: 'CASA X', cliente: 'Inventado', valor: 90000, parcelas: 1, primeiro: '2026-03-01' });
  const cx = ct.dados.contratos.find((x) => x.proj === 'CASA X'), pa = `pa|${cx.id}|${cx.parcelas[0].id}`;
  const muda = (ids, mais) => fazer('lanc.mudarVarios', { itens: ids.map((id) => ({ id })), ...mais }), volta = (ids) => fazer('lanc.desfazerVarios', { itens: ids.map((id) => ({ id })) });
  recusa(() => muda([a, pa], { conta: c2 }), 'Ainda não está como pago', 409);
  fazer('lanc.pagar', { id: pa, data: '2026-03-08', conta: c1 });
  const tr = fazer('lanc.criar', { tipo: 'T', desc: 'Passar', valor: 100, venc: '2026-03-02', conta: c1, destino: c2 }).lancamento, foto2 = foto();
  recusa(() => muda([a], {}), 'Escolha a conta ou o dia');
  recusa(() => muda([a, tr], { conta: c2 }), 'uma conta para outra');
  recusa(() => muda([a, fx], { data: '2026-03-11' }), 'ainda não chegou');
  recusa(() => muda([a, fx], { conta: 'cb_outra' }), 'Conta não encontrada', 404);
  recusa(() => muda([a, 'cp|2026-03|x'], { conta: c2 }), 'Comissões');
  recusa(() => muda([], { conta: c2 }), 'pelo menos um');
  recusa(() => volta([a, tr]), 'uma conta para outra');
  recusa(() => volta([a, a]), 'Nada mudou. Um');
  assert.strictEqual(foto(), foto2, 'nada mudou');
  let y = lista(muda([a, fx, pa], { conta: c2 })); const como = (id) => { const x = y.find((z) => z.id === id); return [x.pagoEm, x.conta]; };
  assert.deepStrictEqual([como(a), como(fx), como(pa)], [['2026-03-09', c2], ['2026-03-09', c2], ['2026-03-08', c2]], 'só a conta muda');
  y = lista(muda([a, fx, pa], { data: '2026-03-04' }));
  assert.deepStrictEqual([como(a), como(fx), como(pa)], [['2026-03-04', c2], ['2026-03-04', c2], ['2026-03-04', c2]], 'só o dia muda');
  fazer('ano.fechar', { ano: '2025' });
  recusa(() => muda([a], { data: '2025-12-30' }), '2025 está fechado', 409);
  y = lista(volta([a, fx, pa]));
  assert.deepStrictEqual([como(a)[0], como(fx)[0], como(pa)[0]], ['', '', '']);
  recusa(() => financeiro.mudar(m.caminho, 'escritorio', m.A.tokens, { op: 'lanc.mudarVarios', dados: { conta: c1, itens: [{ id: b }] } }, m.agora));
  recusa(() => financeiro.mudar(m.caminho, 'outro-escritorio', m.adm, { op: 'lanc.desfazerVarios', dados: { itens: [{ id: b }] } }, m.agora));
  ok('já pagos: trocar conta ou dia de vários e voltar para em aberto, todos ou nenhum');
  fazer('lanc.desfazer', { id: b });
  assert.strictEqual(m.ver().dados.lancamentos.find((x) => x.id === b).pagoEm, '');
  recusa(() => financeiro.mudar(m.caminho, 'escritorio', m.A.tokens, { op: 'lanc.pagarVarios', dados: { data: '2026-03-09', itens: [{ id: b, conta: c1 }] } }, m.agora));
  recusa(() => financeiro.mudar(m.caminho, 'outro-escritorio', m.adm, { op: 'lanc.pagarVarios', dados: { data: '2026-03-09', itens: [{ id: b, conta: c1 }] } }, m.agora));
  ok('baixa de vários: todos ou nenhum, cada um na sua conta, só admin com a senha e só na própria conta');
}

(async () => {
  contasELancamentos();
  baixaDeVarios();
  semPrevisao();
  reembolsos();
  await rotas();
  console.log('\nLANÇAMENTOS E REEMBOLSOS: tudo certo.');
})().catch((e) => { console.error(e); process.exit(1); });
