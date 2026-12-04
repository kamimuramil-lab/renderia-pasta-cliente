// Folha do relatório de visita de obra para IMPRIMIR ou "Salvar como PDF" no celular (/obra-pdf?l=<link>&r=<relatório>).
// O desenho é o mesmo do PDF do app (obra-relatorio-pdf.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const p = new URLSearchParams(location.search);
  const LINK = p.get('l'); const REL = p.get('r');
  const BASE = `/api/obra/${encodeURIComponent(LINK || '')}`;
  $('voltar').href = `/obra?l=${encodeURIComponent(LINK || '')}${REL ? `&r=${encodeURIComponent(REL)}` : ''}`;
  async function json(caminho) {
    const r = await fetch(BASE + caminho);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'O servidor não respondeu direito.');
    return j;
  }
  async function iniciar() {
    try {
      if (!LINK || !REL) throw new Error('Link incompleto.');
      const [cab, rel] = await Promise.all([json(''), json(`/relatorios/${encodeURIComponent(REL)}`)]);
      const fotos = {};
      rel.relatorio.blocos.filter((b) => b.tipo === 'foto').forEach((b) => { fotos[b.id] = b.url; });
      const m = window.ObraRelatorioPdf.montar({ nomeProjeto: cab.nomeProjeto, nomeEscritorio: cab.nomeEscritorio, cliente: cab.cliente, logo: cab.logoUrl, relatorio: rel.relatorio, fotos });
      $('estiloRelatorio').textContent = m.css;
      $('folha').innerHTML = m.corpo;
      document.title = window.ObraRelatorioPdf.nomeDoArquivo(cab.nomeProjeto, rel.relatorio);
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
