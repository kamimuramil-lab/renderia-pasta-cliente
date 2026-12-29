// lib/historico-financeiro.js -- TRAZER O HISTÓRICO de outro sistema para o Financeiro (contas, lançamentos, contratos com
// parcelas e propostas), a partir de um arquivo que o próprio escritório escolhe em Ajustes. Só admin com a SENHA.
//   historico.conferir  diz o que entraria e o que parece repetido. Não grava nada.
//   historico.trazer    guarda uma cópia, SOMA ao que existe (nunca muda nem apaga o que já estava) e anota o que trouxe.
//   historico.desfazer  tira só o que veio do arquivo; o que foi lançado aqui antes ou depois fica.
//   historico.comparar  compara um período do arquivo com o RENDERIA. Não grava nada.
// Cada item traz `orig` (o id no sistema de origem): trazer o mesmo arquivo de novo não duplica.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');
const financeiro = require('./financeiro');
const propostas = require('./propostas');
const calculo = require('../public/financeiro/calculo');

const { ErroFinanceiro, LIMITES } = financeiro;
const falha = (m, status = 400) => { throw new ErroFinanceiro(m, status); };
const linha = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const dataOk = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t + 'T12:00:00Z')) && new Date(t + 'T12:00:00Z').toISOString().slice(0, 10) === t && t >= '1900-01-01' && t <= '2100-12-31';
const dataOu = (v, sem = '') => (dataOk(v) ? v : sem);
const valorOk = (v) => Number.isInteger(v) && v > 0 && v <= LIMITES.valor;
const inteiro = (v) => (Number.isInteger(v) && v >= 0 && v <= LIMITES.valor ? v : 0);
const lista = (v) => (Array.isArray(v) ? v : []);
const diasEntre = (a, b) => Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000;
const PERTO = 5; // dias de diferença para "mesmo valor em data próxima" parecer o mesmo

