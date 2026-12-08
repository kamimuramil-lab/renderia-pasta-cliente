// Barra do topo das páginas do celular (Acompanhamento, Obra, Fotos): "voltar" para onde a pessoa estava e um menu ⋯ com as
// opções do link. Trocar/desativar só aparecem para quem entrou pelo dashboard (tem a sessão neste aparelho).
(function () {
  'use strict';
  const doc = document;
  const q = encodeURIComponent;
  const params = new URLSearchParams(location.search);
  const caminho = location.pathname.replace(/\/$/, '');
  const tipo = caminho.endsWith('/acompanhamento') ? 'acomp' : (caminho.endsWith('/obra') ? 'obra' : 'fotos');
  const meuLink = params.get('l');
  const ler = (armazem, chave) => { try { return window[armazem].getItem(chave); } catch (e) { return null; } };

  let origem = null;
  if (tipo === 'fotos') {
    if (params.get('c') && params.get('p')) origem = { c: params.get('c'), p: params.get('p'), volta: params.get('volta') };
  } else if (meuLink) {
    try { origem = JSON.parse(ler('sessionStorage', 'renderia_origem_' + meuLink) || 'null'); } catch (e) { origem = null; }
  }
  if (tipo === 'fotos' && !origem) return; // quem envia pelo link não precisa de menu
  if (tipo !== 'fotos' && !meuLink) return;

  const token = origem ? ler('localStorage', 'renderia_dash_token_' + origem.c) : null;
  const ROTA = { acomp: 'link-acompanhamento', obra: 'link-obra', fotos: 'link-envio' }[tipo];
  const NOME = { acomp: 'Reuniões e Visitas', obra: 'Obra', fotos: 'Envio de fotos' }[tipo];
  let enderecoAtual = tipo === 'fotos' ? null : `${location.origin}${location.pathname}?l=${q(meuLink)}`;

  async function api(metodo, corpo) {
    const r = await fetch(`/api/dashboard/${q(origem.c)}/projetos/${q(origem.p)}/${ROTA}`, { method: metodo, headers: { 'x-dashboard-token': token, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
    const json = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Sua entrada no dashboard expirou. Entre de novo.');
    if (!r.ok) throw new Error(json.erro || 'Não consegui agora. Tente de novo.');
    return json;
  }
  const completo = (link) => new URL(link, location.origin).href;
  async function linkParaPassar() {
    if (tipo !== 'fotos') return enderecoAtual;
    if (!token) throw new Error('Entre no dashboard para pegar o link.');
    let r = await api('GET');
    if (!r.link) r = await api('POST', {});
    enderecoAtual = completo(r.link);
    return enderecoAtual;
  }

  const topo = doc.querySelector('.topo');
  if (!topo) return;
  const barra = doc.createElement('div');
  barra.className = 'pg-barra';
  const temVoltar = origem && tipo !== 'fotos'; // a tela de fotos já tem o próprio "voltar"
  const volta = origem && /^[A-Za-z0-9_-]{6,200}$/.test(origem.volta || '') ? origem.volta : null;
  const inicio = token && origem ? `<a class="pg-inicio" href="/dashboard?c=${q(origem.c)}">⌂ Início</a>` : ''; // só para quem entrou pelo dashboard
  barra.innerHTML = '<div class="pg-esq">' + inicio + (temVoltar && (volta || !inicio) ? `<a class="voltar" href="${volta ? '/?g=' + q(volta) + '&e=1' : '/dashboard?c=' + q(origem.c)}">‹ ${volta ? 'Projeto' : 'Dashboard'}</a>` : '') + '</div>'
    + `<div class="pg-menu"><button type="button" class="pg-menu-botao" aria-haspopup="true" aria-expanded="false" aria-label="Opções do link" title="Opções do link">⋯</button>`
    + '<div class="pg-menu-lista escondido" role="menu">'
    + '<button type="button" role="menuitem" data-op="copiar">Copiar link</button>'
    + (navigator.share ? '<button type="button" role="menuitem" data-op="enviar">Enviar link</button>' : '')
    + (token ? '<button type="button" role="menuitem" data-op="trocar">Trocar o link</button><button type="button" role="menuitem" data-op="desativar">Desativar o link</button>' : '')
    + '</div></div><p class="pg-aviso" role="status" aria-live="polite"></p>';
  topo.insertBefore(barra, topo.firstChild);
  // Fotos e Reuniões e Visitas abertas pelo dashboard: atalho para as notas, já filtradas no setor da página
  if ((tipo === 'fotos' || tipo === 'acomp') && token && origem) {
    const nt = doc.createElement('a'); nt.className = 'pg-notas';
    nt.href = `/notas?c=${q(origem.c)}&p=${q(origem.p)}&setor=${tipo === 'acomp' ? 'reunioes' : 'fotos'}${origem.volta ? '&volta=' + q(origem.volta) : ''}`;
    nt.textContent = tipo === 'acomp' ? 'Notas de Reuniões e Visitas' : 'Notas das Fotos';
    topo.appendChild(nt);
  }
  // nas fotos o "voltar" já existe na página: entra na mesma linha do menu
  const voltarDaPagina = tipo === 'fotos' ? doc.getElementById('linkVoltar') : null;
  if (voltarDaPagina) { if (volta || !inicio) barra.firstElementChild.appendChild(voltarDaPagina); else voltarDaPagina.remove(); }

  // veio de dentro do projeto: o "voltar" diz o NOME dele (que a página só sabe depois de carregar)
  const titulo = doc.getElementById('nomeProjeto');
  if (volta && temVoltar && titulo && barra.querySelector('.voltar')) {
    const voltar = barra.querySelector('.voltar');
    const nomear = () => {
      const nome = titulo.textContent.trim();
      if (nome && !['Carregando…', 'Obra', 'Reuniões e Visitas'].includes(nome)) voltar.textContent = '‹ ' + nome;
    };
    nomear();
    new MutationObserver(nomear).observe(titulo, { childList: true, characterData: true, subtree: true });
  }

  const botao = barra.querySelector('.pg-menu-botao');
  const lista = barra.querySelector('.pg-menu-lista');
  const aviso = barra.querySelector('.pg-aviso');
  let temporizador = null;
  const avisoCurto = (texto) => { aviso.textContent = texto; clearTimeout(temporizador); temporizador = setTimeout(() => { aviso.textContent = ''; }, 6000); };
  const abrirMenu = (sim) => { lista.classList.toggle('escondido', !sim); botao.setAttribute('aria-expanded', sim ? 'true' : 'false'); };
  botao.addEventListener('click', (e) => { e.stopPropagation(); abrirMenu(lista.classList.contains('escondido')); });
  doc.addEventListener('click', () => abrirMenu(false));
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrirMenu(false); });

  const QUEM = tipo === 'fotos' ? 'Quem for enviar fotos' : 'Quem usa o link atual';
  lista.addEventListener('click', async (e) => {
    const op = e.target.closest('[data-op]');
    if (!op) return;
    abrirMenu(false);
    try {
      if (op.dataset.op === 'copiar') {
        const url = await linkParaPassar();
        try { await navigator.clipboard.writeText(url); avisoCurto('Link copiado. Não pede senha: passe só para quem deve ver esta página.'); }
        catch (err) { await window.perguntar('Copie o link\n\nSelecione o texto abaixo e copie.', url, { sim: 'Pronto', maxLength: 400 }); }
      } else if (op.dataset.op === 'enviar') {
        const url = await linkParaPassar();
        try { await navigator.share({ title: NOME, url }); } catch (err) { /* a pessoa fechou */ }
      } else if (op.dataset.op === 'trocar') {
        if (!await window.confirmar(`Trocar o link?\n\nO link atual para de funcionar na hora. ${QUEM} vai precisar do novo.`)) return;
        const r = await api('POST', { trocar: true });
        enderecoAtual = completo(r.link);
        if (tipo === 'fotos') { avisoCurto('Link novo criado. Use "Copiar link".'); return; }
        const l = new URL(enderecoAtual).searchParams.get('l');
        try { sessionStorage.setItem('renderia_origem_' + l, JSON.stringify(origem)); } catch (err) { /* sem o voltar */ }
        location.replace(r.link);
      } else if (op.dataset.op === 'desativar') {
        if (!await window.confirmar('Desativar o link?\n\nNinguém mais abre por ele. O que já foi registrado continua guardado.', { sim: 'Desativar', perigo: true })) return;
        await api('DELETE');
        if (tipo === 'fotos') { enderecoAtual = null; avisoCurto('Link desativado.'); return; }
        location.replace(volta ? '/?g=' + q(volta) + '&e=1' : '/dashboard?c=' + q(origem.c));
      }
    } catch (err) { avisoCurto(err.message); }
  });
})();
