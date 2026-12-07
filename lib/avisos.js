// lib/avisos.js -- o SINO do arquiteto (dez/2026): uma lista de avisos por projeto (g.avisos) sobre o que o cliente fez.
// Regra de ouro: o aviso só APONTA pro comentário (pelo id). Ele não guarda o texto e este arquivo NUNCA apaga, move ou reescreve
// comentário, foto, orçamento ou aprovação. "Limpar" tira só o aviso; a única coisa que muda na origem é a marca de "lido".
// Lógica pura (mexe no objeto da galeria; quem grava é o lib/galeria.js).
const crypto = require('crypto');

const LIMITE_AVISOS_POR_PROJETO = 300;
const TIPOS_APROVACAO = ['foto_aprovada', 'foto_desaprovada'];

const novoId = () => 'av_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');

const fotosDe = (g) => (Array.isArray(g.fotos) ? g.fotos : []);
const itensDe = (g) => (g.orcamentos && Array.isArray(g.orcamentos.itens) ? g.orcamentos.itens : []);
const novidadesDe = (g) => (g.orcamentos && Array.isArray(g.orcamentos.notificacoes) ? g.orcamentos.notificacoes : []);
const documentosDe = (g) => (g.hub && Array.isArray(g.hub.documentos) ? g.hub.documentos : []);
const comentariosDe = (x) => (x && Array.isArray(x.comentarios) ? x.comentarios : []);

// Galeria de antes do sino: nasce com um aviso pra cada coisa AINDA NÃO LIDA. Os ids saem da própria origem, então são os
// mesmos em toda leitura, mesmo antes de o arquivo ser gravado.
function semear(g) {
  const avisos = [];
  fotosDe(g).forEach((f) => comentariosDe(f).forEach((c) => {
    if (c.lido === false && c.id) avisos.push({ id: 'av_f_' + f.id + '_' + c.id, tipo: 'foto_comentario', quando: c.criadoEm || null, lida: false, fotoId: f.id, comentarioId: c.id });
  }));
  novidadesDe(g).forEach((n) => {
    if (n.lida || !n.id) return;
    const aviso = { id: 'av_o_' + n.id, tipo: n.tipo === 'status' ? 'orc_status' : 'orc_comentario', quando: n.quando || null, lida: false, itemId: n.itemId, novidadeId: n.id };
    if (n.tipo === 'status') { aviso.de = n.de; aviso.para = n.para; } else {
      const c = comentarioDaNovidade(g, n);
      if (c) aviso.comentarioId = c.id;
    }
    avisos.push(aviso);
  });
  avisos.sort((a, b) => String(a.quando || '').localeCompare(String(b.quando || ''))); // mais antigo primeiro (os novos entram no fim)
  return avisos.slice(-LIMITE_AVISOS_POR_PROJETO);
}

// A novidade antiga dos orçamentos não guardava o id do comentário: acha o do cliente gravado no mesmo momento.
function comentarioDaNovidade(g, n) {
  const item = itensDe(g).find((i) => i.id === n.itemId);
  const quando = Date.parse(n.quando);
  let melhor = null; let distancia = 5000;
  comentariosDe(item).forEach((c) => {
    const d = Math.abs(Date.parse(c.criadoEm) - quando);
    if (c.autor === 'cliente' && d <= distancia) { melhor = c; distancia = d; }
  });
  return melhor;
}

function registrar(g, aviso) {
  if (!Array.isArray(g.avisos)) g.avisos = [];
  g.avisos.push(Object.assign({ id: novoId(), quando: new Date().toISOString(), lida: false }, aviso));
  while (g.avisos.length > LIMITE_AVISOS_POR_PROJETO) { // cheio: sai o lido mais antigo; sem lido, o mais antigo
    const i = g.avisos.findIndex((a) => a.lida);
    g.avisos.splice(i >= 0 ? i : 0, 1);
  }
}

// Aprovar e desfazer várias vezes não enche o sino: o aviso de aprovação ainda não lido daquela foto é trocado pelo mais novo.
function registrarAprovacao(g, fotoId, aprovada) {
  if (Array.isArray(g.avisos)) g.avisos = g.avisos.filter((a) => !(a.fotoId === fotoId && !a.lida && TIPOS_APROVACAO.includes(a.tipo)));
  registrar(g, { tipo: aprovada ? 'foto_aprovada' : 'foto_desaprovada', fotoId });
}

