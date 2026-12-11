// lib/posts-nuvem.js
// POSTS PRONTOS NA NUVEM (dez/2026): o computador envia cada post terminado e o celular (dashboard) vê, compartilha e exclui.
// O que é excluído fica anotado, para um computador não reenviar. Camada de dados pura (sem rede nem armazenamento).
const galeria = require('./galeria');
const desenhoDaCapa = require('../public/assets/js/post-capa'); // o mesmo desenho do programa (aqui só para conferir o estilo)

const LIMITE_POR_PROJETO = 300;
const LIMITE_ARQUIVOS = 11;
const LIMITE_EXCLUIDOS = 500;
const LIMITE_BYTES_ARQUIVO = 60 * 1024 * 1024; // um take de vídeo

class ErroPostNuvem extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}
const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const idValido = (id) => typeof id === 'string' && /^[\w-]{4,60}$/.test(id);
const nomeValido = (n) => typeof n === 'string' && /^[\w.@-]{1,120}$/.test(n);

const POSICOES_CAPA = ['topo', 'centro', 'base'];
function dadosDaCapa(c) {
  const o = c && typeof c === 'object' ? c : {};
  return {
    titulo: texto(o.titulo, 70), subtitulo: texto(o.subtitulo, 90),
    posicao: POSICOES_CAPA.includes(o.posicao) ? o.posicao : 'base',
    estilo: desenhoDaCapa.validarEstilo(o.estilo),
    opcoes: (Array.isArray(o.opcoes) ? o.opcoes : []).slice(0, 5).map((x) => ({ titulo: texto(x && x.titulo, 70), subtitulo: texto(x && x.subtitulo, 90) })).filter((x) => x.titulo)
  };
}
// A capa guarda também a foto SEM o texto (para dar para escrever de novo pelo celular).
const basesDe = (arquivos) => (arquivos || []).map((a) => a.capa && a.capa.base).filter(Boolean);
const chavesDoPost = (arquivos) => (arquivos || []).concat(basesDe(arquivos)).map((a) => a.r2Key).filter(Boolean);
const arrumarHashtags = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/))
  .map((h) => texto(h, 60).replace(/^#*/, '')).filter(Boolean).slice(0, 5).map((h) => '#' + h);

function abrir(caminho, projetoId, conta) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, conta);
  if (!Array.isArray(g.postsNuvem)) g.postsNuvem = [];
  if (!Array.isArray(g.postsNuvemExcluidos)) g.postsNuvemExcluidos = [];
  return { estado, g };
}
function abrirPost(caminho, projetoId, postId, conta) {
  if (!idValido(postId)) throw new ErroPostNuvem('Post inválido.');
  const a = abrir(caminho, projetoId, conta);
  if (a.g.postsNuvemExcluidos.includes(postId)) throw new ErroPostNuvem('Esse post foi excluído da nuvem.', 410);
  let post = a.g.postsNuvem.find((p) => p.id === postId);
  if (!post) {
    if (a.g.postsNuvem.length >= LIMITE_POR_PROJETO) throw new ErroPostNuvem('Este projeto já tem posts demais na nuvem. Exclua os antigos.', 409);
    post = { id: postId, publicado: false, arquivos: [] };
    a.g.postsNuvem.push(post);
  }
  return Object.assign(a, { post });
}

// Guarda um arquivo enviado (substitui o de mesmo nome). Devolve a chave antiga, para apagar.
function guardarArquivo(caminho, conta, projetoId, postId, { nome, tipo, r2Key } = {}) {
  const { estado, post } = abrirPost(caminho, projetoId, postId, conta);
  if (!nomeValido(nome)) throw new ErroPostNuvem('Nome de arquivo inválido.');
  const antigo = post.arquivos.find((a) => a.nome === nome);
  // os que sobram de versões anteriores saem no publicar; este teto só impede um envio sem fim
  if (!antigo && post.arquivos.length >= LIMITE_ARQUIVOS * 3) throw new ErroPostNuvem('Arquivos demais neste post.', 409);
  post.arquivos = post.arquivos.filter((a) => a.nome !== nome).concat(Object.assign({ nome, tipo: tipo === 'video' ? 'video' : 'imagem', r2Key }, antigo && antigo.capa ? { capa: antigo.capa } : {}));
  galeria.salvarEstado(caminho, estado);
  return antigo ? antigo.r2Key : null;
}

// Pedidos do celular que já viraram este post saem da fila (senão apareceriam duas vezes). Devolve as chaves a apagar.
function tirarPedidosDoPost(g, postId) {
  const fora = (g.pedidosPost || []).filter((p) => p.postId === postId && p.estado === 'pronto');
  if (fora.length) g.pedidosPost = g.pedidosPost.filter((p) => !fora.includes(p));
  return fora.flatMap((p) => p.imagens.map((i) => i.r2Key));
}

