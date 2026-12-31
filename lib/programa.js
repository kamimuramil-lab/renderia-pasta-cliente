// lib/programa.js -- as VERSÕES do programa: qual existe, quem já pode receber e onde está o arquivo. O programa pergunta ao abrir e se atualiza.
// Quem manda aqui é a ASSINATURA: publicar, liberar e retirar só valem se o pedido vier assinado com a chave que fica no computador do dono do
// RENDERIA (aqui só existe a metade pública, que confere e não assina). A própria versão também é assinada, e o programa confere de novo antes de
// usar: nem quem invadisse este servidor conseguiria entregar um programa falso.
// Versão nova nasce em TESTE (só as contas indicadas recebem) e só vai para todos com o pedido "liberar".
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const CHAVE_PUBLICA = process.env.PROGRAMA_CHAVE_PUBLICA || 'MCowBQYDK2VwAyEAxhwIy9d2NlCZJP4FkZM0qyqAtAvRx3xXU3xbdnfokec=';
const VALIDADE = 10 * 60 * 1000; // um pedido assinado vale 10 minutos e uma vez só
const LIMITE = 400 * 1024 * 1024;
const PREFIXO = 'programa/';

class ErroPrograma extends Error { constructor(mensagem, status = 400) { super(mensagem); this.status = status; } }

function abrir(pacote, tipo, chave = CHAVE_PUBLICA) {
  try {
    const { texto, assinatura } = pacote || {};
    if (typeof texto !== 'string' || typeof assinatura !== 'string' || texto.length > 20000) return null;
    const publica = crypto.createPublicKey({ key: Buffer.from(chave, 'base64'), format: 'der', type: 'spki' });
    if (!crypto.verify(null, Buffer.from(texto, 'utf8'), publica, Buffer.from(assinatura, 'base64'))) return null;
    const d = JSON.parse(texto);
    return d && d.tipo === tipo ? d : null;
  } catch (e) { return null; }
}

