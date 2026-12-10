const $ = (id) => document.getElementById(id);

// ---------- Token do link (da URL) ----------
const params = new URLSearchParams(window.location.search);
const LINK_TOKEN = params.get('g');
const CHAVE_LOCAL = `renderia_cliente_token_${LINK_TOKEN}`;
// Aberta pelo dashboard (modo escritório): o endereço leva e=1 e a entrada fica só nesta aba. O link puro é sempre o do cliente.
const TOKEN_ESCRITORIO = params.get('e') === '1' ? sessionStorage.getItem(`renderia_escritorio_${LINK_TOKEN}`) : null;

// "Ver como o cliente": continua com a entrada do escritório, mas pede ao servidor a visão do cliente.
const VER_COMO_CLIENTE = !!TOKEN_ESCRITORIO && params.get('vc') === '1';

if (!LINK_TOKEN) {
  document.body.innerHTML = '<div style="padding:60px 24px; text-align:center; color:#9a9ea5; font-family:sans-serif;">Link inválido -- confira se você copiou o endereço completo que recebeu.</div>';
  throw new Error('sem token de link');
}

const estado = {
  galeria: null,
  categoriasOrdenadas: [], // todas as categorias, na ordem, + a virtual "sem categoria" se houver fotos soltas
  indiceCategoriaAtual: -1,
  fotosCategoriaAtual: [], // fotos da categoria aberta agora (pode incluir o mood como 1º item virtual)
  indiceAtual: -1,
  visualizadorPanorama: null,
  acaoAposFecharVisualizador: null, // ex: "depois de fechar a imagem, vai pra planta" (o fechamento é assíncrono via histórico)
  tokenClienteAtual: null // token da sessão ATUAL -- sempre usado nas chamadas, independente de estar salvo em localStorage ou não
};

// ---------- Chamadas à API ----------
async function chamarAPI(caminho, opcoes = {}) {
  if (VER_COMO_CLIENTE && caminho.endsWith('/galeria')) caminho += '?comoCliente=1';
  const resp = await fetch(caminho, Object.assign({}, opcoes, {
    headers: Object.assign({}, opcoes.headers || {}, estado.tokenClienteAtual ? { 'x-cliente-token': estado.tokenClienteAtual } : {})
  }));
  const dados = await resp.json().catch(() => ({}));
  // Estava aberta sem login e o escritório religou: recarrega pra mostrar a tela de entrar.
  if (resp.status === 401 && estado.semLogin) { estado.semLogin = false; window.location.reload(); }
  if (!resp.ok) { const e = new Error(dados.erro || 'Erro ao falar com o servidor.'); e.indisponivel = !!dados.indisponivel; throw e; }
  return dados;
}

// Assinatura do escritório vencida: a pasta fica indisponível (nada foi apagado). A tela de login troca o formulário por um aviso amigável.
function mostrarIndisponivel(mensagem) {
  const aviso = $('msgIndisponivel');
  if (!aviso) return;
  aviso.textContent = mensagem || 'Esta pasta está temporariamente indisponível. Fale com o escritório responsável pelo seu projeto.';
  aviso.style.display = 'block';
  ['.card-login .sub', '.card-login .campo-login', '.card-login .linha-lembrar', '#btnEntrarCliente', '#msgErroLogin'].forEach((sel) => {
    document.querySelectorAll(sel).forEach((el) => { el.style.display = 'none'; });
  });
}

// ---------- Login ----------
async function tentarEntrarComTokenSalvo() {
  const token = TOKEN_ESCRITORIO || localStorage.getItem(CHAVE_LOCAL);
  if (!token) return false;
  estado.tokenClienteAtual = token;
  try {
    const galeria = await chamarAPI(`/api/cliente/${LINK_TOKEN}/galeria`);
    // sobra de antes: o dashboard gravava a entrada dele no lugar da do cliente
    if (galeria.modoEscritorio && !TOKEN_ESCRITORIO) { localStorage.removeItem(CHAVE_LOCAL); estado.tokenClienteAtual = null; return false; }
    entrarNoProjeto(galeria);
    return true;
  } catch (e) {
    estado.tokenClienteAtual = null;
    if (e.indisponivel) { mostrarIndisponivel(e.message); return false; } // vencida: mantém o token salvo; renovando, volta a abrir
    if (!TOKEN_ESCRITORIO) localStorage.removeItem(CHAVE_LOCAL); // token velho/inválido -- limpa e pede login de novo
    return false;
  }
}

$('btnEntrarCliente').addEventListener('click', fazerLogin);
$('inputSenhaCliente').addEventListener('keydown', (e) => { if (e.key === 'Enter') fazerLogin(); });

