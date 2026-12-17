'use strict';
// TRAZER DE OUTRO PROJETO (dez/2026): o mesmo cliente acabou com duas Pastas do Cliente (o executivo numa, a apresentação na outra).
// Copia o PROJETO EXECUTIVO (documentos) e/ou o MEMORIAL DE ITENS (setores, itens, fotos, plantas com os números) de um projeto para
// outro da MESMA conta. O projeto de origem NUNCA muda. Os arquivos de imagem são COPIADOS com chave nova no destino: excluir um dos
// projetos depois não pode apagar a foto do outro.
//  - Trazer de novo só traz o que falta: `g.trazidos[origem][idLá] = idAqui` (campo interno, nunca sai para o cliente).
//  - Tudo ou nada: copia os arquivos primeiro, confere de novo e grava de uma vez; se algo falha, apaga as cópias.
const crypto = require('crypto');
const galeria = require('./galeria');
const hubLib = require('./hub');
const memLib = require('./memorial');

const novoId = (prefixo) => prefixo + crypto.randomBytes(6).toString('hex');
const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const copia = (x) => JSON.parse(JSON.stringify(x));
const executivoDe = (g) => ((g.hub && g.hub.documentos) || []).filter((d) => d.secao === 'executivo');
const itensDe = (g) => (g.memorial && Array.isArray(g.memorial.itens) ? g.memorial.itens : []);
const plantasDe = (g) => Object.entries((g.memorial && g.memorial.plantas) || {}).flatMap(([setor, l]) => (Array.isArray(l) ? l : []).filter((p) => p && p.r2Key).map((planta) => ({ setor, planta })));

// Os outros projetos da conta que têm alguma coisa para trazer.
function opcoes(caminho, destinoId, licencaUsuario) {
  const estado = galeria.lerEstado(caminho);
  galeria.exigirGaleriaDaLicenca(estado, destinoId, licencaUsuario);
  return estado.galerias.filter((g) => g.licencaUsuario === licencaUsuario && g.projetoId !== destinoId)
    .map((g) => ({ projetoId: g.projetoId, nome: g.nomeProjeto || '', atualizadoEm: g.atualizadoEm || null, fotos: (g.fotos || []).length, executivo: executivoDe(g).length, memorial: itensDe(g).length, plantas: plantasDe(g).length }))
    .filter((p) => p.executivo || p.memorial || p.plantas);
}

const mesmoDocumento = (a, b) => a.url === b.url && (a.urlDwg || '') === (b.urlDwg || '') && a.revisao === b.revisao && norm(a.titulo) === norm(b.titulo) && norm(a.grupo) === norm(b.grupo) && norm(a.pavimento) === norm(b.pavimento);

// O que falta trazer, conferindo os limites do destino. Não grava nada.
function planejar(estado, destinoId, origemId, partes, licencaUsuario) {
  const destino = galeria.exigirGaleriaDaLicenca(estado, destinoId, licencaUsuario);
  if (!origemId || typeof origemId !== 'string' || origemId === destinoId) throw new Error('Escolha de qual projeto trazer.');
  const origem = galeria.exigirGaleriaDaLicenca(estado, origemId, licencaUsuario);
  const jaVeio = (destino.trazidos && destino.trazidos[origemId]) || {};
  const aqui = new Set([...executivoDe(destino).map((d) => d.id), ...itensDe(destino).map((i) => i.id), ...plantasDe(destino).map((p) => p.planta.id)]);
  const falta = (x) => !(jaVeio[x.id] && aqui.has(jaVeio[x.id]));
  const documentos = partes.executivo ? executivoDe(origem).filter((d) => falta(d) && !executivoDe(destino).some((x) => mesmoDocumento(x, d))) : [];
  const itens = partes.memorial ? itensDe(origem).filter(falta) : [];
  const plantas = partes.memorial ? plantasDe(origem).filter((p) => falta(p.planta)) : [];
  if (documentos.length + destino.hub.documentos.length > hubLib.LIMITE_DOCUMENTOS_POR_PROJETO) throw new Error('Juntando os dois, o projeto passaria do limite de documentos.');
  if (itens.length + itensDe(destino).length > memLib.LIMITE_ITENS_POR_PROJETO) throw new Error(`Juntando os dois, o memorial passaria de ${memLib.LIMITE_ITENS_POR_PROJETO} itens.`);
  return { destino, origem, jaVeio, documentos, itens, plantas };
}