// O que aparece no sino: texto e nomes são lidos da origem NA HORA. Aviso de coisa que não existe mais (foto, orçamento ou
// comentário excluído pelo arquiteto) simplesmente não aparece.
function listar(g) {
  const fotos = new Map(fotosDe(g).map((f) => [f.id, f]));
  const itens = new Map(itensDe(g).map((i) => [i.id, i]));
  const categorias = new Map(((g.orcamentos && g.orcamentos.categorias) || []).map((c) => [c.id, c.nome]));
  const saida = [];
  (Array.isArray(g.avisos) ? g.avisos : []).forEach((a) => {
    const base = { id: a.id, tipo: a.tipo, quando: a.quando, lida: !!a.lida };
    if (a.fotoId) {
      const f = fotos.get(a.fotoId);
      if (!f) return;
      const c = a.comentarioId ? comentariosDe(f).find((x) => x.id === a.comentarioId) : null;
      if (a.tipo === 'foto_comentario' && !c) return;
      saida.push(Object.assign(base, { fotoId: f.id, titulo: f.nomeExibicao || 'Foto', texto: c ? c.texto || '' : '', temDesenho: !!(c && c.desenhoR2Key), comentarioId: a.comentarioId || null }));
      return;
    }
    if (a.docId) { // anotação num documento do projeto conceitual
      const d = documentosDe(g).find((x) => x.id === a.docId);
      const c = d && comentariosDe(d).find((x) => x.id === a.comentarioId);
      if (!c) return;
      saida.push(Object.assign(base, { docId: d.id, titulo: d.titulo || 'Documento', texto: c.texto || '', comentarioId: c.id }));
      return;
    }
    const item = itens.get(a.itemId);
    if (!item) return;
    const c = a.comentarioId ? comentariosDe(item).find((x) => x.id === a.comentarioId) : null;
    if (a.comentarioId && !c) return;
    const novidade = a.novidadeId ? novidadesDe(g).find((n) => n.id === a.novidadeId) : null;
    saida.push(Object.assign(base, { itemId: item.id, titulo: item.item || 'Orçamento', categoria: categorias.get(item.categoriaId) || '', texto: c ? c.texto : (a.tipo === 'orc_comentario' && novidade ? novidade.texto || '' : ''), de: a.de || null, para: a.para || null, comentarioId: a.comentarioId || null }));
  });
  return saida.reverse(); // mais novo primeiro
}

const contarNaoLidos = (g) => listar(g).filter((a) => !a.lida).length;

// Marca como lidos os avisos pedidos (por id do aviso ou por id do comentário) e leva a marca de "lido" pra origem, pra os
// selos "NOVO" das telas acompanharem o sino. Só mexe em campos de leitura.
function marcarLidos(g, { ids, comentarioIds }) {
  const porId = new Set(ids || []);
  const porComentario = new Set(comentarioIds || []);
  const comentarios = new Set(porComentario);
  const novidades = new Set();
  (Array.isArray(g.avisos) ? g.avisos : []).forEach((a) => {
    if (!porId.has(a.id) && !(a.comentarioId && porComentario.has(a.comentarioId))) return;
    a.lida = true;
    if (a.comentarioId) comentarios.add(a.comentarioId);
    if (a.novidadeId) novidades.add(a.novidadeId);
  });
  [...fotosDe(g), ...itensDe(g), ...documentosDe(g)].forEach((x) => comentariosDe(x).forEach((c) => { if (c.id && comentarios.has(c.id)) c.lido = true; }));
  novidadesDe(g).forEach((n) => { if (novidades.has(n.id)) n.lida = true; });
  recalcularSelos(g);
}

// Tira os avisos do sino (antes marca como lidos). Nada além da lista de avisos perde uma linha.
function limpar(g, { ids }) {
  const alvo = new Set(ids || []);
  marcarLidos(g, { ids: [...alvo] });
  g.avisos = (Array.isArray(g.avisos) ? g.avisos : []).filter((a) => !alvo.has(a.id));
  recalcularSelos(g);
}

// Selos antigos (programa de antes do sino): apagam quando não sobra nada sem ler.
function recalcularSelos(g) {
  const naoLidos = (Array.isArray(g.avisos) ? g.avisos : []).filter((a) => !a.lida);
  if (!naoLidos.some((a) => a.fotoId || a.docId) && !fotosDe(g).some((f) => comentariosDe(f).some((c) => c.lido === false))) g.temComentarioNaoLido = false;
  if (g.orcamentos && !naoLidos.some((a) => a.itemId) && !novidadesDe(g).some((n) => !n.lida)) g.orcamentos.temNovidadeNaoLida = false;
}

module.exports = { LIMITE_AVISOS_POR_PROJETO, semear, registrar, registrarAprovacao, listar, contarNaoLidos, marcarLidos, limpar };
