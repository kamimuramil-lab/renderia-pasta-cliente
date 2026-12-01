// texto-com-links.js -- links dentro das mensagens: viram um "🔗 loja.com.br/…/produto" curto, que dá pra abrir e copiar, sem
// estourar a tela. O texto gravado NÃO muda: é só o jeito de mostrar. (CÓPIA IDÊNTICA no programa e em
// pasta-cliente/public/assets/js/ -- um teste confere.)
(function (raiz) {
  const REGEX_LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  const escapar = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Pontuação no fim da frase não faz parte do link; ")" só fica se o link abriu um "(".
  function aparar(link) {
    let t = link;
    for (;;) {
      const ultimo = t.slice(-1);
      if ('.,;:!?'.includes(ultimo) || (ultimo === ']' && !t.includes('[')) || (ultimo === ')' && t.split(')').length > t.split('(').length)) t = t.slice(0, -1);
      else return t;
    }
  }

  // Nome curto: o site e, se houver, o fim do caminho (pra distinguir dois produtos da mesma loja).
  function rotuloDoLink(url) {
    try {
      const u = new URL(url);
      const site = u.hostname.replace(/^www\./i, '');
      const partes = u.pathname.split('/').filter(Boolean);
      if (!partes.length) return site;
      let fim = partes[partes.length - 1];
      try { fim = decodeURIComponent(fim); } catch (e) { /* fica como veio */ }
      if (fim.length > 28) fim = fim.slice(0, 27) + '…';
      return `${site}/${partes.length > 1 ? '…/' : ''}${fim}`;
    } catch (e) {
      return url.length > 40 ? url.slice(0, 39) + '…' : url;
    }
  }

  // Quebra o texto em pedaços: { link: false, texto } ou { link: true, texto (como foi escrito), url, rotulo }.
  function partes(texto) {
    const t = String(texto === undefined || texto === null ? '' : texto);
    const saida = [];
    let fim = 0;
    for (const achado of t.matchAll(REGEX_LINK)) {
      const escrito = aparar(achado[0]);
      const url = /^www\./i.test(escrito) ? 'https://' + escrito : escrito;
      let valido = false;
      try { const u = new URL(url); valido = u.hostname.includes('.') || u.hostname === 'localhost'; } catch (e) { valido = false; }
      if (!valido) continue;
      if (achado.index > fim) saida.push({ link: false, texto: t.slice(fim, achado.index) });
      saida.push({ link: true, texto: escrito, url, rotulo: rotuloDoLink(url) });
      fim = achado.index + escrito.length;
    }
    if (fim < t.length) saida.push({ link: false, texto: t.slice(fim) });
    return saida;
  }

  // Site do cliente: link de verdade, em outra aba.
  const htmlSite = (texto) => partes(texto).map((p) => (p.link
    ? `<a class="link-texto" href="${escapar(p.url)}" title="${escapar(p.url)}" target="_blank" rel="noopener noreferrer">🔗 ${escapar(p.rotulo)}</a>`
    : escapar(p.texto))).join('');

  // Programa: abrir vai pelo navegador do computador; "Copiar link" copia o endereço inteiro.
  const htmlApp = (texto) => partes(texto).map((p) => (p.link
    ? `<span class="link-msg"><button type="button" class="link-msg-abrir" data-link-abrir="${escapar(p.url)}" title="${escapar(p.url)}">🔗 ${escapar(p.rotulo)}</button><button type="button" class="link-msg-copiar" data-link-copiar="${escapar(p.url)}" title="Copiar o endereço inteiro">Copiar link</button></span>`
    : escapar(p.texto))).join('');

  // Uma linha só (lista do sino): sem botões, com os links encurtados.
  const resumo = (texto) => partes(texto).map((p) => (p.link ? '🔗 ' + p.rotulo : p.texto)).join('').replace(/\s+/g, ' ').trim();

  const api = { partes, rotuloDoLink, htmlSite, htmlApp, resumo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.TextoComLinks = api;
})(typeof window !== 'undefined' ? window : globalThis);
