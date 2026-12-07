// lib/acompanhamento.js
// ACOMPANHAMENTO DE OBRA (dez/2026): o ARQUITETO abre um link (sem senha, um por projeto) no celular e faz REGISTROS: data, nome da
// loja e uma sequência de blocos de TEXTO e FOTOS na ordem em que ele foi escrevendo (observações, fotos, mais observações...).
// Só o escritório vê: nada daqui sai na página do cliente (o server.js tira `acompanhamento` e `acompanhamentoLink` da resposta).
//
// As fotos ficam no armazenamento ENQUANTO O REGISTRO EXISTIR (o computador também baixa uma cópia pra pasta do projeto).
// Regra que não pode quebrar: salvar um registro NUNCA apaga foto. Foto só sai por pedido explícito (tirar a foto / excluir o registro).
//
// Camada de dados pura (arquivo de estado; sem rede nem armazenamento), testável com Node.
const crypto = require('crypto');
const galeria = require('./galeria');

const LIMITE_BYTES_FOTO = 3 * 1024 * 1024;
const LIMITE_FOTOS_POR_REGISTRO = 200;
const LIMITE_REGISTROS_POR_PROJETO = 500;
const LIMITE_BLOCOS = 600;
const LIMITE_TEXTO_DO_BLOCO = 20000;
const LIMITE_BYTES_POR_PROJETO = 2 * 1024 * 1024 * 1024;
const LIMITE_TITULO_DA_NOTA = 120;
const LIMITE_ITENS_CHECKLIST = 100;
const LIMITE_TEXTO_DO_ITEM = 500;
const LIMITE_LEGENDA = 300;

const novoId = (prefixo) => prefixo + crypto.randomBytes(9).toString('hex');
const agoraIso = (agora) => new Date(agora).toISOString();

class ErroAcompanhamento extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status || 400; }
}

const registrosDe = (g) => (Array.isArray(g.acompanhamento) ? g.acompanhamento : []);
const idValido = (valor) => (typeof valor === 'string' && /^[\w.-]{8,80}$/.test(valor) ? valor : null);

function textoCurto(valor, limite, nome) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroAcompanhamento(`${nome} inválido.`);
  const limpo = valor.replace(/[\u0000-\u001f]+/g, ' ').trim();
  if (limpo.length > limite) throw new ErroAcompanhamento(`${nome} passa de ${limite} caracteres.`);
  return limpo;
}
// o texto do bloco mantém as quebras de linha; só tira o que não é caractere de texto
function textoLongo(valor) {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw new ErroAcompanhamento('Texto inválido.');
  const limpo = valor.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (limpo.length > LIMITE_TEXTO_DO_BLOCO) throw new ErroAcompanhamento(`Cada bloco de texto aceita até ${LIMITE_TEXTO_DO_BLOCO} caracteres.`);
  return limpo;
}
function checklistValido(lista) {
  if (!Array.isArray(lista)) throw new ErroAcompanhamento('Checklist inválido.');
  if (lista.length > LIMITE_ITENS_CHECKLIST) throw new ErroAcompanhamento(`Cada checklist aceita até ${LIMITE_ITENS_CHECKLIST} itens.`);
  return lista.map((c) => ({ texto: textoCurto(c && c.texto, LIMITE_TEXTO_DO_ITEM, 'Item do checklist'), feito: !!(c && c.feito === true) }));
}
// Uma nota = o bloco de texto, com TÍTULO e CHECKLIST opcionais. Campo que o aparelho não mandou (página antiga, em cache)
// continua como estava: salvar nunca apaga título nem checklist por desconhecê-los.
function blocoDeTexto(id, b, anterior) {
  const bloco = { id, tipo: 'texto', texto: textoLongo(b.texto) };
  const titulo = b.titulo === undefined ? (anterior && anterior.titulo) : textoCurto(b.titulo, LIMITE_TITULO_DA_NOTA, 'Título da nota');
  const checklist = b.checklist === undefined ? (anterior && anterior.checklist) : checklistValido(b.checklist);
  if (titulo) bloco.titulo = titulo;
  if (checklist && checklist.length) bloco.checklist = checklist;
  return bloco;
}
const textoDaNota = (b) => [b.titulo, b.texto, ...(b.checklist || []).map((c) => c.texto)].filter(Boolean).join(' ');
function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new ErroAcompanhamento('Informe a data do registro.');
  const d = new Date(valor + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor) throw new ErroAcompanhamento('Data do registro inválida.');
  return valor;
}

