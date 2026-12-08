// Tela de REUNIÕES E VISITAS (antes "Acompanhamento") (/acompanhamento?l=<link do projeto>), feita para o celular.
// Cada registro = data + nome da loja + blocos de texto e fotos NA ORDEM em que foram feitos.
// Salva sozinho: cada alteração é guardada NO APARELHO na hora (localStorage; as fotos que ainda não subiram ficam no IndexedDB) e enviada ao
// servidor logo depois. Se a tela apagar, a rede cair ou a página fechar, nada se perde: ao voltar, o que estava guardado continua e sobe.
(function () {
  const LADO_MAXIMO = 2560;
  const QUALIDADE = 0.82;
  const ESPERA_DIGITANDO = 1200;
  const ESPERA_RETENTATIVA = 6000;

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const LINK = params.get('l');
  const REGISTRO_PEDIDO = params.get('r');
  const PEDIU_NOVO = params.get('novo') === '1'; // "Novo registro" do programa abre aqui
  const BASE = LINK ? `/api/acomp/${encodeURIComponent(LINK)}` : null;

  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const novoIdBloco = () => 'bl_' + hex(9);
  const novoIdFoto = () => 'ft_' + hex(10);
  const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dataBR = (iso) => String(iso || '').split('-').reverse().join('/');
  const nFotos = (n) => `${n} ${n === 1 ? 'foto' : 'fotos'}`;
  const mostrar = (id, sim) => $(id).classList.toggle('escondido', !sim);
  // o bloco de texto de uma nota (título e checklist só existem se a pessoa usou: o que não vai, o servidor mantém)
  const copiaTexto = (b) => ({ id: b.id, tipo: 'texto', texto: b.texto, titulo: b.titulo, checklist: b.checklist && b.checklist.map((c) => ({ texto: c.texto, feito: !!c.feito })) });
  const notaVazia = (b) => !String(b.texto || '').trim() && !String(b.titulo || '').trim() && !(b.checklist || []).length;
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- guardado no aparelho ----------
  const CHAVE_RASCUNHOS = `acomp_rascunhos_${LINK}`;
  function lerRascunhos() { try { return JSON.parse(localStorage.getItem(CHAVE_RASCUNHOS) || '{}') || {}; } catch (e) { return {}; } }
  function gravarRascunhos(obj) { try { localStorage.setItem(CHAVE_RASCUNHOS, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  const memoriaFotos = new Map(); // reserva se o IndexedDB não estiver disponível
  let dbPromessa = null;
  function abrirDb() {
    if (!dbPromessa) {
      dbPromessa = new Promise((resolve) => {
        try {
          const pedido = indexedDB.open('renderia-acompanhamento', 1);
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
  const definitivo = (e) => e && !e.semRede && e.status && e.status < 500 && e.status !== 429; // erro que repetir não resolve

  // ---------- o registro aberto ----------
  // reg = { chave, id (null até o servidor criar), data, loja, concluido, sujo, versao, blocos: [{ id, tipo:'texto', texto } | { id, tipo:'foto', nome, estado:'ok'|'pendente'|'falhou', url, miniatura }] }
  let reg = null;
  let limites = { fotosPorRegistro: 200 };
  let temporizadorSalvar = null;
  let temporizadorRetentativa = null;
  let sincronizando = false;
  let sincronizarDeNovo = false;
  let preparando = 0;
  let enviandoFotos = false;
  let filaPreparo = Promise.resolve();
  let chaveAberta = null;

  const chaveLocal = (r) => r.id || ('novo_' + r.chave);
  function paraRascunho(r) {
    return {
      chave: r.chave, id: r.id, data: r.data, loja: r.loja, concluido: !!r.concluido, sujo: !!r.sujo,
      blocos: r.blocos.map((b) => (b.tipo === 'texto' ? copiaTexto(b) : { id: b.id, tipo: 'foto', nome: b.nome, estado: b.estado, legenda: b.legenda }))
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
  function atualizarSituacao() {
    if (!reg) return;
    const fotosFaltando = reg.blocos.filter((b) => b.tipo === 'foto' && b.estado !== 'ok').length;
    if (preparando) return situacao(`Preparando ${nFotos(preparando)}…`);
    if (enviandoFotos) return situacao(`Enviando fotos (${fotosFaltando} restante${fotosFaltando === 1 ? '' : 's'})…`);
    if (sincronizando) return situacao('Salvando…');
    if (reg.sujo || fotosFaltando) {
      if (reg.ultimoErroDefinitivo) return situacao(`${reg.ultimoErroDefinitivo}`, 'aviso-salvo');
      return situacao(reg.semRede ? 'Sem conexão: guardado no celular. Envia sozinho quando o sinal voltar.' : 'Alterações ainda não enviadas…', reg.semRede ? 'aviso-salvo' : '');
    }
    situacao('✓ Salvo', 'ok');
  }

  // ---------- desenhar o editor ----------
  function autoAltura(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(96, ta.scrollHeight + 2) + 'px'; }

  // Uma NOTA = um bloco de texto + as fotos que vêm logo depois dele (até o próximo texto).
  function normalizarNotas(r) {
    if (!r.blocos.length || r.blocos[0].tipo !== 'texto') r.blocos.unshift({ id: novoIdBloco(), tipo: 'texto', texto: '' });
  }
  function notasDe(r) {
    const notas = [];
    r.blocos.forEach((b) => { if (b.tipo === 'texto') notas.push({ texto: b, fotos: [] }); else if (notas.length) notas[notas.length - 1].fotos.push(b); });
    return notas;
  }
  let notaAlvo = null; // a nota que pediu as fotos (id do bloco de texto dela)

  function desenharFoto(b) {
    const caixa = document.createElement('div');
    caixa.className = 'bloco-foto' + (b.estado === 'falhou' ? ' falhou' : '');
    const img = document.createElement('img');
    img.alt = b.nome || 'foto'; img.loading = 'lazy';
    img.src = b.miniatura || b.url || '';
    img.addEventListener('error', () => { if (!b.recarregado && reg.id) { b.recarregado = true; recarregarLinks(); } });
    caixa.appendChild(img);
    if (b.estado !== 'ok') { const selo = document.createElement('span'); selo.className = 'selo'; selo.textContent = b.estado === 'falhou' ? 'não enviou — toque para tentar' : 'ainda não enviada'; caixa.appendChild(selo); }
    if (b.estado === 'falhou') caixa.addEventListener('click', () => { b.estado = 'pendente'; desenharBlocos(); enviarFotosPendentes(); });
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Tirar esta foto');
    x.addEventListener('click', (ev) => { ev.stopPropagation(); tirarFoto(b); });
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
  function botaoDaNota(texto, aoClicar) {
    const bt = document.createElement('button');
    bt.type = 'button'; bt.className = 'botao'; bt.innerHTML = texto;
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
      const titulo = document.createElement('input');
      titulo.type = 'text'; titulo.className = 'nota-titulo-campo'; titulo.maxLength = 120; titulo.value = b.titulo || '';
      titulo.placeholder = 'Nota ' + (i + 1) + ' (título)'; titulo.setAttribute('aria-label', 'Título da nota ' + (i + 1));
      titulo.addEventListener('input', () => { b.titulo = titulo.value; alterou(); });
      topo.appendChild(titulo);
      if (notas.length > 1) {
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'nota-excluir'; x.textContent = '✕ Excluir nota'; x.setAttribute('aria-label', 'Excluir a nota ' + (i + 1));
        x.addEventListener('click', () => excluirNota(b));
        topo.appendChild(x);
      }
      cartao.appendChild(topo);
      const ta = document.createElement('textarea');
      ta.className = 'bloco-texto'; ta.value = b.texto; ta.dataset.id = b.id; ta.rows = 3; ta.maxLength = 20000;
      ta.placeholder = 'Escreva a nota aqui. As fotos dela entram logo abaixo.';
      ta.addEventListener('input', () => { b.texto = ta.value; autoAltura(ta); alterou(); });
      cartao.appendChild(ta);
      requestAnimationFrame(() => autoAltura(ta));
      if ((b.checklist || []).length) cartao.appendChild(desenharChecklist(b));
      if (nota.fotos.length) {
        const grade = document.createElement('div'); grade.className = 'bloco-fotos';
        nota.fotos.forEach((f) => grade.appendChild(comLegenda(desenharFoto(f), f, (v) => { f.legenda = v; alterou(); })));
        cartao.appendChild(grade);
      }
      const acoes = document.createElement('div'); acoes.className = 'nota-acoes';
      const btItem = botaoDaNota(icone('clipboard-list') + ' Item de checklist', () => novoItemChecklist(b));
      btItem.classList.add('largo');
      acoes.appendChild(btItem);
      acoes.appendChild(botaoDaNota(icone('image') + ' Fotos da galeria', () => { notaAlvo = b.id; $('entradaGaleria').click(); }));
      acoes.appendChild(botaoDaNota(icone('camera') + ' Tirar foto', () => { notaAlvo = b.id; $('entradaCamera').click(); }));
      cartao.appendChild(acoes);
      area.appendChild(cartao);
    });
    devolverCursor();
    atualizarSituacao();
  }

  function desenharChecklist(b) {
    const lista = document.createElement('div'); lista.className = 'checklist'; lista.dataset.checklist = b.id;
    b.checklist.forEach((c) => {
      const linha = document.createElement('div'); linha.className = 'check-linha' + (c.feito ? ' feito' : '');
      const caixa = document.createElement('input'); caixa.type = 'checkbox'; caixa.checked = !!c.feito; caixa.setAttribute('aria-label', 'Concluído');
      caixa.addEventListener('change', () => { c.feito = caixa.checked; linha.classList.toggle('feito', c.feito); alterou(); });
      const campo = document.createElement('input'); campo.type = 'text'; campo.maxLength = 500; campo.value = c.texto; campo.placeholder = 'Item';
      campo.addEventListener('input', () => { c.texto = campo.value; alterou(); });
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); novoItemChecklist(b, c); } });
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Tirar este item');
      x.addEventListener('click', () => { b.checklist.splice(b.checklist.indexOf(c), 1); desenharBlocos(); alterou(); });
      linha.append(caixa, campo, x);
      lista.appendChild(linha);
    });
    return lista;
  }
  function novoItemChecklist(b, depoisDe) {
    if (!b.checklist) b.checklist = [];
    if (b.checklist.length >= 100) return;
    const pos = depoisDe ? b.checklist.indexOf(depoisDe) + 1 : b.checklist.length;
    b.checklist.splice(pos, 0, { texto: '', feito: false });
    desenharBlocos(); alterou();
    const campos = document.querySelectorAll('.checklist[data-checklist="' + b.id + '"] input[type="text"]');
    if (campos[pos]) campos[pos].focus();
  }

  // Nota nova no fim (se a última ainda está vazia, é nela que se escreve)
  function novaNota() {
    if (!reg) return;
    const notas = notasDe(reg);
    const ultima = notas[notas.length - 1];
    let alvo;
    if (ultima && notaVazia(ultima.texto) && !ultima.fotos.length) alvo = ultima.texto.id;
    else {
      alvo = novoIdBloco();
      reg.blocos.push({ id: alvo, tipo: 'texto', texto: '' });
      desenharBlocos(); alterou();
    }
    const ta = document.querySelector('.bloco-texto[data-id="' + alvo + '"]');
    if (ta) { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); ta.focus(); }
  }

  async function excluirNota(b) {
    const nota = notasDe(reg).find((n) => n.texto === b);
    if (!nota) return;
    const algo = !notaVazia(b) || nota.fotos.length;
    if (algo && !(await confirmar('Excluir esta nota' + (nota.fotos.length ? ' e as ' + nFotos(nota.fotos.length) + ' dela' : '') + '?\n\nNão dá para desfazer.'))) return;
    const r = reg;
    try {
      for (const f of nota.fotos) if (f.estado === 'ok' && r.id) await chamar('/registros/' + encodeURIComponent(r.id) + '/fotos/' + encodeURIComponent(f.id), { method: 'DELETE' }).catch((e) => { if (e.status !== 404) throw e; });
    } catch (e) { situacao('Não consegui excluir as fotos agora: ' + e.message, 'aviso-salvo'); return; }
    for (const f of nota.fotos) { await apagarFoto(r.chave + ':' + f.id); if (f.miniatura) URL.revokeObjectURL(f.miniatura); }
    const ids = new Set([b.id, ...nota.fotos.map((f) => f.id)]);
    r.blocos = r.blocos.filter((x) => !ids.has(x.id));
    normalizarNotas(r);
    desenharBlocos(); alterou();
  }

  async function recarregarLinks() { // os endereços das fotos duram 1 h: pede de novo
    try {
      const r = (await chamar(`/registros/${encodeURIComponent(reg.id)}`)).registro;
      const porId = new Map(r.blocos.filter((b) => b.tipo === 'foto').map((b) => [b.id, b.url]));
      reg.blocos.forEach((b) => { if (b.tipo === 'foto' && porId.has(b.id)) b.url = porId.get(b.id); });
      desenharBlocos();
    } catch (e) { /* sem rede: a foto aparece depois */ }
  }

  // ---------- alterações e salvamento ----------
  function alterou() {
    if (!reg) return;
    reg.sujo = true; reg.versao = (reg.versao || 0) + 1;
    reg.ultimoErroDefinitivo = '';
    guardarLocal();
    atualizarSituacao();
    clearTimeout(temporizadorSalvar);
    temporizadorSalvar = setTimeout(() => sincronizar(), ESPERA_DIGITANDO);
  }

  function corpoDoRegistro() {
    return {
      data: reg.data, loja: reg.loja, concluido: !!reg.concluido,
      blocos: reg.blocos.filter((b) => b.tipo === 'texto' || b.estado === 'ok').map((b) => (b.tipo === 'texto' ? copiaTexto(b) : { id: b.id, tipo: 'foto', legenda: b.legenda }))
    };
  }

  // `fechando`: a página está sumindo (keepalive deixa o pedido terminar mesmo assim)
  async function sincronizar({ fechando } = {}) {
    if (!reg) return;
    clearTimeout(temporizadorSalvar); clearTimeout(temporizadorRetentativa);
    if (sincronizando) { sincronizarDeNovo = true; return; }
    if (!reg.sujo) return;
    if (!reg.data) { reg.ultimoErroDefinitivo = 'Informe a data do registro.'; atualizarSituacao(); return; }
    sincronizando = true; atualizarSituacao();
    const r = reg; const versao = r.versao;
    try {
      if (!r.id) {
        const criado = await chamar('/registros', comJson('POST', { chave: r.chave, data: r.data, loja: r.loja }, fechando ? { keepalive: true } : null));
        const todos = lerRascunhos(); delete todos['novo_' + r.chave]; gravarRascunhos(todos);
        r.id = criado.registro.id;
        if (r === reg) history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}&r=${encodeURIComponent(r.id)}`);
      }
      await chamar(`/registros/${encodeURIComponent(r.id)}`, comJson('PUT', corpoDoRegistro(), fechando ? { keepalive: true } : null));
      r.semRede = false; r.ultimoErroDefinitivo = '';
      if (r.versao === versao) { r.sujo = false; }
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
    if (reg === r && !r.sujo) enviarFotosPendentes();
  }

  // ---------- fotos ----------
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
  const blobParaUrl = (blob) => URL.createObjectURL(blob);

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
          const totalFotos = meu.blocos.filter((b) => b.tipo === 'foto').length;
          if (totalFotos >= (limites.fotosPorRegistro || 200)) { sobraram++; }
          else {
            const { img, soltar } = await abrirImagem(arquivo);
            let blob; let mini;
            try { blob = await jpegQueCabe(img); mini = await paraJpeg(desenhar(img, 480), 0.7); } finally { soltar(); }
            const id = novoIdFoto();
            const nome = String(arquivo.name || 'foto').replace(/\.[^.]*$/, '') + '.jpg';
            await guardarFoto(`${meu.chave}:${id}`, { blob, mini, nome });
            if (reg !== meu) { await apagarFoto(`${meu.chave}:${id}`); continue; }
            inserirFoto({ id, tipo: 'foto', nome, estado: 'pendente', miniatura: blobParaUrl(mini) }, idNota);
          }
        } catch (e) { falhas.push(`${arquivo.name || 'foto'}: ${e.message}`); }
        preparando--;
        if (reg === meu) atualizarSituacao();
      }
      if (reg === meu) {
        const avisos = [];
        if (falhas.length) avisos.push(`Não entraram: ${falhas.slice(0, 3).join('; ')}${falhas.length > 3 ? ` e mais ${falhas.length - 3}` : ''}.`);
        if (sobraram) avisos.push(`Cada registro aceita até ${limites.fotosPorRegistro} fotos: ${sobraram} ficaram de fora. Faça outro registro.`);
        $('avisoFotos').textContent = avisos.join(' '); mostrar('avisoFotos', !!avisos.length);
      }
      enviarFotosPendentes();
    });
  }

  // a foto entra no fim da nota que pediu (depois da última foto dela); sem nota válida, no fim do registro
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
        if (r.sujo || !r.id) { await sincronizarAgora(); if (r.sujo || !r.id) break; } // o registro precisa existir no servidor antes da foto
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
          await chamar(`/registros/${encodeURIComponent(r.id)}/fotos`, { method: 'POST', body: form });
          b.estado = 'ok'; r.semRede = false;
          await apagarFoto(`${r.chave}:${b.id}`);
          r.sujo = true; r.versao = (r.versao || 0) + 1; // a ordem final vai no próximo salvamento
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
      if (reg === r) atualizarSituacao();
    }
  }
  const sincronizarAgora = async () => { clearTimeout(temporizadorSalvar); if (sincronizando) { await esperarFim(); } if (reg && reg.sujo) await sincronizar(); if (sincronizando) await esperarFim(); };
  async function esperarFim() { for (let i = 0; i < 400 && sincronizando; i++) await esperar(50); }

  async function tirarFoto(b) {
    if (!(await confirmar('Tirar esta foto do registro?\n\nEla some do registro (a cópia que está na galeria do seu celular não muda).', { sim: 'Tirar' }))) return;
    const r = reg;
    try {
      if (b.estado === 'ok' && r.id) await chamar(`/registros/${encodeURIComponent(r.id)}/fotos/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
    } catch (e) { if (e.status !== 404) { situacao(`Não consegui tirar a foto agora: ${e.message}`, 'aviso-salvo'); return; } }
    await apagarFoto(`${r.chave}:${b.id}`);
    if (b.miniatura) URL.revokeObjectURL(b.miniatura);
    r.blocos = r.blocos.filter((x) => x !== b);
    normalizarNotas(r);
    desenharBlocos();
    alterou();
  }

  let travaDeTela = null;
  async function manterTelaLigada(sim) {
    try {
      if (sim && navigator.wakeLock) travaDeTela = await navigator.wakeLock.request('screen');
      else if (!sim && travaDeTela) { await travaDeTela.release(); travaDeTela = null; }
    } catch (e) { /* nem todo aparelho deixa */ }
  }

  // ---------- telas ----------
  function aberturaDoEditor() {
    escolhendo = false; marcados.clear(); pdfPronto = null; mostrar('pdfPronto', false);
    mostrar('telaLista', false); mostrar('erroGeral', false); mostrar('telaEditor', true);
    $('campoData').value = reg.data; $('campoLoja').value = reg.loja;
    mostrar('avisoFotos', false);
    desenharBlocos();
    window.scrollTo(0, 0);
    chaveAberta = chaveLocal(reg);
  }

  function novoRegistro() {
    reg = { chave: 'r' + hex(10), id: null, data: hojeLocal(), loja: '', concluido: false, sujo: true, versao: 1, blocos: [{ id: novoIdBloco(), tipo: 'texto', texto: '' }] };
    guardarLocal();
    aberturaDoEditor();
    sincronizar(); // já cria o registro no servidor: a partir daqui nada se perde
  }

  // Abre um registro: o servidor vale, a não ser que este aparelho tenha algo guardado que ainda não subiu.
  async function abrirRegistro(id) {
    const local = lerRascunhos()[id];
    let doServidor = null;
    try { doServidor = (await chamar(`/registros/${encodeURIComponent(id)}`)).registro; }
    catch (e) { if (!local) throw e; }
    if (local && local.sujo) {
      reg = { chave: local.chave, id: local.id, data: local.data, loja: local.loja, concluido: !!local.concluido, sujo: true, versao: 1, blocos: [] };
      const urls = new Map(((doServidor && doServidor.blocos) || []).filter((b) => b.tipo === 'foto').map((b) => [b.id, b.url]));
      for (const b of local.blocos) {
        if (b.tipo === 'texto') reg.blocos.push(copiaTexto(b));
        else {
          const nb = { id: b.id, tipo: 'foto', nome: b.nome, estado: b.estado, url: urls.get(b.id), legenda: b.legenda };
          if (b.estado !== 'ok') { const g = await lerFoto(`${local.chave}:${b.id}`); if (g && g.mini) nb.miniatura = blobParaUrl(g.mini); else nb.estado = nb.estado === 'ok' ? 'ok' : 'falhou'; }
          if (b.estado === 'ok' && !nb.url) continue; // a foto saiu do servidor: não volta sozinha
          reg.blocos.push(nb);
        }
      }
      // fotos que o servidor tem e o rascunho não cita (de outro aparelho): entram no fim
      (doServidor ? doServidor.blocos : []).filter((b) => b.tipo === 'foto' && !reg.blocos.some((x) => x.id === b.id)).forEach((b) => reg.blocos.push({ id: b.id, tipo: 'foto', nome: b.nome, estado: 'ok', url: b.url, legenda: b.legenda }));
      normalizarNotas(reg);
    } else {
      reg = { chave: (local && local.chave) || ('s' + id), id: doServidor.id, data: doServidor.data, loja: doServidor.loja, concluido: !!doServidor.concluido, sujo: false, versao: 0,
        blocos: doServidor.blocos.map((b) => (b.tipo === 'texto' ? copiaTexto(b) : { id: b.id, tipo: 'foto', nome: b.nome, estado: 'ok', url: b.url, legenda: b.legenda })) };
      normalizarNotas(reg);
    }
    aberturaDoEditor();
    atualizarSituacao();
    if (reg.sujo) sincronizar();
    else enviarFotosPendentes();
  }
  async function abrirRascunhoNovo(chave) {
    const local = lerRascunhos()[chave];
    if (!local) return;
    reg = { chave: local.chave, id: null, data: local.data, loja: local.loja, concluido: !!local.concluido, sujo: true, versao: 1, blocos: [] };
    for (const b of local.blocos) {
      if (b.tipo === 'texto') reg.blocos.push(copiaTexto(b));
      else { const g = await lerFoto(`${local.chave}:${b.id}`); reg.blocos.push({ id: b.id, tipo: 'foto', nome: b.nome, legenda: b.legenda, estado: g ? 'pendente' : 'falhou', miniatura: g && g.mini ? blobParaUrl(g.mini) : '' }); }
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
    try { await sincronizarAgora(); await Promise.race([enviarFotosPendentes(), esperar(15000)]); } catch (e) { /* o que não subiu fica guardado no aparelho */ }
    $('btnVoltar').disabled = false;
    // tudo no servidor: a cópia guardada no aparelho não serve mais (só o que ainda não subiu continua guardado)
    if (reg.id && !reg.sujo && !reg.blocos.some((b) => b.tipo === 'foto' && b.estado !== 'ok')) esquecerLocal(reg);
    reg = null; chaveAberta = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarLista();
  }

  async function concluir() {
    if (!reg) return;
    reg.concluido = true; alterou();
    $('btnConcluir').disabled = true;
    await fecharEditor();
    $('btnConcluir').disabled = false;
  }

  function etiquetaDe(texto, classe) { const s = document.createElement('span'); s.className = 'etiqueta ' + classe; s.textContent = texto; return s; }
  function desenharLista(registros) {
    registrosDaLista = registros;
    const rascunhosNovos = Object.entries(lerRascunhos()).filter(([k, d]) => k.startsWith('novo_') && !d.id);
    const ul = $('listaRegistros'); ul.textContent = '';
    rascunhosNovos.forEach(([chave, d]) => {
      const li = document.createElement('li');
      const titulo = document.createElement('strong'); titulo.textContent = `${dataBR(d.data)} · ${d.loja || 'Sem nome'}`; titulo.appendChild(etiquetaDe('guardado no celular', 'local'));
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = 'Ainda não chegou ao servidor. Toque para abrir e enviar.';
      li.append(titulo, meta);
      li.addEventListener('click', () => abrirRascunhoNovo(chave));
      ul.appendChild(li);
    });
    registros.forEach((r) => {
      const li = document.createElement('li');
      const titulo = document.createElement('strong'); titulo.textContent = `${dataBR(r.data)} · ${r.loja || 'Sem nome'}`;
      titulo.appendChild(etiquetaDe(r.concluido ? 'concluído' : 'em andamento', r.concluido ? 'concluido' : ''));
      const sujo = (lerRascunhos()[r.id] || {}).sujo;
      if (sujo) titulo.appendChild(etiquetaDe('alterações não enviadas', 'local'));
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = nFotos(r.nFotos);
      li.append(titulo, meta);
      if (r.trecho) { const t = document.createElement('div'); t.className = 'trecho'; t.textContent = r.trecho; li.appendChild(t); }
      if (escolhendo) {
        li.className = 'escolhivel' + (marcados.has(r.id) ? ' marcado' : '');
        const caixa = document.createElement('input'); caixa.type = 'checkbox'; caixa.checked = marcados.has(r.id); caixa.tabIndex = -1;
        titulo.insertBefore(caixa, titulo.firstChild);
        li.addEventListener('click', () => { if (marcados.has(r.id)) marcados.delete(r.id); else marcados.add(r.id); desenharLista(registrosDaLista); });
      } else li.addEventListener('click', () => abrirRegistro(r.id).catch((e) => { $('avisoLista').textContent = e.message; }));
      ul.appendChild(li);
    });
    // reuniões no lugar certo pela data (a lista é da mais nova para a mais antiga)
    const itens = Array.from(ul.children).slice(rascunhosNovos.length).map((li, i) => ({ li, data: registros[i].data }));
    reunioes.forEach((a) => { const reg = window.VisitasPdf.deReuniao(a); itens.push({ li: itemDeReuniao(a, reg), data: reg.data }); });
    itens.sort((x, y) => String(y.data).localeCompare(String(x.data))).forEach((x) => ul.appendChild(x.li));
    mostrar('listaVazia', !rascunhosNovos.length && !registros.length && !reunioes.length);
    mostrar('btnPdfVisitas', !!(registros.length || reunioes.length) && !escolhendo);
    mostrar('painelPdf', escolhendo);
    $('btnPdfGerar').disabled = !marcados.size;
    $('btnPdfGerar').textContent = marcados.size ? `Gerar PDF (${marcados.size})` : 'Marque os registros';
  }

  // ---------- PDF (no próprio aparelho): um, vários ou todos de um período ----------
  let registrosDaLista = [];
  let escolhendo = false;
  const marcados = new Set();
  let pdfPronto = null;

  function escolherParaPdf(sim) {
    escolhendo = sim; marcados.clear(); $('pdfDe').value = ''; $('pdfAte').value = '';
    mostrar('pdfPronto', false); pdfPronto = null;
    desenharLista(registrosDaLista);
  }
  function marcarPeriodo() {
    const de = $('pdfDe').value, ate = $('pdfAte').value;
    marcados.clear();
    if (de || ate) registrosDaLista.concat(reunioes.map(window.VisitasPdf.deReuniao)).filter((r) => (!de || r.data >= de) && (!ate || r.data <= ate)).forEach((r) => marcados.add(r.id));
    desenharLista(registrosDaLista);
  }
  async function gerarPdf(ids, botao) {
    botao.disabled = true;
    mostrar('pdfPronto', true); mostrar('btnPdfEnviar', false); mostrar('btnPdfBaixar', false);
    $('pdfNome').textContent = 'Gerando o PDF…';
    $('pdfPronto').scrollIntoView({ block: 'nearest' });
    try {
      const completos = [];
      if (ids.some((id) => reunioes.some((a) => a.id === id))) await carregarAtas(); // endereços novos das páginas
      for (const id of ids) {
        const ata = reunioes.find((a) => a.id === id);
        completos.push(ata ? window.VisitasPdf.deReuniao(ata) : (await chamar(`/registros/${encodeURIComponent(id)}`)).registro); // endereços novos das fotos
      }
      const cabecalho = await chamar('/cabecalho-pdf').catch(() => ({}));
      const pdf = await window.VisitasPdf.gerar({
        nomeProjeto: $('nomeProjeto').textContent, nomeEscritorio: $('nomeEscritorio').textContent, registros: completos,
        cliente: cabecalho.ficha || cabecalho.cliente, logo: cabecalho.logo,
        aoProgredir: (n, total) => { $('pdfNome').textContent = `Gerando o PDF… ${n} de ${total}`; }
      });
      pdfPronto = pdf;
      const arquivo = new File([pdf.blob], pdf.nome, { type: 'application/pdf' });
      mostrar('btnPdfEnviar', !!(navigator.canShare && navigator.canShare({ files: [arquivo] })));
      mostrar('btnPdfBaixar', true);
      $('pdfNome').textContent = `PDF pronto: ${pdf.nome}${pdf.semFoto ? ` (${pdf.semFoto} foto(s) não carregaram)` : ''}`;
    } catch (e) { $('pdfNome').textContent = 'Não consegui gerar o PDF: ' + (e.semRede ? 'sem conexão.' : e.message); }
    botao.disabled = false;
  }
  async function pdfDoRegistroAberto() {
    if (!reg) return;
    $('btnPdfRegistro').disabled = true;
    await sincronizarAgora();
    await Promise.race([enviarFotosPendentes(), esperar(20000)]);
    const faltam = reg && (reg.sujo || !reg.id || reg.blocos.some((b) => b.tipo === 'foto' && b.estado !== 'ok'));
    $('btnPdfRegistro').disabled = false;
    if (faltam) { mostrar('pdfPronto', true); mostrar('btnPdfEnviar', false); mostrar('btnPdfBaixar', false); $('pdfNome').textContent = 'Ainda há coisas para enviar. Espere aparecer "✓ Salvo" e toque de novo.'; return; }
    await gerarPdf([reg.id], $('btnPdfRegistro'));
  }
  async function enviarPdf() {
    if (!pdfPronto) return;
    try { await navigator.share({ files: [new File([pdfPronto.blob], pdfPronto.nome, { type: 'application/pdf' })], title: pdfPronto.nome }); }
    catch (e) { /* a pessoa fechou */ }
  }
  function baixarPdf() {
    if (!pdfPronto) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(pdfPronto.blob); a.download = pdfPronto.nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // Excluir o registro inteiro: vai para a lixeira do escritório (30 dias), porque este link não tem senha.
  async function excluirRegistro() {
    if (!reg) return;
    if (!(await confirmar('Excluir este registro?\n\nO texto e as fotos saem daqui. O escritório consegue recuperar pela lixeira por 30 dias.', { sim: 'Excluir', perigo: true }))) return;
    const r = reg;
    clearTimeout(temporizadorSalvar); clearTimeout(temporizadorRetentativa);
    await esperarFim();
    try { if (r.id) await chamar(`/registros/${encodeURIComponent(r.id)}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404) { situacao('Não consegui excluir agora: ' + e.message, 'aviso-salvo'); return; } }
    for (const b of r.blocos) if (b.tipo === 'foto') await apagarFoto(`${r.chave}:${b.id}`);
    esquecerLocal(r);
    reg = null; chaveAberta = null;
    history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`);
    await mostrarLista();
  }

  // Reuniões (atas da lousa e as presenciais): só para quem veio do dashboard (a sessão está neste aparelho). Elas entram na MESMA
  // lista das visitas, por data.
  let reunioes = [];
  let reuniaoEmEdicao = null;
  function sessaoDoDashboard() {
    try {
      const origem = JSON.parse(sessionStorage.getItem('renderia_origem_' + LINK) || 'null');
      const token = origem && localStorage.getItem('renderia_dash_token_' + origem.c);
      return token ? { url: `/api/dashboard/${encodeURIComponent(origem.c)}/projetos/${encodeURIComponent(origem.p)}/reunioes`, token } : null;
    } catch (e) { return null; }
  }
  async function carregarAtas() {
    const s = sessaoDoDashboard();
    mostrar('btnNovaReuniao', !!s); mostrar('avisoAtas', !!s);
    if (!s) return;
    try {
      const resp = await fetch(s.url, { headers: { 'x-dashboard-token': s.token } });
      if (!resp.ok) return;
      reunioes = (await resp.json()).reunioes || [];
      desenharLista(registrosDaLista);
    } catch (e) { /* sem rede: a lista de visitas continua */ }
  }
  function itemDeReuniao(a, reg) {
    const li = document.createElement('li');
    li.dataset.reuniao = a.id;
    const titulo = document.createElement('strong'); titulo.textContent = `${dataBR(reg.data)} · ${a.titulo}`;
    titulo.appendChild(etiquetaDe('reunião', 'reuniao'));
    li.appendChild(titulo);
    if (escolhendo) {
      li.className = 'escolhivel' + (marcados.has(a.id) ? ' marcado' : '');
      const caixa = document.createElement('input'); caixa.type = 'checkbox'; caixa.checked = marcados.has(a.id); caixa.tabIndex = -1;
      titulo.insertBefore(caixa, titulo.firstChild);
      li.addEventListener('click', () => { if (marcados.has(a.id)) marcados.delete(a.id); else marcados.add(a.id); desenharLista(registrosDaLista); });
      return li;
    }
    const d = document.createElement('details');
    const resumo = document.createElement('summary'); resumo.textContent = a.presencial ? 'Ver anotações' : 'Ver anotações e páginas';
    d.appendChild(resumo);
    [a.apresentado && 'Apresentado: ' + a.apresentado, a.notas || 'Sem anotações.'].filter(Boolean).forEach((t) => { const p = document.createElement('p'); p.className = 'ata-texto'; p.textContent = t; d.appendChild(p); });
    (a.prints || []).forEach((pr) => { const img = document.createElement('img'); img.src = pr.url; img.alt = pr.rotulo || 'página da reunião'; img.loading = 'lazy'; img.style.maxWidth = '100%'; d.appendChild(img); });
    const acoes = document.createElement('div'); acoes.className = 'nota-acoes';
    const botao = (texto, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'botao botao-pequeno'; b.textContent = texto; b.addEventListener('click', () => fn(b)); acoes.appendChild(b); };
    botao('Editar', () => abrirFormReuniao(a, reg));
    botao('PDF', (b) => gerarPdf([a.id], b));
    d.appendChild(acoes);
    li.appendChild(d);
    return li;
  }
  function abrirFormReuniao(a, reg) {
    reuniaoEmEdicao = a ? a.id : null;
    $('reuData').value = a ? reg.data : new Intl.DateTimeFormat('en-CA').format(new Date());
    $('reuTitulo').value = a ? a.titulo : '';
    $('reuNotas').value = a ? (a.notas || '') : '';
    $('reuErro').textContent = '';
    mostrar('formReuniao', true);
    $('formReuniao').scrollIntoView({ block: 'nearest' });
  }
  async function salvarReuniao() {
    const s = sessaoDoDashboard();
    if (!s) { $('reuErro').textContent = 'Entre de novo pelo dashboard.'; return; }
    $('btnReuSalvar').disabled = true;
    try {
      const resp = await fetch(s.url + (reuniaoEmEdicao ? '/' + encodeURIComponent(reuniaoEmEdicao) : ''), {
        method: reuniaoEmEdicao ? 'PUT' : 'POST', headers: { 'x-dashboard-token': s.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: $('reuData').value, titulo: $('reuTitulo').value, notas: $('reuNotas').value })
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.erro || 'Não consegui salvar agora.');
      mostrar('formReuniao', false);
      await carregarAtas();
    } catch (e) { $('reuErro').textContent = e.message; }
    $('btnReuSalvar').disabled = false;
  }

  async function mostrarLista() {
    carregarAtas();
    pdfPronto = null; mostrar('pdfPronto', false);
    mostrar('telaEditor', false); mostrar('telaLista', true); mostrar('erroGeral', false);
    $('avisoLista').textContent = '';
    try {
      const r = await chamar('');
      limites = Object.assign(limites, r.limites || {});
      desenharLista(r.registros);
    } catch (e) {
      desenharLista([]);
      $('avisoLista').textContent = e.semRede ? 'Sem conexão: mostrando só o que está guardado neste celular.' : e.message;
    }
  }

  function falhaGeral(mensagem, recarregar) {
    $('textoErroGeral').textContent = mensagem;
    mostrar('erroGeral', true); mostrar('telaLista', false); mostrar('telaEditor', false);
    mostrar('btnRecarregar', !!recarregar);
  }

  async function iniciar() {
    if (!BASE) return falhaGeral('Link incompleto. Confira se você copiou o endereço inteiro.');
    try {
      const r = await chamar('');
      $('nomeProjeto').textContent = r.nomeProjeto;
      $('nomeEscritorio').textContent = r.nomeEscritorio || '';
      limites = Object.assign(limites, r.limites || {});
      if (REGISTRO_PEDIDO && r.registros.some((x) => x.id === REGISTRO_PEDIDO)) return await abrirRegistro(REGISTRO_PEDIDO);
      mostrar('erroGeral', false); mostrar('telaLista', true);
      desenharLista(r.registros);
      carregarAtas();
      if (PEDIU_NOVO) { history.replaceState(null, '', `${location.pathname}?l=${encodeURIComponent(LINK)}`); novoRegistro(); }
    } catch (e) {
      $('nomeProjeto').textContent = 'Reuniões e Visitas';
      if (e.semRede && Object.keys(lerRascunhos()).length) { mostrar('telaLista', true); desenharLista([]); $('avisoLista').textContent = 'Sem conexão: mostrando só o que está guardado neste celular.'; return; }
      falhaGeral(e.message, !!(e.semRede || e.status >= 500));
    }
  }

  // ---------- ligações ----------
  $('btnNovoRegistro').addEventListener('click', novoRegistro);
  $('btnVoltar').addEventListener('click', fecharEditor);
  $('btnConcluir').addEventListener('click', concluir);
  $('btnRecarregar').addEventListener('click', iniciar);
  $('campoData').addEventListener('input', (e) => { if (reg) { reg.data = e.target.value; alterou(); } });
  $('campoLoja').addEventListener('input', (e) => { if (reg) { reg.loja = e.target.value; alterou(); } });
  $('entradaGaleria').addEventListener('change', (e) => { acrescentarFotos(e.target.files, notaAlvo); e.target.value = ''; });
  $('entradaCamera').addEventListener('change', (e) => { acrescentarFotos(e.target.files, notaAlvo); e.target.value = ''; });
  $('btnExcluirRegistro').addEventListener('click', excluirRegistro);
  $('btnNovaNota').addEventListener('click', novaNota);
  $('btnNovaReuniao').addEventListener('click', () => abrirFormReuniao(null));
  $('btnReuCancelar').addEventListener('click', () => mostrar('formReuniao', false));
  $('btnReuSalvar').addEventListener('click', salvarReuniao);
  $('btnPdfVisitas').addEventListener('click', () => escolherParaPdf(true));
  $('btnPdfCancelar').addEventListener('click', () => escolherParaPdf(false));
  $('btnPdfTodos').addEventListener('click', () => { registrosDaLista.concat(reunioes).forEach((r) => marcados.add(r.id)); desenharLista(registrosDaLista); });
  $('pdfDe').addEventListener('change', marcarPeriodo);
  $('pdfAte').addEventListener('change', marcarPeriodo);
  $('btnPdfGerar').addEventListener('click', async () => { await gerarPdf([...marcados], $('btnPdfGerar')); });
  $('btnPdfRegistro').addEventListener('click', pdfDoRegistroAberto);
  $('btnPdfEnviar').addEventListener('click', enviarPdf);
  $('btnPdfBaixar').addEventListener('click', baixarPdf);

  // a tela apagou / a aba foi para o fundo / a página vai fechar: guarda e tenta enviar JÁ
  function aoSumir() { if (reg) { guardarLocal(); if (reg.sujo && !sincronizando) sincronizar({ fechando: true }); } }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) aoSumir();
    else if (reg) { atualizarSituacao(); if (reg.sujo) sincronizar(); enviarFotosPendentes(); }
  });
  window.addEventListener('pagehide', aoSumir);
  window.addEventListener('online', () => { if (reg) { reg.semRede = false; sincronizar(); enviarFotosPendentes(); } });
  window.addEventListener('beforeunload', (e) => {
    if (reg && (reg.sujo || reg.blocos.some((b) => b.tipo === 'foto' && b.estado !== 'ok'))) { guardarLocal(); e.preventDefault(); e.returnValue = ''; }
  });

  // para os testes (nenhum efeito na tela)
  window.__acomp = { estado: () => reg, sincronizar, rascunhos: lerRascunhos };

  iniciar();
})();
