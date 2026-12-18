// listas-pdf.js -- PDF das NOTAS do projeto e da aba FOTOS. Só arruma os dados no formato do visitas-pdf.js (que desenha a folha,
// com a nota do cliente no topo e os links clicáveis). CÓPIA IDÊNTICA no site e no programa: um teste confere.
(function (raiz) {
  'use strict';
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
  const hoje = () => new Date().toLocaleDateString('en-CA'); // o dia do aparelho, não o de Londres
  const limpo = (v) => String(v == null ? '' : v).trim();
  const nomeDe = (projeto, parte) => `${projeto || 'Projeto'} - ${parte}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';
  const SETORES = { briefing: 'Briefing', projetos: 'Projetos', apresentacao: 'Apresentação', executivo: 'Executivo', orcamentos: 'Orçamentos', fotos: 'Fotos', reunioes: 'Reuniões e Visitas', acompanhamento: 'Reuniões e Visitas', obra: 'Obra', geral: 'Geral' };

  function registroDasNotas(notas, rotuloDoSetor) {
    const blocos = (notas || [])
      .filter((n) => limpo(n.titulo) || limpo(n.texto) || (n.itens || []).some((i) => limpo(i.texto)))
      .map((n) => {
        const meta = [SETORES[n.aba] || '', n.data ? dataBR(n.data) : '', n.prazo ? 'Prazo ' + dataBR(n.prazo) : '', n.feita ? 'Concluída' : ''].filter(Boolean).join('  ·  ');
        return {
          tipo: 'texto', titulo: limpo(n.titulo), // nota não tem título: sem ele a folha mostra só a data e o texto
          texto: [meta, limpo(n.texto)].filter(Boolean).join('\n'),
          checklist: (n.itens || []).map((i) => ({ texto: limpo(i.texto) + (i.status === 'andamento' ? ' (em andamento)' : ''), feito: i.status === 'concluido' }))
        };
      });
    if (!blocos.length) throw new Error('Não há notas para colocar no PDF.');
    return { id: 'notas', etiqueta: 'NOTAS DO PROJETO', loja: rotuloDoSetor || 'Todas as notas', data: hoje(), blocos };
  }

  function registroDasFotos(documentos) {
    const docs = (documentos || []).filter((d) => d.secao === 'visitas').slice().sort((a, b) => String(b.data || b.criadoEm || '').localeCompare(String(a.data || a.criadoEm || '')));
    if (!docs.length) throw new Error('Não há registros de fotos para colocar no PDF.');
    const blocos = docs.map((d) => ({
      tipo: 'texto', titulo: limpo(d.titulo) || 'Registro de fotos',
      texto: [[d.data || d.criadoEm ? dataBR(d.data || d.criadoEm) : '', limpo(d.pavimento)].filter(Boolean).join('  ·  '), limpo(d.observacao), d.url ? '' : 'Ainda sem link.'].filter(Boolean).join('\n'),
      links: d.url ? [{ rotulo: 'Abrir as fotos', url: d.url }] : []
    }));
    return { id: 'fotos', etiqueta: 'FOTOS', loja: 'Registros de fotos', semData: true, data: hoje(), blocos };
  }

  // cab: { nomeProjeto, nomeEscritorio, cliente, logo }
  function gerarNotas(cab, notas, rotuloDoSetor) {
    return raiz.VisitasPdf.gerar(Object.assign({}, cab, { registros: [registroDasNotas(notas, rotuloDoSetor)], nomeArquivo: nomeDe(cab.nomeProjeto, 'Notas') }));
  }
  function gerarFotos(cab, documentos) {
    return raiz.VisitasPdf.gerar(Object.assign({}, cab, { registros: [registroDasFotos(documentos)], nomeArquivo: nomeDe(cab.nomeProjeto, 'Registros de fotos') }));
  }
  function baixar(pdf) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(pdf.blob); a.download = pdf.nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // No celular abre o "compartilhar"; no computador baixa.
  async function entregar(pdf) {
    const arquivo = typeof File === 'function' ? new File([pdf.blob], pdf.nome, { type: 'application/pdf' }) : null;
    if (arquivo && raiz.navigator.canShare && raiz.navigator.canShare({ files: [arquivo] }) && raiz.matchMedia('(pointer: coarse)').matches) {
      try { await raiz.navigator.share({ files: [arquivo] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    baixar(pdf);
  }

  const api = { registroDasNotas, registroDasFotos, gerarNotas, gerarFotos, entregar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.ListasPdf = api;
})(typeof window !== 'undefined' ? window : this);
