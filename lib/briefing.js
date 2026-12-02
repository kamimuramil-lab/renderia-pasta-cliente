// lib/briefing.js
// BRIEFING DO PROJETO (dez/2026): o arquiteto escolhe um modelo (lib/briefing-modelos.js) e preenche/anota na aba Briefing da Pasta do Cliente.
// Só o escritório vê: nada daqui sai na página do cliente (o server.js tira `briefing` da resposta da galeria).
// O projeto guarda uma CÓPIA da estrutura do modelo (colunas e linhas do checklist podem ser editadas só neste projeto) e as respostas em `dados`.
// Salvar é "o último a gravar vale" (uma pessoa por vez), como no resto do sistema. Camada de dados pura, testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');
const modelos = require('./briefing-modelos');
const modelosConta = require('./briefing-modelos-conta');

const LIMITE_TEXTO = 8000;
const LIMITE_CURTO = 300;
const LIMITE_MORADORES = 20;
const LIMITE_LEVAR = 80;
const LIMITE_COLUNAS = 16;
const LIMITE_LINHAS_POR_SECAO = 120;
const LIMITE_CELULAS = 6000;
const VALORES_CELULA = ['sim', 'nao', 'avaliar'];
const DECISOES = ['', 'fica', 'avaliar', 'descarta'];

class ErroBriefing extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}
const novoId = (prefixo) => prefixo + crypto.randomBytes(6).toString('hex');
const idValido = (v) => typeof v === 'string' && /^[\w.-]{2,80}$/.test(v);

function texto(valor, limite, nome) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroBriefing(`${nome} inválido.`);
  const limpo = valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (limpo.length > limite) throw new ErroBriefing(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}
const curto = (v, nome, limite = LIMITE_CURTO) => texto(v, limite, nome).replace(/\n+/g, ' ').trim();

function abrir(caminho, projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  return { estado, g };
}

function dadosVazios() {
  return { conversa: {}, moradores: [], levar: [], celulas: {}, linhas: {}, obsSecao: {} };
}

function ler(caminho, projetoId, licencaUsuario) {
  const { g } = abrir(caminho, projetoId, licencaUsuario);
  return g.briefing || null;
}

function criar(caminho, projetoId, licencaUsuario, { modeloId } = {}, agora = new Date()) {
  const { estado, g } = abrir(caminho, projetoId, licencaUsuario);
  if (g.briefing) throw new ErroBriefing('Este projeto já tem um briefing. Exclua o atual para escolher outro modelo.', 409);
  const m = modelosConta.obterDoEstado(estado, licencaUsuario, String(modeloId || '')); // de fábrica ou da conta
  if (!m) throw new ErroBriefing('Esse modelo de briefing não existe.', 404);
  const quando = new Date(agora).toISOString();
  g.briefing = {
    modeloId: m.id, modeloNome: m.nome, modeloVersao: m.versao, criadoEm: quando, atualizadoEm: quando,
    estrutura: { conversa: m.conversa, secoes: m.secoes },
    dados: dadosVazios()
  };
  galeria.salvarEstado(caminho, estado);
  return g.briefing;
}

function remover(caminho, projetoId, licencaUsuario) {
  const { estado, g } = abrir(caminho, projetoId, licencaUsuario);
  delete g.briefing;
  galeria.salvarEstado(caminho, estado);
}

// ---------- validação do que vem da tela ----------
function validarEstrutura(atual, enviada) {
  if (enviada === undefined) return atual.secoes;
  if (!Array.isArray(enviada)) throw new ErroBriefing('Estrutura do checklist inválida.');
  const porId = new Map(atual.secoes.map((s) => [s.id, s]));
  const saida = atual.secoes.map((s) => s); // seções que a tela não mandou ficam como estão
  for (const sec of enviada) {
    if (!sec || !porId.has(sec.id)) throw new ErroBriefing('Bloco do checklist desconhecido.');
    if (!Array.isArray(sec.colunas) || !Array.isArray(sec.linhas)) throw new ErroBriefing('Bloco do checklist inválido.');
    if (sec.colunas.length > LIMITE_COLUNAS) throw new ErroBriefing(`No máximo ${LIMITE_COLUNAS} colunas por bloco.`);
    if (sec.linhas.length > LIMITE_LINHAS_POR_SECAO) throw new ErroBriefing(`No máximo ${LIMITE_LINHAS_POR_SECAO} itens por bloco.`);
    const idsC = new Set(); const idsL = new Set();
    const cols = sec.colunas.map((c) => {
      if (!c || !idValido(c.id) || idsC.has(c.id)) throw new ErroBriefing('Coluna inválida.');
      idsC.add(c.id);
      const nome = curto(c.nome, 'Nome da coluna', 60);
      if (!nome) throw new ErroBriefing('Toda coluna precisa de um nome.');
      return { id: c.id, nome };
    });
    const lins = sec.linhas.map((l) => {
      if (!l || !idValido(l.id) || idsL.has(l.id)) throw new ErroBriefing('Item inválido.');
      idsL.add(l.id);
      const nome = curto(l.nome, 'Nome do item', 160);
      if (!nome) throw new ErroBriefing('Todo item precisa de um nome.');
      const item = { id: l.id, nome };
      if (l.novo === true) item.novo = true;
      if (l.custom === true) item.custom = true;
      return item;
    });
    const i = saida.findIndex((s) => s.id === sec.id);
    saida[i] = { ...saida[i], colunas: cols, linhas: lins };
  }
  return saida;
}

