// Notas do projeto pelo celular (dez/2026). Entra com a sessão do DASHBOARD (senha mestra, a mesma chave do localStorage do dashboard).
//   /notas?c=<link do dashboard>&p=<projetoId>
// São as notas do botão flutuante da Pasta do Cliente no app (mesmo servidor). Cada nota é de um SETOR (= aba do app).
// Salva sozinho e manda `mesclar:true`: o servidor junta nota por nota com o que o computador fez (ver lib/notas.js).
// O que ainda não subiu fica guardado no aparelho (sinal ruim, tela apagando) e sobe quando der.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const LINK_DASH = params.get('c');
  const PROJETO = params.get('p');
  const BASE = LINK_DASH && PROJETO ? `/api/dashboard/${encodeURIComponent(LINK_DASH)}/projetos/${encodeURIComponent(PROJETO)}/notas` : null;
  const CHAVE_PENDENTE = `renderia_notas_pendente_${LINK_DASH}_${PROJETO}`;
  const CHAVE_SETOR = `renderia_notas_setor_${LINK_DASH}`;

  const SETORES = [['geral', 'Geral'], ['briefing', 'Briefing'], ['projetos', 'Projetos'], ['apresentacao', 'Apresentação'], ['executivo', 'Executivo'],
    ['orcamentos', 'Orçamentos'], ['fotos', 'Fotos'], ['reunioes', 'Reuniões e Visitas'], ['obra', 'Obra']];
  const setorDe = (aba) => (aba === 'acompanhamento' ? 'reunioes' : aba); // as duas abas viraram uma
  const nomeSetor = (id) => (SETORES.find((s) => s[0] === id) || [id, id || 'Sem setor'])[1];
  const STATUS = ['aberto', 'andamento', 'concluido'];
  const ICONE = { aberto: '○', andamento: '◐', concluido: '✓' };
  const NOME = { aberto: 'Em aberto', andamento: 'Em andamento', concluido: 'Concluída' };
  const CORES = ['amarelo', 'azul', 'verde', 'rosa', 'cinza'];
  const LIM = { notas: 100, itens: 80, fotos: 12, lado: 2000 };
  const fmt = window.TextoFormatado;

  const ui = { notas: null, editadas: new Set(), removidas: new Map(), salvando: false, timer: null, retry: null, editando: null, esconder: false, urls: {} };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const novoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const pendentes = (n) => n.itens.filter((i) => i.status !== 'concluido').length;
  const concluida = (n) => !!n.feita; // só o "Concluir" conclui: marcar todos os itens do check-list não
  const vazia = (n) => !String(n.titulo || '').trim() && !String(n.texto || '').trim() && !n.itens.some((i) => i.texto.trim()) && !(n.fotos || []).length;
  // nota não tem título (dez/2026): o que as antigas tinham vira a primeira linha do texto, sem apagar nada
  const juntarTitulo = (n) => {
    const t = String(n.titulo || '').trim(), texto = String(n.texto || '');
    const junto = texto.trim() ? t + '\n' + texto : t;
    if (t && junto.length <= 8000) { n.texto = junto; n.titulo = ''; }
    return n;
  };
  const atrasada = (n) => !!n.prazo && !concluida(n) && n.prazo < hoje();
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
  const diaDe = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR'); };
  const CHAVE_LIDO = `renderia_notas_atraso_lido_${LINK_DASH}_${PROJETO}`;
  const avisoLidoHoje = () => { try { return localStorage.getItem(CHAVE_LIDO) === hoje(); } catch (e) { return false; } };
  const token = () => { try { return localStorage.getItem(`renderia_dash_token_${LINK_DASH}`) || ''; } catch (e) { return ''; } };
  const setorEscolhido = () => $('selSetor').value;

  function erroGeral(texto, entrar) {
    $('telaNotas').classList.add('escondido');
    $('erroGeral').classList.remove('escondido');
    $('textoErroGeral').textContent = texto;
    $('linkEntrar').classList.toggle('escondido', !entrar);
    $('btnRecarregar').classList.toggle('escondido', !!entrar);
    if (entrar) $('linkEntrar').href = `/dashboard?c=${encodeURIComponent(LINK_DASH)}`;
  }
  async function chamar(metodo, corpo) {
    const resp = await fetch(BASE, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-dashboard-token': token() }, body: corpo ? JSON.stringify(corpo) : undefined });
    let json = {}; try { json = await resp.json(); } catch (e) { json = {}; }
    if (!resp.ok) { const e = new Error(json.erro || 'Não consegui falar com o servidor.'); e.status = resp.status; throw e; }
    return json;
  }

  // ---------------------------------------------------------------- guardar no aparelho o que ainda não subiu
  function guardarPendente() {
    try {
      if (!ui.editadas.size && !ui.removidas.size) { localStorage.removeItem(CHAVE_PENDENTE); return; }
      const editadas = ui.notas.filter((n) => ui.editadas.has(n.id));
      localStorage.setItem(CHAVE_PENDENTE, JSON.stringify({ editadas, removidas: [...ui.removidas].map(([id, rev]) => ({ id, rev })) }));
    } catch (e) { /* sem espaço: fica só na memória */ }
  }
  function aplicarPendenteGuardado() {
    let p = null; try { p = JSON.parse(localStorage.getItem(CHAVE_PENDENTE) || 'null'); } catch (e) { p = null; }
    if (!p) return false;
    (p.removidas || []).forEach((r) => { if (r && r.id) { ui.removidas.set(r.id, r.rev); ui.notas = ui.notas.filter((n) => n.id !== r.id); } });
    (p.editadas || []).forEach((n) => {
      if (!n || !n.id) return;
      juntarTitulo(n);
      const i = ui.notas.findIndex((x) => x.id === n.id);
      if (i >= 0) ui.notas[i] = n; else ui.notas.unshift(n);
      ui.editadas.add(n.id);
    });
    return ui.editadas.size > 0 || ui.removidas.size > 0;
  }

  // ---------------------------------------------------------------- carregar
  let cabecalhoPdf = {};
  async function carregar() {
    if (!BASE) { erroGeral('Este endereço está incompleto. Abra as notas pelo dashboard.', true); return; }
    if (!token()) { erroGeral('Entre no dashboard com a senha mestra para ver as notas.', true); return; }
    try {
      const r = await chamar('GET');
      $('nomeProjeto').textContent = r.nomeProjeto || 'Notas do projeto';
      ui.urls = r.urls || {};
      cabecalhoPdf = { nomeProjeto: r.nomeProjeto, nomeEscritorio: r.nomeEscritorio, cliente: r.ficha };
      if (r.nomeProjeto && $('linkVoltar').textContent === '‹ Projeto') $('linkVoltar').textContent = '‹ ' + r.nomeProjeto;
      document.title = `${r.nomeProjeto || 'Projeto'} — Notas`;
      ui.notas = (r.notas || []).map((n) => juntarTitulo(Object.assign({ cor: '', itens: [], aba: '' }, n)));
      ui.editadas.clear(); ui.removidas.clear();
      const temPendente = aplicarPendenteGuardado();
      $('erroGeral').classList.add('escondido');
      $('telaNotas').classList.remove('escondido');
      desenhar(); mostrarStatus();
      if (temPendente) salvarDepois(0);
    } catch (e) {
      if (e.status === 401) erroGeral('Sua entrada no dashboard caiu. Entre de novo com a senha mestra.', true);
      else if (e.status === 404 || e.status === 403) erroGeral(e.message, false);
      else erroGeral(e.message || 'Sem conexão. Tente de novo.', false);
    }
  }

  // ---------------------------------------------------------------- salvar (sozinho, juntando com o que o computador fez)
  function mostrarStatus(texto, tipo) {
    const el = $('ntStatus');
    if (texto === undefined) {
      if (!ui.notas) texto = '';
      else if (ui.salvando || ui.editadas.size || ui.removidas.size) { texto = ui.retry ? 'Sem conexão: guardado no celular' : 'Salvando…'; tipo = ui.retry ? 'erro' : ''; }
      else { texto = '✓ Salvo'; tipo = 'ok'; }
    }
    el.textContent = texto ? '· ' + texto : ''; el.className = 'nt-status ' + (tipo || '');
  }
  function marcar(nota) {
    if (nota) ui.editadas.add(nota.id);
    guardarPendente(); mostrarStatus();
    salvarDepois(900);
  }
  function salvarDepois(ms) { clearTimeout(ui.timer); ui.timer = setTimeout(salvarAgora, ms); }
  async function salvarAgora() {
    clearTimeout(ui.timer); clearTimeout(ui.retry); ui.retry = null;
    if (!ui.notas || ui.salvando || (!ui.editadas.size && !ui.removidas.size)) return;
    const editadas = new Set(ui.editadas); const removidas = new Map(ui.removidas);
    ui.editadas.clear(); ui.removidas.clear(); ui.salvando = true; mostrarStatus();
    try {
      const r = await chamar('PUT', {
        mesclar: true,
        notas: ui.notas.map((n) => Object.assign({}, n, { editada: editadas.has(n.id) })),
        removidas: [...removidas].map(([id, rev]) => ({ id, rev }))
      });
      ui.salvando = false;
      ui.urls = Object.assign({}, ui.urls, r.urls || {});
      receber(r.notas || []);
      guardarPendente();
      if (ui.editadas.size || ui.removidas.size) return salvarAgora(); // mexeu enquanto salvava
      mostrarStatus();
    } catch (e) {
      ui.salvando = false;
      editadas.forEach((id) => ui.editadas.add(id));
      removidas.forEach((rev, id) => { if (!ui.removidas.has(id)) ui.removidas.set(id, rev); });
      guardarPendente();
      if (e.status === 401) { mostrarStatus('Entre de novo no dashboard (o que fez está guardado no celular)', 'erro'); return; }
      if (e.status === 400) { mostrarStatus(e.message, 'erro'); return; }
      ui.retry = setTimeout(salvarAgora, 6000);
      mostrarStatus();
    }
  }
  // a resposta do servidor já tem o que outros aparelhos fizeram; o que a pessoa mexeu ENQUANTO salvava continua valendo aqui
  function receber(doServidor) {
    const locais = new Map(ui.notas.map((n) => [n.id, n]));
    const visto = (l) => JSON.stringify(l.map((n) => [n.id, n.titulo, n.data, n.cor, n.aba, n.texto, n.prazo, n.feita, (n.itens || []).map((i) => [i.id, i.texto, i.status]), n.fotos || []])); // só o que aparece na tela (rev e hora não redesenham)
    const antes = visto(ui.notas);
    const lista = doServidor.filter((s) => !ui.removidas.has(s.id)).map((s) => {
      const l = locais.get(s.id);
      return l && ui.editadas.has(s.id) ? Object.assign(l, { rev: s.rev }) : juntarTitulo(Object.assign({ cor: '', itens: [], aba: '' }, s));
    });
    ui.notas.filter((n) => ui.editadas.has(n.id) && !lista.some((s) => s.id === n.id)).forEach((n) => lista.unshift(n));
    ui.notas = lista;
    if (visto(ui.notas) !== antes) desenhar(true);
  }

  // ---------------------------------------------------------------- desenho
  const quando = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  const peDa = (n) => {
    const quem = n.autor && n.autor.nome ? n.autor.nome.split(' ')[0] : '';
    return `<div class="nt-pe"><span>${esc([quem, quando(n.criadaEm) || dataBR(n.data), n.aba ? nomeSetor(setorDe(n.aba)) : ''].filter(Boolean).join(' · '))}</span>${n.prazo ? `<span class="${atrasada(n) ? 'nt-atraso' : ''}">Prazo ${esc(dataBR(n.prazo))}${atrasada(n) ? ' · ATRASADA' : ''}</span>` : ''}</div>`;
  };
  const botaoConcluir = (n) => `<button type="button" class="botao nt-concluir" data-concluir>${n.feita ? 'REABRIR' : 'CONCLUIR'}</button>`;
  function htmlFotos(n, comTirar) {
    const l = (n.fotos || []).filter((k) => ui.urls[k]);
    return l.length ? `<div class="nt-fotos">${l.map((k) => `<span class="nt-foto"><a href="${esc(ui.urls[k])}" target="_blank" rel="noopener"><img src="${esc(ui.urls[k])}" alt="Foto da nota" loading="lazy"></a>${comTirar ? `<button type="button" data-foto-tirar="${esc(k)}" aria-label="Tirar foto">✕</button>` : ''}</span>`).join('')}</div>` : '';
  }
  const bolinha = (i) => `<button type="button" class="nt-st" data-st="${esc(i.id)}" aria-label="Status: ${NOME[i.status]} (toque para mudar)">${ICONE[i.status]}</button>`;
  const moldura = (n, classe, miolo) => `<article class="nt-nota cor-${esc(n.cor || 'nenhuma')}${concluida(n) ? ' concluida' : ''}${atrasada(n) ? ' atrasada' : ''} ${classe}" data-nota="${esc(n.id)}">${miolo}</article>`;
  // fechada (depois do OK): só para ler; tocar no texto abre para mexer
  function htmlFechada(n) {
    const texto = String(n.texto || '');
    return moldura(n, 'fechada', `
      ${texto.trim() || !n.itens.length ? `<div class="nt-lido" data-editar>${texto.trim() ? (fmt ? fmt.html(texto) : esc(texto)) : '<span class="nt-nada">Toque para escrever</span>'}</div>` : ''}
      ${htmlFotos(n, false)}
      ${n.itens.length ? `<ul class="nt-itens">${n.itens.map((i) => `<li class="nt-item st-${i.status}">${bolinha(i)}<span class="nt-item-lido" data-editar>${fmt ? fmt.html(i.texto) : esc(i.texto)}</span></li>`).join('')}</ul>` : ''}
      ${peDa(n)}
      <div class="nt-fim">${botaoConcluir(n)}<button type="button" class="botao" data-editar>Editar</button></div>`);
  }
  function htmlEditando(n) {
    return moldura(n, 'editando', `
      <textarea class="nt-livre" rows="3" data-livre maxlength="8000" placeholder="Escreva aqui…" aria-label="Texto da nota">${esc(n.texto || '')}</textarea>
      ${htmlFotos(n, true)}
      ${n.itens.length ? `<ul class="nt-itens">${n.itens.map((i) => `<li class="nt-item st-${i.status}" data-item="${esc(i.id)}">${bolinha(i)}<textarea rows="1" data-texto="${esc(i.id)}" maxlength="2000" placeholder="Item" aria-label="Item do check-list">${esc(i.texto)}</textarea><button type="button" class="nt-x" data-tirar="${esc(i.id)}" aria-label="Tirar item">✕</button></li>`).join('')}</ul>` : ''}
      <div class="nt-acoes">
        <button type="button" class="botao" data-foto="camera">Tirar foto</button>
        <button type="button" class="botao" data-foto="galeria">Carregar</button>
        <button type="button" class="botao" data-add>+ Check-list</button>
      </div>
      <div class="nt-acoes"><div class="nt-cores">${CORES.map((c) => `<button type="button" class="nt-cor${n.cor === c ? ' on' : ''}" data-cor="${c}" aria-label="Cor ${c}"></button>`).join('')}</div></div>
      <div class="nt-info">
        <label class="nt-prazo">Prazo <input type="date" data-prazo value="${esc(n.prazo || '')}"></label>
        <select class="nt-nota-setor" data-setor aria-label="Setor da nota">${SETORES.map(([id, nome]) => `<option value="${id}"${id === setorDe(n.aba) ? ' selected' : ''}>${esc(nome)}</option>`).join('')}${!n.aba ? '<option value="" selected>Todos os setores</option>' : ''}</select>
      </div>
      <div class="nt-fim">${botaoConcluir(n)}<button type="button" class="botao botao-principal" data-ok>OK</button></div>
      <button type="button" class="botao botao-discreto nt-apagar" data-apagar>Excluir nota</button>`);
  }
  const htmlNota = (n) => (ui.editando === n.id ? htmlEditando(n) : htmlFechada(n));
  function visiveis() {
    const setor = setorEscolhido();
    return ui.notas.filter((n) => (!setor || !n.aba || setorDe(n.aba) === setor) && !(ui.esconder && concluida(n)));
  }
  function desenhar(manterFoco) {
    // guarda onde o cursor estava (a resposta do servidor pode redesenhar no meio da digitação)
    const ativo = document.activeElement;
    let foco = null;
    if (manterFoco && ativo && ativo.closest && ativo.closest('[data-nota]')) {
      foco = { nota: ativo.closest('[data-nota]').dataset.nota, livre: ativo.hasAttribute('data-livre'), texto: ativo.dataset.texto, titulo: ativo.hasAttribute('data-titulo'), ini: ativo.selectionStart, fim: ativo.selectionEnd };
    }
    // atrasadas primeiro; o resto fica na ordem de sempre
    const lista = visiveis().sort((a, b) => Number(atrasada(b)) - Number(atrasada(a)));
    const setor = setorEscolhido();
    const nAtraso = ui.notas.filter(atrasada).length;
    $('avisoAtraso').classList.toggle('escondido', !nAtraso || avisoLidoHoje());
    $('textoAtraso').textContent = nAtraso === 1 ? '1 nota atrasada' : `${nAtraso} notas atrasadas`;
    const fora = ui.notas.length - lista.length;
    $('listaNotas').innerHTML = lista.length ? lista.map(htmlNota).join('')
      : `<p class="nt-vazio">${ui.notas.length ? `Nenhuma nota${setor ? ' em ' + esc(nomeSetor(setor)) : ''} aqui.` : 'Nenhuma nota ainda.'}<br>Toque em "Nova nota" para começar.</p>`;
    if (fora > 0 && lista.length) $('listaNotas').insertAdjacentHTML('beforeend', `<p class="dica nt-vazio">${fora} ${fora === 1 ? 'nota escondida' : 'notas escondidas'} (outro setor ou concluídas).</p>`);
    $('listaNotas').querySelectorAll('textarea').forEach(autoAltura);
    if (fmt) fmt.atualizar($('listaNotas'), '.nt-item textarea');
    if (foco) {
      const cartao = $('listaNotas').querySelector(`[data-nota="${CSS.escape(foco.nota)}"]`);
      const el = cartao && (foco.livre ? cartao.querySelector('[data-livre]') : foco.titulo ? cartao.querySelector('[data-titulo]') : foco.texto ? cartao.querySelector(`[data-texto="${CSS.escape(foco.texto)}"]`) : null);
      if (el) { el.focus(); try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* data/select */ } }
    }
  }
  function autoAltura(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; }
  const notaDe = (el) => { const c = el.closest('[data-nota]'); return c && ui.notas.find((n) => n.id === c.dataset.nota); };

  // ---------------------------------------------------------------- ações
  function novaNota() {
    if (!ui.notas) return;
    if (ui.notas.length >= LIM.notas) { avisar(`Este projeto já tem o máximo de ${LIM.notas} notas.`); return; }
    const agora = new Date().toISOString();
    const n = { id: novoId('nt_'), titulo: '', texto: '', data: hoje(), cor: '', aba: setorEscolhido() || 'geral', itens: [], fotos: [], criadaEm: agora, atualizadaEm: agora };
    fecharEdicao();
    ui.notas.unshift(n);
    ui.editando = n.id;
    if (ui.esconder) { ui.esconder = false; $('chkConcluidas').checked = false; }
    desenhar();
    const campo = $('listaNotas').querySelector(`[data-nota="${CSS.escape(n.id)}"] [data-livre]`); if (campo) campo.focus();
  }
  // o OK: a nota fecha e sobe. Nota nova sem nada some.
  function fecharEdicao() {
    const n = ui.editando && ui.notas && ui.notas.find((x) => x.id === ui.editando);
    ui.editando = null;
    if (!n) return;
    const antes = n.itens.length;
    n.itens = n.itens.filter((i) => i.texto.trim());
    if (vazia(n) && !Number.isInteger(n.rev)) { ui.notas = ui.notas.filter((x) => x !== n); ui.editadas.delete(n.id); guardarPendente(); return; }
    if (antes !== n.itens.length) marcar(n);
    salvarDepois(0);
  }
  function adicionarItem(nota, depoisDe) {
    if (nota.itens.length >= LIM.itens) { avisar(`Esta nota já tem o máximo de ${LIM.itens} itens.`); return; }
    const item = { id: novoId('ni_'), texto: '', status: 'aberto' };
    const i = depoisDe ? nota.itens.findIndex((x) => x.id === depoisDe) : -1;
    if (i >= 0) nota.itens.splice(i + 1, 0, item); else nota.itens.push(item);
    marcar(nota); desenhar();
    const el = $('listaNotas').querySelector(`[data-nota="${CSS.escape(nota.id)}"] [data-texto="${CSS.escape(item.id)}"]`); if (el) el.focus();
  }

  // a foto é diminuída no próprio celular antes de subir
  async function diminuir(arquivo) {
    const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    const f = Math.min(1, LIM.lado / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('Não consegui ler essa imagem.'))), 'image/jpeg', 0.85));
  }
  async function enviarFotos(idDaNota, arquivos) {
    for (const arquivo of arquivos) {
      let nota = ui.notas.find((x) => x.id === idDaNota);
      if (!nota) return;
      if ((nota.fotos || []).length >= LIM.fotos) { avisar(`No máximo ${LIM.fotos} fotos por nota.`); return; }
      mostrarStatus('Enviando a foto…');
      try {
        const dados = new FormData();
        dados.append('arquivo', await diminuir(arquivo), 'foto.jpg');
        const resp = await fetch(`/api/dashboard/${encodeURIComponent(LINK_DASH)}/notas-fotos`, { method: 'POST', headers: { 'x-dashboard-token': token() }, body: dados });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(json.erro || 'Não consegui enviar a foto.');
        nota = ui.notas.find((x) => x.id === idDaNota);
        if (!nota) return;
        ui.urls[json.k] = json.url;
        nota.fotos = [...(nota.fotos || []), json.k];
        marcar(nota); desenhar();
      } catch (e) { mostrarStatus(); avisar(e.message || 'Sem conexão: a foto não subiu. Tente de novo.'); return; }
    }
    mostrarStatus();
  }
  function escolherFoto(idDaNota, origem) {
    const campo = document.createElement('input');
    campo.type = 'file'; campo.accept = 'image/*';
    if (origem === 'camera') campo.capture = 'environment'; else campo.multiple = true;
    campo.addEventListener('change', () => enviarFotos(idDaNota, [...campo.files]));
    campo.click();
  }

  $('listaNotas').addEventListener('input', (ev) => {
    const t = ev.target; const nota = notaDe(t); if (!nota) return;
    if (t.dataset.texto) { const it = nota.itens.find((x) => x.id === t.dataset.texto); if (it) it.texto = t.value; autoAltura(t); }
    else if (t.hasAttribute('data-livre')) { nota.texto = t.value; autoAltura(t); }
    else return;
    marcar(nota);
  });
  $('listaNotas').addEventListener('change', (ev) => {
    const t = ev.target; const nota = notaDe(t); if (!nota) return;
    if (t.hasAttribute('data-prazo')) { nota.prazo = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : ''; marcar(nota); desenhar(); }
    else if (t.hasAttribute('data-setor')) { nota.aba = t.value; marcar(nota); desenhar(); }
  });
  $('listaNotas').addEventListener('keydown', (ev) => {
    const t = ev.target; if (!t.dataset || !t.dataset.texto) return;
    const nota = notaDe(t); if (!nota) return;
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); adicionarItem(nota, t.dataset.texto); }
    else if (ev.key === 'Backspace' && t.value === '' && nota.itens.length > 1) {
      ev.preventDefault();
      const i = nota.itens.findIndex((x) => x.id === t.dataset.texto);
      nota.itens.splice(i, 1); marcar(nota); desenhar();
      const ant = nota.itens[Math.max(0, i - 1)];
      const el = ant && $('listaNotas').querySelector(`[data-nota="${CSS.escape(nota.id)}"] [data-texto="${CSS.escape(ant.id)}"]`);
      if (el) { el.focus(); el.selectionStart = el.selectionEnd = el.value.length; }
    }
  });
  $('listaNotas').addEventListener('click', async (ev) => {
    if (ev.target.closest('a')) return;
    const b = ev.target.closest('button, [data-editar]'); if (!b) return;
    const nota = notaDe(b); if (!nota) return;
    const ds = b.dataset;
    if (ds.editar !== undefined) {
      if (ui.editando !== nota.id) fecharEdicao();
      ui.editando = nota.id; desenhar();
      const campo = $('listaNotas').querySelector(`[data-nota="${CSS.escape(nota.id)}"] [data-livre]`);
      if (campo) { campo.focus(); campo.selectionStart = campo.selectionEnd = campo.value.length; }
      return;
    }
    if (ds.ok !== undefined) { fecharEdicao(); desenhar(); return; }
    if (ds.concluir !== undefined) {
      nota.feita = !nota.feita;
      marcar(nota);
      if (ui.editando === nota.id) fecharEdicao();
      desenhar(); return;
    }
    if (ds.foto) { escolherFoto(nota.id, ds.foto); return; }
    if (ds.fotoTirar) {
      if (!(await confirmar('Tirar esta foto da nota?'))) return;
      nota.fotos = (nota.fotos || []).filter((k) => k !== ds.fotoTirar); marcar(nota); desenhar(); return;
    }
    if (ds.st) {
      const it = nota.itens.find((x) => x.id === ds.st); if (!it) return;
      it.status = STATUS[(STATUS.indexOf(it.status) + 1) % STATUS.length];
      marcar(nota); desenhar(); return;
    }
    if (ds.tirar) {
      const it = nota.itens.find((x) => x.id === ds.tirar);
      if (it && it.texto.trim() && !(await confirmar('Tirar este item?'))) return;
      nota.itens = nota.itens.filter((x) => x.id !== ds.tirar); marcar(nota); desenhar(); return;
    }
    if (ds.add !== undefined) { adicionarItem(nota); return; }
    if (ds.cor) { nota.cor = nota.cor === ds.cor ? '' : ds.cor; marcar(nota); desenhar(); return; }
    if (ds.apagar !== undefined) {
      const nome = String(nota.texto || '').trim().split('\n')[0].slice(0, 40) || 'sem texto';
      if (!vazia(nota) && !await confirmar(`Excluir a nota "${nome}"?\n\nEla será apagada e não dá para desfazer.`)) return;
      ui.notas = ui.notas.filter((n) => n.id !== nota.id);
      ui.editadas.delete(nota.id); ui.editando = null;
      if (Number.isInteger(nota.rev)) ui.removidas.set(nota.id, nota.rev);
      marcar(); desenhar();
    }
  });

  // ---------------------------------------------------------------- início
  $('selSetor').innerHTML = '<option value="">Todos os setores</option>' + SETORES.map(([id, nome]) => `<option value="${id}">${esc(nome)}</option>`).join('');
  try { const s = localStorage.getItem(CHAVE_SETOR); if (s !== null && (s === '' || SETORES.some((x) => x[0] === s))) $('selSetor').value = s; } catch (e) { /* tudo bem */ }
  $('selSetor').addEventListener('change', () => { try { localStorage.setItem(CHAVE_SETOR, setorEscolhido()); } catch (e) { /* tudo bem */ } desenhar(); });
  $('chkConcluidas').addEventListener('change', (ev) => { ui.esconder = ev.target.checked; desenhar(); });
  $('btnNovaNota').addEventListener('click', novaNota);
  // PDF do que está na tela (setor escolhido e "esconder concluídas")
  $('btnPdfNotas').addEventListener('click', async () => {
    $('btnPdfNotas').disabled = true;
    try {
      const setor = setorEscolhido();
      await window.ListasPdf.entregar(await window.ListasPdf.gerarNotas(cabecalhoPdf, visiveis(), setor ? nomeSetor(setor) : 'Todas as notas'));
    } catch (e) { await window.avisar('Não consegui gerar o PDF\n\n' + e.message); }
    $('btnPdfNotas').disabled = false;
  });
  $('btnAtrasoLido').addEventListener('click', () => { try { localStorage.setItem(CHAVE_LIDO, hoje()); } catch (e) { /* tudo bem */ } $('avisoAtraso').classList.add('escondido'); });
  // vindo de uma tela de um setor (ex.: Fotos): abre já filtrado nele
  const PEDIDO_SETOR = SETORES.some((x) => x[0] === params.get('setor')) ? params.get('setor') : null;
  $('btnRecarregar').addEventListener('click', carregar);
  // vindo da Pasta do Cliente (atalho da tarja): o voltar leva de volta àquele projeto
  const VOLTA = /^[A-Za-z0-9_-]{6,200}$/.test(params.get('volta') || '') ? params.get('volta') : null;
  if (VOLTA) { $('linkVoltar').href = `/?g=${encodeURIComponent(VOLTA)}&e=1`; $('linkVoltar').textContent = '‹ Projeto'; $('linkVoltar').classList.remove('escondido'); }
  if (LINK_DASH) { $('linkInicio').href = `/dashboard?c=${encodeURIComponent(LINK_DASH)}`; $('linkInicio').classList.remove('escondido'); }
  // ao voltar pra tela (outro aparelho pode ter mexido) relê; ao sair, tenta subir já
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { salvarAgora(); return; }
    if (ui.notas && !ui.salvando && !ui.editadas.size && !ui.removidas.size) carregar();
  });
  window.addEventListener('online', () => salvarAgora());
  if (PEDIDO_SETOR) $('selSetor').value = PEDIDO_SETOR;
  carregar();
}());
