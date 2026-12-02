// TEMA DO PROJETO: o arquiteto escolhe, no app, uma das paletas (fundo 60% / barra de cima 30% / destaque 10%) pro site DESTE projeto.
// O botão sol/lua do cliente alterna entre o fundo de 60% e o de 30% (toda paleta tem um claro e um escuro). Sem tema escolhido, NADA é
// injetado: o site fica como sempre (com a cor de destaque da conta, se houver). Com tema, o destaque da paleta substitui o da conta.
// A foto em tela cheia, o histórico e a apresentação continuam escuros. PDFs e dashboard não passam por aqui.
//
// O servidor também carrega este arquivo (pra conferir a escolha). As paletas são as MESMAS do app (renderer/cores-app.js): um teste confere.
(function (raiz) {
  'use strict';
  const TC = typeof module !== 'undefined' && module.exports ? require('./tema-cores.js') : raiz.TemaCores;

  // cores = [60%, 30%, destaque]. O `id` é o que fica guardado no servidor: nunca renomeie um id já usado.
  const p = (id, nome, a, b, d) => ({ id, nome, cores: [a, b, d] });
  const PALETAS = [
    p('marinho-ouro', 'Marinho · Marfim · Ouro', '#142d4c', '#ece9e1', '#b58a45'),
    p('menta-coral', 'Menta · Meia-Noite · Coral', '#cce5e1', '#00253e', '#fd6e6e'),
    p('pedra-jade', 'Pedra · Grafite · Jade', '#d6d3c9', '#252525', '#00b37e'),
    p('rolha-rubi', 'Rolha · Rosé · Rubi', '#191415', '#e6c9c0', '#d6174f'),
    p('concreto-limao', 'Concreto · Ameixa · Limão', '#dbdad4', '#70375f', '#a3e635'),
    p('grafite-safira', 'Grafite · Giz · Safira', '#15171a', '#e4e6ea', '#2f6bff'),
    p('carvao-ambar', 'Carvão · Malte · Âmbar', '#15191c', '#e8dbc5', '#f5a300'),
    p('calcario-turquesa', 'Calcário · Terra · Turquesa', '#e7e3d9', '#7e3f20', '#00bfb3'),
    p('neve-ametista', 'Neve · Marinho · Ametista', '#f7f5f1', '#1d2b44', '#7c3aed'),
    p('neblina-dalia', 'Neblina · Folha Noturna · Coral Dália', '#c8d5cb', '#11201c', '#ff4e6b'),
    p('rio-acafrao', 'Pedra de Rio · Grafite de Forno · Açafrão', '#d0c6b6', '#3a3532', '#cc7a00'),
    p('gelo-cereja', 'Gelo · Ardósia · Cereja', '#dcdee2', '#2c3546', '#f0284a'),
    p('indigo-ciano', 'Índigo · Pêssego · Ciano', '#201f48', '#fdd3b2', '#00d2ff'),
    p('ebano-violeta', 'Ébano · Estuque · Violeta', '#1c1813', '#ddd5ca', '#6f3cff'),
    p('algodao-papaia', 'Algodão · Berinjela · Papaia', '#e7e3da', '#3b2342', '#ff6420'),
    p('musgo-fucsia', 'Musgo Negro · Aveia · Fúcsia', '#1f211a', '#d6c3a5', '#ff2d8f'),
    p('creme-kelly', 'Creme Mármore · Ganache · Verde Kelly', '#e2dacc', '#3f281f', '#1fd15a'),
    p('salvia-coral', 'Sálvia · Floresta · Coral Vivo', '#c5d0c2', '#1f382e', '#ff5e3a'),
    p('uva-gema', 'Uva · Lavanda · Gema', '#2f1858', '#d5ccf4', '#ffc300'),
    p('argila-menta', 'Rosa Argila · Vinho · Menta Elétrica', '#e8ccc2', '#4f1b28', '#2ee6a8'),
    p('noite-pimenta', 'Meia-Noite · Baunilha · Pimenta', '#121f40', '#ede5d7', '#ff3b30'),
    p('areia-choque', 'Areia · Petróleo · Rosa Choque', '#e2dac6', '#0d4a5c', '#ff2e88'),
    p('lilas-rosa-sol', 'Rosa Chiclete · Lilás Profundo · Sol', '#efa4cb', '#3a2c5a', '#f8d57a'),
    p('creme-rosa-cobalto', 'Creme · Rosa Antigo · Cobalto', '#f7f0e0', '#214e91', '#e295b5'),
    p('baunilha-algodao-cacau', 'Baunilha · Algodão-Doce · Cacau', '#fff1d6', '#5b342c', '#f7a7c0'),
    p('neve-ceu-rosa-bebe', 'Neve · Azul Profundo · Rosa Bebê', '#fbfbfd', '#1e3a46', '#f3b2d4'),
    p('carvao-floresta-carmesim', 'Verde Floresta · Marfim · Vermelho Carmesim', '#12342a', '#e9e4da', '#b3201f'),
    p('grafite-ameixa-manteiga', 'Grafite Quente · Ameixa · Manteiga', '#2c2b29', '#f7da8c', '#7d5577'),
    p('linho-pinheiro-tomate', 'Linho · Verde Pinheiro · Tomate', '#ede0cf', '#1f4f33', '#d94c31'),
    p('petroleo-nevoa-citrino', 'Azul Petróleo · Névoa · Citrino', '#06293d', '#e9e4de', '#baea26'),
    p('gelo-noite-anil', 'Branco Gelo · Preto Noite · Anil', '#fefcff', '#020003', '#272d77'),
    p('tinta-perola-lima', 'Preto Tinta · Pérola · Lima', '#0b0c10', '#f5f0ec', '#c6ed24'),
    p('beringela-areia-orquidea', 'Beringela · Areia Rosada · Orquídea', '#3b253c', '#ebd8ca', '#982fa6'),
    p('trigo-salvia-terracota', 'Trigo · Sálvia Escura · Terracota', '#e8dbc8', '#2f4033', '#c97a5a'),
    p('carvao-lavanda-limao', 'Preto Carvão · Lavanda Elétrica · Limão', '#171717', '#fff21a', '#a66bff'),
    p('aco-lilas-ambar', 'Azul Aço · Lilás Claro · Âmbar', '#263754', '#d9c8e3', '#ef9500'),
    p('damasco-cacau-rubi', 'Damasco · Cacau Escuro · Rubi', '#ffc07b', '#462326', '#bf302c'),
    p('marfim-bordo-rosa-antigo', 'Marfim · Bordô · Rosa Antigo', '#f6edda', '#500d1e', '#ca8c9c'),
    p('areia-anil-papoula', 'Areia · Anil Acinzentado · Vermelho Papoula', '#e7d1a8', '#47557f', '#d62d30'),
    p('mocha-champanhe-ambar', 'Marrom Mocha · Dourado Champanhe · Âmbar Queimado', '#5b4632', '#f4d9a0', '#c8792c'),
    p('creme-cacau-ferrugem', 'Creme · Cacau · Ferrugem', '#f6edda', '#422623', '#b74203'),
    p('meianoite-eletrico-cantalupo', 'Preto Meia-Noite · Azul Gelo · Laranja Cantalupo', '#0f1218', '#d6eefb', '#ff7a4f')
  ];
  const paletaPorId = (id) => PALETAS.find((x) => x.id === id) || null;

  // O que veio do servidor (ou do app): sem paleta conhecida = sem tema (null).
  function normalizar(tema) {
    if (!tema || typeof tema !== 'object' || !paletaPorId(tema.paleta)) return null;
    const chave = typeof tema.chave === 'string' && /^[\w-]{1,40}$/.test(tema.chave) ? tema.chave : '';
    return { paleta: tema.paleta, fundo: Number(tema.fundo) === 30 ? 30 : 60, chave };
  }

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mistura = (a, b, q) => '#' + rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * q).toString(16).padStart(2, '0')).join('');
  const piorContraste = (cor, fundos) => Math.min.apply(null, fundos.map((f) => TC.contraste(cor, f)));

  // clareia (fundo escuro) ou escurece (fundo claro) até a cor ler como LETRA em todas as superfícies; se não der, vai de preto/branco
  function legivel(cor, fundos, clara, minimo) {
    let atual = cor;
    for (let volta = 0; volta < 2; volta++) for (const f of fundos) atual = TC.ajustar(atual, f, minimo, clara ? -1 : 1);
    if (piorContraste(atual, fundos) >= minimo) return atual;
    return clara ? '#000000' : '#ffffff';
  }

  // todas as variáveis do style.css pra uma "área" (a página ou a barra de cima), com letra legível calculada
  function area(base, par, destaque) {
    const clara = TC.luminancia(base) > 0.35;
    // fundo escuro de tom MÉDIO (ameixa, terra...): clarear os painéis deixaria o branco fraco, então eles escurecem
    const meio = !clara && TC.contraste('#ffffff', mistura(base, '#ffffff', 0.12)) < 7;
    const puxar = meio ? '#000000' : '#ffffff';
    const elev = clara ? mistura(base, '#ffffff', 0.55) : mistura(base, puxar, meio ? 0.12 : 0.065);
    const elev2 = clara ? mistura(base, '#ffffff', 0.28) : mistura(base, puxar, meio ? 0.2 : 0.12);
    const fundos = [base, elev, elev2];
    const texto = piorContraste(par, fundos) >= 7 ? par : legivel(clara ? '#16181b' : '#f0f1f3', fundos, clara, 7);
    let apagado = texto;
    for (let q = 0.36; q > 0; q -= 0.02) { const t = mistura(texto, base, q); if (piorContraste(t, fundos) >= 4.9) { apagado = t; break; } }
    const letra = legivel(destaque, fundos, clara, 4.5);
    const sobreDestaque = TC.melhorTexto([destaque]);
    // há destaque em que nem o branco nem o preto chegam a 4,5 (o azul safira): aí o botão cheio escurece/clareia só o necessário
    const cheio = TC.contraste(sobreDestaque, destaque) >= 4.5 ? destaque : TC.ajustar(destaque, sobreDestaque, 4.5, sobreDestaque === '#ffffff' ? -1 : 1);
    return {
      clara, fundos,
      vars: {
        'bg': base, 'bg-elev': elev, 'bg-elev-2': elev2,
        'line': mistura(base, texto, 0.2), 'line-soft': mistura(base, texto, 0.12),
        'text': texto, 'text-dim': apagado, 'text-faint': apagado, 'card-vazio': elev,
        // botões "cheios" usam a cor PURA da paleta (com o texto que melhor se lê nela); onde ela é letra/borda vale a versão ajustada
        'destaque': cheio, 'on-destaque': sobreDestaque, 'destaque-hover': mistura(cheio, sobreDestaque === '#ffffff' ? '#000000' : '#ffffff', 0.12),
        'steel-100': texto, 'steel-300': letra, 'steel-500': letra,
        'steel-grad': `linear-gradient(${cheio},${cheio})`, 'on-steel': sobreDestaque,
        // os selos de status têm um véu da própria cor por trás: por isso a folga (5,6 em vez de 4,5)
        'green': legivel(clara ? '#177a43' : '#3fe98a', fundos, clara, 5.6),
        'hub-vermelho': legivel(clara ? '#b3382c' : '#ff9d92', fundos, clara, 5.6),
        'hub-amarelo': legivel(clara ? '#946500' : '#f2c230', fundos, clara, 5.6)
      }
    };
  }
  const declarar = (vars) => Object.keys(vars).map((k) => `--${k}:${vars[k]};`).join('');

  function calcular(paletaId, fundo) {
    const paleta = paletaPorId(paletaId);
    if (!paleta) return null;
    const [sessenta, trinta, destaque] = paleta.cores;
    const base = Number(fundo) === 30 ? trinta : sessenta;
    const barra = Number(fundo) === 30 ? sessenta : trinta;
    return { destaque, base, barra, pagina: area(base, barra, destaque), topo: area(barra, base, destaque) };
  }

  function css(paletaId, fundo) {
    const c = calcular(paletaId, fundo);
    if (!c) return '';
    const capa = `radial-gradient(900px 320px at 18% 0%, ${c.destaque}33, transparent 62%), linear-gradient(135deg, ${c.topo.vars['bg-elev']}, ${c.topo.vars.bg})`;
    const escuro = TC.variaveis(c.destaque).escuro;
    // três vezes a classe: ganha dos blocos de tema claro/escuro do style.css e da cor de destaque da conta
    const eu = 'body.tema-paleta.tema-paleta.tema-paleta';
    return `${eu}{${declarar(c.pagina.vars)}--hub-capa:${capa};color-scheme:${c.pagina.clara ? 'light' : 'dark'};}\n`
      // a barra de cima e a capa sem foto levam a OUTRA cor da paleta (os 30%)
      + `${eu} .topo-galeria, ${eu} .hub-capa:not(.com-foto){${declarar(c.topo.vars)}color:var(--text);}\n`
      + `${eu} .topo-galeria{border-bottom-color:var(--line);}\n`
      + `${eu} .topo-galeria .marca-rodape{color:var(--text-dim);}\n`
      // quantidade e soma ficam sobre a tarja da categoria dos orçamentos, mais carregada que os painéis
      + `${eu} .orc-grupo-cab span:not(.hub-novo){color:var(--text);}\n`
      + `${eu} .hub-doc-compartilhar:hover, ${eu} .hub-doc-compartilhar:focus-visible{color:var(--steel-300);border-color:var(--steel-300);}\n`
      + `${eu} .orc-botao.aprovar{color:${TC.melhorTexto([c.pagina.vars.green])};}\n`
      + `${eu} .orc-botao.aprovar:hover{color:var(--green);}\n`
      // foto em tela cheia, histórico e apresentação continuam escuros, só com o destaque da paleta
      + `${eu} .visualizador, ${eu} .modal-historico{--destaque:${escuro.destaque};--on-destaque:${escuro.onDestaque};--destaque-hover:${escuro.destaqueHover};`
      + `--steel-300:${escuro.steel300};--steel-500:${escuro.steel500};--steel-grad:${escuro.steelGrad};--on-steel:${escuro.onSteel};}\n`
      + `${eu} .lousa{--destaque:${escuro.destaque};--on-destaque:${escuro.onDestaque};}\n`;
  }

  // ---------- na página ----------
  let atual = null; // { tema, fundo } do que está aplicado
  const guardados = {}; // sem localStorage, a escolha do cliente vale só nesta visita

  // A escolha do cliente vale por projeto e enquanto o arquiteto não mudar o tema: se mudar, vale de novo o que o arquiteto escolheu.
  const chaveLocal = (t) => 'renderia_paleta_' + t.chave;
  const assinatura = (t) => t.paleta + ':' + t.fundo;
  function lerEscolha(t) {
    let v = guardados[t.chave] || null;
    try { v = JSON.parse(raiz.localStorage.getItem(chaveLocal(t)) || 'null') || v; } catch (e) { /* sem armazenamento */ }
    return v && v.a === assinatura(t) && (v.f === 30 || v.f === 60) ? v.f : t.fundo;
  }
  function gravarEscolha(t, fundo) {
    const v = { a: assinatura(t), f: fundo };
    guardados[t.chave] = v;
    try { raiz.localStorage.setItem(chaveLocal(t), JSON.stringify(v)); } catch (e) { /* vale só nesta visita */ }
  }

  const ativo = () => !!atual;
  const claro = () => !!atual && calcular(atual.tema.paleta, atual.fundo).pagina.clara;

  function pintar(d) {
    let el = d.getElementById('tema-projeto');
    if (!atual) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      d.body.classList.remove('tema-paleta');
      return;
    }
    if (!el) { el = d.createElement('style'); el.id = 'tema-projeto'; d.head.appendChild(el); }
    el.textContent = css(atual.tema.paleta, atual.fundo);
    d.body.classList.add('tema-paleta');
    d.body.dataset.tema = claro() ? 'claro' : 'escuro';
  }
  // avisa a página (hub.js / orcamentos.js) pra redesenhar o botão sol/lua
  function avisar(d) { if (d.dispatchEvent && typeof raiz.Event === 'function') d.dispatchEvent(new raiz.Event('renderia:tema')); }

  // Ponto único das cores: com tema de projeto, ele manda; sem, vale a cor de destaque da conta (ou o visual padrão).
  function aplicarCores(coresConta, tema, doc) {
    const d = doc || raiz.document;
    const t = normalizar(tema);
    const antes = !!atual;
    atual = t ? { tema: t, fundo: lerEscolha(t) } : null;
    TC.aplicar(t ? null : coresConta, d);
    pintar(d);
    if (atual || antes) avisar(d);
    return !!atual;
  }

  // botão sol/lua: troca o fundo (60% <-> 30%) e lembra neste aparelho
  function alternar(doc) {
    if (!atual) return false;
    const d = doc || raiz.document;
    atual.fundo = atual.fundo === 60 ? 30 : 60;
    gravarEscolha(atual.tema, atual.fundo);
    pintar(d);
    avisar(d);
    return true;
  }

  const api = { PALETAS, paletaPorId, normalizar, calcular, css, aplicarCores, alternar, ativo, claro };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.TemaProjeto = api;
})(typeof window !== 'undefined' ? window : globalThis);
