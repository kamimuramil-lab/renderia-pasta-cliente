// lib/envios-obra.js
// REGISTRO DE FOTOS PELO CELULAR (dez/2026, etapa 5B). O celular manda as fotos (já reduzidas) para o armazenamento; elas ficam ali
// só de PASSAGEM, até um computador com o RENDERIA reservar o envio, baixar, conferir e confirmar. Na confirmação o servidor cria o
// registro na aba Fotos (sem link: só o escritório vê) e 1 dia depois apaga os arquivos. O que NÃO foi baixado nunca é apagado.
//
// Duas portas para a MESMA tela de envio: o dashboard (senha mestra) e o "link do projeto" (só envia fotos daquele projeto; não
// expira; o escritório desativa ou troca). As duas são conferidas no server.js; aqui tudo recebe (licença dona, projeto).
//
// Camada de dados pura (arquivo de estado; sem rede nem armazenamento), testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');
const hubLib = require('./hub');

const LIMITE_BYTES_FOTO = 6 * 1024 * 1024; // a tela manda ~1 MB; a folga é só proteção
const LIMITE_FOTOS_POR_ENVIO = 100;
const LIMITE_ENVIOS_PENDENTES_POR_PROJETO = 30;
const LIMITE_BYTES_PENDENTES_POR_CONTA = 2 * 1024 * 1024 * 1024; // o que está na nuvem esperando computador
const HORAS_PARA_LIBERAR_INCOMPLETO = 12; // envio abandonado no meio: o que chegou é liberado pro computador (nada se perde)
const HORAS_PARA_DESCARTAR_VAZIO = 24; // registro aberto sem nenhuma foto
const MINUTOS_DE_RESERVA = 15; // o computador renova a cada foto baixada; se sumir, outro pode assumir
const DIAS_ATE_APAGAR = 1; // folga pro Drive/Dropbox terminar de enviar o que o computador salvou

const HORA = 3600 * 1000;
const novoId = (prefixo) => prefixo + crypto.randomBytes(9).toString('hex');
const agoraIso = (agora) => new Date(agora).toISOString();

class ErroEnvio extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}

const enviosDe = (g) => (Array.isArray(g.enviosObra) ? g.enviosObra : []);

function texto(valor, limite, nome) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroEnvio(`${nome} inválido.`);
  const limpo = valor.replace(/[\u0000-\u001f]+/g, ' ').trim();
  if (limpo.length > limite) throw new ErroEnvio(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}
// identificador que o APARELHO cria pra repetir um pedido sem duplicar (rede caiu depois de o servidor já ter gravado)
const chaveDoAparelho = (valor) => (typeof valor === 'string' && /^[\w.-]{8,80}$/.test(valor) ? valor : null);

function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new ErroEnvio('Informe a data do registro.');
  const d = new Date(valor + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor) throw new ErroEnvio('Data do registro inválida.');
  return valor;
}

function abrirEstado(caminho, projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (!Array.isArray(g.enviosObra)) g.enviosObra = [];
  return { estado, g };
}
function acharEnvio(g, envioId) {
  const envio = enviosDe(g).find((e) => e.id === envioId);
  if (!envio) throw new ErroEnvio('Esse envio não existe mais. Comece um registro novo.', 404);
  return envio;
}

const reservaValida = (envio, agora) => !!(envio.reserva && Date.parse(envio.reserva.ate) > agora);
// pode ser baixado: concluído, ou abandonado no meio há tempo suficiente
function prontoParaBaixar(envio, agora = Date.now()) {
  if (envio.estado === 'pronto') return true;
  return envio.estado === 'enviando' && envio.fotos.length > 0 && agora - Date.parse(envio.atualizadoEm) > HORAS_PARA_LIBERAR_INCOMPLETO * HORA;
}

// O que a tela de envio (celular) pode saber de um envio: nada de chaves do armazenamento.
const resumoDoEnvio = (e) => ({
  id: e.id, titulo: e.titulo, data: e.data, pavimento: e.pavimento, observacao: e.observacao, estado: e.estado,
  nFotos: e.estado === 'baixado' ? e.nFotos : e.fotos.length, criadoEm: e.criadoEm, baixadoEm: e.baixadoEm || null, computador: e.nomeComputador || ''
});

