// lib/notas.js
// NOTAS DO PROJETO (dez/2026): post-its do escritório, abertos pelo botão flutuante da Pasta do Cliente no app.
// Cada nota = título + texto livre + prazo + anotações (checklist) e cada anotação tem um status: em aberto, em andamento ou concluída.
// `feita` conclui a nota inteira (nota só de texto não tem checklist para concluir). Prazo vencido sem concluir = atrasada.
// `fotos` = chaves das fotos da nota (lib/notas-fotos.js); o campo só existe na nota que tem foto.
// Campo novo (texto, prazo, feita, fotos) que o aparelho NÃO mandou (programa antigo) continua como estava: salvar nunca apaga por desconhecer.
// Só o escritório vê: nada daqui sai na página do cliente (o server.js tira `notas` da resposta da galeria).
// `autor` = { id, nome } de quem criou, carimbado AQUI (o que o aparelho mandar é ignorado). Só o admin e o autor apagam (ver podeApagar);
// todo mundo continua podendo ler, mudar e concluir.
// Guardadas em `g.notas`. Cada nota tem `rev` (número que o SERVIDOR aumenta a cada mudança) e `atualizadaEm` (hora do servidor).
// Salvar (dez/2026): o app novo e a tela de notas do dashboard mandam `mesclar:true` e o servidor JUNTA nota por nota, para o
// celular e o computador poderem mexer ao mesmo tempo sem um apagar o que o outro fez:
//   - nota marcada `editada` pelo aparelho = vale a versão dele; não marcada = fica a do servidor (o aparelho podia estar desatualizado);
//   - nota que só existe no servidor (criada em outro aparelho) fica, a não ser que o aparelho a tenha EXCLUÍDO (`removidas`
//     com a rev que ele conhecia) e ninguém a tenha mudado depois disso;
//   - nota que o aparelho tem, que já foi salva e sumiu do servidor = foi excluída em outro lugar: some, a não ser que ele a tenha editado.
// Sem `mesclar` (programa antigo) a lista enviada SUBSTITUI a do servidor, como antes.
const crypto = require('crypto');
const galeria = require('./galeria');
const notasFotos = require('./notas-fotos');

const LIMITE_NOTAS = 100;
const LIMITE_ITENS = 80;
const LIMITE_TITULO = 120;
const LIMITE_TEXTO = 2000;
const LIMITE_TEXTO_LIVRE = 8000;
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

const revDe = (n) => (Number.isInteger(n && n.rev) && n.rev > 0 ? n.rev : 1); // nota de antes deste campo = rev 1
function ler(caminho, projetoId, licencaUsuario) {
  return abrir(caminho, projetoId, licencaUsuario).g.notas.map((n) => Object.assign({}, n, { rev: revDe(n) }));
}
// só o que a pessoa vê/edita (hora e rev não contam)
const conteudo = (n) => JSON.stringify([n.titulo, n.data, n.cor, n.aba, n.texto || '', n.prazo || '', !!n.feita, (n.itens || []).map((i) => [i.id, i.texto, i.status]), n.fotos || []]);

function validar(notas, agora, conta) {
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
    const fotos = notasFotos.daNota(n.fotos, conta);
    if (!fotos) throw new ErroNotas(`Foto inválida (no máximo ${notasFotos.POR_NOTA} por nota).`);
    return {
      ...(fotos.length ? { fotos } : {}),
      id,
      titulo: texto(n.titulo, LIMITE_TITULO, 'Título', true),
      data: dataValida(n.data) ? n.data : quando.slice(0, 10),
      cor: CORES.includes(n.cor) ? n.cor : '',
      // aba da Pasta do Cliente onde a nota foi criada ('' = nota antiga, sem aba: aparece em todas)
      aba: typeof n.aba === 'string' && /^[a-z0-9-]{1,30}$/.test(n.aba) ? n.aba : '',
      itens,
      texto: texto(n.texto, LIMITE_TEXTO_LIVRE, 'Texto da nota'),
      prazo: dataValida(n.prazo) ? n.prazo : '',
      feita: n.feita === true,
      criadaEm: isoValido(n.criadaEm) ? n.criadaEm : quando,
      atualizadaEm: isoValido(n.atualizadaEm) ? n.atualizadaEm : quando
    };
  });
}

