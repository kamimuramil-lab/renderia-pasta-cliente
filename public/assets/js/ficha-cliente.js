// ficha-cliente.js -- a nota de topo com os dados do cliente, igual em todos os PDFs. CÓPIA IDÊNTICA no site
// (pasta-cliente/public/assets/js) e no programa (skp-to-360-ia/renderer): um teste confere.
// Entrada: { nome, endereco, email, telefone, tipo, metragem, outras } (o que o "Dados do projeto" entende) ou só o nome.
(function (raiz) {
  'use strict';
  const limpo = (v) => String(v == null ? '' : v).trim();

  function partes(cliente) {
    const c = typeof cliente === 'string' ? { nome: cliente } : (cliente || {});
    // outros endereços escritos à mão ("Endereço da obra: ...") também entram
    const extras = (Array.isArray(c.outras) ? c.outras : []).map(limpo).filter((l) => l.toLowerCase().startsWith('endere'));
    const enderecos = [limpo(c.endereco), ...extras].filter(Boolean);
    const contato = [limpo(c.email), limpo(c.telefone)];
    if (limpo(c.tipo) || limpo(c.metragem)) contato.push(`Projeto de ${limpo(c.tipo) || 'Interiores'}${limpo(c.metragem) ? ` · ${limpo(c.metragem)} m²` : ''}`);
    return { nome: limpo(c.nome), enderecos, contato: contato.filter(Boolean) };
  }
  const vazia = (p) => !p.nome && !p.enderecos.length && !p.contato.length;

  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Para os PDFs montados em HTML (estilos no próprio bloco, para não depender da folha de cada um).
  function html(cliente) {
    const p = partes(cliente);
    if (vazia(p)) return '';
    return '<div class="ficha-cliente" style="break-inside:avoid;background:#f5f6f8;border-left:1.2mm solid #4a5562;border-radius:0 1.5mm 1.5mm 0;padding:2.6mm 4mm;margin:2mm 0 4mm;color:#1b1f24;font-size:9pt;line-height:1.45;text-align:left">'
      + '<div style="font-size:7pt;letter-spacing:.12em;text-transform:uppercase;color:#6b737d;font-weight:600">Cliente</div>'
      + (p.nome ? `<div style="font-size:11.5pt;font-weight:600">${esc(p.nome)}</div>` : '')
      + p.enderecos.map((e) => `<div>${esc(e)}</div>`).join('')
      + (p.contato.length ? `<div style="color:#4a525c">${p.contato.map(esc).join(' &nbsp;·&nbsp; ')}</div>` : '')
      + '</div>';
  }

  // Para os PDFs desenhados em canvas. x, y, largura em mm; px converte mm em pixels. Devolve a altura ocupada em mm.
  function desenhar(ctx, cliente, { x, y, largura, px, medir }) {
    const p = partes(cliente);
    if (vazia(p)) return 0;
    const fonte = (pt, peso) => { ctx.font = `${peso || 400} ${px(pt * 25.4 / 72)}px Inter, Arial, sans-serif`; };
    const linhas = [];
    const juntar = (texto, pt, peso, cor) => {
      fonte(pt, peso);
      let atual = '';
      const fecha = () => { if (atual) linhas.push({ texto: atual, pt, peso, cor }); atual = ''; };
      String(texto).split(' ').forEach((palavra) => {
        const tenta = atual ? `${atual} ${palavra}` : palavra;
        if (ctx.measureText(tenta).width <= px(largura - 9)) atual = tenta;
        else { fecha(); atual = palavra; }
      });
      fecha();
    };
    linhas.push({ texto: 'CLIENTE', pt: 7, peso: 700, cor: '#6b737d' });
    if (p.nome) juntar(p.nome, 11.5, 600, '#1b1f24');
    p.enderecos.forEach((e) => juntar(e, 9, 400, '#1b1f24'));
    if (p.contato.length) juntar(p.contato.join('   ·   '), 9, 400, '#4a525c');
    const alturaDe = (l) => l.pt * 25.4 / 72 * 1.45;
    const altura = linhas.reduce((s, l) => s + alturaDe(l), 0) + 5;
    if (!medir) {
      ctx.fillStyle = '#f5f6f8'; ctx.fillRect(px(x), px(y), px(largura), px(altura));
      ctx.fillStyle = '#4a5562'; ctx.fillRect(px(x), px(y), px(1.2), px(altura));
      let cy = y + 2.5;
      linhas.forEach((l) => { fonte(l.pt, l.peso); ctx.fillStyle = l.cor; ctx.fillText(l.texto, px(x + 5), px(cy)); cy += alturaDe(l); });
    }
    return altura;
  }

  const api = { partes, html, desenhar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.FichaCliente = api;
})(typeof window !== 'undefined' ? window : this);
