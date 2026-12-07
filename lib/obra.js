// lib/obra.js
// OBRA (dez/2026, plano Black): o ENGENHEIRO abre um link do projeto (sem senha, um por projeto) e tem um painel só dele com:
//   - RELATÓRIOS DE VISITA: cada visita = um relatório NUMERADO (001, 002...) com data, hora, condição do tempo e NOTAS (texto + as fotos
//     logo depois dele, na ordem em que foram feitas). Nada é obrigatório: só fotos também vale. "Enviar" marca como enviado; dá pra
//     corrigir depois (fica "corrigido em").
//   - LISTA DE CONTROLE: itens com título, status, prazo, texto, checklist, fotos (a 1ª é a capa) e comentários com data (sem autor).
//     É SEPARADA das Notas do projeto (lib/notas.js): uma não mexe na outra.
//   - LIXEIRA: o que é excluído (relatório, item, foto) vai para a lixeira por 30 dias; só o escritório vê, restaura ou esvazia.
// Só o escritório vê: nada daqui sai na página do cliente (o server.js tira os campos obra* da resposta).
// As fotos ficam no armazenamento enquanto o relatório/item existir (ou estiver na lixeira).
// Regra que não pode quebrar: SALVAR nunca apaga foto. Foto só sai por pedido explícito (vai para a lixeira) ou ao esvaziar a lixeira.
//
// Camada de dados pura (arquivo de estado; sem rede nem armazenamento), testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');

const LIMITE_BYTES_FOTO = 3 * 1024 * 1024;
const LIMITE_FOTOS_POR_RELATORIO = 200;
const LIMITE_RELATORIOS = 1000;
const LIMITE_BLOCOS = 600;
const LIMITE_TEXTO = 20000;
const LIMITE_BYTES_POR_PROJETO = 2 * 1024 * 1024 * 1024;
const LIMITE_ITENS_CONTROLE = 500;
const LIMITE_FOTOS_POR_ITEM = 30;
const LIMITE_CHECKLIST = 100;
const LIMITE_COMENTARIOS = 300;
const LIMITE_COMENTARIO = 4000;
const LIMITE_LEGENDA = 300;
const LIMITE_LIXEIRA = 1000;
const DIAS_LIXEIRA = 30;
const STATUS = ['aberto', 'andamento', 'aguardando', 'concluida'];
const CLIMAS = ['', 'sol', 'nublado', 'chuva'];

const novoId = (prefixo) => prefixo + crypto.randomBytes(9).toString('hex');
const agoraIso = (agora) => new Date(agora).toISOString();
const hojeSP = (agora = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agora));

class ErroObra extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}

const idValido = (valor) => (typeof valor === 'string' && /^[\w.-]{8,80}$/.test(valor) ? valor : null);

function textoCurto(valor, limite, nome) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroObra(`${nome} inválido.`);
  const limpo = valor.replace(/[\u0000-\u001f]+/g, ' ').trim();
  if (limpo.length > limite) throw new ErroObra(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}
function textoLongo(valor, limite = LIMITE_TEXTO) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroObra('Texto inválido.');
  const limpo = valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (limpo.length > limite) throw new ErroObra(`O texto passa de ${limite} caracteres.`);
  return limpo;
}
function dataValida(valor, nome = 'Data') {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new ErroObra(`${nome} inválida.`);
  const d = new Date(valor + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor) throw new ErroObra(`${nome} inválida.`);
  return valor;
}
const prazoValido = (valor) => (valor === undefined || valor === null || valor === '' ? '' : dataValida(valor, 'Prazo'));
function horaValida(valor) {
  if (valor === undefined || valor === null || valor === '') return '';
  if (typeof valor !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) throw new ErroObra('Hora inválida.');
  return valor;
}
const climaValido = (valor) => (CLIMAS.includes(valor) ? valor : '');
const statusValido = (valor) => (STATUS.includes(valor) ? valor : 'aberto');

function abrirEstado(caminho, projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (!Array.isArray(g.obraRelatorios)) g.obraRelatorios = [];
  if (!Array.isArray(g.obraControle)) g.obraControle = [];
  if (!Array.isArray(g.obraLixeira)) g.obraLixeira = [];
  return { estado, g };
}
function acharRelatorio(g, id) {
  const r = g.obraRelatorios.find((x) => x.id === id);
  if (!r) throw new ErroObra('Esse relatório não existe mais (pode estar na lixeira).', 404);
  return r;
}
function acharItem(g, id) {
  const i = g.obraControle.find((x) => x.id === id);
  if (!i) throw new ErroObra('Esse item não existe mais (pode estar na lixeira).', 404);
  return i;
}

