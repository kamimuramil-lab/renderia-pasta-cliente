// lib/equipe.js -- a EQUIPE do escritório (dez/2026): quem usa o programa dentro de uma mesma licença.
//
// Um arquivo POR escritório (equipes/<hash>.json), fora do dados-galerias.json: gravar uma pessoa não regrava as galerias.
// Duas provas, as duas além da sessão da licença (que o server.js já confere antes de chegar aqui):
//   - token da PESSOA: quem está usando aquele computador (PIN, se a pessoa tiver um);
//   - token de ADMIN: a pessoa admin digitou a própria senha (vale 12 h). Só ele grava e só ele lê o resto da ficha.
// Quem não é admin recebe apenas os dados de trabalho: documentos e banco nem saem do servidor, e ficam cifrados no disco.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const cofre = require('./senha-reversivel');

const MAX_PESSOAS = 60;
const MAX_SESSOES = 100;
const VALIDADE_PESSOA_MS = 365 * 24 * 60 * 60 * 1000;
const VALIDADE_ADMIN_MS = 12 * 60 * 60 * 1000;
const MAX_ERROS = 5;
const BLOQUEIO_MS = 5 * 60 * 1000;

class ErroEquipe extends Error {
  constructor(mensagem, status = 400, extra = {}) { super(mensagem); this.status = status; this.extra = extra; }
}

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const idConta = (conta) => sha(String(conta).toLowerCase()).slice(0, 24);
const pastaDasEquipes = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'equipes');
const arquivoDaConta = (caminhoEstado, conta) => path.join(pastaDasEquipes(caminhoEstado), idConta(conta) + '.json');

// Arquivo ilegível NUNCA vira "equipe vazia" (qualquer um viraria admin): usa a cópia .bak ou para com erro.
function ler(caminhoEstado, conta) {
  const arq = arquivoDaConta(caminhoEstado, conta);
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(tentativa, 'utf8'));
      if (Array.isArray(doc.pessoas)) { if (!Array.isArray(doc.sessoes)) doc.sessoes = []; return desativarQuemSaiu(doc); }
    } catch (e) { console.error('ARQUIVO DE EQUIPE ILEGÍVEL:', tentativa, e.message); }
  }
  if (fs.existsSync(arq) || fs.existsSync(arq + '.bak')) throw new ErroEquipe('O cadastro da equipe está ilegível no servidor. Nada foi alterado.', 500);
  return { conta: String(conta), pessoas: [], sessoes: [] };
}

// Data de saída (dia no Brasil: o servidor roda em UTC). Chegou o dia: a pessoa fica desativada (perde o acesso) em toda leitura,
// sem esperar alguém salvar. O último admin com senha nunca é desativado sozinho (ninguém mais conseguiria entrar).
const hojeNoBrasil = (agora = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(agora));
const jaSaiu = (p, agora) => !!(p.saida && p.saida <= hojeNoBrasil(agora));
function desativarQuemSaiu(doc, agora = Date.now()) {
  const sairam = doc.pessoas.filter((p) => p.ativo && jaSaiu(p, agora));
  if (!sairam.length) return doc;
  const sobraAdmin = doc.pessoas.some((p) => p.ativo && p.admin && p.senhaHash && !sairam.includes(p));
  for (const p of sairam) {
    if (p.admin && p.senhaHash && !sobraAdmin) continue;
    p.ativo = false;
    derrubar(doc, p.id);
  }
  return doc;
}

