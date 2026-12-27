// Tela Posts do dashboard: /posts?c=<link do dashboard> (sessão do dashboard).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LINK = new URLSearchParams(window.location.search).get('c');
  const BASE = `/api/dashboard/${encodeURIComponent(LINK)}`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  let projetos = null;
  let filtro = 'nao';
  try { const v = localStorage.getItem('renderia_posts_filtro'); if (['nao', 'sim', 'todos'].includes(v)) filtro = v; } catch (e) { /* sem armazenamento */ }

  async function chamar(metodo, caminho, corpo) {
    let token = ''; try { token = localStorage.getItem('renderia_dash_token_' + LINK) || ''; } catch (e) { /* sem armazenamento */ }
    const r = await fetch(BASE + caminho, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-dashboard-token': token }, body: corpo ? JSON.stringify(corpo) : undefined });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(json.erro || 'Não consegui falar com o servidor.'); e.status = r.status; throw e; }
    return json;
  }

  const cabe = (p) => filtro === 'todos' || (filtro === 'sim') === !!p.postadoEm;
  const descricao = (p) => (p.formato === 'foto' ? 'Foto única' : (p.formato === 'video' ? (p.itens.some((i) => i.frase === 'Vídeo completo') ? 'Vídeo completo' : `Vídeo, ${p.itens.length} take(s)`) : `Carrossel, ${p.itens.length} imagens`));

  function cartao(projetoId, p) {
    const capa = p.itens.find((i) => i.frase === 'Vídeo completo') || p.itens[0];
    const abrir = `/post?c=${encodeURIComponent(LINK)}&p=${encodeURIComponent(projetoId)}&post=${encodeURIComponent(p.id)}`;
    return `<article class="pp-cartao">
      <a href="${esc(abrir)}" aria-label="Abrir o post">${capa.tipo === 'video' ? `<video src="${esc(capa.url)}" muted playsinline preload="metadata"></video>` : `<img src="${esc(capa.url)}" alt="" loading="lazy" crossorigin="anonymous">`}${p.postadoEm ? `<span class="pp-selo">Postado ${dia(p.postadoEm)}</span>` : ''}</a>
      <p>${descricao(p)}<small>Criado em ${dia(p.criadoEm)}</small></p>
      <button type="button" data-projeto="${esc(projetoId)}" data-post="${esc(p.id)}">${p.postadoEm ? 'Desfazer' : 'Marcar como postado'}</button>
    </article>`;
  }

  function desenhar() {
    const todos = projetos.flatMap((pr) => pr.posts);
    const feitos = todos.filter((p) => p.postadoEm).length;
    $('filtros').classList.toggle('escondido', !todos.length);
    $('filtros').innerHTML = [['nao', 'Não postados', todos.length - feitos], ['sim', 'Postados', feitos], ['todos', 'Todos', todos.length]]
      .map(([v, nome, n]) => `<button type="button" class="pp-chip${v === filtro ? ' on' : ''}" data-v="${v}" aria-pressed="${v === filtro}">${nome} ${n}</button>`).join('');
    const blocos = projetos.map((pr) => {
      const lista = pr.posts.filter(cabe);
      return lista.length ? `<section class="pp-bloco${lista.length > 1 ? ' pp-varios' : ''}"><h2 class="pp-projeto">${esc(pr.nome)}</h2><div class="pp-grade">${lista.map((p) => cartao(pr.projetoId, p)).join('')}</div></section>` : '';
    }).join('');
    $('lista').innerHTML = blocos || `<p class="dica">${!todos.length ? 'Nenhum post na nuvem ainda. Os posts feitos no computador aparecem aqui.' : (filtro === 'nao' ? 'Tudo postado.' : 'Nenhum post marcado como postado.')}</p>`;
  }

  // Começar um post novo daqui: escolher o projeto abre a tela de pedido dele.
  async function carregarProjetos() {
    try {
      const lista = ((await chamar('GET', '/projetos')).projetos || []).filter((p) => !p.arquivado);
      $('selProjeto').innerHTML = '<option value="">Escolha o projeto…</option>' + lista.map((p) => `<option value="${esc(p.projetoId)}">${esc(p.nomeProjeto || p.nome)}</option>`).join('');
      $('novo').classList.toggle('escondido', !lista.length);
    } catch (e) { /* sem a lista, os posts prontos continuam funcionando */ }
  }
  $('selProjeto').addEventListener('change', (e) => { if (e.target.value) window.location.href = `/post?c=${encodeURIComponent(LINK)}&p=${encodeURIComponent(e.target.value)}&novo=1`; });
  async function carregar() {
    try {
      projetos = (await chamar('GET', '/posts')).projetos;
      $('erroGeral').classList.add('escondido');
      desenhar();
    } catch (e) {
      if (projetos && e.status !== 401) return;
      $('lista').innerHTML = ''; $('filtros').classList.add('escondido');
      $('erroGeral').classList.remove('escondido');
      $('textoErroGeral').textContent = e.status === 401 ? 'Entre no dashboard para ver os posts.' : e.message;
      $('linkEntrar').classList.toggle('escondido', e.status !== 401);
    }
  }

  $('filtros').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    filtro = b.dataset.v;
    try { localStorage.setItem('renderia_posts_filtro', filtro); } catch (err) { /* vale só nesta visita */ }
    desenhar();
  });
  $('lista').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-post]');
    if (!b) return;
    const post = projetos.find((pr) => pr.projetoId === b.dataset.projeto).posts.find((p) => p.id === b.dataset.post);
    b.disabled = true;
    try {
      const r = await chamar('PUT', `/projetos/${encodeURIComponent(b.dataset.projeto)}/post/pronto/${encodeURIComponent(b.dataset.post)}/postado`, { postado: !post.postadoEm });
      post.postadoEm = r.postadoEm || undefined;
      desenhar();
    } catch (err) { b.disabled = false; window.avisar(err.message); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(); });

  $('linkVoltar').href = $('linkEntrar').href = `/dashboard?c=${encodeURIComponent(LINK)}`;
  carregar();
  carregarProjetos();
})();
