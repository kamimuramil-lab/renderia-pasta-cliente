// Lousa de apresentação (site): as funções puras (texto da ata, zoom ancorado, ponto em fração da página, borracha, tempo) e a estrutura
// (botões só no modo escritório, itens do Drive e da galeria, CSS sempre escuro, escolhas do cliente fora do PDF). O desenho em si foi conferido no navegador.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const A = require('../public/assets/js/apresentar.js');
const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', 'public', ...p), 'utf8');
const ok = (m) => console.log('OK  ' + m);

// mensagem da reunião (WhatsApp)
const dados = { projeto: 'Apartamento Silva ', notas: '[14:05] DECISÃO: ampliar a varanda\nPENDÊNCIA: medir o terraço', quando: new Date(2026, 10, 21, 14, 32) };
assert.strictEqual(A.textoDaAta(dados), 'Olá! Tudo bem? 😊\n\nSegue o resumo da nossa reunião sobre o projeto *Apartamento Silva*, no dia *21/11/2026*.\n\n*O que conversamos:*\n[14:05] DECISÃO: ampliar a varanda\nPENDÊNCIA: medir o terraço\n\nSe faltou algum ponto ou ficou alguma dúvida, é só nos avisar. Obrigado!');
const semNotas = A.textoDaAta({ projeto: 'X', notas: '   ', quando: new Date(2026, 0, 5, 9, 7) });
assert.strictEqual(semNotas, 'Olá! Tudo bem? 😊\n\nRegistramos aqui a nossa reunião sobre o projeto *X*, no dia *05/01/2026*.\n\nSe faltou algum ponto ou ficou alguma dúvida, é só nos avisar. Obrigado!');
// a aba Reuniões do app (texto montado no servidor) copia a MESMA mensagem
const R = require('../lib/reunioes');
const noServidor = (notas, quando, nome) => R.textoParaCopiar({ titulo: 'Reunião - Apartamento Silva', notas, encerrouEm: quando.toISOString() }, nome);
assert.strictEqual(noServidor(dados.notas, new Date('2026-11-21T17:32:00Z'), dados.projeto), A.textoDaAta(dados));
assert.strictEqual(noServidor('', new Date('2026-01-05T12:07:00Z'), 'X'), semNotas);
assert.ok(noServidor('a', new Date('2026-12-01T01:30:00Z'), 'X').includes('*30/11/2026*'), 'reunião às 22h30 de 30/11 (01h30 UTC do dia 1º) continua com a data do Brasil');
assert.ok(noServidor('a', new Date('2026-11-21T17:00:00Z'), '').includes('*Apartamento Silva*'), 'sem o nome do projeto, usa o do título sem o "Reunião - "');
ok('mensagem da reunião: igual na lousa e no app, com a data no fuso do Brasil');

// nitidez: o desenho acompanha o zoom, ponto a ponto
const base = { cw: 1400, ch: 933, densidade: 1, ladoMax: 8192, areaMax: 24e6 };
const foto = { w: 2400, h: 1600 };
assert.deepStrictEqual(A.tamanhoDoDesenho({ ...base, zoom: 1, nativo: foto }), { w: 1400, h: 933 }, 'sem zoom: um ponto do desenho por ponto da tela (nada de desenhar maior e encolher)');
assert.deepStrictEqual(A.tamanhoDoDesenho({ ...base, zoom: 1.5, nativo: foto }), { w: 2100, h: 1399 });
assert.deepStrictEqual(A.tamanhoDoDesenho({ ...base, zoom: 4, nativo: foto }), { w: 2400, h: 1600 }, 'imagem: para na resolução original');
const pdf = A.tamanhoDoDesenho({ ...base, zoom: 6 });
assert.ok(pdf.w > 5500 && pdf.w <= 8192 && pdf.w * pdf.h <= 24e6 && Math.abs(pdf.w / pdf.h - 1400 / 933) < 0.002, 'PDF cresce com o zoom até o limite de memória: ' + JSON.stringify(pdf));
const tinta = A.tamanhoDoDesenho({ ...base, zoom: 6, ladoMax: 4096, areaMax: 12e6 });
assert.ok(tinta.w <= 4096 && tinta.w * tinta.h <= 12e6);
ok('nitidez: desenho no tamanho do zoom, com limite pela imagem original e pela memória');
for (const z of [0.4, 1, 2.5, 6]) assert.ok(Math.abs(A.semZoom(0.0085, z) * 1400 * z - 0.0085 * 1400) < 1e-9, 'ponteiro do mesmo tamanho na tela no zoom ' + z);
ok('ponteiro: mesmo tamanho na tela em qualquer zoom');

