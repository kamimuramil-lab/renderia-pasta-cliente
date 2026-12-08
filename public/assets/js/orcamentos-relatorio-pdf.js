// orcamentos-relatorio-pdf.js -- HTML do relatório de orçamentos (A4 em pé), impresso pelo printToPDF do programa.
// Puro (sem Electron): recebe os dados prontos. A meta só entra se a pessoa pedir (ela é do escritório).
// O MESMO arquivo está em pasta-cliente/public/assets/js/ (um teste confere): o celular desenha o relatório igual ao programa.
(function (raiz) {
const OrcOpcoes = typeof module !== 'undefined' && module.exports ? require('../renderer/orcamentos-opcoes').OrcOpcoes : raiz.OrcOpcoes;

const ROTULOS = { a_fazer: 'À fazer', evf: 'EVF', em_andamento: 'Em andamento', analise_cliente: 'Análise do cliente', fechado: 'Aprovado', recusado: 'Recusado' };
const CORES = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#76b7b2', '#edc948', '#ff9da7', '#9c755f', '#86bcb6', '#a0a0a0'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moeda = (v) => (typeof v === 'number' ? 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '—');
const pct = (v, de) => (de ? Math.round((v / de) * 1000) / 10 : 0);
const soma = (itens) => Math.round(itens.reduce((t, i) => t + (typeof i.valor === 'number' ? i.valor : 0), 0) * 100) / 100;
const imagemSegura = (s) => (typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);

// Categorias com o que entra na opção: a escolhida + o que vale em todas, sem os recusados.
function categoriasDoRelatorio(categorias, itens, opcao) {
  return (categorias || []).map((c) => {
    const dela = (itens || []).filter((i) => i.categoriaId === c.id && OrcOpcoes.entra(i, opcao, itens));
    return { nome: c.nome, itens: dela, total: soma(dela) };
  }).filter((c) => c.itens.length);
}

function nomeDoArquivo(nomeProjeto, opcao) {
  const limpo = String(nomeProjeto || 'Projeto').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `Orçamentos - ${limpo}${opcao ? ' - ' + OrcOpcoes.rotulo(opcao) : ''}`;
}

function montar(o) {
  // Com uma opção só, o relatório não fala em "opção".
  const usadas = OrcOpcoes.usadas(o.itens);
  const escolhida = o.opcao || usadas[0] || 1;
  const opcao = usadas.length > 1 ? escolhida : 0;
  const cats = categoriasDoRelatorio(o.categorias, o.itens, escolhida);
  const total = soma(cats.flatMap((c) => c.itens));
  const meta = o.mostrarMeta && o.meta > 0 ? o.meta : null;
  const escala = Math.max(total, meta || 0);
  const logo = imagemSegura(o.logo);
  const data = (o.quando || new Date()).toLocaleDateString('pt-BR');
  const comValor = cats.filter((c) => c.total > 0);

  const barra = o.mostrarBarra === false || !total ? '' : `<section class="grafico">
    <h2>Distribuição por categoria</h2>
    <div class="barra">${comValor.map((c, n) => `<i style="width:${pct(c.total, escala)}%;background:${CORES[n % CORES.length]}"></i>`).join('')}${meta && total > meta ? `<b style="left:${pct(meta, escala)}%"></b>` : ''}</div>
    <table class="legenda">${comValor.map((c, n) => `<tr><td><i style="background:${CORES[n % CORES.length]}"></i>${esc(c.nome)}</td><td class="n">${String(pct(c.total, total)).replace('.', ',')}%</td><td class="n">${moeda(c.total)}</td></tr>`).join('')}</table>
  </section>`;

  const cartoes = `<div class="cartoes"><div class="cartao"><span>Total${opcao ? ' da ' + OrcOpcoes.rotulo(opcao) : ''}</span><strong>${moeda(total)}</strong></div>${meta ? `<div class="cartao"><span>Meta</span><strong>${moeda(meta)}</strong></div><div class="cartao${total > meta ? ' acima' : ''}"><span>${total > meta ? 'Acima da meta' : 'Disponível'}</span><strong>${moeda(Math.abs(meta - total))}</strong></div>` : ''}</div>`;

  const blocos = cats.map((c) => `<table class="cat"><colgroup><col style="width:38%"><col style="width:27%"><col style="width:17%"><col style="width:18%"></colgroup>
    <thead><tr class="faixa"><th colspan="3">${esc(c.nome)}</th><th class="n">${moeda(c.total)}</th></tr>
    <tr class="colunas"><th>Orçamento</th><th>Observação</th><th>Status</th><th class="n">Valor</th></tr></thead>
    <tbody>${c.itens.map((i) => {
    const apoio = [i.empresa, (i.ambientes || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    const marca = opcao ? `<em class="op ${OrcOpcoes.classe(i)}">${OrcOpcoes.opcaoDe(i) ? OrcOpcoes.rotulo(OrcOpcoes.opcaoDe(i)) : 'Todas as opções'}</em>` : '';
    return `<tr><td>${marca}<strong>${esc(i.item)}</strong>${apoio ? `<small>${apoio}</small>` : ''}</td><td class="obs">${esc(i.observacao)}</td><td>${esc(ROTULOS[i.status] || '')}</td><td class="n">${moeda(i.valor)}</td></tr>`;
  }).join('')}</tbody></table>`).join('');

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 14mm 13mm 18mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #1c2128; font-size: 9.5pt; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
header { display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm; border-bottom: 1.2pt solid #2b3340; padding-bottom: 4mm; }
header img { max-width: 48mm; max-height: 20mm; object-fit: contain; }
header .escritorio { font-size: 11pt; font-weight: 600; }
h1 { font-size: 20pt; font-weight: 300; margin: 6mm 0 1mm; letter-spacing: .02em; }
.sub { color: #5b6573; margin-bottom: 5mm; }
h2 { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .1em; color: #5b6573; margin: 0 0 2.5mm; }
.cartoes { display: flex; gap: 3mm; margin-bottom: 6mm; }
.cartao { flex: 1; border: .6pt solid #aeb6c0; border-radius: 2mm; padding: 3mm 4mm; }
.cartao span { display: block; font-size: 8pt; color: #5b6573; }
.cartao strong { font-size: 14pt; }
.cartao.acima { border-color: #b3261e; color: #b3261e; }
.grafico { margin-bottom: 6mm; break-inside: avoid; }
.barra { position: relative; display: flex; height: 6mm; border-radius: 3mm; overflow: hidden; background: #e6e9ee; margin-bottom: 3mm; }
.barra i { display: block; height: 100%; }
.barra b { position: absolute; top: 0; bottom: 0; right: 0; border-left: 1.4pt solid #1c2128; background: repeating-linear-gradient(135deg, rgba(179,38,30,.9) 0 4px, rgba(179,38,30,.35) 4px 8px); }
table { width: 100%; border-collapse: collapse; }
.legenda td { padding: .8mm 0; border-bottom: .4pt solid #e1e5ea; }
.legenda td i { display: inline-block; width: 2.6mm; height: 2.6mm; border-radius: .7mm; margin-right: 2mm; }
.n { text-align: right; white-space: nowrap; }
.cat { margin-bottom: 5mm; border: .6pt solid #aeb6c0; table-layout: fixed; }
.cat thead { display: table-header-group; }
.cat tr { break-inside: avoid; }
.faixa th { background: #eef1f4; color: #2b3340; text-align: left; font-size: 10pt; padding: 2mm 3mm; border-left: 1.3mm solid #7a8796; }
.faixa th.n { text-align: right; border-left: 0; }
.colunas th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #5b6573; padding: 1.5mm 3mm; border-bottom: .6pt solid #aeb6c0; font-weight: 600; }
.colunas th.n { text-align: right; }
.cat td { padding: 2mm 3mm; vertical-align: top; border-bottom: .4pt solid #e1e5ea; overflow-wrap: anywhere; }
.cat td small { display: block; color: #5b6573; font-size: 8pt; }
.cat em.op { display: inline-block; margin: 0 0 1mm; padding: .2mm 2mm; border-radius: 3mm; font-style: normal; font-size: 7pt; font-weight: 600; color: #fff; background: #6b7480; }
.cat em.op + strong { display: block; }
.cat em.op.op-1 { background: #2f6fd0; } .cat em.op.op-2 { background: #2e8b4f; } .cat em.op.op-3 { background: #b85c00; } .cat em.op.op-4 { background: #7a4bb5; }
.obs { white-space: pre-line; color: #3d4550; font-size: 8.5pt; }
.total { display: flex; justify-content: space-between; align-items: baseline; border-top: 1.2pt solid #2b3340; padding-top: 3mm; font-size: 12pt; break-inside: avoid; }
.total strong { font-size: 15pt; }
.nota { color: #7a8390; font-size: 8pt; margin-top: 4mm; }
</style></head><body>
<header><div>${logo ? `<img src="${logo}" alt="">` : ''}</div><div class="escritorio">${esc(o.nomeEscritorio)}</div></header>
<h1>Relatório de orçamentos${opcao ? ' · ' + OrcOpcoes.rotulo(opcao) : ''}</h1>
<div class="sub">${[o.nomeProjeto, data].filter(Boolean).map(esc).join(' · ')}</div>
${(typeof module !== 'undefined' && module.exports ? (() => { try { return require('../renderer/ficha-cliente'); } catch (e) { return require('./ficha-cliente'); } })() : raiz.FichaCliente).html(o.cliente)}
${cartoes}${barra}${blocos}
<div class="total"><span>Total geral</span><strong>${moeda(total)}</strong></div>
<div class="nota">Orçamentos recusados não entram. Os valores podem variar conforme a data de emissão e a forma de pagamento negociada com cada fornecedor.</div>
</body></html>`;
  return { html, total, categorias: cats.length };
}

const rodape = (nomeProjeto) => `<div style="width:100%;font-size:7pt;color:#7a8390;padding:0 13mm;display:flex;justify-content:space-between;font-family:'Segoe UI',Arial;"><span>${esc(nomeProjeto)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

const api = { montar, rodape, nomeDoArquivo, categoriasDoRelatorio };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else raiz.OrcRelatorioPdf = api;
})(typeof window !== 'undefined' ? window : this);