function validarDados(d) {
  if (!d || typeof d !== 'object') throw new ErroBriefing('Dados do briefing inválidos.');
  const saida = dadosVazios();
  const conv = d.conversa || {};
  if (typeof conv !== 'object' || Array.isArray(conv)) throw new ErroBriefing('Respostas inválidas.');
  for (const [id, v] of Object.entries(conv)) { if (!idValido(id)) continue; const t = texto(v, LIMITE_TEXTO, 'Resposta'); if (t.trim()) saida.conversa[id] = t; }
  if (!Array.isArray(d.moradores || [])) throw new ErroBriefing('Lista de moradores inválida.');
  if ((d.moradores || []).length > LIMITE_MORADORES) throw new ErroBriefing(`No máximo ${LIMITE_MORADORES} moradores.`);
  saida.moradores = (d.moradores || []).map((m) => {
    if (!m || typeof m !== 'object') throw new ErroBriefing('Morador inválido.');
    const nascimento = typeof m.nascimento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.nascimento) ? m.nascimento : '';
    return { id: idValido(m.id) ? m.id : novoId('mo'), nome: curto(m.nome, 'Nome do morador', 120), nascimento, profissao: curto(m.profissao, 'Profissão', 120) };
  });
  if (!Array.isArray(d.levar || [])) throw new ErroBriefing('Lista do que será levado inválida.');
  if ((d.levar || []).length > LIMITE_LEVAR) throw new ErroBriefing(`No máximo ${LIMITE_LEVAR} itens em "o que será levado".`);
  saida.levar = (d.levar || []).map((l) => {
    if (!l || typeof l !== 'object') throw new ErroBriefing('Item inválido.');
    const decisao = DECISOES.includes(l.decisao) ? l.decisao : '';
    return { id: idValido(l.id) ? l.id : novoId('lv'), item: curto(l.item, 'Item', 160), decisao, obs: curto(l.obs, 'Observação', 600) };
  });
  const cel = d.celulas || {};
  if (typeof cel !== 'object' || Array.isArray(cel)) throw new ErroBriefing('Checklist inválido.');
  const entradas = Object.entries(cel);
  if (entradas.length > LIMITE_CELULAS) throw new ErroBriefing('Checklist grande demais.');
  for (const [chave, v] of entradas) { if (/^[\w.-]{2,80}\|[\w.-]{2,80}$/.test(chave) && VALORES_CELULA.includes(v)) saida.celulas[chave] = v; }
  const lin = d.linhas || {};
  if (typeof lin !== 'object' || Array.isArray(lin)) throw new ErroBriefing('Anotações do checklist inválidas.');
  for (const [id, v] of Object.entries(lin)) {
    if (!idValido(id) || !v || typeof v !== 'object') continue;
    const obs = curto(v.obs, 'Observação', 800); const aberto = v.aberto === true;
    if (obs || aberto) saida.linhas[id] = { obs, aberto };
  }
  const os = d.obsSecao || {};
  if (typeof os !== 'object' || Array.isArray(os)) throw new ErroBriefing('Observações gerais inválidas.');
  for (const [id, v] of Object.entries(os)) { if (!idValido(id)) continue; const t = texto(v, LIMITE_TEXTO, 'Observações gerais'); if (t.trim()) saida.obsSecao[id] = t; }
  return saida;
}

function salvar(caminho, projetoId, licencaUsuario, corpo, agora = new Date()) {
  const { estado, g } = abrir(caminho, projetoId, licencaUsuario);
  if (!g.briefing) throw new ErroBriefing('Este projeto ainda não tem briefing.', 404);
  const b = g.briefing;
  const secoes = validarEstrutura(b.estrutura, (corpo || {}).estrutura && corpo.estrutura.secoes);
  const dados = validarDados((corpo || {}).dados);
  b.estrutura = { ...b.estrutura, secoes };
  b.dados = dados;
  b.atualizadoEm = new Date(agora).toISOString();
  galeria.salvarEstado(caminho, estado);
  return { atualizadoEm: b.atualizadoEm };
}

module.exports = { ler, criar, salvar, remover, listarModelos: modelos.listar, obterModelo: modelos.obter, ErroBriefing, LIMITES: { texto: LIMITE_TEXTO, moradores: LIMITE_MORADORES, levar: LIMITE_LEVAR, colunas: LIMITE_COLUNAS, linhasPorSecao: LIMITE_LINHAS_POR_SECAO } };