// ---------- o link do projeto (do engenheiro) ----------
function lerLink(caminho, projetoId, licencaUsuario) {
  return abrirEstado(caminho, projetoId, licencaUsuario).g.obraLink || null;
}
function criarLink(caminho, projetoId, licencaUsuario, { trocar } = {}) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  if (!g.obraLink || trocar) {
    g.obraLink = crypto.randomBytes(18).toString('hex');
    galeria.salvarEstado(caminho, estado);
  }
  return g.obraLink;
}
function desativarLink(caminho, projetoId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  delete g.obraLink;
  galeria.salvarEstado(caminho, estado);
}
function resolverLink(caminho, linkToken) {
  if (typeof linkToken !== 'string' || !/^[0-9a-f]{36}$/.test(linkToken)) return null;
  const g = galeria.lerEstado(caminho).galerias.find((x) => x.obraLink === linkToken);
  return g ? { projetoId: g.projetoId, licencaUsuario: g.licencaUsuario, nomeProjeto: g.nomeProjeto } : null;
}

// ---------- relatórios: o que sai ----------
function trechoDe(blocos) {
  const t = blocos.filter((b) => b.tipo === 'texto').map((b) => b.texto).join(' ').replace(/\s+/g, ' ').trim();
  return t.length > 140 ? t.slice(0, 140) + '…' : t;
}
const resumoRelatorio = (r) => ({
  id: r.id, numero: r.numero, data: r.data, hora: r.hora || '', clima: r.clima || '', enviado: !!r.enviado, enviadoEm: r.enviadoEm || null,
  corrigidoEm: r.corrigidoEm || null, nFotos: r.fotos.length, trecho: trechoDe(r.blocos), criadoEm: r.criadoEm, atualizadoEm: r.atualizadoEm
});
async function relatorioCompleto(r, urlDe) {
  const porId = new Map(r.fotos.map((f) => [f.id, f]));
  const blocos = [];
  for (const b of r.blocos) {
    if (b.tipo === 'texto') blocos.push({ id: b.id, tipo: 'texto', texto: b.texto });
    else {
      const f = porId.get(b.id);
      if (f) blocos.push({ id: b.id, tipo: 'foto', legenda: f.legenda || '', nome: f.nome, bytes: f.bytes, sha1: f.sha1, url: urlDe ? await urlDe(f.r2Key) : null });
    }
  }
  return { ...resumoRelatorio(r), blocos };
}
const ordemRelatorios = (a, b) => b.numero - a.numero;
function listarRelatorios(caminho, projetoId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return g.obraRelatorios.map(resumoRelatorio).sort(ordemRelatorios);
}
async function obterRelatorio(caminho, projetoId, id, licencaUsuario, urlDe) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return relatorioCompleto(acharRelatorio(g, id), urlDe);
}
async function relatoriosCompletos(caminho, projetoId, licencaUsuario, urlDe) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const saida = [];
  for (const r of [...g.obraRelatorios].sort(ordemRelatorios)) saida.push(await relatorioCompleto(r, urlDe));
  return saida;
}

// ---------- relatórios: criar e salvar ----------
// O número nunca se repete: nem relatório excluído (na lixeira ou já apagado) devolve o número dele.
function proximoNumero(g) {
  const naLixeira = g.obraLixeira.filter((x) => x.tipo === 'relatorio').map((x) => x.dados.numero || 0);
  const maior = Math.max(0, g.obraUltimoNumero || 0, ...g.obraRelatorios.map((r) => r.numero || 0), ...naLixeira);
  return maior + 1;
}
// `chave` é criada pelo aparelho: repetir o pedido (rede caiu depois de gravar) devolve o MESMO relatório.
function criarRelatorio(caminho, projetoId, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const chave = idValido(entrada.chave);
  const repetido = chave && g.obraRelatorios.find((r) => r.chave === chave);
  if (repetido) return resumoRelatorio(repetido);
  if (g.obraRelatorios.length >= LIMITE_RELATORIOS) throw new ErroObra(`Este projeto já tem ${LIMITE_RELATORIOS} relatórios.`, 429);
  const numero = proximoNumero(g);
  g.obraUltimoNumero = numero;
  const r = {
    id: novoId('or_'), chave, numero, data: dataValida(entrada.data, 'Data do relatório'), hora: horaValida(entrada.hora), clima: climaValido(entrada.clima),
    enviado: false, enviadoEm: null, corrigidoEm: null,
    blocos: [{ id: novoId('bl_'), tipo: 'texto', texto: '' }], fotos: [], criadoEm: agoraIso(agora), atualizadoEm: agoraIso(agora)
  };
  g.obraRelatorios.push(r);
  galeria.salvarEstado(caminho, estado);
  return resumoRelatorio(r);
}

