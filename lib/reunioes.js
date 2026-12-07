// lib/reunioes.js
// Atas das reuniões de apresentação (lousa do modo escritório): data, o que foi apresentado, anotações e os "prints" das páginas rabiscadas.
// É controle INTERNO do escritório: o cliente final nunca recebe (o servidor tira `reunioes` das respostas dele). Os prints ficam no armazenamento
// (R2) em `reunioes/<projeto>/<reuniao>/print-N.jpg`; aqui só se guarda a chave. Camada de dados pura (sem rede), no mesmo padrão do hub.js.
const crypto = require('crypto');
const galeria = require('./galeria');

const LIMITE_REUNIOES = 300;
const LIMITE_PRINTS = 40;
const LIMITE_NOTAS = 20000;

function texto(valor, max, campo, obrigatorio) {
  if (valor === undefined || valor === null) valor = '';
  if (typeof valor !== 'string') throw new Error(campo + ' inválido.');
  const t = valor.replace(/\r\n/g, '\n').trim();
  if (obrigatorio && !t) throw new Error(campo + ' é obrigatório.');
  if (t.length > max) throw new Error(`${campo} passa de ${max} caracteres.`);
  return t;
}
function dataIso(valor, campo) {
  if (valor === undefined || valor === null || valor === '') return null;
  const d = new Date(valor);
  if (typeof valor !== 'string' || Number.isNaN(d.getTime())) throw new Error(campo + ' inválida.');
  return d.toISOString();
}

// Valida os dados da ata ANTES de gravar qualquer arquivo. -> dados limpos (sem os prints, que o servidor trata à parte).
function validarDados(entrada) {
  const e = entrada || {};
  const prints = e.prints === undefined ? [] : e.prints;
  if (!Array.isArray(prints)) throw new Error('Prints inválidos.');
  if (prints.length > LIMITE_PRINTS) throw new Error(`No máximo ${LIMITE_PRINTS} prints por reunião.`);
  return {
    titulo: texto(e.titulo, 160, 'Título', true),
    apresentado: texto(e.apresentado, 300, 'O que foi apresentado'),
    notas: texto(e.notas, LIMITE_NOTAS, 'Anotações'),
    iniciouEm: dataIso(e.iniciouEm, 'Data de início'),
    encerrouEm: dataIso(e.encerrouEm, 'Data de término'),
    rotulosDosPrints: prints.map((p) => texto(p && p.rotulo, 160, 'Rótulo do print'))
  };
}

function nova(g, dados, prints) {
  const id = 'reu_' + crypto.randomBytes(6).toString('hex');
  return { id, titulo: dados.titulo, apresentado: dados.apresentado, notas: dados.notas, iniciouEm: dados.iniciouEm, encerrouEm: dados.encerrouEm || new Date().toISOString(), criadaEm: new Date().toISOString(), prints };
}

// Registra a ata na galeria (achada pelo link do cliente em modo escritório). `prints`: [{ rotulo, r2Key }] já gravados no armazenamento.
function adicionar(caminho, linkToken, dados, prints) {
  const estado = galeria.lerEstado(caminho);
  const g = estado.galerias.find((x) => x.linkToken === linkToken);
  if (!g) throw new Error('Link não encontrado.');
  if (!Array.isArray(g.reunioes)) g.reunioes = [];
  if (g.reunioes.length >= LIMITE_REUNIOES) throw new Error(`Limite de ${LIMITE_REUNIOES} reuniões por projeto atingido.`);
  const r = nova(g, dados, prints);
  g.reunioes.push(r);
  salvar(caminho, estado);
  return { reuniao: r, projetoId: g.projetoId };
}
function salvar(caminho, estado) { galeria.salvarEstado(caminho, estado); }

// Reunião presencial, escrita à mão (sem lousa): cria (sem id) ou corrige data, título e anotações de qualquer ata do projeto.
function salvarManual(caminho, projetoId, licencaUsuario, reuniaoId, entrada) {
  const e = entrada || {};
  const dia = String(e.data || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(new Date(dia).getTime())) throw new Error('Data inválida.');
  const titulo = texto(e.titulo, 160, 'Título', true);
  const notas = texto(e.notas, LIMITE_NOTAS, 'Anotações');
  const quando = dia + 'T15:00:00.000Z'; // meio-dia no Brasil: a data nunca "vira" por causa do fuso
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (!Array.isArray(g.reunioes)) g.reunioes = [];
  let r;
  if (reuniaoId) {
    r = g.reunioes.find((x) => x.id === reuniaoId);
    if (!r) throw new Error('Reunião não encontrada.');
    // na ata da lousa o horário é o real; só muda se a pessoa mudar o DIA
    const mudouDia = dataIsoNoBrasil(r.encerrouEm || r.criadaEm) !== dia;
    Object.assign(r, { titulo, notas }, mudouDia ? { encerrouEm: quando, iniciouEm: null } : {});
    if (r.presencial) r.apresentado = '';
  } else {
    if (g.reunioes.length >= LIMITE_REUNIOES) throw new Error(`Limite de ${LIMITE_REUNIOES} reuniões por projeto atingido.`);
    r = Object.assign(nova(g, { titulo, notas, apresentado: '', iniciouEm: null, encerrouEm: quando }, []), { presencial: true });
    g.reunioes.push(r);
  }
  salvar(caminho, estado);
  return r;
}
const dataIsoNoBrasil = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));

function listar(caminho, projetoId, licencaUsuario) {
  const g = galeria.exigirGaleriaDaLicenca(galeria.lerEstado(caminho), projetoId, licencaUsuario);
  return [...(g.reunioes || [])].sort((a, b) => String(b.encerrouEm).localeCompare(String(a.encerrouEm)));
}
// Remove a ata e devolve as chaves dos prints (o servidor apaga os arquivos).
function excluir(caminho, projetoId, reuniaoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  const r = (g.reunioes || []).find((x) => x.id === reuniaoId);
  if (!r) throw new Error('Reunião não encontrada.');
  g.reunioes = g.reunioes.filter((x) => x !== r);
  salvar(caminho, estado);
  return (r.prints || []).map((p) => p.r2Key).filter(Boolean);
}

// O servidor roda em UTC: sem o fuso, uma reunião à noite sairia com a data do dia seguinte.
const FUSO = 'America/Sao_Paulo';
const dataNoBrasil = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

// Mensagem pronta pra colar no WhatsApp (sem imagens; as imagens ficam na ata). É a MESMA que a lousa copia ao salvar:
// ver public/assets/js/apresentar.js `textoDaAta` (um teste confere que são iguais).
function textoParaCopiar(r, nomeProjeto) {
  const projeto = String(nomeProjeto || String(r.titulo || '').replace(/^Reunião - /, '')).trim();
  const anotacoes = String(r.notas || '').trim();
  const sobre = `sobre o projeto *${projeto}*, no dia *${dataNoBrasil(new Date(r.encerrouEm || r.criadaEm))}*.`;
  const linhas = ['Olá! Tudo bem? 😊', '', (anotacoes ? 'Segue o resumo da nossa reunião ' : 'Registramos aqui a nossa reunião ') + sobre];
  if (anotacoes) linhas.push('', '*O que conversamos:*', anotacoes);
  linhas.push('', 'Se faltou algum ponto ou ficou alguma dúvida, é só nos avisar. Obrigado!');
  return linhas.join('\n');
}

module.exports = { validarDados, salvarManual, adicionar, listar, excluir, textoParaCopiar, LIMITE_PRINTS, LIMITE_NOTAS, LIMITE_REUNIOES };
