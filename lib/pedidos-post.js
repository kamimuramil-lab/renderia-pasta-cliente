// lib/pedidos-post.js
// PEDIDO DE POST PELO CELULAR (dez/2026). O celular (dashboard) só PEDE; quem gera é um computador com o RENDERIA aberto, que
// usa as chaves e os arquivos originais dele. O servidor guarda a fila e as imagens prontas (para ver no celular).
// Um computador por vez (reserva renovada a cada passo). Se ele sumir, o pedido volta para a fila e outro CONTINUA o mesmo post
// (`postId`), no máximo LIMITE_TENTATIVAS vezes: nada fica pagando para sempre.
//
// Camada de dados pura (arquivo de estado; sem rede nem armazenamento), testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');

const LIMITE_EM_ABERTO = 5; // pedidos esperando ou sendo feitos, por projeto
const LIMITE_GUARDADOS = 10; // com resultado, por projeto (o post continua no computador)
const MINUTOS_DE_RESERVA = 12;
const LIMITE_TENTATIVAS = 3;
const MINUTOS_ONLINE = 3; // o computador pergunta de minuto em minuto
const LIMITE_BYTES_IMAGEM = 4 * 1024 * 1024;
const MAX_CARROSSEL = 10;
const MAX_IMAGENS = MAX_CARROSSEL + 1; // + capa
const FORMATOS = ['foto', 'carrossel', 'video'];
const MAX_VIDEO = 6;
const RITMOS = ['rapido', 'normal', 'calmo'];
const PROPORCOES = ['1:1', '4:5', '3:4'];
const PROVEDORES = ['google', 'magnific'];

class ErroPedido extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}
const novoId = (p) => p + crypto.randomBytes(9).toString('hex');
const iso = (t) => new Date(t).toISOString();
const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const emAberto = (p) => p.estado === 'esperando' || p.estado === 'fazendo';
const lista = (g) => (Array.isArray(g.pedidosPost) ? g.pedidosPost : []);

function abrir(caminho, projetoId, conta) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, conta);
  if (!Array.isArray(g.pedidosPost)) g.pedidosPost = [];
  return { estado, g };
}
function achar(g, pedidoId) {
  const p = lista(g).find((x) => x.id === pedidoId);
  if (!p) throw new ErroPedido('Esse pedido não existe mais.', 404);
  return p;
}

// Fotos da Pasta do Cliente que servem para um post: fixas, não arquivadas e com a captura de origem (o computador usa o original).
const fotosQueServem = (g) => (g.fotos || []).filter((f) => f.tipo !== '360' && !f.arquivada && f.capturaIdOrigem);

function criar(caminho, projetoId, dados, conta, agora = Date.now()) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  const d = dados || {};
  const chave = typeof d.chave === 'string' && /^[\w.-]{8,80}$/.test(d.chave) ? d.chave : null;
  const repetido = chave && g.pedidosPost.find((p) => p.chave === chave);
  if (repetido) return repetido; // toque repetido ou rede que caiu: um pedido só
  if (!FORMATOS.includes(d.formato)) throw new ErroPedido('Escolha foto única, carrossel ou vídeo.');
  const video = d.formato === 'video'; // sempre em pé (9:16), um take por foto; sem modelo de imagem
  if (!video && !PROPORCOES.includes(d.proporcao)) throw new ErroPedido('Escolha o formato da imagem.');
  if (!PROVEDORES.includes(d.provedor)) throw new ErroPedido('Escolha o gerador de imagens.');
  const modelo = texto(d.modelo, 80);
  if (!modelo && !video) throw new ErroPedido('Escolha o modelo de imagem.');
  const servem = new Map(fotosQueServem(g).map((f) => [f.id, f]));
  const ids = [...new Set(Array.isArray(d.fotoIds) ? d.fotoIds : [])];
  if (!ids.length || ids.some((id) => !servem.has(id))) throw new ErroPedido('Escolha imagens que estão na Pasta do Cliente.');
  const quantidade = d.formato === 'foto' ? 1 : video ? Math.min(MAX_VIDEO, ids.length) : Math.min(MAX_CARROSSEL, Math.max(2, parseInt(d.quantidade, 10) || ids.length));
  if (ids.length > quantidade) throw new ErroPedido(`Escolha no máximo ${quantidade} imagem(ns) para este post.`);
  if (g.pedidosPost.filter(emAberto).length >= LIMITE_EM_ABERTO) throw new ErroPedido('Já há pedidos demais esperando neste projeto. Aguarde ou cancele um.', 409);
  const pedido = {
    id: novoId('ped_'), chave, criadoEm: iso(agora), atualizadoEm: iso(agora), estado: 'esperando',
    formato: d.formato, proporcao: video ? '9:16' : d.proporcao, quantidade, capa: !video && d.capa === true, observacoes: texto(d.observacoes, 1500),
    provedor: d.provedor, modelo,
    ...(video ? { semCusto: d.semCusto !== false, ritmo: RITMOS.includes(d.ritmo) ? d.ritmo : null, logo: d.logo !== false } : {}),
    capturaIds: ids.map((id) => servem.get(id).capturaIdOrigem),
    nomes: ids.map((id) => texto(servem.get(id).nomeExibicao, 120)),
    postId: null, reserva: null, nomeComputador: '', tentativas: 0, andamento: '', erro: '', resultado: null, imagens: []
  };
  g.pedidosPost.push(pedido);
  galeria.salvarEstado(caminho, estado);
  return pedido;
}