async function fazerLogin() {
  const usuario = $('inputUsuarioCliente').value.trim();
  const senha = $('inputSenhaCliente').value;
  const msgErro = $('msgErroLogin');
  msgErro.style.display = 'none';
  if (!usuario || !senha) {
    msgErro.textContent = 'Preencha usuário e senha.';
    msgErro.style.display = 'block';
    return;
  }
  $('btnEntrarCliente').disabled = true;
  $('btnEntrarCliente').textContent = 'Entrando...';
  try {
    const resp = await fetch(`/api/cliente/${LINK_TOKEN}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, senha })
    });
    const dados = await resp.json();
    if (!resp.ok) { if (dados.indisponivel) mostrarIndisponivel(dados.erro); throw new Error(dados.erro || 'Usuário ou senha incorretos.'); }
    estado.tokenClienteAtual = dados.token;
    if ($('chkLembrarDispositivo').checked) localStorage.setItem(CHAVE_LOCAL, dados.token);
    else localStorage.removeItem(CHAVE_LOCAL);
    const galeria = await chamarAPI(`/api/cliente/${LINK_TOKEN}/galeria`);
    entrarNoProjeto(galeria);
  } catch (e) {
    msgErro.textContent = e.message;
    msgErro.style.display = 'block';
  } finally {
    $('btnEntrarCliente').disabled = false;
    $('btnEntrarCliente').textContent = 'Entrar';
  }
}

function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Entrada: se o arquiteto montou uma planta baixa (com ícones), ela
// é a primeira tela; senão, abre a galeria como sempre foi. ----------
// ---------- Balão de ajuda "?" (canto inferior direito): explica a tela em que o cliente está + atalho do WhatsApp do escritório ----------
function telaVisivel(id) { const e = $(id); return !!e && e.style.display !== 'none' && getComputedStyle(e).display !== 'none'; }
function telaAtualParaAjuda() {
  if (telaVisivel('telaPlanta')) return 'planta';
  if (telaVisivel('telaHub')) { const s = window.HubCliente && window.HubCliente.secaoAberta(); return s ? 'secao:' + s : 'inicio'; }
  return 'galeria';
}
const NOME_DA_TELA_NA_AJUDA = { planta: 'Planta baixa', galeria: 'Imagens do projeto', inicio: 'Tela inicial', 'secao:planta_original': 'Planta original', 'secao:conceitual': 'Projeto conceitual', 'secao:executivo': 'Projeto executivo', 'secao:visitas': 'Fotos', 'secao:memorial': 'Memorial de itens' };
function iniciarAjuda(galeria) {
  if (!window.AjudaCliente) return;
  window.AjudaCliente.iniciar({
    nomeProjeto: galeria.nomeProjeto, nomeEscritorio: galeria.nomeEscritorio, contatos: galeria.contatosEscritorio,
    telaAtual: telaAtualParaAjuda, nomeDaTela: () => NOME_DA_TELA_NA_AJUDA[telaAtualParaAjuda()] || ''
  });
}

function entrarNoProjeto(galeria) {
  mostrarGaleria(galeria);
  iniciarAjuda(galeria);
  // Hub do cliente (dados do projeto, links, documentos): quando existe, é a primeira tela. Sem conteúdo de hub
  // nada muda -- o projeto abre direto na galeria/planta como sempre foi.
  if (window.HubCliente) {
    window.HubCliente.preparar(galeria);
    if (window.HubCliente.temConteudo(galeria)) { window.HubCliente.abrir(); return; }
  }
  if (window.PlantaCliente && window.PlantaCliente.temPlantaUtil(galeria)) window.PlantaCliente.abrir();
  if (window.NavCliente) window.NavCliente.sincronizar(); // entrada (galeria direto, sem hub nem planta)
}
function mostrarTelaGaleriaDaPlanta() { $('telaGaleria').style.display = 'block'; if (window.NavCliente) window.NavCliente.sincronizar(); }
$('btnIrParaPlanta').addEventListener('click', () => window.PlantaCliente.abrir());

// ---------- Apresentar (modo escritório): a lousa com a(s) planta(s) e as imagens do Projeto criativo ----------
function logoDoEscritorio(g) { return (g.iconePersonalizado && g.iconePersonalizado.url) || (g.marcaDagua && g.marcaDagua.ativa !== false && g.marcaDagua.url) || null; }
// Na capa do projeto vai o logo (como no PDF); sem logo, o ícone.
function logoDaCapa(g) { return (g.marcaDagua && g.marcaDagua.ativa !== false && g.marcaDagua.url) || (g.iconePersonalizado && g.iconePersonalizado.url) || null; }
// Capa do projeto, plantas e, para cada ambiente, a capa e as imagens (sem 360°): ver lousa-capas.js.
function itensDoProjetoCriativo(escolha) {
  const g = estado.galeria;
  return window.LousaCapas.montarRoteiro({ nomeProjeto: g.nomeProjeto, escritorio: g.nomeEscritorio, logoUrl: logoDaCapa(g), plantas: g.plantas, ambientes: estado.categoriasOrdenadas, nomeDaFoto: window.nomeParaCliente, quando: new Date(), escolha });
}
// Com 2+ plantas, pergunta o que apresentar. -> lista de ids marcados ('sem' = imagens sem planta) ou null (cancelou).
function escolherPlantas(plantas) {
  const { porPlanta, semPlanta } = window.LousaCapas.separarPorPlanta(plantas, (estado.categoriasOrdenadas || []).filter((c) => c.fotos.length));
  const contar = (lista) => { const n = lista.reduce((s, a) => s + a.fotos.length, 0); return n + (n === 1 ? ' imagem' : ' imagens'); };
  const opcoes = plantas.map((p, i) => ({ id: p.id, nome: p.nome || 'Planta ' + (i + 1), qtd: contar(porPlanta[p.id]) }));
  if (semPlanta.length) opcoes.push({ id: 'sem', nome: 'Imagens sem planta', qtd: contar(semPlanta) });
  return new Promise((resolver) => {
    const fundo = document.createElement('div');
    fundo.className = 'dlg-app-fundo';
    fundo.innerHTML = `<div class="dlg-app" role="dialog" aria-modal="true" aria-labelledby="tituloEscolhaPlantas">
      <p class="dlg-app-titulo" id="tituloEscolhaPlantas">O que você quer apresentar?</p>
      <div class="escolha-plantas">${opcoes.map((o) => `<label><input type="checkbox" value="${escapeHtml(o.id)}" checked><span>${escapeHtml(o.nome)}</span><small>${o.qtd}</small></label>`).join('')}</div>
      <div class="dlg-app-botoes"><button type="button" class="btn" data-acao="nao">Cancelar</button><button type="button" class="btn btn-accent" data-acao="sim">Apresentar</button></div></div>`;
    const marcadas = () => [...fundo.querySelectorAll('input:checked')].map((c) => c.value);
    const sim = fundo.querySelector('[data-acao="sim"]');
    const sair = (valor) => { document.removeEventListener('keydown', tecla, true); fundo.remove(); resolver(valor); };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sair(null); } };
    fundo.addEventListener('change', () => { sim.disabled = !marcadas().length; });
    fundo.addEventListener('click', (e) => { const acao = e.target.dataset && e.target.dataset.acao; if (e.target === fundo || acao === 'nao') sair(null); else if (acao === 'sim') sair(marcadas()); });
    document.addEventListener('keydown', tecla, true);
    document.body.appendChild(fundo);
    sim.focus();
  });
}
// Os links das imagens vencem em 1 hora e a reunião pode passar disso: pede a galeria de novo e troca os endereços (também na galeria que está
// por baixo da lousa). No modo escritório essa leitura não conta como visita do cliente.
async function renovarLinksDasImagens() {
  const nova = await chamarAPI(`/api/cliente/${LINK_TOKEN}/galeria`);
  const mapa = {};
  [['planta_', 'plantas'], ['foto_', 'fotos']].forEach(([prefixo, lista]) => {
    (nova[lista] || []).forEach((n) => {
      mapa[prefixo + n.id] = n.url;
      const aberta = (estado.galeria[lista] || []).find((x) => x.id === n.id);
      if (aberta) aberta.url = n.url;
    });
  });
  (nova.categorias || []).forEach((n) => { // as capas dos ambientes
    if (!n.moodUrl) return;
    mapa['mood_' + n.id] = n.moodUrl;
    (estado.categoriasOrdenadas || []).concat(estado.galeria.categorias || []).filter((c) => c.id === n.id).forEach((c) => { c.moodUrl = n.moodUrl; });
  });
  if (logoDaCapa(nova)) mapa.logo = logoDaCapa(nova);
  return mapa;
}
async function apresentarProjetoCriativo() {
  if (!window.Apresentar || !estado.galeria) return;
  let escolha;
  const plantas = estado.galeria.plantas || [];
  if (plantas.length > 1) { escolha = await escolherPlantas(plantas); if (!escolha) return; }
  window.Apresentar.abrir({ projeto: estado.galeria.nomeProjeto, apresentado: 'Projeto criativo (planta e imagens)', itens: itensDoProjetoCriativo(escolha), logoUrl: logoDoEscritorio(estado.galeria), link: LINK_TOKEN, token: () => estado.tokenClienteAtual, renovarLinks: renovarLinksDasImagens });
}
document.querySelectorAll('.btn-pdf-observacoes').forEach((b) => b.addEventListener('click', () => {
  const g = estado.galeria;
  if (!g || !window.ObservacoesPdf) return;
  window.ObservacoesPdf.abrir({ galeria: g, nomeProjeto: g.nomeProjeto, nomeEscritorio: g.nomeEscritorio, avisarVazio: () => window.avisar('Nenhuma observação\n\nO cliente ainda não comentou nenhuma imagem.') });
}));
['btnApresentarGaleria', 'btnApresentarPlanta'].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener('click', apresentarProjetoCriativo); });

// ---------- Modo escritório: a pasta foi aberta pelo dashboard (só leitura; o servidor também recusa aprovar/comentar) ----------
function aplicarModoEscritorio(galeria) {
  const ativo = !!(galeria && galeria.modoEscritorio);
  document.body.classList.toggle('modo-escritorio', ativo);
  $('faixaEscritorio').hidden = !ativo;
  if (!ativo) return;
  const comoCliente = VER_COMO_CLIENTE && !!galeria.comoCliente;
  document.body.classList.toggle('como-cliente', comoCliente);
  $('rotFaixaLongo').textContent = comoCliente ? 'VENDO COMO O CLIENTE' : 'VOCÊ ESTÁ NO DASHBOARD';
  $('rotFaixaCurto').textContent = comoCliente ? 'COMO CLIENTE' : 'DASHBOARD';
  const trocarVisao = $('linkVerComoCliente');
  trocarVisao.textContent = comoCliente ? 'Voltar a ver tudo' : 'Ver como o cliente';
  trocarVisao.href = '/?g=' + encodeURIComponent(LINK_TOKEN) + '&e=1' + (comoCliente ? '' : '&vc=1');
  trocarVisao.hidden = !TOKEN_ESCRITORIO;
  let conta = null; try { conta = localStorage.getItem('renderia_dash_conta'); } catch (e) { conta = null; }
  $('linkVoltarDashboard').style.display = conta ? '' : 'none';
  if (conta) $('linkVoltarDashboard').href = '/dashboard?c=' + encodeURIComponent(conta);
  // Fotos, Acompanhamento, Obra e Notas: botões menores embaixo (paginas-projeto.js). Na tela do projeto quem os coloca é o hub.js.
  if (window.PaginasDoProjeto) window.PaginasDoProjeto.colocarAtalhos($('wrapGaleria'), galeria);
}

// ---------- Home: grade de categorias ----------
// A contagem do ambiente é de TODAS as imagens dele, inclusive a que serve de capa (ela aparece de novo, aprovável, logo depois da capa).
function contarImagens(cat) { return cat.fotos.length; } // a foto usada como capa também é uma imagem do ambiente (aparece e se aprova logo depois da capa): entra na conta

function mostrarGaleria(galeria) {
  estado.galeria = galeria;
  estado.semLogin = !!galeria.semLogin;
  aplicarModoEscritorio(galeria);
  document.body.classList.toggle('visual-novo', !!galeria.novoVisual); // servidor antigo não manda = visual de sempre
  if (window.TemaProjeto) window.TemaProjeto.aplicarCores(galeria.coresEscritorio, galeria.temaProjeto); // tema do projeto; sem ele, o destaque da conta
  else if (window.TemaCores) window.TemaCores.aplicar(galeria.coresEscritorio);
  $('btnIrParaPlanta').style.display = (window.PlantaCliente && window.PlantaCliente.temPlantaUtil(galeria)) ? 'flex' : 'none';
  $('telaLogin').style.display = 'none';
  $('telaGaleria').style.display = 'block';
  $('nomeProjetoGaleria').textContent = galeria.nomeProjeto;
  document.title = `${galeria.nomeProjeto} — RENDERIA`;
  if (galeria.iconePersonalizado && galeria.iconePersonalizado.url) {
    $('imgLogoGaleria').src = galeria.iconePersonalizado.url;
  }

  const fotosValidas = galeria.fotos.filter((f) => !f.arquivada);
  const qtdAprovadas = fotosValidas.filter((f) => f.aprovada).length;
  if (fotosValidas.length) {
    $('barraProgressoCliente').style.display = 'block';
    $('preenchimentoProgressoCliente').style.width = `${Math.round((qtdAprovadas / fotosValidas.length) * 100)}%`;
    $('textoProgressoCliente').textContent = `${qtdAprovadas} de ${fotosValidas.length} fotos aprovadas`;
  }

  const categoriasReais = [...(galeria.categorias || [])].sort((a, b) => a.ordem - b.ordem);
  const semCategoria = fotosValidas.filter((f) => !f.categoriaId);

  estado.categoriasOrdenadas = categoriasReais.map((cat) => ({
    id: cat.id,
    nome: cat.nome,
    moodUrl: cat.moodUrl || null,
    fotos: fotosValidas.filter((f) => f.categoriaId === cat.id).sort((a, b) => a.ordem - b.ordem)
  }));
  if (semCategoria.length) {
    estado.categoriasOrdenadas.push({
      id: null,
      nome: 'Outras fotos',
      moodUrl: null,
      fotos: semCategoria.sort((a, b) => a.ordem - b.ordem)
    });
  }

  const wrap = $('wrapGaleria');
  if (!fotosValidas.length) {
    wrap.innerHTML = '<div class="vazio-galeria">Ainda não tem nenhuma foto por aqui. Volte em breve!</div>';
    return;
  }
  if (!estado.categoriasOrdenadas.length) {
    wrap.innerHTML = '<div class="vazio-galeria">As fotos ainda estão sendo organizadas. Volte em breve!</div>';
    return;
  }

  wrap.innerHTML = `<div class="grid-categorias">
    ${estado.categoriasOrdenadas.map((cat, idx) => `
      <div class="card-categoria ${cat.moodUrl ? 'tem-imagem' : ''}" data-categoria-indice="${idx}">
        ${cat.moodUrl ? `<img src="${cat.moodUrl}" loading="lazy">` : ''}
        <div class="nome-categoria-capa">
          ${escapeHtml(cat.nome)}
          <div class="contagem-categoria">${contarImagens(cat)} foto${contarImagens(cat) === 1 ? '' : 's'}</div>
        </div>
      </div>
    `).join('')}
  </div>`;

  wrap.querySelectorAll('[data-categoria-indice]').forEach((card) => {
    card.addEventListener('click', () => abrirCategoria(parseInt(card.dataset.categoriaIndice, 10)));
  });
}

// ---------- Abrir uma categoria (mood primeiro, se tiver, depois as fotos) ----------
function abrirCategoria(indiceCategoria, opcoes = {}) {
  const cat = estado.categoriasOrdenadas[indiceCategoria];
  if (!cat) return;
  estado.indiceCategoriaAtual = indiceCategoria;
  estado.fotosCategoriaAtual = cat.moodUrl
    ? [{ __ehMood: true, url: cat.moodUrl, nomeExibicao: cat.nome }, ...cat.fotos]
    : [...cat.fotos];
  if (!estado.fotosCategoriaAtual.length) return; // categoria vazia, sem mood -- não tem o que abrir
  estado.indiceAtual = (opcoes.indiceFoto !== undefined)
    ? Math.min(Math.max(opcoes.indiceFoto, 0), estado.fotosCategoriaAtual.length - 1)
    : (opcoes.noFim ? estado.fotosCategoriaAtual.length - 1 : 0);
  atualizarBotoesCantoVisualizador();
  // Só empurra uma entrada NOVA no histórico se ainda não estiver dentro
  // do visualizador -- trocar de categoria (avançar/voltar) não deveria
  // acumular uma entrada de histórico por transição, senão o botão
  // voltar do navegador precisaria de vários cliques só pra fechar.
  if (!(history.state && history.state.renderiaVisualizador)) {
    history.pushState({ renderiaVisualizador: true }, '');
  }
  $('visualizador').style.display = 'flex';
  renderizarFotoAtualNoVisualizador();
}

// ---------- Visualizador ----------
function pedirFechamentoVisualizador() {
  if (history.state && history.state.renderiaVisualizador) {
    history.back();
  } else {
    fecharVisualizadorDeVerdade();
  }
}

window.addEventListener('popstate', () => {
  if ($('visualizador').style.display === 'flex') fecharVisualizadorDeVerdade();
});

$('btnFecharVisualizador').addEventListener('click', pedirFechamentoVisualizador);
function fecharVisualizadorDeVerdade() {
  if (elementoFullscreenAtual()) sairFullscreen(); // senão a planta/galeria ficam "atrás" da tela cheia e não recebem cliques
  $('visualizador').style.display = 'none';
  $('visualizador').classList.remove('modo-imersivo');
  if (window.PlantaMini) window.PlantaMini.esconder();
  destruirPanoramaSeExistir();
  const acao = estado.acaoAposFecharVisualizador;
  estado.acaoAposFecharVisualizador = null;
  if (acao) acao();
  else if (window.PlantaCliente) window.PlantaCliente.atualizarPins(); // aprovou/comentou: o ícone muda de cor
}

// Botões discretos no canto inferior direito do visualizador: voltar pra
// planta e ir pra galeria. Só existem quando o projeto tem planta com ícones.
function atualizarBotoesCantoVisualizador() {
  const temPlanta = !!(window.PlantaCliente && estado.galeria && window.PlantaCliente.temPlantaUtil(estado.galeria));
  $('btnVisualizadorPlanta').style.display = temPlanta ? 'flex' : 'none';
  $('btnVisualizadorGaleria').style.display = temPlanta ? 'flex' : 'none';
}
$('btnVisualizadorPlanta').addEventListener('click', () => {
  const foto = estado.fotosCategoriaAtual[estado.indiceAtual];
  const plantaId = (foto && !foto.__ehMood) ? foto.plantaId : null;
  estado.acaoAposFecharVisualizador = () => window.PlantaCliente.abrir(plantaId); // abrir() já esconde a galeria
  pedirFechamentoVisualizador();
});
$('btnVisualizadorGaleria').addEventListener('click', () => {
  estado.acaoAposFecharVisualizador = () => { window.PlantaCliente.fechar(); mostrarTelaGaleriaDaPlanta(); };
  pedirFechamentoVisualizador();
});

$('btnAnteriorFoto').addEventListener('click', () => navegarVisualizador(-1));
$('btnProximaFoto').addEventListener('click', () => navegarVisualizador(1));
$('zonaCliqueAnterior').addEventListener('click', () => navegarVisualizador(-1));
$('zonaCliqueProxima').addEventListener('click', () => navegarVisualizador(1));
document.addEventListener('keydown', (e) => {
  if ($('visualizador').style.display !== 'flex') return;
  if (e.key === 'ArrowLeft') navegarVisualizador(-1);
  else if (e.key === 'ArrowRight') navegarVisualizador(1);
  else if (e.key === 'Escape') {
    if ($('visualizador').classList.contains('modo-imersivo')) $('visualizador').classList.remove('modo-imersivo');
    else pedirFechamentoVisualizador();
  }
});

function navegarVisualizador(delta) {
  const novoIndice = estado.indiceAtual + delta;
  if (novoIndice < 0) {
    // Chegou no início da categoria -- se tiver uma categoria anterior,
    // volta pra ela (caindo na ÚLTIMA foto dela, simétrico ao "avançar").
    const anteriorIndice = estado.indiceCategoriaAtual - 1;
    if (anteriorIndice >= 0) abrirCategoria(anteriorIndice, { noFim: true });
    return;
  }
  if (novoIndice >= estado.fotosCategoriaAtual.length) { // chegou no fim: a seta da direita avança para a próxima categoria (se houver)
    if (delta > 0 && estado.indiceCategoriaAtual < estado.categoriasOrdenadas.length - 1) abrirCategoria(estado.indiceCategoriaAtual + 1);
    return;
  }
  estado.indiceAtual = novoIndice;
  renderizarFotoAtualNoVisualizador();
}

$('btnProximaCategoria').addEventListener('click', () => {
  const proximoIndice = estado.indiceCategoriaAtual + 1;
  if (proximoIndice >= estado.categoriasOrdenadas.length) { pedirFechamentoVisualizador(); return; }
  abrirCategoria(proximoIndice);
});

// Tela cheia de verdade (API nativa do navegador) -- funciona tanto pra
// foto comum quanto pro visualizador 360, já que fullscreena o container
// inteiro. O navegador já fecha sozinho com Esc, sem eu precisar tratar
// isso na mão.
// IMPORTANTE: o Safari do iPhone/iPad NÃO suporta essa API em elementos
// comuns (só em <video>) -- por isso, quando ela não existe, cai num
// modo "imersivo" via CSS: esconde a barra de cima e o painel de baixo,
// deixando a imagem ocupar a tela inteira do jeito que dá.
function elementoFullscreenAtual() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}
function pedirFullscreen(el) {
  const fn = el.requestFullscreen || el.webkitRequestFullscreen;
  if (fn) return fn.call(el);
  return null;
}
function sairFullscreen() {
  const fn = document.exitFullscreen || document.webkitExitFullscreen;
  if (fn) return fn.call(document);
  return null;
}
function suportaFullscreenAPI() {
  const el = document.documentElement;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}

$('btnTelaCheiaVisualizador').addEventListener('click', () => {
  const area = $('areaImagemVisualizador');
  if (suportaFullscreenAPI()) {
    if (elementoFullscreenAtual()) sairFullscreen();
    else pedirFullscreen(area);
  } else {
    // Plano B pra quem não tem a API (iOS Safari, principalmente).
    $('visualizador').classList.toggle('modo-imersivo');
  }
});
['fullscreenchange', 'webkitfullscreenchange'].forEach((evento) => {
  document.addEventListener(evento, () => {
    $('areaImagemVisualizador').classList.toggle('em-tela-cheia', !!elementoFullscreenAtual());
  });
});

function destruirPanoramaSeExistir() {
  if (estado.visualizadorPanorama) {
    estado.visualizadorPanorama.destroy();
    estado.visualizadorPanorama = null;
  }
}

function renderizarFotoAtualNoVisualizador() {
  const foto = estado.fotosCategoriaAtual[estado.indiceAtual];
  const categoriaAtual = estado.categoriasOrdenadas[estado.indiceCategoriaAtual];
  $('categoriaAtualVisualizador').textContent = categoriaAtual ? categoriaAtual.nome : '';
  $('nomeFotoVisualizador').textContent = foto.__ehMood ? '' : (window.nomeParaCliente ? window.nomeParaCliente(foto) : foto.nomeExibicao);
  // No INÍCIO de uma categoria (e se houver uma antes) a seta da esquerda vira "categoria anterior": mesmo visual da próxima
  // categoria, espelhado, com o nome da categoria de trás logo abaixo. Na primeira imagem da primeira categoria fica desligada.
  const noInicioDaCategoria = estado.indiceAtual === 0;
  const temCategoriaAnterior = estado.indiceCategoriaAtual > 0;
  const vaiParaCategoriaAnterior = noInicioDaCategoria && temCategoriaAnterior;
  const setaVolta = $('btnAnteriorFoto');
  setaVolta.disabled = noInicioDaCategoria && !temCategoriaAnterior;
  setaVolta.classList.toggle('categoria-anterior', vaiParaCategoriaAnterior);
  const nomeAnterior = vaiParaCategoriaAnterior ? estado.categoriasOrdenadas[estado.indiceCategoriaAtual - 1].nome : '';
  $('rotuloCategoriaAnterior').textContent = nomeAnterior;
  setaVolta.title = vaiParaCategoriaAnterior ? `Categoria anterior: ${nomeAnterior}` : 'Imagem anterior';
  setaVolta.setAttribute('aria-label', setaVolta.title);

  const noUltimoItemDaCategoria = estado.indiceAtual === estado.fotosCategoriaAtual.length - 1;
  const temProximaCategoria = estado.indiceCategoriaAtual < estado.categoriasOrdenadas.length - 1;
  // No fim de uma categoria a seta da direita NÃO some: ela vira "próxima categoria" (cor de destaque, setas duplas e o nome
  // da categoria logo abaixo), no mesmo lugar onde a pessoa já clica para passar de imagem. Na última categoria ela some.
  const vaiParaOutraCategoria = noUltimoItemDaCategoria && temProximaCategoria;
  const seta = $('btnProximaFoto');
  seta.style.display = (!noUltimoItemDaCategoria || temProximaCategoria) ? 'flex' : 'none';
  seta.classList.toggle('proxima-categoria', vaiParaOutraCategoria);
  const nomeProxima = vaiParaOutraCategoria ? estado.categoriasOrdenadas[estado.indiceCategoriaAtual + 1].nome : '';
  $('rotuloProximaCategoria').textContent = nomeProxima;
  seta.title = vaiParaOutraCategoria ? `Próxima categoria: ${nomeProxima}` : 'Próxima imagem';
  seta.setAttribute('aria-label', seta.title);
  $('btnProximaCategoria').style.display = 'none'; // o botão antigo (embaixo, sobre a imagem) não é mais usado

  // O "mood" é só uma capa -- não tem comentário/aprovação, é a mesma
  // ideia de uma capa de revista, não uma entrega de verdade.
  $('painelInferiorVisualizador').style.display = foto.__ehMood ? 'none' : 'flex';

  desativarModoDesenho();
  $('btnAlternarDesenho').style.display = (foto.tipo === '360' || foto.__ehMood) ? 'none' : 'flex';

  destruirPanoramaSeExistir();
  if (foto.tipo === '360') {
    $('imgFotoVisualizador').style.display = 'none';
    $('painelPanoramaCliente').style.display = 'block';
    estado.visualizadorPanorama = window.pannellum.viewer('painelPanoramaCliente', {
      type: 'equirectangular',
      panorama: foto.url,
      autoLoad: true,
      // Zoom do 360: abre já "afastado" (120°, dá pra ver a cena quase toda), deixa afastar até 140° e
      // aproximar até 30° -- o cliente aproxima/afasta com a roda do mouse (ou pinça no celular).
      hfov: 120,
      minHfov: 30,
      maxHfov: 140,
      mouseZoom: true,
      showZoomCtrl: true,
      showFullscreenCtrl: false,
      compass: false
    });
    posicionarMarcaDagua(foto);
    ajustarLarguraPainelInferior(foto);
    if (window.AnotacoesFoto) window.AnotacoesFoto.mostrar(foto, estado.visualizadorPanorama); // pontos do arquiteto flutuando na cena (yaw/pitch)
  } else {
    $('painelPanoramaCliente').style.display = 'none';
    const img = $('imgFotoVisualizador');
    // Esconde a imagem ATUAL antes de trocar o src -- sem isso, o
    // navegador continua mostrando a imagem ANTERIOR (a capa, por
    // exemplo) até a nova terminar de carregar, dando aquele "flash".
    img.style.visibility = 'hidden';
    img.style.display = 'block';
    img.onload = () => { img.style.visibility = 'visible'; posicionarMarcaDagua(foto); ajustarLarguraPainelInferior(foto); if (window.AnotacoesFoto) window.AnotacoesFoto.mostrar(foto); };
    img.src = foto.url;
  }
  if (window.AnotacoesFoto && foto.tipo !== '360') window.AnotacoesFoto.mostrar(foto.__ehMood ? foto : null); // capa: sem pinos; foto fixa: limpa os da anterior (os dela entram quando a imagem carrega)

  // CAPA do ambiente: a foto vira capa (escurecida, preenchendo a tela) com o nome grande por cima; nas outras imagens volta ao normal.
  const capa = $('capaAmbienteVisualizador');
  $('imgFotoVisualizador').classList.toggle('capa-escura', !!foto.__ehMood);
  capa.style.display = foto.__ehMood ? 'flex' : 'none';
  if (foto.__ehMood && categoriaAtual) {
    $('capaAmbienteNome').textContent = categoriaAtual.nome;
    const n = contarImagens(categoriaAtual);
    $('capaAmbienteContagem').textContent = n ? `${n} ${n === 1 ? 'imagem' : 'imagens'}` : '';
  }

  // Revisões: selo "REV.02" ao lado do nome e o botão que mostra as versões.
  const temVersao = !foto.__ehMood && (foto.versoes || []).length > 0;
  if (temVersao) {
    const selo = document.createElement('span');
    selo.className = 'selo-revisao';
    selo.textContent = window.RevisoesFoto.rotulo(foto.revisao);
    $('nomeFotoVisualizador').appendChild(selo);
  }
  $('btnCompararVersao').style.display = temVersao ? '' : 'none';

  $('modalHistoricoComentarios').classList.add('hidden');
  if (!foto.__ehMood) renderizarAprovacaoEComentarios(foto);
  if (window.PlantaMini) window.PlantaMini.atualizar(foto); // miniatura da planta (some se a imagem não tem ícone)
}

// Marca d'água personalizada do arquiteto -- fica no canto superior
// esquerdo, sempre relativa ao TAMANHO REAL da imagem (não do container),
// pra funcionar igual em foto quadrada, retangular, vertical ou 360.
// pointer-events:none no CSS garante que ela nunca atrapalha o desenho
// do pincel por cima.
// Os botões e o campo de comentário têm a MESMA largura da imagem mostrada (no 360 e nas capas, a largura toda).
function ajustarLarguraPainelInferior(foto) {
  const painel = $('painelInferiorVisualizador');
  if (!foto || foto.tipo === '360' || foto.__ehMood) { painel.style.removeProperty('--larg-img'); return; }
  const area = $('areaImagemVisualizador');
  const r = retanguloImagemRenderizada($('imgFotoVisualizador'), area);
  const minimo = Math.min(800, area.clientWidth); // foto vertical estreita: a barra não encolhe junto, pra aprovar + alterar + comentário caberem numa linha só
  painel.style.setProperty('--larg-img', Math.round(Math.max(r.width, minimo)) + 'px');
}

function posicionarMarcaDagua(foto) {
  const marca = estado.galeria ? estado.galeria.marcaDagua : null;
  const img = $('imgMarcaDagua');
  if (!marca || !marca.ativa || !marca.url || foto.__ehMood) {
    img.style.display = 'none';
    return;
  }
  const area = $('areaImagemVisualizador');
  // No 360, o visualizador ocupa o container inteiro (não respeita
  // object-fit) -- pras fotos comuns, usa o retângulo real da imagem.
  const retangulo = foto.tipo === '360'
    ? { left: 0, top: 0, width: area.clientWidth, height: area.clientHeight }
    : retanguloImagemRenderizada($('imgFotoVisualizador'), area);

  const escala = (marca.escala || 100) / 100;
  const larguraMarca = retangulo.width * 0.16 * escala; // 16% da largura da imagem = referência do "100%"
  const margem = retangulo.width * 0.025;

  img.src = marca.url;
  img.style.display = 'block';
  img.style.opacity = (marca.transparencia || 100) / 100;
  img.style.width = `${larguraMarca}px`;
  img.style.height = 'auto';
  img.style.left = `${retangulo.left + margem}px`;
  img.style.top = `${retangulo.top + margem}px`;
}
window.addEventListener('resize', () => {
  const fotoAtual = estado.fotosCategoriaAtual[estado.indiceAtual];
  if (fotoAtual && $('visualizador').style.display === 'flex') { posicionarMarcaDagua(fotoAtual); ajustarLarguraPainelInferior(fotoAtual); }
});

function renderizarAprovacaoEComentarios(foto) {
  $('btnAprovarFoto').classList.toggle('aprovada', !!foto.aprovada);
  $('textoBtnAprovar').textContent = foto.aprovada ? 'Aprovada!' : 'Aprovar essa imagem';

  if (foto.comentarios.length) {
    $('btnVerHistorico').style.display = 'inline-block';
    $('qtdHistoricoComentarios').textContent = foto.comentarios.length;
  } else {
    $('btnVerHistorico').style.display = 'none';
  }
  montarListaComentarios(foto);
  $('inputComentario').value = '';
  if (window.PlantaMini) window.PlantaMini.atualizar(foto); // a cor do ícone acompanha aprovar/comentar
}

function montarListaComentarios(foto) {
  const lista = $('listaComentariosFoto');
  if (!foto.comentarios.length) {
    lista.innerHTML = '<div class="comentario-item">Nenhuma anotação ainda.</div>';
  } else {
    const podeMudar = !(estado.galeria && estado.galeria.modoEscritorio);
    lista.innerHTML = foto.comentarios.map((c) => `
      <div class="comentario-item">
        <span class="comentario-revisao">${quandoObs(c.criadoEm)}${c.editadoEm ? ` · editada em ${quandoObs(c.editadoEm)}` : ''}${podeMudar ? `<button type="button" class="hub-doc-apagar" data-obs="editar" data-com="${c.id}">Editar</button><button type="button" class="hub-doc-apagar" data-obs="apagar" data-com="${c.id}">Apagar</button>` : ''}</span>
        ${foto.revisao > 1 ? `<span class="comentario-revisao">Sobre a ${window.RevisoesFoto.rotulo(c.revisao)}</span>` : ''}
        ${c.desenhoUrl ? `<img src="${c.desenhoUrl}" class="miniatura-desenho-comentario">` : ''}
        ${c.texto ? window.TextoComLinks.htmlSite(c.texto) : (c.desenhoUrl ? '(alteração desenhada na imagem)' : '')}
      </div>
    `).join('');
  }
}

const quandoObs = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); };
$('listaComentariosFoto').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-obs]');
  const foto = estado.fotosCategoriaAtual[estado.indiceAtual];
  const c = b && foto && foto.comentarios.find((x) => x.id === b.dataset.com);
  if (!c) return;
  const endereco = `/api/cliente/${LINK_TOKEN}/fotos/${foto.id}/comentarios/${c.id}`;
  try {
    if (b.dataset.obs === 'apagar') {
      if (!await confirmar('Apagar esta observação?\n\nEla some para você e para o escritório.', { sim: 'Apagar', perigo: true })) return;
      await chamarAPI(endereco, { method: 'DELETE' });
      foto.comentarios.splice(foto.comentarios.indexOf(c), 1);
    } else {
      const texto = await perguntar('Editar a observação', c.texto || '', { linhas: true, sim: 'Salvar' });
      if (texto === null) return;
      const r = await chamarAPI(endereco, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) });
      c.texto = r.comentario.texto; c.editadoEm = r.comentario.editadoEm;
    }
    renderizarAprovacaoEComentarios(foto);
  } catch (err) { avisar('Não consegui salvar\n\n' + err.message); }
});

$('btnCompararVersao').addEventListener('click', () => window.RevisoesFoto.abrir(estado.fotosCategoriaAtual[estado.indiceAtual]));
$('btnVerHistorico').addEventListener('click', () => $('modalHistoricoComentarios').classList.remove('hidden'));
$('btnFecharHistorico').addEventListener('click', () => $('modalHistoricoComentarios').classList.add('hidden'));

function atualizarProgressoGlobal() {
  const fotosValidas = estado.galeria.fotos.filter((f) => !f.arquivada);
  const qtdAprovadas = fotosValidas.filter((f) => f.aprovada).length;
  if (fotosValidas.length) {
    $('preenchimentoProgressoCliente').style.width = `${Math.round((qtdAprovadas / fotosValidas.length) * 100)}%`;
    $('textoProgressoCliente').textContent = `${qtdAprovadas} de ${fotosValidas.length} fotos aprovadas`;
  }
}

$('btnAprovarFoto').addEventListener('click', async () => {
  const foto = estado.fotosCategoriaAtual[estado.indiceAtual];
  const novoValor = !foto.aprovada;
  try {
    await chamarAPI(`/api/cliente/${LINK_TOKEN}/fotos/${foto.id}/aprovar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aprovada: novoValor })
    });
    foto.aprovada = novoValor;
    const fotoGlobal = estado.galeria.fotos.find((f) => f.id === foto.id);
    if (fotoGlobal) fotoGlobal.aprovada = novoValor;
    renderizarAprovacaoEComentarios(foto);
    atualizarProgressoGlobal();
  } catch (e) {
    avisar('Não consegui salvar\n\n' + e.message);
  }
});

