// lib/briefing-modelos-conta.js
// MODELOS DE BRIEFING DA CONTA (dez/2026, etapa 2). Além dos modelos de fábrica (lib/briefing-modelos.js, fixos), cada conta
// (licença) tem os SEUS modelos, guardados no servidor em `estado.modelosBriefing[licencaUsuario] = { padrao, modelos: [...] }`:
// valem em todos os computadores do mesmo login. Um modelo nasce duplicando outro (de fábrica ou da conta) ou do briefing de um
// projeto ("Salvar como modelo": leva só as perguntas e o checklist, nunca as respostas).
// Mudar um modelo NÃO mexe em briefing já criado (cada projeto guarda a cópia que recebeu). Camada de dados pura, testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');
const fabrica = require('./briefing-modelos');

const LIMITE_MODELOS = 30;
const LIMITE_CONVERSA = 150;
const LIMITE_SECOES = 30;
const LIMITE_COLUNAS = 16;
const LIMITE_LINHAS_POR_SECAO = 120;
const TIPOS = ['grupo', 'texto', 'moradores', 'levar'];

class ErroModelo extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}
const novoId = (prefixo) => prefixo + crypto.randomBytes(6).toString('hex');
const idValido = (v) => typeof v === 'string' && /^[\w.-]{2,80}$/.test(v);
const clonar = (v) => JSON.parse(JSON.stringify(v));

function curto(valor, nome, limite) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroModelo(`${nome} inválido.`);
  const limpo = valor.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (limpo.length > limite) throw new ErroModelo(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}

function daConta(estado, licencaUsuario) {
  if (!estado.modelosBriefing || typeof estado.modelosBriefing !== 'object' || Array.isArray(estado.modelosBriefing)) estado.modelosBriefing = {};
  let c = estado.modelosBriefing[licencaUsuario];
  if (!c || typeof c !== 'object') c = estado.modelosBriefing[licencaUsuario] = { padrao: null, modelos: [] };
  if (!Array.isArray(c.modelos)) c.modelos = [];
  return c;
}
const contar = (m) => ({
  perguntas: (m.conversa || []).filter((c) => c.tipo !== 'grupo').length,
  itens: (m.secoes || []).reduce((n, s) => n + (s.linhas || []).length, 0)
});
const resumo = (m, deFabrica) => ({
  id: m.id, nome: m.nome, descricao: m.descricao || '', versao: m.versao || 1, fabrica: deFabrica, ...contar(m),
  ...(deFabrica ? {} : { baseId: m.baseId || null, criadoEm: m.criadoEm, atualizadoEm: m.atualizadoEm })
});

// ---------- validação da estrutura inteira (vem do editor) ----------
function validarEstrutura(est) {
  if (!est || typeof est !== 'object') throw new ErroModelo('Estrutura do modelo inválida.');
  const { conversa, secoes } = est;
  if (!Array.isArray(conversa) || !Array.isArray(secoes)) throw new ErroModelo('Estrutura do modelo inválida.');
  if (conversa.length > LIMITE_CONVERSA) throw new ErroModelo(`No máximo ${LIMITE_CONVERSA} perguntas e títulos na conversa.`);
  if (secoes.length > LIMITE_SECOES) throw new ErroModelo(`No máximo ${LIMITE_SECOES} blocos no checklist.`);
  const ids = new Set();
  const usarId = (id, oque) => {
    if (!idValido(id) || ids.has(id)) throw new ErroModelo(`${oque} com identificação inválida ou repetida.`);
    ids.add(id);
  };
  let nMoradores = 0; let nLevar = 0;
  const conv = conversa.map((q) => {
    if (!q || typeof q !== 'object' || !TIPOS.includes(q.tipo)) throw new ErroModelo('Pergunta inválida.');
    usarId(q.id, 'Pergunta');
    if (q.tipo === 'moradores' && ++nMoradores > 1) throw new ErroModelo('A lista de moradores só pode aparecer uma vez.');
    if (q.tipo === 'levar' && ++nLevar > 1) throw new ErroModelo('A lista "o que será levado" só pode aparecer uma vez.');
    const titulo = curto(q.titulo, q.tipo === 'grupo' ? 'Título do grupo' : 'Pergunta', 300);
    if (!titulo) throw new ErroModelo(q.tipo === 'grupo' ? 'Todo título de grupo precisa de texto.' : 'Toda pergunta precisa de texto.');
    const saida = { id: q.id, tipo: q.tipo, titulo };
    const dica = curto(q.dica, 'Dica', 300); if (dica) saida.dica = dica;
    if (q.novo === true) saida.novo = true;
    return saida;
  });
  const secs = secoes.map((s) => {
    if (!s || typeof s !== 'object' || !Array.isArray(s.colunas) || !Array.isArray(s.linhas)) throw new ErroModelo('Bloco do checklist inválido.');
    usarId(s.id, 'Bloco');
    const titulo = curto(s.titulo, 'Nome do bloco', 120);
    if (!titulo) throw new ErroModelo('Todo bloco do checklist precisa de um nome.');
    if (s.colunas.length > LIMITE_COLUNAS) throw new ErroModelo(`No máximo ${LIMITE_COLUNAS} colunas por bloco.`);
    if (s.linhas.length > LIMITE_LINHAS_POR_SECAO) throw new ErroModelo(`No máximo ${LIMITE_LINHAS_POR_SECAO} itens por bloco.`);
    const colunas = s.colunas.map((c) => {
      if (!c || typeof c !== 'object') throw new ErroModelo('Coluna inválida.');
      usarId(c.id, 'Coluna');
      const nome = curto(c.nome, 'Nome da coluna', 60); if (!nome) throw new ErroModelo('Toda coluna precisa de um nome.');
      return { id: c.id, nome };
    });
    const linhas = s.linhas.map((l) => {
      if (!l || typeof l !== 'object') throw new ErroModelo('Item inválido.');
      usarId(l.id, 'Item');
      const nome = curto(l.nome, 'Nome do item', 160); if (!nome) throw new ErroModelo('Todo item precisa de um nome.');
      const item = { id: l.id, nome }; if (l.novo === true) item.novo = true;
      return item;
    });
    return { id: s.id, titulo, colunas, linhas };
  });
  return { conversa: conv, secoes: secs };
}

