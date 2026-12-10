// Hub do cliente (nov/2026): primeira tela do projeto quando o arquiteto montou conteúdo de hub (dados do projeto,
// documentos ou capa). Projeto SEM conteúdo de hub abre direto a galeria/planta, como sempre foi.
// Usa `estado`, `escapeHtml`, `mostrarTelaGaleriaDaPlanta` do main.js (carregado depois; só chamados em clique/entrada).
// Os links externos (Tour virtual, Dashboard) continuam no modelo de dados, mas NÃO aparecem aqui por decisão do Rodrigo:
// o tour 360° agora faz parte do "Projeto criativo" (a pasta do cliente que mostra planta, imagens e 360° sem link externo).
(function () {
  const ICONES = {
    planta_original: 'M3 3h18v18H3zM9 3v8h12M9 11v10',
    conceitual: 'M12 3l9 6-9 6-9-6zM3 15l9 6 9-6',
    criativo: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    executivo: 'M3 17L17 3l4 4L7 21H3zM14 6l4 4',
    visitas: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
    memorial: 'M4 4h16v16H4zM4 10h16M4 15h16M10 10v10'
  };
  const TITULOS = { planta_original: 'Planta original', conceitual: 'Projeto conceitual', executivo: 'Projeto executivo', visitas: 'Fotos' };
  const ROTULO_STATUS = { ATUAL: 'ATUAL', REVISAO: 'REVISÃO', ANTIGA: 'ANTIGA' };
  const CHAVE_TEMA = 'renderia_tema_hub';
  const ICONE_SOL = 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1';
  const ICONE_LUA = 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z';

  let galeriaAtual = null;
  let secaoAberta = null; // null = tela inicial do hub

  const el = (id) => document.getElementById(id);
  const esc = (s) => escapeHtml(String(s == null ? '' : s));
  const svg = (d, tam) => `<svg width="${tam || 22}" height="${tam || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  // Só deixa passar http/https (a validação principal é no servidor; aqui é a segunda camada).
  function hrefSeguro(url) {
    try { const u = new URL(url); return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null; } catch (e) { return null; }
  }

  function hubDe(galeria) { return (galeria && galeria.hub) || { dadosProjeto: '', links: {}, gruposExecutivo: [], documentos: [] }; }
  // A aba Fotos não tem revisão nem status: todo link vale igual (mesmo um que tenha ficado marcado como antigo no passado).
  const SEM_VERSOES = 'visitas';
  function documentosDaSecao(galeria, secao) {
    const docs = hubDe(galeria).documentos.filter((d) => d.secao === secao);
    return secao === SEM_VERSOES ? docs.map((d) => ({ ...d, status: 'ATUAL' })) : docs;
  }
  function fotosValidas(galeria) { return (galeria.fotos || []).filter((f) => !f.arquivada); }

  // Tem hub quando há dados do projeto, documentos ou capa. Só links não conta (eles não aparecem aqui).
  function temConteudo(galeria) {
    const h = hubDe(galeria);
    return !!(h.dadosProjeto || (h.documentos && h.documentos.length) || h.capaFotoId || memorialDe(galeria).itens.length);
  }

  // ---------- Novidades por aba: a bolinha com número no cartão (o que mudou desde que o CLIENTE abriu cada aba) ----------
  // Quem guarda "o que o cliente já viu" é o SERVIDOR (por projeto, vale pra qualquer aparelho dele) e manda pronto em
  // `galeria.novidadesCliente` = { aba: [{ id, tag: 'NOVO' | 'ATUALIZADO' }] }. O escritório vendo pelo dashboard (modo escritório) enxerga
  // as MESMAS bolinhas, só olhando (não marca nada como visto). Abrir a aba avisa o servidor, e a bolinha dela some.
  const secoesVistas = new Set(); // abas abertas nesta visita: a bolinha some, mas o "NOVO" dos itens fica até recarregar
  const novidadesDe = (aba) => ((galeriaAtual && galeriaAtual.novidadesCliente && galeriaAtual.novidadesCliente[aba]) || []);
  const contagemNovidades = (aba) => (secoesVistas.has(aba) ? 0 : novidadesDe(aba).length);
  function registrarVisto(aba) {
    if (!galeriaAtual || secoesVistas.has(aba)) return;
    secoesVistas.add(aba);
    if (galeriaAtual.modoEscritorio) return; // o escritório só olha
    try { chamarAPI(`/api/cliente/${LINK_TOKEN}/visto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secao: aba }) }).catch(() => {}); } catch (e) { /* só a marca de "visto" */ }
  }
  const tagNovidade = (aba, id) => { const n = novidadesDe(aba).find((x) => x.id === id); return n ? n.tag : ''; };
  const htmlTag = (aba, id) => { const tg = tagNovidade(aba, id); return tg ? `<span class="hub-novo">${tg}</span>` : ''; };

  // ---------- Tema claro/escuro: segue o aparelho; o botão do topo troca e fica lembrado neste dispositivo ----------
  function lerTemaSalvo() { try { const t = localStorage.getItem(CHAVE_TEMA); return (t === 'claro' || t === 'escuro') ? t : null; } catch (e) { return null; } }
  function salvarTema(t) { try { localStorage.setItem(CHAVE_TEMA, t); } catch (e) { /* sem armazenamento: vale só nesta visita */ } }
  const aparelhoClaro = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  const temaEfetivo = () => lerTemaSalvo() || (aparelhoClaro() ? 'claro' : 'escuro');
  // O tema vale pra página toda (login, hub, galeria, planta) e os botões sol/lua ficam em cada topo (.btn-tema).
  // Projeto com tema próprio (tema-projeto.js): quem manda no claro/escuro é a paleta, e o botão alterna entre os fundos de 60% e 30%.
  const temaDoProjeto = () => (window.TemaProjeto && window.TemaProjeto.ativo() ? window.TemaProjeto : null);
  function aplicarTema() {
    const projeto = temaDoProjeto();
    const salvo = projeto ? (projeto.claro() ? 'claro' : 'escuro') : lerTemaSalvo();
    if (salvo) document.body.dataset.tema = salvo; else delete document.body.dataset.tema;
    const claro = projeto ? projeto.claro() : temaEfetivo() === 'claro';
    document.querySelectorAll('.btn-tema').forEach((b) => {
      b.innerHTML = svg(claro ? ICONE_LUA : ICONE_SOL, 18); // mostra pra onde vai trocar
      b.title = claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro';
    });
  }
  document.querySelectorAll('.btn-tema').forEach((b) => b.addEventListener('click', () => {
    if (temaDoProjeto()) { window.TemaProjeto.alternar(); return; } // não mexe na escolha claro/escuro dos outros projetos
    salvarTema(temaEfetivo() === 'claro' ? 'escuro' : 'claro'); aplicarTema();
  }));
  document.addEventListener('renderia:tema', aplicarTema);
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(aplicarTema);
  }
  aplicarTema(); // já na abertura: aplica a escolha lembrada (o login também segue o tema)

  // ---------- Tela inicial: capa + dados do projeto + cartões ----------
  function capaHtml(g) {
    const h = hubDe(g);
    const logoUrl = g.marcaDagua && g.marcaDagua.url && g.marcaDagua.ativa !== false ? g.marcaDagua.url : null; // o logo das configurações do RENDERIA (respeita "Exibir logo" do projeto)
    return `<div class="hub-capa ${h.capaUrl ? 'com-foto' : ''}">
      ${h.capaUrl ? `<img class="hub-capa-img" src="${esc(h.capaUrl)}" alt="">` : ''}
      ${logoUrl ? `<img class="hub-capa-logo" src="${esc(logoUrl)}" alt="">` : ''}
      <div class="hub-capa-conteudo">
        <div class="hub-capa-titulo">${esc(g.nomeProjeto)}</div>
      </div>
    </div>`;
  }

  // Cartão sem nada dentro fica apagado e sem clique (aria-disabled), em vez de sumir.
  function cartao({ id, icone, titulo, detalhe, acao, ativo, novidade }) {
    const bolinha = novidade > 0 ? `<span class="hub-bolinha" title="${novidade} ${novidade === 1 ? 'novidade' : 'novidades'} desde a sua última visita">${novidade > 99 ? '99+' : novidade}<span class="hub-bolinha-leitor"> ${novidade === 1 ? 'novidade' : 'novidades'}</span></span>` : '';
    const corpo = `${bolinha}<span class="hub-card-icone">${svg(icone)}</span><span class="hub-card-titulo">${esc(titulo)}</span><span class="hub-card-detalhe">${esc(detalhe)}</span>`;
    if (!ativo) return `<div class="hub-card desabilitado" data-card="${esc(id)}" aria-disabled="true">${corpo}</div>`;
    return `<button class="hub-card" data-card="${esc(id)}" data-hub-acao="${esc(acao)}">${corpo}</button>`;
  }

  function renderizarInicio() {
    const g = galeriaAtual;
    const h = hubDe(g);
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    const cartoes = [];
    ['planta_original', 'conceitual'].forEach((id) => {
      const n = documentosDaSecao(g, id).length;
      cartoes.push(cartao({ id, icone: ICONES[id], titulo: TITULOS[id], ativo: n > 0, acao: 'secao:' + id, novidade: contagemNovidades(id), detalhe: n ? plural(n, 'documento', 'documentos') : 'Em breve' }));
    });
    // Projeto criativo = a pasta do cliente de sempre: planta com ícones, imagens e 360°, tudo dentro do RENDERIA.
    const validas = fotosValidas(g);
    const n360 = validas.filter((f) => f.tipo === '360').length;
    const imagens = validas.filter((f) => f.tipo !== '360'); // a foto usada como capa de ambiente também é uma imagem (aparece e se aprova depois da capa)
    const aprov = imagens.filter((f) => f.aprovada).length;
    const partes = [plural(imagens.length, 'imagem', 'imagens')];
    if (n360) partes.push(`${n360} em 360°`);
    cartoes.push(cartao({ id: 'criativo', icone: ICONES.criativo, titulo: 'Projeto criativo', ativo: validas.length > 0, acao: 'criativo', novidade: contagemNovidades('criativo'),
      detalhe: validas.length ? `${partes.join(' · ')} · ${aprov} aprovada${aprov === 1 ? '' : 's'}` : 'Em breve' }));
    // Linha de baixo, nesta ordem: Fotos, Projeto executivo e Memorial de itens.
    ['visitas', 'executivo'].forEach((id) => {
      const n = documentosDaSecao(g, id).filter((d) => d.status !== 'ANTIGA').length;
      const total = documentosDaSecao(g, id).length;
      cartoes.push(cartao({ id, icone: ICONES[id], titulo: TITULOS[id], ativo: total > 0, acao: 'secao:' + id, novidade: contagemNovidades(id), detalhe: total ? plural(n, 'documento', 'documentos') : 'Em breve' }));
    });
    // Memorial de itens: o servidor só manda `disponivel` quando o dono tem o recurso; sem ele o cartão nem aparece.
    // Com o recurso e nenhum item ainda, aparece apagado "Em breve" (igual ao Projeto executivo).
    const mem = memorialDe(g);
    const nMem = mem.itens.length;
    if (nMem > 0 || mem.disponivel === true) cartoes.push(cartao({ id: 'memorial', icone: ICONES.memorial, titulo: 'Memorial de itens', ativo: nMem > 0, acao: 'secao:memorial', novidade: contagemNovidades('memorial'), detalhe: nMem > 0 ? plural(nMem, 'item', 'itens') : 'Em breve' }));

    el('hubConteudo').innerHTML = `${capaHtml(g)}
      <div class="hub-corpo">
        ${h.dadosProjeto ? `<div class="hub-dados">${window.DadosProjeto ? window.DadosProjeto.htmlDosDados(h.dadosProjeto, esc) : esc(h.dadosProjeto)}</div>` : ''}
        <div class="hub-grid">${cartoes.join('')}</div>
        ${window.AjudaCliente ? window.AjudaCliente.htmlRodape(g.nomeEscritorio, g.contatosEscritorio, g.nomeProjeto) : ''}
      </div>`;
    el('hubConteudo').querySelectorAll('[data-hub-acao]').forEach((b) => b.addEventListener('click', () => executarAcao(b.dataset.hubAcao)));
    if (window.PaginasDoProjeto) window.PaginasDoProjeto.colocarAtalhos(el('hubConteudo').querySelector('.hub-grid'), g);
  }

  function executarAcao(acao) {
    if (acao === 'criativo') {
      registrarVisto('criativo');
      fechar();
      if (window.PlantaCliente && window.PlantaCliente.temPlantaUtil(galeriaAtual)) window.PlantaCliente.abrir();
      else mostrarTelaGaleriaDaPlanta();
      return;
    }
    if (acao.startsWith('secao:')) { secaoAberta = acao.slice(6); renderizar(); window.scrollTo(0, 0); }
  }

  // ---------- Compartilhar o link de um documento: copia e avisa "Link copiado!" ----------
  const ICONE_COMPARTILHAR = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
  let temporizadorAvisoCopiado = null;
  function avisarCopiado(texto, erro) {
    let a = document.getElementById('avisoCopiado');
    if (!a) { a = document.createElement('div'); a.id = 'avisoCopiado'; a.className = 'aviso-copiado'; a.setAttribute('role', 'status'); a.setAttribute('aria-live', 'polite'); document.body.appendChild(a); }
    a.textContent = texto;
    a.classList.toggle('erro', !!erro);
    a.classList.add('visivel');
    clearTimeout(temporizadorAvisoCopiado);
    temporizadorAvisoCopiado = setTimeout(() => a.classList.remove('visivel'), 2200);
  }
  async function copiarTexto(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(texto); return; } catch (e) { /* permissão negada (navegador embutido, alguns celulares): tenta o caminho antigo abaixo */ }
    }
    const t = document.createElement('textarea'); // navegador sem a API, página sem https ou permissão negada: caminho antigo
    t.value = texto; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand && document.execCommand('copy');
    t.remove();
    if (!ok) throw new Error('sem permissão para copiar');
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-compartilhar]');
    if (!b) return;
    const url = hrefSeguro(b.getAttribute('data-compartilhar'));
    if (!url) return;
    const formato = b.getAttribute('data-formato');
    try { await copiarTexto(url); avisarCopiado(formato ? `Link do ${formato} copiado!` : 'Link copiado!'); }
    catch (err) { avisarCopiado('Não consegui copiar o link.', true); }
  });

  // ---------- Lista de documentos de uma seção ----------
  function linhaDocumento(d) {
    const href = hrefSeguro(d.url);
    const hrefDwg = d.secao === SEM_VERSOES ? null : hrefSeguro(d.urlDwg); // DWG: mesmo documento e revisão, outro formato
    const compartilhar = href || hrefDwg;
    // Um botão de compartilhar para cada formato: copia o link do PDF ou o do DWG, conforme o botão tocado.
    const botaoCompartilhar = (url, formato) => `<button type="button" class="hub-doc-compartilhar" data-compartilhar="${esc(url)}" data-formato="${esc(formato)}" title="Copiar o link do ${esc(formato)} para compartilhar" aria-label="Copiar o link do ${esc(formato)}">${ICONE_COMPARTILHAR}</button>`;
    const status = ROTULO_STATUS[d.status] || d.status;
    return `<div class="hub-doc status-${esc(String(d.status).toLowerCase())}">
      <div class="hub-doc-info">
        <div class="hub-doc-titulo">${esc(d.titulo)}${htmlTag(d.secao, d.id)}</div>
        <div class="hub-doc-meta">
          ${/^\d{4}-\d{2}-\d{2}$/.test(d.data || '') ? `<span>${esc(d.data.split('-').reverse().join('/'))}</span>` : ''}
          ${d.pavimento ? `<span>${esc(d.pavimento)}</span>` : ''}
          ${d.secao === SEM_VERSOES ? '' : `<span>REV.${esc(d.revisao)}</span>
          <span class="hub-selo hub-selo-${esc(String(d.status).toLowerCase())}">${esc(status)}</span>`}
        </div>
        ${d.observacao ? `<div class="hub-doc-obs"><span class="hub-doc-obs-rotulo">${d.secao === SEM_VERSOES ? 'Observação' : `Observação da REV.${esc(d.revisao)}`}</span>${esc(d.observacao)}</div>` : ''}
      </div>
      ${compartilhar ? `<div class="hub-doc-botoes">${href ? `<span class="hub-doc-par"><a class="hub-doc-abrir" data-status="${esc(d.status)}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${hrefDwg ? 'PDF' : 'Abrir'} ↗</a>${botaoCompartilhar(href, 'PDF')}</span>` : ''}
      ${hrefDwg ? `<span class="hub-doc-par"><a class="hub-doc-abrir hub-doc-dwg" data-status="${esc(d.status)}" href="${esc(hrefDwg)}" target="_blank" rel="noopener noreferrer" title="Arquivo em DWG (mesma revisão)">DWG ↗</a>${botaoCompartilhar(hrefDwg, 'DWG')}</span>` : ''}
      ${href && (d.secao === 'planta_original' || d.secao === 'conceitual') ? `<button type="button" class="hub-doc-abrir so-escritorio" data-apresentar="${esc(d.id)}" title="Apresentar este arquivo numa lousa">Apresentar</button>` : ''}</div>` : ''}
      ${d.resumo ? resumoDoDocumento(d) : ''}
      ${d.secao === 'conceitual' || d.secao === 'planta_original' ? anotacoesDoDocumento(d) : ''}
    </div>`;
  }

  // Resumo da revisão (texto longo do arquiteto): nasce fechado; continua aberto quando a lista é redesenhada.
  const resumosAbertos = new Set();
  function resumoDoDocumento(d) {
    return `<details class="hub-doc-resumo" data-resumo="${esc(d.id)}"${resumosAbertos.has(d.id) ? ' open' : ''}><summary>O que mudou nesta revisão</summary><div class="hub-doc-resumo-texto">${textoDoResumo(d.resumo)}</div></details>`;
  }
  // Escrita igual à do WhatsApp: *negrito*, linha inteira entre asteriscos = título, "- " no começo = item de lista.
  // Tudo passa por esc() ANTES de virar marcação: nada do que for digitado vira HTML.
  function textoDoResumo(texto) {
    const negrito = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
    const partes = [];
    let itens = [];
    let paragrafo = [];
    const fecharLista = () => { if (itens.length) partes.push(`<ul>${itens.map((i) => `<li>${negrito(i)}</li>`).join('')}</ul>`); itens = []; };
    const fecharParagrafo = () => { if (paragrafo.length) partes.push(`<p>${paragrafo.map(negrito).join('<br>')}</p>`); paragrafo = []; };
    String(texto || '').split('\n').forEach((bruta) => {
      const linha = bruta.trim();
      const item = linha.match(/^[-•]\s+(.*)$/);
      const titulo = linha.match(/^\*([^*]+)\*:?$/);
      if (item) { fecharParagrafo(); itens.push(item[1]); return; }
      if (!linha) { fecharParagrafo(); fecharLista(); return; }
      if (titulo) { fecharParagrafo(); fecharLista(); partes.push(`<h4>${esc(titulo[1])}</h4>`); return; }
      fecharLista(); paragrafo.push(linha);
    });
    fecharParagrafo(); fecharLista();
    return partes.join('');
  }
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d || !d.dataset || !d.dataset.resumo) return;
    if (d.open) resumosAbertos.add(d.dataset.resumo); else resumosAbertos.delete(d.dataset.resumo);
  }, true);

  // Anotações do cliente na planta original e no projeto conceitual. No modo escritório (só leitura) aparece a lista, sem o campo de escrever.
  const anotacoesAbertas = new Set();
  const quando = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); };
  function anotacoesDoDocumento(d) {
    const lista = d.comentarios || [];
    const soLeitura = !!(galeriaAtual && galeriaAtual.modoEscritorio);
    if (soLeitura && !lista.length) return '';
    const aberta = anotacoesAbertas.has(d.id);
    const botao = `<button type="button" class="hub-doc-anotar" data-anotar="${esc(d.id)}" aria-expanded="${aberta}">${lista.length ? `Anotações (${lista.length})` : 'Escrever uma anotação'}</button>`;
    if (!aberta) return `<div class="hub-doc-anotacoes">${botao}</div>`;
    const itens = lista.map((c) => `<div class="comentario-item"><span class="comentario-revisao">${esc(quando(c.criadoEm))}${c.editadoEm ? ` · editada em ${esc(quando(c.editadoEm))}` : ''}${soLeitura ? '' : `<button type="button" class="hub-doc-apagar" data-editar-anotacao="${esc(c.id)}" data-doc="${esc(d.id)}">Editar</button><button type="button" class="hub-doc-apagar" data-apagar-anotacao="${esc(c.id)}" data-doc="${esc(d.id)}">Apagar</button>`}</span>${window.TextoComLinks.htmlSite(c.texto)}</div>`).join('');
    const campo = soLeitura ? '' : `<div class="hub-doc-escrever"><textarea rows="2" maxlength="2000" placeholder="O que você quer comentar ou mudar neste projeto?" aria-label="Sua anotação"></textarea><button type="button" class="hub-doc-abrir" data-enviar-anotacao="${esc(d.id)}">Enviar</button></div>`;
    return `<div class="hub-doc-anotacoes">${botao}${itens}${campo}</div>`;
  }

  // ATUAL primeiro, depois REVISÃO; ANTIGA fica recolhida pra ninguém usar sem querer.
  function blocoDocumentos(docs) {
    const ordem = { ATUAL: 0, REVISAO: 1, ANTIGA: 2 };
    const porNome = (a, b) => (a.pavimento || '').localeCompare(b.pavimento || '', 'pt-BR') || a.titulo.localeCompare(b.titulo, 'pt-BR');
    // Ordem escolhida pelo arquiteto (setinhas ▲▼ no app) vale primeiro; o que ainda não tem ordem segue a de sempre.
    const posicao = (d) => (typeof d.ordem === 'number' ? d.ordem : 1e9);
    const vigentes = docs.filter((d) => d.status !== 'ANTIGA').sort((a, b) => (posicao(a) - posicao(b)) || (ordem[a.status] - ordem[b.status]) || porNome(a, b));
    const antigas = docs.filter((d) => d.status === 'ANTIGA').sort((a, b) => (posicao(a) - posicao(b)) || b.revisao - a.revisao || porNome(a, b));
    return `${vigentes.map(linhaDocumento).join('')}
      ${antigas.length ? `<details class="hub-antigas"><summary>Versões antigas (${antigas.length}) — não usar para execução</summary>${antigas.map(linhaDocumento).join('')}</details>` : ''}`;
  }

  // ---------- Memorial de itens: uma tabela por setor, com a foto do produto (sem valores; isso nunca chega aqui) ----------
  function memorialDe(galeria) { return (galeria && galeria.memorial && Array.isArray(galeria.memorial.itens)) ? galeria.memorial : { itens: [], setores: [] }; }

  function linhaMemorial(i) {
    const href = i.link ? hrefSeguro(i.link) : null;
    const fotos = fotosDoItem(i);
    const foto = i.fotoUrl ? `<button class="mem-foto" data-mem-item="${esc(i.id)}" data-mem-idx="0" title="Ampliar"><img src="${esc(i.fotoUrl)}" alt="${esc(i.item)}" loading="lazy"></button>${miniaturasExtras(i, fotos)}` : '<span class="mem-sem-foto">—</span>';
    const selo = ''; // o memorial não mostra status
    const amb = (i.ambientes || []).map((a) => `<span class="mem-amb">${esc(a)}</span>`).join('') || '—';
    return `<tr data-mem-id="${esc(i.id)}">
      <td data-rotulo="Nº">${esc(i.numero)}</td>
      <td data-rotulo="Foto" class="mem-col-foto">${foto}</td>
      <td data-rotulo="Item" class="mem-col-item"><b>${esc(i.item)}</b>${htmlTag('memorial', i.id)}${selo}${href ? `<br><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Ver produto ↗</a>` : ''}</td>
      <td data-rotulo="Ambiente">${amb}</td>
      <td data-rotulo="Empresa">${esc(i.empresa) || '—'}</td>
      <td data-rotulo="Especificações" class="mem-texto">${esc(i.especificacoes) || '—'}</td>
      <td data-rotulo="Dimensões" class="mem-texto">${esc(i.dimensoes) || '—'}</td>
      <td data-rotulo="Qtd.">${esc(i.quantidade) || '—'}</td>
    </tr>`;
  }

  // Todas as fotos do item (a capa primeiro, depois as extras).
  function fotosDoItem(i) { return [i.fotoUrl, ...((i.fotosExtras || []).map((f) => f.url))].filter(Boolean); }
  // Miniaturas das fotos extras (a capa é a imagem principal): tocar abre a foto ampliada naquela posição.
  function miniaturasExtras(i, fotos) {
    const extras = fotos.slice(1);
    return extras.length ? `<div class="mem-miniaturas">${extras.map((u, k) => `<button type="button" class="mem-mini" data-mem-item="${esc(i.id)}" data-mem-idx="${k + 1}" title="Ampliar"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : '';
  }
  // Foto ampliada: com mais de uma foto no item, setas (‹ ›, teclado e toque) passam de uma pra outra.
  function ampliarFotoMemorial(urls, inicio) {
    const lista = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
    if (!lista.length) return;
    let pos = Math.min(Math.max(0, inicio || 0), lista.length - 1);
    const fundo = document.createElement('div');
    fundo.className = 'mem-ampliada';
    const desenhar = () => {
      fundo.innerHTML = `<img src="${esc(lista[pos])}" alt="">${lista.length > 1 ? `<button type="button" class="mem-seta-foto ant" aria-label="Foto anterior">‹</button><button type="button" class="mem-seta-foto prox" aria-label="Próxima foto">›</button><span class="mem-contador-foto">${pos + 1} / ${lista.length}</span>` : ''}`;
    };
    const ir = (d) => { pos = (pos + d + lista.length) % lista.length; desenhar(); };
    const fechar = () => { fundo.remove(); document.removeEventListener('keydown', aoTecla); };
    const aoTecla = (e) => { if (e.key === 'Escape') fechar(); else if (lista.length > 1 && e.key === 'ArrowLeft') ir(-1); else if (lista.length > 1 && e.key === 'ArrowRight') ir(1); };
    fundo.addEventListener('click', (e) => {
      const seta = e.target.closest('.mem-seta-foto');
      if (seta) { e.stopPropagation(); ir(seta.classList.contains('ant') ? -1 : 1); return; }
      fechar();
    });
    document.addEventListener('keydown', aoTecla);
    desenhar();
    document.body.appendChild(fundo);
  }

  // Modo CARDS: imagem grande com os dados embaixo (como na tela do celular).
  function cardMemorial(i) {
    const href = i.link ? hrefSeguro(i.link) : null;
    const fotos = fotosDoItem(i);
    const amb = (i.ambientes || []).map((a) => `<span class="mem-amb">${esc(a)}</span>`).join('');
    const linhaInfo = (rotulo, valor) => (valor ? `<div class="mem-card-linha"><span>${rotulo}</span><span class="mem-texto">${esc(valor)}</span></div>` : '');
    return `<article class="mem-card" data-mem-id="${esc(i.id)}">
      <div class="mem-card-img">${fotos.length ? `<button type="button" class="mem-card-foto" data-mem-item="${esc(i.id)}" data-mem-idx="0" title="Ampliar"><img src="${esc(fotos[0])}" alt="${esc(i.item)}" loading="lazy"></button>` : '<span class="mem-sem-foto">sem foto</span>'}</div>
      ${miniaturasExtras(i, fotos)}
      <div class="mem-card-corpo">
        <div class="mem-card-titulo"><span class="mem-card-num">${esc(i.numero)}</span><b>${esc(i.item)}</b>${htmlTag('memorial', i.id)}</div>
        ${amb ? `<div class="mem-card-amb">${amb}</div>` : ''}
        ${linhaInfo('Empresa', i.empresa)}${linhaInfo('Especificações', i.especificacoes)}${linhaInfo('Dimensões', i.dimensoes)}${linhaInfo('Qtd.', i.quantidade)}
        ${href ? `<div class="mem-card-linha"><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Ver produto ↗</a></div>` : ''}
      </div>
    </article>`;
  }

  // Planta do setor: imagem com um círculo numerado por item (o número é o do item na lista). Sem zoom: a planta cabe na largura da tela.
  // Ela é a 1ª parte do bloco do setor (em cima dos itens, como nos PDFs). Tocar no círculo leva até o item e o destaca por um instante.
  function plantasDoSetorMemorial(m, setor) { const l = m && m.plantas && m.plantas[setor]; return Array.isArray(l) ? l.filter((p) => p && p.url) : []; }
  // Textos que o arquiteto escreveu em cima da planta (nome dos ambientes...): o mesmo desenho do app (planta-textos.js), sem clique; os círculos ficam por cima.
  function textosDaPlanta(p) {
    const PT = window.PlantaTextos;
    const html = PT && PT.html ? PT.html(p.textos) : '';
    return html ? `<div class="mem-planta-textos">${html}</div>` : '';
  }
  const TAMANHO_PINO_PADRAO = 0.027; // fração da largura da planta (o arquiteto ajusta por planta; servidor antigo não manda o valor)
  function blocoPlantaMemorial(plantas, setor, itens) {
    if (!plantas.length) return '';
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0; };
    const nomeDo = (id) => { const it = (itens || []).find((x) => x.id === id); return it && it.item ? String(it.item) : ''; };
    // o nome do item aparece numa dica própria (data-nome) ao passar o mouse; o aria-label leva o nome pra quem usa leitor de tela
    const pino = (mk) => { const nome = nomeDo(mk.itemId); return `<button type="button" class="mem-pino" data-mem-pino="${esc(mk.itemId)}" data-nome="${esc(nome)}" style="left:${(num(mk.x) * 100).toFixed(3)}%; top:${(num(mk.y) * 100).toFixed(3)}%;" aria-label="Item ${esc(mk.numero)}${nome ? ' — ' + esc(nome) : ''} -- ver na lista"><b>${esc(mk.numero)}</b></button>`; };
    const tam = (p) => { const n = Number(p.tamanhoMarcas); return Number.isFinite(n) && n > 0 ? n : TAMANHO_PINO_PADRAO; };
    return `<div class="mem-planta-bloco">${plantas.map((p, k) => `<figure class="mem-planta"><figcaption><span class="mem-planta-nome">${esc(setor)} — ${plantas.length > 1 ? `Planta ${k + 1}` : 'Planta'}</span><span class="mem-planta-dica">Toque no número para ir até o item</span></figcaption><div class="mem-planta-palco" style="--m:${tam(p)};"><img src="${esc(p.url)}" alt="Planta" loading="lazy">${textosDaPlanta(p)}${(p.marcas || []).map(pino).join('')}</div></figure>`).join('')}</div>`;
  }
  // Dica com o nome do item ao passar o mouse (ou focar pelo teclado) no círculo numerado da planta. Uma só caixa, criada na 1ª vez, solta no <body>.
  let dicaPino = null;
  function esconderDicaPino() { if (dicaPino) dicaPino.style.display = 'none'; }
  function mostrarDicaPino(pino) {
    const nome = pino.dataset.nome;
    if (!nome) return;
    if (!dicaPino) { dicaPino = document.createElement('div'); dicaPino.className = 'mem-dica-pino'; dicaPino.setAttribute('role', 'tooltip'); document.body.appendChild(dicaPino); }
    dicaPino.textContent = nome;
    dicaPino.style.visibility = 'hidden'; dicaPino.style.display = 'block'; // medir antes de mostrar
    const r = pino.getBoundingClientRect(), w = dicaPino.offsetWidth, h = dicaPino.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(6, Math.min(x, window.innerWidth - w - 6));
    let y = r.top - h - 8;
    if (y < 6) y = r.bottom + 8; // sem espaço em cima: vai embaixo
    dicaPino.style.left = `${Math.round(x)}px`; dicaPino.style.top = `${Math.round(y)}px`;
    dicaPino.style.visibility = 'visible';
  }
  function ligarDicaDosPinos(raiz) {
    raiz.querySelectorAll('.mem-pino').forEach((b) => {
      b.addEventListener('mouseenter', () => mostrarDicaPino(b));
      b.addEventListener('focus', () => mostrarDicaPino(b));
      b.addEventListener('mouseleave', esconderDicaPino);
      b.addEventListener('blur', esconderDicaPino);
      b.addEventListener('click', esconderDicaPino); // ao tocar/clicar a página rola até o item: a dica não pode ficar pra trás
    });
  }
  window.addEventListener('scroll', () => esconderDicaPino(), { passive: true, capture: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') esconderDicaPino(); });
  function irParaItemMemorial(itemId) {
    const alvo = [...document.querySelectorAll('[data-mem-id]')].find((e) => e.dataset.memId === itemId);
    if (!alvo) return;
    alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alvo.classList.remove('mem-destaque'); void alvo.offsetWidth; alvo.classList.add('mem-destaque'); // reinicia a animação se tocar de novo
    setTimeout(() => alvo.classList.remove('mem-destaque'), 2200);
  }

  const setoresRecolhidos = new Set(); // setores do memorial recolhidos (vale enquanto a página está aberta)
  function alternarSetor(titulo) {
    const secao = titulo.closest('.mem-setor');
    const recolher = !secao.classList.contains('recolhido');
    secao.classList.toggle('recolhido', recolher);
    titulo.setAttribute('aria-expanded', recolher ? 'false' : 'true');
    if (recolher) setoresRecolhidos.add(secao.dataset.setor); else setoresRecolhidos.delete(secao.dataset.setor);
  }

  function renderizarMemorial() {
    const m = memorialDe(galeriaAtual);
    const setores = [...(m.setores || [])];
    m.itens.forEach((i) => { if (!setores.includes(i.setor)) setores.push(i.setor); });
    const blocos = setores.map((setor) => {
      const doSetor = m.itens.filter((i) => i.setor === setor);
      if (!doSetor.length) return '';
      const fechado = setoresRecolhidos.has(setor);
      return `<section class="hub-grupo mem-setor${fechado ? ' recolhido' : ''}" data-setor="${esc(setor)}"><h2 class="mem-setor-titulo" data-recolher="${esc(setor)}" role="button" tabindex="0" aria-expanded="${fechado ? 'false' : 'true'}" title="Tocar para recolher ou abrir este setor"><span class="mem-seta" aria-hidden="true">▾</span>${esc(setor)} <span class="mem-contagem">${doSetor.length}</span></h2>
        <div class="mem-setor-corpo">${blocoPlantaMemorial(plantasDoSetorMemorial(m, setor), setor, m.itens)}
        ${(m.modos || {})[setor] === 'cards'
          ? `<div class="mem-cards">${doSetor.map(cardMemorial).join('')}</div>`
          : `<table class="mem-tabela"><thead><tr><th>Nº</th><th>Foto</th><th>Item</th><th>Ambiente</th><th>Empresa</th><th>Especificações</th><th>Dimensões</th><th>Qtd.</th></tr></thead>
        <tbody>${doSetor.map(linhaMemorial).join('')}</tbody></table>`}</div></section>`;
    }).join('');
    const opcoesSetor = setores.filter((s) => m.itens.some((i) => i.setor === s)).map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    el('hubConteudo').innerHTML = `<div class="hub-corpo">
      <div class="mem-barra"><h2 class="hub-titulo-secao">Memorial de itens</h2>
        <div class="mem-acoes"><select id="selSetorMemorialCliente" aria-label="Setor"><option value="">Todos os setores</option>${opcoesSetor}</select><button class="hub-doc-abrir" id="btnPdfMemorialCliente" type="button">Gerar PDF</button></div></div>
      <div class="mem-msg-pdf" id="memMsgPdf" role="status"></div>
      <div class="hub-aviso"><b>ATENÇÃO</b><br>Valide cada item com o fornecedor e com a arquitetura antes da compra: medidas, modelos e acabamentos podem variar conforme a marca/modelo adquirido ou a etapa de instalação.</div>${blocos}</div>`;
    el('hubConteudo').querySelectorAll('[data-mem-item]').forEach((b) => b.addEventListener('click', () => {
      const item = m.itens.find((x) => x.id === b.dataset.memItem);
      if (item) ampliarFotoMemorial(fotosDoItem(item), Number(b.dataset.memIdx) || 0);
    }));
    el('hubConteudo').querySelectorAll('[data-recolher]').forEach((t) => {
      t.addEventListener('click', () => alternarSetor(t));
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternarSetor(t); } });
    });
    el('hubConteudo').querySelectorAll('[data-mem-pino]').forEach((b) => b.addEventListener('click', () => irParaItemMemorial(b.dataset.memPino)));
    esconderDicaPino(); ligarDicaDosPinos(el('hubConteudo'));
    el('btnPdfMemorialCliente').addEventListener('click', gerarPdfMemorialCliente);
    el('selSetorMemorialCliente').addEventListener('change', aplicarFiltroSetorMemorial);
  }

  // O filtro de setor vale na tela E no PDF: mostra só o setor escolhido (ou todos).
  function aplicarFiltroSetorMemorial() {
    const setor = el('selSetorMemorialCliente').value;
    document.querySelectorAll('.mem-setor').forEach((sec) => sec.classList.toggle('mem-oculto', !!setor && sec.dataset.setor !== setor));
  }

  // PDF do memorial (sem servidor, sem custo): monta um documento A4 deitado (memorial-doc.js), igual no computador e no celular.
  // No computador abre a janela de imprimir ("Salvar como PDF"); no celular abre uma aba nova com o PDF pronto e um botão
  // "Salvar como PDF" (impressao.js). O clique precisa abrir a aba NA HORA, por isso nada pesado vem antes do iniciar().
  function avisoDoMemorial(texto, botao) {
    const c = el('memMsgPdf');
    if (!c) return;
    c.textContent = texto || '';
    if (botao) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'hub-doc-abrir'; b.textContent = botao.rotulo;
      b.addEventListener('click', () => { try { botao.acao(); c.textContent = ''; } catch (e) { c.textContent = e.message; } });
      c.appendChild(document.createTextNode(' ')); c.appendChild(b);
    }
  }
  function gerarPdfMemorialCliente() {
    const setor = el('selSetorMemorialCliente').value;
    aplicarFiltroSetorMemorial();
    avisoDoMemorial('');
    const sessao = window.Impressao.iniciar();
    try {
      const m = memorialDe(galeriaAtual);
      const logo = galeriaAtual.marcaDagua && galeriaAtual.marcaDagua.url && galeriaAtual.marcaDagua.ativa !== false ? galeriaAtual.marcaDagua.url : null;
      const c = window.AjudaCliente ? window.AjudaCliente.contatosValidos(galeriaAtual.contatosEscritorio) : {};
      const escritorio = { nome: galeriaAtual.nomeEscritorio || '', whatsapp: c.whatsapp && window.AjudaCliente ? window.AjudaCliente.formatarWhatsapp(c.whatsapp) : '', email: c.email || '', instagram: c.instagram ? '@' + c.instagram : '' };
      // nome, e-mail e endereço do cliente (dos "Dados do projeto") vão no título de cada setor do PDF
      const dc = window.DadosProjeto ? window.DadosProjeto.interpretar(hubDe(galeriaAtual).dadosProjeto) : {};
      const cliente = { nome: dc.nome || '', email: dc.email || '', endereco: dc.endereco || '' };
      const opcoes = { nomeProjeto: galeriaAtual.nomeProjeto, logo, itens: m.itens, setores: m.setores, modos: m.modos || {}, plantas: m.plantas || {}, setor, agora: new Date(), escritorio, cliente };
      const hoje = new Date().toLocaleDateString('pt-BR').split('/').join('-');
      const titulo = `${galeriaAtual.nomeProjeto} - Memorial de itens${setor ? ' - ' + setor : ''} - ${hoje}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); // vira o nome sugerido do arquivo
      const aposEntregar = (r) => { if (r.via === 'toque') avisoDoMemorial('O PDF está pronto.', { rotulo: 'Abrir o PDF', acao: r.abrir }); else avisoDoMemorial(''); };
      const falha = (e) => { sessao.fechar(); avisoDoMemorial(e.message || 'Não consegui gerar o PDF.'); };
      const pelaImpressao = async () => aposEntregar(await sessao.entregar(window.MemorialDoc.montarHtml(opcoes).html, titulo));
      // CELULAR: um ARQUIVO PDF de verdade (páginas desenhadas no canvas, link "Ver produto" clicável), sem a margem branca que o iOS impõe
      // ao imprimir. Se o aparelho não conseguir desenhar, cai na impressão do navegador como antes.
      if (sessao.celular && window.MemorialArquivo && window.PdfArquivo && window.PdfArquivo.suportado()) {
        window.MemorialArquivo.gerar(opcoes, {
          progresso: (texto, fr) => { sessao.progresso(texto, fr); avisoDoMemorial(texto); },
          cancelada: () => sessao.cancelada()
        })
          .then((r) => sessao.entregarArquivo(r.blob, titulo + '.pdf', { paginas: r.paginas, bytes: r.bytes, aviso: r.aviso }).then(aposEntregar))
          .catch((e) => {
            if (sessao.cancelada()) { falha(e); return; }
            if (window.console) console.warn('Memorial em arquivo falhou, usando a impressão do navegador:', e && e.message);
            pelaImpressao().catch(falha);
          });
        return;
      }
      pelaImpressao().catch(falha);
    } catch (e) {
      sessao.fechar();
      avisoDoMemorial(e.message || 'Não consegui gerar o PDF.');
    }
  }

  function renderizarSecao() {
    if (secaoAberta === 'memorial') { renderizarMemorial(); return; }
    const docs = documentosDaSecao(galeriaAtual, secaoAberta);
    let corpo;
    if (secaoAberta === 'executivo') {
      const h = hubDe(galeriaAtual);
      const base = [...(h.gruposExecutivo || [])];
      const nomes = [];
      const extras = [];
      docs.forEach((d) => { if (d.grupo && !base.some((n) => n.toLowerCase() === d.grupo.toLowerCase()) && !extras.some((n) => n.toLowerCase() === d.grupo.toLowerCase())) extras.push(d.grupo); }); // combinada ("A + B") ou grupo renomeado/removido: não some do cliente
      base.forEach((n) => { nomes.push(n); extras.filter((e) => e.split(' + ')[0].trim().toLowerCase() === n.toLowerCase()).forEach((e) => nomes.push(e)); });
      extras.forEach((e) => { if (!nomes.includes(e)) nomes.push(e); });
      // ordem manual das categorias (setinhas no app) vale por cima; as que não estão nela ficam no fim, na ordem de antes
      const ordemManual = Array.isArray(h.ordemGrupos) ? h.ordemGrupos.map((n) => n.toLowerCase()) : [];
      if (ordemManual.length) {
        const pos = (n) => ordemManual.indexOf(n.toLowerCase());
        nomes.splice(0, nomes.length, ...nomes.filter((n) => pos(n) >= 0).sort((a, b) => pos(a) - pos(b)), ...nomes.filter((n) => pos(n) < 0));
      }
      corpo =`<div class="hub-aviso"><b>ATENÇÃO</b><br>Use somente o arquivo com status <b class="hub-ok">ATUAL</b>. Arquivos em <b class="hub-alerta">REVISÃO</b> ou <b class="hub-alerta">ANTIGA</b> não devem ser usados para a execução. Se o projeto já estiver com algum fornecedor, confirme que todos estão com a última versão.</div>` +
        nomes.map((nome) => {
          const doGrupo = docs.filter((d) => (d.grupo || '').toLowerCase() === nome.toLowerCase());
          return doGrupo.length ? `<section class="hub-grupo"><h2>${esc(nome)}</h2>${blocoDocumentos(doGrupo)}</section>` : '';
        }).join('');
    } else {
      corpo = `<section class="hub-grupo">${blocoDocumentos(docs)}</section>`;
    }
    el('hubConteudo').innerHTML = `<div class="hub-corpo"><h2 class="hub-titulo-secao">${esc(TITULOS[secaoAberta] || '')}</h2>${corpo}</div>`;
  }
  el('hubConteudo').addEventListener('click', async (e) => {
    const abrirLista = e.target.closest('[data-anotar]');
    if (abrirLista) {
      const id = abrirLista.dataset.anotar;
      if (anotacoesAbertas.has(id)) anotacoesAbertas.delete(id); else anotacoesAbertas.add(id);
      renderizarSecao();
      return;
    }
    const editarMsg = e.target.closest('[data-editar-anotacao]');
    if (editarMsg) {
      const d = hubDe(galeriaAtual).documentos.find((x) => x.id === editarMsg.dataset.doc);
      const c = (d.comentarios || []).find((x) => x.id === editarMsg.dataset.editarAnotacao);
      const texto = await perguntar('Editar a anotação', c.texto, { linhas: true, sim: 'Salvar' });
      if (texto === null) return;
      try {
        const r = await chamarAPI(`/api/cliente/${LINK_TOKEN}/documentos/${d.id}/comentarios/${c.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) });
        c.texto = r.comentario.texto; c.editadoEm = r.comentario.editadoEm;
        renderizarSecao();
      } catch (err) { avisar('Não consegui salvar a anotação' + '\n\n' + err.message); }
      return;
    }
    const apagar = e.target.closest('[data-apagar-anotacao]');
    if (apagar) {
      if (!await confirmar('Apagar esta anotação?\n\nEla some para você e para o escritório.', { sim: 'Apagar', perigo: true })) return;
      try {
        await chamarAPI(`/api/cliente/${LINK_TOKEN}/documentos/${apagar.dataset.doc}/comentarios/${apagar.dataset.apagarAnotacao}`, { method: 'DELETE' });
        const d = hubDe(galeriaAtual).documentos.find((x) => x.id === apagar.dataset.doc);
        d.comentarios = (d.comentarios || []).filter((c) => c.id !== apagar.dataset.apagarAnotacao);
        renderizarSecao();
      } catch (err) { avisar('Não consegui apagar a anotação' + '\n\n' + err.message); }
      return;
    }
    const enviar = e.target.closest('[data-enviar-anotacao]');
    if (!enviar) return;
    const campo = enviar.parentElement.querySelector('textarea');
    const texto = campo.value.trim();
    if (!texto) { campo.focus(); return; }
    enviar.disabled = true;
    try {
      const r = await chamarAPI(`/api/cliente/${LINK_TOKEN}/documentos/${enviar.dataset.enviarAnotacao}/comentar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) });
      const d = hubDe(galeriaAtual).documentos.find((x) => x.id === enviar.dataset.enviarAnotacao);
      d.comentarios = [...(d.comentarios || []), r.comentario];
      renderizarSecao();
    } catch (err) {
      enviar.disabled = false;
      avisar('Não consegui enviar a anotação' + '\n\n' + err.message);
    }
  });
  // Apresentar (modo escritório): abre a lousa com o(s) arquivo(s) do Drive. Um documento ou todos os vigentes da seção.
  el('hubConteudo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-apresentar]');
    if (!b || !window.Apresentar) return;
    const docs = documentosDaSecao(galeriaAtual, secaoAberta).filter((d) => hrefSeguro(d.url));
    const alvo = docs.filter((d) => d.id === b.dataset.apresentar); // um documento por vez (o botão fica em cada documento)
    if (!alvo.length) return;
    const itens = alvo.map((d) => ({ chave: 'doc_' + d.id, rotulo: [d.titulo, d.pavimento, 'REV.' + d.revisao].filter(Boolean).join(' - '), tipo: 'doc', url: `/api/cliente/${LINK_TOKEN}/apresentar/documento/${d.id}` }));
    const g = galeriaAtual;
    window.Apresentar.abrir({ projeto: g.nomeProjeto, apresentado: (TITULOS[secaoAberta] || '') + ': ' + alvo.map((d) => d.titulo).join(', '), itens, logoUrl: (g.iconePersonalizado && g.iconePersonalizado.url) || (g.marcaDagua && g.marcaDagua.ativa !== false && g.marcaDagua.url) || null, link: LINK_TOKEN, token: () => estado.tokenClienteAtual });
  });

  function renderizar() {
    el('telaHub').classList.toggle('largo', secaoAberta === 'memorial'); // Memorial usa a largura toda (computador/tablet deitado)
    el('btnHubVoltar').style.display = secaoAberta ? 'flex' : 'none'; // dentro de uma pasta, o voltar fica sempre no topo
    if (secaoAberta) { renderizarSecao(); registrarVisto(secaoAberta); } else renderizarInicio();
    if (window.NavCliente) window.NavCliente.sincronizar(); // cada tela do hub vira uma entrada do botão voltar do navegador
  }
  // Documento em REVISÃO ou ANTIGA: antes de abrir, um aviso (o cliente pode abrir mesmo assim, mas sabendo).
  const AVISOS_DOCUMENTO = {
    REVISAO: 'ESTE PROJETO ESTÁ SOB REVISÃO',
    ANTIGA: 'ESTE PROJETO É UMA VERSÃO ANTIGA'
  };
  let enderecoDoAviso = null;
  function fecharAviso() { el('modalAvisoDoc').classList.add('hidden'); enderecoDoAviso = null; }
  el('hubConteudo').addEventListener('click', (e) => {
    const link = e.target.closest('a.hub-doc-abrir[data-status]');
    if (!link || !AVISOS_DOCUMENTO[link.dataset.status]) return; // ATUAL abre direto
    e.preventDefault();
    enderecoDoAviso = link.href;
    el('tituloAvisoDoc').textContent = AVISOS_DOCUMENTO[link.dataset.status];
    el('modalAvisoDoc').classList.remove('hidden');
    el('btnAvisoAbrir').focus();
  });
  el('btnAvisoAbrir').addEventListener('click', () => {
    const url = enderecoDoAviso;
    fecharAviso();
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  });
  el('btnAvisoVoltar').addEventListener('click', fecharAviso);
  el('modalAvisoDoc').addEventListener('click', (e) => { if (e.target === el('modalAvisoDoc')) fecharAviso(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el('modalAvisoDoc').classList.contains('hidden')) fecharAviso(); });

  el('btnHubVoltar').addEventListener('click', () => {
    if (window.NavCliente && window.NavCliente.voltarSePossivel({ t: 'hub', s: null })) return; // volta de verdade, sem empilhar
    secaoAberta = null; renderizar(); window.scrollTo(0, 0);
  });

  // ---------- Entrada/saída ----------
  // Chamado pelo main.js ao entrar: mostra (ou esconde) os botões "Voltar ao projeto" da galeria e da planta.
  function preparar(galeria) {
    galeriaAtual = galeria;
    secoesVistas.clear();
    const mostrar = temConteudo(galeria) ? 'flex' : 'none';
    document.querySelectorAll('[data-ir-inicio]').forEach((x) => { x.classList.toggle('ir-inicio', temConteudo(galeria)); });
    ['btnGaleriaParaHub', 'btnPlantaParaHub'].forEach((id) => { if (el(id)) el(id).style.display = mostrar; });
  }

  function abrir(secao) {
    secaoAberta = secao || null;
    ['telaGaleria', 'telaPlanta'].forEach((id) => { el(id).style.display = 'none'; });
    el('telaLogin').style.display = 'none';
    el('telaHub').style.display = 'block';
    el('nomeProjetoHub').textContent = galeriaAtual.nomeProjeto;
    document.title = `${galeriaAtual.nomeProjeto} — RENDERIA`;
    const icone = galeriaAtual.iconePersonalizado && galeriaAtual.iconePersonalizado.url;
    if (icone) el('imgLogoHub').src = icone;
    renderizar();
    window.scrollTo(0, 0);
  }
  function fechar() {
    el('telaHub').style.display = 'none';
  }

  // O logo e o nome do projeto, no topo de qualquer tela, também levam à tela inicial (igual ao botão "Tela inicial").
  function irParaInicio() {
    if (!galeriaAtual || !temConteudo(galeriaAtual)) return; // projeto sem tela inicial: não há pra onde ir
    if (window.NavCliente && window.NavCliente.voltarSePossivel({ t: 'hub', s: null })) return;
    if (window.PlantaCliente) window.PlantaCliente.fechar();
    if (el('telaHub').style.display !== 'none' && secaoAberta) { secaoAberta = null; renderizar(); window.scrollTo(0, 0); return; }
    if (el('telaHub').style.display === 'none') abrir(); else window.scrollTo(0, 0);
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-ir-inicio]')) irParaInicio(); });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-ir-inicio]')) { e.preventDefault(); irParaInicio(); } });

  ['btnGaleriaParaHub', 'btnPlantaParaHub'].forEach((id) => {
    if (!el(id)) return;
    el(id).addEventListener('click', () => {
      if (window.NavCliente && window.NavCliente.voltarSePossivel({ t: 'hub', s: null })) return;
      if (window.PlantaCliente) window.PlantaCliente.fechar();
      abrir();
    });
  });

  window.HubCliente = { secaoAberta: () => secaoAberta, temConteudo, preparar, abrir, fechar, estaAberta: () => el('telaHub').style.display !== 'none' };
})();
