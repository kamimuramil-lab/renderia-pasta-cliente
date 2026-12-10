'use strict';
// OCULTAR DO CLIENTE (dez/2026): o escritório deixa tudo pronto (o pavimento 2, um ambiente, um documento) e libera quando quiser.
//   planta.oculto / categoria.oculto / documento.oculto = true  -> o CLIENTE não recebe (o escritório continua vendo tudo).
//   O grupo "Sem categoria" também pode: g.semCategoria.oculto (pedido como categoria de id 'sem').
//   .liberadoEm = quando voltou a aparecer -> conta como NOVIDADE para o cliente.
// Quem decide é o servidor: o que está oculto não sai na resposta do link do cliente.
const galeria = require('./galeria');

const LISTAS = {
  planta: (g) => g.plantas || [],
  categoria: (g) => g.categorias || [],
  documento: (g) => (g.hub && g.hub.documentos) || []
};

function definirVisibilidade(caminho, projetoId, { tipo, id, oculto }, licencaUsuario) {
  if (!Object.prototype.hasOwnProperty.call(LISTAS, tipo)) throw new Error('Não sei o que ocultar.');
  const estado = galeria.lerEstado(caminho);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  if (tipo === 'categoria' && id === 'sem' && !g.semCategoria) g.semCategoria = { id: 'sem' };
  const item = tipo === 'categoria' && id === 'sem' ? g.semCategoria : LISTAS[tipo](g).find((x) => x.id === id);
  if (!item) throw new Error('Não encontrei esse item.');
  const agora = new Date().toISOString();
  if (oculto === true) { item.oculto = true; delete item.liberadoEm; } else if (item.oculto) { delete item.oculto; item.liberadoEm = agora; }
  g.atualizadoEm = agora;
  galeria.salvarEstado(caminho, estado);
  return { tipo, id, oculto: item.oculto === true };
}

// A planta de cada foto: a do ícone; foto sem ícone acompanha a maioria do ambiente dela (a mesma regra da apresentação).
function plantaDasFotos(g) {
  const plantas = g.plantas || [];
  const existe = new Set(plantas.map((p) => p.id));
  const maioria = new Map();
  (g.categorias || []).forEach((c) => {
    let melhor = null, n = 0;
    plantas.forEach((p) => {
      const quantas = (g.fotos || []).filter((f) => !f.arquivada && f.categoriaId === c.id && f.plantaId === p.id).length;
      if (quantas > n) { melhor = p.id; n = quantas; }
    });
    if (melhor) maioria.set(c.id, melhor);
  });
  return (f) => (f.plantaId && existe.has(f.plantaId) ? f.plantaId : (maioria.get(f.categoriaId) || null));
}

const maisRecente = (...datas) => datas.filter(Boolean).sort().pop();

// Cópia da galeria só com o que o cliente pode ver.
function visaoDoCliente(g) {
  const plantas = new Map((g.plantas || []).map((p) => [p.id, p]));
  const categorias = new Map((g.categorias || []).map((c) => [c.id, c]));
  const plantaDa = plantaDasFotos(g);
  const fotos = [];
  const comFoto = new Set(), comFotoVisivel = new Set();
  (g.fotos || []).forEach((f) => {
    if (f.categoriaId) comFoto.add(f.categoriaId);
    const planta = plantas.get(plantaDa(f)), categoria = categorias.get(f.categoriaId) || g.semCategoria;
    if ((planta && planta.oculto) || (categoria && categoria.oculto)) return;
    if (f.categoriaId) comFotoVisivel.add(f.categoriaId);
    const liberadoEm = maisRecente(planta && planta.liberadoEm, categoria && categoria.liberadoEm);
    fotos.push(liberadoEm ? { ...f, liberadoEm } : f);
  });
  const visao = {
    ...g,
    fotos,
    plantas: (g.plantas || []).filter((p) => !p.oculto),
    // ambiente que ficou sem nenhuma imagem por causa de um pavimento oculto some junto (senão o cliente veria o nome dele)
    categorias: (g.categorias || []).filter((c) => !c.oculto && !(comFoto.has(c.id) && !comFotoVisivel.has(c.id)))
  };
  delete visao.semCategoria;
  if (g.hub && Array.isArray(g.hub.documentos)) visao.hub = { ...g.hub, documentos: g.hub.documentos.filter((d) => !d.oculto) };
  return visao;
}

module.exports = { definirVisibilidade, visaoDoCliente };