const chavesDoItem = (i) => [i.fotoR2Key, ...(i.fotosExtras || []).map((f) => f && f.r2Key)].filter(Boolean);
function chavesDoPlano(plano) { return [...new Set([...plano.itens.flatMap(chavesDoItem), ...plano.plantas.map((p) => p.planta.r2Key)])]; }

// `arquivos`: { copiar(chaveAntiga, chaveNova) -> false se a imagem não existe mais, apagar(chave), tamanho(chave), conferirEspaco(bytes) } -- o servidor passa o armazenamento de verdade.
async function trazer(caminho, destinoId, pedido, licencaUsuario, arquivos) {
  const partes = { executivo: pedido && pedido.executivo === true, memorial: pedido && pedido.memorial === true };
  if (!partes.executivo && !partes.memorial) throw new Error('Marque o que você quer trazer.');
  const origemId = pedido.origem;
  const primeiro = planejar(galeria.lerEstado(caminho), destinoId, origemId, partes, licencaUsuario);
  const chaves = chavesDoPlano(primeiro);
  arquivos.conferirEspaco(chaves.reduce((s, k) => s + arquivos.tamanho(k), 0));
  const nova = new Map();
  let semImagem = 0;
  try {
    for (let i = 0; i < chaves.length; i += 6) {
      await Promise.all(chaves.slice(i, i + 6).map(async (k) => {
        const ext = (/\.([a-z0-9]{2,5})$/i.exec(k) || [null, 'webp'])[1].toLowerCase();
        const destino = `${destinoId}/memorial-${crypto.randomUUID()}.${ext}`;
        nova.set(k, destino);
        if ((await arquivos.copiar(k, destino)) === false) { nova.set(k, null); semImagem++; } // item sem a foto é melhor que nada
      }));
    }
    const r = aplicar(caminho, destinoId, origemId, partes, licencaUsuario, nova);
    await Promise.all(r.sobras.map((k) => arquivos.apagar(k)));
    delete r.sobras;
    return { ...r, semImagem };
  } catch (e) {
    await Promise.all([...nova.values()].filter(Boolean).map((k) => Promise.resolve(arquivos.apagar(k)).catch(() => {})));
    throw e;
  }
}

