// lib/notas-fotos.js -- as FOTOS das notas (do projeto e "só minhas"): a chave de cada uma, a lista do que a conta já enviou e a
// faxina do que nenhuma nota usa mais. A foto mora no armazenamento (R2) numa pasta que é só da conta: é isso que impede um escritório
// de apontar para a foto de outro (e receber um endereço assinado dela).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');
const { EXTENSOES, CARENCIA, tipoDaImagem } = require('./projetos-fotos');

const POR_NOTA = 12;
const pastaDasListas = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'notas-fotos');
const arquivoDaLista = (caminhoEstado, idConta) => path.join(pastaDasListas(caminhoEstado), idConta + '.json');
const chaveDaConta = (k, idConta) => typeof k === 'string' && new RegExp('^notas/' + idConta + '/[a-f0-9]{32}\\.(jpg|png|webp)$').test(k);
const novaChave = (conta, extensao) => `notas/${equipe.idConta(conta)}/${crypto.randomBytes(16).toString('hex')}.${extensao}`;

// As fotos de uma nota, conferidas: só chave da própria conta, sem repetir. Devolve null se o que veio não serve.
function daNota(valor, conta) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor) || valor.length > POR_NOTA) return null;
  if (!valor.length) return [];
  const id = equipe.idConta(conta);
  if (!valor.every((k) => chaveDaConta(k, id))) return null;
  return [...new Set(valor)];
}

function lerLista(caminhoEstado, idConta) {
  const arq = arquivoDaLista(caminhoEstado, idConta);
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try { const d = JSON.parse(fs.readFileSync(tentativa, 'utf8')); if (d && Array.isArray(d.arquivos)) return d.arquivos; } catch (e) { console.error('Lista de fotos das notas ilegível:', tentativa, e.message); }
  }
  if (fs.existsSync(arq)) throw new Error('A lista de fotos das notas está ilegível. Nada foi alterado.');
  return [];
}
function gravarLista(caminhoEstado, idConta, arquivos) {
  const arq = arquivoDaLista(caminhoEstado, idConta);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  fs.writeFileSync(temporario, JSON.stringify({ arquivos }));
  if (fs.existsSync(arq)) { try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ } }
  fs.renameSync(temporario, arq);
}
function anotarEnvio(caminhoEstado, conta, chave, agora = Date.now()) {
  const id = equipe.idConta(conta);
  const lista = lerLista(caminhoEstado, id);
  lista.push({ k: chave, em: agora });
  gravarLista(caminhoEstado, id, lista);
}
const chavesDaConta = (caminhoEstado, conta) => lerLista(caminhoEstado, equipe.idConta(conta)).map((a) => a.k);

// Endereços assinados das fotos citadas numa lista de notas: { chave: url }.
async function enderecos(notas, conta, urlTemporaria) {
  const id = equipe.idConta(conta);
  const urls = {};
  for (const n of notas || []) for (const k of (n && n.fotos) || []) if (chaveDaConta(k, id) && !urls[k]) urls[k] = await urlTemporaria(k);
  return urls;
}

// Apaga do armazenamento a foto que nenhuma nota da conta cita mais (nem de projeto, nem pessoal). Se algo não puder ser lido, não apaga nada.
async function faxina(caminhoEstado, idConta, lerEstado, excluirArquivo, agora = Date.now()) {
  if (!fs.existsSync(caminhoEstado)) return 0;
  const emUso = new Set();
  try {
    for (const g of lerEstado(caminhoEstado).galerias || []) {
      if (equipe.idConta(g.licencaUsuario) !== idConta) continue;
      for (const n of g.notas || []) for (const k of n.fotos || []) emUso.add(k);
    }
    const dir = path.join(path.dirname(caminhoEstado), 'notas-minhas', idConta);
    if (fs.existsSync(dir)) for (const nome of fs.readdirSync(dir)) {
      if (!nome.endsWith('.json')) continue;
      for (const n of JSON.parse(fs.readFileSync(path.join(dir, nome), 'utf8')).notas) for (const k of n.fotos || []) emUso.add(k);
    }
  } catch (e) { console.error('Faxina das fotos das notas adiada:', e.message); return 0; }
  const apagadas = new Set();
  for (const a of lerLista(caminhoEstado, idConta).filter((x) => !emUso.has(x.k) && agora - x.em > CARENCIA)) {
    try { await excluirArquivo(a.k); apagadas.add(a.k); } catch (e) { console.error('Faxina das fotos das notas:', e.message); }
  }
  if (apagadas.size) gravarLista(caminhoEstado, idConta, lerLista(caminhoEstado, idConta).filter((a) => !apagadas.has(a.k))); // relê: pode ter chegado foto nova
  return apagadas.size;
}
async function faxinaDeTodas(caminhoEstado, lerEstado, excluirArquivo) {
  const pasta = pastaDasListas(caminhoEstado);
  if (!fs.existsSync(pasta)) return 0;
  let total = 0;
  for (const nome of fs.readdirSync(pasta)) {
    if (!nome.endsWith('.json')) continue;
    try { total += await faxina(caminhoEstado, nome.slice(0, -5), lerEstado, excluirArquivo); } catch (e) { console.error('Faxina das fotos das notas:', e.message); }
  }
  return total;
}
function apagarLista(caminhoEstado, conta) {
  const arq = arquivoDaLista(caminhoEstado, equipe.idConta(conta));
  for (const a of [arq, arq + '.bak']) fs.rmSync(a, { force: true });
}

module.exports = { EXTENSOES, POR_NOTA, tipoDaImagem, chaveDaConta, novaChave, daNota, anotarEnvio, chavesDaConta, enderecos, faxina, faxinaDeTodas, apagarLista };