// Refazer UMA imagem de um post pronto: um computador gera de novo (custa outra geração) e reenvia o post.
function criarRefazer(caminho, projetoId, postId, dados, conta, agora = Date.now()) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  const d = dados || {};
  const pronto = (g.postsNuvem || []).find((p) => p.id === postId && p.publicado);
  const numero = pronto ? pronto.arquivos.findIndex((a) => a.nome === d.nome && a.refazivel) : -1;
  if (numero < 0) throw new ErroPedido('Essa imagem não pode ser refeita. Atualize a página.', 409);
  const repetido = g.pedidosPost.find((p) => p.tipo === 'refazer' && p.postId === postId && p.alvo === d.nome && emAberto(p));
  if (repetido) return repetido;
  if (!PROVEDORES.includes(d.provedor) || !texto(d.modelo, 80)) throw new ErroPedido('Escolha o gerador e o modelo na aba Novo post.');
  if (g.pedidosPost.filter(emAberto).length >= LIMITE_EM_ABERTO) throw new ErroPedido('Já há pedidos demais esperando neste projeto. Aguarde ou cancele um.', 409);
  const pedido = {
    id: novoId('ped_'), tipo: 'refazer', criadoEm: iso(agora), atualizadoEm: iso(agora), estado: 'esperando',
    postId, alvo: d.nome, numero: numero + 1, provedor: d.provedor, modelo: texto(d.modelo, 80),
    reserva: null, nomeComputador: '', tentativas: 0, andamento: '', erro: '', resultado: null, nomes: [], imagens: []
  };
  g.pedidosPost.push(pedido);
  galeria.salvarEstado(caminho, estado);
  return pedido;
}

// Pedidos antigos saem para não encher a nuvem. Devolve as chaves dos arquivos a apagar.
function aparar(g) {
  const fechados = lista(g).filter((p) => !emAberto(p));
  const fora = new Set(fechados.slice(0, Math.max(0, fechados.length - LIMITE_GUARDADOS)));
  if (!fora.size) return [];
  g.pedidosPost = lista(g).filter((p) => !fora.has(p));
  return [...fora].flatMap((p) => p.imagens.map((i) => i.r2Key));
}

// Reservas vencidas: volta para a fila (ou desiste, depois de tentar demais). Muta o estado; devolve true se mudou algo.
function vencerReservas(g, agora) {
  let mudou = false;
  lista(g).forEach((p) => {
    if (p.estado !== 'fazendo' || (p.reserva && Date.parse(p.reserva.ate) > agora)) return;
    mudou = true;
    p.reserva = null;
    p.atualizadoEm = iso(agora);
    if (p.tentativas >= LIMITE_TENTATIVAS) { p.estado = 'erro'; p.erro = 'O computador parou no meio várias vezes. Confira o RENDERIA nele e peça de novo.'; }
    else { p.estado = 'esperando'; p.andamento = 'O computador parou no meio; esperando outro continuar.'; }
  });
  return mudou;
}

// ---------- computadores que atendem (a cada pergunta o computador diz o que consegue fazer) ----------
function limparOpcoes(provedores) {
  const saida = {};
  PROVEDORES.forEach((nome) => {
    const modelos = provedores && provedores[nome] && Array.isArray(provedores[nome].modelos) ? provedores[nome].modelos : [];
    const limpos = modelos.slice(0, 20).map((m) => ({ id: texto(m && m.id, 80), nome: texto(m && m.nome, 80), brl: m && typeof m.brl === 'number' && m.brl >= 0 ? m.brl : null })).filter((m) => m.id);
    const brl = limpos.length ? provedores[nome].videoBrl : null; // um take de I.A.
    if (limpos.length) saida[nome] = { modelos: limpos, videoBrl: typeof brl === 'number' && brl >= 0 ? brl : null };
  });
  return saida;
}
function computadoresOnline(estado, conta, agora = Date.now()) {
  const todos = (estado.computadoresPost && estado.computadoresPost[conta]) || {};
  return Object.values(todos).filter((c) => agora - Date.parse(c.visto) < MINUTOS_ONLINE * 60000);
}