// Legenda por foto: só muda a que veio no pedido (página antiga não manda e nada se perde).
function aplicarLegendas(fotos, mapa) {
  if (!mapa || typeof mapa !== 'object') return false;
  let mudou = false;
  for (const f of fotos) {
    if (!Object.prototype.hasOwnProperty.call(mapa, f.id)) continue;
    const nova = textoCurto(mapa[f.id], LIMITE_LEGENDA, 'Legenda da foto');
    if (nova !== (f.legenda || '')) { f.legenda = nova; mudou = true; }
  }
  return mudou;
}
// Os textos valem como vieram; as fotos só entram por aqui como referência (id) de foto que o servidor JÁ TEM.
// Foto que o servidor tem e a lista não cita volta no fim: salvar nunca apaga foto.
function blocosRecebidos(entradaBlocos, fotos) {
  if (!Array.isArray(entradaBlocos)) throw new ErroObra('Lista de notas inválida.');
  if (entradaBlocos.length > LIMITE_BLOCOS) throw new ErroObra(`Cada relatório aceita até ${LIMITE_BLOCOS} blocos.`);
  const fotosPorId = new Set(fotos.map((f) => f.id));
  const vistos = new Set();
  const novos = [];
  for (const b of entradaBlocos) {
    const id = idValido(b && b.id);
    if (!id || vistos.has(id)) continue;
    if (b.tipo === 'texto') { vistos.add(id); novos.push({ id, tipo: 'texto', texto: textoLongo(b.texto) }); }
    else if (b.tipo === 'foto' && fotosPorId.has(id)) { vistos.add(id); novos.push({ id, tipo: 'foto' }); }
  }
  fotos.forEach((f) => { if (!vistos.has(f.id)) { vistos.add(f.id); novos.push({ id: f.id, tipo: 'foto' }); } });
  if (!novos.length) novos.push({ id: novoId('bl_'), tipo: 'texto', texto: '' });
  return novos;
}
// `enviado: true` marca como enviado (uma vez). Mudar depois de enviado marca "corrigido em".
function salvarRelatorio(caminho, projetoId, id, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRelatorio(g, id);
  const data = entrada.data === undefined ? r.data : dataValida(entrada.data, 'Data do relatório');
  const hora = entrada.hora === undefined ? (r.hora || '') : horaValida(entrada.hora);
  const clima = entrada.clima === undefined ? (r.clima || '') : climaValido(entrada.clima);
  const blocos = entrada.blocos === undefined ? r.blocos : blocosRecebidos(entrada.blocos, r.fotos);
  const mudouLegenda = aplicarLegendas(r.fotos, Object.fromEntries((entrada.blocos || []).filter((b) => b && b.tipo === 'foto' && b.legenda !== undefined).map((b) => [b.id, b.legenda])));
  const conteudoMudou = mudouLegenda || data !== r.data || hora !== (r.hora || '') || clima !== (r.clima || '') || JSON.stringify(blocos) !== JSON.stringify(r.blocos);
  const enviarAgora = entrada.enviado === true && !r.enviado;
  if (conteudoMudou || enviarAgora) {
    if (conteudoMudou && r.enviado) r.corrigidoEm = agoraIso(agora);
    Object.assign(r, { data, hora, clima, blocos, atualizadoEm: agoraIso(agora) });
    if (enviarAgora) { r.enviado = true; r.enviadoEm = agoraIso(agora); }
    galeria.salvarEstado(caminho, estado);
  }
  return resumoRelatorio(r);
}