function abrirEstado(caminho, projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (!Array.isArray(g.acompanhamento)) g.acompanhamento = [];
  return { estado, g };
}
function acharRegistro(g, registroId) {
  const r = registrosDe(g).find((x) => x.id === registroId);
  if (!r) throw new ErroAcompanhamento('Esse registro não existe mais.', 404);
  return r;
}

// ---------- o link do projeto ----------
function lerLink(caminho, projetoId, licencaUsuario) {
  return abrirEstado(caminho, projetoId, licencaUsuario).g.acompanhamentoLink || null;
}
function criarLink(caminho, projetoId, licencaUsuario, { trocar } = {}) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  if (!g.acompanhamentoLink || trocar) {
    g.acompanhamentoLink = crypto.randomBytes(18).toString('hex');
    galeria.salvarEstado(caminho, estado);
  }
  return g.acompanhamentoLink;
}
function desativarLink(caminho, projetoId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  delete g.acompanhamentoLink;
  galeria.salvarEstado(caminho, estado);
}
function resolverLink(caminho, linkToken) {
  if (typeof linkToken !== 'string' || !/^[0-9a-f]{36}$/.test(linkToken)) return null;
  const g = galeria.lerEstado(caminho).galerias.find((x) => x.acompanhamentoLink === linkToken);
  return g ? { projetoId: g.projetoId, licencaUsuario: g.licencaUsuario, nomeProjeto: g.nomeProjeto } : null;
}

// ---------- o que sai ----------
const fotosDoRegistro = (r) => r.fotos.length;
function trechoDoTexto(r) {
  const t = r.blocos.filter((b) => b.tipo === 'texto').map(textoDaNota).join(' ').replace(/\s+/g, ' ').trim();
  return t.length > 140 ? t.slice(0, 140) + '…' : t;
}
const resumoDoRegistro = (r) => ({
  id: r.id, data: r.data, loja: r.loja, concluido: !!r.concluido, nFotos: fotosDoRegistro(r), trecho: trechoDoTexto(r),
  criadoEm: r.criadoEm, atualizadoEm: r.atualizadoEm
});
// Registro inteiro, sem chaves do armazenamento. `urlDe(r2Key)` é de quem chama (endereço temporário).
async function registroCompleto(r, urlDe) {
  const porId = new Map(r.fotos.map((f) => [f.id, f]));
  const blocos = [];
  for (const b of r.blocos) {
    if (b.tipo === 'texto') blocos.push({ id: b.id, tipo: 'texto', texto: b.texto, titulo: b.titulo || '', checklist: (b.checklist || []).map((c) => ({ ...c })) });
    else {
      const f = porId.get(b.id);
      if (f) blocos.push({ id: b.id, tipo: 'foto', legenda: f.legenda || '', nome: f.nome, bytes: f.bytes, sha1: f.sha1, url: urlDe ? await urlDe(f.r2Key) : null });
    }
  }
  return { ...resumoDoRegistro(r), blocos };
}

function listarDoProjeto(caminho, projetoId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return g.acompanhamento.map(resumoDoRegistro).sort((a, b) => (b.data.localeCompare(a.data)) || b.criadoEm.localeCompare(a.criadoEm));
}
async function obterRegistro(caminho, projetoId, registroId, licencaUsuario, urlDe) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return registroCompleto(acharRegistro(g, registroId), urlDe);
}
async function registrosCompletos(caminho, projetoId, licencaUsuario, urlDe) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const lista = [...g.acompanhamento].sort((a, b) => (a.data.localeCompare(b.data)) || a.criadoEm.localeCompare(b.criadoEm));
  const saida = [];
  for (const r of lista) saida.push(await registroCompleto(r, urlDe));
  return saida;
}