const numeros = (v) => (/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(v || '')) ? String(v).split('.').map(Number) : null);
function comparar(a, b) { // versão que não existe conta como a menor de todas
  const x = numeros(a), y = numeros(b);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

const arquivoDe = (dadosPath) => path.join(path.dirname(dadosPath), 'programa.json');
function ler(dadosPath) {
  const arq = arquivoDe(dadosPath);
  if (!fs.existsSync(arq)) return { versoes: [], contas: [], teste: '', todos: '', ultimoPedido: 0 };
  return JSON.parse(fs.readFileSync(arq, 'utf8')); // estragado: lança, e ninguém recebe nada até alguém ver
}
function gravar(dadosPath, estado) {
  const arq = arquivoDe(dadosPath), temporario = arq + '.tmp';
  fs.writeFileSync(temporario, JSON.stringify(estado, null, 1));
  fs.renameSync(temporario, arq);
}

const achar = (estado, versao) => estado.versoes.find((v) => v.versao === versao);
const contaDeTeste = (estado, conta) => estado.contas.includes(String(conta || '').trim().toLowerCase());

// a versão que esta conta deve ter (ou null)
function paraConta(dadosPath, conta) {
  const e = ler(dadosPath);
  const versao = contaDeTeste(e, conta) && comparar(e.teste, e.todos) > 0 ? e.teste : e.todos;
  const v = versao && achar(e, versao);
  return v && v.pronta ? v : null;
}

const resumo = (e) => ({ teste: e.teste || null, todos: e.todos || null, contasDeTeste: e.contas, versoes: e.versoes.map((v) => ({ versao: v.versao, pronta: !!v.pronta, liberada: !!v.liberadaEm })) });

// armazenamento = { urlParaEnviar(chave, tamanho), urlTemporaria(chave), listarArquivos(prefixo), excluirArquivo(chave) }
async function atender(dadosPath, pacote, armazenamento, agora = Date.now()) {
  const p = abrir(pacote, 'pedido');
  if (!p) throw new ErroPrograma('Pedido sem assinatura válida.', 403);
  const e = ler(dadosPath);
  if (!Number.isFinite(p.quando) || Math.abs(agora - p.quando) > VALIDADE || p.quando <= e.ultimoPedido) throw new ErroPrograma('Pedido vencido ou repetido.', 403);
  e.ultimoPedido = p.quando;
  gravar(dadosPath, e); // gasta o pedido antes de qualquer espera

  if (p.acao === 'ver') return resumo(e);

  if (p.acao === 'enviar') {
    const v = abrir(p.versao, 'versao');
    if (!v || !numeros(v.versao) || !/^[0-9a-f]{64}$/.test(v.sha256) || !(v.tamanho > 0 && v.tamanho <= LIMITE)) throw new ErroPrograma('Versão sem assinatura válida.');
    const ja = achar(e, v.versao);
    if (ja && ja.pronta) throw new ErroPrograma(`A ${v.versao} já foi enviada. Suba o número para enviar outra.`, 409);
    const maior = e.versoes.filter((x) => x.pronta).reduce((m, x) => (comparar(x.versao, m) > 0 ? x.versao : m), '');
    if (comparar(v.versao, maior) <= 0) throw new ErroPrograma(`Já existe a ${maior}: a nova precisa ter número maior.`, 409);
    const chave = `${PREFIXO}RENDERIA-${v.versao}-${v.sha256.slice(0, 12)}.exe`;
    e.versoes = e.versoes.filter((x) => x !== ja).concat({ versao: v.versao, chave, tamanho: v.tamanho, pacote: { texto: p.versao.texto, assinatura: p.versao.assinatura }, pronta: false });
    gravar(dadosPath, e);
    return { url: await armazenamento.urlParaEnviar(chave, v.tamanho) };
  }

  const v = achar(e, p.versao);
  if (!v) throw new ErroPrograma(`Não encontrei a versão ${p.versao}.`, 404);

  if (p.acao === 'conferir' || p.acao === 'testar') { // o arquivo chegou inteiro?
    const guardado = (await armazenamento.listarArquivos(PREFIXO)).find((a) => a.chave === v.chave);
    if (!guardado || guardado.bytes !== v.tamanho) throw new ErroPrograma('O arquivo não chegou inteiro. Envie de novo.', 409);
    if (p.acao === 'conferir') return { url: await armazenamento.urlTemporaria(v.chave) }; // quem enviou baixa de volta e compara
  }

  const atual = ler(dadosPath), alvo = achar(atual, p.versao); // relê: pode ter havido espera
  if (p.acao === 'testar') {
    const contas = (Array.isArray(p.contas) ? p.contas : []).map((c) => String(c).trim().toLowerCase()).filter(Boolean);
    if (!contas.length) throw new ErroPrograma('Diga quais contas testam.');
    Object.assign(alvo, { pronta: true }); atual.contas = contas; atual.teste = alvo.versao;
  } else if (p.acao === 'liberar') {
    if (!alvo.pronta) throw new ErroPrograma('Essa versão ainda não passou pelo teste.', 409);
    alvo.liberadaEm = agora; atual.todos = alvo.versao;
  } else if (p.acao === 'retirar') {
    // ninguém mais recebe esta; "todos" volta para a última liberada antes dela
    alvo.pronta = false; delete alvo.liberadaEm;
    if (atual.teste === alvo.versao) atual.teste = '';
    if (atual.todos === alvo.versao) atual.todos = atual.versoes.filter((x) => x.pronta && x.liberadaEm).reduce((m, x) => (comparar(x.versao, m) > 0 ? x.versao : m), '');
  } else throw new ErroPrograma('Pedido desconhecido.');

  // guarda o arquivo do teste, o de todos e o liberado antes dele; o resto sai do armazenamento
  const liberadas = atual.versoes.filter((x) => x.pronta && x.liberadaEm).sort((a, b) => comparar(b.versao, a.versao)).slice(0, 2);
  const fica = new Set([atual.teste, atual.todos, ...liberadas.map((x) => x.versao)].filter(Boolean));
  const sai = p.acao === 'testar' ? [] : atual.versoes.filter((x) => !fica.has(x.versao));
  atual.versoes = atual.versoes.filter((x) => !sai.includes(x) || x === alvo);
  gravar(dadosPath, atual);
  for (const x of sai) { try { await armazenamento.excluirArquivo(x.chave); } catch (err) { console.error('Programa: não consegui apagar o arquivo antigo', x.versao, err.message); } }
  return resumo(atual);
}

module.exports = { ErroPrograma, PREFIXO, abrir, comparar, paraConta, atender };