// ---------- espaço ----------
const somaFotos = (lista) => (lista || []).reduce((t, f) => t + (f.bytes || 0), 0);
function fotosDaLixeira(item) {
  if (item.tipo === 'foto') return [item.dados];
  return (item.dados && item.dados.fotos) || [];
}
const bytesDoProjeto = (g) => (g.obraRelatorios || []).reduce((s, r) => s + somaFotos(r.fotos), 0)
  + (g.obraControle || []).reduce((s, i) => s + somaFotos(i.fotos), 0)
  + (g.obraLixeira || []).reduce((s, x) => s + somaFotos(fotosDaLixeira(x)), 0);

function conferirFoto(g, fotos, limite, { fotoId, bytes }, mensagemLimite) {
  const id = idValido(fotoId);
  if (!id) throw new ErroObra('Foto sem identificador.');
  if (fotos.some((f) => f.id === id)) return { jaExiste: true };
  if (fotos.length >= limite) throw new ErroObra(mensagemLimite);
  if (!bytes) throw new ErroObra('A foto chegou vazia.');
  if (bytes > LIMITE_BYTES_FOTO) throw new ErroObra('Essa foto ficou grande demais.', 413);
  if (bytesDoProjeto(g) + bytes > LIMITE_BYTES_POR_PROJETO) throw new ErroObra('O espaço de fotos da obra deste projeto está cheio.', 429);
  return { id };
}
const fotoNova = ({ id, r2Key, nome, bytes, sha1 }, agora) => ({
  id, r2Key, nome: textoCurto(String(nome || '').slice(-120), 120, 'Nome do arquivo') || 'foto.jpg', bytes, sha1, criadaEm: agoraIso(agora)
});

// ---------- relatórios: fotos ----------
function conferirPodeReceberFotoRelatorio(caminho, projetoId, relatorioId, { fotoId, bytes }, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRelatorio(g, relatorioId);
  const ok = conferirFoto(g, r.fotos, LIMITE_FOTOS_POR_RELATORIO, { fotoId, bytes }, `Cada relatório aceita até ${LIMITE_FOTOS_POR_RELATORIO} fotos.`);
  if (ok.jaExiste) return ok;
  return { r2Key: `obra/${r.id}/${ok.id}.jpg` };
}
// A foto entra logo DEPOIS do bloco `apos` (ou no fim).
function registrarFotoRelatorio(caminho, projetoId, relatorioId, { fotoId, r2Key, nome, bytes, sha1, apos }, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRelatorio(g, relatorioId);
  const id = idValido(fotoId);
  if (!id) throw new ErroObra('Foto sem identificador.');
  if (r.fotos.some((f) => f.id === id)) return { descartar: true };
  if (r.fotos.length >= LIMITE_FOTOS_POR_RELATORIO) throw new ErroObra(`Cada relatório aceita até ${LIMITE_FOTOS_POR_RELATORIO} fotos.`);
  r.fotos.push(fotoNova({ id, r2Key, nome, bytes, sha1 }, agora));
  const pos = apos ? r.blocos.findIndex((b) => b.id === apos) : -1;
  const bloco = { id, tipo: 'foto' };
  if (pos >= 0) r.blocos.splice(pos + 1, 0, bloco); else r.blocos.push(bloco);
  if (r.enviado) r.corrigidoEm = agoraIso(agora);
  r.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return { descartar: false };
}