// quem = { livre } (conta sem equipe, ou dashboard com a senha mestra) | { id, nome, admin } | { antigo } (programa que ainda não diz quem é)
function podeApagar(nota, quem) {
  if (!quem || quem.livre || quem.admin) return true;
  if (quem.antigo) return !nota.autor; // o programa antigo continua apagando as notas antigas, mas não as que têm dono
  return !!(nota.autor && nota.autor.id && nota.autor.id === quem.id);
}
// quem é o autor de uma nota que está nascendo. `veioDe` = ela só mudou de projeto: o dono e a data continuam os da original
function nascer(n, bruta, estado, licencaUsuario, quem) {
  const de = bruta && bruta.veioDe;
  const origem = de && estado.galerias.find((g) => g.projetoId === de.projetoId && g.licencaUsuario === licencaUsuario);
  const antes = origem && (origem.notas || []).find((x) => x.id === de.id);
  if (antes) { n.criadaEm = antes.criadaEm || n.criadaEm; if (antes.autor) n.autor = antes.autor; return n; }
  if (quem && quem.id) n.autor = { id: quem.id, nome: String(quem.nome || '').slice(0, 80) };
  else if (quem && quem.celular) n.autor = { id: '', nome: 'Celular' };
  return n;
}

function salvar(caminho, projetoId, licencaUsuario, notas, agora = new Date(), opcoes = {}) {
  const { estado, g } = abrir(caminho, projetoId, licencaUsuario);
  const quando = new Date(agora).toISOString();
  const recebidas = validar(notas, agora, licencaUsuario);
  const brutas = Array.isArray(notas) ? notas : [];
  const atuais = new Map(g.notas.map((n) => [n.id, n]));
  const quem = opcoes.quem;
  recebidas.forEach((n, i) => {
    const s = atuais.get(n.id);
    if (!s) return nascer(n, brutas[i], estado, licencaUsuario, quem);
    if (s.autor) n.autor = s.autor;
    if (brutas[i].texto === undefined) n.texto = s.texto || '';
    if (brutas[i].prazo === undefined) n.prazo = s.prazo || '';
    if (brutas[i].feita === undefined) n.feita = !!s.feita;
    if (brutas[i].fotos === undefined && Array.isArray(s.fotos) && s.fotos.length) n.fotos = s.fotos;
  });
  const mudou = (nova, antiga) => Object.assign(nova, { criadaEm: antiga ? antiga.criadaEm : nova.criadaEm, rev: antiga ? revDe(antiga) + 1 : 1, atualizadaEm: quando });
  let resultado;
  if (!opcoes.mesclar) {
    // programa antigo: a lista enviada vale inteira; só a rev/hora da nota que mudou de verdade anda
    resultado = recebidas.map((n) => { const s = atuais.get(n.id); return s && conteudo(s) === conteudo(n) ? s : mudou(n, s); });
    const enviadas = new Set(recebidas.map((n) => n.id));
    resultado = g.notas.filter((s) => !enviadas.has(s.id) && !podeApagar(s, quem)).concat(resultado);
  } else {
    const removidas = new Map();
    (Array.isArray(opcoes.removidas) ? opcoes.removidas : []).slice(0, 500).forEach((r) => {
      if (r && idValido(r.id)) removidas.set(r.id, Number.isInteger(r.rev) ? r.rev : 0);
    });
    const usadas = new Set();
    const doAparelho = [];
    recebidas.forEach((n, i) => {
      const bruta = brutas[i] || {};
      const editada = bruta.editada === true;
      const s = atuais.get(n.id);
      if (s) {
        usadas.add(n.id);
        doAparelho.push(editada && conteudo(s) !== conteudo(n) ? mudou(n, s) : s);
      } else if (editada || !Number.isInteger(bruta.rev)) {
        doAparelho.push(mudou(n, null)); // nota nova (ou editada aqui depois de ser excluída em outro lugar: volta)
      } // já salva antes, não mexida aqui e excluída em outro lugar: fica excluída
    });
    // notas que só o servidor tem: criadas em outro aparelho (ficam, em cima) ou excluídas por este (saem, se ninguém mexeu depois)
    const deOutros = g.notas.filter((s) => !usadas.has(s.id) && !(removidas.has(s.id) && removidas.get(s.id) >= revDe(s) && podeApagar(s, quem)));
    resultado = deOutros.concat(doAparelho);
  }
  if (resultado.length > LIMITE_NOTAS) throw new ErroNotas(`No máximo ${LIMITE_NOTAS} notas por projeto.`);
  g.notas = resultado.map((n) => Object.assign({}, n, { rev: revDe(n) }));
  galeria.salvarEstado(caminho, estado);
  return { notas: g.notas, salvoEm: quando, mesclado: !!opcoes.mesclar };
}

module.exports = { ler, salvar, validar, podeApagar, ErroNotas, STATUS, LIMITES: { notas: LIMITE_NOTAS, itens: LIMITE_ITENS, titulo: LIMITE_TITULO, texto: LIMITE_TEXTO } };
