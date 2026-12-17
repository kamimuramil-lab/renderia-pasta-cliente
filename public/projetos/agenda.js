// GOOGLE AGENDA na tela das tarefas: o botão "Lançar na agenda" das Reuniões e visitas e, para o admin, a janela de conectar e escolher
// a agenda. O vai e volta em si é do servidor (lib/projetos-agenda.js). Se o servidor não tem a ligação ativada, nada aparece.
'use strict';

const AgendaTela = (() => {
  let estado = null, de = '', quando = 0, buscando = false, lancando = new Set(), espera = null;
  const projeto = () => (typeof ATUAL !== 'undefined' && ATUAL && P && ATUAL.P === P && !NO_MODELO ? ATUAL.id : '');
  // fora do programa e dentro dele: o login do Google abre no navegador (o programa manda para lá todo endereço de fora)
  const api_ = { abrirFora: (url) => { location.href = url; } };
  let porDesenhar = false; // com alguém escrevendo ou um menu aberto, o desenho espera a vez dele
  const redesenhar = () => { porDesenhar = ocupado() || !!NA_LISTA; if (!porDesenhar) desenhar(); };
  setInterval(() => { if (porDesenhar && projeto()) redesenhar(); }, 2000);

  function buscar(ja) {
    const id = projeto();
    if (!id || buscando || (!ja && id === de && Date.now() - quando < 20000)) return;
    buscando = true;
    api('GET', `/api/app/projetos/${id}/agenda`).then((r) => {
      const antes = JSON.stringify([de, estado]);
      estado = r.agenda; de = id;
      if (JSON.stringify([de, estado]) !== antes) redesenhar();
    }).catch(() => { /* sem conexão ou servidor antigo: fica sem o botão */ }).finally(() => { quando = Date.now(); buscando = false; });
  }
  const atual = () => { const id = projeto(); if (!id) return null; buscar(); return de === id && estado && estado.disponivel ? estado : null; };

  // Na linha da tarefa é só um ícone, ao lado do reloginho: lançada, ele abre as opções. (botao, com texto, é o da tarefa aberta.)
  const svg = (miolo) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${miolo}</svg>`;
  const MAIS = svg('<path d="M16 19h6"/><path d="M16 2v4"/><path d="M19 16v6"/><path d="M21 12.598V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.5"/><path d="M3 10h18"/><path d="M8 2v4"/>');
  const FEITO = svg('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>');
  function icone(t) {
    if (!botao(t)) return '';
    const na = t.sid && Object.prototype.hasOwnProperty.call(atual().tarefas, t.sid);
    const rotulo = na ? 'Na agenda' : lancando.has(t.id) ? 'Lançando…' : 'Lançar na agenda';
    return `<button type="button" class="marca ag-ico ${na ? 'na' : 'fora'}" data-agenda="${na ? 'menu' : 'lancar'}" data-t="${t.id}" title="${rotulo}" aria-label="${rotulo}: ${esc(t.nome)}" ${na ? 'aria-haspopup="menu"' : ''} ${lancando.has(t.id) ? 'disabled' : ''}>${na ? FEITO : MAIS}</button>`;
  }
  const fecharOpcoes = () => document.querySelector('.ag-menu')?.remove();
  function opcoes(b, t) {
    fecharOpcoes();
    const m = document.createElement('div');
    m.className = 'ag-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<b>Na agenda</b>${estado.tarefas[t.sid] ? `<button type="button" role="menuitem" data-agenda="abrir" data-t="${t.id}">Abrir no Google</button>` : ''}<button type="button" role="menuitem" data-agenda="tirar" data-t="${t.id}">Tirar da agenda</button>`;
    document.body.appendChild(m);
    const r = b.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = (r.bottom + m.offsetHeight + 12 > innerHeight ? r.top - m.offsetHeight - 4 : r.bottom + 4) + 'px';
    m.querySelector('button').focus();
  }
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.ag-menu')) fecharOpcoes(); }, true);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharOpcoes(); });
  document.addEventListener('scroll', fecharOpcoes, true);

  function botao(t) {
    const a = atual();
    if (!a || (t.grupo !== 'reuniao' && !t.aniv) || t.removida) return '';
    const url = t.sid && Object.prototype.hasOwnProperty.call(a.tarefas, t.sid) ? a.tarefas[t.sid] : null;
    if (url !== null) return `<span class="ag-lin na"><b>${ico.ok} Na agenda</b>${url ? `<button type="button" class="link" data-agenda="abrir" data-t="${t.id}">abrir no Google</button>` : ''}<button type="button" class="link" data-agenda="tirar" data-t="${t.id}">tirar da agenda</button></span>`;
    if (t.feita || (t.repete && !t.aniv) || !t.prazo || (!a.admin && !a.conectada)) return '';
    return `<span class="ag-lin"><button type="button" class="peq ag-lancar" data-agenda="lancar" data-t="${t.id}" ${lancando.has(t.id) ? 'disabled' : ''}>${lancando.has(t.id) ? 'Lançando…' : 'Lançar na agenda'}</button></span>`;
  }

  // em cima do grupo "Reuniões e visitas", só para o admin
  function barra() {
    const a = atual();
    if (!a || !a.admin) return '';
    const [texto, rotulo] = !a.conectada ? ['Google Agenda ainda não conectado.', 'Conectar com o Google']
      : a.reconectar ? ['O acesso ao Google Agenda caiu.', 'Conectar de novo']
        : !a.calendario ? ['Falta escolher em qual agenda as reuniões entram.', 'Escolher a agenda']
          : [`As reuniões lançadas entram em <b>${esc(a.calendario)}</b>.`, 'Google Agenda'];
    return `<div class="ag-barra"><span>${texto}</span><button type="button" class="peq" data-agenda="config">${rotulo}</button></div>`;
  }

  const fecharJanela = () => { clearInterval(espera); espera = null; dialogo.innerHTML = ''; };
  function janela(miolo, botoes) {
    dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true"><div class="caixa ag-janela"><h2>Google Agenda</h2>${miolo}<div class="botoes"><button type="button" data-agenda="fechar">Fechar</button>${botoes || ''}</div></div></div>`;
  }
  function mostrar(c, esperando) {
    if (!c.conectada || c.reconectar) {
      return janela(esperando
        ? '<p>Abri o Google no seu navegador. Escolha a conta, clique em <b>Permitir</b> e depois em <b>Ligar a agenda</b>.</p><p class="dim">Esta janela continua sozinha quando terminar.</p>'
        : `<p>${c.reconectar ? 'O acesso caiu (senha trocada, ou o acesso foi retirado no Google). Conecte de novo.' : 'Conecte a conta do Google onde fica a agenda do escritório. É uma vez só, e vale para o time todo.'}</p>`,
      `<button type="button" class="pri" data-agenda="conectar">${esperando ? 'Abrir o Google de novo' : 'Conectar com o Google'}</button>`);
    }
    const escolhida = c.calendario ? c.calendario.id : (c.agendas.find((x) => x.principal) || {}).id;
    janela(`<p>Conectado com <b>${esc(c.email || 'sua conta')}</b>.</p>
      <label class="ag-campo">As reuniões entram em<select id="agEscolha">${c.agendas.map((x) => `<option value="${esc(x.id)}" ${x.id === escolhida ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <p class="ag-conta"><button type="button" class="link" data-agenda="conectar">Conectar de novo</button><button type="button" class="link" data-agenda="desligar">Desconectar esta conta</button></p>`,
    '<button type="button" class="pri" data-agenda="salvar">Usar esta agenda</button>');
  }
  async function config() {
    janela('<p class="dim">Um instante…</p>');
    try { mostrar(await api('GET', '/api/app/projetos/agenda')); } catch (e) { janela(`<p>${esc(e.message)}</p>`); }
  }
  async function conectar() {
    // renovar uma conexão que está de pé: o servidor continua respondendo "conectada", então não há o que esperar aqui
    const renovando = !!dialogo.querySelector('#agEscolha');
    try {
      const { url } = await api('POST', '/api/app/projetos/agenda/conectar');
      api_.abrirFora(url);
      clearInterval(espera);
      if (renovando) return janela('<p>Abri o Google no seu navegador. Escolha <b>a mesma conta</b>, clique em <b>Continuar</b> e depois em <b>Ligar a agenda</b>.</p><p class="dim">Quando aparecer "Pronto, agenda conectada", pode fechar esta janela. A agenda escolhida e o que já foi lançado continuam como estão.</p>');
      mostrar({ conectada: false }, true);
      const ate = Date.now() + 10 * 60000;
      const esta = espera = setInterval(async () => {
        if (!dialogo.querySelector('.ag-janela') || Date.now() > ate) { clearInterval(esta); return; }
        const c = await api('GET', '/api/app/projetos/agenda').catch(() => null);
        if (espera !== esta) return; // a resposta chegou depois de a janela já ter seguido ou fechado
        if (c && c.conectada && !c.reconectar) { clearInterval(esta); espera = null; mostrar(c); }
      }, 3000);
    } catch (e) { janela(`<p>${esc(e.message)}</p>`); }
  }
  async function salvar() {
    try {
      const r = await api('PUT', '/api/app/projetos/agenda', { agenda: dialogo.querySelector('#agEscolha').value });
      if (estado) Object.assign(estado, { conectada: true, reconectar: false, calendario: r.calendario.nome });
      fecharJanela(); desenhar(); avisar('Pronto. Já dá para lançar as reuniões na agenda.');
    } catch (e) { janela(`<p>${esc(e.message)}</p>`); }
  }
  function desligar() {
    fecharJanela();
    confirmar('Desconectar o Google Agenda?', 'As reuniões param de ir e vir. Os eventos que já estão na agenda continuam lá.', 'Desconectar', true, async () => {
      try { await api('DELETE', '/api/app/projetos/agenda'); buscar(true); avisar('Google Agenda desconectado.'); } catch (e) { avisar(e.message); }
    });
  }

  async function lancar(t) {
    if (lancando.has(t.id)) return;
    let a = atual();
    const pronta = (x) => x.conectada && x.calendario && !x.reconectar;
    // outro admin pode ter conectado agora há pouco: antes de dizer que falta, pergunta ao servidor
    if (a && !pronta(a)) { const r = await api('GET', `/api/app/projetos/${projeto()}/agenda`).catch(() => null); if (r) { estado = r.agenda; a = estado; } }
    if (a && !pronta(a)) return a.admin ? config() : avisar('O Google Agenda ainda não está pronto. Peça a um admin para conectar.');
    lancando.add(t.id); desenhar();
    const id = projeto();
    try {
      await gravar(); // a data e a hora que acabaram de ser escritas precisam estar no servidor
      const sid = t.sid;
      if (!sid) throw new Error('Espere a tarefa salvar e tente de novo.');
      const r = await api('POST', `/api/app/projetos/${id}/agenda`, { tarefa: sid });
      if (estado && de === id) estado.tarefas[sid] = r.url || '';
      avisar(r.jaEstava ? 'Essa reunião já estava na agenda. Liguei nela, sem criar outra.' : 'Pronto, está na agenda.');
      if (r.jaEstava && ATUAL && ATUAL.id === id) await puxar().catch(() => {});
    } catch (e) { avisar(e.message); }
    lancando.delete(t.id); desenhar();
  }
  function tirar(t) {
    const id = projeto();
    confirmar('Tirar da agenda?', `O evento "${esc(t.nome)}" sai do Google Agenda${t.aniv ? ', em todos os anos' : ''}. A tarefa continua aqui.`, 'Tirar da agenda', true, async () => {
      try {
        await api('DELETE', `/api/app/projetos/${id}/agenda`, { tarefa: t.sid });
        if (estado && de === id) delete estado.tarefas[t.sid];
        avisar('Saiu da agenda.');
      } catch (e) { avisar(e.message); }
      desenhar();
    });
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-agenda]'); if (!b || b.disabled) return;
    const v = b.dataset.agenda, t = b.dataset.t ? tarefa(b.dataset.t) : null;
    fecharOpcoes();
    if (v === 'menu') return t && opcoes(b, t);
    if (v === 'fechar') return fecharJanela();
    if (v === 'config') return config();
    if (v === 'conectar') return conectar();
    if (v === 'salvar') return salvar();
    if (v === 'desligar') return desligar();
    if (!t) return;
    if (v === 'lancar') return lancar(t);
    if (v === 'tirar') return tirar(t);
    if (v === 'abrir') { const url = estado && estado.tarefas[t.sid]; if (/^https:\/\//.test(url || '')) api_.abrirFora(url); }
  });
  // o que mudou no Google (um evento apagado, por exemplo) aparece sem precisar reabrir o projeto
  setInterval(() => { if (document.visibilityState !== 'hidden' && estado && estado.disponivel) buscar(); }, 25000);

  return { botao, icone, barra, buscar, _fora: api_ };
})();