// ---------- lixeira ----------
function paraLixeira(g, tipo, dados, de, agora) {
  g.obraLixeira.push({ id: novoId('lx_'), tipo, dados, de: de || null, excluidoEm: agoraIso(agora) });
  // teto: sai o mais antigo (as fotos dele são apagadas na próxima limpeza, ver `limparVencidas`)
  while (g.obraLixeira.length > LIMITE_LIXEIRA) {
    const velho = g.obraLixeira.shift();
    g.obraLixeiraOrfas = [...(g.obraLixeiraOrfas || []), ...fotosDaLixeira(velho).map((f) => f.r2Key).filter(Boolean)];
  }
}
function removerFotoRelatorio(caminho, projetoId, relatorioId, fotoId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRelatorio(g, relatorioId);
  const foto = r.fotos.find((f) => f.id === fotoId);
  if (!foto) return false;
  const pos = r.blocos.findIndex((b) => b.id === fotoId);
  const apos = pos > 0 ? r.blocos[pos - 1].id : null;
  r.fotos = r.fotos.filter((f) => f.id !== fotoId);
  r.blocos = r.blocos.filter((b) => b.id !== fotoId);
  if (!r.blocos.length) r.blocos.push({ id: novoId('bl_'), tipo: 'texto', texto: '' });
  if (r.enviado) r.corrigidoEm = agoraIso(agora);
  r.atualizadoEm = agoraIso(agora);
  paraLixeira(g, 'foto', foto, { tipo: 'relatorio', id: r.id, numero: r.numero, apos }, agora);
  galeria.salvarEstado(caminho, estado);
  return true;
}
function excluirRelatorio(caminho, projetoId, relatorioId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRelatorio(g, relatorioId);
  g.obraRelatorios = g.obraRelatorios.filter((x) => x.id !== r.id);
  paraLixeira(g, 'relatorio', r, null, agora);
  galeria.salvarEstado(caminho, estado);
}