// Fecha o envio: textos e a ordem dos arquivos. Arquivo que não foi citado sai.
function publicar(caminho, conta, projetoId, postId, dados, agora = Date.now()) {
  const { estado, g, post } = abrirPost(caminho, projetoId, postId, conta);
  const d = dados || {};
  const lista = Array.isArray(d.itens) ? d.itens.slice(0, LIMITE_ARQUIVOS) : [];
  const disponiveis = post.arquivos.concat(basesDe(post.arquivos));
  const achar = (nome) => {
    const a = disponiveis.find((x) => x.nome === nome);
    if (!a) throw new ErroPostNuvem('Falta enviar um arquivo deste post.', 409);
    return a;
  };
  const itens = lista.map((i) => {
    const a = achar(i && i.nome);
    const item = { nome: a.nome, tipo: a.tipo, r2Key: a.r2Key, frase: texto(i.frase, 200), refazivel: i.refazivel === true };
    if (i.capa && typeof i.capa.base === 'string') {
      const base = achar(i.capa.base);
      item.capa = Object.assign(dadosDaCapa(i.capa), { base: { nome: base.nome, tipo: 'imagem', r2Key: base.r2Key } });
    }
    return item;
  });
  if (!itens.length) throw new ErroPostNuvem('O post não tem arquivos.');
  // Editado no celular/web e este computador ainda não viu: as imagens dele entram, mas o texto e a capa editados continuam.
  const desatualizado = !!(post.edicaoWeb && post.web && d.edicaoWeb !== post.edicaoWeb);
  if (desatualizado) {
    itens.forEach((item, n) => { if (typeof post.web.frases[n] === 'string') item.frase = post.web.frases[n]; });
    const k = post.web.indiceCapa;
    if (post.web.itemCapa && itens[k] && itens[k].capa) itens[k] = Object.assign({}, post.web.itemCapa, { frase: itens[k].frase });
  }
  const mantidas = new Set(chavesDoPost(itens));
  const apagar = chavesDoPost(post.arquivos).filter((k) => !mantidas.has(k));
  Object.assign(post, {
    publicado: true, arquivos: itens,
    formato: ['foto', 'carrossel', 'video'].includes(d.formato) ? d.formato : 'carrossel',
    proporcao: texto(d.proporcao, 8),
    criadoEm: texto(d.criadoEm, 40) || new Date(agora).toISOString(),
    legenda: desatualizado ? post.legenda : texto(d.legenda, 2200),
    hashtags: desatualizado ? post.hashtags : (Array.isArray(d.hashtags) ? d.hashtags : []).slice(0, 5).map((h) => texto(h, 60)).filter(Boolean),
    computador: texto(d.computador, 60),
    // com que gerador o post foi feito (programa antigo não manda: fica o que já havia)
    provedor: ['google', 'magnific'].includes(d.provedor) ? d.provedor : (post.provedor || null),
    custoBRL: typeof d.custoBRL === 'number' && d.custoBRL >= 0 ? d.custoBRL : null
  });
  if (!desatualizado) delete post.web;
  apagar.push(...tirarPedidosDoPost(g, postId));
  galeria.salvarEstado(caminho, estado);
  return apagar;
}