// ---------- o link do projeto ----------
function lerLink(caminho, projetoId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return g.envioObraLink || null;
}
// cria (se não houver) | { trocar: true } = o anterior para de valer na hora
function criarLink(caminho, projetoId, licencaUsuario, { trocar } = {}) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  if (!g.envioObraLink || trocar) {
    g.envioObraLink = crypto.randomBytes(18).toString('hex');
    galeria.salvarEstado(caminho, estado);
  }
  return g.envioObraLink;
}
function desativarLink(caminho, projetoId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  delete g.envioObraLink;
  galeria.salvarEstado(caminho, estado);
}
// -> { projetoId, licencaUsuario, nomeProjeto } | null
function resolverLink(caminho, linkToken) {
  if (typeof linkToken !== 'string' || !/^[0-9a-f]{36}$/.test(linkToken)) return null;
  const g = galeria.lerEstado(caminho).galerias.find((x) => x.envioObraLink === linkToken);
  return g ? { projetoId: g.projetoId, licencaUsuario: g.licencaUsuario, nomeProjeto: g.nomeProjeto } : null;
}

// ---------- lado do celular ----------
function criarEnvio(caminho, projetoId, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const chave = chaveDoAparelho(entrada.chave);
  const repetido = chave && g.enviosObra.find((e) => e.chave === chave);
  if (repetido) return resumoDoEnvio(repetido);
  if (g.enviosObra.filter((e) => e.estado !== 'baixado').length >= LIMITE_ENVIOS_PENDENTES_POR_PROJETO) {
    throw new ErroEnvio('Há envios demais esperando um computador neste projeto. Abra o RENDERIA no escritório para receber os anteriores.', 429);
  }
  const titulo = texto(entrada.titulo, 120, 'Nome do registro');
  if (!titulo) throw new ErroEnvio('Dê um nome ao registro (ex.: Visita de obra).');
  const envio = {
    id: novoId('env_'), chave, titulo, data: dataValida(entrada.data),
    pavimento: texto(entrada.pavimento, 60, 'Pavimento'), observacao: texto(entrada.observacao, 500, 'Observação'),
    origem: entrada.origem === 'dashboard' ? 'dashboard' : 'link',
    estado: 'enviando', fotos: [], criadoEm: agoraIso(agora), atualizadoEm: agoraIso(agora)
  };
  g.enviosObra.push(envio);
  galeria.salvarEstado(caminho, estado);
  return resumoDoEnvio(envio);
}

const bytesPendentesDaConta = (estado, licencaUsuario) => estado.galerias.filter((g) => g.licencaUsuario === licencaUsuario)
  .reduce((soma, g) => soma + enviosDe(g).reduce((s, e) => s + e.fotos.reduce((t, f) => t + (f.bytes || 0), 0), 0), 0);

function exigirAberto(envio, agora) {
  if (envio.estado === 'baixado') throw new ErroEnvio('Este registro já foi recebido pelo escritório. Para mandar mais fotos, crie um registro novo.', 409);
  if (envio.estado !== 'enviando' || reservaValida(envio, agora)) throw new ErroEnvio('Este registro já foi concluído. Para mandar mais fotos, crie um registro novo.', 409);
}

// Confere TUDO antes de o servidor gravar o arquivo. -> { jaExiste } (a mesma foto já chegou) | { fotoId, r2Key }
function conferirPodeReceberFoto(caminho, projetoId, envioId, { chave, bytes }, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  const k = chaveDoAparelho(chave);
  if (k && envio.fotos.some((f) => f.chave === k)) return { jaExiste: true, envio: resumoDoEnvio(envio) };
  exigirAberto(envio, agora);
  if (envio.fotos.length >= LIMITE_FOTOS_POR_ENVIO) throw new ErroEnvio(`Cada registro aceita até ${LIMITE_FOTOS_POR_ENVIO} fotos. Crie outro para as que faltam.`);
  if (!bytes) throw new ErroEnvio('A foto chegou vazia.');
  if (bytes > LIMITE_BYTES_FOTO) throw new ErroEnvio('Essa foto ficou grande demais.', 413);
  if (bytesPendentesDaConta(estado, licencaUsuario) + bytes > LIMITE_BYTES_PENDENTES_POR_CONTA) {
    throw new ErroEnvio('O espaço de espera na nuvem está cheio. Abra o RENDERIA no escritório para receber as fotos já enviadas.', 429);
  }
  const fotoId = novoId('ft_');
  return { fotoId, r2Key: `envios-obra/${envio.id}/${fotoId}.jpg` };
}