// ---------- lista de controle ----------
function checklistRecebida(lista) {
  if (!Array.isArray(lista)) throw new ErroObra('Checklist inválida.');
  if (lista.length > LIMITE_CHECKLIST) throw new ErroObra(`A checklist aceita até ${LIMITE_CHECKLIST} itens.`);
  const vistos = new Set();
  const saida = [];
  for (const c of lista) {
    const id = idValido(c && c.id);
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    saida.push({ id, texto: textoCurto(c.texto, 300, 'Item da checklist'), feito: c.feito === true });
  }
  return saida;
}
function situacaoDoItem(i, hoje) {
  return { atrasado: !!(i.prazo && i.status !== 'concluida' && i.prazo < hoje) };
}
async function itemCompleto(i, urlDe, hoje) {
  const fotos = [];
  for (const f of i.fotos) fotos.push({ id: f.id, legenda: f.legenda || '', nome: f.nome, bytes: f.bytes, sha1: f.sha1, url: urlDe ? await urlDe(f.r2Key) : null });
  return {
    id: i.id, titulo: i.titulo, status: i.status, prazo: i.prazo || '', texto: i.texto || '', checklist: i.checklist.map((c) => ({ ...c })),
    fotos, comentarios: i.comentarios.map((c) => ({ ...c })), criadoEm: i.criadoEm, atualizadoEm: i.atualizadoEm, ...situacaoDoItem(i, hoje)
  };
}
// em aberto primeiro (atrasados no topo, depois o prazo mais próximo); concluídos no fim
function ordemControle(hoje) {
  const peso = (i) => (i.status === 'concluida' ? 2 : (situacaoDoItem(i, hoje).atrasado ? 0 : 1));
  return (a, b) => (peso(a) - peso(b)) || ((a.prazo || '9999') .localeCompare(b.prazo || '9999')) || b.criadoEm.localeCompare(a.criadoEm);
}
async function listarControle(caminho, projetoId, licencaUsuario, urlDe, agora = Date.now()) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const hoje = hojeSP(agora);
  const saida = [];
  for (const i of [...g.obraControle].sort(ordemControle(hoje))) saida.push(await itemCompleto(i, urlDe, hoje));
  return saida;
}
async function obterItem(caminho, projetoId, id, licencaUsuario, urlDe, agora = Date.now()) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return itemCompleto(acharItem(g, id), urlDe, hojeSP(agora));
}
function criarItem(caminho, projetoId, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const chave = idValido(entrada.chave);
  const repetido = chave && g.obraControle.find((i) => i.chave === chave);
  if (repetido) return itemCompleto(repetido, null, hojeSP(agora));
  if (g.obraControle.length >= LIMITE_ITENS_CONTROLE) throw new ErroObra(`A lista de controle aceita até ${LIMITE_ITENS_CONTROLE} itens.`, 429);
  const i = {
    id: novoId('oc_'), chave, titulo: textoCurto(entrada.titulo, 160, 'Título'), status: statusValido(entrada.status), prazo: prazoValido(entrada.prazo),
    texto: textoLongo(entrada.texto, 8000), checklist: entrada.checklist === undefined ? [] : checklistRecebida(entrada.checklist),
    fotos: [], comentarios: [], criadoEm: agoraIso(agora), atualizadoEm: agoraIso(agora)
  };
  g.obraControle.push(i);
  galeria.salvarEstado(caminho, estado);
  return itemCompleto(i, null, hojeSP(agora));
}
// Salva os campos mandados. `ordemFotos` só reordena as fotos que o servidor já tem (a que faltar na lista vai para o fim).
function salvarItem(caminho, projetoId, id, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, id);
  const novo = {
    titulo: entrada.titulo === undefined ? i.titulo : textoCurto(entrada.titulo, 160, 'Título'),
    status: entrada.status === undefined ? i.status : statusValido(entrada.status),
    prazo: entrada.prazo === undefined ? (i.prazo || '') : prazoValido(entrada.prazo),
    texto: entrada.texto === undefined ? (i.texto || '') : textoLongo(entrada.texto, 8000),
    checklist: entrada.checklist === undefined ? i.checklist : checklistRecebida(entrada.checklist)
  };
  let fotos = i.fotos;
  if (Array.isArray(entrada.ordemFotos)) {
    const porId = new Map(i.fotos.map((f) => [f.id, f]));
    const ordem = [];
    entrada.ordemFotos.forEach((fid) => { if (porId.has(fid)) { ordem.push(porId.get(fid)); porId.delete(fid); } });
    fotos = [...ordem, ...porId.values()];
  }
  const mudouLegenda = aplicarLegendas(i.fotos, entrada.legendas);
  const mudou = mudouLegenda || JSON.stringify(novo) !== JSON.stringify({ titulo: i.titulo, status: i.status, prazo: i.prazo || '', texto: i.texto || '', checklist: i.checklist })
    || fotos.map((f) => f.id).join() !== i.fotos.map((f) => f.id).join();
  if (mudou) {
    Object.assign(i, novo, { fotos, atualizadoEm: agoraIso(agora) });
    galeria.salvarEstado(caminho, estado);
  }
  return itemCompleto(i, null, hojeSP(agora));
}
function comentar(caminho, projetoId, id, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, id);
  const chave = idValido(entrada.chave);
  if (chave && i.comentarios.some((c) => c.id === chave)) return itemCompleto(i, null, hojeSP(agora));
  const texto = textoLongo(entrada.texto, LIMITE_COMENTARIO).trim();
  if (!texto) throw new ErroObra('Escreva o comentário.');
  if (i.comentarios.length >= LIMITE_COMENTARIOS) throw new ErroObra(`Cada item aceita até ${LIMITE_COMENTARIOS} comentários.`);
  i.comentarios.push({ id: chave || novoId('cm_'), texto, criadoEm: agoraIso(agora) });
  i.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return itemCompleto(i, null, hojeSP(agora));
}
function removerComentario(caminho, projetoId, id, comentarioId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, id);
  const antes = i.comentarios.length;
  i.comentarios = i.comentarios.filter((c) => c.id !== comentarioId);
  if (i.comentarios.length !== antes) { i.atualizadoEm = agoraIso(agora); galeria.salvarEstado(caminho, estado); }
  return itemCompleto(i, null, hojeSP(agora));
}
function conferirPodeReceberFotoItem(caminho, projetoId, itemId, { fotoId, bytes }, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, itemId);
  const ok = conferirFoto(g, i.fotos, LIMITE_FOTOS_POR_ITEM, { fotoId, bytes }, `Cada item aceita até ${LIMITE_FOTOS_POR_ITEM} fotos.`);
  if (ok.jaExiste) return ok;
  return { r2Key: `obra-controle/${i.id}/${ok.id}.jpg` };
}
function registrarFotoItem(caminho, projetoId, itemId, { fotoId, r2Key, nome, bytes, sha1 }, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, itemId);
  const id = idValido(fotoId);
  if (!id) throw new ErroObra('Foto sem identificador.');
  if (i.fotos.some((f) => f.id === id)) return { descartar: true };
  if (i.fotos.length >= LIMITE_FOTOS_POR_ITEM) throw new ErroObra(`Cada item aceita até ${LIMITE_FOTOS_POR_ITEM} fotos.`);
  i.fotos.push(fotoNova({ id, r2Key, nome, bytes, sha1 }, agora));
  i.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return { descartar: false };
}
function removerFotoItem(caminho, projetoId, itemId, fotoId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, itemId);
  const foto = i.fotos.find((f) => f.id === fotoId);
  if (!foto) return false;
  const pos = i.fotos.indexOf(foto);
  i.fotos = i.fotos.filter((f) => f.id !== fotoId);
  i.atualizadoEm = agoraIso(agora);
  paraLixeira(g, 'foto', foto, { tipo: 'controle', id: i.id, titulo: i.titulo, posicao: pos }, agora);
  galeria.salvarEstado(caminho, estado);
  return true;
}
function excluirItem(caminho, projetoId, itemId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const i = acharItem(g, itemId);
  g.obraControle = g.obraControle.filter((x) => x.id !== i.id);
  paraLixeira(g, 'controle', i, null, agora);
  galeria.salvarEstado(caminho, estado);
}

