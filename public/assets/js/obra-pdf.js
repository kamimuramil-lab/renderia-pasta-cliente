// Folha do relatório de visita de obra para IMPRIMIR ou "Salvar como PDF" no celular (/obra-pdf?l=<link>&r=<relatório>).
// O desenho é o mesmo do PDF do app (obra-relatorio-pdf.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const p = new URLSearchParams(location.search);
  const LINK = p.get('l'); const REL = p.get('r');
  const IDS = String(REL || '').split(',').filter(Boolean).slice(0, 40);
  const BASE = `/api/obra/${encodeURIComponent(LINK || '')}`;
  $('voltar').href = `/obra?l=${encodeURIComponent(LINK || '')}${IDS.length === 1 ? `&r=${encodeURIComponent(IDS[0])}` : ''}`;
  async function json(caminho) {
    const r = await fetch(BASE + caminho);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'O servidor não respondeu direito.');
    return j;
  }
  async function iniciar() {
    try {
      if (!LINK || !REL) throw new Error('Link incompleto.');
      const cab = await json('');
      const ops = [];
      for (const id of IDS) {
        const rel = (await json(`/relatorios/${encodeURIComponent(id)}`)).relatorio;
        const fotos = {};
        rel.blocos.filter((b) => b.tipo === 'foto').forEach((b) => { fotos[b.id] = b.url; });
        ops.push({ nomeProjeto: cab.nomeProjeto, nomeEscritorio: cab.nomeEscritorio, cliente: cab.cliente, logo: cab.logoUrl, relatorio: rel, fotos });
      }
      const m = ops.length === 1 ? window.ObraRelatorioPdf.montar(ops[0]) : window.ObraRelatorioPdf.montarVarios(ops);
      $('estiloRelatorio').textContent = m.css;
      $('folha').innerHTML = m.corpo;
      document.title = ops.length === 1 ? window.ObraRelatorioPdf.nomeDoArquivo(cab.nomeProjeto, ops[0].relatorio) : window.ObraRelatorioPdf.nomeDeVarios(cab.nomeProjeto, ops.map((o) => o.relatorio));
      const imgs = Array.from(document.querySelectorAll('#folha img'));
      $('estado').textContent = imgs.length ? 'Carregando as fotos…' : '';
      await Promise.all(imgs.map((im) => (im.complete ? null : new Promise((ok) => { im.onload = ok; im.onerror = ok; }))));
      $('estado').textContent = '';
      $('imprimir').disabled = false;
      window.__obraPdfPronto = true;
    } catch (e) { $('estado').textContent = e.message; }
  }
  $('imprimir').addEventListener('click', () => window.print());
  iniciar();
})();