// O arquivo é conferido campo a campo: só passa o que se conhece, e um item errado para tudo (nada entra pela metade).
function lerArquivo(bruto, hoje) {
  if (!bruto || typeof bruto !== 'object' || bruto.formato !== 'renderia-historico' || bruto.versao !== 1) falha('Este não é um arquivo de histórico do RENDERIA.');
  const usados = new Set();
  const orig = (x, onde) => { const o = linha(x && x.orig, 60); if (!o || usados.has(onde + o)) falha(`O arquivo tem item sem identificação ou repetido (${onde}).`); usados.add(onde + o); return o; };
  const contas = lista(bruto.contas).map((c) => ({ nome: linha(c.nome, 40) || falha('Conta sem nome no arquivo.'), saldo: Number.isInteger(c.saldo) && Math.abs(c.saldo) <= LIMITES.valor ? c.saldo : 0, desde: dataOk(c.desde) ? c.desde : falha('Conta sem a data do saldo no arquivo.'), fora: c.fora === true }));
  const nomes = new Set(contas.map((c) => c.nome));
  const conta = (n) => (!n ? '' : nomes.has(n) ? n : falha('O arquivo cita uma conta que não está nele.'));
  const pago = (v) => { if (!v) return ''; if (!dataOk(v) || v > hoje) falha('O arquivo tem pagamento com data inválida ou no futuro.'); return v; };
  const base = (x, onde) => ({ orig: orig(x, onde), venc: dataOk(x.venc) ? x.venc : falha('O arquivo tem lançamento sem data.'), valor: valorOk(x.valor) ? x.valor : falha('O arquivo tem lançamento sem valor.'), pagoEm: pago(x.pagoEm), conta: conta(x.conta) });
  const lancamentos = lista(bruto.lancamentos).map((x) => {
    const tipo = ['E', 'S', 'T'].includes(x.tipo) ? x.tipo : falha('O arquivo tem lançamento de tipo desconhecido.');
    const cat = tipo === 'T' ? 'Transferência' : calculo.CATEGORIAS[tipo].includes(x.cat) ? x.cat : falha('O arquivo tem categoria desconhecida: ' + linha(x.cat, 40));
    const a = { ...base(x, 'l'), tipo, cat, desc: linha(x.desc, 140) || 'Sem descrição', proj: tipo === 'T' ? '' : linha(x.proj, 80), destino: tipo === 'T' ? conta(x.destino) : '', criadoEm: dataOu(x.criadoEm, hoje) };
    if (tipo !== 'T' && linha(x.fav, 80)) a.fav = linha(x.fav, 80);
    if (cat === calculo.EMPRESTIMO && !a.fav) falha('O arquivo tem empréstimo sem dizer de quem.');
    return a;
  });
  // a receber sem data: vai para a lista à parte, nunca para o saldo
  const semPrevisao = lista(bruto.semPrevisao).map((x) => {
    const a = { orig: orig(x, 'l'), desc: linha(x.desc, 140) || 'Sem descrição', cat: calculo.CATEGORIAS.E.includes(x.cat) && !['RT', calculo.EMPRESTIMO].includes(x.cat) ? x.cat : falha('O arquivo tem categoria desconhecida: ' + linha(x.cat, 40)), proj: linha(x.proj, 80), valor: valorOk(x.valor) ? x.valor : falha('O arquivo tem lançamento sem valor.'), obs: texto(x.obs, 2000), criadoEm: dataOu(x.criadoEm, hoje) };
    if (linha(x.fav, 80)) a.fav = linha(x.fav, 80);
    return a;
  });
  const contratos = lista(bruto.contratos).map((c) => ({
    orig: orig(c, 'c'), proj: linha(c.proj, 80) || falha('Contrato sem projeto no arquivo.'), cliente: linha(c.cliente, 120), tipo: linha(c.tipo, 120), criadoEm: dataOu(c.criadoEm, hoje), valor: valorOk(c.valor) ? c.valor : falha('Contrato sem valor no arquivo.'),
    parcelas: lista(c.parcelas).slice(0, LIMITES.parcelas + 1).map((p) => base(p, 'l'))
  }));
  if (contratos.some((c) => !c.parcelas.length || c.parcelas.length > LIMITES.parcelas)) falha('Contrato sem parcelas (ou com parcelas demais) no arquivo.');
  const props = lista(bruto.propostas).map((p) => ({
    orig: orig(p, 'p'), nome: linha(p.nome, 120) || 'Sem nome', tipo: linha(p.tipo, 60), m2: Number(p.m2) > 0 && Number(p.m2) < 100000 ? Math.round(Number(p.m2) * 100) / 100 : 0, status: propostas.STATUS.includes(p.status) ? p.status : falha('Proposta com situação desconhecida no arquivo.'),
    chegou: dataOu(p.chegou, hoje), mudou: dataOu(p.mudou, hoje), fechouEm: p.status === 'fechou' ? dataOu(p.fechouEm, dataOu(p.chegou, hoje)) : '', fone: linha(p.fone, 40), email: linha(p.email, 120), end: linha(p.end, 200), niver: dataOu(p.niver), prof: linha(p.prof, 120), como: linha(p.como, 60),
    porque: texto(p.porque, 3000), invest: linha(p.invest, 200), valor: inteiro(p.valor), acomp: inteiro(p.acomp), obs: linha(p.obs, 300), proj: linha(p.proj, 80), quem: linha(p.quem, 120), contratoOrig: linha(p.contratoOrig, 60),
    comentarios: lista(p.comentarios).slice(0, 300).map((c) => ({ n: linha(c.n, 80) || 'Histórico', em: Number.isNaN(Date.parse(c.em)) ? hoje + 'T12:00:00.000Z' : new Date(c.em).toISOString(), texto: texto(c.texto, 3000) })).filter((c) => c.texto)
  }));
  const anosFechados = [...new Set(lista(bruto.anosFechados).map(String))].filter((a) => /^20\d{2}$/.test(a) && a <= hoje.slice(0, 4));
  if (!lancamentos.length && !semPrevisao.length && !contratos.length && !props.length) falha('O arquivo está vazio.');
  return { de: linha(bruto.de, 40) || 'outro sistema', contas, lancamentos, semPrevisao, contratos, propostas: props, anosFechados };
}