// ---------- registro ----------
// `chave` é criada pelo aparelho: repetir o pedido (rede caiu depois de gravar) devolve o MESMO registro.
function criarRegistro(caminho, projetoId, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const chave = idValido(entrada.chave);
  const repetido = chave && g.acompanhamento.find((r) => r.chave === chave);
  if (repetido) return resumoDoRegistro(repetido);
  if (g.acompanhamento.length >= LIMITE_REGISTROS_POR_PROJETO) throw new ErroAcompanhamento(`Este projeto já tem ${LIMITE_REGISTROS_POR_PROJETO} registros.`, 429);
  const r = {
    id: novoId('ac_'), chave, data: dataValida(entrada.data), loja: textoCurto(entrada.loja, 120, 'Nome da loja'), concluido: false,
    blocos: [{ id: novoId('bl_'), tipo: 'texto', texto: '' }], fotos: [], criadoEm: agoraIso(agora), atualizadoEm: agoraIso(agora)
  };
  g.acompanhamento.push(r);
  galeria.salvarEstado(caminho, estado);
  return resumoDoRegistro(r);
}

// Salva o que o aparelho mandou: data, loja, concluído e a LISTA de blocos. Os textos valem como vieram; as fotos só entram por
// aqui como referência (id) de foto que o servidor JÁ TEM. Foto que o servidor tem e a lista não cita volta no fim: salvar nunca apaga.
function salvarRegistro(caminho, projetoId, registroId, entrada, licencaUsuario, agora = Date.now()) {
  entrada = entrada || {};
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRegistro(g, registroId);
  const data = entrada.data === undefined ? r.data : dataValida(entrada.data);
  const loja = entrada.loja === undefined ? r.loja : textoCurto(entrada.loja, 120, 'Nome da loja');

  let blocos = r.blocos;
  const legendas = new Map();
  if (entrada.blocos !== undefined) {
    if (!Array.isArray(entrada.blocos)) throw new ErroAcompanhamento('Lista de blocos inválida.');
    if (entrada.blocos.length > LIMITE_BLOCOS) throw new ErroAcompanhamento(`Cada registro aceita até ${LIMITE_BLOCOS} blocos.`);
    const fotosPorId = new Set(r.fotos.map((f) => f.id));
    const vistos = new Set();
    const anteriores = new Map(r.blocos.filter((b) => b.tipo === 'texto').map((b) => [b.id, b]));
    const novos = [];
    for (const b of entrada.blocos) {
      const id = idValido(b && b.id);
      if (!id || vistos.has(id)) continue; // bloco sem identificador, ou repetido: ignora (nunca derruba o salvamento)
      if (b.tipo === 'texto') { vistos.add(id); novos.push(blocoDeTexto(id, b, anteriores.get(id))); }
      else if (b.tipo === 'foto' && fotosPorId.has(id)) {
        vistos.add(id); novos.push({ id, tipo: 'foto' });
        // legenda não enviada (página antiga) = fica como está
        if (b.legenda !== undefined) legendas.set(id, textoCurto(b.legenda, LIMITE_LEGENDA, 'Legenda da foto'));
      }
    }
    r.fotos.forEach((f) => { if (!vistos.has(f.id)) { vistos.add(f.id); novos.push({ id: f.id, tipo: 'foto' }); } });
    if (!novos.length) novos.push({ id: novoId('bl_'), tipo: 'texto', texto: '' });
    blocos = novos;
  }
  const concluido = entrada.concluido === undefined ? !!r.concluido : entrada.concluido === true;
  const comLegenda = r.fotos.filter((f) => legendas.has(f.id) && legendas.get(f.id) !== (f.legenda || ''));
  comLegenda.forEach((f) => { f.legenda = legendas.get(f.id); });
  const mudou = comLegenda.length > 0 || data !== r.data || loja !== r.loja || concluido !== !!r.concluido || JSON.stringify(blocos) !== JSON.stringify(r.blocos);
  if (mudou) {
    Object.assign(r, { data, loja, concluido, blocos, atualizadoEm: agoraIso(agora) });
    galeria.salvarEstado(caminho, estado);
  }
  return resumoDoRegistro(r);
}