// ---------- leitura ----------
function listarDoEstado(estado, licencaUsuario) {
  const c = daConta(estado, licencaUsuario);
  const lista = fabrica.listar().map((m) => ({ ...m, fabrica: true })).concat(c.modelos.map((m) => resumo(m, false)));
  const padrao = lista.some((m) => m.id === c.padrao) ? c.padrao : null;
  // o padrão vem primeiro (é o que aparece em cima na hora de escolher o modelo do briefing)
  if (padrao) lista.sort((a, b) => (b.id === padrao) - (a.id === padrao));
  return { modelos: lista, padrao };
}
function listar(caminho, licencaUsuario) { return listarDoEstado(galeria.lerEstado(caminho), licencaUsuario); }

// modelo completo (com conversa e secoes), de fábrica ou da conta; null se não existir
function obterDoEstado(estado, licencaUsuario, id) {
  const f = fabrica.obter(id);
  if (f) return Object.assign(f, { fabrica: true });
  const m = daConta(estado, licencaUsuario).modelos.find((x) => x.id === id);
  return m ? Object.assign(clonar(m), { fabrica: false }) : null;
}
// lista com a estrutura de cada um (janela Templates)
function listarComEstrutura(caminho, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const r = listarDoEstado(estado, licencaUsuario);
  r.modelos = r.modelos.map((m) => { const c = obterDoEstado(estado, licencaUsuario, m.id); return { ...m, estrutura: { conversa: c.conversa, secoes: c.secoes } }; });
  return r;
}

// ---------- gravação ----------
function nomeUnico(c, base) {
  const usados = new Set(c.modelos.map((m) => m.nome.toLowerCase()).concat(fabrica.listar().map((m) => m.nome.toLowerCase())));
  let nome = base.slice(0, 120); let k = 2;
  while (usados.has(nome.toLowerCase())) nome = `${base.slice(0, 112)} (${k++})`;
  return nome;
}