const dia = (x) => x.pagoEm || x.venc;
// casa um a um os de mesmo tipo e valor com a data mais próxima (até `perto` dias)
function casar(a, b, perto) {
  const por = new Map(), pares = [], sobraA = [];
  for (const x of b) { const k = x.tipo + x.valor; if (!por.has(k)) por.set(k, []); por.get(k).push(x); }
  for (const x of a) {
    const l = por.get(x.tipo + x.valor) || [];
    let melhor = -1;
    l.forEach((y, i) => { const n = diasEntre(dia(x), dia(y)); if (n <= perto && (melhor < 0 || n < diasEntre(dia(x), dia(l[melhor])))) melhor = i; });
    if (melhor < 0) sobraA.push(x); else pares.push([x, l.splice(melhor, 1)[0]]);
  }
  return { pares, sobraA, sobraB: [...por.values()].flat() };
}

// o que entra de verdade: tira o que já veio antes e o que parece já estar aqui
function planejar(arq, doc, docP, mapa) {
  // de cada conta do arquivo: a escolhida na tela; sem escolha, a de mesmo nome; '' = criar
  const m = mapa && typeof mapa === 'object' ? mapa : {}, tem = (k) => Object.prototype.hasOwnProperty.call(m, k);
  const contas = arq.contas.map((c) => ({ ...c, aqui: tem(c.nome) ? (m[c.nome] ? (doc.contas.find((x) => x.id === m[c.nome]) || falha('Conta não encontrada.')).id : '') : (doc.contas.find((x) => semAcento(x.nome) === semAcento(c.nome)) || { id: '' }).id }));
  const jaVeio = new Set([...doc.lancamentos.map((x) => x.orig), ...doc.semPrevisao.map((x) => x.orig), ...doc.contratos.flatMap((c) => c.parcelas.map((p) => p.orig))].filter(Boolean));
  const contratoVeio = new Set(doc.contratos.map((c) => c.orig).filter(Boolean)), propostaVeio = new Set(docP.propostas.map((p) => p.orig).filter(Boolean));
  const novos = arq.lancamentos.filter((x) => !jaVeio.has(x.orig));
  const semData = arq.semPrevisao.filter((x) => !jaVeio.has(x.orig));
  const { pares, sobraA } = casar(novos.filter((x) => x.tipo !== 'T'), doc.lancamentos.filter((x) => !x.orig && x.tipo !== 'T'), PERTO);
  const daqui = doc.contratos.filter((c) => !c.orig), igual = (c) => daqui.find((x) => semAcento(x.proj) === semAcento(c.proj) && Math.abs(x.valor - c.valor) <= x.valor * 0.02);
  const cts = arq.contratos.filter((c) => !contratoVeio.has(c.orig)), pps = arq.propostas.filter((p) => !propostaVeio.has(p.orig));
  const mesma = (p) => docP.propostas.some((x) => !x.orig && semAcento(x.nome) === semAcento(p.nome) && semAcento(x.proj) === semAcento(p.proj));
  return {
    lancamentos: [...sobraA, ...novos.filter((x) => x.tipo === 'T')], lancIguais: pares, semPrevisao: semData, contratos: cts.filter((c) => !igual(c)), contratosIguais: cts.filter(igual), propostas: pps.filter((p) => !mesma(p)), propostasIguais: pps.filter(mesma),
    jaTrazidos: arq.lancamentos.length - novos.length + arq.semPrevisao.length - semData.length + arq.contratos.length - cts.length + arq.propostas.length - pps.length,
    contas, contasNovas: contas.filter((c) => !c.aqui)
  };
}
function resumo(arq, plano) {
  const anos = {}, poe = (x, tipo) => { const o = anos[dia(x).slice(0, 4)] || (anos[dia(x).slice(0, 4)] = { e: 0, s: 0, n: 0 }); o.n++; if (x.pagoEm && tipo !== 'T') o[tipo === 'E' ? 'e' : 's'] += x.valor; };
  plano.lancamentos.forEach((x) => poe(x, x.tipo)); plano.contratos.forEach((c) => c.parcelas.forEach((p) => poe(p, 'E')));
  return {
    de: arq.de, anos: Object.keys(anos).sort().map((a) => ({ ano: a, ...anos[a] })), lancamentos: plano.lancamentos.length, semPrevisao: plano.semPrevisao.length, valorSemPrevisao: calculo.soma(plano.semPrevisao), contratos: plano.contratos.length, parcelas: plano.contratos.reduce((n, c) => n + c.parcelas.length, 0),
    propostas: plano.propostas.length, fecharam: plano.propostas.filter((p) => p.status === 'fechou').length, naoFecharam: plano.propostas.filter((p) => p.status === 'nao').length, jaTrazidos: plano.jaTrazidos,
    contas: plano.contas.map((c) => ({ nome: c.nome, aqui: c.aqui })), anosFechados: arq.anosFechados,
    iguais: plano.lancIguais.slice(0, 200).map(([x, y]) => ({ tipo: x.tipo, valor: x.valor, la: x.desc, diaLa: dia(x), aqui: y.desc, diaAqui: dia(y) })), nIguais: plano.lancIguais.length,
    contratosIguais: plano.contratosIguais.map((c) => c.proj), propostasIguais: plano.propostasIguais.map((p) => p.nome)
  };
}

