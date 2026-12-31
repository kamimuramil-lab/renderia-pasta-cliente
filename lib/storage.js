// lib/storage.js
// Fala com o Cloudflare R2 (que usa a mesma API do S3, então dá pra usar
// o SDK oficial da AWS apontando pro endpoint do R2). Todo o resto do
// código nunca importa @aws-sdk diretamente -- só fala com as funções
// daqui, então se um dia vocês quiserem trocar de provedor de
// armazenamento, é só reescrever este arquivo.
const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const fs = require('fs');
const path = require('path');

const BUCKET = process.env.R2_BUCKET || null;

// Modo de teste: sem credenciais reais do R2, grava em disco local. NUNCA
// usar isso em produção -- é só pra dar pra testar o fluxo inteiro (e os
// testes automatizados) sem precisar de uma conta R2 de verdade.
const MODO_LOCAL = process.env.ARMAZENAMENTO_LOCAL_TESTE === '1';
const PASTA_LOCAL = process.env.ARMAZENAMENTO_LOCAL_DIR || path.join(__dirname, '..', '_armazenamento_local_teste');

function clienteR2(opcoes = {}) {
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey || !BUCKET) {
    throw new Error('Armazenamento não configurado -- faltam as variáveis R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET.');
  }
  return new S3Client({
    region: 'auto', // R2 não usa regiões de verdade, mas o SDK exige o campo
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    ...opcoes
  });
}

// --------------------------------------------------------------------
// ÍNDICE DE TAMANHOS (dez/2026, espaço na nuvem por conta): chave -> bytes de cada arquivo guardado. Montado pela lista do
// armazenamento (`medirTudo`, ao ligar e de 6 em 6 h) e mantido em dia a cada gravação/exclusão feita por este servidor.
// Mudanças que acontecem DURANTE uma medição são reaplicadas por cima da lista (a lista pode ter sido tirada antes delas).
// --------------------------------------------------------------------
const tamanhos = new Map();
let medidoEm = null;
let mudancasDuranteMedicao = null; // Map chave -> bytes | null (apagado), só enquanto mede
function anotarTamanho(chave, bytes) {
  if (bytes === null) tamanhos.delete(chave); else tamanhos.set(chave, bytes);
  if (mudancasDuranteMedicao) mudancasDuranteMedicao.set(chave, bytes);
}
async function medirTudo() {
  if (mudancasDuranteMedicao) return false; // já está medindo
  mudancasDuranteMedicao = new Map();
  try {
    const lista = await listarArquivos('');
    const novo = new Map();
    lista.forEach((a) => novo.set(a.chave, a.bytes || 0));
    mudancasDuranteMedicao.forEach((b, k) => { if (b === null) novo.delete(k); else novo.set(k, b); });
    tamanhos.clear();
    novo.forEach((b, k) => tamanhos.set(k, b));
    medidoEm = Date.now();
    return true;
  } finally { mudancasDuranteMedicao = null; }
}
const tamanhoDe = (chave) => tamanhos.get(chave) || 0;
const situacaoDaMedicao = () => ({ medido: medidoEm !== null, medidoEm, arquivos: tamanhos.size });

// Salva um arquivo (Buffer) no R2, sob a chave (caminho) indicada.
async function salvarArquivo(chave, buffer, contentType) {
  if (MODO_LOCAL) {
    const destino = path.join(PASTA_LOCAL, chave);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, buffer);
    anotarTamanho(chave, buffer.length);
    return chave;
  }
  const client = clienteR2();
  await client.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: chave,
    Body: buffer,
    ContentType: contentType || 'application/octet-stream'
  }));
  anotarTamanho(chave, buffer.length);
  return chave;
}

async function excluirArquivo(chave) {
  if (MODO_LOCAL) {
    const destino = path.join(PASTA_LOCAL, chave);
    if (fs.existsSync(destino)) fs.unlinkSync(destino);
    anotarTamanho(chave, null);
    return;
  }
  const client = clienteR2();
  await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: chave }));
  anotarTamanho(chave, null);
}

// Gera uma URL temporária (expira sozinha) pro navegador do cliente final
// buscar a imagem direto do R2 -- assim o servidor não precisa "repassar"
// cada byte de cada imagem, só entrega o link. `expiraEmSegundos` padrão
// de 1h é de sobra pra alguém ver uma galeria inteira numa sessão.
async function urlTemporaria(chave, expiraEmSegundos = 3600) {
  if (MODO_LOCAL) {
    // URL REAL, servida pelo próprio servidor (rota /_local, só existe no modo de
    // teste -- ver server.js) -- assim dá pra abrir a página do cliente num
    // navegador de verdade e ver as imagens, sem precisar do R2.
    return `/_local/${chave.split('/').map(encodeURIComponent).join('/')}`;
  }
  const client = clienteR2();
  const comando = new GetObjectCommand({ Bucket: BUCKET, Key: chave });
  return getSignedUrl(client, comando, { expiresIn: expiraEmSegundos });
}

// Endereço temporário para ENVIAR um arquivo grande direto ao armazenamento, sem passar pela memória do servidor (lib/programa.js).
// Sem o "checksum" automático do SDK: num endereço assinado ele seria o de um arquivo vazio, e o envio seria recusado.
async function urlParaEnviar(chave, tamanho, expiraEmSegundos = 3600) {
  if (MODO_LOCAL) return `/_local/${chave.split('/').map(encodeURIComponent).join('/')}`;
  const comando = new PutObjectCommand({ Bucket: BUCKET, Key: chave, ContentLength: tamanho, ContentType: 'application/octet-stream' });
  return getSignedUrl(clienteR2({ requestChecksumCalculation: 'WHEN_REQUIRED' }), comando, { expiresIn: expiraEmSegundos });
}

// Lista os arquivos sob um prefixo (backup e medição do espaço). -> [{ chave, modificadoEm: Date, bytes }]
async function listarArquivos(prefixo) {
  if (MODO_LOCAL) {
    const base = path.join(PASTA_LOCAL, prefixo);
    if (!fs.existsSync(base)) return [];
    const saida = [];
    const andar = (dir, rel) => fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      if (d.isDirectory()) andar(path.join(dir, d.name), rel + d.name + '/');
      else { const st = fs.statSync(path.join(dir, d.name)); saida.push({ chave: prefixo + rel + d.name, modificadoEm: st.mtime, bytes: st.size }); }
    });
    andar(base, '');
    return saida;
  }
  const client = clienteR2();
  const saida = [];
  let token;
  do {
    const r = await client.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefixo, ContinuationToken: token }));
    (r.Contents || []).forEach((o) => saida.push({ chave: o.Key, modificadoEm: o.LastModified, bytes: o.Size || 0 }));
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return saida;
}

// Lê um arquivo inteiro (Buffer) -- usado pra restaurar um backup.
async function lerArquivo(chave) {
  if (MODO_LOCAL) return fs.readFileSync(path.join(PASTA_LOCAL, chave));
  const client = clienteR2();
  const r = await client.send(new GetObjectCommand({ Bucket: BUCKET, Key: chave }));
  const partes = [];
  for await (const p of r.Body) partes.push(p);
  return Buffer.concat(partes);
}

module.exports = { salvarArquivo, excluirArquivo, urlTemporaria, urlParaEnviar, listarArquivos, lerArquivo, medirTudo, tamanhoDe, situacaoDaMedicao, MODO_LOCAL, PASTA_LOCAL };
