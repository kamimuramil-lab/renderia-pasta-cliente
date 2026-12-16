// Arrastar para mudar a ordem das categorias (Orçamentos, setores do Memorial, categorias de fotos da Apresentação).
// dez/2026: alça ⠿ à esquerda do cabeçalho; as setas ▲▼ ficam no fim do cabeçalho, longe do abrir/fechar.
//
// Por que eventos de PONTEIRO e não o arrastar nativo do navegador (draggable/dragstart): o nativo já falhou antes,
// mostra uma "foto" fantasma que o app não controla e brigaria com o arrastar de FOTOS para dentro das categorias.
//
// Como funciona:
//   - aperta na alça e mexe 4 px -> começa; TODAS as categorias se recolhem (ficam só os cabeçalhos), então a distância
//     até o destino é curta e o cabeçalho arrastado continua embaixo do mouse;
//   - uma cópia do cabeçalho acompanha o mouse e uma LINHA mostra onde a categoria vai entrar;
//   - perto da borda de cima/baixo a lista rola sozinha;
//   - soltar grava; Esc (ou soltar no mesmo lugar) cancela e nada muda;
//   - no teclado: com a alça focada, ↑/↓ mudam uma posição.
// Cada tela só diz quais são os blocos e o que fazer com a nova ordem (registrar). Lógica pura em ArrastarOrdem.ordemNova
// e ArrastarOrdem.aplicarOrdemVisivel (testadas em test/teste_arrastar_ordem_app.js).
(function () {
  const LIMIAR = 4; // px de movimento antes de virar arrasto (um clique parado não faz nada)

  // nova ordem dos ids quando o bloco de origem entra na posição "destino" (0..n, contado na lista antiga)
  function ordemNova(ids, origem, destino) {
    const lista = ids.slice();
    if (origem < 0 || origem >= lista.length) return lista;
    const [x] = lista.splice(origem, 1);
    lista.splice(destino > origem ? destino - 1 : destino, 0, x);
    return lista;
  }
  // a tela pode mostrar só PARTE da lista (filtro dos orçamentos): os escondidos ficam onde estão, e as posições
  // ocupadas pelos visíveis recebem a ordem nova
  function aplicarOrdemVisivel(todos, novaVisivel) {
    const visiveis = new Set(novaVisivel);
    let k = 0;
    return todos.map((id) => (visiveis.has(id) ? novaVisivel[k++] : id));
  }

  const ALCA_SVG = '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.5"/><circle cx="7.5" cy="3" r="1.5"/><circle cx="2.5" cy="8" r="1.5"/><circle cx="7.5" cy="8" r="1.5"/><circle cx="2.5" cy="13" r="1.5"/><circle cx="7.5" cy="13" r="1.5"/></g></svg>';
  function alca(texto) {
    return `<button type="button" class="alca-arrastar" data-alca-arrastar draggable="false" title="Arraste para mudar a ordem de ${texto} (ou use ↑ ↓ no teclado)" aria-label="Mudar a ordem: arraste ou use as setas do teclado">${ALCA_SVG}</button>`;
  }

  if (typeof document === 'undefined') { // só as contas (teste em Node)
    if (typeof module !== 'undefined') module.exports = { ordemNova, aplicarOrdemVisivel, alca };
    return;
  }

  // cfg: { bloco: seletor do bloco, cabecalho: seletor do cabeçalho dentro do bloco, id: (bloco) => id,
  //        aoSoltar: (novaOrdemDosIdsArrastaveis) => void }
  function registrar(container, cfg) {
    if (!container) return;
    container._arrastarOrdem = cfg;
    container.classList.add('tem-arrastar-ordem');
  }
  function acharContainer(el) {
    for (let n = el; n && n !== document; n = n.parentElement) if (n._arrastarOrdem) return n;
    return null;
  }
  function blocosArrastaveis(container, cfg) {
    return [...container.querySelectorAll(cfg.bloco)].filter((b) => b.querySelector('[data-alca-arrastar]'));
  }
  function rolador(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }
  function limitesDaTela(rol) {
    if (rol === document.scrollingElement || rol === document.documentElement) return { top: 0, bottom: window.innerHeight };
    const r = rol.getBoundingClientRect();
    return { top: Math.max(0, r.top), bottom: Math.min(window.innerHeight, r.bottom) };
  }

  let a = null; // arrasto em andamento

  function iniciar() {
    const { container, cfg, bloco, cab } = a;
    a.rol = rolador(container);
    a.rolInicial = a.rol.scrollTop; // se o arrasto não der em nada, a página volta para cá
    const antes = cab.getBoundingClientRect().top;
    // recolhe tudo: só os cabeçalhos ficam (devolvidos no fim)
    a.escondidos = [];
    container.querySelectorAll(cfg.bloco).forEach((b) => {
      [...b.children].forEach((filho) => {
        if (filho.matches(cfg.cabecalho)) return;
        a.escondidos.push([filho, filho.style.display]);
        filho.style.display = 'none';
      });
    });
    container.classList.add('ordenando');
    document.body.classList.add('arrastando-ordem');
    bloco.classList.add('arrastando-origem');
    // o cabeçalho continua embaixo do mouse depois de tudo encolher
    const ajustar = () => { const d = cab.getBoundingClientRect().top - antes; if (Math.abs(d) > 0.5) a.rol.scrollTop += d; return cab.getBoundingClientRect().top - antes; };
    a.padOrig = [container.style.paddingTop, container.style.paddingBottom];
    let resto = ajustar();
    // a página encolheu e não dá pra rolar o suficiente (perto do fim ou do começo): um espaço provisório no fim/começo
    // da lista segura o cabeçalho embaixo do mouse; sai quando o arrasto termina
    const cs = getComputedStyle(container);
    if (resto > 0.5) { container.style.paddingBottom = (parseFloat(cs.paddingBottom) + resto) + 'px'; resto = ajustar(); }
    if (resto < -0.5) { container.style.paddingTop = (parseFloat(cs.paddingTop) - resto) + 'px'; }
    const r = cab.getBoundingClientRect();
    a.dyCab = a.yInicio - r.top;
    a.fantasma = cab.cloneNode(true);
    a.fantasma.classList.add('arrastar-fantasma');
    a.fantasma.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
    Object.assign(a.fantasma.style, { left: r.left + 'px', width: r.width + 'px', top: r.top + 'px' });
    a.container.appendChild(a.fantasma); // dentro da lista: herda o mesmo tamanho de letra e botões da tela (position:fixed)
    a.linha = document.createElement('div');
    a.linha.className = 'arrastar-linha';
    document.body.appendChild(a.linha);
    a.ativo = true;
    mover(a.yAtual);
    a.raf = requestAnimationFrame(rolarSozinho);
  }

  function destinoPara(y) {
    const blocos = blocosArrastaveis(a.container, a.cfg);
    let destino = blocos.length;
    for (let i = 0; i < blocos.length; i++) {
      const r = blocos[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) { destino = i; break; }
    }
    return { blocos, destino };
  }

  function mover(y) {
    a.yAtual = y;
    if (!a.ativo) return;
    a.fantasma.style.top = (y - a.dyCab) + 'px';
    const { blocos, destino } = destinoPara(y);
    a.destino = destino;
    const origem = blocos.indexOf(a.bloco);
    const parado = destino === origem || destino === origem + 1;
    a.linha.style.display = parado ? 'none' : 'block';
    if (parado || !blocos.length) return;
    const ref = blocos[Math.min(destino, blocos.length - 1)].getBoundingClientRect();
    const anterior = destino > 0 ? blocos[destino - 1].getBoundingClientRect() : null;
    let yLinha;
    if (destino >= blocos.length) yLinha = ref.bottom + 4;
    else if (anterior) yLinha = (anterior.bottom + ref.top) / 2;
    else yLinha = ref.top - 4;
    const c = a.container.getBoundingClientRect();
    Object.assign(a.linha.style, { top: (yLinha - 1.5) + 'px', left: c.left + 'px', width: c.width + 'px' });
  }

  function rolarSozinho() {
    if (!a || !a.ativo) return;
    const lim = limitesDaTela(a.rol);
    const zona = 56;
    let v = 0;
    if (a.yAtual < lim.top + zona) v = -Math.ceil((lim.top + zona - a.yAtual) / 3);
    else if (a.yAtual > lim.bottom - zona) v = Math.ceil((a.yAtual - (lim.bottom - zona)) / 3);
    // velocidade pelo TEMPO (não por quadro): igual em computador rápido ou lento
    const agora = performance.now(); const dt = Math.min(100, agora - (a.tRolagem || agora)); a.tRolagem = agora;
    if (v && dt) { const antes = a.rol.scrollTop; a.rol.scrollTop += Math.max(-24, Math.min(24, v)) * dt / 16; if (a.rol.scrollTop !== antes) mover(a.yAtual); }
    a.raf = requestAnimationFrame(rolarSozinho);
  }

  function terminar(gravar) {
    const atual = a; a = null;
    if (!atual) return;
    try { atual.alca.releasePointerCapture(atual.ponteiro); } catch (e) { /* já solto */ }
    if (!atual.ativo) return;
    cancelAnimationFrame(atual.raf);
    const yFantasma = atual.fantasma.getBoundingClientRect().top;
    atual.fantasma.remove(); atual.linha.remove();
    atual.escondidos.forEach(([el, d]) => { el.style.display = d; });
    atual.container.style.paddingTop = atual.padOrig[0]; atual.container.style.paddingBottom = atual.padOrig[1];
    atual.container.classList.remove('ordenando');
    document.body.classList.remove('arrastando-ordem');
    atual.bloco.classList.remove('arrastando-origem');
    atual.arrastou = true; // o clique que vem logo depois do soltar não pode abrir/fechar nada
    ultimoArrasto = Date.now();
    if (!gravar) { ultimoResultado = { motivo: 'cancelado' }; atual.rol.scrollTop = atual.rolInicial; return; }
    const blocos = blocosArrastaveis(atual.container, atual.cfg);
    const ids = blocos.map((b) => atual.cfg.id(b));
    const origem = blocos.indexOf(atual.bloco);
    const nova = ordemNova(ids, origem, atual.destino);
    ultimoResultado = { origem, destino: atual.destino, de: ids.length, motivo: 'soltou' };
    if (nova.join('\u0000') === ids.join('\u0000')) { atual.rol.scrollTop = atual.rolInicial; return; }
    const idMovido = atual.cfg.id(atual.bloco);
    const gravacao = atual.cfg.aoSoltar(nova);
    // depois de redesenhar, deixa o bloco movido onde ele foi solto. O redesenho pode ser na hora ou só depois de o servidor
    // responder (tarefas mãe), e troca os elementos da tela: por isso procura o bloco de novo, já no documento
    const pousar = () => {
      const b = [...document.querySelectorAll(atual.cfg.bloco)].find((x) => atual.cfg.id(x) === idMovido && x.getClientRects().length);
      if (!b) return;
      const cab = b.querySelector(atual.cfg.cabecalho) || b;
      const dif = cab.getBoundingClientRect().top - yFantasma;
      if (dif && !atual.cfg.parado) rolador(b.parentElement).scrollTop += dif;
      b.classList.add('arrastar-pousou');
      setTimeout(() => b.classList.remove('arrastar-pousou'), 900);
    };
    if (gravacao && typeof gravacao.then === 'function') gravacao.then(pousar, pousar);
    else requestAnimationFrame(pousar);
  }
  let ultimoArrasto = 0;
  let ultimoResultado = null; // só pra conferência (teste/diagnóstico)

  document.addEventListener('pointerdown', (e) => {
    const alcaEl = e.target.closest && e.target.closest('[data-alca-arrastar]');
    if (!alcaEl || e.button !== 0 || a) return;
    const container = acharContainer(alcaEl);
    if (!container) return;
    const cfg = container._arrastarOrdem;
    const bloco = alcaEl.closest(cfg.bloco);
    const cab = bloco && (bloco.querySelector(cfg.cabecalho) || bloco);
    if (!bloco) return;
    e.preventDefault(); // sem selecionar texto e sem o arrastar nativo
    alcaEl.focus({ preventScroll: true });
    a = { container, cfg, bloco, cab, alca: alcaEl, ponteiro: e.pointerId, yInicio: e.clientY, yAtual: e.clientY, ativo: false, destino: -1 };
    try { alcaEl.setPointerCapture(e.pointerId); } catch (err) { /* segue sem captura */ }
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!a || e.pointerId !== a.ponteiro) return;
    if (!a.ativo) { if (Math.abs(e.clientY - a.yInicio) < LIMIAR) return; a.yAtual = e.clientY; iniciar(); return; }
    e.preventDefault();
    mover(e.clientY);
  }, true);
  document.addEventListener('pointerup', (e) => { if (a && e.pointerId === a.ponteiro) terminar(true); }, true);
  document.addEventListener('pointercancel', (e) => { if (a && e.pointerId === a.ponteiro) terminar(false); }, true);
  window.addEventListener('blur', () => { if (a) terminar(false); });
  document.addEventListener('keydown', (e) => {
    if (a && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminar(false); return; }
    const alcaEl = e.target.closest && e.target.closest('[data-alca-arrastar]');
    if (!alcaEl || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const container = acharContainer(alcaEl);
    if (!container) return;
    const cfg = container._arrastarOrdem;
    const blocos = blocosArrastaveis(container, cfg);
    const bloco = alcaEl.closest(cfg.bloco);
    const origem = blocos.indexOf(bloco);
    const destino = e.key === 'ArrowUp' ? origem - 1 : origem + 2;
    e.preventDefault(); e.stopPropagation();
    if (origem < 0 || destino < 0 || destino > blocos.length) return;
    const id = cfg.id(bloco);
    cfg.aoSoltar(ordemNova(blocos.map((b) => cfg.id(b)), origem, destino));
    requestAnimationFrame(() => { // devolve o foco à alça da mesma categoria (já redesenhada)
      const b = blocosArrastaveis(container, cfg).find((x) => cfg.id(x) === id);
      const h = b && b.querySelector('[data-alca-arrastar]');
      if (h) h.focus();
    });
  }, true);
  // a alça não tem clique próprio: engole o clique (e o que vem logo depois de soltar) pra não abrir/fechar a categoria
  document.addEventListener('click', (e) => {
    const naAlca = e.target.closest && e.target.closest('[data-alca-arrastar]');
    if (naAlca || Date.now() - ultimoArrasto < 300) { if (naAlca || acharContainer(e.target)) { e.preventDefault(); e.stopPropagation(); } }
  }, true);

  window.ArrastarOrdem = { registrar, alca, ordemNova, aplicarOrdemVisivel, ultimo: () => ultimoResultado };
})();