// ---------- fotos ----------
const bytesDoProjeto = (g) => registrosDe(g).reduce((s, r) => s + r.fotos.reduce((t, f) => t + (f.bytes || 0), 0), 0);

// Confere TUDO antes de o servidor gravar o arquivo. -> { jaExiste } | { r2Key }
function conferirPodeReceberFoto(caminho, projetoId, registroId, { fotoId, bytes }, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRegistro(g, registroId);
  const id = idValido(fotoId);
  if (!id) throw new ErroAcompanhamento('Foto sem identificador.');
  if (r.fotos.some((f) => f.id === id)) return { jaExiste: true };
  if (r.fotos.length >= LIMITE_FOTOS_POR_REGISTRO) throw new ErroAcompanhamento(`Cada registro aceita até ${LIMITE_FOTOS_POR_REGISTRO} fotos. Crie outro registro para as que faltam.`);
  if (!bytes) throw new ErroAcompanhamento('A foto chegou vazia.');
  if (bytes > LIMITE_BYTES_FOTO) throw new ErroAcompanhamento('Essa foto ficou grande demais.', 413);
  if (bytesDoProjeto(g) + bytes > LIMITE_BYTES_POR_PROJETO) throw new ErroAcompanhamento('O espaço de fotos deste projeto está cheio.', 429);
  return { r2Key: `acompanhamento/${r.id}/${id}.jpg` };
}
// Depois do arquivo gravado. A foto entra logo DEPOIS do bloco `apos` (ou no fim).
function registrarFoto(caminho, projetoId, registroId, { fotoId, r2Key, nome, bytes, sha1, apos }, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRegistro(g, registroId);
  const id = idValido(fotoId);
  if (!id) throw new ErroAcompanhamento('Foto sem identificador.');
  if (r.fotos.some((f) => f.id === id)) return { descartar: true, registro: resumoDoRegistro(r) };
  if (r.fotos.length >= LIMITE_FOTOS_POR_REGISTRO) throw new ErroAcompanhamento(`Cada registro aceita até ${LIMITE_FOTOS_POR_REGISTRO} fotos.`);
  r.fotos.push({ id, r2Key, nome: textoCurto(String(nome || '').slice(-120), 120, 'Nome do arquivo') || 'foto.jpg', bytes, sha1 });
  const posApos = apos ? r.blocos.findIndex((b) => b.id === apos) : -1;
  const bloco = { id, tipo: 'foto' };
  if (posApos >= 0) r.blocos.splice(posApos + 1, 0, bloco); else r.blocos.push(bloco);
  r.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return { descartar: false, registro: resumoDoRegistro(r) };
}
// Tirar UMA foto (pedido explícito). -> chave do arquivo a apagar do armazenamento
function removerFoto(caminho, projetoId, registroId, fotoId, licencaUsuario, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const r = acharRegistro(g, registroId);
  const foto = r.fotos.find((f) => f.id === fotoId);
  if (!foto) return null;
  r.fotos = r.fotos.filter((f) => f.id !== fotoId);
  r.blocos = r.blocos.filter((b) => b.id !== fotoId);
  if (!r.blocos.length) r.blocos.push({ id: novoId('bl_'), tipo: 'texto', texto: '' });
  r.atualizadoEm = agoraIso(agora);
  galeria.salvarEstado(caminho, estado);
  return foto.r2Key;
}

