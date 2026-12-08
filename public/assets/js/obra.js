// Painel da OBRA (/obra?l=<link do projeto>), feito para o celular do ENGENHEIRO (o escritório usa a mesma tela para editar).
// Duas abas: RELATÓRIOS DE VISITA (numerados; notas de texto + fotos na ordem feita) e LISTA DE CONTROLE (itens com status, prazo,
// checklist, fotos e comentários). Excluir manda para a lixeira do escritório (30 dias).
// Relatórios salvam sozinhos e aguentam falta de sinal: cada alteração é guardada NO APARELHO na hora (localStorage; fotos que ainda não
// subiram ficam no IndexedDB) e enviada logo depois (mesmo mecanismo do Acompanhamento). A lista de controle salva sozinha também; as
// fotos dela precisam de conexão na hora.
(function () {
  const LADO_MAXIMO = 2560;
  const QUALIDADE = 0.82;
  const ESPERA_DIGITANDO = 1200;
  const ESPERA_RETENTATIVA = 6000;

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const LINK = params.get('l');
  const PEDIDO_RELATORIO = params.get('r');
  const PEDIDO_ITEM = params.get('i');
  const BASE = LINK ? `/api/obra/${encodeURIComponent(LINK)}` : null;

  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const novoIdBloco = () => 'bl_' + hex(9);
  const novoIdFoto = () => 'ft_' + hex(10);
  const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const horaLocal = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
  const dataHoraBR = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const numero3 = (n) => (n ? String(n).padStart(3, '0') : '—');
  const nFotos = (n) => `${n} ${n === 1 ? 'foto' : 'fotos'}`;
  const mostrar = (id, sim) => $(id).classList.toggle('escondido', !sim);
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const STATUS = { aberto: 'Em aberto', andamento: 'Em andamento', aguardando: 'Aguardando', concluida: 'Concluída' };

  // ---------- guardado no aparelho ----------
  const CHAVE_RASCUNHOS = `obra_rascunhos_${LINK}`;
  function lerRascunhos() { try { return JSON.parse(localStorage.getItem(CHAVE_RASCUNHOS) || '{}') || {}; } catch (e) { return {}; } }
  function gravarRascunhos(obj) { try { localStorage.setItem(CHAVE_RASCUNHOS, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  const memoriaFotos = new Map();
  let dbPromessa = null;
  function abrirDb() {
    if (!dbPromessa) {
      dbPromessa = new Promise((resolve) => {
        try {
          const pedido = indexedDB.open('renderia-obra', 1);
          pedido.onupgradeneeded = () => pedido.result.createObjectStore('fotos');
          pedido.onsuccess = () => resolve(pedido.result);
          pedido.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    }
    return dbPromessa;
  }
  async function guardarFoto(chave, valor) {
    memoriaFotos.set(chave, valor);
    const db = await abrirDb();
    if (!db) return;
    await new Promise((resolve) => { try { const t = db.transaction('fotos', 'readwrite'); t.objectStore('fotos').put(valor, chave); t.oncomplete = resolve; t.onerror = resolve; t.onabort = resolve; } catch (e) { resolve(); } });
  }
  async function lerFoto(chave) {
    if (memoriaFotos.has(chave)) return memoriaFotos.get(chave);
    const db = await abrirDb();
    if (!db) return null;
    return new Promise((resolve) => { try { const r = db.transaction('fotos').objectStore('fotos').get(chave); r.onsuccess = () => resolve(r.result || null); r.onerror = () => resolve(null); } catch (e) { resolve(null); } });
  }
  async function apagarFoto(chave) {
    memoriaFotos.delete(chave);
    const db = await abrirDb();
    if (!db) return;
    await new Promise((resolve) => { try { const t = db.transaction('fotos', 'readwrite'); t.objectStore('fotos').delete(chave); t.oncomplete = resolve; t.onerror = resolve; t.onabort = resolve; } catch (e) { resolve(); } });
  }

  // ---------- rede ----------
  async function chamar(caminho, opcoes = {}) {
    let resp;
    try { resp = await fetch(BASE + caminho, opcoes); }
    catch (e) { const erro = new Error('Sem conexão.'); erro.semRede = true; throw erro; }
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) { const erro = new Error(json.erro || 'O servidor não respondeu direito.'); erro.status = resp.status; throw erro; }
    return json;
  }
  const comJson = (metodo, corpo, extra) => Object.assign({ method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) }, extra || {});
  const definitivo = (e) => e && !e.semRede && e.status && e.status < 500 && e.status !== 429;

  // ---------- fotos (preparo no aparelho) ----------
  function abrirImagem(arquivo) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => resolve({ img, soltar: () => URL.revokeObjectURL(url) });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('este aparelho não conseguiu abrir o formato dessa foto')); };
      img.src = url;
    });
  }
  function desenhar(img, lado) {
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(img.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    return tela;
  }
  const paraJpeg = (tela, q) => new Promise((resolve, reject) => tela.toBlob((b) => { tela.width = tela.height = 1; if (b) resolve(b); else reject(new Error('o aparelho ficou sem memória para preparar a foto')); }, 'image/jpeg', q));
  // Foto que ainda passa do teto do servidor (3 MB) depois de reduzida: tenta qualidade menor e depois lado menor (cena muito detalhada).
  const TETO_FOTO = Math.round(2.8 * 1024 * 1024);
  async function jpegQueCabe(img) {
    const tentativas = [[LADO_MAXIMO, QUALIDADE], [LADO_MAXIMO, 0.7], [LADO_MAXIMO, 0.6], [2048, 0.7], [1600, 0.7]];
    let b = null;
    for (const [lado, q] of tentativas) { b = await paraJpeg(desenhar(img, lado), q); if (b.size <= TETO_FOTO) return b; }
    return b;
  }
  async function prepararFoto(arquivo) {
    const { img, soltar } = await abrirImagem(arquivo);
    try { return { blob: await jpegQueCabe(img), mini: await paraJpeg(desenhar(img, 480), 0.7) }; } finally { soltar(); }
  }
  const nomeJpg = (arquivo) => String(arquivo.name || 'foto').replace(/\.[^.]*$/, '') + '.jpg';

  let travaDeTela = null;
  async function manterTelaLigada(sim) {
    try {
      if (sim && navigator.wakeLock) travaDeTela = await navigator.wakeLock.request('screen');
      else if (!sim && travaDeTela) { await travaDeTela.release(); travaDeTela = null; }
    } catch (e) { /* nem todo aparelho deixa */ }
  }

  // ====================================================================
  // RELATÓRIOS
  // ====================================================================
  // reg = { chave, id, numero, data, hora, clima, enviado, enviar (pedido ainda não enviado), sujo, versao, blocos: [...] }
  let reg = null;
  let limites = { fotosPorRelatorio: 200 };
  let temporizadorSalvar = null;
  let temporizadorRetentativa = null;
  let sincronizando = false;
  let sincronizarDeNovo = false;
  let preparando = 0;
  let enviandoFotos = false;
  let filaPreparo = Promise.resolve();

  const chaveLocal = (r) => r.id || ('novo_' + r.chave);
  function paraRascunho(r) {
    return {
      chave: r.chave, id: r.id, numero: r.numero || null, data: r.data, hora: r.hora, clima: r.clima, enviado: !!r.enviado, enviar: !!r.enviar, sujo: !!r.sujo,
      blocos: r.blocos.map((b) => (b.tipo === 'texto' ? { id: b.id, tipo: 'texto', texto: b.texto } : { id: b.id, tipo: 'foto', nome: b.nome, estado: b.estado, legenda: b.legenda }))
    };
  }
  function guardarLocal() {
    if (!reg) return;
    const todos = lerRascunhos();
    if (reg.id) delete todos['novo_' + reg.chave];
    todos[chaveLocal(reg)] = paraRascunho(reg);
    if (!gravarRascunhos(todos)) situacao('O celular não deixou guardar uma cópia; mantenha esta página aberta.', 'aviso-salvo');
  }
  function esquecerLocal(r) {
    const todos = lerRascunhos();
    delete todos[chaveLocal(r)]; delete todos['novo_' + r.chave];
    gravarRascunhos(todos);
  }

  function situacao(texto, classe) { const el = $('situacaoSalvo'); el.textContent = texto; el.className = 'situacao-salvo' + (classe ? ' ' + classe : ''); }
  const fotosFaltando = () => reg.blocos.filter((b) => b.tipo === 'foto' && b.estado !== 'ok').length;
  function atualizarSituacao() {
    if (!reg) return;
    const falta = fotosFaltando();
    if (preparando) situacao(`Preparando ${nFotos(preparando)}…`);
    else if (enviandoFotos) situacao(`Enviando fotos (${falta} restante${falta === 1 ? '' : 's'})…`);
    else if (sincronizando) situacao('Salvando…');
    else if (reg.sujo || falta) {
      if (reg.ultimoErroDefinitivo) situacao(reg.ultimoErroDefinitivo, 'aviso-salvo');
      else situacao(reg.semRede ? 'Sem conexão: guardado no celular. Envia sozinho quando o sinal voltar.' : 'Alterações ainda não enviadas…', reg.semRede ? 'aviso-salvo' : '');
    } else situacao('✓ Salvo', 'ok');
    $('numeroRelatorio').textContent = reg.numero ? `Relatório nº ${numero3(reg.numero)}${reg.enviado ? ' · enviado' : ''}` : 'Relatório novo (o número sai ao salvar)';
    $('btnEnviar').textContent = reg.enviado ? '✓ Enviado (correções salvam sozinhas)' : (reg.enviar ? 'Enviando…' : 'Enviar relatório');
    $('btnEnviar').disabled = !!reg.enviado;
    $('btnPdf').disabled = !reg.id;
  }

  function autoAltura(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(96, ta.scrollHeight + 2) + 'px'; }
  function normalizarNotas(r) { if (!r.blocos.length || r.blocos[0].tipo !== 'texto') r.blocos.unshift({ id: novoIdBloco(), tipo: 'texto', texto: '' }); }
  function notasDe(r) {
    const notas = [];
    r.blocos.forEach((b) => { if (b.tipo === 'texto') notas.push({ texto: b, fotos: [] }); else if (notas.length) notas[notas.length - 1].fotos.push(b); });
    return notas;
  }
  let notaAlvo = null;

  function desenharFoto(b, aoTirar) {
    const caixa = document.createElement('div');
    caixa.className = 'bloco-foto' + (b.estado === 'falhou' ? ' falhou' : '');
    const img = document.createElement('img');
    img.alt = b.nome || 'foto'; img.loading = 'lazy';
    img.src = b.miniatura || b.url || '';
    img.addEventListener('error', () => { if (!b.recarregado && reg && reg.id) { b.recarregado = true; recarregarLinks(); } });
    caixa.appendChild(img);
    if (b.estado && b.estado !== 'ok') { const selo = document.createElement('span'); selo.className = 'selo'; selo.textContent = b.estado === 'falhou' ? 'não enviou — toque para tentar' : 'ainda não enviada'; caixa.appendChild(selo); }
    if (b.estado === 'falhou') caixa.addEventListener('click', () => { b.estado = 'pendente'; desenharBlocos(); enviarFotosPendentes(); });
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Tirar esta foto');
    x.addEventListener('click', (ev) => { ev.stopPropagation(); aoTirar(b); });
    caixa.appendChild(x);
    return caixa;
  }
  // legenda embaixo de cada foto (sai no PDF)
  function comLegenda(caixa, b, aoDigitar) {
    const bloco = document.createElement('div'); bloco.className = 'foto-com-legenda';
    const campo = document.createElement('input'); campo.type = 'text'; campo.className = 'legenda-foto'; campo.maxLength = 300;
    campo.placeholder = 'Legenda (sai no PDF)'; campo.value = b.legenda || ''; campo.dataset.legenda = b.id; campo.setAttribute('aria-label', 'Legenda desta foto');
    campo.addEventListener('input', () => aoDigitar(campo.value));
    bloco.append(caixa, campo);
    return bloco;
  }
  function guardarCursor() {
    const el = document.activeElement;
    if (!el || !el.dataset || !el.dataset.legenda) return () => {};
    const id = el.dataset.legenda, ini = el.selectionStart, fim = el.selectionEnd;
    return () => { const novo = document.querySelector('[data-legenda="' + id + '"]'); if (novo) { novo.focus({ preventScroll: true }); novo.setSelectionRange(ini, fim); } };
  }
  function botao(html, aoClicar, classe) {
    const bt = document.createElement('button');
    bt.type = 'button'; bt.className = classe || 'botao'; bt.innerHTML = html;
    bt.addEventListener('click', aoClicar);
    return bt;
  }

  function desenharBlocos() {
    const area = $('blocos');
    const devolverCursor = guardarCursor();
    area.textContent = '';
    const notas = notasDe(reg);
    notas.forEach((nota, i) => {
      const b = nota.texto;
      const cartao = document.createElement('div');
      cartao.className = 'nota'; cartao.dataset.nota = b.id;
      const topo = document.createElement('div'); topo.className = 'nota-topo';
      const titulo = document.createElement('span'); titulo.className = 'nota-titulo'; titulo.textContent = 'Anotação ' + (i + 1);
      topo.appendChild(titulo);
      if (notas.length > 1) topo.appendChild(botao('✕ Excluir anotação', () => excluirNota(b), 'nota-excluir'));
      cartao.appendChild(topo);
      const ta = document.createElement('textarea');
      ta.className = 'bloco-texto'; ta.value = b.texto; ta.dataset.id = b.id; ta.rows = 3; ta.maxLength = 20000;
      ta.placeholder = 'Serviços executados, ocorrências, pendências… (opcional). As fotos desta anotação entram logo abaixo.';
      ta.addEventListener('input', () => { b.texto = ta.value; autoAltura(ta); alterou(); });
      cartao.appendChild(ta);
      requestAnimationFrame(() => autoAltura(ta));
      if (nota.fotos.length) {
        const grade = document.createElement('div'); grade.className = 'bloco-fotos';
        nota.fotos.forEach((f) => grade.appendChild(comLegenda(desenharFoto(f, tirarFoto), f, (v) => { f.legenda = v; alterou(); })));
        cartao.appendChild(grade);
      }
      const acoes = document.createElement('div'); acoes.className = 'nota-acoes';
      acoes.appendChild(botao(icone('image') + ' Fotos da galeria', () => { notaAlvo = b.id; $('entradaGaleria').click(); }));
      acoes.appendChild(botao(icone('camera') + ' Tirar foto', () => { notaAlvo = b.id; $('entradaCamera').click(); }));
      cartao.appendChild(acoes);
      area.appendChild(cartao);
    });
    devolverCursor();
    atualizarSituacao();
  }

  function novaNota() {
    if (!reg) return;
    const notas = notasDe(reg);
    const ultima = notas[notas.length - 1];
    let alvo;
    if (ultima && !ultima.texto.texto.trim() && !ultima.fotos.length) alvo = ultima.texto.id;
    else { alvo = novoIdBloco(); reg.blocos.push({ id: alvo, tipo: 'texto', texto: '' }); desenharBlocos(); alterou(); }
    const ta = document.querySelector('.bloco-texto[data-id="' + alvo + '"]');
    if (ta) { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); ta.focus(); }
  }

  async function excluirNota(b) {
    const nota = notasDe(reg).find((n) => n.texto === b);
    if (!nota) return;
    const algo = b.texto.trim() || nota.fotos.length;
    if (algo && !(await confirmar('Excluir esta anotação' + (nota.fotos.length ? ' e as ' + nFotos(nota.fotos.length) + ' dela' : '') + '?' + (nota.fotos.length ? '\n\nAs fotos vão para a lixeira do escritório.' : '')))) return;
    const r = reg;
    try {
      for (const f of nota.fotos) if (f.estado === 'ok' && r.id) await chamar(`/relatorios/${encodeURIComponent(r.id)}/fotos/${encodeURIComponent(f.id)}`, { method: 'DELETE' }).catch((e) => { if (e.status !== 404) throw e; });
    } catch (e) { situacao('Não consegui excluir as fotos agora: ' + e.message, 'aviso-salvo'); return; }
    for (const f of nota.fotos) { await apagarFoto(r.chave + ':' + f.id); if (f.miniatura) URL.revokeObjectURL(f.miniatura); }
    const ids = new Set([b.id, ...nota.fotos.map((f) => f.id)]);
    r.blocos = r.blocos.filter((x) => !ids.has(x.id));
    normalizarNotas(r);
    desenharBlocos(); alterou();
  }

  async function recarregarLinks() {
    try {
      const r = (await chamar(`/relatorios/${encodeURIComponent(reg.id)}`)).relatorio;
      const porId = new Map(r.blocos.filter((b) => b.tipo === 'foto').map((b) => [b.id, b.url]));
      reg.blocos.forEach((b) => { if (b.tipo === 'foto' && porId.has(b.id)) b.url = porId.get(b.id); });
      desenharBlocos();
    } catch (e) { /* sem rede */ }
  }

  function alterou() {
    if (!reg) return;
    reg.sujo = true; reg.versao = (reg.versao || 0) + 1;
    reg.ultimoErroDefinitivo = '';
    guardarLocal();
    atualizarSituacao();
    clearTimeout(temporizadorSalvar);
    temporizadorSalvar = setTimeout(() => sincronizar(), ESPERA_DIGITANDO);
  }

  function corpoDoRelatorio(r) {
    const corpo = {
      data: r.data, hora: r.hora, clima: r.clima,
      blocos: r.blocos.filter((b) => b.tipo === 'texto' || b.estado === 'ok').map((b) => (b.tipo === 'texto' ? { id: b.id, tipo: 'texto', texto: b.texto } : { id: b.id, tipo: 'foto', legenda: b.legenda }))
    };
    // "Enviar" só vale quando TODAS as fotos já subiram (senão o escritório recebe o relatório pela metade)
    if (r.enviar && !r.blocos.some((b) => b.tipo === 'foto' && b.estado !== 'ok')) corpo.enviado = true;
    return corpo;
  }

  async function sincronizar({ fechando } = {}) {
    if (!reg) return;
    clearTimeout(temporizadorSalvar); clearTimeout(temporizadorRetentativa);
    if (sincronizando) { sincronizarDeNovo = true; return; }
    if (!reg.sujo) return;
    if (!reg.data) { reg.ultimoErroDefinitivo = 'Informe a data do relatório.'; atualizarSituacao(); return; }
    sincronizando = true; atualizarSituacao();
    const r = reg; const versao = r.versao;
    try {
      if (!r.id) {
        const criado = await chamar('/relatorios', comJson('POST', { chave: r.chave, data: r.data, hora: r.hora, clima: r.clima }, fechando ? { keepalive: true } : null));
        const todos = lerRascunhos(); delete todos['novo_' + r.chave]; gravarRascunhos(todos);
        r.id = criado.relatorio.id; r.numero = criado.relatorio.numero;
        if (r === reg) history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}&r=${encodeURIComponent(r.id)}`);
      }
      const corpo = corpoDoRelatorio(r);
      const salvo = (await chamar(`/relatorios/${encodeURIComponent(r.id)}`, comJson('PUT', corpo, fechando ? { keepalive: true } : null))).relatorio;
      r.numero = salvo.numero; r.enviado = !!salvo.enviado;
      if (r.enviado) r.enviar = false;
      r.semRede = false; r.ultimoErroDefinitivo = '';
      if (r.versao === versao && !r.enviar) r.sujo = false;
      if (r === reg) guardarLocal();
    } catch (e) {
      r.semRede = !!e.semRede;
      if (definitivo(e)) r.ultimoErroDefinitivo = e.message;
      else { clearTimeout(temporizadorRetentativa); temporizadorRetentativa = setTimeout(() => sincronizar(), ESPERA_RETENTATIVA); }
    } finally {
      sincronizando = false;
      if (r === reg) { atualizarSituacao(); guardarLocal(); }
      if (sincronizarDeNovo) { sincronizarDeNovo = false; if (reg && reg.sujo && !reg.ultimoErroDefinitivo) sincronizar(); }
    }
    if (reg === r && (!r.sujo || r.enviar)) enviarFotosPendentes();
  }

  function acrescentarFotos(lista, idNota) {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length || !reg) return;
    const meu = reg;
    preparando += arquivos.length;
    $('avisoFotos').textContent = ''; mostrar('avisoFotos', false);
    atualizarSituacao();
    const falhas = []; let sobraram = 0;
    filaPreparo = filaPreparo.then(async () => {
      for (const arquivo of arquivos) {
        try {
          const total = meu.blocos.filter((b) => b.tipo === 'foto').length;
          if (total >= (limites.fotosPorRelatorio || 200)) sobraram++;
          else {
            const { blob, mini } = await prepararFoto(arquivo);
            const id = novoIdFoto();
            const nome = nomeJpg(arquivo);
            await guardarFoto(`${meu.chave}:${id}`, { blob, mini, nome });
            if (reg !== meu) { await apagarFoto(`${meu.chave}:${id}`); continue; }
            inserirFoto({ id, tipo: 'foto', nome, estado: 'pendente', miniatura: URL.createObjectURL(mini) }, idNota);
          }
        } catch (e) { falhas.push(`${arquivo.name || 'foto'}: ${e.message}`); }
        preparando--;
        if (reg === meu) atualizarSituacao();
      }
      if (reg === meu) {
        const avisos = [];
        if (falhas.length) avisos.push(`Não entraram: ${falhas.slice(0, 3).join('; ')}${falhas.length > 3 ? ` e mais ${falhas.length - 3}` : ''}.`);
        if (sobraram) avisos.push(`Cada relatório aceita até ${limites.fotosPorRelatorio} fotos: ${sobraram} ficaram de fora.`);
        $('avisoFotos').textContent = avisos.join(' '); mostrar('avisoFotos', !!avisos.length);
      }
      enviarFotosPendentes();
    });
  }
  function inserirFoto(bloco, idNota) {
    let pos = reg.blocos.length;
    const ini = reg.blocos.findIndex((b) => b.tipo === 'texto' && b.id === idNota);
    if (ini >= 0) { pos = ini + 1; while (pos < reg.blocos.length && reg.blocos[pos].tipo === 'foto') pos++; }
    reg.blocos.splice(pos, 0, bloco);
    reg.sujo = true; reg.versao = (reg.versao || 0) + 1;
    guardarLocal();
    desenharBlocos();
  }

  async function enviarFotosPendentes() {
    if (enviandoFotos || !reg) return;
    const r = reg;
    enviandoFotos = true; atualizarSituacao();
    manterTelaLigada(true);
    try {
      for (;;) {
        if (reg !== r) break;
        if ((r.sujo && !r.enviar) || !r.id) { await sincronizarAgora(); if ((r.sujo && !r.enviar) || !r.id) break; }
        const b = r.blocos.find((x) => x.tipo === 'foto' && x.estado === 'pendente');
        if (!b) break;
        const guardada = await lerFoto(`${r.chave}:${b.id}`);
        if (!guardada) { b.estado = 'falhou'; guardarLocal(); desenharBlocos(); continue; }
        const anterior = r.blocos[r.blocos.indexOf(b) - 1];
        const form = new FormData();
        form.append('chave', b.id); form.append('nome', b.nome || guardada.nome || 'foto.jpg');
        if (anterior) form.append('apos', anterior.id);
        form.append('arquivo', guardada.blob, b.nome || 'foto.jpg');
        try {
          await chamar(`/relatorios/${encodeURIComponent(r.id)}/fotos`, { method: 'POST', body: form });
          b.estado = 'ok'; r.semRede = false;
          await apagarFoto(`${r.chave}:${b.id}`);
          r.sujo = true; r.versao = (r.versao || 0) + 1;
          guardarLocal();
          if (reg === r) desenharBlocos();
          await sincronizarAgora();
        } catch (e) {
          if (e.semRede || !definitivo(e)) { r.semRede = !!e.semRede; clearTimeout(temporizadorRetentativa); temporizadorRetentativa = setTimeout(() => enviarFotosPendentes(), ESPERA_RETENTATIVA); break; }
          b.estado = 'falhou'; r.ultimoErroDefinitivo = e.message; guardarLocal(); if (reg === r) desenharBlocos();
        }
      }
    } finally {
      enviandoFotos = false;
      manterTelaLigada(false);
      if (reg === r) { atualizarSituacao(); if (r.enviar && !fotosFaltandoDe(r) && !sincronizando) sincronizar(); }
    }
  }
  const fotosFaltandoDe = (r) => r.blocos.some((b) => b.tipo === 'foto' && b.estado !== 'ok');
  const sincronizarAgora = async () => { clearTimeout(temporizadorSalvar); if (sincronizando) await esperarFim(); if (reg && reg.sujo) await sincronizar(); if (sincronizando) await esperarFim(); };
  async function esperarFim() { for (let i = 0; i < 400 && sincronizando; i++) await esperar(50); }

  async function tirarFoto(b) {
    if (!(await confirmar('Tirar esta foto do relatório?\n\nEla vai para a lixeira do escritório (a cópia da galeria do seu celular não muda).', { sim: 'Tirar' }))) return;
    const r = reg;
    try {
      if (b.estado === 'ok' && r.id) await chamar(`/relatorios/${encodeURIComponent(r.id)}/fotos/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
    } catch (e) { if (e.status !== 404) { situacao(`Não consegui tirar a foto agora: ${e.message}`, 'aviso-salvo'); return; } }
    await apagarFoto(`${r.chave}:${b.id}`);
    if (b.miniatura) URL.revokeObjectURL(b.miniatura);
    r.blocos = r.blocos.filter((x) => x !== b);
    normalizarNotas(r);
    desenharBlocos();
    alterou();
  }

  // ---------- telas dos relatórios ----------
  function aberturaDoEditor() {
    esconderTudo(); mostrar('telaEditor', true);
    $('campoData').value = reg.data; $('campoHora').value = reg.hora || ''; $('campoClima').value = reg.clima || '';
    mostrar('avisoFotos', false);
    desenharBlocos();
    window.scrollTo(0, 0);
  }
  function novoRelatorio() {
    reg = { chave: 'r' + hex(10), id: null, numero: null, data: hojeLocal(), hora: horaLocal(), clima: '', enviado: false, enviar: false, sujo: true, versao: 1, blocos: [{ id: novoIdBloco(), tipo: 'texto', texto: '' }] };
    guardarLocal();
    aberturaDoEditor();
    sincronizar(); // já cria no servidor (e recebe o número)
  }
  const doServidor = (r) => ({ chave: 's' + r.id, id: r.id, numero: r.numero, data: r.data, hora: r.hora || '', clima: r.clima || '', enviado: !!r.enviado, enviar: false, sujo: false, versao: 0,
    blocos: r.blocos.map((b) => (b.tipo === 'texto' ? { id: b.id, tipo: 'texto', texto: b.texto } : { id: b.id, tipo: 'foto', nome: b.nome, estado: 'ok', url: b.url, legenda: b.legenda })) });
  async function abrirRelatorio(id) {
    const local = lerRascunhos()[id];
    let srv = null;
    try { srv = (await chamar(`/relatorios/${encodeURIComponent(id)}`)).relatorio; }
    catch (e) { if (!local) throw e; }
    if (local && local.sujo) {
      reg = { chave: local.chave, id: local.id, numero: local.numero || (srv && srv.numero), data: local.data, hora: local.hora || '', clima: local.clima || '', enviado: !!(srv ? srv.enviado : local.enviado), enviar: !!local.enviar, sujo: true, versao: 1, blocos: [] };
      const urls = new Map(((srv && srv.blocos) || []).filter((b) => b.tipo === 'foto').map((b) => [b.id, b.url]));
      for (const b of local.blocos) {
        if (b.tipo === 'texto') reg.blocos.push({ id: b.id, tipo: 'texto', texto: b.texto });
        else {
          const nb = { id: b.id, tipo: 'foto', nome: b.nome, estado: b.estado, url: urls.get(b.id), legenda: b.legenda };
          if (b.estado !== 'ok') { const g = await lerFoto(`${local.chave}:${b.id}`); if (g && g.mini) nb.miniatura = URL.createObjectURL(g.mini); else nb.estado = 'falhou'; }
          if (b.estado === 'ok' && srv && !nb.url) continue;
          reg.blocos.push(nb);
        }
      }
      ((srv && srv.blocos) || []).filter((b) => b.tipo === 'foto' && !reg.blocos.some((x) => x.id === b.id)).forEach((b) => reg.blocos.push({ id: b.id, tipo: 'foto', nome: b.nome, estado: 'ok', url: b.url, legenda: b.legenda }));
      normalizarNotas(reg);
    } else {
      reg = doServidor(srv);
      if (local) reg.chave = local.chave;
      normalizarNotas(reg);
    }
    aberturaDoEditor();
    if (reg.sujo) sincronizar(); else enviarFotosPendentes();
  }
  async function abrirRascunhoNovo(chave) {
    const local = lerRascunhos()[chave];
    if (!local) return;
    reg = { chave: local.chave, id: null, numero: null, data: local.data, hora: local.hora || '', clima: local.clima || '', enviado: false, enviar: !!local.enviar, sujo: true, versao: 1, blocos: [] };
    for (const b of local.blocos) {
      if (b.tipo === 'texto') reg.blocos.push({ id: b.id, tipo: 'texto', texto: b.texto });
      else { const g = await lerFoto(`${local.chave}:${b.id}`); reg.blocos.push({ id: b.id, tipo: 'foto', nome: b.nome, legenda: b.legenda, estado: g ? 'pendente' : 'falhou', miniatura: g && g.mini ? URL.createObjectURL(g.mini) : '' }); }
    }
    normalizarNotas(reg);
    aberturaDoEditor();
    sincronizar();
  }
  async function fecharEditor() {
    if (!reg) return;
    clearTimeout(temporizadorSalvar);
    guardarLocal();
    $('btnVoltar').disabled = true;
    situacao('Salvando…');
    try { await sincronizarAgora(); await Promise.race([enviarFotosPendentes(), esperar(15000)]); } catch (e) { /* fica guardado no aparelho */ }
    $('btnVoltar').disabled = false;
    if (reg.id && !reg.sujo && !fotosFaltandoDe(reg)) esquecerLocal(reg);
    reg = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarLista();
  }
  async function enviarRelatorio() {
    if (!reg || reg.enviado) return;
    if (!(await confirmar(`Enviar o relatório ao escritório?\n\nDepois de enviado você ainda pode corrigir: as correções também chegam ao escritório.`, { sim: 'Enviar' }))) return;
    reg.enviar = true; alterou();
    await sincronizarAgora();
    if (fotosFaltandoDe(reg)) { atualizarSituacao(); situacao('O relatório será enviado assim que as fotos terminarem de subir.', ''); }
  }
  async function excluirRelatorio() {
    if (!reg) return;
    if (!(await confirmar(`Excluir o relatório${reg.numero ? ' nº ' + numero3(reg.numero) : ''}?\n\nEle vai para a lixeira do escritório (o escritório pode restaurar por ${30} dias).`))) return;
    const r = reg;
    try { if (r.id) await chamar(`/relatorios/${encodeURIComponent(r.id)}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404) { situacao('Não consegui excluir agora: ' + e.message, 'aviso-salvo'); return; } }
    for (const b of r.blocos) if (b.tipo === 'foto') await apagarFoto(`${r.chave}:${b.id}`);
    esquecerLocal(r);
    clearTimeout(temporizadorSalvar); clearTimeout(temporizadorRetentativa);
    reg = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarLista();
  }
  async function abrirPdf(id) {
    if (reg && reg.id === id) { await sincronizarAgora(); }
    window.location.href = `/obra-pdf?l=${encodeURIComponent(LINK)}&r=${encodeURIComponent(id)}`;
  }

  // ---------- escolher vários para um PDF (relatório semanal) ----------
  const selecao = { Rel: { ligada: false, marcados: new Set() }, Ctl: { ligada: false, marcados: new Set() } };
  let relatoriosNaTela = [];
  const itensDaSelecao = (k) => (k === 'Rel' ? relatoriosNaTela.map((r) => ({ id: r.id, data: r.data })) : filtrados().map((i) => ({ id: i.id, data: diaLocal(i.criadoEm) })));
  const redesenharSelecao = (k) => { if (k === 'Rel') desenharListaRelatorios(relatoriosNaTela); else desenharListaControle(); };
  function atualizarSelecao(k) {
    const s = selecao[k];
    mostrar('painelSel' + k, s.ligada); mostrar('btnSel' + k, !s.ligada);
    $('btnSel' + k + 'Gerar').textContent = s.marcados.size ? `Gerar PDF (${s.marcados.size})` : 'Gerar PDF';
    $('btnSel' + k + 'Gerar').disabled = !s.marcados.size;
  }
  // no modo de escolha, tocar no cartão marca em vez de abrir
  function marcavel(li, k, id) {
    if (!selecao[k].ligada) return false;
    li.classList.toggle('marcado', selecao[k].marcados.has(id));
    li.setAttribute('aria-pressed', String(selecao[k].marcados.has(id)));
    li.addEventListener('click', () => { const m = selecao[k].marcados; if (m.has(id)) m.delete(id); else m.add(id); redesenharSelecao(k); });
    return true;
  }
  let pdfControle = null;
  async function gerarPdfMarcados(k) {
    const ids = itensDaSelecao(k).filter((x) => selecao[k].marcados.has(x.id)).map((x) => x.id);
    if (!ids.length) return;
    if (k === 'Rel') {
      if (ids.length > 40) { $('avisoLista').textContent = 'Até 40 relatórios por PDF.'; return; }
      window.location.href = `/obra-pdf?l=${encodeURIComponent(LINK)}&r=${ids.map(encodeURIComponent).join(',')}`;
      return;
    }
    $('btnSelCtlGerar').disabled = true;
    mostrar('ctlPdfPronto', true); mostrar('btnCtlPdfEnviar', false); mostrar('btnCtlPdfBaixar', false);
    $('ctlPdfNome').textContent = 'Gerando o PDF…';
    try {
      const completos = [];
      for (const i of ordenados(itens.filter((x) => ids.includes(x.id)))) {
        try { const novo = (await chamar(`/controle/${encodeURIComponent(i.id)}`)).item; completos.push(Object.assign({}, i, { fotos: novo.fotos, comentarios: novo.comentarios })); }
        catch (e) { completos.push(i); }
      }
      const pdf = await window.ObraItemPdf.gerar({ nomeProjeto: $('nomeProjeto').textContent, nomeEscritorio: $('nomeEscritorio').textContent, cliente: clienteDaObra, itens: completos, hoje: hojeServidor });
      pdfControle = pdf;
      mostrar('btnCtlPdfEnviar', !!(navigator.canShare && navigator.canShare({ files: [new File([pdf.blob], pdf.nome, { type: 'application/pdf' })] })));
      mostrar('btnCtlPdfBaixar', true);
      $('ctlPdfNome').textContent = `PDF pronto: ${pdf.nome}${pdf.semFoto ? ` (${pdf.semFoto} foto(s) não carregaram)` : ''}`;
    } catch (e) { $('ctlPdfNome').textContent = 'Não consegui gerar o PDF: ' + e.message; }
    finally { $('btnSelCtlGerar').disabled = false; }
  }
  function ligarSelecao() {
    ['Rel', 'Ctl'].forEach((k) => {
      const s = selecao[k];
      const zerar = () => { $('sel' + k + 'De').value = ''; $('sel' + k + 'Ate').value = ''; s.marcados.clear(); };
      $('btnSel' + k).addEventListener('click', () => { s.ligada = true; zerar(); redesenharSelecao(k); });
      $('btnSel' + k + 'Cancelar').addEventListener('click', () => { s.ligada = false; zerar(); if (k === 'Ctl') mostrar('ctlPdfPronto', false); redesenharSelecao(k); });
      $('btnSel' + k + 'Todos').addEventListener('click', () => { itensDaSelecao(k).forEach((x) => s.marcados.add(x.id)); redesenharSelecao(k); });
      const periodo = () => {
        const de = $('sel' + k + 'De').value, ate = $('sel' + k + 'Ate').value;
        s.marcados.clear();
        if (de || ate) itensDaSelecao(k).filter((x) => (!de || x.data >= de) && (!ate || x.data <= ate)).forEach((x) => s.marcados.add(x.id));
        redesenharSelecao(k);
      };
      $('sel' + k + 'De').addEventListener('change', periodo);
      $('sel' + k + 'Ate').addEventListener('change', periodo);
      $('btnSel' + k + 'Gerar').addEventListener('click', () => gerarPdfMarcados(k));
    });
    $('btnCtlPdfBaixar').addEventListener('click', () => {
      if (!pdfControle) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(pdfControle.blob); a.download = pdfControle.nome;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
    $('btnCtlPdfEnviar').addEventListener('click', () => { if (pdfControle) navigator.share({ files: [new File([pdfControle.blob], pdfControle.nome, { type: 'application/pdf' })], title: pdfControle.nome }).catch(() => {}); });
  }

  function etiqueta(texto, classe) { const s = document.createElement('span'); s.className = 'etiqueta ' + (classe || ''); s.textContent = texto; return s; }
  function desenharListaRelatorios(relatorios) {
    const novos = Object.entries(lerRascunhos()).filter(([k, d]) => k.startsWith('novo_') && !d.id);
    const ul = $('listaRelatorios'); ul.textContent = '';
    relatoriosNaTela = relatorios; atualizarSelecao('Rel');
    novos.forEach(([chave, d]) => {
      const li = document.createElement('li');
      const t = document.createElement('strong'); t.textContent = `Novo · ${dataBR(d.data)} ${d.hora || ''}`; t.appendChild(etiqueta('guardado no celular', 'local'));
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = 'Ainda não chegou ao servidor. Toque para abrir e enviar.';
      li.append(t, meta);
      li.addEventListener('click', () => abrirRascunhoNovo(chave));
      ul.appendChild(li);
    });
    relatorios.forEach((r) => {
      const li = document.createElement('li');
      const t = document.createElement('strong'); t.textContent = `Nº ${numero3(r.numero)} · ${dataBR(r.data)}${r.hora ? ' ' + r.hora : ''}`;
      t.appendChild(etiqueta(r.enviado ? (r.corrigidoEm ? 'enviado · corrigido' : 'enviado') : 'rascunho', r.enviado ? 'enviado' : ''));
      if ((lerRascunhos()[r.id] || {}).sujo) t.appendChild(etiqueta('alterações não enviadas', 'local'));
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = nFotos(r.nFotos) + (r.enviadoEm ? ` · enviado em ${dataHoraBR(r.enviadoEm)}` : '');
      li.append(t, meta);
      if (r.trecho) { const tr = document.createElement('div'); tr.className = 'trecho'; tr.textContent = r.trecho; li.appendChild(tr); }
      if (marcavel(li, 'Rel', r.id)) { ul.appendChild(li); return; }
      li.appendChild(botao(icone('file-text') + ' Gerar PDF', (ev) => { ev.stopPropagation(); abrirPdf(r.id); }, 'botao botao-pequeno obra-pdf-lista'));
      li.addEventListener('click', () => abrirRelatorio(r.id).catch((e) => { $('avisoLista').textContent = e.message; }));
      ul.appendChild(li);
    });
    mostrar('listaVazia', !novos.length && !relatorios.length);
  }
  async function mostrarLista() {
    esconderTudo(); mostrar('abas', true); mostrar('telaLista', true); marcarAba('relatorios');
    mostrarAvisoAtraso();
    $('avisoLista').textContent = '';
    try {
      const r = await chamar('');
      limites = Object.assign(limites, r.limites || {});
      desenharListaRelatorios(r.relatorios);
    } catch (e) {
      desenharListaRelatorios([]);
      $('avisoLista').textContent = e.semRede ? 'Sem conexão: mostrando só o que está guardado neste celular.' : e.message;
    }
  }

  // ====================================================================
  // LISTA DE CONTROLE
  // ====================================================================
  let itens = [];
  let hojeServidor = hojeLocal();
  let filtro = 'abertos';
  let item = null;            // item aberto (cópia local)
  let itemSujo = false;
  let itemSalvando = false;
  let itemDeNovo = false;
  let temporizadorItem = null;
  let temporizadorItemRetentativa = null;
  const CHAVE_PEND_ITENS = `obra_ctrl_pend_${LINK}`;
  function lerPendentes() { try { return JSON.parse(localStorage.getItem(CHAVE_PEND_ITENS) || '{}') || {}; } catch (e) { return {}; } }
  function gravarPendentes(o) { try { localStorage.setItem(CHAVE_PEND_ITENS, JSON.stringify(o)); } catch (e) { /* sem espaço: segue só na memória */ } }
  const atrasado = (i) => !!(i.prazo && i.status !== 'concluida' && i.prazo < hojeServidor);

  function situacaoItem(texto, classe) { const el = $('situacaoItem'); el.textContent = texto; el.className = 'situacao-salvo' + (classe ? ' ' + classe : ''); }
  function camposDoItem(i) { return { titulo: i.titulo, status: i.status, prazo: i.prazo || '', texto: i.texto || '', checklist: i.checklist.map((c) => ({ id: c.id, texto: c.texto, feito: !!c.feito })), ordemFotos: i.fotos.map((f) => f.id), legendas: Object.fromEntries(i.fotos.filter((f) => f.legenda !== undefined).map((f) => [f.id, f.legenda])) }; }

  function atualizarSeloAtrasadas() {
    const n = itens.filter(atrasado).length;
    $('seloAtrasadas').textContent = String(n);
    mostrar('seloAtrasadas', n > 0);
    mostrarAvisoAtraso();
  }
  // aviso de atraso: "Marcar como lido" vale só por hoje, neste aparelho; amanhã volta enquanto houver atraso
  const CHAVE_LIDO = `obra_atraso_lido_${LINK}`;
  function mostrarAvisoAtraso() {
    const n = itens.filter(atrasado).length;
    let lido = false; try { lido = localStorage.getItem(CHAVE_LIDO) === hojeLocal(); } catch (e) { lido = false; }
    $('textoAtraso').textContent = n === 1 ? '1 item atrasado na lista de controle' : `${n} itens atrasados na lista de controle`;
    mostrar('avisoAtraso', n > 0 && !lido && !item && !reg);
  }
  let ordem = 'prazo';
  const PESO_STATUS = { aberto: 0, andamento: 1, aguardando: 2, concluida: 3 };
  function ordenados(lista) {
    if (ordem === 'criacao') return lista.slice().sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
    const peso = (i) => (i.status === 'concluida' ? 2 : (atrasado(i) ? 0 : 1));
    const porPrazo = (a, b) => (peso(a) - peso(b)) || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999'));
    return lista.slice().sort(ordem === 'status' ? (a, b) => (PESO_STATUS[a.status] - PESO_STATUS[b.status]) || porPrazo(a, b) : porPrazo);
  }
  function filtrados() {
    if (filtro === 'abertos') return itens.filter((i) => i.status !== 'concluida');
    if (filtro === 'atrasadas') return itens.filter(atrasado);
    if (filtro === 'concluidas') return itens.filter((i) => i.status === 'concluida');
    return itens;
  }
  const diaLocal = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function desenharListaControle() {
    const ul = $('listaControle'); ul.textContent = '';
    const lista = ordenados(filtrados());
    atualizarSelecao('Ctl');
    lista.forEach((i) => {
      const li = document.createElement('li');
      if (atrasado(i)) li.classList.add('atrasado');
      if (i.status === 'concluida') li.classList.add('concluida');
      const capa = document.createElement('div'); capa.className = 'obra-capa';
      if (i.fotos[0] && i.fotos[0].url) { const img = document.createElement('img'); img.src = i.fotos[0].url; img.alt = ''; img.loading = 'lazy'; capa.appendChild(img); }
      else capa.innerHTML = icone('clipboard-list');
      const info = document.createElement('div'); info.className = 'obra-item-info';
      const t = document.createElement('strong'); t.textContent = i.titulo || 'Sem título';
      t.appendChild(etiqueta(STATUS[i.status] || 'Em aberto', i.status === 'concluida' ? 'enviado' : ''));
      if (atrasado(i)) t.appendChild(etiqueta('atrasado', 'atrasado'));
      const meta = document.createElement('div'); meta.className = 'meta' + (atrasado(i) ? ' vermelho' : '');
      const feitos = i.checklist.filter((c) => c.feito).length;
      meta.textContent = [`Criado ${dataBR(diaLocal(i.criadoEm))}`, i.prazo ? `Prazo ${dataBR(i.prazo)}` : 'Sem prazo', i.checklist.length ? `${feitos}/${i.checklist.length} feitos` : '', i.comentarios.length ? `${i.comentarios.length} coment.` : '', i.fotos.length ? nFotos(i.fotos.length) : ''].filter(Boolean).join(' · ');
      info.append(t, meta, botao(icone('file-text') + ' Gerar PDF', (ev) => { ev.stopPropagation(); abrirItem(i.id); gerarPdfDoItem().then(() => $('itemPdfPronto').scrollIntoView({ block: 'center' })); }, 'botao botao-pequeno obra-pdf-lista'));
      li.append(capa, info);
      if (marcavel(li, 'Ctl', i.id)) { info.querySelector('.obra-pdf-lista').remove(); ul.appendChild(li); return; }
      li.addEventListener('click', () => abrirItem(i.id));
      ul.appendChild(li);
    });
    const vazio = !lista.length;
    $('controleVazio').textContent = itens.length ? 'Nada neste filtro.' : 'Nenhum item ainda. Use a lista para o que precisa ser resolvido na obra (pendências, conferências, decisões).';
    mostrar('controleVazio', vazio);
    document.querySelectorAll('.obra-filtro').forEach((b) => b.classList.toggle('ativo', b.dataset.filtro === filtro));
    atualizarSeloAtrasadas();
  }
  async function carregarControle() {
    $('avisoControle').textContent = '';
    try {
      const r = await chamar('/controle');
      itens = r.itens; hojeServidor = r.hoje || hojeServidor;
      // o que ficou guardado no aparelho sem subir vale por cima (e tenta subir)
      const pend = lerPendentes();
      itens.forEach((i) => { if (pend[i.id]) Object.assign(i, pend[i.id], { fotos: i.fotos.map((f) => ({ ...f, legenda: ((pend[i.id].legendas || {})[f.id]) ?? f.legenda })) }); });
      Object.keys(pend).forEach((id) => { if (itens.some((i) => i.id === id)) salvarPendente(id); });
    } catch (e) { $('avisoControle').textContent = e.semRede ? 'Sem conexão: a lista aparece quando o sinal voltar.' : e.message; }
    desenharListaControle();
  }
  async function salvarPendente(id) {
    const pend = lerPendentes();
    if (!pend[id]) return;
    try { await chamar(`/controle/${encodeURIComponent(id)}`, comJson('PUT', pend[id])); const p = lerPendentes(); delete p[id]; gravarPendentes(p); }
    catch (e) { if (definitivo(e)) { const p = lerPendentes(); delete p[id]; gravarPendentes(p); } }
  }
  async function mostrarControle() {
    esconderTudo(); mostrar('abas', true); mostrar('telaControle', true); marcarAba('controle');
    await carregarControle();
  }
  async function novoItem() {
    $('btnNovoItem').disabled = true;
    try {
      const r = await chamar('/controle', comJson('POST', { chave: 'c' + hex(10), titulo: '', status: 'aberto' }));
      itens.unshift(r.item);
      abrirItem(r.item.id, true);
    } catch (e) { $('avisoControle').textContent = e.semRede ? 'Sem conexão: para criar um item novo o celular precisa de sinal.' : e.message; }
    finally { $('btnNovoItem').disabled = false; }
  }

  function abrirItem(id, focarTitulo) {
    const achado = itens.find((i) => i.id === id);
    if (!achado) return;
    item = JSON.parse(JSON.stringify(achado));
    itemSujo = false;
    esconderTudo(); mostrar('telaItem', true);
    $('itemTitulo').value = item.titulo; $('itemPrazo').value = item.prazo || ''; $('itemTexto').value = item.texto || '';
    $('itemNovoComentario').value = '';
    mostrar('itemPdfPronto', false); pdfDoItem = null; $('avisoControle').textContent = '';
    mostrar('itemAvisoFotos', false);
    desenharItem();
    situacaoItem('✓ Salvo', 'ok');
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}&i=${encodeURIComponent(item.id)}`);
    window.scrollTo(0, 0);
    if (focarTitulo) setTimeout(() => $('itemTitulo').focus(), 50);
  }
  function desenharItem() {
    $('itemStatus').value = item.status || 'aberto';
    $('itemCriado').textContent = item.criadoEm ? 'Criado em ' + dataBR(diaLocal(item.criadoEm)) : '';
    mostrar('itemAtraso', atrasado(item));
    // checklist
    const ul = $('itemChecklist'); ul.textContent = '';
    item.checklist.forEach((c) => {
      const li = document.createElement('li'); if (c.feito) li.classList.add('feito');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!c.feito; cb.setAttribute('aria-label', 'Feito');
      cb.addEventListener('change', () => { c.feito = cb.checked; li.classList.toggle('feito', c.feito); alterouItem(); });
      const tx = document.createElement('input'); tx.type = 'text'; tx.value = c.texto; tx.maxLength = 300; tx.dataset.check = c.id; tx.placeholder = 'Descreva';
      tx.addEventListener('input', () => { c.texto = tx.value; alterouItem(); });
      tx.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); novoCheck(c.id); } });
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Tirar da checklist');
      x.addEventListener('click', () => { item.checklist = item.checklist.filter((y) => y !== c); desenharItem(); alterouItem(); });
      li.append(cb, tx, x); ul.appendChild(li);
    });
    // fotos (a 1ª é a capa)
    const area = $('itemFotos'); const devolverCursor = guardarCursor(); area.textContent = '';
    item.fotos.forEach((f, k) => {
      const caixa = desenharFoto({ ...f, estado: f.estado || 'ok' }, () => tirarFotoItem(f));
      if (k === 0) { const s = document.createElement('span'); s.className = 'capa-selo'; s.textContent = 'capa'; caixa.appendChild(s); }
      else caixa.appendChild(botao('★ capa', (ev) => { ev.stopPropagation(); item.fotos.splice(k, 1); item.fotos.unshift(f); desenharItem(); alterouItem(); }, 'virar-capa'));
      area.appendChild(comLegenda(caixa, f, (v) => { f.legenda = v; alterouItem(); }));
    });
    devolverCursor();
    // comentários
    const uc = $('itemComentarios'); uc.textContent = '';
    item.comentarios.forEach((c) => {
      const li = document.createElement('li');
      const q = document.createElement('div'); q.className = 'quando'; q.textContent = dataHoraBR(c.criadoEm);
      q.appendChild(botao('✕ apagar', () => removerComentario(c), 'obra-cm-x'));
      const t = document.createElement('div'); t.className = 'texto'; t.textContent = c.texto;
      li.append(q, t); uc.appendChild(li);
    });
  }
  function novoCheck(depoisDe) {
    const novo = { id: 'ck_' + hex(8), texto: '', feito: false };
    const pos = depoisDe ? item.checklist.findIndex((c) => c.id === depoisDe) + 1 : item.checklist.length;
    item.checklist.splice(pos || item.checklist.length, 0, novo);
    desenharItem(); alterouItem();
    const el = document.querySelector(`[data-check="${novo.id}"]`); if (el) el.focus();
  }
  function alterouItem() {
    if (!item) return;
    itemSujo = true;
    mostrar('itemPdfPronto', false); pdfDoItem = null; // o PDF gerado ficou velho
    const p = lerPendentes(); p[item.id] = camposDoItem(item); gravarPendentes(p);
    situacaoItem('Alterações ainda não enviadas…');
    mostrar('itemAtraso', atrasado(item));
    clearTimeout(temporizadorItem);
    temporizadorItem = setTimeout(() => salvarItem(), 900);
  }
  async function salvarItem() {
    if (!item || !itemSujo) return;
    clearTimeout(temporizadorItem); clearTimeout(temporizadorItemRetentativa);
    if (itemSalvando) { itemDeNovo = true; return; }
    itemSalvando = true; situacaoItem('Salvando…');
    const meu = item; const campos = camposDoItem(meu);
    try {
      const r = await chamar(`/controle/${encodeURIComponent(meu.id)}`, comJson('PUT', campos));
      if (JSON.stringify(camposDoItem(meu)) === JSON.stringify(campos)) {
        itemSujo = false;
        const p = lerPendentes(); delete p[meu.id]; gravarPendentes(p);
      }
      const k = itens.findIndex((i) => i.id === meu.id);
      if (k >= 0) itens[k] = Object.assign({}, itens[k], campos, { fotos: meu.fotos, comentarios: meu.comentarios, atrasado: r.item.atrasado });
      if (meu === item) situacaoItem(itemSujo ? 'Alterações ainda não enviadas…' : '✓ Salvo', itemSujo ? '' : 'ok');
    } catch (e) {
      if (meu === item) situacaoItem(e.semRede ? 'Sem conexão: guardado no celular. Envia sozinho quando o sinal voltar.' : e.message, 'aviso-salvo');
      if (!definitivo(e)) temporizadorItemRetentativa = setTimeout(() => salvarItem(), ESPERA_RETENTATIVA);
    } finally {
      itemSalvando = false;
      if (itemDeNovo) { itemDeNovo = false; if (itemSujo) salvarItem(); }
    }
  }
  async function fecharItem() {
    if (!item) return;
    $('btnVoltarItem').disabled = true;
    await salvarItem();
    for (let k = 0; k < 100 && itemSalvando; k++) await esperar(50);
    $('btnVoltarItem').disabled = false;
    item = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarControle();
  }
  async function enviarFotosItem(lista) {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length || !item) return;
    const meu = item;
    const falhas = [];
    manterTelaLigada(true);
    for (const arquivo of arquivos) {
      if (meu.fotos.length >= 30) { falhas.push('cada item aceita até 30 fotos'); break; }
      situacaoItem(`Enviando foto…`);
      try {
        const { blob, mini } = await prepararFoto(arquivo);
        const id = novoIdFoto();
        const form = new FormData();
        form.append('chave', id); form.append('nome', nomeJpg(arquivo)); form.append('arquivo', blob, nomeJpg(arquivo));
        await chamar(`/controle/${encodeURIComponent(meu.id)}/fotos`, { method: 'POST', body: form });
        meu.fotos.push({ id, nome: nomeJpg(arquivo), url: URL.createObjectURL(mini) });
        if (meu === item) desenharItem();
      } catch (e) { falhas.push(e.semRede ? 'sem conexão (as fotos da lista precisam de sinal na hora)' : `${arquivo.name || 'foto'}: ${e.message}`); if (e.semRede) break; }
    }
    manterTelaLigada(false);
    const k = itens.findIndex((i) => i.id === meu.id); if (k >= 0) itens[k].fotos = meu.fotos.slice();
    if (meu === item) {
      $('itemAvisoFotos').textContent = falhas.length ? 'Não entraram: ' + falhas.slice(0, 3).join('; ') : '';
      mostrar('itemAvisoFotos', !!falhas.length);
      situacaoItem(itemSujo ? 'Alterações ainda não enviadas…' : '✓ Salvo', itemSujo ? '' : 'ok');
    }
  }
  async function tirarFotoItem(f) {
    if (!(await confirmar('Tirar esta foto do item?\n\nEla vai para a lixeira do escritório.', { sim: 'Tirar' }))) return;
    try { await chamar(`/controle/${encodeURIComponent(item.id)}/fotos/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404) { situacaoItem('Não consegui tirar a foto agora: ' + e.message, 'aviso-salvo'); return; } }
    item.fotos = item.fotos.filter((x) => x.id !== f.id);
    const k = itens.findIndex((i) => i.id === item.id); if (k >= 0) itens[k].fotos = item.fotos.slice();
    desenharItem();
  }
  async function comentar() {
    const texto = $('itemNovoComentario').value.trim();
    if (!texto || !item) return;
    $('btnComentar').disabled = true;
    try {
      const r = await chamar(`/controle/${encodeURIComponent(item.id)}/comentarios`, comJson('POST', { chave: 'cm_' + hex(9), texto }));
      item.comentarios = r.item.comentarios;
      const k = itens.findIndex((i) => i.id === item.id); if (k >= 0) itens[k].comentarios = item.comentarios.slice();
      $('itemNovoComentario').value = '';
      desenharItem();
    } catch (e) { situacaoItem(e.semRede ? 'Sem conexão: o comentário não foi enviado (o texto continua na caixa).' : e.message, 'aviso-salvo'); }
    finally { $('btnComentar').disabled = false; }
  }
  async function removerComentario(c) {
    if (!(await confirmar('Apagar este comentário?'))) return;
    try {
      const r = await chamar(`/controle/${encodeURIComponent(item.id)}/comentarios/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
      item.comentarios = r.item.comentarios;
      const k = itens.findIndex((i) => i.id === item.id); if (k >= 0) itens[k].comentarios = item.comentarios.slice();
      desenharItem();
    } catch (e) { situacaoItem(e.message, 'aviso-salvo'); }
  }
  async function excluirItem() {
    if (!item) return;
    if (!(await confirmar(`Excluir o item "${item.titulo || 'sem título'}"?\n\nEle vai para a lixeira do escritório (pode ser restaurado por 30 dias).`))) return;
    try { await chamar(`/controle/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404) { situacaoItem('Não consegui excluir agora: ' + e.message, 'aviso-salvo'); return; } }
    const p = lerPendentes(); delete p[item.id]; gravarPendentes(p);
    itens = itens.filter((i) => i.id !== item.id);
    clearTimeout(temporizadorItem); itemSujo = false; item = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarControle();
  }

  // "Salvar": o item já se salva sozinho; este botão grava o que falta (inclusive o comentário na caixa) e volta para a lista.
  async function enviarItem() {
    if (!item) return;
    const meu = item;
    $('btnEnviarItem').disabled = true;
    try {
      if ($('itemNovoComentario').value.trim()) await comentar();
      if ($('itemNovoComentario').value.trim()) return; // o comentário não foi: fica na tela com o motivo
      await salvarItem();
      for (let k = 0; k < 100 && itemSalvando; k++) await esperar(50);
      if (meu !== item || itemSujo) return; // sem sinal: o aviso de cima explica e envia sozinho depois
      const nome = item.titulo || 'sem título';
      await fecharItem();
      $('avisoControle').textContent = `✓ "${nome}" salvo.`;
    } finally { $('btnEnviarItem').disabled = false; }
  }
  // PDF do item: gera primeiro e só então mostra Enviar/Baixar (o celular só deixa compartilhar logo depois de um toque).
  let pdfDoItem = null;
  async function gerarPdfDoItem() {
    if (!item) return;
    const meu = item;
    $('btnItemPdf').disabled = true;
    mostrar('itemPdfPronto', true); mostrar('btnPdfEnviar', false); mostrar('btnPdfBaixar', false);
    $('itemPdfNome').textContent = 'Gerando o PDF…';
    try {
      let completo = meu; // endereços novos das fotos (os temporários vencem)
      try { const novo = (await chamar(`/controle/${encodeURIComponent(meu.id)}`)).item; completo = Object.assign({}, meu, { fotos: novo.fotos, comentarios: novo.comentarios }); } catch (e) { completo = meu; }
      const pdf = await window.ObraItemPdf.gerar({ nomeProjeto: $('nomeProjeto').textContent, nomeEscritorio: $('nomeEscritorio').textContent, cliente: clienteDaObra, item: completo, hoje: hojeServidor });
      if (meu !== item) return;
      pdfDoItem = pdf;
      const arquivo = new File([pdf.blob], pdf.nome, { type: 'application/pdf' });
      mostrar('btnPdfEnviar', !!(navigator.canShare && navigator.canShare({ files: [arquivo] })));
      mostrar('btnPdfBaixar', true);
      $('itemPdfNome').textContent = `PDF pronto: ${pdf.nome}${pdf.semFoto ? ` (${pdf.semFoto} foto(s) não carregaram)` : ''}`;
    } catch (e) { $('itemPdfNome').textContent = 'Não consegui gerar o PDF: ' + e.message; }
    finally { $('btnItemPdf').disabled = false; }
  }
  async function compartilharPdf() {
    if (!pdfDoItem) return;
    try { await navigator.share({ files: [new File([pdfDoItem.blob], pdfDoItem.nome, { type: 'application/pdf' })], title: pdfDoItem.nome }); }
    catch (e) { /* a pessoa fechou */ }
  }
  function baixarPdf() {
    if (!pdfDoItem) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(pdfDoItem.blob); a.download = pdfDoItem.nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // ====================================================================
  // geral
  // ====================================================================
  function esconderTudo() { ['telaLista', 'telaEditor', 'telaControle', 'telaItem', 'erroGeral', 'abas', 'avisoAtraso'].forEach((id) => mostrar(id, false)); }
  function marcarAba(aba) { document.querySelectorAll('.obra-aba').forEach((b) => { const sim = b.dataset.aba === aba; b.classList.toggle('ativa', sim); b.setAttribute('aria-selected', String(sim)); }); }
  function falhaGeral(mensagem, recarregar) {
    $('textoErroGeral').textContent = mensagem;
    esconderTudo(); mostrar('erroGeral', true);
    mostrar('btnRecarregar', !!recarregar);
  }
  let clienteDaObra = null; // nome e endereço, para a nota de topo dos PDFs
  async function iniciar() {
    if (!BASE) return falhaGeral('Link incompleto. Confira se você copiou o endereço inteiro.');
    try {
      const r = await chamar('');
      $('nomeProjeto').textContent = r.nomeProjeto;
      $('nomeEscritorio').textContent = r.nomeEscritorio || '';
      clienteDaObra = r.cliente || null;
      limites = Object.assign(limites, r.limites || {});
      hojeServidor = r.hoje || hojeServidor;
      // "Novo relatório" / "Novo item" vindos do programa: cria uma vez só (o endereço perde o pedido antes, para o recarregar não repetir)
      const novo = params.get('novo');
      if (novo === 'r' || novo === 'i') {
        history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
        if (novo === 'r') return novoRelatorio();
        await mostrarControle(); return await novoItem();
      }
      if (PEDIDO_RELATORIO && r.relatorios.some((x) => x.id === PEDIDO_RELATORIO)) return await abrirRelatorio(PEDIDO_RELATORIO);
      if (PEDIDO_ITEM) { await mostrarControle(); if (itens.some((i) => i.id === PEDIDO_ITEM)) abrirItem(PEDIDO_ITEM); return; }
      esconderTudo(); mostrar('abas', true); mostrar('telaLista', true);
      desenharListaRelatorios(r.relatorios);
      chamar('/controle').then((c) => { itens = c.itens; hojeServidor = c.hoje || hojeServidor; atualizarSeloAtrasadas(); }).catch(() => {});
    } catch (e) {
      $('nomeProjeto').textContent = 'Obra';
      if (e.semRede && Object.keys(lerRascunhos()).length) { esconderTudo(); mostrar('abas', true); mostrar('telaLista', true); desenharListaRelatorios([]); $('avisoLista').textContent = 'Sem conexão: mostrando só o que está guardado neste celular.'; return; }
      falhaGeral(e.message, !!(e.semRede || e.status >= 500));
    }
  }

  // ---------- ligações ----------
  $('btnNovoRelatorio').addEventListener('click', novoRelatorio);
  $('btnVoltar').addEventListener('click', fecharEditor);
  $('btnEnviar').addEventListener('click', enviarRelatorio);
  $('btnExcluirRelatorio').addEventListener('click', excluirRelatorio);
  ligarSelecao();
  $('btnPdf').addEventListener('click', () => { if (reg && reg.id) abrirPdf(reg.id); });
  $('btnRecarregar').addEventListener('click', iniciar);
  $('campoData').addEventListener('input', (e) => { if (reg) { reg.data = e.target.value; alterou(); } });
  $('campoHora').addEventListener('input', (e) => { if (reg) { reg.hora = e.target.value; alterou(); } });
  $('campoClima').addEventListener('change', (e) => { if (reg) { reg.clima = e.target.value; alterou(); } });
  $('entradaGaleria').addEventListener('change', (e) => { acrescentarFotos(e.target.files, notaAlvo); e.target.value = ''; });
  $('entradaCamera').addEventListener('change', (e) => { acrescentarFotos(e.target.files, notaAlvo); e.target.value = ''; });
  $('btnNovaNota').addEventListener('click', novaNota);
  document.querySelectorAll('.obra-aba').forEach((b) => b.addEventListener('click', () => (b.dataset.aba === 'controle' ? mostrarControle() : mostrarLista())));
  $('filtrosControle').addEventListener('click', (e) => { const b = e.target.closest('[data-filtro]'); if (b) { filtro = b.dataset.filtro; desenharListaControle(); } });
  $('btnNovoItem').addEventListener('click', novoItem);
  $('btnVoltarItem').addEventListener('click', fecharItem);
  $('btnExcluirItem').addEventListener('click', excluirItem);
  $('btnEnviarItem').addEventListener('click', enviarItem);
  $('btnItemPdf').addEventListener('click', gerarPdfDoItem);
  $('btnPdfEnviar').addEventListener('click', compartilharPdf);
  $('btnPdfBaixar').addEventListener('click', baixarPdf);
  $('itemTitulo').addEventListener('input', (e) => { if (item) { item.titulo = e.target.value; alterouItem(); } });
  $('itemPrazo').addEventListener('input', (e) => { if (item) { item.prazo = e.target.value; alterouItem(); } });
  $('itemTexto').addEventListener('input', (e) => { if (item) { item.texto = e.target.value; alterouItem(); } });
  $('itemStatus').addEventListener('change', (e) => { if (item) { item.status = e.target.value; alterouItem(); } });
  $('ordemControle').addEventListener('change', (e) => { ordem = e.target.value; desenharListaControle(); });
  $('btnVerAtraso').addEventListener('click', () => { filtro = 'atrasadas'; mostrarControle(); });
  $('btnAtrasoLido').addEventListener('click', () => { try { localStorage.setItem(CHAVE_LIDO, hojeLocal()); } catch (e) { /* tudo bem */ } mostrar('avisoAtraso', false); });
  $('btnNovoCheck').addEventListener('click', () => novoCheck(null));
  $('btnItemGaleria').addEventListener('click', () => $('itemEntradaGaleria').click());
  $('btnItemCamera').addEventListener('click', () => $('itemEntradaCamera').click());
  $('itemEntradaGaleria').addEventListener('change', (e) => { enviarFotosItem(e.target.files); e.target.value = ''; });
  $('itemEntradaCamera').addEventListener('change', (e) => { enviarFotosItem(e.target.files); e.target.value = ''; });
  $('btnComentar').addEventListener('click', comentar);

  function aoSumir() {
    if (reg) { guardarLocal(); if (reg.sujo && !sincronizando) sincronizar({ fechando: true }); }
    if (item && itemSujo) { const p = lerPendentes(); p[item.id] = camposDoItem(item); gravarPendentes(p); fetch(`${BASE}/controle/${encodeURIComponent(item.id)}`, comJson('PUT', camposDoItem(item), { keepalive: true })).catch(() => {}); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) aoSumir();
    else { if (reg) { atualizarSituacao(); if (reg.sujo) sincronizar(); enviarFotosPendentes(); } if (item && itemSujo) salvarItem(); }
  });
  window.addEventListener('pagehide', aoSumir);
  window.addEventListener('online', () => { if (reg) { reg.semRede = false; sincronizar(); enviarFotosPendentes(); } if (item && itemSujo) salvarItem(); });
  window.addEventListener('beforeunload', (e) => {
    if ((reg && (reg.sujo || fotosFaltandoDe(reg))) || (item && itemSujo)) { aoSumir(); e.preventDefault(); e.returnValue = ''; }
  });

  window.__obra = { estado: () => reg, item: () => item, itens: () => itens, sincronizar, rascunhos: lerRascunhos };

  iniciar();
})();
