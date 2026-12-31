// lib/financeiro-arquivo.js -- o retrato do Financeiro para OUTRO programa da mesma pessoa ler (o RENDERIA do admin grava num arquivo).
// Só sai o que está escrito aqui, campo por campo: dado novo do Financeiro não entra sozinho. Nunca entram CPF, RG, CNPJ, chave Pix,
// senha, contato, anexo ou documento; se alguém digitou um número desses numa descrição, ele sai como [removido].
// As contas são as do calculo.js, o mesmo da tela: o arquivo e o Financeiro mostram sempre os mesmos números.
'use strict';
const calculo = require('../public/financeiro/calculo');

const NOME = 'renderia-financeiro.json';

// FINANCEIRO_ARQUIVO = "usuario|pasta do computador" (vários separados por ";"). Sem isso, a função não existe para ninguém.
function pastaDaConta(conta, texto = process.env.FINANCEIRO_ARQUIVO) {
  for (const parte of String(texto || '').split(';')) {
    const i = parte.indexOf('|');
    if (i > 0 && parte.slice(0, i).trim().toLowerCase() === String(conta || '').trim().toLowerCase()) return parte.slice(i + 1).trim();
  }
  return '';
}

const SIGILO = [
  /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, // e-mail (também é chave Pix)
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, // chave Pix aleatória
  /\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, // CNPJ
  /\b\d{3}\.?\d{3}\.?\d{3}[-/ ]?\d{2}\b/g, // CPF (e celular só com números)
  /\b\d{14}\b/g,
  /(\+?55[ -]?)?\(?\b\d{2}\)?[ -]?9?\d{4}[ -]\d{4}\b/g, // telefone
  /\b(rg|r\.g\.|senha|pix|cpf|cnpj)\b(\s*(n[ºo°.]*|é|:|=|-))*\s*[^\s,;]*\d[^\s,;]*/gi
];
const limpo = (v) => SIGILO.reduce((t, re) => t.replace(re, '[removido]'), String(v === undefined || v === null ? '' : v)).trim();
const reais = (centavos) => Math.round(centavos) / 100;

// r = o que financeiro.ver devolve ({ dados, pessoas, hoje }), já com sessão, conta e senha de admin conferidas
function montar(r, agora = Date.now()) {
  const doc = r.dados, hoje = r.hoje;
  const nomes = new Map((r.pessoas || []).map((p) => [p.id, p.nome])), nomeDe = (id) => nomes.get(id) || '';
  const contas = new Map((doc.contas || []).map((c) => [c.id, limpo(c.nome)])), conta = (id) => (id && contas.has(id) ? { id, nome: contas.get(id) } : null);
  const contratos = new Map((doc.contratos || []).map((c) => [c.id, c])), semAssinatura = new Set((doc.contratos || []).filter(calculo.semAssinatura).map((c) => c.id));
  const situacao = (x) => (x.pagoEm ? 'pago' : x.venc < hoje ? 'atrasado' : 'em aberto');
  const saldos = calculo.saldos(doc, hoje);

  const lancamentos = calculo.lancamentos(doc, calculo.mesMais(hoje.slice(0, 7), 12), nomeDe).map((x) => ({
    id: x.id,
    tipo: { E: 'entrada', S: 'saida', T: 'transferencia' }[x.tipo],
    categoria: x.cat || '',
    descricao: limpo(x.desc),
    projeto: limpo(x.proj),
    favorecido: limpo(x.fav || (x.origem === 'comissao' ? nomeDe(x.pessoa) : x.origem === 'parcela' ? (contratos.get(x.contrato) || {}).cliente : '')),
    valor: reais(x.valor),
    vencimento: x.venc || '',
    pagoEm: x.pagoEm || '',
    situacao: situacao(x),
    contaOrigem: x.tipo === 'E' ? null : conta(x.conta),
    contaDestino: x.tipo === 'E' ? conta(x.conta) : x.tipo === 'T' ? conta(x.destino) : null,
    ...(x.contrato && semAssinatura.has(x.contrato) ? { contratoSemAssinatura: true } : {})
  }));

  const parcelasDosContratos = (doc.contratos || []).flatMap((c) => c.parcelas.map((p, n) => ({
    id: `pa|${c.id}|${p.id}`,
    contrato: c.id,
    projeto: limpo(c.proj),
    cliente: limpo(c.cliente),
    parcela: `${n + 1}/${c.parcelas.length}`,
    valor: reais(p.valor),
    vencimento: p.venc,
    pagoEm: p.pagoEm || '',
    situacao: situacao(p),
    contaDestino: conta(p.conta),
    contratoAssinado: !semAssinatura.has(c.id)
  })));

  const custosFixos = (doc.fixos || []).map((f) => ({
    id: f.id, descricao: limpo(f.desc), categoria: f.cat, valor: reais(calculo.valorDoFixo(f, hoje.slice(0, 7))), dia: f.dia, repete: f.cada === 'ano' ? 'todo ano' : 'todo mes',
    desde: f.desde, ate: f.ate || '', ativo: !f.ate || f.ate >= hoje.slice(0, 7), contaOrigem: conta(f.conta)
  }));

  const emprestimos = calculo.emprestimos(doc, hoje).map((e) => ({
    nome: limpo(e.nome), entrou: reais(e.entrou), saiu: reais(e.saiu), falta: reais(Math.abs(e.falta)),
    situacao: e.falta > 0 ? 'o escritorio deve' : e.falta < 0 ? 'devem ao escritorio' : 'quitado',
    movimentos: e.vezes.map((v) => ({ data: v.dia, tipo: v.tipo === 'E' ? 'entrada' : 'saida', valor: reais(v.valor) }))
  }));

  const comissoesAPagar = calculo.comissoes(doc).filter((x) => !x.paga && !x.caixa).map((x) => ({
    id: x.chave, pessoa: x.sem ? '' : limpo(nomeDe(x.quem)), tipo: x.re ? 'reembolso' : x.rt ? 'rt' : 'comissao', projeto: limpo(x.proj), item: limpo(x.item), parcela: limpo(x.parcela),
    valor: reais(x.valor), pagarEm: x.mes + '-01', situacao: x.sem ? 'falta definir a pessoa' : x.mes + '-01' < hoje ? 'atrasado' : 'em aberto'
  })).sort((a, b) => a.pagarEm.localeCompare(b.pagarEm) || a.pessoa.localeCompare(b.pessoa, 'pt-BR'));

  return {
    arquivo: 'RENDERIA Financeiro', versao: 1,
    gravadoEm: new Date(agora).toISOString(),
    gravadoEmBrasilia: new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(agora)),
    hoje, moeda: 'BRL',
    comoLer: [
      'Valores em reais. Datas AAAA-MM-DD; vazio = ainda nao pago ou sem fim.',
      'O saldo das contas e o de hoje e so conta o que ja foi pago.',
      'As parcelas dos contratos e as comissoes a pagar ja estao dentro de lancamentos (as comissoes, somadas por pessoa e mes): nao somar duas vezes.',
      'Emprestimo mexe no saldo, mas nao e receita nem despesa. Transferencia e entre contas do escritorio.',
      'contratoSemAssinatura = ainda nao assinado: nao contar como certo. Custos fixos aparecem em lancamentos ate 12 meses a frente.'
    ],
    contas: (doc.contas || []).map((c) => ({ id: c.id, nome: limpo(c.nome), saldo: reais(saldos[c.id] || 0) })),
    lancamentos, parcelasDosContratos, custosFixos, emprestimos, comissoesAPagar
  };
}

module.exports = { NOME, pastaDaConta, montar, limpo };