// Depois de o arquivo estar gravado. -> { descartar: true } quando o arquivo recém-gravado sobrou (repetido ou envio fechado)
function registrarFoto(caminho, projetoId, envioId, { fotoId, r2Key, chave, nome, bytes, sha1 }, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  const k = chaveDoAparelho(chave);
  if (k && envio.fotos.some((f) => f.chave === k)) return { descartar: true, envio: resumoDoEnvio(envio) };
  exigirAberto(envio, agora);
  if (envio.fotos.length >= LIMITE_FOTOS_POR_ENVIO) throw new ErroEnvio(`Cada registro aceita até ${LIMITE_FOTOS_POR_ENVIO} fotos.`);
  envio.fotos.push({ id: fotoId, r2Key, chave: k, nome: texto(String(nome || '').slice(-120), 120, 'Nome do arquivo') || 'foto.jpg', bytes, sha1 });
  envio.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return { descartar: false, envio: resumoDoEnvio(envio) };
}

function concluirEnvio(caminho, projetoId, envioId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  if (envio.estado === 'enviando') {
    if (!envio.fotos.length) throw new ErroEnvio('Nenhuma foto chegou ainda.');
    envio.estado = 'pronto';
    envio.atualizadoEm = agoraIso(agora);
    galeria.salvarEstado(caminho, estado);
  }
  return resumoDoEnvio(envio); // repetir "concluir" não muda nada
}

// Os envios do projeto, pra tela de envio mostrar o que está esperando e o que já chegou.
function listarDoProjeto(caminho, projetoId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return g.enviosObra.map(resumoDoEnvio).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

// ---------- lado do computador (app) ----------
// Tudo o que a CONTA tem esperando um computador. As chaves vêm junto (o server.js troca por endereços temporários).
function pendentesDaConta(caminho, licencaUsuario, computadorId, agora = Date.now()) {
  const saida = [];
  galeria.lerEstado(caminho).galerias.filter((g) => g.licencaUsuario === licencaUsuario).forEach((g) => {
    enviosDe(g).filter((e) => prontoParaBaixar(e, agora)).forEach((e) => {
      const deOutro = reservaValida(e, agora) && e.reserva.computador !== computadorId;
      saida.push({
        projetoId: g.projetoId, nomeProjeto: g.nomeProjeto, ...resumoDoEnvio(e), incompleto: e.estado === 'enviando',
        reservadoPor: deOutro ? e.reserva.nome : null, fotos: e.fotos.map((f) => ({ id: f.id, nome: f.nome, bytes: f.bytes, sha1: f.sha1, r2Key: f.r2Key }))
      });
    });
  });
  return saida.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
}

// Pega (ou renova) a vez de baixar. Outro computador com a reserva em dia = 409.
function reservar(caminho, projetoId, envioId, { computador, nome }, licencaUsuario, agora = Date.now()) {
  const id = chaveDoAparelho(computador);
  if (!id) throw new ErroEnvio('Computador não identificado.');
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  if (envio.estado === 'baixado') throw new ErroEnvio('Esse envio já foi baixado por outro computador.', 409);
  if (!prontoParaBaixar(envio, agora)) throw new ErroEnvio('Esse envio ainda está sendo feito pelo celular.', 409);
  if (reservaValida(envio, agora) && envio.reserva.computador !== id) throw new ErroEnvio(`Outro computador está baixando esse envio (${envio.reserva.nome}).`, 409);
  envio.estado = 'pronto'; // um incompleto liberado não recebe mais fotos enquanto é baixado
  envio.reserva = { computador: id, nome: texto(String(nome || '').slice(0, 80), 80, 'Nome do computador') || 'outro computador', ate: agoraIso(agora + MINUTOS_DE_RESERVA * 60000) };
  galeria.salvarEstado(caminho, estado);
  return { ate: envio.reserva.ate, fotos: envio.fotos.map((f) => f.id) };
}

// O computador baixou e conferiu TODAS as fotos: cria o registro na aba Fotos (sem link) e começa a contar o prazo de 1 dia.
function confirmar(caminho, projetoId, envioId, { computador, pastaRegistro, fotos }, licencaUsuario, agora = Date.now()) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  if (envio.estado === 'baixado') {
    if (envio.baixadoPor === computador) return { docId: envio.docId, repetido: true }; // a resposta anterior se perdeu
    throw new ErroEnvio('Esse envio já foi baixado por outro computador.', 409);
  }
  if (!envio.reserva || envio.reserva.computador !== computador) throw new ErroEnvio('Este computador não está com a vez de baixar esse envio.', 409);
  const recebidas = new Set(Array.isArray(fotos) ? fotos : []);
  if (envio.fotos.some((f) => !recebidas.has(f.id))) throw new ErroEnvio('Faltam fotos na confirmação: nada será apagado da nuvem.', 409);
  if (!pastaRegistro) throw new ErroEnvio('Informe a pasta onde as fotos foram gravadas.');

  const jaCriado = ((g.hub && g.hub.documentos) || []).find((d) => d.envioId === envio.id);
  const docId = jaCriado ? jaCriado.id : hubLib.adicionarDocumento(caminho, projetoId, {
    secao: 'visitas', titulo: envio.titulo, url: '', data: envio.data, pavimento: envio.pavimento, observacao: envio.observacao, pastaRegistro
  }, licencaUsuario).documento.id;

  // adicionarDocumento gravou o estado: relê antes de marcar o envio (tudo síncrono, sem brecha pra outro pedido no meio)
  const novo = abrirEstado(caminho, projetoId, licencaUsuario);
  const atual = acharEnvio(novo.g, envioId);
  const doc = novo.g.hub.documentos.find((d) => d.id === docId);
  if (doc) doc.envioId = envio.id;
  Object.assign(atual, { estado: 'baixado', baixadoEm: agoraIso(agora), baixadoPor: computador, nomeComputador: atual.reserva.nome, docId, nFotos: atual.fotos.length });
  delete atual.reserva;
  galeria.salvarEstado(caminho, novo.estado);
  return { docId, repetido: false };
}