// links que vencem: renova e tenta de novo; só cai no plano B (sem print) se o link novo também falhar
(async () => {
  const cenario = async (validos, renovarDaCerto) => {
    const item = { chave: 'foto_1', url: 'velho' }; const passos = [];
    const r = await A.carregarComRenovacao(item, {
      limpa: async (u) => { passos.push('limpa:' + u); return validos.limpa.includes(u) ? { u } : null; },
      simples: async (u) => { passos.push('simples:' + u); return validos.simples.includes(u) ? { u, protegida: true } : null; },
      renovar: async () => { passos.push('renovar'); if (renovarDaCerto) A.trocarLinks([item], { foto_1: 'novo', outro: 'x' }); return renovarDaCerto; }
    }).catch((e) => ({ erro: e.message }));
    return { r, passos };
  };
  let c = await cenario({ limpa: ['velho'], simples: [] }, true);
  assert.deepStrictEqual(c.passos, ['limpa:velho'], 'link bom: não pede nada ao servidor');
  c = await cenario({ limpa: ['novo'], simples: [] }, true);
  assert.deepStrictEqual(c.passos, ['limpa:velho', 'renovar', 'limpa:novo']); assert.strictEqual(c.r.u, 'novo');
  c = await cenario({ limpa: [], simples: ['novo'] }, true);
  assert.deepStrictEqual(c.passos, ['limpa:velho', 'renovar', 'limpa:novo', 'simples:novo']); assert.strictEqual(c.r.protegida, true);
  c = await cenario({ limpa: [], simples: [] }, false);
  assert.deepStrictEqual(c.passos, ['limpa:velho', 'renovar', 'simples:velho']); assert.ok(c.r.erro.includes('Não consegui carregar') && !c.r.erro.includes('Atualize a página'), 'não manda atualizar a página (perderia os prints)');
  assert.ok(main.includes('renovarLinks: renovarLinksDasImagens') && main.includes("mapa[prefixo + n.id] = n.url") && main.includes("[['planta_', 'plantas'], ['foto_', 'fotos']]"), 'a lousa do Projeto criativo recebe como renovar os links, com as mesmas chaves dos itens');
  assert.ok(mod.includes('renovar: renovarLinks') && mod.includes('lousa-tentar'), 'carregamento ligado à renovação; erro tem botão de tentar de novo');
  ok('links vencidos: pede links novos e tenta de novo');
})().catch((e) => { console.error(e); process.exit(1); });

assert.strictEqual(A.duracao(0), '00:00'); assert.strictEqual(A.duracao(65), '01:05'); assert.strictEqual(A.duracao(3725), '62:05');
ok('relógio da reunião (mm:ss)');