$('btnEnviarComentario').addEventListener('click', enviarComentario);
$('inputComentario').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarComentario(); }
});

async function enviarComentario() {
  const texto = $('inputComentario').value.trim();
  if (!texto && !estado.temTraco) return;
  const foto = estado.fotosCategoriaAtual[estado.indiceAtual];
  try {
    const corpo = { texto: texto || null };
    if (estado.temTraco) corpo.desenhoDataUrl = $('canvasDesenho').toDataURL('image/png');
    await chamarAPI(`/api/cliente/${LINK_TOKEN}/fotos/${foto.id}/comentar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo)
    });
    foto.comentarios.push({ texto, criadoEm: new Date().toISOString(), revisao: foto.revisao || 1 });
    renderizarAprovacaoEComentarios(foto);
    desativarModoDesenho();
  } catch (e) {
    avisar('Não consegui enviar o comentário\n\n' + e.message);
  }
}

// ---------- Caneta de desenho (solicitar alteração) ----------
const ctxDesenho = $('canvasDesenho').getContext('2d');
estado.desenhoAtivo = false;
estado.corCanetaAtual = '#1a1a1a';
estado.temTraco = false;

function ajustarTamanhoCanvas() {
  const area = $('areaImagemVisualizador');
  const img = $('imgFotoVisualizador');
  const canvas = $('canvasDesenho');
  const rect = retanguloImagemRenderizada(img, area);
  // Posiciona o canvas EXATAMENTE em cima da imagem (não do container
  // inteiro) -- com object-fit:contain, a imagem pode não preencher todo
  // o espaço (sobra uma margem dos dois lados ou em cima/embaixo).
  canvas.style.left = rect.left + 'px';
  canvas.style.top = rect.top + 'px';
  canvas.style.width = rect.width + 'px';
  canvas.style.height = rect.height + 'px';
  // A RESOLUÇÃO interna do canvas usa o tamanho de verdade da imagem
  // original (não o tamanho na tela) -- assim o desenho exportado sempre
  // bate certinho com a foto, não importa o tamanho da janela de quem
  // desenhou. Isso corrige o bug de "a marcação aparece no lugar errado".
  canvas.width = img.naturalWidth || rect.width;
  canvas.height = img.naturalHeight || rect.height;
}

// Calcula onde a imagem REALMENTE aparece dentro do container (com
// object-fit:contain, geralmente sobra uma margem de um dos lados).
function retanguloImagemRenderizada(img, container) {
  const cw = container.clientWidth, ch = container.clientHeight;
  const iw = img.naturalWidth || cw, ih = img.naturalHeight || ch;
  const escalaContainer = cw / ch;
  const escalaImagem = iw / ih;
  let largura, altura, offsetX, offsetY;
  if (escalaImagem > escalaContainer) {
    largura = cw;
    altura = cw / escalaImagem;
    offsetX = 0;
    offsetY = (ch - altura) / 2;
  } else {
    altura = ch;
    largura = ch * escalaImagem;
    offsetY = 0;
    offsetX = (cw - largura) / 2;
  }
  return { left: offsetX, top: offsetY, width: largura, height: altura };
}

$('btnAlternarDesenho').addEventListener('click', () => {
  if (estado.desenhoAtivo) desativarModoDesenho();
  else ativarModoDesenho();
});

function ativarModoDesenho() {
  estado.desenhoAtivo = true;
  ajustarTamanhoCanvas();
  $('canvasDesenho').classList.add('ativo');
  $('linhaCoresDesenho').style.display = 'flex';
  $('btnAlternarDesenho').classList.add('ativo');
  $('textoBtnDesenho').textContent = 'Cancelar alteração';
  $('zonaCliqueAnterior').classList.add('desativada');
  $('zonaCliqueProxima').classList.add('desativada');
}

function desativarModoDesenho() {
  estado.desenhoAtivo = false;
  estado.temTraco = false;
  $('canvasDesenho').classList.remove('ativo');
  $('linhaCoresDesenho').style.display = 'none';
  $('btnAlternarDesenho').classList.remove('ativo');
  $('textoBtnDesenho').textContent = 'Solicitar alteração';
  $('zonaCliqueAnterior').classList.remove('desativada');
  $('zonaCliqueProxima').classList.remove('desativada');
  ctxDesenho.clearRect(0, 0, $('canvasDesenho').width, $('canvasDesenho').height);
}

document.querySelectorAll('.cor-caneta').forEach((botao) => {
  botao.addEventListener('click', () => {
    document.querySelectorAll('.cor-caneta').forEach((b) => b.classList.remove('ativa'));
    botao.classList.add('ativa');
    estado.corCanetaAtual = botao.dataset.cor;
  });
});

$('btnLimparDesenho').addEventListener('click', () => {
  estado.temTraco = false;
  ctxDesenho.clearRect(0, 0, $('canvasDesenho').width, $('canvasDesenho').height);
});

let desenhando = false;
function posicaoNoCanvas(e) {
  const canvas = $('canvasDesenho');
  const rect = canvas.getBoundingClientRect();
  // O canvas é exibido num tamanho (rect.width/height, em pixels de
  // tela) mas sua resolução INTERNA agora é a da imagem original, que
  // costuma ser bem maior -- por isso a conversão de escala aqui.
  const escalaX = canvas.width / rect.width;
  const escalaY = canvas.height / rect.height;
  return { x: (e.clientX - rect.left) * escalaX, y: (e.clientY - rect.top) * escalaY, escalaMedia: (escalaX + escalaY) / 2 };
}
$('canvasDesenho').addEventListener('pointerdown', (e) => {
  if (!estado.desenhoAtivo) return;
  desenhando = true;
  estado.temTraco = true;
  const p = posicaoNoCanvas(e);
  ctxDesenho.beginPath();
  ctxDesenho.moveTo(p.x, p.y);
  $('canvasDesenho').setPointerCapture(e.pointerId);
});
$('canvasDesenho').addEventListener('pointermove', (e) => {
  if (!desenhando) return;
  const p = posicaoNoCanvas(e);
  ctxDesenho.lineTo(p.x, p.y);
  ctxDesenho.strokeStyle = estado.corCanetaAtual;
  // Espessura do traço também escalada -- senão, numa imagem de alta
  // resolução, o traço fica finíssimo (quase invisível) na hora de olhar.
  ctxDesenho.lineWidth = 4 * p.escalaMedia;
  ctxDesenho.lineCap = 'round';
  ctxDesenho.lineJoin = 'round';
  ctxDesenho.stroke();
});
$('canvasDesenho').addEventListener('pointerup', () => { desenhando = false; });
$('canvasDesenho').addEventListener('pointerleave', () => { desenhando = false; });
window.addEventListener('resize', () => { if (estado.desenhoAtivo) ajustarTamanhoCanvas(); });

// ---------- Início ----------
// Busca o ícone personalizado (se o arquiteto tiver enviado um) ANTES
// mesmo do login -- pra tela de login já nascer com a marca certa, não
// só depois de autenticar.
async function aplicarIconePersonalizadoNaTelaDeLogin() {
  try {
    const resp = await fetch(`/api/cliente/${LINK_TOKEN}/info-publica`);
    if (!resp.ok) return;
    const info = await resp.json();
    document.body.classList.toggle('visual-novo', !!info.novoVisual); // tema claro/escuro só se o dono tem o recurso
    if (window.TemaProjeto) window.TemaProjeto.aplicarCores(info.cores, info.temaProjeto); // a tela de login já nasce com as cores do projeto
    else if (window.TemaCores) window.TemaCores.aplicar(info.cores);
    if (info.indisponivel) mostrarIndisponivel(info.aviso);
    if (info.iconeUrl) $('imgLogoLogin').src = info.iconeUrl;
    if (info.nomeProjeto) $('tituloLogin').textContent = `Galeria de ${info.nomeProjeto}`;
    return info;
  } catch (e) { /* sem internet ou link inválido -- mantém a marca padrão RENDERIA */ }
  return null;
}

// Login desligado pelo escritório: o link abre direto, sem usuário nem senha (quem decide e confere é o servidor).
async function entrarSemLogin() {
  estado.tokenClienteAtual = null;
  try { entrarNoProjeto(await chamarAPI(`/api/cliente/${LINK_TOKEN}/galeria`)); }
  catch (e) { if (e.indisponivel) mostrarIndisponivel(e.message); }
}

(async function iniciarEntrada() {
  const informacoes = aplicarIconePersonalizadoNaTelaDeLogin();
  const entrou = await tentarEntrarComTokenSalvo();
  if (!entrou) {
    const info = await informacoes;
    if (info && info.semLogin && !info.indisponivel) await entrarSemLogin();
  }
  if (window.fimDaEntrada) window.fimDaEntrada(); // só agora: se a tela de login ainda está lá, é porque precisa entrar
})();