const novoId = (p, orig) => p + '_' + crypto.createHash('sha256').update(p + '|' + orig).digest('hex').slice(0, 16);
function trazer(caminhoEstado, conta, quem, arq, hoje, mapa) {
  const doc = financeiro.ler(caminhoEstado, conta), docP = propostas.ler(caminhoEstado, conta), plano = planejar(arq, doc, docP, mapa);
  if (doc.trazido) falha('Já há um histórico trazido. Desfaça antes de trazer outro.', 409);
  if (!plano.lancamentos.length && !plano.semPrevisao.length && !plano.contratos.length && !plano.propostas.length) falha('Nada novo neste arquivo.');
  if (doc.lancamentos.length + plano.lancamentos.length > LIMITES.lancamentos || doc.semPrevisao.length + plano.semPrevisao.length > LIMITES.semPrevisao || doc.contratos.length + plano.contratos.length > LIMITES.contratos || doc.contas.length + plano.contasNovas.length > LIMITES.contas || docP.propostas.length + plano.propostas.length > propostas.LIMITES.propostas) falha('O arquivo é grande demais para o Financeiro.', 413);
  const antes = { financeiro: JSON.parse(JSON.stringify(doc)), propostas: JSON.parse(JSON.stringify(docP)) };
  const pasta = path.join(financeiro.pasta(caminhoEstado), equipe.idConta(conta));
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'antes-do-historico.json'), JSON.stringify(antes));

  const semConta = !doc.contas.some((c) => !c.fora), novas = plano.contasNovas.map((c) => ({ id: novoId('cb', c.nome + crypto.randomBytes(4).toString('hex')), nome: c.nome, titular: '', doc: '', ag: '', num: '', saldo: c.saldo, desde: c.desde, tipoPix: 'CNPJ', pix: '', fora: c.fora, receber: false }));
  if (semConta && novas.length && novas.every((c) => c.fora)) novas[0].fora = false;
  doc.contas.push(...novas);
  const ids = new Map(plano.contas.map((c) => [c.nome, c.aqui || novas.find((x) => x.nome === c.nome).id])), idDe = (nome) => (nome ? ids.get(nome) : '');
  for (const x of plano.lancamentos) doc.lancamentos.push({ id: novoId('la', x.orig), ...x, conta: idDe(x.conta), destino: idDe(x.destino), anexo: '' });
  for (const x of plano.semPrevisao) doc.semPrevisao.push({ id: novoId('la', x.orig), ...x, anexo: '' });
  const ctDe = new Map();
  for (const c of plano.contratos) {
    const id = novoId('ct', c.orig);
    ctDe.set(c.orig, id);
    // sem regras de comissão: o passado não é refeito
    doc.contratos.push({ id, orig: c.orig, proj: c.proj, cliente: c.cliente, tipo: c.tipo, criadoEm: c.criadoEm, valor: c.valor, time: [], passos: { gerado: '', enviado: '', assinado: '', projeto: '', antigo: c.criadoEm }, itens: [], parcelas: c.parcelas.map((p) => ({ id: novoId('pc', p.orig), orig: p.orig, venc: p.venc, valor: p.valor, pagoEm: p.pagoEm, conta: idDe(p.conta) })) });
  }
  const admins = quem.equipe.filter((p) => p.admin && p.ativo), dono = (n) => (admins.find((p) => semAcento(p.nome) === semAcento(n)) || admins.find((p) => n && semAcento(p.nome).split(' ')[0] === semAcento(n).split(' ')[0]) || { id: quem.id }).id;
  for (const p of plano.propostas) {
    const { contratoOrig, comentarios, quem: resp, ...resto } = p, id = novoId('pp', p.orig);
    docP.propostas.push({ id, ...resto, quer: '', link: '', reuniao: '', prazo: '', quem: dono(resp), contrato: ctDe.get(contratoOrig) || '', origem: 'manual', anexos: [], comentarios: comentarios.map((c, i) => ({ id: novoId('cm', p.orig + '|' + i), p: '', ...c, itens: [], anexos: [], marcados: [] })) });
  }
  const anos = arq.anosFechados.filter((a) => !lista(doc.anosFechados).includes(a));
  if (anos.length) doc.anosFechados = [...lista(doc.anosFechados), ...anos].sort();
  const r = resumo(arq, plano);
  doc.trazido = { em: hoje, por: quem.id, de: arq.de, lancamentos: r.lancamentos, semPrevisao: r.semPrevisao, contratos: r.contratos, propostas: r.propostas, contas: novas.map((c) => c.id), anos };
  gravarOsDois(caminhoEstado, conta, doc, docP, antes);
  financeiro.anotar(caminhoEstado, conta, quem, 'historico.trazer', { de: arq.de, lancamentos: r.lancamentos, contratos: r.contratos, propostas: r.propostas });
  return doc;
}
// os dois arquivos valem juntos: se o das propostas não gravar, o do dinheiro volta
function gravarOsDois(caminhoEstado, conta, doc, docP, antes) {
  doc.rev += 1;
  financeiro.gravar(caminhoEstado, conta, doc);
  try { propostas.gravar(caminhoEstado, conta, docP); } catch (e) { financeiro.gravar(caminhoEstado, conta, { ...antes.financeiro, rev: doc.rev + 1 }); throw e; }
}
function desfazer(caminhoEstado, conta, quem) {
  const doc = financeiro.ler(caminhoEstado, conta), docP = propostas.ler(caminhoEstado, conta), t = doc.trazido;
  if (!t) falha('Não há histórico para desfazer.', 404);
  const antes = { financeiro: JSON.parse(JSON.stringify(doc)) };
  const cts = new Set(doc.contratos.filter((c) => c.orig).map((c) => c.id));
  // só trava no que se perderia: contrato trazido que ganhou comissão, documento ou ficha; lançamento trazido com anexo
  if (doc.contratos.some((c) => c.orig && ((c.itens || []).length || c.assinado || Object.prototype.hasOwnProperty.call(docP.fichas, c.id))) || [...doc.lancamentos, ...doc.semPrevisao].some((x) => x.orig && x.anexo)) falha('Alguém já colocou documento, ficha ou comissão no que foi trazido. Tire antes, para não perder.', 409);
  if (docP.propostas.some((p) => p.orig && (p.anexos.length || p.comentarios.some((c) => c.anexos.length)))) falha('Há arquivo anexado em proposta trazida. Tire antes, para não perder.', 409);
  const tirados = new Set([...doc.lancamentos, ...doc.semPrevisao].filter((x) => x.orig).map((x) => x.id));
  doc.lancamentos = doc.lancamentos.filter((x) => !x.orig);
  doc.semPrevisao = doc.semPrevisao.filter((x) => !x.orig);
  doc.contratos = doc.contratos.filter((c) => !c.orig);
  for (const k of Object.keys(doc.notas)) if (tirados.has(k) || (k.startsWith('pa|') && cts.has(k.split('|')[1]))) delete doc.notas[k];
  // conta trazida que já foi usada aqui fica
  const emUso = new Set([...doc.lancamentos.flatMap((x) => [x.conta, x.destino]), ...doc.contratos.flatMap((c) => c.parcelas.map((p) => p.conta)), ...doc.fixos.map((f) => f.conta), ...Object.values(doc.fixosPagos).map((g) => g.conta), ...doc.pagamentos.map((p) => p.conta)]);
  doc.contas = doc.contas.filter((c) => !t.contas.includes(c.id) || emUso.has(c.id));
  doc.anosFechados = lista(doc.anosFechados).filter((a) => !t.anos.includes(a));
  docP.propostas = docP.propostas.filter((p) => !p.orig);
  for (const p of docP.propostas) if (cts.has(p.contrato)) p.contrato = '';
  delete doc.trazido;
  gravarOsDois(caminhoEstado, conta, doc, docP, antes);
  financeiro.anotar(caminhoEstado, conta, quem, 'historico.desfazer', { de: t.de });
  return doc;
}
// Só o que foi pago no período, dos dois lados. Mesmo tipo e valor até 5 dias de diferença = o mesmo.
function comparar(arq, doc, de, ate, nomeDe) {
  if (!dataOk(de) || !dataOk(ate) || de > ate) falha('Confira o período.');
  const no = (x) => x.tipo !== 'T' && x.pagoEm && x.pagoEm >= de && x.pagoEm <= ate;
  const la = [...arq.lancamentos, ...arq.contratos.flatMap((c) => c.parcelas.map((p, i) => ({ ...p, tipo: 'E', desc: `${c.cliente || c.proj}, parcela ${i + 1}/${c.parcelas.length}`, proj: c.proj })))].filter(no);
  const aqui = calculo.lancamentos(doc, ate.slice(0, 7), nomeDe).filter(no);
  const { pares, sobraA, sobraB } = casar(la, aqui, PERTO);
  const soma = (l) => ({ n: l.length, e: calculo.soma(l.filter((x) => x.tipo === 'E')), s: calculo.soma(l.filter((x) => x.tipo === 'S')) });
  const curto = (l) => l.sort((a, b) => dia(a).localeCompare(dia(b))).slice(0, 300).map((x) => ({ tipo: x.tipo, desc: x.desc, proj: x.proj || '', dia: dia(x), valor: x.valor }));
  return { origem: arq.de, de, ate, la: soma(la), aqui: soma(aqui), iguais: pares.length, soLa: curto(sobraA), soAqui: curto(sobraB), outroDia: pares.filter(([x, y]) => x.pagoEm !== y.pagoEm).length };
}

const OPS = ['historico.conferir', 'historico.trazer', 'historico.desfazer', 'historico.comparar'];
function mudar(caminhoEstado, conta, tokens, { op, dados } = {}, agora = Date.now()) {
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens), hoje = financeiro.hojeNoBrasil(agora), d = dados && typeof dados === 'object' ? dados : {};
  if (op === 'historico.desfazer') desfazer(caminhoEstado, conta, quem);
  else {
    const arq = lerArquivo(d.arquivo, hoje);
    if (op === 'historico.trazer') trazer(caminhoEstado, conta, quem, arq, hoje, d.contas);
    else {
      const doc = financeiro.ler(caminhoEstado, conta);
      if (op === 'historico.comparar') return { comparacao: comparar(arq, doc, d.de, d.ate, (id) => (quem.equipe.find((p) => p.id === id) || {}).nome || '') };
      return { resumo: resumo(arq, planejar(arq, doc, propostas.ler(caminhoEstado, conta), d.contas)) };
    }
  }
  return financeiro.ver(caminhoEstado, conta, tokens, agora);
}
module.exports = { OPS, mudar };
