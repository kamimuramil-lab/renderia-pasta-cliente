/* Capa do post: o título é desenhado pelo programa sobre a foto pronta (sem I.A.: sem erro de português e sem custo).
   Fontes: dentro do app (renderer/vendor/fontes, SIL OFL), então funcionam sem internet. Margem folgada (o perfil do Instagram corta as beiradas). */
(function () {
  'use strict';

  // Cada fonte já vem com o jeito certo de usar: peso, itálico, caixa alta, espaçamento (em "em") e tamanho.
  // `sub: true` = lê bem pequena, pode ser usada no subtítulo.
  const f = (id, nome, grupo, peso, extra) => Object.assign({ id, nome, grupo, peso, familia: id === 'inter' ? 'Inter, "Segoe UI", sans-serif' : `"PC ${nome}", serif`, escala: 1, espaco: 0 }, extra);
  const FONTES = [
    f('playfair', 'Playfair Display', 'Serifa editorial', 500),
    f('cormorant', 'Cormorant Garamond', 'Serifa editorial', 500, { italico: true, escala: 1.18 }),
    f('bodoni', 'Bodoni Moda', 'Serifa editorial', 500),
    f('dmserif', 'DM Serif Display', 'Serifa editorial', 400),
    f('italiana', 'Italiana', 'Serifa elegante', 400, { caixaAlta: true, espaco: 0.06, escala: 1.08 }),
    f('marcellus', 'Marcellus', 'Serifa elegante', 400, { caixaAlta: true, espaco: 0.07, escala: 0.9, sub: true }),
    f('cinzel', 'Cinzel', 'Serifa elegante', 500, { caixaAlta: true, espaco: 0.08, escala: 0.85 }),
    f('montserrat', 'Montserrat', 'Sem serifa', 600, { escala: 0.92, sub: true }),
    f('jost', 'Jost', 'Sem serifa', 500, { sub: true }),
    f('tenor', 'Tenor Sans', 'Sem serifa', 400, { caixaAlta: true, espaco: 0.09, escala: 0.82, sub: true }),
    f('josefin', 'Josefin Sans', 'Sem serifa', 300, { caixaAlta: true, espaco: 0.07, sub: true }),
    f('raleway', 'Raleway', 'Sem serifa', 300, { sub: true }),
    f('inter', 'Inter', 'Sem serifa', 600, { sub: true }),
    f('bebas', 'Bebas Neue', 'Condensada', 400, { caixaAlta: true, espaco: 0.03, escala: 1.4 }),
    f('pinyon', 'Pinyon Script', 'Manuscrita', 400, { escala: 1.4 }),
    f('allura', 'Allura', 'Manuscrita', 400, { escala: 1.45 })
  ];
  // Como cada fonte entra no subtítulo (peso do arquivo que existe, espaçamento e caixa).
  const NO_SUBTITULO = {
    inter: { peso: 400 }, montserrat: { peso: 400, espaco: 0.04 }, jost: { peso: 400, espaco: 0.05 }, raleway: { peso: 400, espaco: 0.03 },
    tenor: { peso: 400, espaco: 0.05 }, josefin: { peso: 300, espaco: 0.05, escala: 1.06 }, marcellus: { peso: 400, espaco: 0.03 }
  };
  const dupla = (id, nome, fonte, fonteSub) => ({ id, nome, fonte, fonteSub });
  const COMBINACOES = [
    dupla('editorial', 'Editorial', 'playfair', 'montserrat'),
    dupla('sofisticado', 'Sofisticado', 'cormorant', 'jost'),
    dupla('minimalista', 'Minimalista', 'tenor', 'jost'),
    dupla('luxo', 'Luxo', 'cinzel', 'raleway'),
    dupla('revista', 'Revista de moda', 'bodoni', 'josefin'),
    dupla('contemporaneo', 'Contemporâneo', 'jost', 'inter'),
    dupla('impacto', 'Impacto', 'bebas', 'montserrat'),
    dupla('assinatura', 'Assinatura', 'pinyon', 'montserrat')
  ];
  const CORES = ['#ffffff', '#f4efe6', '#d9c3a0', '#c4704a', '#8a9a7b', '#2f3e46', '#111111'];
  const OPCOES = {
    sombra: [['nenhuma', 'Sem'], ['suave', 'Suave'], ['forte', 'Forte']],
    veu: [['nenhum', 'Sem'], ['suave', 'Suave'], ['forte', 'Forte']],
    contorno: [['nenhum', 'Sem'], ['fino', 'Fino'], ['grosso', 'Grosso']],
    moldura: [['nenhuma', 'Sem'], ['fina', 'Fina'], ['larga', 'Larga']]
  };
  const PADRAO = { fonte: 'playfair', fonteSub: 'montserrat', cor: '#ffffff', corBorda: '#ffffff', sombra: 'suave', veu: 'forte', contorno: 'nenhum', moldura: 'nenhuma' };

  // Nunca confia no que vem gravado: valor estranho volta ao padrão.
  function validarEstilo(e) {
    const o = e && typeof e === 'object' ? e : {};
    const saida = Object.assign({}, PADRAO);
    if (FONTES.some((x) => x.id === o.fonte)) saida.fonte = o.fonte;
    if (NO_SUBTITULO[o.fonteSub]) saida.fonteSub = o.fonteSub;
    ['cor', 'corBorda'].forEach((k) => { if (/^#[0-9a-f]{6}$/i.test(o[k])) saida[k] = o[k].toLowerCase(); });
    Object.keys(OPCOES).forEach((k) => { if (OPCOES[k].some((x) => x[0] === o[k])) saida[k] = o[k]; });
    return saida;
  }
  // Letra clara pede véu escuro; letra escura pede véu claro.
  function corClara(hex) {
    const n = parseInt(hex.slice(1), 16);
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 135;
  }

  // Quebra por palavras; a medida vem de fora (canvas na tela, conta simples no teste).
  function quebrar(texto, larguraMax, medir) {
    const linhas = [];
    let atual = '';
    String(texto || '').trim().split(/\s+/).filter(Boolean).forEach((p) => {
      const nova = atual ? atual + ' ' + p : p;
      if (atual && medir(nova) > larguraMax) { linhas.push(atual); atual = p; } else atual = nova;
    });
    if (atual) linhas.push(atual);
    return linhas;
  }
  // Mesma quantidade de linhas, na largura mais estreita possível: evita uma palavra sozinha na última.
  function equilibrar(texto, larguraMax, medir) {
    let melhor = quebrar(texto, larguraMax, medir);
    for (let l = larguraMax * 0.96; l > larguraMax * 0.5; l -= larguraMax * 0.04) {
      const tentativa = quebrar(texto, l, medir);
      if (tentativa.length > melhor.length) break;
      melhor = tentativa;
    }
    return melhor;
  }

  function carregar(url) {
    return new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui abrir a foto da capa.')); i.src = url; });
  }

  async function desenhar(urlDoFundo, { titulo, subtitulo, posicao, estilo }) {
    const est = validarEstilo(estilo);
    const fonte = FONTES.find((x) => x.id === est.fonte);
    const img = await carregar(urlDoFundo);
    const L = img.naturalWidth, A = img.naturalHeight;
    const tela = document.createElement('canvas');
    tela.width = L; tela.height = A;
    const c = tela.getContext('2d');
    c.drawImage(img, 0, 0);
    const margem = Math.round(L * 0.09), util = L - margem * 2;
    const noSub = Object.assign({ escala: 1, espaco: 0 }, NO_SUBTITULO[est.fonteSub]);
    const tam = Math.round(L * 0.074 * fonte.escala), tamSub = Math.round(L * 0.032 * noSub.escala);
    const letraT = `${fonte.italico ? 'italic ' : ''}${fonte.peso} ${tam}px ${fonte.familia}`;
    const letraS = `${noSub.peso} ${tamSub}px ${FONTES.find((x) => x.id === est.fonteSub).familia}`;
    const textoT = fonte.caixaAlta ? String(titulo || '').toLocaleUpperCase('pt-BR') : String(titulo || '');
    const textoS = String(subtitulo || '');
    // O texto vai junto no pedido para o arquivo dos acentos raros também ser carregado antes de desenhar.
    if (document.fonts) await Promise.all([document.fonts.load(letraT, textoT || 'a'), document.fonts.load(letraS, textoS || 'a')]).catch(() => {});
    const usar = (letra, espaco) => { c.font = letra; c.letterSpacing = espaco + 'px'; };
    usar(letraT, tam * fonte.espaco);
    const linhas = equilibrar(textoT, util, (t) => c.measureText(t).width);
    usar(letraS, tamSub * noSub.espaco);
    const linhasSub = quebrar(textoS, util, (t) => c.measureText(t).width);
    const temTexto = linhas.length || linhasSub.length;

    const alturaT = linhas.length * tam * 1.16;
    const alturaS = linhasSub.length ? linhasSub.length * tamSub * 1.4 + tamSub * 0.9 : 0;
    const filete = Math.round(L * 0.004), vao = Math.round(tam * 0.55);
    const bloco = filete + vao + alturaT + alturaS;
    const y0 = posicao === 'topo' ? margem : (posicao === 'centro' ? (A - bloco) / 2 : A - margem - bloco);
    const clara = corClara(est.cor);

    if (temTexto && est.veu !== 'nenhum') {
      const forca = est.veu === 'forte' ? 1 : 0.55, rgb = clara ? '10,10,10' : '250,248,244';
      const veu = (de, ate, paradas) => {
        const g = c.createLinearGradient(0, de, 0, ate);
        paradas.forEach(([p, a]) => g.addColorStop(p, `rgba(${rgb},${a * forca})`));
        c.fillStyle = g; c.fillRect(0, Math.min(de, ate), L, Math.abs(ate - de));
      };
      if (posicao === 'topo') veu(0, y0 + bloco + A * 0.16, [[0, 0.7], [0.6, 0.5], [1, 0]]);
      else if (posicao === 'centro') veu(y0 - A * 0.18, y0 + bloco + A * 0.18, [[0, 0], [0.3, 0.55], [0.7, 0.55], [1, 0]]);
      else veu(y0 - A * 0.2, A, [[0, 0], [0.45, 0.52], [1, 0.74]]);
    }

    if (est.moldura !== 'nenhuma') {
      const esp = Math.round(L * (est.moldura === 'fina' ? 0.004 : 0.022));
      const recuo = est.moldura === 'fina' ? Math.round(L * 0.04) : 0; // a fina é um filete por dentro; a larga fica na beirada
      c.strokeStyle = est.corBorda; c.lineWidth = esp;
      c.strokeRect(recuo + esp / 2, recuo + esp / 2, L - 2 * recuo - esp, A - 2 * recuo - esp);
    }

    if (temTexto) {
      c.fillStyle = est.cor;
      c.fillRect(margem, y0, Math.round(L * 0.075), filete);
      c.textBaseline = 'top';
      c.lineJoin = 'round';
      const sombra = (ligar) => {
        const forte = est.sombra === 'forte';
        c.shadowColor = ligar && est.sombra !== 'nenhuma' ? `rgba(${clara ? '0,0,0' : '255,255,255'},${forte ? 0.8 : 0.4})` : 'transparent';
        c.shadowBlur = forte ? L * 0.008 : L * 0.014;
        c.shadowOffsetX = c.shadowOffsetY = ligar && forte ? L * 0.004 : 0;
      };
      const escrever = (t, y, corpo) => {
        sombra(true);
        if (est.contorno !== 'nenhum') {
          c.strokeStyle = est.corBorda; c.lineWidth = corpo * (est.contorno === 'fino' ? 0.06 : 0.14);
          c.strokeText(t, margem, y);
          sombra(false);
        }
        c.fillText(t, margem, y);
      };
      let y = y0 + filete + vao;
      usar(letraT, tam * fonte.espaco);
      linhas.forEach((t) => { escrever(t, y, tam); y += tam * 1.16; });
      y += tamSub * 0.9;
      usar(letraS, tamSub * noSub.espaco);
      linhasSub.forEach((t) => { escrever(t, y, tamSub); y += tamSub * 1.4; });
    }
    return tela.toDataURL('image/jpeg', 0.95);
  }

  const api = { desenhar, quebrar, equilibrar, validarEstilo, FONTES, NO_SUBTITULO, COMBINACOES, CORES, OPCOES, PADRAO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.PostCapa = api;
})();
