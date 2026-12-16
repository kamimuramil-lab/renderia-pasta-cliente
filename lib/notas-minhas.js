// lib/notas-minhas.js
// NOTAS "SÓ MINHAS" (dez/2026): o segundo painel do botão de Notas do programa. São de UMA pessoa da equipe: ninguém mais as
// recebe, nem admin. Quem é a pessoa sai SEMPRE do x-pessoa-token (nunca do corpo nem do endereço); conta sem equipe cadastrada
// tem uma gaveta só, a da conta. Um arquivo por pessoa, em notas-minhas/<conta>/<pessoa>.json, ao lado do arquivo de dados.
// As notas "Do projeto" (da equipe toda, na Pasta do Cliente) são outra coisa: lib/notas.js.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');

const LIMITES = { notas: 1000, texto: 8000, nomeDoProjeto: 120 };

class ErroNotasMinhas extends Error {
  constructor(mensagem, status = 400, extra = {}) { super(mensagem); this.status = status; this.extra = extra; }
}
const idValido = (v) => typeof v === 'string' && /^[\w-]{2,80}$/.test(v);

const pastaDasNotas = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'notas-minhas');
const pastaDaConta = (caminhoEstado, conta) => path.join(pastaDasNotas(caminhoEstado), equipe.idConta(conta));

function arquivoDeQuem(caminhoEstado, conta, tokens) {
  const doc = equipe.ler(caminhoEstado, conta);
  let dono = '_conta';
  if (doc.pessoas.length) {
    const { pessoa } = equipe.identificar(doc, tokens);
    if (!pessoa) throw new ErroNotasMinhas('Diga quem você é (em "Quem é você?") para ver as suas notas.', 401, { precisaPessoa: true });
    if (!idValido(pessoa.id)) throw new ErroNotasMinhas('Pessoa inválida.', 400);
    dono = pessoa.id;
  }
  return path.join(pastaDaConta(caminhoEstado, conta), dono + '.json');
}

function lerArquivo(arq) {
  for (const a of [arq, arq + '.bak']) {
    if (!fs.existsSync(a)) continue;
    try {
      const d = JSON.parse(fs.readFileSync(a, 'utf8'));
      if (d && Array.isArray(d.notas)) return d.notas;
    } catch (e) { /* tenta o .bak */ }
  }
  if (fs.existsSync(arq) || fs.existsSync(arq + '.bak')) throw new ErroNotasMinhas('Não consegui ler as suas notas. Avise o suporte antes de escrever de novo.', 500); // ilegível nunca vira "nenhuma nota"
  return [];
}
function gravarArquivo(arq, notas) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  if (fs.existsSync(arq)) {
    try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* não troca um .bak bom por um arquivo ruim */ }
  }
  const tmp = `${arq}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ notas }));
  fs.renameSync(tmp, arq);
}

// Só os campos conhecidos; campo que não veio fica como estava.
function campos(corpo, atual) {
  const c = corpo && typeof corpo === 'object' ? corpo : {};
  const texto = (v, limite, nome) => {
    if (typeof v !== 'string') throw new ErroNotasMinhas(`${nome} inválido.`);
    const limpo = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    if (limpo.length > limite) throw new ErroNotasMinhas(`${nome} passa de ${limite} caracteres.`);
    return limpo;
  };
  const n = { ...atual };
  if (c.texto !== undefined) n.texto = texto(c.texto, LIMITES.texto, 'Texto da nota');
  if (c.projetoId !== undefined) {
    if (c.projetoId !== '' && !idValido(c.projetoId)) throw new ErroNotasMinhas('Projeto inválido.');
    n.projetoId = c.projetoId;
  }
  if (c.projetoNome !== undefined) n.projetoNome = texto(c.projetoNome, LIMITES.nomeDoProjeto, 'Nome do projeto');
  return n;
}

function ler(caminhoEstado, conta, tokens) {
  return { notas: lerArquivo(arquivoDeQuem(caminhoEstado, conta, tokens)) };
}
// o programa manda o id junto: se o pedido for repetido (a resposta se perdeu), não nasce uma nota em dobro
function criar(caminhoEstado, conta, tokens, corpo, agora = new Date()) {
  const arq = arquivoDeQuem(caminhoEstado, conta, tokens);
  const notas = lerArquivo(arq);
  const id = idValido(corpo && corpo.id) ? corpo.id : 'nm_' + crypto.randomBytes(8).toString('hex');
  const quando = agora.toISOString();
  const i = notas.findIndex((n) => n.id === id);
  if (i >= 0) notas[i] = { ...campos(corpo, notas[i]), atualizadaEm: quando };
  else {
    if (notas.length >= LIMITES.notas) throw new ErroNotasMinhas(`Você já tem o máximo de ${LIMITES.notas} notas. Exclua as que não precisa mais.`);
    notas.unshift(campos(corpo, { id, texto: '', projetoId: '', projetoNome: '', criadaEm: quando, atualizadaEm: quando }));
  }
  gravarArquivo(arq, notas);
  return { nota: notas.find((n) => n.id === id) };
}
function salvar(caminhoEstado, conta, tokens, id, corpo, agora = new Date()) {
  const arq = arquivoDeQuem(caminhoEstado, conta, tokens);
  const notas = lerArquivo(arq);
  const i = notas.findIndex((n) => n.id === id);
  if (i < 0) throw new ErroNotasMinhas('Essa nota não existe mais.', 404);
  notas[i] = { ...campos(corpo, notas[i]), atualizadaEm: agora.toISOString() };
  gravarArquivo(arq, notas);
  return { nota: notas[i] };
}
function excluir(caminhoEstado, conta, tokens, id) {
  const arq = arquivoDeQuem(caminhoEstado, conta, tokens);
  const notas = lerArquivo(arq);
  const restam = notas.filter((n) => n.id !== id);
  if (restam.length === notas.length) throw new ErroNotasMinhas('Essa nota não existe mais.', 404);
  gravarArquivo(arq, restam);
  return {};
}
function apagarConta(caminhoEstado, conta) {
  fs.rmSync(pastaDaConta(caminhoEstado, conta), { recursive: true, force: true });
}

module.exports = { ErroNotasMinhas, LIMITES, pastaDasNotas, pastaDaConta, ler, criar, salvar, excluir, apagarConta };
