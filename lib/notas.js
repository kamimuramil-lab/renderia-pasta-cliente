// lib/notas.js
// NOTAS DO PROJETO (dez/2026): post-its do escritório, abertos pelo botão flutuante da Pasta do Cliente no app.
// Cada nota = título + data + anotações (checklist) e cada anotação tem um status: em aberto, em andamento ou concluída.
// Só o escritório vê: nada daqui sai na página do cliente (o server.js tira `notas` da resposta da galeria).
// Guardadas em `g.notas`. Salvar manda a lista INTEIRA (salvamento automático da tela; o último a gravar vale, como no Briefing).
const crypto = require('crypto');
const galeria = require('./galeria');

const LIMITE_NOTAS = 100;
const LIMITE_ITENS = 80;
const LIMITE_TITULO = 120;
const LIMITE_TEXTO = 2000;
const STATUS = ['aberto', 'andamento', 'concluido'];
const CORES = ['', 'amarelo', 'azul', 'verde', 'rosa', 'cinza'];

class ErroNotas extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}
const novoId = (prefixo) => prefixo + crypto.randomBytes(6).toString('hex');
const idValido = (v) => typeof v === 'string' && /^[\w.-]{2,80}$/.test(v);

function texto(valor, limite, nome, umaLinha) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroNotas(`${nome} inválido.`);
  let limpo = valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (umaLinha) limpo = limpo.replace(/\n+/g, ' ');
  if (limpo.length > limite) throw new ErroNotas(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}
const dataValida = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));
const isoValido = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

function abrir(caminho, projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (!Array.isArray(g.notas)) g.notas = [];
  return { estado, g };
}

function ler(caminho, projetoId, licencaUsuario) {
  return abrir(caminho, projetoId, licencaUsuario).g.notas;
}

function validar(notas, agora) {
  if (!Array.isArray(notas)) throw new ErroNotas('Lista de notas inválida.');
  if (notas.length > LIMITE_NOTAS) throw new ErroNotas(`No máximo ${LIMITE_NOTAS} notas por projeto.`);
  const quando = new Date(agora).toISOString();
  const idsN = new Set();
  return notas.map((n) => {
    if (!n || typeof n !== 'object') throw new ErroNotas('Nota inválida.');
    const id = idValido(n.id) && !idsN.has(n.id) ? n.id : novoId('nt_');
    idsN.add(id);
    if (!Array.isArray(n.itens || [])) throw new ErroNotas('Anotações inválidas.');
    if ((n.itens || []).length > LIMITE_ITENS) throw new ErroNotas(`No máximo ${LIMITE_ITENS} anotações por nota.`);
    const idsI = new Set();
    const itens = (n.itens || []).map((i) => {
      if (!i || typeof i !== 'object') throw new ErroNotas('Anotação inválida.');
      const iid = idValido(i.id) && !idsI.has(i.id) ? i.id : novoId('ni_');
      idsI.add(iid);
      return { id: iid, texto: texto(i.texto, LIMITE_TEXTO, 'Anotação'), status: STATUS.includes(i.status) ? i.status : 'aberto' };
    });
    return {
      id,
      titulo: texto(n.titulo, LIMITE_TITULO, 'Título', true),
      data: dataValida(n.data) ? n.data : quando.slice(0, 10),
      cor: CORES.includes(n.cor) ? n.cor : '',
      // aba da Pasta do Cliente onde a nota foi criada ('' = nota antiga, sem aba: aparece em todas)
      aba: typeof n.aba === 'string' && /^[a-z0-9-]{1,30}$/.test(n.aba) ? n.aba : '',
      itens,
      criadaEm: isoValido(n.criadaEm) ? n.criadaEm : quando,
      atualizadaEm: isoValido(n.atualizadaEm) ? n.atualizadaEm : quando
    };
  });
}

function salvar(caminho, projetoId, licencaUsuario, notas, agora = new Date()) {
  const { estado, g } = abrir(caminho, projetoId, licencaUsuario);
  g.notas = validar(notas, agora);
  galeria.salvarEstado(caminho, estado);
  return { notas: g.notas, salvoEm: new Date(agora).toISOString() };
}

module.exports = { ler, salvar, validar, ErroNotas, STATUS, LIMITES: { notas: LIMITE_NOTAS, itens: LIMITE_ITENS, titulo: LIMITE_TITULO, texto: LIMITE_TEXTO } };
