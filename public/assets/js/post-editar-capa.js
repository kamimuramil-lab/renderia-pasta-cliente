// Editor da capa do post pelo celular/web. A capa é desenhada aqui mesmo, com o MESMO código do programa (post-capa.js).
// window.editarCapa({ item, salvar(imagemBlob, dados) }) — item = o item da capa vindo do servidor (com item.capa.baseUrl).
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NOMES = { sombra: 'Sombra', veu: 'Fundo do texto', contorno: 'Borda das letras', moldura: 'Moldura' };

  window.editarCapa = async function ({ item, salvar }) {
    const Capa = window.PostCapa;
    const d = {
      titulo: item.capa.titulo || '', subtitulo: item.capa.subtitulo || '', posicao: item.capa.posicao || 'base',
      estilo: Capa.validarEstilo(item.capa.estilo)
    };
    const opcoes = item.capa.opcoes || [];

    const fundo = document.createElement('div');
    fundo.className = 'pc-editor';
    fundo.setAttribute('role', 'dialog');
    fundo.setAttribute('aria-modal', 'true');
    fundo.setAttribute('aria-label', 'Editar a capa');
    const botoes = (k, lista) => lista.map(([v, nome]) => `<button type="button" class="pp-chip" data-k="${k}" data-v="${esc(v)}">${esc(nome)}</button>`).join('');
    const cores = (k) => Capa.CORES.map((c) => `<button type="button" class="pc-cor" data-k="${k}" data-v="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('');
    const grupos = [...new Set(Capa.FONTES.map((f) => f.grupo))];
    const doSubtitulo = Capa.FONTES.filter((f) => Capa.NO_SUBTITULO[f.id]);
    fundo.innerHTML = `
      <div class="pc-cabeca"><button type="button" class="botao pc-cancelar">Cancelar</button><strong>Capa</strong><button type="button" class="botao botao-principal pc-salvar" disabled>Salvar</button></div>
      <div class="pc-corpo">
        <div class="pc-previa"><img alt="Prévia da capa"><p class="pc-estado" role="status">Carregando a foto…</p></div>
        <div class="pc-controles">
          ${opcoes.length > 1 ? `<p class="pp-rotulo">Sugestões de título</p><div class="pp-chips">${opcoes.map((o, n) => `<button type="button" class="pp-chip" data-sugestao="${n}">${esc(o.titulo)}</button>`).join('')}</div>` : ''}
          <label>Título<input type="text" class="pc-titulo" maxlength="70" value="${esc(d.titulo)}"></label>
          <label>Subtítulo (pode ficar vazio)<input type="text" class="pc-subtitulo" maxlength="90" value="${esc(d.subtitulo)}"></label>
          <p class="pp-rotulo">Posição do texto</p><div class="pp-chips">${botoes('posicao', [['topo', 'Em cima'], ['centro', 'No meio'], ['base', 'Embaixo']])}</div>
          <p class="pp-rotulo">Combinações prontas</p><div class="pp-chips">${Capa.COMBINACOES.map((c) => `<button type="button" class="pp-chip" data-combinacao="${c.id}">${esc(c.nome)}</button>`).join('')}</div>
          <label>Fonte do título<select class="pc-fonte">${grupos.map((g) => `<optgroup label="${esc(g)}">${Capa.FONTES.filter((f) => f.grupo === g).map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
          <label>Fonte do subtítulo<select class="pc-fontesub">${doSubtitulo.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select></label>
          <p class="pp-rotulo">Cor do texto</p><div class="pc-cores">${cores('cor')}</div>
          <p class="pp-rotulo">Cor das bordas</p><div class="pc-cores">${cores('corBorda')}</div>
          ${Object.keys(Capa.OPCOES).map((k) => `<p class="pp-rotulo">${NOMES[k] || k}</p><div class="pp-chips">${botoes(k, Capa.OPCOES[k])}</div>`).join('')}
        </div>
      </div>`;
    document.body.appendChild(fundo);
    document.body.style.overflow = 'hidden';

    const q = (s) => fundo.querySelector(s);
    const previa = q('.pc-previa img');
    const estado = q('.pc-estado');
    const botaoSalvar = q('.pc-salvar');
    let enderecoDaFoto = null;
    let pronta = null; // a imagem desenhada por último
    let vez = 0;
    let espera = null;
    let mexeu = false;

    const marcar = () => {
      fundo.querySelectorAll('[data-k]').forEach((b) => {
        const atual = b.dataset.k === 'posicao' ? d.posicao : d.estilo[b.dataset.k];
        b.classList.toggle('on', atual === b.dataset.v);
        b.setAttribute('aria-pressed', atual === b.dataset.v);
      });
      q('.pc-fonte').value = d.estilo.fonte;
      q('.pc-fontesub').value = d.estilo.fonteSub;
    };
    async function desenhar() {
      const minha = ++vez;
      botaoSalvar.disabled = true;
      try {
        const imagem = await Capa.desenhar(enderecoDaFoto, d);
        if (minha !== vez) return;
        pronta = imagem;
        previa.src = imagem;
        estado.textContent = '';
        botaoSalvar.disabled = false;
      } catch (e) { estado.textContent = e.message; }
    }
    const redesenhar = () => { marcar(); if (!enderecoDaFoto) return; botaoSalvar.disabled = true; clearTimeout(espera); espera = setTimeout(desenhar, 150); };
    const mudar = (f) => { f(); mexeu = true; redesenhar(); };

    function fechar() {
      clearTimeout(espera);
      vez++;
      if (enderecoDaFoto) URL.revokeObjectURL(enderecoDaFoto);
      document.removeEventListener('keydown', teclas);
      document.body.style.overflow = '';
      fundo.remove();
    }
    async function cancelar() {
      if (mexeu && !(await window.confirmar('Descartar as mudanças da capa?', { sim: 'Descartar', perigo: true }))) return;
      fechar();
    }
    const teclas = (ev) => { if (ev.key === 'Escape' && !document.querySelector('.dlg-app')) cancelar(); };
    document.addEventListener('keydown', teclas);

    fundo.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('pc-cancelar')) cancelar();
      else if (b.dataset.k) mudar(() => { if (b.dataset.k === 'posicao') d.posicao = b.dataset.v; else d.estilo = Capa.validarEstilo(Object.assign({}, d.estilo, { [b.dataset.k]: b.dataset.v })); });
      else if (b.dataset.combinacao) mudar(() => { const c = Capa.COMBINACOES.find((x) => x.id === b.dataset.combinacao); d.estilo = Capa.validarEstilo(Object.assign({}, d.estilo, { fonte: c.fonte, fonteSub: c.fonteSub })); });
      else if (b.dataset.sugestao) mudar(() => { const o = opcoes[Number(b.dataset.sugestao)]; d.titulo = q('.pc-titulo').value = o.titulo; d.subtitulo = q('.pc-subtitulo').value = o.subtitulo || ''; });
      else if (b.classList.contains('pc-salvar') && pronta) {
        botaoSalvar.disabled = true;
        botaoSalvar.textContent = 'Salvando…';
        try {
          const blob = await (await fetch(pronta)).blob();
          await salvar(blob, d);
          fechar();
        } catch (e) {
          botaoSalvar.disabled = false;
          botaoSalvar.textContent = 'Salvar';
          window.avisar(e.message);
        }
      }
    });
    q('.pc-titulo').addEventListener('input', (ev) => mudar(() => { d.titulo = ev.target.value; }));
    q('.pc-subtitulo').addEventListener('input', (ev) => mudar(() => { d.subtitulo = ev.target.value; }));
    q('.pc-fonte').addEventListener('change', (ev) => mudar(() => { d.estilo = Capa.validarEstilo(Object.assign({}, d.estilo, { fonte: ev.target.value })); }));
    q('.pc-fontesub').addEventListener('change', (ev) => mudar(() => { d.estilo = Capa.validarEstilo(Object.assign({}, d.estilo, { fonteSub: ev.target.value })); }));
    marcar();

    try {
      // baixada como arquivo (sem usar a cópia guardada pelo navegador): senão o desenho na tela é bloqueado
      const r = await fetch(item.capa.baseUrl, { cache: 'no-store' });
      if (!r.ok) throw new Error('falhou');
      enderecoDaFoto = URL.createObjectURL(await r.blob());
      await desenhar();
    } catch (e) { estado.textContent = 'Não consegui carregar a foto da capa. Feche e tente de novo.'; }
  };
})();