// Síncrono de propósito: lê, confere DE NOVO e grava sem ninguém no meio (os arquivos já estão copiados).
function aplicar(caminho, destinoId, origemId, partes, licencaUsuario, nova) {
  const estado = galeria.lerEstado(caminho);
  const p = planejar(estado, destinoId, origemId, partes, licencaUsuario);
  if (chavesDoPlano(p).some((k) => !nova.has(k))) throw new Error('O outro projeto mudou enquanto eu copiava. Tente de novo.');
  const g = p.destino, veio = { ...p.jaVeio };
  const usadas = new Set();
  const chave = (k) => { if (!k) return null; usadas.add(k); return nova.get(k); };

  // ---------- executivo ----------
  const ordemDe = (d) => (Number.isInteger(d.ordem) ? d.ordem : 1e6);
  p.documentos.slice().sort((a, b) => ordemDe(a) - ordemDe(b)).forEach((d) => {
    const doc = copia(d);
    doc.id = novoId('doc_'); delete doc.ordem; // entra depois dos que já estão aqui
    veio[d.id] = doc.id;
    g.hub.documentos.push(doc);
  });
  if (p.documentos.length) {
    const atuais = hubLib.gruposDoExecutivo(g.hub), tem = new Set(atuais.map(norm));
    const faltam = hubLib.gruposDoExecutivo(p.origem.hub).filter((n) => !tem.has(norm(n)));
    if (faltam.length) g.hub.gruposExecutivo = [...atuais, ...faltam].slice(0, hubLib.LIMITE_GRUPOS);
    if (!g.hub.ordemGrupos && p.origem.hub.ordemGrupos) g.hub.ordemGrupos = p.origem.hub.ordemGrupos.slice();
  }

  // ---------- memorial ----------
  let renumerados = 0;
  if (p.itens.length || p.plantas.length) {
    if (!g.memorial || typeof g.memorial !== 'object') g.memorial = { itens: [] };
    const m = g.memorial, vazio = !m.itens.length && !plantasDe(g).length;
    const meus = memLib.setoresDe(g), deLa = memLib.setoresDe(p.origem);
    const nomeAqui = new Map(meus.map((s) => [norm(s), s]));
    const setores = vazio ? deLa.slice() : meus.slice(); // memorial vazio fica com os setores (e a ordem) de lá
    if (vazio) nomeAqui.clear();
    deLa.forEach((s) => { if (!nomeAqui.has(norm(s))) { nomeAqui.set(norm(s), s); if (!setores.includes(s)) setores.push(s); } });
    if (setores.length > memLib.LIMITE_SETORES) throw new Error(`Juntando os dois, o memorial passaria de ${memLib.LIMITE_SETORES} setores.`);
    m.setores = setores;
    const modosLa = (p.origem.memorial && p.origem.memorial.modos) || {};
    const modos = { ...(m.modos || {}) };
    Object.entries(modosLa).forEach(([s, modo]) => { const aqui = nomeAqui.get(norm(s)); if (aqui && !modos[aqui]) modos[aqui] = modo; });
    if (Object.keys(modos).length) m.modos = modos;

    p.itens.forEach((i) => {
      const item = copia(i);
      item.id = novoId('mem_');
      item.setor = nomeAqui.get(norm(i.setor)) || i.setor;
      if (m.itens.some((x) => x.setor === item.setor && x.numero === item.numero && x.status !== 'ANTIGA' && i.status !== 'ANTIGA')) { item.numero = memLib.proximoNumero(m.itens, item.setor); renumerados++; }
      item.fotoR2Key = chave(i.fotoR2Key);
      item.fotosExtras = (i.fotosExtras || []).filter((f) => f && f.r2Key).map((f) => ({ ...f, r2Key: chave(f.r2Key) })).filter((f) => f.r2Key);
      veio[i.id] = item.id;
      m.itens.push(item);
    });
    if (memLib.contarFotos(m.itens) > memLib.LIMITE_FOTOS_POR_PROJETO) throw new Error(`Juntando os dois, o memorial passaria de ${memLib.LIMITE_FOTOS_POR_PROJETO} fotos.`);
    if (p.plantas.length && (!m.plantas || typeof m.plantas !== 'object' || Array.isArray(m.plantas))) m.plantas = {};
    p.plantas.forEach(({ setor, planta }) => {
      if (!nova.get(planta.r2Key)) return; // sem a imagem não há planta
      const aqui = nomeAqui.get(norm(setor)) || setor;
      const lista = Array.isArray(m.plantas[aqui]) ? m.plantas[aqui] : (m.plantas[aqui] = []);
      const x = copia(planta);
      x.id = novoId('mpl_');
      x.r2Key = chave(planta.r2Key);
      x.marcas = (planta.marcas || []).filter((k) => k && veio[k.itemId]).map((k) => ({ ...k, itemId: veio[k.itemId] })); // os números apontam para os itens daqui
      veio[planta.id] = x.id;
      lista.push(x);
      if (lista.length > memLib.LIMITE_PLANTAS_POR_SETOR) throw new Error(`Juntando os dois, o setor "${aqui}" passaria de ${memLib.LIMITE_PLANTAS_POR_SETOR} plantas.`);
    });
    if (plantasDe(g).length > memLib.LIMITE_PLANTAS_POR_PROJETO) throw new Error(`Juntando os dois, o memorial passaria de ${memLib.LIMITE_PLANTAS_POR_PROJETO} plantas.`);
  }

  const total = p.documentos.length + p.itens.length + p.plantas.length;
  if (total) {
    g.trazidos = { ...(g.trazidos || {}), [origemId]: veio };
    g.atualizadoEm = new Date().toISOString();
    galeria.salvarEstado(caminho, estado);
  }
  return { documentos: p.documentos.length, itens: p.itens.length, plantas: p.plantas.length, renumerados, sobras: [...nova].filter(([k, v]) => v && !usadas.has(k)).map(([, v]) => v) };
}

module.exports = { opcoes, trazer };