// ponto em fração da página, com a página deslocada/ampliada (o retângulo já vem com o zoom)
assert.deepStrictEqual(A.fracao(150, 250, { left: 100, top: 200, width: 200, height: 100 }), { x: 0.25, y: 0.5 });
assert.deepStrictEqual(A.fracao(100, 200, { left: 100, top: 200, width: 200, height: 100 }), { x: 0, y: 0 });
// zoom ancorado: o ponto sob o cursor não sai do lugar, em qualquer zoom
for (const [mx, my, z0, z1] of [[300, 200, 1, 2], [10, 10, 1, 0.5], [500, 400, 2.5, 6], [120, 80, 1, 99], [120, 80, 1, 0.001]]) {
  const v0 = { zoom: z0, tx: 40, ty: -20 };
  const v1 = A.zoomEm(v0, mx, my, z1);
  assert.ok(v1.zoom >= 0.4 && v1.zoom <= 6, 'zoom limitado a 0,4x..6x');
  const pagX = (mx - v0.tx) / v0.zoom, pagY = (my - v0.ty) / v0.zoom;            // ponto da página sob o cursor ANTES
  assert.ok(Math.abs(v1.tx + pagX * v1.zoom - mx) < 1e-9 && Math.abs(v1.ty + pagY * v1.zoom - my) < 1e-9, 'o ponto sob o cursor continua sob o cursor');
}
ok('zoom ancorado no cursor (o ponto sob o mouse não se mexe) e limitado a 0,4x–6x');

// borracha: só leva o risco que passa perto
const risco = { pts: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] };
assert.strictEqual(A.riscoPerto(risco, { x: 0.101, y: 0.1 }, 0.016), true); assert.strictEqual(A.riscoPerto(risco, { x: 0.9, y: 0.9 }, 0.016), false);
ok('borracha apaga só o risco que passa perto do ponto');