// ---------- lixeira: listar, restaurar, esvaziar ----------
function descricaoDaLixeira(x) {
  if (x.tipo === 'relatorio') return `Relatório nº ${String(x.dados.numero).padStart(3, '0')} (${x.dados.data.split('-').reverse().join('/')})`;
  if (x.tipo === 'controle') return `Item da lista de controle: ${x.dados.titulo || 'sem título'}`;
  const de = x.de || {};
  return de.tipo === 'relatorio' ? `Foto do relatório nº ${String(de.numero || 0).padStart(3, '0')}` : `Foto do item "${de.titulo || 'sem título'}"`;
}
function vencimento(x) { return new Date(new Date(x.excluidoEm).getTime() + DIAS_LIXEIRA * 86400000).toISOString(); }
async function listarLixeira(caminho, projetoId, licencaUsuario, urlDe) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const saida = [];
  for (const x of [...g.obraLixeira].sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm))) {
    const fotos = fotosDaLixeira(x);
    saida.push({
      id: x.id, tipo: x.tipo, descricao: descricaoDaLixeira(x), nFotos: fotos.length, excluidoEm: x.excluidoEm, apagaEm: vencimento(x),
      miniatura: fotos.length && urlDe ? await urlDe(fotos[0].r2Key) : null
    });
  }
  return saida;
}
function restaurar(caminho, projetoId, lixeiraId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const x = g.obraLixeira.find((y) => y.id === lixeiraId);
  if (!x) throw new ErroObra('Isso não está mais na lixeira.', 404);
  if (x.tipo === 'relatorio') {
    if (g.obraRelatorios.length >= LIMITE_RELATORIOS) throw new ErroObra(`Este projeto já tem ${LIMITE_RELATORIOS} relatórios.`, 429);
    g.obraRelatorios.push(x.dados);
  } else if (x.tipo === 'controle') {
    if (g.obraControle.length >= LIMITE_ITENS_CONTROLE) throw new ErroObra(`A lista de controle aceita até ${LIMITE_ITENS_CONTROLE} itens.`, 429);
    g.obraControle.push(x.dados);
  } else {
    const de = x.de || {};
    const lixDoPai = g.obraLixeira.some((y) => y.tipo === de.tipo && y.dados.id === de.id);
    if (de.tipo === 'relatorio') {
      const r = g.obraRelatorios.find((y) => y.id === de.id);
      if (!r) throw new ErroObra(lixDoPai ? 'O relatório desta foto também está na lixeira: restaure o relatório primeiro.' : 'O relatório desta foto não existe mais.', 409);
      if (!r.fotos.some((f) => f.id === x.dados.id)) {
        r.fotos.push(x.dados);
        const pos = de.apos ? r.blocos.findIndex((b) => b.id === de.apos) : -1;
        if (pos >= 0) r.blocos.splice(pos + 1, 0, { id: x.dados.id, tipo: 'foto' }); else r.blocos.push({ id: x.dados.id, tipo: 'foto' });
        r.atualizadoEm = agoraIso(agora);
      }
    } else {
      const i = g.obraControle.find((y) => y.id === de.id);
      if (!i) throw new ErroObra(lixDoPai ? 'O item desta foto também está na lixeira: restaure o item primeiro.' : 'O item desta foto não existe mais.', 409);
      if (!i.fotos.some((f) => f.id === x.dados.id)) {
        const pos = Math.min(Math.max(0, de.posicao || 0), i.fotos.length);
        i.fotos.splice(pos, 0, x.dados);
        i.atualizadoEm = agoraIso(agora);
      }
    }
  }
  g.obraLixeira = g.obraLixeira.filter((y) => y.id !== x.id);
  galeria.salvarEstado(caminho, estado);
  return { tipo: x.tipo };
}
// Esvaziar (tudo ou só os ids pedidos). Devolve as chaves a apagar do armazenamento; quem chama apaga e depois chama `removerDaLixeira`.
function chavesDaLixeira(caminho, projetoId, licencaUsuario, ids) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const alvo = Array.isArray(ids) ? g.obraLixeira.filter((x) => ids.includes(x.id)) : g.obraLixeira;
  return { ids: alvo.map((x) => x.id), chaves: [...alvo.flatMap((x) => fotosDaLixeira(x).map((f) => f.r2Key)), ...(Array.isArray(ids) ? [] : (g.obraLixeiraOrfas || []))].filter(Boolean) };
}
function removerDaLixeira(caminho, projetoId, licencaUsuario, ids, { orfas } = {}) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  g.obraLixeira = g.obraLixeira.filter((x) => !ids.includes(x.id));
  if (orfas) delete g.obraLixeiraOrfas;
  galeria.salvarEstado(caminho, estado);
}
// Limpeza automática (todas as contas): o que passou de 30 dias na lixeira sai de vez. `apagar(chave)` apaga do armazenamento.
async function limparVencidas(caminho, apagar, agora = Date.now()) {
  const estado = galeria.lerEstado(caminho);
  const tarefas = [];
  for (const g of estado.galerias) {
    const vencidas = (g.obraLixeira || []).filter((x) => new Date(vencimento(x)).getTime() <= agora);
    const orfas = g.obraLixeiraOrfas || [];
    if (vencidas.length || orfas.length) tarefas.push({ projetoId: g.projetoId, licencaUsuario: g.licencaUsuario, ids: vencidas.map((x) => x.id), chaves: [...vencidas.flatMap((x) => fotosDaLixeira(x).map((f) => f.r2Key)), ...orfas] });
  }
  let apagados = 0;
  for (const t of tarefas) {
    for (const chave of t.chaves.filter(Boolean)) { await apagar(chave); apagados++; }
    const e2 = galeria.lerEstado(caminho);
    const g2 = e2.galerias.find((x) => x.projetoId === t.projetoId && x.licencaUsuario === t.licencaUsuario);
    if (!g2) continue;
    g2.obraLixeira = (g2.obraLixeira || []).filter((x) => !t.ids.includes(x.id));
    delete g2.obraLixeiraOrfas;
    galeria.salvarEstado(caminho, e2);
  }
  return { arquivos: apagados };
}