// ---------- excluir: vai para a LIXEIRA por 30 dias (o link do celular não tem senha: nada some de vez por ele) ----------
const DIAS_NA_LIXEIRA = 30;
const lixeiraDe = (g) => (Array.isArray(g.acompanhamentoLixeira) ? g.acompanhamentoLixeira : []);
function paraLixeira(caminho, projetoId, registroId, licencaUsuario, origem, agora = Date.now()) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  if (lixeiraDe(g).some((x) => x.registro.id === registroId)) return; // pedido repetido
  const r = acharRegistro(g, registroId);
  g.acompanhamento = g.acompanhamento.filter((x) => x !== r);
  g.acompanhamentoLixeira = [...lixeiraDe(g), { registro: r, excluidoEm: agoraIso(agora), origem: origem === 'celular' ? 'celular' : 'app' }];
  galeria.salvarEstado(caminho, estado);
}
function listarLixeira(caminho, projetoId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return lixeiraDe(g).map((x) => ({ ...resumoDoRegistro(x.registro), excluidoEm: x.excluidoEm, origem: x.origem })).sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
}
function restaurarDaLixeira(caminho, projetoId, registroId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const x = lixeiraDe(g).find((i) => i.registro.id === registroId);
  if (!x) throw new ErroAcompanhamento('Esse registro não está mais na lixeira.', 404);
  g.acompanhamentoLixeira = lixeiraDe(g).filter((i) => i !== x);
  g.acompanhamento.push(x.registro);
  galeria.salvarEstado(caminho, estado);
}
// Apaga de vez o que está na lixeira. -> chaves dos arquivos (o servidor apaga do armazenamento)
function apagarDaLixeira(caminho, projetoId, registroId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  const x = lixeiraDe(g).find((i) => i.registro.id === registroId);
  if (!x) return [];
  g.acompanhamentoLixeira = lixeiraDe(g).filter((i) => i !== x);
  galeria.salvarEstado(caminho, estado);
  return x.registro.fotos.map((f) => f.r2Key);
}
async function limparVencidas(caminho, apagar, agora = Date.now()) {
  const estado = galeria.lerEstado(caminho);
  const limite = agora - DIAS_NA_LIXEIRA * 24 * 60 * 60 * 1000;
  const chaves = [];
  let saiu = 0;
  for (const g of estado.galerias) {
    const vencidos = lixeiraDe(g).filter((x) => new Date(x.excluidoEm).getTime() < limite);
    if (!vencidos.length) continue;
    saiu += vencidos.length;
    vencidos.forEach((x) => x.registro.fotos.forEach((f) => chaves.push(f.r2Key)));
    g.acompanhamentoLixeira = lixeiraDe(g).filter((x) => !vencidos.includes(x));
  }
  if (saiu) galeria.salvarEstado(caminho, estado);
  for (const c of chaves) await apagar(c);
  return saiu;
}

// Apagar o registro na hora, sem lixeira (usado só em testes e manutenção)
function chavesDoRegistro(caminho, projetoId, registroId, licencaUsuario) {
  const { g } = abrirEstado(caminho, projetoId, licencaUsuario);
  return acharRegistro(g, registroId).fotos.map((f) => f.r2Key);
}
function removerRegistro(caminho, projetoId, registroId, licencaUsuario) {
  const { estado, g } = abrirEstado(caminho, projetoId, licencaUsuario);
  g.acompanhamento = g.acompanhamento.filter((r) => r.id !== registroId);
  galeria.salvarEstado(caminho, estado);
}

module.exports = {
  ErroAcompanhamento, LIMITE_BYTES_FOTO, LIMITE_FOTOS_POR_REGISTRO, LIMITE_REGISTROS_POR_PROJETO, LIMITE_BLOCOS, LIMITE_TEXTO_DO_BLOCO, LIMITE_TITULO_DA_NOTA, LIMITE_ITENS_CHECKLIST,
  lerLink, criarLink, desativarLink, resolverLink,
  listarDoProjeto, obterRegistro, registrosCompletos, criarRegistro, salvarRegistro,
  conferirPodeReceberFoto, registrarFoto, DIAS_NA_LIXEIRA, paraLixeira, listarLixeira, restaurarDaLixeira, apagarDaLixeira, limparVencidas, removerFoto, chavesDoRegistro, removerRegistro
};