// EDIÇÃO PELO CELULAR/WEB. `edicaoWeb` muda a cada edição: é por ele que o computador sabe que tem novidade para trazer.
function abrirParaEditar(caminho, conta, projetoId, postId) {
  if (!idValido(postId)) throw new ErroPostNuvem('Post inválido.');
  const { estado, g } = abrir(caminho, projetoId, conta);
  const post = g.postsNuvem.find((p) => p.id === postId && p.publicado);
  if (!post) throw new ErroPostNuvem('Esse post não está mais na nuvem.', 404);
  return { estado, post };
}
function anotarEdicao(post, capaMudou, agora) {
  post.edicaoWeb = Math.max(agora, (post.edicaoWeb || 0) + 1);
  const k = post.arquivos.findIndex((a) => a.capa);
  const mudou = capaMudou || !!(post.web && post.web.itemCapa);
  post.web = { frases: post.arquivos.map((a) => a.frase || ''), indiceCapa: k, itemCapa: mudou && k >= 0 ? post.arquivos[k] : null };
}
function editarTextos(caminho, conta, projetoId, postId, dados, agora = Date.now()) {
  const { estado, post } = abrirParaEditar(caminho, conta, projetoId, postId);
  const d = dados || {};
  if (typeof d.legenda === 'string') post.legenda = texto(d.legenda, 2200);
  if (d.hashtags !== undefined) post.hashtags = arrumarHashtags(d.hashtags);
  if (Array.isArray(d.frases)) post.arquivos.forEach((a, n) => { if (typeof d.frases[n] === 'string') a.frase = texto(d.frases[n], 200); });
  anotarEdicao(post, false, agora);
  galeria.salvarEstado(caminho, estado);
  return post.edicaoWeb;
}
function conferirPodeTrocarCapa(caminho, conta, projetoId, postId) {
  const { post } = abrirParaEditar(caminho, conta, projetoId, postId);
  if (!post.arquivos.some((a) => a.capa && a.capa.base)) throw new ErroPostNuvem('Este post ainda não tem a capa editável. Abra o projeto no RENDERIA do computador uma vez.', 409);
}
// A página desenha a capa nova e manda a imagem pronta; a foto sem texto continua guardada. Devolve a chave antiga, para apagar.
function trocarCapa(caminho, conta, projetoId, postId, { r2Key, capa } = {}, agora = Date.now()) {
  conferirPodeTrocarCapa(caminho, conta, projetoId, postId);
  const { estado, post } = abrirParaEditar(caminho, conta, projetoId, postId);
  const k = post.arquivos.findIndex((a) => a.capa && a.capa.base);
  const antes = post.arquivos[k];
  post.arquivos[k] = {
    nome: `capa-web-${agora}.jpg`, tipo: 'imagem', r2Key, frase: antes.frase || '', refazivel: false,
    capa: Object.assign(dadosDaCapa(capa), { opcoes: antes.capa.opcoes || [], base: antes.capa.base })
  };
  anotarEdicao(post, true, agora);
  galeria.salvarEstado(caminho, estado);
  return antes.r2Key;
}

// O pedido do celular terminou depois de o post já ter subido: o pedido sai da fila.
function limparPedidoJaPublicado(caminho, conta, projetoId, postId) {
  if (!idValido(postId)) return [];
  const { estado, g } = abrir(caminho, projetoId, conta);
  if (!g.postsNuvem.some((p) => p.id === postId && p.publicado)) return [];
  const apagar = tirarPedidosDoPost(g, postId);
  galeria.salvarEstado(caminho, estado);
  return apagar;
}

function excluir(caminho, conta, projetoId, postId) {
  if (!idValido(postId)) throw new ErroPostNuvem('Post inválido.');
  const { estado, g } = abrir(caminho, projetoId, conta);
  const post = g.postsNuvem.find((p) => p.id === postId);
  g.postsNuvem = g.postsNuvem.filter((p) => p !== post);
  g.postsNuvemExcluidos = g.postsNuvemExcluidos.filter((x) => x !== postId).concat(postId).slice(-LIMITE_EXCLUIDOS);
  galeria.salvarEstado(caminho, estado);
  return post ? chavesDoPost(post.arquivos) : [];
}

// Os prontos, do mais novo para o mais velho (as chaves o server.js troca por endereços temporários).
function listar(caminho, conta, projetoId) {
  const { g } = abrir(caminho, projetoId, conta);
  return g.postsNuvem.filter((p) => p.publicado).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

// "Já postei no Instagram": marca feita à mão, vale para o celular e o programa. Reenviar o post não apaga a marca.
function marcarPostado(caminho, conta, projetoId, postId, postado, agora = Date.now()) {
  if (!idValido(postId)) throw new ErroPostNuvem('Post inválido.');
  const { estado, g } = abrir(caminho, projetoId, conta);
  const post = g.postsNuvem.find((p) => p.id === postId && p.publicado);
  if (!post) throw new ErroPostNuvem('Esse post não está mais na nuvem.', 404);
  if (postado === true) post.postadoEm = post.postadoEm || new Date(agora).toISOString(); else delete post.postadoEm;
  galeria.salvarEstado(caminho, estado);
  return post.postadoEm || null;
}

// Todos os posts prontos da conta, por projeto (projeto com o post mais novo primeiro).
function listarDaConta(caminho, conta) {
  const porData = (a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm));
  return galeria.lerEstado(caminho).galerias
    .filter((g) => g.licencaUsuario === conta)
    .map((g) => ({ projetoId: g.projetoId, nome: g.nomeProjeto, posts: (g.postsNuvem || []).filter((p) => p.publicado).sort(porData) }))
    .filter((p) => p.posts.length)
    .sort((a, b) => porData(a.posts[0], b.posts[0]));
}

module.exports = { ErroPostNuvem, editarTextos, conferirPodeTrocarCapa, trocarCapa, chavesDoPost, marcarPostado, listarDaConta, guardarArquivo, publicar, excluir, listar, limparPedidoJaPublicado, LIMITE_BYTES_ARQUIVO };