// Todas as chaves da obra de um projeto (exclusão do projeto, LGPD)
function todasAsChaves(g) {
  return [
    ...(g.obraRelatorios || []).flatMap((r) => (r.fotos || []).map((f) => f.r2Key)),
    ...(g.obraControle || []).flatMap((i) => (i.fotos || []).map((f) => f.r2Key)),
    ...(g.obraLixeira || []).flatMap((x) => fotosDaLixeira(x).map((f) => f.r2Key)),
    ...(g.obraLixeiraOrfas || [])
  ].filter(Boolean);
}

const LIMITES = {
  fotosPorRelatorio: LIMITE_FOTOS_POR_RELATORIO, fotosPorItem: LIMITE_FOTOS_POR_ITEM, texto: LIMITE_TEXTO, checklist: LIMITE_CHECKLIST,
  comentario: LIMITE_COMENTARIO, bytesFoto: LIMITE_BYTES_FOTO, diasLixeira: DIAS_LIXEIRA
};

module.exports = {
  ErroObra, LIMITES, LIMITE_BYTES_FOTO, STATUS, CLIMAS, DIAS_LIXEIRA, hojeSP,
  lerLink, criarLink, desativarLink, resolverLink,
  listarRelatorios, obterRelatorio, relatoriosCompletos, criarRelatorio, salvarRelatorio,
  conferirPodeReceberFotoRelatorio, registrarFotoRelatorio, removerFotoRelatorio, excluirRelatorio,
  listarControle, obterItem, criarItem, salvarItem, comentar, removerComentario,
  conferirPodeReceberFotoItem, registrarFotoItem, removerFotoItem, excluirItem,
  listarLixeira, restaurar, chavesDaLixeira, removerDaLixeira, limparVencidas, todasAsChaves, bytesDoProjeto
};