// O computador pergunta "tem pedido para mim?": registra o que ele consegue e, havendo um, reserva na hora.
function proximo(caminho, conta, { computador, nome, provedores, projetos, ocupado, sabeRefazer, sabeVideo } = {}, agora = Date.now()) {
  if (typeof computador !== 'string' || !/^[\w-]{8,60}$/.test(computador)) throw new ErroPedido('Computador não identificado.');
  const estado = galeria.lerEstado(caminho);
  const opcoes = limparOpcoes(provedores);
  const meus = new Set((Array.isArray(projetos) ? projetos : []).filter((x) => typeof x === 'string').slice(0, 2000));
  if (!estado.computadoresPost) estado.computadoresPost = {};
  const daConta = estado.computadoresPost[conta] || (estado.computadoresPost[conta] = {});
  daConta[computador] = { nome: texto(nome, 60), visto: iso(agora), provedores: opcoes, projetos: [...meus], sabeVideo: sabeVideo === true };
  Object.keys(daConta).forEach((k) => { if (agora - Date.parse(daConta[k].visto) > 7 * 86400000) delete daConta[k]; });

  let escolhido = null;
  estado.galerias.filter((g) => g.licencaUsuario === conta).forEach((g) => {
    vencerReservas(g, agora);
    if (ocupado || !meus.has(g.projetoId)) return; // ocupado: só diz que continua no ar
    lista(g).forEach((p) => {
      const meu = p.estado === 'fazendo' && p.reserva && p.reserva.computador === computador; // ex.: o programa foi reaberto
      if ((p.estado !== 'esperando' && !meu) || !opcoes[p.provedor]) return;
      if (p.tipo === 'refazer' && !sabeRefazer) return; // programa antigo faria outra coisa com ele
      if (p.formato === 'video' && !sabeVideo) return;
      if (!escolhido || p.criadoEm < escolhido.p.criadoEm) escolhido = { g, p };
    });
  });
  if (escolhido) {
    const p = escolhido.p;
    p.estado = 'fazendo';
    p.tentativas += 1;
    p.reserva = { computador, ate: iso(agora + MINUTOS_DE_RESERVA * 60000) };
    p.nomeComputador = texto(nome, 60);
    p.andamento = 'Começando…';
    p.erro = '';
    p.atualizadoEm = iso(agora);
  }
  galeria.salvarEstado(caminho, estado);
  return escolhido ? Object.assign({ projetoId: escolhido.g.projetoId }, escolhido.p) : null;
}

function meuPedido(caminho, conta, projetoId, pedidoId, computador, agora) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  const p = achar(g, pedidoId);
  if (p.estado !== 'fazendo' || !p.reserva || p.reserva.computador !== computador) throw new ErroPedido('Esse pedido não está mais com este computador.', 409);
  p.reserva.ate = iso(agora + MINUTOS_DE_RESERVA * 60000);
  p.atualizadoEm = iso(agora);
  return { estado, g, p };
}

function andamento(caminho, conta, projetoId, pedidoId, { computador, texto: t, postId } = {}, agora = Date.now()) {
  const { estado, p } = meuPedido(caminho, conta, projetoId, pedidoId, computador, agora);
  if (t !== undefined) p.andamento = texto(t, 200);
  if (typeof postId === 'string' && /^[\w-]{4,60}$/.test(postId)) p.postId = postId;
  galeria.salvarEstado(caminho, estado);
  return p;
}

// Guarda a imagem `ordem` (substitui a mesma posição). Devolve a chave antiga, se houver, para apagar.
function guardarImagem(caminho, conta, projetoId, pedidoId, { computador, ordem, frase, r2Key } = {}, agora = Date.now()) {
  const { estado, p } = meuPedido(caminho, conta, projetoId, pedidoId, computador, agora);
  const n = parseInt(ordem, 10);
  if (!(n >= 0 && n < MAX_IMAGENS)) throw new ErroPedido('Posição de imagem inválida.');
  const antiga = p.imagens.find((i) => i.ordem === n);
  p.imagens = p.imagens.filter((i) => i.ordem !== n).concat({ ordem: n, r2Key, frase: texto(frase, 200) }).sort((a, b) => a.ordem - b.ordem);
  galeria.salvarEstado(caminho, estado);
  return antiga ? antiga.r2Key : null;
}

