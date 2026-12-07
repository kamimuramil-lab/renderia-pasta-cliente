// planta.js -- tela da PLANTA BAIXA na página do cliente.
//
// O cliente abre a planta primeiro e navega pelos ícones: câmera = imagem
// fixa, pin vermelho = 360°. Cada ícone mostra o status da foto (verde =
// aprovada, laranja = alteração pedida). Posição dos ícones vem do servidor
// em FRAÇÃO da imagem (x, y de 0 a 1), então fica no lugar certo em
// qualquer tamanho de tela e em qualquer zoom.
//
// Carregado ANTES do main.js; usa `estado`, `escapeHtml`, `abrirCategoria`
// e `mostrarTelaGaleriaDaPlanta` do main.js só em tempo de CHAMADA.
(function () {
  const pid = (id) => document.getElementById(id);
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 6;

  const ST = {
    plantaId: null,
    z: 1, tx: 0, ty: 0,        // zoom e deslocamento (px) do palco dentro da área visível
    baseW: 0, baseH: 0,        // tamanho do palco com a planta "encaixada" na área visível (zoom 1)
    movido: false,             // true se o dedo/mouse arrastou (aí o toque NÃO conta como clique no ícone)
    ponteiros: new Map(),
    inicioArraste: null,
    distanciaPinca: 0,
    imgSrcAtual: null
  };

  // Nome pra mostrar ao cliente: o que o arquiteto deu; se vier vazio ou "Sem nome" (envios antigos), um
  // rótulo neutro por tipo -- nunca o texto cru "Sem nome".
  function nomeParaCliente(f) {
    const n = String((f && f.nomeExibicao) || '').trim();
    if (n && n.toLowerCase() !== 'sem nome') return n;
    return f && f.tipo === '360' ? 'Imagem 360°' : 'Imagem';
  }
  window.nomeParaCliente = nomeParaCliente;

  // ---------------------------------------------------------------- dados
  function plantasOrdenadas() {
    return [...((estado.galeria && estado.galeria.plantas) || [])].sort((a, b) => a.ordem - b.ordem);
  }
  function fotoTemIcone(f, idsPlantas) {
    return !f.arquivada && f.plantaId && idsPlantas.has(f.plantaId) && f.pinPlanta
      && Number.isFinite(f.pinPlanta.x) && Number.isFinite(f.pinPlanta.y);
  }
  // A planta só vira a tela inicial se o arquiteto JÁ posicionou algum ícone
  // (planta enviada mas vazia não deve esconder a galeria do cliente).
  function temPlantaUtil(galeria) {
    const ids = new Set(((galeria && galeria.plantas) || []).map((p) => p.id));
    return ((galeria && galeria.fotos) || []).some((f) => fotoTemIcone(f, ids));
  }
  function fotosDaPlanta(plantaId) {
    const ids = new Set([plantaId]);
    return estado.galeria.fotos.filter((f) => f.plantaId === plantaId && fotoTemIcone(f, ids));
  }
  function statusDaFoto(f) {
    if (f.aprovada) return 'aprovada';
    if ((f.comentarios || []).length) return 'alteracao';
    return 'pendente';
  }
  const TEXTO_STATUS = { aprovada: 'aprovada', alteracao: 'alteração solicitada', pendente: 'aguardando sua análise' };

  // ---------------------------------------------------------------- ícones
  const SVG_CAMERA = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>';
  const SVG_PIN360 = '<svg viewBox="0 0 24 30" width="30" height="38"><path d="M12 1C6.5 1 2 5.4 2 10.8c0 7.2 10 18.2 10 18.2s10-11 10-18.2C22 5.4 17.5 1 12 1z" fill="#e5372e" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="10.8" r="3.6" fill="#fff"/></svg>';

  function htmlPin(f) {
    const eh360 = f.tipo === '360';
    const status = statusDaFoto(f);
    const nome = nomeParaCliente(f);
    const insignia = status === 'aprovada' ? '<span class="pin-insignia aprovada">✓</span>'
      : status === 'alteracao' ? '<span class="pin-insignia alteracao">!</span>' : '';
    // data-x/data-y = fração (0..1) da planta; a posição em pixels sai de posicionarPins().
    // IMPORTANTE: a prévia NUNCA vira <img src=URL-da-foto> direto. O visualizador 360 baixa o MESMO arquivo por XHR (exige CORS) e o
    // navegador guarda a cópia SEM cabeçalho CORS se a foto entrar no cache por uma <img> comum: o 360 falhava com "The file ... could not
    // be accessed" (bug real de nov/2026). Ao contrário, uma <img crossorigin> pode falhar quando a mesma foto já está no cache SEM CORS
    // (aberta no visualizador) e quebrava a prévia (ícone de imagem quebrada). Por isso a prévia é baixada por fetch com cache:'no-store'
    // (não lê nem grava o cache do navegador, então não conflita com nada) e vira um blob local -- ver previaDaFoto().
    // A prévia (data-src) só é baixada quando o mouse/foco chega no ícone -- baixar a imagem de todos
    // os ícones ao abrir a planta seria pesado (principalmente no celular).
    return `<button class="pin-planta ${eh360 ? 'pin-360' : 'pin-fixa'} status-${status}" data-foto-id="${f.id}"
        data-x="${f.pinPlanta.x}" data-y="${f.pinPlanta.y}"
        title="${escapeHtml(nome)} -- ${TEXTO_STATUS[status]}${f.revisao > 1 ? ' -- nova versão' : ''}" aria-label="${escapeHtml(nome)}${f.revisao > 1 ? `, versão ${f.revisao}` : ''}">
        <span class="pin-corpo">${eh360 ? SVG_PIN360 : SVG_CAMERA}</span>${insignia}${f.revisao > 1 ? `<span class="pin-revisao">${Number(f.revisao)}</span>` : ''}
        <span class="pin-rotulo">
          ${f.url ? `<img class="pin-rotulo-img" data-src="${escapeHtml(f.url)}" alt="" draggable="false">` : ''}
          <span>${escapeHtml(nome)}</span>
        </span>
      </button>`;
  }

  // "Leque" de visão da câmera (só imagem FIXA que o arquiteto direcionou): um degradê sutil que mostra pra onde a
  // foto aponta. `angulo` em graus, 0 = pra cima, crescendo no sentido horário. Fica ATRÁS do ícone, sem receber clique.
  function htmlLeque(f) {
    const ang = f.pinPlanta && f.pinPlanta.angulo;
    if (f.tipo === '360' || typeof ang !== 'number' || !Number.isFinite(ang)) return '';
    return `<div class="leque-planta" data-foto-id="${f.id}" data-x="${f.pinPlanta.x}" data-y="${f.pinPlanta.y}" style="--ang:${ang}deg" aria-hidden="true"></div>`;
  }

  // ---------------------------------------------------------------- zoom / posição
  function areaVisivel() {
    const r = pid('plantaViewport').getBoundingClientRect();
    return { w: r.width, h: r.height, esq: r.left, topo: r.top };
  }
  function limitar(v, mn, mx) { return Math.min(mx, Math.max(mn, v)); }

  function aplicarTransformacao() {
    const v = areaVisivel();
    const sw = ST.baseW * ST.z, sh = ST.baseH * ST.z;
    // Menor que a área visível -> centraliza; maior -> não deixa "sair" da tela.
    ST.tx = sw <= v.w ? (v.w - sw) / 2 : limitar(ST.tx, v.w - sw, 0);
    ST.ty = sh <= v.h ? (v.h - sh) / 2 : limitar(ST.ty, v.h - sh, 0);
    const palco = pid('plantaPalco');
    palco.style.transform = `translate(${ST.tx}px, ${ST.ty}px) scale(${ST.z})`;
    pid('plantaZoomValor').textContent = `${Math.round(ST.z * 100)}%`;
    posicionarPins();
  }

  // Os ícones NÃO ficam dentro do bloco que recebe zoom (aí o navegador amplia a "foto" deles e ficam
  // borrados). Ficam numa camada por cima, sem escala, e a posição de cada um em pixels é calculada aqui
  // a partir da posição (fração) na planta, do zoom e do deslocamento -- sempre nítidos, em qualquer zoom.
  function posicionarPins() {
    pid('plantaPins').querySelectorAll('.pin-planta').forEach((el) => {
      el.style.left = `${ST.tx + parseFloat(el.dataset.x) * ST.baseW * ST.z}px`;
      el.style.top = `${ST.ty + parseFloat(el.dataset.y) * ST.baseH * ST.z}px`;
    });
    // O leque é uma distância NA PLANTA (cresce com o zoom, ao contrário do ícone): raio = 12% da largura da planta.
    const diametro = Math.max(68, ST.baseW * ST.z * 0.24);
    pid('plantaPins').querySelectorAll('.leque-planta').forEach((el) => {
      el.style.left = `${ST.tx + parseFloat(el.dataset.x) * ST.baseW * ST.z}px`;
      el.style.top = `${ST.ty + parseFloat(el.dataset.y) * ST.baseH * ST.z}px`;
      el.style.width = `${diametro}px`;
      el.style.height = `${diametro}px`;
    });
  }

  // ---- enquadramento automático: ignora o branco em volta do desenho (ver planta-encaixe.js) ----
  // Lê os pixels da imagem (reduzida) e acha onde está o desenho. Qualquer problema (navegador bloqueou a leitura por CORS, fundo que não é
  // de uma cor só...) = null = mostra a imagem inteira, como sempre foi.
  const LADO_LEITURA = 640;
  function medirConteudo(img) {
    if (!window.PlantaEncaixe || ST.semCors || !img.naturalWidth) return null;
    try {
      const k = Math.min(1, LADO_LEITURA / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // PNG transparente: o fundo conta como branco
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return window.PlantaEncaixe.calcularConteudo(ctx.getImageData(0, 0, w, h));
    } catch (e) { return null; }
  }
  // Área onde o desenho está + os ícones e textos da planta (que podem estar na margem e não podem ficar fora da tela).
  function caixaDeEncaixe() {
    if (!ST.conteudo || !window.PlantaEncaixe) return null;
    const pontos = fotosDaPlanta(ST.plantaId).map((f) => ({ x: f.pinPlanta.x, y: f.pinPlanta.y, m: 0.04 }));
    const planta = plantasOrdenadas().find((p) => p.id === ST.plantaId);
    ((planta && planta.textos) || []).forEach((t) => { if (t) pontos.push({ x: t.x, y: t.y, m: 0.05 }); });
    return window.PlantaEncaixe.unirComPontos(ST.conteudo, pontos);
  }

  // Encaixa o DESENHO da planta na área visível (zoom 1). A imagem inteira continua inteira (nada é cortado de verdade): só o
  // enquadramento inicial ignora a margem vazia. Sem desenho detectado = a imagem inteira, como antes.
  function ajustarAoVisor() {
    const img = pid('imgPlanta');
    if (!img.naturalWidth) return;
    const v = areaVisivel();
    if (!v.w || !v.h) return;
    const caixa = caixaDeEncaixe();
    const g = window.PlantaEncaixe
      ? window.PlantaEncaixe.geometria(caixa, img.naturalWidth, img.naturalHeight, v.w, v.h)
      : (() => { const e = Math.min(v.w / img.naturalWidth, v.h / img.naturalHeight); return { baseW: img.naturalWidth * e, baseH: img.naturalHeight * e, tx: 0, ty: 0 }; })();
    ST.baseW = g.baseW;
    ST.baseH = g.baseH;
    ST.tx0 = g.tx; ST.ty0 = g.ty; // deslocamento que deixa o desenho no centro com zoom 1
    const palco = pid('plantaPalco');
    palco.style.width = `${ST.baseW}px`;
    palco.style.height = `${ST.baseH}px`;
    palco.style.setProperty('--pw', `${ST.baseW}px`); // largura da planta: o tamanho de cada texto é uma fração dela
    // Só aparece a área do desenho: a margem vazia da imagem (que num celular em pé sobraria em cima e embaixo) não é mostrada.
    // É só visual: a imagem e as posições continuam inteiras.
    palco.style.clipPath = caixa ? `inset(${caixa.y0 * 100}% ${(1 - caixa.x1) * 100}% ${(1 - caixa.y1) * 100}% ${caixa.x0 * 100}%)` : '';
    if (ST.z <= 1.001) { ST.tx = g.tx; ST.ty = g.ty; } // sem zoom: reenquadra no desenho (girar o celular, redimensionar...)
    aplicarTransformacao();
  }

  function zoomEm(fator, cx, cy) {
    const v = areaVisivel();
    if (cx === undefined) { cx = v.w / 2; cy = v.h / 2; } // centro da área visível
    const novoZ = limitar(ST.z * fator, ZOOM_MIN, ZOOM_MAX);
    const razao = novoZ / ST.z;
    ST.tx = cx - (cx - ST.tx) * razao;
    ST.ty = cy - (cy - ST.ty) * razao;
    ST.z = novoZ;
    aplicarTransformacao();
  }
  function resetarZoom() { ST.z = 1; ST.tx = ST.tx0 || 0; ST.ty = ST.ty0 || 0; aplicarTransformacao(); }

  // ---------------------------------------------------------------- desenho
  function desenharPins() {
    const caixa = pid('plantaPins');
    const fotos = fotosDaPlanta(ST.plantaId);
    // os leques primeiro: ficam atrás de todos os ícones
    caixa.innerHTML = fotos.map(htmlLeque).join('') + fotos.map(htmlPin).join('');
    caixa.querySelectorAll('.pin-planta').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (ST.movido) { ST.movido = false; return; } // foi um arrasto, não um toque
        abrirFotoPeloId(el.dataset.fotoId);
      });
    });
    caixa.querySelectorAll('.pin-planta').forEach((el) => {
      const carregarPrevia = () => {
        const img = el.querySelector('.pin-rotulo-img');
        if (!img || img.getAttribute('src') || img.dataset.carregando) return;
        img.dataset.carregando = '1';
        previaDaFoto(el.dataset.fotoId, img.dataset.src).then((url) => {
          delete img.dataset.carregando;
          if (!url) return; // não deu: a dica fica só com o nome (sem ícone de imagem quebrada) e o próximo passar do mouse tenta de novo
          img.onerror = () => img.removeAttribute('src');
          img.setAttribute('src', url);
        });
      };
      el.addEventListener('mouseenter', carregarPrevia);
      el.addEventListener('focus', carregarPrevia);
    });
    posicionarPins();
    // Contagem/progresso no topo da planta
    const validas = estado.galeria.fotos.filter((f) => !f.arquivada);
    const aprovadas = validas.filter((f) => f.aprovada).length;
    const revisadas = validas.filter((f) => f.revisao > 1).length;
    pid('plantaTextoProgresso').textContent = validas.length ? `${aprovadas} de ${validas.length} imagens aprovadas` : '';
    if (revisadas) {
      const aviso = document.createElement('span');
      aviso.className = 'planta-aviso-revisao';
      aviso.textContent = revisadas === 1 ? '1 imagem com nova versão' : `${revisadas} imagens com nova versão`;
      pid('plantaTextoProgresso').appendChild(aviso);
    }
  }

  // ---------------------------------------------------------------- prévia do ícone (dica ao passar o mouse)
  // Baixa a foto por fetch sem cache do navegador e devolve um endereço local (blob). Os links do armazenamento valem 1 hora: com a página
  // aberta há mais tempo o link vence; aí pede a galeria de novo (links novos, no máximo 1 vez a cada 30 s) e tenta mais uma vez.
  const PREVIAS = new Map(); // fotoId -> Promise<blob url | null>
  let ultimaRenovacaoUrls = 0;
  async function baixarComoBlob(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.blob();
    if (!b.size) throw new Error('vazio');
    return URL.createObjectURL(b);
  }
  async function urlRenovadaDaFoto(fotoId) {
    if (Date.now() - ultimaRenovacaoUrls > 30000 && typeof chamarAPI === 'function' && typeof LINK_TOKEN !== 'undefined') {
      ultimaRenovacaoUrls = Date.now();
      try {
        const g = await chamarAPI('/api/cliente/' + LINK_TOKEN + '/galeria');
        const novas = new Map((g.fotos || []).map((n) => [n.id, n.url]));
        const atualizar = (lista) => (lista || []).forEach((o) => { if (o && novas.has(o.id) && novas.get(o.id)) o.url = novas.get(o.id); });
        atualizar(estado.galeria && estado.galeria.fotos);
        ((estado && estado.categoriasOrdenadas) || []).forEach((c) => atualizar(c.fotos));
      } catch (e) { /* sem rede / sessão vencida: segue sem renovar */ }
    }
    const f = ((estado.galeria && estado.galeria.fotos) || []).find((x) => x.id === fotoId);
    return (f && f.url) || null;
  }
  function previaDaFoto(fotoId, urlInicial) {
    if (PREVIAS.has(fotoId)) return PREVIAS.get(fotoId);
    const p = (async () => {
      try { return await baixarComoBlob(urlInicial); } catch (e) { /* link vencido ou falha: renova e tenta de novo */ }
      try {
        const nova = await urlRenovadaDaFoto(fotoId);
        return nova && nova !== urlInicial ? await baixarComoBlob(nova) : null;
      } catch (e) { return null; }
    })();
    PREVIAS.set(fotoId, p);
    p.then((r) => { if (!r) PREVIAS.delete(fotoId); }); // falhou: deixa tentar de novo no próximo passar do mouse
    return p;
  }

  function renderizar() {
    const plantas = plantasOrdenadas();
    if (!plantas.length) return;
    const atual = plantas.find((p) => p.id === ST.plantaId) || plantas[0];
    ST.plantaId = atual.id;

    const abas = pid('plantaAbas');
    abas.style.display = plantas.length > 1 ? 'flex' : 'none';
    abas.innerHTML = plantas.map((p) =>
      `<button class="aba-planta ${p.id === atual.id ? 'ativa' : ''}" data-planta-id="${p.id}">${escapeHtml(p.nome)}</button>`).join('');
    abas.querySelectorAll('.aba-planta').forEach((b) => b.addEventListener('click', () => {
      ST.plantaId = b.dataset.plantaId;
      ST.imgSrcAtual = null; // força recarregar a imagem da outra planta
      resetarZoom();
      renderizar();
    }));

    // Textos que o arquiteto escreveu em cima da planta (nome dos ambientes etc.): ficam DENTRO do palco, então acompanham o zoom e o arrasto.
    pid('plantaTextos').innerHTML = window.PlantaTextos ? window.PlantaTextos.html(atual.textos) : '';
    const img = pid('imgPlanta');
    if (ST.imgSrcAtual !== atual.url) {
      ST.imgSrcAtual = atual.url;
      pid('plantaPins').innerHTML = '';
      img.style.visibility = 'hidden';
      // desenharPins() ANTES: ele escreve o texto de progresso no cabeçalho, e isso muda a altura
      // da área visível -- o ajuste precisa vir depois, com o tamanho final.
      img.onload = () => { img.style.visibility = 'visible'; ST.z = 1; ST.conteudo = medirConteudo(img); desenharPins(); ajustarAoVisor(); };
      // A imagem é pedida com CORS (crossorigin) pra o enquadramento poder ler os pixels. Se o armazenamento não liberar, recarrega do jeito
      // antigo (sem leitura dos pixels = sem enquadramento automático, mas a planta aparece igual).
      ST.semCors = false; ST.conteudo = null;
      img.onerror = () => { if (img.crossOrigin) { ST.semCors = true; img.removeAttribute('crossorigin'); img.src = atual.url; } };
      img.crossOrigin = 'anonymous';
      img.src = atual.url;
    } else {
      desenharPins();
    }
  }

  // ---------------------------------------------------------------- navegação
  function abrirFotoPeloId(fotoId) {
    for (let ci = 0; ci < estado.categoriasOrdenadas.length; ci++) {
      const cat = estado.categoriasOrdenadas[ci];
      const i = cat.fotos.findIndex((f) => f.id === fotoId);
      if (i >= 0) {
        // o "mood" da categoria (capa) é o 1º item do visualizador, então a foto vem 1 depois
        abrirCategoria(ci, { indiceFoto: i + (cat.moodUrl ? 1 : 0), origem: 'planta' });
        return;
      }
    }
  }

  function abrir(plantaIdPreferida) {
    if (plantaIdPreferida && plantasOrdenadas().some((p) => p.id === plantaIdPreferida)) {
      if (ST.plantaId !== plantaIdPreferida) ST.imgSrcAtual = null;
      ST.plantaId = plantaIdPreferida;
    }
    pid('telaGaleria').style.display = 'none';
    pid('telaPlanta').style.display = 'flex';
    pid('nomeProjetoPlanta').textContent = estado.galeria.nomeProjeto;
    const logo = estado.galeria.iconePersonalizado && estado.galeria.iconePersonalizado.url;
    if (logo) pid('imgLogoPlanta').src = logo;
    renderizar();
    ajustarAoVisor(); // o visor só tem tamanho de verdade depois de aparecer
    if (window.NavCliente) window.NavCliente.sincronizar(); // a planta vira uma entrada do botão voltar do navegador
  }

  function fechar() { pid('telaPlanta').style.display = 'none'; }
  function estaAberta() { return pid('telaPlanta').style.display !== 'none'; }
  function atualizarPins() { if (estaAberta()) desenharPins(); } // status mudou (aprovou/comentou)

  // ---------------------------------------------------------------- eventos (mouse, toque, roda)
  function ligarEventos() {
    const visor = pid('plantaViewport');

    visor.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.planta-controles')) return;
      ST.ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      ST.movido = false;
      if (ST.ponteiros.size === 1) ST.inicioArraste = { x: e.clientX, y: e.clientY, tx: ST.tx, ty: ST.ty };
      if (ST.ponteiros.size === 2) {
        const [a, b] = [...ST.ponteiros.values()];
        ST.distanciaPinca = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });

    visor.addEventListener('pointermove', (e) => {
      if (!ST.ponteiros.has(e.pointerId)) return;
      ST.ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ST.ponteiros.size === 2) { // pinça: dois dedos
        const [a, b] = [...ST.ponteiros.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (ST.distanciaPinca > 0) {
          const v = areaVisivel();
          zoomEm(dist / ST.distanciaPinca, (a.x + b.x) / 2 - v.esq, (a.y + b.y) / 2 - v.topo);
        }
        ST.distanciaPinca = dist;
        ST.movido = true;
        return;
      }
      if (!ST.inicioArraste) return;
      const dx = e.clientX - ST.inicioArraste.x, dy = e.clientY - ST.inicioArraste.y;
      if (!ST.movido && Math.hypot(dx, dy) > 6) {
        ST.movido = true;
        try { visor.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      }
      if (ST.movido) {
        ST.tx = ST.inicioArraste.tx + dx;
        ST.ty = ST.inicioArraste.ty + dy;
        aplicarTransformacao();
      }
    });

    const soltar = (e) => {
      ST.ponteiros.delete(e.pointerId);
      ST.inicioArraste = null;
      if (ST.ponteiros.size === 1) { // sobrou um dedo depois da pinça: recomeça o arraste dele
        const [p] = [...ST.ponteiros.values()];
        ST.inicioArraste = { x: p.x, y: p.y, tx: ST.tx, ty: ST.ty };
      }
      // o "movido" é consumido pelo clique do ícone; se não houver clique, limpa logo em seguida
      setTimeout(() => { if (!ST.ponteiros.size) ST.movido = false; }, 0);
    };
    visor.addEventListener('pointerup', soltar);
    visor.addEventListener('pointercancel', soltar);

    visor.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = areaVisivel();
      zoomEm(Math.exp(-e.deltaY * 0.0015), e.clientX - v.esq, e.clientY - v.topo);
    }, { passive: false });

    pid('btnPlantaZoomMais').addEventListener('click', () => zoomEm(1.4));
    pid('btnPlantaZoomMenos').addEventListener('click', () => zoomEm(1 / 1.4));
    pid('btnPlantaZoomReset').addEventListener('click', resetarZoom);
    pid('btnPlantaParaGaleria').addEventListener('click', () => {
      if (window.NavCliente && window.NavCliente.voltarSePossivel({ t: 'galeria' })) return;
      fechar(); mostrarTelaGaleriaDaPlanta();
    });
    // Reencaixa a planta sempre que a ÁREA VISÍVEL mudar de tamanho (girar o celular, barra do
    // navegador que some/aparece, redimensionar a janela...). O ResizeObserver cobre isso melhor
    // que o evento "resize" da janela; o "resize" fica como reforço pra navegadores antigos.
    if (window.ResizeObserver) new ResizeObserver(() => { if (estaAberta()) ajustarAoVisor(); }).observe(visor);
    // As fontes da página carregam DEPOIS do primeiro ajuste e mexem uns pixels na altura do
    // cabeçalho/legenda -- reencaixa quando terminarem (e quando a página terminar de carregar).
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (estaAberta()) ajustarAoVisor(); });
    window.addEventListener('load', () => { if (estaAberta()) ajustarAoVisor(); });
    window.addEventListener('resize', () => { if (estaAberta()) ajustarAoVisor(); });
  }

  document.addEventListener('DOMContentLoaded', ligarEventos);

  window.PlantaCliente = { plantaAtual: () => ST.plantaId, abrirFoto: abrirFotoPeloId, temPlantaUtil, abrir, fechar, estaAberta, atualizarPins, plantaDaFoto: (f) => (f && f.plantaId) || null };
})();
