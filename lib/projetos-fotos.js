// lib/projetos-fotos.js -- as FOTOS dos projetos (RENDERIA 3.0): a chave de cada uma, a lista do que a conta já enviou e a
// faxina do que ninguém usa mais. A foto mora no armazenamento (R2) numa pasta que é só da conta: é isso que impede um escritório
// de apontar para a foto de outro (e receber um endereço assinado dela).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');

const EXTENSOES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const POR_LISTA = 30; // fotos num item, comentário ou tarefa
const CARENCIA = 24 * 60 * 60 * 1000; // foto recém-enviada pode ainda não ter sido publicada

const pastaDosProjetos = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'projetos');
const pastaDoModelo = (caminhoEstado, idConta) => path.join(pastaDosProjetos(caminhoEstado), idConta, 'modelo');
const arquivoDaLista = (caminhoEstado, idConta) => path.join(pastaDoModelo(caminhoEstado, idConta), 'arquivos.json');

const chaveDaConta = (k, idConta) => typeof k === 'string' && new RegExp(`^projetos/${idConta}/[a-f0-9]{32}\\.(jpg|png|webp)$`).test(k);
const novaChave = (conta, extensao) => `projetos/${equipe.idConta(conta)}/${crypto.randomBytes(16).toString('hex')}.${extensao}`;

// O tipo vem do CONTEÚDO, nunca do nome do arquivo nem do que o navegador diz.
function tipoDaImagem(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function lerLista(caminhoEstado, idConta) {
  const arq = arquivoDaLista(caminhoEstado, idConta);
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try { const d = JSON.parse(fs.readFileSync(tentativa, 'utf8')); if (d && Array.isArray(d.arquivos)) return d.arquivos; } catch (e) { console.error('Lista de fotos dos projetos ilegível:', tentativa, e.message); }
  }
  if (fs.existsSync(arq)) throw new Error('A lista de fotos dos projetos está ilegível. Nada foi alterado.');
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
// Tudo o que a conta tem no armazenamento (conta no espaço; some quando a conta é apagada).
const chavesDaConta = (caminhoEstado, conta) => lerLista(caminhoEstado, equipe.idConta(conta)).map((a) => a.k);

// Junta, de um documento qualquer (projeto ou modelo), tudo o que parece chave de foto da conta.
function citadas(doc, idConta, achadas) {
  if (typeof doc === 'string') { if (chaveDaConta(doc, idConta)) achadas.add(doc); return achadas; }
  if (doc && typeof doc === 'object') for (const v of Object.values(doc)) citadas(v, idConta, achadas);
  return achadas;
}

// Apaga do armazenamento a foto que nenhum projeto (nem excluído) e nem o modelo citam mais. Se UM arquivo não puder ser lido,
// não apaga nada da conta.
async function faxina(caminhoEstado, idConta, excluirArquivo, agora = Date.now()) {
  const raiz = path.join(pastaDosProjetos(caminhoEstado), idConta);
  if (!fs.existsSync(arquivoDaLista(caminhoEstado, idConta))) return 0;
  const emUso = new Set();
  for (const dir of [raiz, path.join(raiz, 'lixeira'), path.join(raiz, 'modelo'), path.join(raiz, 'copias')]) {
    if (!fs.existsSync(dir)) continue;
    for (const nome of fs.readdirSync(dir)) {
      if (!nome.endsWith('.json') || (dir.endsWith('modelo') && nome === 'arquivos.json')) continue;
      try { citadas(JSON.parse(fs.readFileSync(path.join(dir, nome), 'utf8')), idConta, emUso); }
      catch (e) { console.error('Faxina das fotos adiada: não consegui ler', nome); return 0; }
    }
  }
  const sobras = lerLista(caminhoEstado, idConta).filter((a) => !emUso.has(a.k) && agora - a.em > CARENCIA);
  const apagadas = new Set();
  for (const a of sobras) {
    try { await excluirArquivo(a.k); apagadas.add(a.k); } catch (e) { console.error('Faxina das fotos:', e.message); }
  }
  if (apagadas.size) gravarLista(caminhoEstado, idConta, lerLista(caminhoEstado, idConta).filter((a) => !apagadas.has(a.k))); // relê: pode ter chegado foto nova
  return apagadas.size;
}
async function faxinaDeTodas(caminhoEstado, excluirArquivo) {
  const pasta = pastaDosProjetos(caminhoEstado);
  if (!fs.existsSync(pasta)) return 0;
  let total = 0;
  for (const id of fs.readdirSync(pasta)) {
    try { total += await faxina(caminhoEstado, id, excluirArquivo); } catch (e) { console.error('Faxina das fotos:', e.message); }
  }
  return total;
}

module.exports = { EXTENSOES, POR_LISTA, CARENCIA, pastaDoModelo, chaveDaConta, novaChave, tipoDaImagem, anotarEnvio, chavesDaConta, citadas, faxina, faxinaDeTodas };