// ---------- limpeza ----------
// Só entram: o que foi CONFIRMADO há mais de 1 dia, e registro vazio abandonado (sem nenhuma foto: não há o que perder).
function listarParaApagar(caminho, agora = Date.now()) {
  const saida = [];
  galeria.lerEstado(caminho).galerias.forEach((g) => enviosDe(g).forEach((e) => {
    const vencido = e.estado === 'baixado' && agora - Date.parse(e.baixadoEm) > DIAS_ATE_APAGAR * 24 * HORA;
    const vazio = e.estado === 'enviando' && !e.fotos.length && agora - Date.parse(e.atualizadoEm) > HORAS_PARA_DESCARTAR_VAZIO * HORA;
    if (vencido || vazio) saida.push({ projetoId: g.projetoId, envioId: e.id, chaves: e.fotos.map((f) => f.r2Key) });
  }));
  return saida;
}
function removerEnvio(caminho, projetoId, envioId) {
  const estado = galeria.lerEstado(caminho);
  const g = estado.galerias.find((x) => x.projetoId === projetoId);
  if (!g) return;
  g.enviosObra = enviosDe(g).filter((e) => e.id !== envioId);
  galeria.salvarEstado(caminho, estado);
}
// `excluirArquivo` vem de quem chama. Só tira do cadastro depois que TODOS os arquivos saíram do armazenamento.
async function limpar(caminho, excluirArquivo, agora = Date.now()) {
  let removidos = 0;
  for (const item of listarParaApagar(caminho, agora)) {
    try {
      for (const chave of item.chaves) await excluirArquivo(chave);
      removerEnvio(caminho, item.projetoId, item.envioId);
      removidos++;
    } catch (e) { console.error(`Limpeza do envio ${item.envioId} fica para depois: ${e.message}`); }
  }
  return removidos;
}

// Quem está na tela de envio desistiu de um registro que ainda não concluiu. -> chaves a apagar
function cancelarEnvio(caminho, projetoId, envioId, licencaUsuario, agora = Date.now()) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const envio = acharEnvio(g, envioId);
  exigirAberto(envio, agora);
  return envio.fotos.map((f) => f.r2Key);
}

module.exports = {
  ErroEnvio, LIMITE_BYTES_FOTO, LIMITE_FOTOS_POR_ENVIO, LIMITE_ENVIOS_PENDENTES_POR_PROJETO, LIMITE_BYTES_PENDENTES_POR_CONTA,
  HORAS_PARA_LIBERAR_INCOMPLETO, HORAS_PARA_DESCARTAR_VAZIO, MINUTOS_DE_RESERVA, DIAS_ATE_APAGAR,
  lerLink, criarLink, desativarLink, resolverLink,
  criarEnvio, conferirPodeReceberFoto, registrarFoto, concluirEnvio, cancelarEnvio, listarDoProjeto,
  prontoParaBaixar, pendentesDaConta, reservar, confirmar, listarParaApagar, removerEnvio, limpar
};