function concluir(caminho, conta, projetoId, pedidoId, { computador, legenda, hashtags, custoBRL, avisos } = {}, agora = Date.now()) {
  const { estado, g, p } = meuPedido(caminho, conta, projetoId, pedidoId, computador, agora);
  if (p.tipo === 'refazer') { // o resultado já está no post pronto
    g.pedidosPost = lista(g).filter((x) => x !== p);
    galeria.salvarEstado(caminho, estado);
    return { pedido: p, apagar: [] };
  }
  // vídeo: só os arquivos do post pronto (que já subiu) contam; o pedido sai da fila em limparPedidoJaPublicado
  if (p.formato === 'video') { if (!(g.postsNuvem || []).some((x) => x.id === p.postId && x.publicado)) throw new ErroPedido('O vídeo ainda não chegou.'); }
  else if (!p.imagens.length) throw new ErroPedido('Nenhuma imagem chegou.');
  p.estado = 'pronto';
  p.reserva = null;
  p.andamento = '';
  p.resultado = {
    legenda: texto(legenda, 2200),
    hashtags: (Array.isArray(hashtags) ? hashtags : []).slice(0, 5).map((h) => texto(h, 60)).filter(Boolean),
    custoBRL: typeof custoBRL === 'number' && custoBRL >= 0 ? custoBRL : null,
    avisos: (Array.isArray(avisos) ? avisos : []).slice(0, 8).map((a) => texto(a, 250)).filter(Boolean)
  };
  const apagar = aparar(g);
  galeria.salvarEstado(caminho, estado);
  return { pedido: p, apagar };
}

function falhar(caminho, conta, projetoId, pedidoId, { computador, erro } = {}, agora = Date.now()) {
  const { estado, g, p } = meuPedido(caminho, conta, projetoId, pedidoId, computador, agora);
  p.estado = 'erro';
  p.reserva = null;
  p.andamento = '';
  p.erro = texto(erro, 400) || 'Não deu certo no computador.';
  const apagar = aparar(g);
  galeria.salvarEstado(caminho, estado);
  return { pedido: p, apagar };
}

// "Tentar de novo": o mesmo post continua (o que já saiu não é pago outra vez).
function repetir(caminho, conta, projetoId, pedidoId, agora = Date.now()) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  const p = achar(g, pedidoId);
  if (p.estado !== 'erro') throw new ErroPedido('Só dá para repetir um pedido que deu erro.', 409);
  Object.assign(p, { estado: 'esperando', erro: '', andamento: '', tentativas: 0, atualizadoEm: iso(agora) });
  galeria.salvarEstado(caminho, estado);
  return p;
}

function excluir(caminho, conta, projetoId, pedidoId) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  const p = achar(g, pedidoId);
  g.pedidosPost = lista(g).filter((x) => x !== p);
  galeria.salvarEstado(caminho, estado);
  return p.imagens.map((i) => i.r2Key);
}

// O que a página do celular precisa (as chaves do armazenamento saem daqui; o server.js troca por endereços temporários).
function ler(caminho, conta, projetoId, agora = Date.now()) {
  const { estado, g } = abrir(caminho, projetoId, conta);
  if (vencerReservas(g, agora)) galeria.salvarEstado(caminho, estado);
  const categorias = new Map((g.categorias || []).map((c) => [c.id, c.nome]));
  const online = computadoresOnline(estado, conta, agora);
  const aptos = online.filter((c) => c.projetos.includes(projetoId));
  const provedores = {};
  aptos.forEach((c) => Object.assign(provedores, c.provedores));
  const video = {}; // quem sabe fazer vídeo, e o preço de um take de I.A. (null = créditos)
  aptos.filter((c) => c.sabeVideo).forEach((c) => Object.keys(c.provedores).forEach((k) => { video[k] = c.provedores[k].videoBrl; }));
  return {
    nomeProjeto: g.nomeProjeto,
    fotos: fotosQueServem(g).map((f) => ({ id: f.id, nome: f.nomeExibicao || '', categoria: categorias.get(f.categoriaId) || '', r2Key: f.r2Key })),
    computadores: { online: online.length, comEsteProjeto: aptos.map((c) => c.nome) },
    provedores,
    video,
    pedidos: lista(g).slice().reverse().map((p) => ({
      id: p.id, tipo: p.tipo || 'novo', numero: p.numero || null, postId: p.tipo === 'refazer' ? p.postId : null, estado: p.estado, criadoEm: p.criadoEm, formato: p.formato, proporcao: p.proporcao, capa: p.capa, provedor: p.provedor,
      computador: p.nomeComputador, andamento: p.andamento, erro: p.erro, resultado: p.resultado, nomes: p.nomes, imagens: p.imagens
    }))
  };
}

module.exports = {
  ErroPedido, criar, criarRefazer, proximo, andamento, guardarImagem, concluir, falhar, repetir, excluir, ler,
  LIMITE_BYTES_IMAGEM, LIMITE_EM_ABERTO, LIMITE_GUARDADOS, LIMITE_TENTATIVAS, MINUTOS_DE_RESERVA, MAX_IMAGENS
};