// corpo: { nome?, deModeloId } ou { nome?, deProjetoId } ou { nome?, vazio: true } (modelo novo, do zero, na janela Templates)
function criar(caminho, licencaUsuario, corpo = {}, agora = new Date()) {
  const estado = galeria.lerEstado(caminho);
  const c = daConta(estado, licencaUsuario);
  if (c.modelos.length >= LIMITE_MODELOS) throw new ErroModelo(`No máximo ${LIMITE_MODELOS} modelos por conta. Exclua um que não usa mais.`);
  let estrutura; let nomeBase; let baseId = null; let descricao = '';
  if (corpo.vazio === true) {
    // começa com o mínimo que a validação aceita: um grupo, uma pergunta e um bloco com um item (o editor troca tudo)
    estrutura = {
      conversa: [{ id: 'g-conversa', tipo: 'grupo', titulo: 'Conversa' }, { id: 'p-1', tipo: 'texto', titulo: 'Nova pergunta' }],
      secoes: [{ id: 'b-1', titulo: 'Novo bloco', colunas: [], linhas: [{ id: 'b-1-i-1', nome: 'Novo item' }] }]
    };
    nomeBase = 'Novo modelo';
  } else if (corpo.deProjetoId) {
    const g = galeria.exigirGaleriaDaLicenca(estado, String(corpo.deProjetoId), licencaUsuario);
    if (!g.briefing) throw new ErroModelo('Este projeto ainda não tem briefing.', 404);
    // só a ESTRUTURA vai para o modelo (nunca as respostas); o que era "item só deste projeto" vira item comum do modelo
    const e = clonar(g.briefing.estrutura);
    e.secoes = (e.secoes || []).map((s) => ({ id: s.id, titulo: s.titulo, colunas: s.colunas || [], linhas: (s.linhas || []).map((l) => { const x = { id: l.id, nome: l.nome }; if (l.novo) x.novo = true; return x; }) }));
    estrutura = e; baseId = g.briefing.modeloId || null;
    nomeBase = `${g.briefing.modeloNome || 'Modelo'} — ${g.nomeProjeto || 'projeto'}`;
    descricao = `Criado a partir do briefing do projeto ${g.nomeProjeto || ''}.`.trim();
  } else {
    const m = obterDoEstado(estado, licencaUsuario, String(corpo.deModeloId || ''));
    if (!m) throw new ErroModelo('Esse modelo não existe.', 404);
    estrutura = { conversa: m.conversa, secoes: m.secoes }; baseId = m.id; nomeBase = `${m.nome} (cópia)`; descricao = m.descricao || '';
  }
  const validada = validarEstrutura(estrutura);
  const nomePedido = curto(corpo.nome, 'Nome do modelo', 120);
  const quando = new Date(agora).toISOString();
  const novo = {
    id: novoId('mc_'), nome: nomeUnico(c, nomePedido || nomeBase), descricao: descricao.slice(0, 400), versao: 1, baseId,
    conversa: validada.conversa, secoes: validada.secoes, criadoEm: quando, atualizadoEm: quando
  };
  c.modelos.push(novo);
  galeria.salvarEstado(caminho, estado);
  return { ...resumo(novo, false), estrutura: validada };
}

function exigirDaConta(c, id) {
  if (fabrica.obter(id)) throw new ErroModelo('O modelo de fábrica não pode ser alterado. Use "Duplicar" e edite a cópia.', 403);
  const m = c.modelos.find((x) => x.id === id);
  if (!m) throw new ErroModelo('Esse modelo não existe.', 404);
  return m;
}

// corpo: { nome?, descricao?, estrutura? } -- o que não vier fica como está
function salvar(caminho, licencaUsuario, id, corpo = {}, agora = new Date()) {
  const estado = galeria.lerEstado(caminho);
  const c = daConta(estado, licencaUsuario);
  const m = exigirDaConta(c, id);
  if (corpo.nome !== undefined) {
    const nome = curto(corpo.nome, 'Nome do modelo', 120);
    if (!nome) throw new ErroModelo('O modelo precisa de um nome.');
    const repetido = c.modelos.some((x) => x.id !== id && x.nome.toLowerCase() === nome.toLowerCase()) || fabrica.listar().some((x) => x.nome.toLowerCase() === nome.toLowerCase());
    if (repetido) throw new ErroModelo('Já existe um modelo com esse nome.');
    m.nome = nome;
  }
  if (corpo.descricao !== undefined) m.descricao = curto(corpo.descricao, 'Descrição', 400);
  if (corpo.estrutura !== undefined) {
    const v = validarEstrutura(corpo.estrutura);
    m.conversa = v.conversa; m.secoes = v.secoes; m.versao = (m.versao || 1) + 1;
  }
  m.atualizadoEm = new Date(agora).toISOString();
  galeria.salvarEstado(caminho, estado);
  return { ...resumo(m, false), estrutura: { conversa: m.conversa, secoes: m.secoes } };
}

function remover(caminho, licencaUsuario, id) {
  const estado = galeria.lerEstado(caminho);
  const c = daConta(estado, licencaUsuario);
  exigirDaConta(c, id);
  c.modelos = c.modelos.filter((x) => x.id !== id);
  if (c.padrao === id) c.padrao = null;
  galeria.salvarEstado(caminho, estado);
}

function definirPadrao(caminho, licencaUsuario, id) {
  const estado = galeria.lerEstado(caminho);
  const c = daConta(estado, licencaUsuario);
  if (id !== null && id !== '' && !obterDoEstado(estado, licencaUsuario, String(id))) throw new ErroModelo('Esse modelo não existe.', 404);
  c.padrao = id ? String(id) : null;
  galeria.salvarEstado(caminho, estado);
  return { padrao: c.padrao };
}

module.exports = {
  listar, listarComEstrutura, obterDoEstado, criar, salvar, remover, definirPadrao, validarEstrutura, ErroModelo,
  LIMITES: { modelos: LIMITE_MODELOS, conversa: LIMITE_CONVERSA, secoes: LIMITE_SECOES, colunas: LIMITE_COLUNAS, linhasPorSecao: LIMITE_LINHAS_POR_SECAO }
};