function gravar(caminhoEstado, conta, doc) {
  const arq = arquivoDaConta(caminhoEstado, conta);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  const fd = fs.openSync(temporario, 'w');
  try { fs.writeSync(fd, JSON.stringify(doc, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(arq)) {
    try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ }
  }
  fs.renameSync(temporario, arq);
}

// ---------------- campos ----------------
const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const data = (v) => { const t = texto(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) ? t : ''; };
const PUBLICOS = { nome: 80, cargo: 60, setor: 60, tag: 40, telefone: 30 };
const RESTRITOS = { email: 120, endereco: 200 };
const SIGILOSOS = { cpf: 20, rg: 20, banco: 60, agencia: 20, conta: 30, pix: 100 };

function lerSigilo(p, caminhoEstado) {
  if (!p.sigilo) return {};
  const t = cofre.decifrar(p.sigilo, caminhoEstado);
  if (t === null) return null; // chave sumiu ou mudou: não dá pra mostrar, e NÃO se regrava por cima
  try { return JSON.parse(t); } catch (e) { return null; }
}

// Aplica em `p` só os campos que VIERAM no pedido (o que não vier fica como está).
function aplicarCampos(p, dados, caminhoEstado, agora = Date.now()) {
  for (const [c, max] of Object.entries(PUBLICOS)) if (dados[c] !== undefined) p[c] = texto(dados[c], max);
  for (const [c, max] of Object.entries(RESTRITOS)) if (dados[c] !== undefined) p[c] = texto(dados[c], max);
  for (const c of ['nascimento', 'entrada', 'saida']) if (dados[c] !== undefined) p[c] = data(dados[c]);
  if (dados.ferias !== undefined) {
    p.ferias = (Array.isArray(dados.ferias) ? dados.ferias : []).slice(0, 30)
      .map((f) => ({ de: data(f && f.de), ate: data(f && f.ate), nota: texto(f && f.nota, 80) }))
      .filter((f) => f.de).map((f) => ({ ...f, ate: f.ate && f.ate >= f.de ? f.ate : f.de }));
  }
  const estavaAtivo = p.ativo;
  if (dados.ativo !== undefined) p.ativo = dados.ativo !== false;
  if (p.saida && p.entrada && p.saida < p.entrada) throw new ErroEquipe('A data de saída é antes da data de entrada.');
  // a saída manda no acesso: reativar quem já saiu pede apagar a data
  if (jaSaiu(p, agora)) {
    if (dados.ativo === true && dados.saida === undefined && !estavaAtivo) throw new ErroEquipe('Esta pessoa tem data de saída. Para reativar, apague a data de saída.');
    p.ativo = false;
  }
  if (dados.admin !== undefined) p.admin = dados.admin === true;
  if (Object.keys(SIGILOSOS).some((c) => dados[c] !== undefined)) {
    const atual = lerSigilo(p, caminhoEstado);
    if (atual === null) throw new ErroEquipe('Os documentos e dados bancários guardados não podem ser lidos pelo servidor. Nada foi alterado.', 500);
    for (const [c, max] of Object.entries(SIGILOSOS)) if (dados[c] !== undefined) atual[c] = texto(dados[c], max);
    p.sigilo = Object.values(atual).some(Boolean) ? cofre.cifrar(JSON.stringify(atual), caminhoEstado) : '';
  }
  if (!p.nome) throw new ErroEquipe('Escreva o nome da pessoa.');
}

function novaPessoa() {
  return { id: 'p_' + crypto.randomBytes(8).toString('hex'), nome: '', cargo: '', setor: '', tag: '', telefone: '', email: '', endereco: '',
    nascimento: '', entrada: '', ferias: [], sigilo: '', fotoR2Key: '', ativo: true, admin: false, pinHash: '', senhaHash: '' };
}

function hashDoPin(pin) {
  if (!/^\d{4,8}$/.test(String(pin || ''))) throw new ErroEquipe('O PIN tem de 4 a 8 números.');
  return bcrypt.hashSync(String(pin), 10);
}
function hashDaSenha(senha) {
  const s = String(senha || '');
  if (s.length < 6 || s.length > 72) throw new ErroEquipe('A senha de admin tem de 6 a 72 caracteres.');
  return bcrypt.hashSync(s, 10);
}

// ---------------- sessões ----------------
function novaSessao(doc, pessoaId, tipo, agora) {
  const token = crypto.randomBytes(24).toString('hex');
  doc.sessoes = doc.sessoes.filter((s) => s.ate > agora);
  doc.sessoes.push({ h: sha(token), p: pessoaId, tipo, ate: agora + (tipo === 'a' ? VALIDADE_ADMIN_MS : VALIDADE_PESSOA_MS) });
  if (doc.sessoes.length > MAX_SESSOES) doc.sessoes = doc.sessoes.slice(-MAX_SESSOES);
  return token;
}
const derrubar = (doc, pessoaId, tipo) => { doc.sessoes = doc.sessoes.filter((s) => s.p !== pessoaId || (tipo && s.tipo !== tipo)); };

function donoDoToken(doc, token, tipo, agora) {
  if (!token) return null;
  const h = sha(token);
  const s = doc.sessoes.find((x) => x.h === h && x.tipo === tipo && x.ate > agora);
  const p = s && doc.pessoas.find((x) => x.id === s.p);
  if (!p || !p.ativo || (tipo === 'a' && !p.admin)) return null;
  return p;
}

// { pessoa, admin } a partir dos dois tokens do pedido. Admin só vale se for a MESMA pessoa do computador.
function identificar(doc, tokens = {}, agora = Date.now()) {
  desativarQuemSaiu(doc, agora);
  const pessoa = donoDoToken(doc, tokens.pessoa, 'p', agora);
  const admin = donoDoToken(doc, tokens.admin, 'a', agora);
  return { pessoa, admin: !!(admin && pessoa && admin.id === pessoa.id) };
}

// ---------------- tentativas de PIN/senha ----------------
const erros = new Map();
function conferirSegredo(chave, segredo, hashes, mensagem, agora) {
  const r = erros.get(chave) || { n: 0, ate: 0 };
  if (r.ate > agora) throw new ErroEquipe('Muitas tentativas erradas. Aguarde alguns minutos.', 429);
  if ([].concat(hashes).some((h) => bcrypt.compareSync(String(segredo || ''), h))) { erros.delete(chave); return; }
  r.n += 1;
  if (r.n >= MAX_ERROS) { r.n = 0; r.ate = agora + BLOQUEIO_MS; }
  if (erros.size > 5000) erros.clear();
  erros.set(chave, r);
  throw new ErroEquipe(mensagem, 401);
}

// ---------------- o que cada um vê ----------------
function paraTela(p, completo, caminhoEstado) {
  const r = { id: p.id, ativo: p.ativo, admin: p.admin, temPin: !!p.pinHash, fotoR2Key: p.fotoR2Key || '' };
  for (const c of Object.keys(PUBLICOS)) r[c] = p[c] || '';
  if (!completo) return r;
  for (const c of Object.keys(RESTRITOS)) r[c] = p[c] || '';
  const sigilo = lerSigilo(p, caminhoEstado);
  for (const c of Object.keys(SIGILOSOS)) r[c] = (sigilo && sigilo[c]) || '';
  r.sigiloIndisponivel = sigilo === null;
  r.nascimento = p.nascimento || '';
  r.entrada = p.entrada || '';
  r.saida = p.saida || '';
  r.ferias = p.ferias || [];
  r.temSenha = !!p.senhaHash;
  return r;
}

function visao(caminhoEstado, conta, tokens, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const { pessoa, admin } = identificar(doc, tokens, agora);
  return {
    existe: doc.pessoas.length > 0,
    eu: pessoa ? pessoa.id : null,
    admin,
    pessoas: doc.pessoas.filter((p) => admin || p.ativo).map((p) => paraTela(p, admin, caminhoEstado))
  };
}

// Sempre tem de sobrar um admin ativo COM senha, senão ninguém mais consegue mexer na equipe.
function exigirUmAdmin(doc) {
  if (!doc.pessoas.some((p) => p.ativo && p.admin && p.senhaHash)) throw new ErroEquipe('Precisa continuar existindo pelo menos um admin ativo com senha.');
}
function exigirAdmin(doc, tokens, agora) {
  if (!identificar(doc, tokens, agora).admin) throw new ErroEquipe('Só o admin pode fazer isso. Digite a sua senha de admin.', 403, { precisaAdmin: true });
}
function acharPessoa(doc, id) {
  const p = doc.pessoas.find((x) => x.id === id);
  if (!p) throw new ErroEquipe('Pessoa não encontrada.', 404);
  return p;
}

// ---------------- operações ----------------
// A primeira pessoa do escritório: nasce admin. Só funciona com a equipe VAZIA.
function iniciar(caminhoEstado, conta, { nome, senha, pin } = {}, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  if (doc.pessoas.length) throw new ErroEquipe('A equipe deste escritório já foi criada.', 409);
  const p = novaPessoa();
  aplicarCampos(p, { nome }, caminhoEstado);
  p.admin = true;
  p.senhaHash = hashDaSenha(senha);
  if (pin) p.pinHash = hashDoPin(pin);
  doc.pessoas.push(p);
  const token = novaSessao(doc, p.id, 'p', agora);
  const tokenAdmin = novaSessao(doc, p.id, 'a', agora);
  gravar(caminhoEstado, conta, doc);
  return { pessoaId: p.id, token, tokenAdmin };
}

function entrar(caminhoEstado, conta, { pessoaId, pin } = {}, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  desativarQuemSaiu(doc, agora);
  const p = acharPessoa(doc, pessoaId);
  if (!p.ativo) throw new ErroEquipe('Este perfil está desativado.', 403);
  if (p.pinHash) {
    if (!pin) throw new ErroEquipe('Digite o PIN.', 401, { precisaPin: true });
    // o admin que esqueceu o PIN entra com a própria senha de admin (as duas provas dividem o mesmo bloqueio por tentativas)
    const aceitos = p.admin && p.senhaHash ? [p.pinHash, p.senhaHash] : [p.pinHash];
    conferirSegredo(`${conta}|${p.id}|pin`, pin, aceitos, 'PIN incorreto.', agora);
  }
  const token = novaSessao(doc, p.id, 'p', agora);
  gravar(caminhoEstado, conta, doc);
  return { pessoaId: p.id, token };
}

function abrirAdmin(caminhoEstado, conta, tokens, senha, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const { pessoa } = identificar(doc, tokens, agora);
  if (!pessoa || !pessoa.admin) throw new ErroEquipe('Este perfil não é admin.', 403);
  if (!pessoa.senhaHash) throw new ErroEquipe('Este admin ainda não tem senha. Peça a outro admin para definir.', 403);
  conferirSegredo(`${conta}|${pessoa.id}|senha`, senha, pessoa.senhaHash, 'Senha incorreta.', agora);
  const tokenAdmin = novaSessao(doc, pessoa.id, 'a', agora);
  gravar(caminhoEstado, conta, doc);
  return { tokenAdmin };
}

// id vazio = pessoa nova. `dados.senha` / `dados.pin` definem os segredos (o admin pode redefinir os de qualquer um).
function salvarPessoa(caminhoEstado, conta, tokens, id, dados = {}, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  exigirAdmin(doc, tokens, agora);
  if (!id && doc.pessoas.length >= MAX_PESSOAS) throw new ErroEquipe(`A equipe tem no máximo ${MAX_PESSOAS} pessoas.`);
  desativarQuemSaiu(doc, agora);
  const p = id ? acharPessoa(doc, id) : novaPessoa();
  const eraAtivo = p.ativo;
  aplicarCampos(p, dados, caminhoEstado, agora);
  if (dados.senha) { p.senhaHash = hashDaSenha(dados.senha); if (id && id !== identificar(doc, tokens, agora).pessoa.id) derrubar(doc, p.id, 'a'); }
  if (dados.pin) { p.pinHash = hashDoPin(dados.pin); if (id && id !== identificar(doc, tokens, agora).pessoa.id) derrubar(doc, p.id, 'p'); }
  else if (dados.tirarPin) p.pinHash = '';
  if (!p.admin) derrubar(doc, p.id, 'a');
  if (eraAtivo && !p.ativo) derrubar(doc, p.id);
  if (!id) doc.pessoas.push(p);
  exigirUmAdmin(doc);
  gravar(caminhoEstado, conta, doc);
  return p.id;
}

// A própria pessoa troca o PIN ou a senha, provando a atual.
function trocarSegredo(caminhoEstado, conta, tokens, { pin, senha, atual } = {}, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const { pessoa } = identificar(doc, tokens, agora);
  if (!pessoa) throw new ErroEquipe('Escolha quem você é.', 401);
  if (senha) {
    if (!pessoa.admin || !pessoa.senhaHash) throw new ErroEquipe('Só o admin tem senha.', 403);
    conferirSegredo(`${conta}|${pessoa.id}|senha`, atual, pessoa.senhaHash, 'A senha atual está incorreta.', agora);
    pessoa.senhaHash = hashDaSenha(senha);
  } else if (pin) {
    if (pessoa.pinHash) conferirSegredo(`${conta}|${pessoa.id}|pin`, atual, pessoa.pinHash, 'O PIN atual está incorreto.', agora);
    pessoa.pinHash = hashDoPin(pin);
  } else throw new ErroEquipe('Nada para trocar.');
  gravar(caminhoEstado, conta, doc);
}

// -> a chave da foto que ficou sem uso (pro server apagar)
function excluirPessoa(caminhoEstado, conta, tokens, id, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  exigirAdmin(doc, tokens, agora);
  const p = acharPessoa(doc, id);
  doc.pessoas = doc.pessoas.filter((x) => x.id !== id);
  derrubar(doc, id);
  exigirUmAdmin(doc);
  gravar(caminhoEstado, conta, doc);
  return p.fotoR2Key || '';
}

// Foto: o admin troca a de qualquer um; a pessoa só a própria.
function conferirPodeTrocarFoto(caminhoEstado, conta, tokens, id, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const quem = identificar(doc, tokens, agora);
  if (!quem.admin && !(quem.pessoa && quem.pessoa.id === id)) throw new ErroEquipe('Cada pessoa troca só a própria foto.', 403);
  acharPessoa(doc, id);
}
function definirFoto(caminhoEstado, conta, id, chave) {
  const doc = ler(caminhoEstado, conta);
  const p = acharPessoa(doc, id);
  const antiga = p.fotoR2Key || '';
  p.fotoR2Key = chave;
  gravar(caminhoEstado, conta, doc);
  return antiga;
}

// As tags que já existem nos projetos viram pessoas (quem já está cadastrado pelo nome ou pela tag é pulado).
function importarTags(caminhoEstado, conta, tokens, nomes, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  exigirAdmin(doc, tokens, agora);
  const chave = (t) => String(t || '').trim().toLocaleLowerCase('pt-BR');
  const conhecidos = new Set(doc.pessoas.flatMap((p) => [chave(p.nome), chave(p.tag)]).filter(Boolean));
  let criadas = 0;
  for (const bruto of Array.isArray(nomes) ? nomes : []) {
    const nome = texto(bruto, 40);
    if (!nome || conhecidos.has(chave(nome)) || doc.pessoas.length >= MAX_PESSOAS) continue;
    const p = novaPessoa();
    p.nome = nome; p.tag = nome;
    doc.pessoas.push(p);
    conhecidos.add(chave(nome));
    criadas += 1;
  }
  if (criadas) gravar(caminhoEstado, conta, doc);
  return criadas;
}

// Conta apagada por vencimento: some o cadastro. -> chaves de fotos pra apagar do armazenamento
function apagarConta(caminhoEstado, conta) {
  let fotos = [];
  try { fotos = ler(caminhoEstado, conta).pessoas.map((p) => p.fotoR2Key).filter(Boolean); } catch (e) { /* ilegível: apaga assim mesmo */ }
  const arq = arquivoDaConta(caminhoEstado, conta);
  for (const a of [arq, arq + '.bak']) { if (fs.existsSync(a)) fs.unlinkSync(a); }
  return fotos;
}

module.exports = {
  ErroEquipe, hojeNoBrasil, pastaDasEquipes, arquivoDaConta, idConta, visao, identificar, ler,
  iniciar, entrar, abrirAdmin, salvarPessoa, trocarSegredo, excluirPessoa,
  conferirPodeTrocarFoto, definirFoto, importarTags, apagarConta
};