// ---------- estrutura ----------
const html = ler('index.html'); const css = ler('assets', 'css', 'lousa.css'); const style = ler('assets', 'css', 'style.css');
const main = ler('assets', 'js', 'main.js'); const hub = ler('assets', 'js', 'hub.js'); const mod = ler('assets', 'js', 'apresentar.js');
assert.ok(html.includes('assets/css/lousa.css') && html.indexOf('assets/js/apresentar.js') > 0 && html.indexOf('assets/js/apresentar.js') < html.indexOf('assets/js/hub.js'), 'CSS e script da lousa carregados (antes do hub)');
assert.ok(/\.so-escritorio\{ display:none !important; \}\s*body\.modo-escritorio \.so-escritorio\{ display:inline-flex !important; \}/.test(style), 'botões "Apresentar" só aparecem no modo escritório');
assert.ok(html.includes('id="btnApresentarGaleria"') && html.includes('id="btnApresentarPlanta"') && /btnApresentarGaleria[^>]*so-escritorio|so-escritorio[^>]*btnApresentarGaleria/.test(html), 'botão nos topos da galeria e da planta, marcado como só-escritório');
assert.ok(!hub.includes('data-apresentar="todos"') && hub.includes("d.secao === 'planta_original' || d.secao === 'conceitual'") && hub.includes('/apresentar/documento/'), 'Planta original e Projeto conceitual: só o botão de cada documento (sem o do topo), buscando o arquivo pelo servidor');
assert.ok(main.includes('itensDoProjetoCriativo') && main.includes('LousaCapas.montarRoteiro') && ler('assets', 'js', 'lousa-capas.js').includes("f.tipo === '360' ? '360' : 'imagem'") && main.includes('logoDoEscritorio'), 'Projeto criativo: plantas, imagens e 360° e o logo/ícone do escritório');
assert.ok(/iconePersonalizado && g\.iconePersonalizado\.url\) \|\| \(g\.marcaDagua/.test(main), 'logo da lousa: o ícone do escritório, senão o logo (aparece sozinho, vindo das Configurações)');
assert.ok(css.includes('.lousa{ position:fixed;') && css.includes('background:#101113') && css.includes('--destaque'), 'lousa sempre escura e usa a cor de destaque do escritório');
assert.ok(/\.lousa-ferr\{ width:38px;/.test(css) && /\.lousa-notas\{ width:208px;/.test(css) && css.includes('.lousa.sem-notas .lousa-notas{ display:none; }'), 'ferramentas e anotações pequenas; anotações recolhem');
['ponteiro', 'caneta', 'marcador', 'borracha', 'mao'].forEach((f) => assert.ok(mod.includes(`'${f}'`), 'ferramenta ' + f));
assert.ok(!mod.includes("['temp', 'Rabisco temporário"), 'não existe mais a ferramenta "temporário" separada');
assert.ok(mod.includes("ferr: 'ponteiro', cor: 'vermelho'") && mod.includes("escolherFerramenta('ponteiro'); escolherCor('vermelho');"), 'toda apresentação começa no PONTEIRO (o lápis é escolha de quem quer deixar o traço)');
assert.ok(/S\.ferr === 'ponteiro'\) \{\s*S\.laser = \{[^}]*\};\s*S\.atual = \{ tool: 'temp'/.test(mod) && mod.includes('S.atual.pts.push(p); // traço temporário do ponteiro'), 'o PONTEIRO também risca um traço temporário que some sozinho');
assert.ok(mod.includes('e.button === 1 || S.ferr === \'mao\'') && mod.includes('if (e.button > 1) return;') && mod.includes("palco.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); })"), 'botão do MEIO arrasta a página em qualquer ferramenta (sem o autoscroll do navegador); botão direito não risca');
assert.ok(mod.includes("fetch(url, { cache: 'no-store' })") && mod.includes('protegida: true') && mod.includes('Não consegui falar com o servidor. Confira a internet'), 'imagens da galeria: fetch sem cache (evita o "Failed to fetch" do cache sem CORS), plano B com <img> e mensagens em português');
assert.ok(mod.includes('lousaPrint') && mod.includes("/reunioes`") && mod.includes("'x-cliente-token'"), 'print e salvar ata ligados');
assert.ok(!mod.includes('innerHTML = texto') && mod.includes('esc(p.rotulo)'), 'texto de fora é escapado nos prints');
ok('botões só no modo escritório (galeria, planta, Planta original, Projeto conceitual), itens do Drive/galeria, logo do escritório, lousa escura e enxuta');

// o cliente não escolhe mais nome/paleta/logo no PDF: o arquiteto define
['chkPdfNomes', 'chkPdfPaleta', 'pdfMarca', 'pdfQualidade'].forEach((id) => assert.ok(!html.includes(`id="${id}"`), id));
ok('PDF do cliente: só a escolha dos ambientes na tela dele');

// capa do ambiente na galeria
assert.ok(html.includes('id="capaAmbienteVisualizador"') && style.includes('.capa-ambiente-slide') && style.includes('img.capa-escura') && main.includes("classList.toggle('capa-escura', !!foto.__ehMood)"), 'capa do ambiente: foto escurecida preenchendo a tela, com o nome grande');
ok('capa do ambiente: slide próprio, escurecido, com o nome grande');
// botões de decisão dos orçamentos (site do cliente): tom suave, sem o verde/vermelho cheio
assert.ok(!/\.orc-decisao-sel\.s-fechado\{ background-color:var\(--green\)/.test(style) && !/\.orc-decisao-sel\.s-recusado\{ background-color:var\(--hub-vermelho\)/.test(style) && !/\.orc-selo\.s-fechado\{ background:var\(--green\)/.test(style) && !/\.orc-selo\.s-recusado\{ background:var\(--hub-vermelho\)/.test(style), 'Aprovado/Recusado não são mais preenchidos com a cor cheia');
assert.ok(/\.orc-decisao-sel\.s-fechado\{[^}]*color-mix\(in srgb, var\(--green\) 14%, transparent\)[^}]*color:var\(--green\)/.test(style) && /\.orc-decisao-sel\.s-recusado\{[^}]*color-mix\(in srgb, var\(--hub-vermelho\) 13%, transparent\)[^}]*color:var\(--hub-vermelho\)/.test(style), 'Aprovado/Recusado: fundo bem leve, borda fina e texto colorido');
ok('botões de decisão dos orçamentos (Aprovado/Recusado) em tom suave');
console.log('\nTudo certo: lousa de apresentação (site).');
