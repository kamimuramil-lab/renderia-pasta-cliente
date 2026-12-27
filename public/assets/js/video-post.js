/* Vídeo do post SEM I.A. e sem custo: a câmera passeia dentro da foto pronta (nada é inventado) e, se o render veio de um
   print, o print vira a imagem real. Também junta os takes (sem custo ou de I.A.) num MP4 só. As contas são puras e testadas
   com node (test/teste_video_post.js); desenhar e codificar só funcionam na tela (canvas + VideoEncoder). */
(function () {
  'use strict';
  const LARGURA = 1080, ALTURA = 1920, FPS = 30;
  const DURACAO = 4;      // segundos de um take sem custo
  const FUSAO = 0.5;      // passagem de um take para o outro, no vídeo juntado
  const FECHO = 2.4;      // tela final
  // Duração do vídeo completo: segundos de cada imagem SEM custo. O take de I.A. toca inteiro, na velocidade em que foi feito.
  const RITMOS = { rapido: { nome: 'Rápido', segundos: 3 }, normal: { nome: 'Normal', segundos: 4 }, calmo: { nome: 'Calmo', segundos: 5 } };
  const ALVO = 20; // segundos: a sugestão é o ritmo que deixa o vídeo mais perto disto (Rápido só por escolha: não dá tempo de ver as fotos)
  const TAKE_IA = 5; // segundos de um take de I.A.
  const seguraDe = (s) => (!s.semCusto && (EFEITOS[s.videoEfeito || s.movimento] || {}).segura) || 0;
  const segundosDoVideo = (slides, ritmo, comFecho) => slides.reduce((t, s) => t + (s.semCusto ? RITMOS[ritmo].segundos : TAKE_IA + seguraDe(s)) - FUSAO, comFecho ? FECHO : FUSAO);
  const ritmoSugerido = (slides) => ['normal', 'calmo'].reduce((a, b) => (Math.abs(segundosDoVideo(slides, b) - ALVO) < Math.abs(segundosDoVideo(slides, a) - ALVO) ? b : a));
  const TROCA = [0.22, 0.58]; // em que parte do take o print vira a imagem real

  // zoom: [começo, fim]; x e y: quanto a janela anda (fração da largura/altura dela); troca: como o print vira a imagem
  const MOVIMENTOS = {
    direita: { nome: 'Slide para a direita', zoom: [1, 1], x: 0.55 },
    esquerda: { nome: 'Slide para a esquerda', zoom: [1, 1], x: -0.55 },
    subir: { nome: 'Subir', zoom: [1.22, 1.22], y: -1 },
    descer: { nome: 'Descer', zoom: [1.22, 1.22], y: 1 },
    aproximar: { nome: 'Zoom in', zoom: [1, 1.22] },
    afastar: { nome: 'Zoom out', zoom: [1.22, 1] },
    diagonal: { nome: 'Slide com zoom in', zoom: [1, 1.18], x: 0.4 },
    'print-lado': { nome: 'Print vira real: de lado', zoom: [1, 1], x: 0.3, troca: 'lado' },
    'print-cima': { nome: 'Print vira real: de cima', zoom: [1, 1.1], troca: 'cima' },
    'print-suave': { nome: 'Print vira real: suave', zoom: [1.12, 1], troca: 'suave' }
  };
  // Takes COM I.A. (pagos): o que só ela faz. Todos partem da imagem pronta, sem gerar outra imagem. O texto é fixo (não vem do agente).
  // parado: câmera travada (não descobre área nova, então inventa menos); quando: para o agente só sugerir o que existe na imagem;
  // segura: segundos parado na imagem final, para dar tempo de olhar (só efeito que termina com a câmera e a cena quietas);
  // volta: no Google a imagem é o começo E o fim do vídeo; print: começa no print e termina na imagem (só no Google, que aceita os dois).
  const EFEITOS = {
    sol: { grupo: 'Luz', nome: 'Sol andando', dica: 'O sol e as sombras passeiam pelo ambiente', quando: 'há sol entrando ou sombra marcada', parado: true,
      texto: 'Time-lapse of late afternoon: the existing patches of sunlight glide slowly across the floor, walls and furniture and lengthen, shadows follow smoothly, the light turns slightly warmer.' },
    luzes: { grupo: 'Luz', nome: 'Luzes apagam e acendem', dica: 'As luminárias apagam, o ambiente escurece e elas acendem de novo', quando: 'há luminária acesa', parado: true, volta: true, segura: 1,
      texto: 'The light fixtures already present switch off and the room falls into soft blue twilight; after a short pause they switch on again one after another, their warm glow spreads over the surfaces, and the room returns exactly to the lighting of the original image.' },
    noite: { grupo: 'Luz', nome: 'Do dia para a noite', dica: 'O céu escurece e a luz da casa assume', quando: 'há janela com céu, ou é fachada', parado: true, segura: 1,
      texto: 'Fast time-lapse from day to full night: the sunlight fades out in the first second, the sky outside passes through a brief orange dusk and becomes deep dark navy, almost black. In the final second it is clearly night: windows of the distant buildings glow, and the interior is lit only by the warm light fixtures already present.' },
    folhas: { grupo: 'Luz', nome: 'Sombra de folhas', dica: 'Sombras suaves de árvore dançam na parede', quando: 'há sol entrando numa parede ou piso claro', parado: true,
      texto: 'Soft dappled shadows of tree leaves, cast by the sun from outside the frame, sway gently over the wall and floor where the sunlight already falls. Only light and shadow move.' },
    brisa: { grupo: 'Natureza', nome: 'Brisa', dica: 'Cortinas e plantas se mexem com o vento', quando: 'há cortina de tecido, planta ou árvore', parado: true,
      texto: 'A clearly visible breeze comes in: fabric curtains, if present, billow softly and fall back; the leaves and hanging stems of the plants swing back and forth in slow waves during the whole shot. The sunlight and shadows on the surfaces stay fixed.' },
    nuvens: { grupo: 'Natureza', nome: 'Nuvens passando', dica: 'O céu se move e a luz varia de leve', quando: 'há bastante céu visível', parado: true,
      texto: 'Time-lapse of the sky only: the clouds drift steadily across the visible sky, and the daylight softly brightens and dims as they pass. Water, if present, ripples gently.' },
    entrar: { grupo: 'Câmera', nome: 'Entrar no ambiente', dica: 'A câmera avança entre os móveis, com profundidade', quando: 'há profundidade e caminho livre à frente',
      texto: 'The camera glides forward at eye level, slow and steady like a gimbal, moving into the space past the nearest foreground element, with natural parallax between foreground and background.' },
    subir: { grupo: 'Câmera', nome: 'Subir revelando', dica: 'A câmera sobe como numa grua', quando: 'pé-direito alto, fachada ou vista de cima da bancada',
      texto: 'The camera rises slowly and vertically like a small crane shot, from slightly below eye level to slightly above it, always facing the same direction, revealing the depth of the space.' },
    montar: { grupo: 'Transformação', nome: 'Projeto se montando', dica: 'O print ganha materiais e luz até virar a imagem', parado: true, print: true, segura: 1,
      texto: 'Smooth transition from the first image, a plain 3D model, to the last image, the finished space. The real materials sweep over the surfaces one after another, then the light turns on. Every object in the shot exists in both images: the shelves, tabletops and floor hold only what is already there from beginning to end.' }
  };
  const EFEITO_PADRAO = 'entrar';
  function textoDoEfeito(id) {
    const x = EFEITOS[id];
    return 'Single continuous photorealistic architecture shot, no cuts. ' + (x.parado ? 'The camera is locked off on a tripod, framing fixed. ' : '') + x.texto
      + ' Furniture, objects, materials, colors and geometry stay exactly as in the image, and everything not mentioned is still. No people, no text. Quiet ambient sound only, no music, no voice.';
  }
  const FOCOS = { esquerda: 0.2, centro: 0.5, direita: 0.8 };
  const precisaDePrint = (mov) => !!(MOVIMENTOS[mov] && MOVIMENTOS[mov].troca);

  const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
  const suave = (x) => { const v = limitar(x, 0, 1); return v * v * (3 - 2 * v); };

  // O pedaço 9:16 da foto que aparece no momento p (0 a 1). Nunca sai de dentro da foto.
  function janela(mov, p, largura, altura, foco) {
    const m = MOVIMENTOS[mov] || MOVIMENTOS.aproximar;
    const alvo = LARGURA / ALTURA;
    const bw = Math.min(largura, altura * alvo), bh = bw / alvo;
    // foto que já é estreita (ou larga demais para subir e descer): aproxima um pouco para sobrar para onde andar
    const falta = m.x && largura - bw < bw * 0.2 ? 1.2 : 1;
    const zoom = (m.zoom[0] + (m.zoom[1] - m.zoom[0]) * p) * falta;
    const w = bw / zoom, h = bh / zoom;
    const passo = (sobra, tamanho, quanto, centro) => {
      const anda = Math.min(sobra, tamanho * Math.abs(quanto || 0));
      const inicio = limitar(sobra * centro - anda / 2, 0, sobra - anda);
      const t = quanto < 0 ? 1 - p : p;
      return inicio + anda * t;
    };
    const centro = FOCOS[foco] === undefined ? FOCOS.centro : FOCOS[foco];
    return { x: passo(largura - w, w, m.x, centro), y: passo(altura - h, h, m.y, 0.5), w, h };
  }
  // O print só serve se mostra o mesmo enquadramento (mesma proporção, com 3% de folga).
  function mesmoQuadro(a, b) {
    if (!a || !b || !(a.width > 0) || !(b.width > 0)) return false;
    return Math.abs((a.width / a.height) / (b.width / b.height) - 1) < 0.03;
  }

  // Desenha o momento p do take, cobrindo a tela inteira.
  function desenharTake(g, { foto, print, movimento, foco }, p) {
    const m = MOVIMENTOS[movimento] || MOVIMENTOS.aproximar;
    const por = (img) => { const j = janela(movimento, p, img.width, img.height, foco); g.drawImage(img, j.x, j.y, j.w, j.h, 0, 0, LARGURA, ALTURA); };
    por(foto);
    if (!m.troca || !print) return;
    const r = suave((p - TROCA[0]) / (TROCA[1] - TROCA[0]));
    if (r >= 1) return;
    g.save();
    if (m.troca === 'suave') g.globalAlpha *= 1 - r;
    else {
      g.beginPath();
      if (m.troca === 'lado') g.rect(LARGURA * r, 0, LARGURA, ALTURA); else g.rect(0, ALTURA * r, LARGURA, ALTURA);
      g.clip();
    }
    por(print);
    g.restore();
    if (m.troca === 'suave' || r <= 0) return;
    g.fillStyle = '#fff';
    if (m.troca === 'lado') g.fillRect(LARGURA * r - 3, 0, 6, ALTURA); else g.fillRect(0, ALTURA * r - 3, LARGURA, 6);
  }

  // ---------------------------------------------------------------- MP4 (uma faixa H.264, sem som)
  const bytes = (...n) => Uint8Array.from(n);
  const u16 = (n) => bytes((n >> 8) & 255, n & 255);
  const u32 = (n) => bytes((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const letras = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const zeros = (n) => new Uint8Array(n);
  function unir(partes) {
    const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of partes) { tudo.set(p, i); i += p.length; }
    return tudo;
  }
  const bloco = (tipo, ...partes) => { const c = unir(partes); return unir([u32(c.length + 8), letras(tipo), c]); };
  // quadros: [{ dados: Uint8Array, chave: bool }] na ordem; avcC: a descrição que o VideoEncoder entrega
  function montarMp4({ quadros, avcC, largura, altura, fps }) {
    if (!quadros.length || !avcC) throw new Error('O vídeo saiu sem nenhum quadro.');
    const n = quadros.length, escala = fps * 1000, duracao = n * 1000;
    const matriz = unir([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
    const avc1 = bloco('avc1', zeros(6), u16(1), zeros(16), u16(largura), u16(altura), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), bytes(255, 255),
      bloco('avcC', avcC), bloco('colr', letras('nclx'), u16(1), u16(1), u16(1), zeros(1)));
    const chaves = quadros.map((q, i) => (q.chave ? i + 1 : 0)).filter(Boolean);
    const moov = (inicio) => bloco('moov',
      bloco('mvhd', zeros(12), u32(escala), u32(duracao), u32(0x10000), u16(0x100), zeros(10), matriz, zeros(24), u32(2)),
      bloco('trak', bloco('tkhd', u32(3), zeros(8), u32(1), zeros(4), u32(duracao), zeros(16), matriz, u32(largura * 65536), u32(altura * 65536)),
        bloco('mdia', bloco('mdhd', zeros(12), u32(escala), u32(duracao), u16(0x55c4), zeros(2)), bloco('hdlr', zeros(8), letras('vide'), zeros(12), letras('Video\0')),
          bloco('minf', bloco('vmhd', u32(1), zeros(8)), bloco('dinf', bloco('dref', zeros(4), u32(1), bloco('url ', u32(1)))),
            bloco('stbl', bloco('stsd', zeros(4), u32(1), avc1), bloco('stts', zeros(4), u32(1), u32(n), u32(1000)), bloco('stss', zeros(4), u32(chaves.length), ...chaves.map(u32)),
              bloco('stsc', zeros(4), u32(1), u32(1), u32(n), u32(1)), bloco('stsz', zeros(4), u32(0), u32(n), ...quadros.map((q) => u32(q.dados.length))), bloco('stco', zeros(4), u32(1), u32(inicio)))))));
    const ftyp = bloco('ftyp', letras('isom'), u32(512), letras('isomiso2avc1mp41'));
    const inicio = ftyp.length + moov(0).length + 8;
    return unir([ftyp, moov(inicio), bloco('mdat', ...quadros.map((q) => q.dados))]);
  }

  // ---------------------------------------------------------------- codificar (só na tela)
  const MSG_SEM_CODEC = 'Este computador não conseguiu criar o vídeo (falta o codificador H.264 do Windows). As imagens do post continuam prontas.';
  async function codificar(segundos, desenharEm, aoAvancar) {
    if (typeof VideoEncoder === 'undefined') throw new Error(MSG_SEM_CODEC);
    let config = null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
      const c = { codec, width: LARGURA, height: ALTURA, framerate: FPS, bitrate: 10e6, avc: { format: 'avc' }, latencyMode: 'quality' };
      if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) { config = c; break; }
    }
    if (!config) throw new Error(MSG_SEM_CODEC);
    const tela = document.createElement('canvas');
    tela.width = LARGURA; tela.height = ALTURA;
    const g = tela.getContext('2d', { alpha: false });
    g.imageSmoothingQuality = 'high';
    const quadros = [];
    let avcC = null, falha = null, ultimo = -1;
    const enc = new VideoEncoder({
      output: (pedaco, meta) => {
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d) avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice();
        if (pedaco.timestamp <= ultimo) falha = falha || new Error('Os quadros do vídeo saíram fora de ordem.');
        ultimo = pedaco.timestamp;
        const dados = new Uint8Array(pedaco.byteLength);
        pedaco.copyTo(dados);
        quadros.push({ dados, chave: pedaco.type === 'key' });
      },
      error: (e) => { falha = e; }
    });
    try {
      enc.configure(config);
      const total = Math.round(segundos * FPS);
      for (let i = 0; i < total; i++) {
        if (falha) throw falha;
        g.globalAlpha = 1;
        await desenharEm(g, i / FPS);
        const f = new VideoFrame(tela, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: i % FPS === 0 });
        f.close();
        // espera o codificador avisar: com a janela minimizada, um relógio curto viraria 1 segundo por quadro
        while (enc.encodeQueueSize > 6 && !falha) await new Promise((r) => { const t = setTimeout(r, 1000); enc.addEventListener('dequeue', () => { clearTimeout(t); r(); }, { once: true }); });
        if (aoAvancar && i % 15 === 0) aoAvancar(i / total);
      }
      await enc.flush();
      if (falha) throw falha;
      if (quadros.length !== total) throw new Error('O vídeo saiu incompleto. Tente de novo.');
    } finally { if (enc.state !== 'closed') enc.close(); }
    return montarMp4({ quadros, avcC, largura: LARGURA, altura: ALTURA, fps: FPS });
  }
  function carregarImagem(url) {
    return new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não consegui abrir uma das imagens do vídeo.')); i.src = url; });
  }

  // fontes: { foto, print } (data URL). Devolve os bytes do MP4.
  async function abrirFontes({ foto, print, movimento, foco }) {
    const f = await carregarImagem(foto);
    const p = precisaDePrint(movimento) && print ? await carregarImagem(print) : null;
    if (precisaDePrint(movimento) && !mesmoQuadro(f, p)) throw new Error('O print desta imagem não está disponível ou tem outro enquadramento. Escolha um movimento sem o print.');
    return { foto: f, print: p, movimento, foco };
  }
  async function gerarTake(fontes, aoAvancar) {
    const t = await abrirFontes(fontes);
    return codificar(DURACAO, (g, s) => desenharTake(g, t, s / DURACAO), aoAvancar);
  }

  // Um MP4 já pronto (take de I.A.), quadro a quadro.
  async function abrirVideo(buffer) {
    const url = URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }));
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, erro) => { v.onloadeddata = ok; v.onerror = () => erro(new Error('Não consegui abrir um dos vídeos do post.')); });
    return {
      duracao: v.duration,
      fechar: () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); },
      desenhar: async (g, s) => {
        const alvo = limitar(s + 0.001, 0, Math.max(0, v.duration - 0.04));
        if (Math.abs(v.currentTime - alvo) > 0.0005) {
          await new Promise((ok, erro) => {
            const limite = setTimeout(() => erro(new Error('Um dos vídeos do post não respondeu.')), 8000);
            v.onseeked = () => { clearTimeout(limite); ok(); };
            v.currentTime = alvo;
          });
        }
        const f = Math.max(LARGURA / v.videoWidth, ALTURA / v.videoHeight), w = LARGURA / f, h = ALTURA / f;
        g.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, LARGURA, ALTURA);
      }
    };
  }
  // Quando cada take entra e quanto dura o vídeo inteiro.
  function roteiro(duracoes, comFecho) {
    let t = 0;
    const inicios = duracoes.map((d) => { const i = t; t += d - FUSAO; return i; });
    return { inicios, fecho: comFecho ? t : null, total: comFecho ? t + FECHO : t + FUSAO };
  }
  // Tela final: o logo do escritório no centro. O fundo é a cor do canto da imagem (logo sem transparência não vira uma caixa);
  // logo transparente: fundo escuro para logo claro, branco para logo escuro.
  function prepararLogo(img, claro) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const [r, v, b, a] = g.getImageData(0, 0, 1, 1).data;
    const f = Math.min(620 / img.width, 480 / img.height);
    return { img, w: img.width * f, h: img.height * f, fundo: a > 250 ? `rgb(${r},${v},${b})` : (claro ? '#1d1b19' : '#ffffff') };
  }
  // takes: [{ fontes } (sem custo) | { video: Uint8Array, segura }]. logo: { png: data URL, claro } da tela final (null = sem ela).
  // O vídeo não leva NENHUM texto, de propósito.
  async function juntar(takes, { logo, ritmo } = {}, aoAvancar) {
    const fim = logo && logo.png ? prepararLogo(await carregarImagem(logo.png), logo.claro) : null;
    const cenas = [], dura = RITMOS[ritmo] ? RITMOS[ritmo].segundos : null;
    try {
      for (const t of takes) {
        if (t.video) {
          const v = await abrirVideo(t.video);
          cenas.push({ duracao: v.duracao + (t.segura || 0), fechar: v.fechar, desenhar: v.desenhar }); // depois do fim, fica no último quadro
        }
        else { const f = await abrirFontes(t.fontes); cenas.push({ duracao: dura || DURACAO, desenhar: (g, s) => desenharTake(g, f, s / (dura || DURACAO)) }); }
      }
      const r = roteiro(cenas.map((c) => c.duracao), !!fim);
      return await codificar(r.total, async (g, s) => {
        g.fillStyle = '#1d1b19'; g.fillRect(0, 0, LARGURA, ALTURA);
        for (let i = 0; i < cenas.length; i++) {
          const c = cenas[i], u = s - r.inicios[i];
          if (u < 0 || u >= c.duracao) continue;
          g.save();
          const entrada = i ? suave(u / FUSAO) : 1;
          g.globalAlpha = entrada;
          await c.desenhar(g, u);
          g.restore();
        }
        if (r.fecho !== null && s > r.fecho) {
          g.save(); g.globalAlpha = suave((s - r.fecho) / FUSAO);
          g.fillStyle = fim.fundo; g.fillRect(0, 0, LARGURA, ALTURA);
          g.drawImage(fim.img, (LARGURA - fim.w) / 2, (ALTURA - fim.h) / 2, fim.w, fim.h);
          g.restore();
        }
      }, aoAvancar);
    } finally { cenas.forEach((c) => c.fechar && c.fechar()); }
  }

  const api = { LARGURA, ALTURA, FPS, DURACAO, FUSAO, FECHO, RITMOS, seguraDe, ritmoSugerido, segundosDoVideo, MOVIMENTOS, EFEITOS, EFEITO_PADRAO, textoDoEfeito, FOCOS, precisaDePrint, janela, mesmoQuadro, montarMp4, roteiro, gerarTake, juntar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.VideoPost = api;
})();
