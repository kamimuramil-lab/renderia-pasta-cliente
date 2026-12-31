// server.js -- Servidor da Pasta do Cliente
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const galeria = require('./lib/galeria');
const hubLib = require('./lib/hub');
const ocultos = require('./lib/ocultos');
const recursosDonoLib = require('./lib/recursos-dono');
const vencimento = require('./lib/vencimento');
const driveLib = require('./lib/drive-arquivo');
const reunioesLib = require('./lib/reunioes');
const orcLib = require('./lib/orcamentos');
const memLib = require('./lib/memorial');
const trazerLib = require('./lib/trazer');
const dashLib = require('./lib/dashboard');
const arquivadosLib = require('./lib/arquivados');
const pedidosLib = require('./lib/pedidos-post');
const postsNuvem = require('./lib/posts-nuvem');
const enviosLib = require('./lib/envios-obra');
const acompLib = require('./lib/acompanhamento');
const obraLib = require('./lib/obra');
const DadosProjeto = require('./public/assets/js/dados-projeto.js');
const briefingLib = require('./lib/briefing');
const modelosContaLib = require('./lib/briefing-modelos-conta');
const notasLib = require('./lib/notas');
const notasMinhasLib = require('./lib/notas-minhas');
const notasFotos = require('./lib/notas-fotos');
const storage = require('./lib/storage');
const espacoLib = require('./lib/espaco');
const equipeLib = require('./lib/equipe');
const projetosLib = require('./lib/projetos');
const projetosAgenda = require('./lib/projetos-agenda');
const projetosFotos = require('./lib/projetos-fotos');
const projetosCopias = require('./lib/projetos-copias');
const projetosModelo = require('./lib/projetos-modelo');
const financeiroLib = require('./lib/financeiro');
const propostasLib = require('./lib/propostas');
const historicoLib = require('./lib/historico-financeiro');
const financeiroArquivo = require('./lib/financeiro-arquivo');
const programaLib = require('./lib/programa');
const backup = require('./lib/backup');
const atividades = require('./lib/atividades');

const app = express();
// O padrão do Express (100kb) é pequeno demais pro desenho de anotação
// em base64 -- ele agora é exportado na resolução REAL da foto original
// (pra bater certinho de posição), o que em fotos de resolução mais alta
// facilmente passa de 100kb. Erro que isso causava: "Erro ao falar com o
// servidor" só quando o comentário vinha COM desenho (texto sozinho é
// pequeno, nunca esbarrava nesse limite).
app.use(express.json({ limit: '15mb' }));

// --------------------------------------------------------------------
// LIMITADOR DE TENTATIVAS (correção A3, auditoria ago/2026) -- esse
// servidor não tinha NENHUM rate limiting antes, em rota nenhuma. Isso
// facilitava tentar muitos "projetoId" seguidos (pra achar um de outro
// arquiteto -- ver correção C1) ou forçar a senha do cliente final por
// tentativa e erro, sem nenhum atrito. Mesmo padrão simples já usado no
// licenca-servidor, aplicado aqui nas rotas mais sensíveis a isso.
// --------------------------------------------------------------------
const tentativasPorChave = new Map();
const JANELA_MS = 1 * 60 * 1000; // 1 minuto
const MAX_TENTATIVAS = 20;

function limiteExcedido(chave, maximo = MAX_TENTATIVAS) {
  const agora = Date.now();
  if (tentativasPorChave.size > 10000) tentativasPorChave.forEach((r, k) => { if (agora - r.desde > JANELA_MS) tentativasPorChave.delete(k); });
  const registro = tentativasPorChave.get(chave) || { tentativas: 0, desde: agora };
  if (agora - registro.desde > JANELA_MS) {
    registro.tentativas = 0;
    registro.desde = agora;
  }
  registro.tentativas++;
  tentativasPorChave.set(chave, registro);
  return registro.tentativas > maximo;
}

// Atrás do Render o req.ip é o do intermediário: um limite só por ele era dividido entre TODOS os usuários. Agora são dois:
// por aparelho (IP de quem pediu) dentro de cada endereço, e um teto por endereço. O teto existe porque o x-forwarded-for pode
// ser forjado por quem ataca: trocar de "IP" não passa dele. O endereço já leva o link do projeto (req.path).
function criarLimite(tetoDoEndereco) {
  return (req, res, next) => {
    const quem = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip;
    if (limiteExcedido(`${req.path}|${quem}`) || limiteExcedido(`${req.path}|todos`, tetoDoEndereco)) {
      return res.status(429).json({ erro: 'Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.' });
    }
    next();
  };
}
const limitarPorIP = criarLimite(60); // logins (um endereço por projeto)
const limitarCriacaoDeGaleria = criarLimite(600); // um endereço só, de todos os escritórios

// Precisa vir ANTES do express.static: é essa rota que preenche os
// marcadores de Open Graph (__OG_TITULO__ etc.) com o nome de cada
// projeto, pra quando o link é colado no WhatsApp aparecer uma prévia
// bonita em vez do link cru. Apps como WhatsApp não rodam JavaScript
// pra montar essa prévia -- por isso isso precisa estar pronto no HTML
// que o servidor manda, não pode ser montado só depois, no navegador.
const fs = require('fs');
const CAMINHO_INDEX_HTML = path.join(__dirname, 'public', 'index.html');
const INDEX_HTML_BRUTO = fs.readFileSync(CAMINHO_INDEX_HTML, 'utf8');
// Em produção o HTML é lido uma vez (a hospedagem reinicia a cada atualização). No modo de TESTE local
// relê a cada pedido: antes, quem deixava o servidor de teste aberto recebia o HTML ANTIGO misturado com
// JS/CSS NOVOS (esses vêm do disco a cada pedido) -- e a página ficava quebrada até reiniciar o servidor.
const lerIndexHtml = () => (storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_INDEX_HTML, 'utf8') : INDEX_HTML_BRUTO);

// Coloca a data de modificação de cada JS/CSS na URL (assets/js/main.js?v=...): se o arquivo mudar, a URL
// muda, e o navegador nunca usa uma cópia velha junto com um HTML novo (nem o contrário).
function comVersaoNosAssets(html) {
  return html.replace(/(assets\/(?:js|css)\/[\w.-]+\.(?:js|css))(?=")/g, (m, caminho) => {
    try { return `${caminho}?v=${Math.round(fs.statSync(path.join(__dirname, 'public', caminho)).mtimeMs)}`; } catch (e) { return m; }
  });
}
// Ícone do ARQUITETO na prévia do link (WhatsApp etc.) e na aba do navegador: o que ele configurou em Configurações > "Ícone e logo da empresa".
// Antes a prévia usava um endereço ASSINADO de 1 h do armazenamento: depois disso o WhatsApp/navegador recebiam "negado" e o ícone sumia.
// Agora a página aponta pra /marca (endereço fixo, que serve o arquivo) e leva um trecho da chave do arquivo (?v=) pra a prévia trocar
// quando o arquiteto troca o ícone. Ordem: ícone do projeto > ícone da conta > logo da conta > logo do RENDERIA.
//   origem 'g' = pasta do cliente | 'o' = pasta de orçamentos | 'c' = dashboard (link da conta)
//   'p' = formulário de cadastro (pedido) | 'h' = cadastro para o contrato (ficha). `logo` = o logo vem antes do ícone (topo da página).
function chaveDaMarca(origem, token, logo) {
  if (typeof token !== 'string' || !token || token.length > 200) return null;
  const estado = galeria.lerEstado(CAMINHO_DADOS);
  if (origem === 'p' || origem === 'h') {
    const achado = propostasLib.acharPorToken(CAMINHO_DADOS, token, origem === 'p' ? 'pedido' : 'ficha');
    if (!achado) return null;
    const perfil = galeria.perfilDaLicenca(estado, achado.conta);
    return logo ? (perfil.marca.r2Key || perfil.icone.r2Key || null) : (perfil.icone.r2Key || perfil.marca.r2Key || null);
  }
  if (origem === 'c') {
    const licenca = dashLib.licencaDoLink(CAMINHO_DADOS, token);
    if (!licenca) return null;
    const perfil = galeria.perfilDaLicenca(estado, licenca);
    return perfil.icone.r2Key || perfil.marca.r2Key || null;
  }
  const g = origem === 'g' ? galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, token) : (origem === 'o' ? orcLib.buscarPorLinkToken(CAMINHO_DADOS, token) : null);
  if (!g) return null;
  const pers = galeria.resolverPersonalizacao(estado, g);
  if (!pers.iconeExibir) return null; // o arquiteto desligou "Exibir ícone" neste projeto: a prévia também não mostra
  return pers.iconeR2Key || pers.marcaR2Key || null;
}
function imagemDaPagina(req, origem, token) {
  const padrao = `${req.protocol}://${req.get('host')}/assets/img/logo.jpg`;
  try {
    const chave = chaveDaMarca(origem, token);
    if (!chave) return padrao;
    const v = require('crypto').createHash('sha1').update(chave).digest('hex').slice(0, 8);
    return `${req.protocol}://${req.get('host')}/marca?${origem}=${encodeURIComponent(token)}&v=${v}`;
  } catch (e) { return padrao; }
}
app.get('/marca', async (req, res) => {
  const origem = ['g', 'o', 'c', 'p', 'h'].find((k) => typeof req.query[k] === 'string');
  try {
    const chave = origem ? chaveDaMarca(origem, req.query[origem], req.query.l === '1') : null;
    if (!chave) return res.redirect(302, '/assets/img/logo.jpg');
    const bytes = await storage.lerArquivo(chave);
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(bytes);
  } catch (e) { res.redirect(302, '/assets/img/logo.jpg'); }
});

app.get('/', async (req, res) => {
  let tituloProjeto = null;
  const linkToken = req.query.g;
  if (linkToken) {
    try {
      const g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, linkToken);
      if (g) tituloProjeto = g.nomeProjeto;
    } catch (e) { /* se der erro na busca, só cai no título genérico abaixo */ }
  }
  const ogTitulo = tituloProjeto ? `${tituloProjeto} — Sua Galeria RENDERIA` : 'RENDERIA — Sua Galeria';
  const ogDescricao = 'Veja as fotos do seu projeto, aprove ou peça alterações.';
  const ogImagem = imagemDaPagina(req, 'g', linkToken);
  const html = comVersaoNosAssets(lerIndexHtml())
    .split('__OG_TITULO__').join(ogTitulo)
    .split('__OG_DESCRICAO__').join(ogDescricao)
    .split('__OG_IMAGEM__').join(ogImagem);
  res.send(html);
});

// Página da Pasta de Orçamentos (link próprio: /orcamentos?o=<token>). Mesmo esquema do index: prévia do WhatsApp preenchida
// no servidor e JS/CSS com versão na URL.
const CAMINHO_ORC_HTML = path.join(__dirname, 'public', 'orcamentos.html');
const ORC_HTML_BRUTO = fs.existsSync(CAMINHO_ORC_HTML) ? fs.readFileSync(CAMINHO_ORC_HTML, 'utf8') : '';
// A Pasta de Orçamentos só fica disponível pro cliente enquanto o DONO tem o recurso na licença (cópia em g.recursosAtivos).
async function orcamentosDisponiveis(linkToken) {
  const g = orcLib.buscarPorLinkToken(CAMINHO_DADOS, linkToken);
  if (!g || (await galeriaIndisponivel(g))) return null; // assinatura vencida: restrito
  return ((await recursosDoDono(g)).orcamentos === true) ? g : null;
}
// Link de orçamentos cuja pasta existe mas está INDISPONÍVEL por assinatura vencida (a página explica em vez de dizer "link não encontrado").
async function orcamentosVencidos(linkToken) {
  const g = orcLib.buscarPorLinkToken(CAMINHO_DADOS, linkToken);
  return !!(g && (await galeriaIndisponivel(g)));
}
const lerOrcHtml = () => (storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_ORC_HTML, 'utf8') : ORC_HTML_BRUTO);
app.get('/orcamentos', async (req, res) => {
  let nome = null;
  try { const g = await orcamentosDisponiveis(req.query.o); if (g) nome = g.nomeProjeto; } catch (e) { /* título genérico */ }
  const html = comVersaoNosAssets(lerOrcHtml())
    .split('__OG_TITULO__').join(nome ? `${nome} — Orçamentos` : 'Orçamentos do seu projeto')
    .split('__OG_DESCRICAO__').join('Veja os orçamentos do seu projeto, acompanhe o andamento e comente.')
    .split('__OG_IMAGEM__').join(imagemDaPagina(req, 'o', req.query.o));
  res.send(html);
});

// Dashboard online (/dashboard?c=<link da conta>): a página só mostra o login; os dados vêm por API depois da senha mestra.
const CAMINHO_DASH_HTML = path.join(__dirname, 'public', 'dashboard.html');
const DASH_HTML_BRUTO = fs.existsSync(CAMINHO_DASH_HTML) ? fs.readFileSync(CAMINHO_DASH_HTML, 'utf8') : '';
const lerDashHtml = () => (storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_DASH_HTML, 'utf8') : DASH_HTML_BRUTO);
app.get('/dashboard', (req, res) => {
  // título com o nome do escritório (se o arquiteto cadastrou), pra link compartilhado dizer de quem é
  let titulo = 'DASHBOARD de projetos';
  try {
    const licenca = typeof req.query.c === 'string' ? dashLib.licencaDoLink(CAMINHO_DADOS, req.query.c) : null;
    const nome = licenca ? galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), licenca).trim() : '';
    if (nome) titulo = `DASHBOARD — ${nome}`;
  } catch (e) { console.error("PREVIA DO FORMULARIO:", e.message); }
  const html = comVersaoNosAssets(lerDashHtml())
    .split('__OG_TITULO__').join(titulo)
    .split('__OG_DESCRICAO__').join('Acesso restrito.')
    .split('__OG_IMAGEM__').join(imagemDaPagina(req, 'c', req.query.c));
  res.send(html);
});

app.use(express.static(path.join(__dirname, 'public')));

// SÓ NO MODO DE TESTE (ARMAZENAMENTO_LOCAL_TESTE=1, nunca em produção): serve os
// arquivos gravados em disco local, pra página do cliente conseguir mostrar as
// imagens num navegador de verdade. Em produção (R2) esta rota nem é registrada.
if (storage.MODO_LOCAL) {
  app.get('/_local/*', (req, res) => {
    const relativo = decodeURIComponent(req.params[0] || '');
    const alvo = path.resolve(storage.PASTA_LOCAL, relativo);
    if (!alvo.startsWith(path.resolve(storage.PASTA_LOCAL) + path.sep) || !fs.existsSync(alvo)) return res.status(404).end();
    res.sendFile(alvo);
  });
  app.put('/_local/programa/:nome', (req, res) => { // no lugar do envio direto ao armazenamento
    const alvo = path.join(storage.PASTA_LOCAL, 'programa', path.basename(req.params.nome));
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    req.pipe(fs.createWriteStream(alvo)).on('finish', () => res.end()).on('error', () => res.status(500).end());
  });
}

const uploadBruto = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }); // 15MB de folga (a otimização no app já deixa isso bem menor)
// Todo envio do APP passa pela conferência do espaço na nuvem logo depois de receber o arquivo (ver lib/espaco.js; só bloqueia com TRAVA_ESPACO=1).
const upload = { single: (campo) => [uploadBruto.single(campo), exigirEspacoDoArquiteto] };

// --------------------------------------------------------------------
// ESPAÇO NA NUVEM (dez/2026). Limite (GB) por conta vem do servidor de licença; o uso é medido aqui (lib/espaco.js + índice do storage).
// --------------------------------------------------------------------
const limitesConhecidos = new Map(); // conta -> último limiteEspacoGB visto numa sessão do app (reserva pros links sem sessão)
async function limiteEspacoDaConta(conta) {
  try {
    const e = await recursosDono.obterEstado(conta, null, true);
    if (e && typeof e.limiteEspacoGB === 'number') return e.limiteEspacoGB;
  } catch (e) { /* usa a reserva */ }
  return limitesConhecidos.has(conta) ? limitesConhecidos.get(conta) : null;
}
// Fotos dos projetos também ocupam o espaço da conta. Lista ilegível não pode travar o envio dos outros.
function extrasDoEspaco(conta) {
  try { return { projetos: [...projetosFotos.chavesDaConta(CAMINHO_DADOS, conta), ...notasFotos.chavesDaConta(CAMINHO_DADOS, conta), ...financeiroLib.chavesDaConta(CAMINHO_DADOS, conta), ...propostasLib.chavesDaConta(CAMINHO_DADOS, conta)] }; } catch (e) { console.error(e.message); return {}; }
}
function conferirEspaco(conta, limiteGB, bytesNovos, opcoes) {
  espacoLib.conferirEnvio(galeria.lerEstado(CAMINHO_DADOS), conta, limiteGB, bytesNovos, storage.tamanhoDe, storage.situacaoDaMedicao(), { ...opcoes, extras: extrasDoEspaco(conta) });
}
function responderEspacoCheio(res, e) { return res.status(e.status || 403).json({ erro: e.message, espacoCheio: true }); }
function exigirEspacoDoArquiteto(req, res, next) {
  try { conferirEspaco(req.licencaUsuario, req.limiteEspacoGB, req.file ? req.file.size : 0); next(); }
  catch (e) { if (e instanceof espacoLib.ErroEspaco) return responderEspacoCheio(res, e); next(e); }
}
// Envios pelos links (engenheiro, celular, acompanhamento): a conta é a dona do projeto do link.
async function exigirEspacoDoDono(req, res, next) {
  try {
    const alvo = req.envioAlvo || req.acompAlvo || req.obraAlvo || {};
    if (!travaDoEspacoLigada() || !alvo.licencaUsuario) return next();
    conferirEspaco(alvo.licencaUsuario, await limiteEspacoDaConta(alvo.licencaUsuario), req.file ? req.file.size : 0, { doEngenheiro: true });
    next();
  } catch (e) { if (e instanceof espacoLib.ErroEspaco) return responderEspacoCheio(res, e); next(e); }
}
function travaDoEspacoLigada() { return espacoLib.travaLigada(); }
async function resumoDoEspaco(conta, limiteGB) {
  const limite = limiteGB === undefined ? await limiteEspacoDaConta(conta) : limiteGB;
  const estado = galeria.lerEstado(CAMINHO_DADOS);
  return { ...espacoLib.resumo(estado, conta, limite, storage.tamanhoDe, storage.situacaoDaMedicao(), extrasDoEspaco(conta)), projetos: espacoLib.pesoPorProjeto(estado, conta, storage.tamanhoDe) };
}
async function medirEspaco() {
  try { await storage.medirTudo(); } catch (e) { console.log('Não consegui medir o espaço na nuvem: ' + e.message); }
}
medirEspaco();
setInterval(medirEspaco, 6 * 60 * 60 * 1000).unref();

const PORTA = process.env.PORT || 3000;
const CAMINHO_DADOS = galeria.caminhoPadrao(__dirname);
const LICENCA_SERVIDOR_URL = process.env.LICENCA_SERVIDOR_URL || null;

// Recursos do DONO consultados AO VIVO no servidor de licença (cache curto): trocar o nível da conta vale pra todos os projetos, sem esperar o
// arquiteto abrir cada um. Só liga com URL da licença + segredo compartilhado (RENDERIA_SEGREDO_SERVIDORES, o MESMO nos dois servidores);
// sem eles, tudo segue como antes (cópia guardada na galeria). Se o servidor de licença cair, vale o último valor conhecido. Ver lib/recursos-dono.js.
const recursosDono = recursosDonoLib.criarResolvedor({
  urlLicenca: LICENCA_SERVIDOR_URL,
  segredo: process.env.RENDERIA_SEGREDO_SERVIDORES || null,
  ttlMs: Math.max(1, Number(process.env.RECURSOS_DONO_TTL_SEGUNDOS) || 60) * 1000,
  falhaMs: Math.max(1, Number(process.env.RECURSOS_DONO_FALHA_SEGUNDOS) || 15) * 1000,
  aoConfirmar: (usuario, recursos, ativa) => galeria.sincronizarRecursosDaConta(CAMINHO_DADOS, usuario, recursos, ativa),
  aviso: (m) => console.error('Aviso: ' + m)
});
// O que o DONO da galeria tem AGORA ({ paginaProjeto, orcamentos, memorial }); sem como confirmar, a cópia guardada na galeria.
async function recursosDoDono(g) {
  return (await recursosDono.obter(g && g.licencaUsuario, g && g.recursosAtivos)) || { paginaProjeto: false, orcamentos: false, memorial: false, obra: false };
}
// Assinatura VENCIDA = acesso restrito pro cliente final e pro dashboard (o arquiteto já é barrado no servidor de licença: a sessão dele deixa
// de valer). NADA é apagado: renovar a licença reabre tudo (em até ~1 min, pelo cache). Sem como confirmar (nada configurado), libera como sempre.
const MSG_PASTA_INDISPONIVEL = 'Esta pasta está temporariamente indisponível. Fale com o escritório responsável pelo seu projeto.';
async function galeriaIndisponivel(g) {
  if (!g) return false;
  const e = await recursosDono.obterEstado(g.licencaUsuario, g.recursosAtivos, g.contaAtiva);
  return e.ativa === false;
}
// Dashboard online da conta (só vale com a assinatura em dia E a Página do projeto). Sem como confirmar (nada configurado), libera como sempre foi.
// -> 'ok' | 'vencida' | 'sem-recurso'
async function situacaoDoDashboard(licencaConta) {
  const e = await recursosDono.obterEstado(licencaConta, null, true);
  if (e.ativa === false) return 'vencida';
  return (e.recursos === null || e.recursos.paginaProjeto === true) ? 'ok' : 'sem-recurso';
}

// Backup diário do arquivo de dados no R2 (60 dias) e limpeza do registro de atividades (180 dias).
backup.iniciarRotina(CAMINHO_DADOS);
atividades.limparAntigas(CAMINHO_DADOS);
setInterval(() => atividades.limparAntigas(CAMINHO_DADOS), 24 * 60 * 60 * 1000).unref();

// IP de quem chamou (o Render fica na frente: o primeiro do X-Forwarded-For). Só vai pro registro de atividades, e já pela metade.
const ipDaRequisicao = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '';
const registrarAtividade = (req, tipo, licenca, projetoId, detalhe) => atividades.registrar(CAMINHO_DADOS, { tipo, licenca, projetoId, detalhe, ip: ipDaRequisicao(req) });

// --------------------------------------------------------------------
// Middleware: confere a sessão do ARQUITETO direto no servidor de
// licenças (nunca duplicamos essa lógica aqui) -- e já aproveita pra
// pegar o limiteFotos, que vem na mesma resposta. Usa o endpoint
// "-servidor" (não o /api/verificar-sessao normal, usado pelo app) --
// esse aqui não checa vínculo de chave de API nem versão mínima do app,
// porque nenhum dos dois faz sentido pra uma chamada servidor-a-servidor.
// --------------------------------------------------------------------
async function exigirSessaoArquiteto(req, res, next) {
  try {
    const token = req.headers['x-sessao-token'];
    if (!token) return res.status(401).json({ erro: 'Sessão não informada.' });
    if (!LICENCA_SERVIDOR_URL) return res.status(503).json({ erro: 'LICENCA_SERVIDOR_URL não configurada neste servidor.' });

    const resposta = await fetch(`${LICENCA_SERVIDOR_URL}/api/verificar-sessao-servidor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.paraBackup ? { token, paraBackup: true } : { token })
    });
    const dados = await resposta.json();
    if (!dados.valida) return res.status(401).json({ erro: dados.motivo || 'Sessão inválida.' });

    req.licencaUsuario = dados.usuario;
    if (req.paraBackup) return next(); // só leitura do "Baixar tudo": não atualiza nada nas galerias
    // Recursos NOVOS da licença (o servidor de licença novo manda `recursos`; um servidor antigo não manda = nenhum recurso).
    // Também atualiza, na galeria do projeto, a cópia do que o dono tem (é ela que o lado do cliente consulta).
    req.recursos = (dados.recursos && typeof dados.recursos === 'object') ? dados.recursos : {};
    req.nivel = dados.nivel || '';
    const projetoDaChamada = (req.params && req.params.projetoId) || (req.body && req.body.projetoId);
    if (projetoDaChamada) { try { galeria.sincronizarRecursos(CAMINHO_DADOS, projetoDaChamada, req.licencaUsuario, req.recursos); } catch (e) { /* não derruba a chamada */ } }
    // Mudança do escritório num projeto antigo que o cliente ainda não abriu: a "foto base" das bolinhas nasce ANTES da mudança.
    if (projetoDaChamada && req.method !== 'GET') { try { galeria.garantirBaseAntesDeMudar(CAMINHO_DADOS, projetoDaChamada, req.licencaUsuario); } catch (e) { /* só as bolinhas */ } }
    req.limiteFotos = dados.limiteFotos;
    req.limiteEspacoGB = (typeof dados.limiteEspacoGB === 'number' && dados.limiteEspacoGB >= 0) ? dados.limiteEspacoGB : null; // servidor de licença antigo = desconhecido
    if (req.limiteEspacoGB !== null) limitesConhecidos.set(req.licencaUsuario, req.limiteEspacoGB);
    next();
  } catch (e) {
    res.status(500).json({ erro: 'Erro conferindo sessão: ' + e.message });
  }
}

// --------------------------------------------------------------------
// EQUIPE do escritório (dez/2026, lib/equipe.js). A sessão da licença diz QUAL escritório; x-pessoa-token diz quem está usando o
// computador e x-admin-token libera o que é só de admin (a própria lib recusa quem não pode).
// --------------------------------------------------------------------
const tokensDaEquipe = (req) => ({ pessoa: req.headers['x-pessoa-token'] || '', admin: req.headers['x-admin-token'] || '' });
function rotaEquipe(fazer) {
  return async (req, res) => {
    try { res.json({ ok: true, ...(await fazer(req, req.licencaUsuario, tokensDaEquipe(req))) }); }
    catch (e) {
      if (e instanceof equipeLib.ErroEquipe) return res.status(e.status).json({ erro: e.message, ...e.extra });
      console.error('Equipe:', e.message);
      res.status(500).json({ erro: 'Não consegui mexer na equipe agora.' });
    }
  };
}
async function equipeComFotos(conta, tokens) {
  const v = equipeLib.visao(CAMINHO_DADOS, conta, tokens);
  for (const p of v.pessoas) { p.foto = p.fotoR2Key ? await storage.urlTemporaria(p.fotoR2Key) : ''; delete p.fotoR2Key; }
  return v;
}
const apagarFotoDaEquipe = async (chave) => { if (chave) { try { await storage.excluirArquivo(chave); } catch (e) { console.error('Aviso: falhou excluir a foto da equipe:', e.message); } } };

app.get('/api/app/equipe', exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => equipeComFotos(conta, tk)));
app.post('/api/app/equipe/iniciar', limitarPorIP, exigirSessaoArquiteto, rotaEquipe((req, conta) => equipeLib.iniciar(CAMINHO_DADOS, conta, req.body || {})));
app.post('/api/app/equipe/entrar', limitarPorIP, exigirSessaoArquiteto, rotaEquipe((req, conta) => equipeLib.entrar(CAMINHO_DADOS, conta, req.body || {})));
app.post('/api/app/equipe/admin', limitarPorIP, exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => equipeLib.abrirAdmin(CAMINHO_DADOS, conta, tk, (req.body || {}).senha)));
app.post('/api/app/equipe/segredo', limitarPorIP, exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => { equipeLib.trocarSegredo(CAMINHO_DADOS, conta, tk, req.body || {}); return {}; }));
app.post('/api/app/equipe/pessoas', exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => ({ id: equipeLib.salvarPessoa(CAMINHO_DADOS, conta, tk, null, req.body || {}) })));
app.put('/api/app/equipe/pessoas/:pessoaId', exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => ({ id: equipeLib.salvarPessoa(CAMINHO_DADOS, conta, tk, req.params.pessoaId, req.body || {}) })));
app.delete('/api/app/equipe/pessoas/:pessoaId', exigirSessaoArquiteto, rotaEquipe(async (req, conta, tk) => {
  await apagarFotoDaEquipe(equipeLib.excluirPessoa(CAMINHO_DADOS, conta, tk, req.params.pessoaId));
  return {};
}));
app.post('/api/app/equipe/importar', exigirSessaoArquiteto, rotaEquipe((req, conta, tk) => ({ criadas: equipeLib.importarTags(CAMINHO_DADOS, conta, tk, (req.body || {}).nomes) })));
app.post('/api/app/equipe/pessoas/:pessoaId/foto', exigirSessaoArquiteto, upload.single('arquivo'), rotaEquipe(async (req, conta, tk) => {
  const b = req.file && req.file.buffer;
  const jpeg = b && b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (!jpeg || b.length > 600 * 1024) throw new equipeLib.ErroEquipe('Envie a foto em JPEG, com até 600 KB.');
  equipeLib.conferirPodeTrocarFoto(CAMINHO_DADOS, conta, tk, req.params.pessoaId);
  const chave = `equipes/${equipeLib.idConta(conta)}/foto-${crypto.randomUUID()}.jpg`;
  await storage.salvarArquivo(chave, b, 'image/jpeg');
  await apagarFotoDaEquipe(equipeLib.definirFoto(CAMINHO_DADOS, conta, req.params.pessoaId, chave));
  return {};
}));

// --------------------------------------------------------------------
// PROJETOS do RENDERIA 3.0 (lib/projetos.js). Por enquanto só para as contas escritas em PROJETOS_CONTAS (usuários da licença,
// separados por vírgula); sem a variável, ninguém. A sessão da licença diz o escritório, x-pessoa-token e x-admin-token dizem quem é.
// Endereço com ":id" de propósito (":projetoId" é o da Pasta do Cliente e o porteiro da licença mexeria na galeria).
// --------------------------------------------------------------------
const contasComProjetos = () => String(process.env.PROJETOS_CONTAS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
// 'sim' = usa; 'cadeado' = a parte já saiu e é do plano Black; 'nao' = ainda não saiu (o programa fica como sempre foi).
// PROJETOS_CONTAS com "*" = liberado para todo plano Black; as contas escritas pelo nome usam em qualquer plano. Quem tem o
// recurso "financeiro" (nível Financeiro da licença) usa sempre: as propostas e os contratos do Financeiro são ligados às Tarefas.
const recursoFinanceiro = (recursos) => !!(recursos && recursos.financeiro === true);
function acessoAosProjetos(req) {
  const contas = contasComProjetos();
  if (contas.includes(String(req.licencaUsuario).toLowerCase()) || recursoFinanceiro(req.recursos)) return 'sim';
  if (!contas.includes('*')) return 'nao';
  return req.nivel === 'completo' ? 'sim' : 'cadeado';
}
function soComProjetos(req, res, next) {
  if (acessoAosProjetos(req) === 'sim') return next();
  res.status(404).json({ erro: 'Os projetos ainda não estão ligados nesta conta.', semRecurso: 'projetos' });
}
const portasDeProjeto = [exigirSessaoArquiteto, soComProjetos];
// Projetos arquivados no programa: a marca vale para o escritório todo (dashboard, tarefas e notas). Cada conta só enxerga a própria lista.
app.post('/api/app/arquivados', exigirSessaoArquiteto, (req, res) => {
  try { res.json({ ok: true, arquivados: arquivadosLib.juntar(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).projetos) }); }
  catch (e) { console.error('Falha ao guardar os arquivados:', e.message); res.status(500).json({ erro: 'Não consegui guardar os projetos arquivados.' }); }
});
app.get('/api/app/projetos-acesso', exigirSessaoArquiteto, (req, res) => res.json({ ok: true, acesso: acessoAosProjetos(req) }));
// Endereço temporário de cada foto citada na resposta (só chaves da própria conta chegam a ser gravadas).
async function comEnderecos(conta, resposta) {
  const onde = resposta.projeto || resposta.modelo;
  if (!onde) return resposta;
  const urls = {};
  for (const k of projetosFotos.citadas(onde, equipeLib.idConta(conta), new Set())) urls[k] = await storage.urlTemporaria(k);
  return { ...resposta, urls };
}
function erroDeProjeto(res, e) {
  if (e instanceof projetosLib.ErroProjeto || e instanceof equipeLib.ErroEquipe) return res.status(e.status).json({ erro: e.message, ...e.extra });
  console.error('Projetos:', e.message);
  return res.status(500).json({ erro: 'Não consegui mexer no projeto agora.' });
}
const rotaProjeto = (fazer) => async (req, res) => {
  try { res.json(await comEnderecos(req.licencaUsuario, { ok: true, ...await fazer(req, [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)]) })); }
  catch (e) { erroDeProjeto(res, e); }
};
app.get('/api/app/projetos', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.listar(...base)));
app.get('/api/app/projetos-minhas', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.minhas(...base)));
// tarefa da própria pessoa, com ou sem projeto; `fotosDaNota` = chaves das fotos da nota que virou tarefa (cada uma vira outra, da tarefa)
app.post('/api/app/projetos-minhas', ...portasDeProjeto, rotaProjeto(async (req, base) => {
  const { fotosDaNota, ...dados } = req.body || {};
  projetosLib.quemEsta(...base); // antes de copiar arquivo
  const copiadas = [];
  let semFoto = 0;
  for (const k of notasFotos.daNota(fotosDaNota, req.licencaUsuario) || []) {
    const extensao = k.split('.').pop(), nova = projetosFotos.novaChave(req.licencaUsuario, extensao);
    try {
      await storage.salvarArquivo(nova, await storage.lerArquivo(k), projetosFotos.EXTENSOES[extensao]);
      projetosFotos.anotarEnvio(CAMINHO_DADOS, req.licencaUsuario, nova);
      copiadas.push(nova);
    } catch (e) { semFoto++; console.error('Foto da nota não foi para a tarefa:', e.message); }
  }
  return { ...projetosLib.criarMinha(...base, { ...dados, fotos: copiadas }), semFoto };
}));
app.post('/api/app/projetos-minhas/mover', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.moverMinha(...base, req.body || {})));
app.get('/api/app/projetos-avisos', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.sino(...base)));
app.post('/api/app/projetos-avisos/ler', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.lerDoSino(...base, (req.body || {}).ids)));
app.post('/api/app/projetos', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.criar(...base, req.body || {})));
// Google Agenda (lib/projetos-agenda.js). Ficam antes de "/api/app/projetos/:id", e dentro de /api/app/projetos: é o que leva a sessão no programa.
const base_ = (req) => [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)];
app.get('/api/app/projetos/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.daConta(...base_(req))));
app.post('/api/app/projetos/agenda/conectar', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.conectar(...base_(req))));
app.put('/api/app/projetos/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.escolher(...base_(req), (req.body || {}).agenda)));
app.delete('/api/app/projetos/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.desligar(...base_(req))));
app.get('/api/app/projetos/:id/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.doProjeto(...base_(req), req.params.id)));
app.post('/api/app/projetos/:id/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.lancar(...base_(req), req.params.id, String((req.body || {}).tarefa || ''))));
app.delete('/api/app/projetos/:id/agenda', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.tirar(...base_(req), req.params.id, String((req.body || {}).tarefa || ''))));
app.post('/api/app/projetos/:id/agenda/arquivado', ...portasDeProjeto, rotaProjeto((req) => projetosAgenda.arquivado(...base_(req), req.params.id)));
// Para onde o Google devolve a pessoa, no navegador dela. Não tem sessão: vale o código de uso único de 10 minutos.
const paginaDaAgenda = (res, status, miolo) => res.status(status).set('Cache-Control', 'no-store').type('html').send(`<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>RENDERIA e Google Agenda</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#12141a;color:#e8eaed;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:20px}main{max-width:440px;background:#1b1e26;border:1px solid #2e333d;border-radius:14px;padding:26px}h1{font-size:20px;margin:0 0 12px}p{margin:0 0 16px;color:#b9c0ca}b{color:#e8eaed}button{font:600 15px system-ui,sans-serif;background:#e8eaed;color:#12141a;border:0;border-radius:9px;padding:11px 20px;cursor:pointer}</style><main>${miolo}</main></html>`);
const escaparHtml_ = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const erroNaAgenda = (res, e) => {
  if (!(e instanceof projetosLib.ErroProjeto)) console.error('Agenda:', e.message);
  paginaDaAgenda(res, e.status || 500, `<h1>Não deu certo</h1><p>${escaparHtml_(e instanceof projetosLib.ErroProjeto ? e.message : 'Não consegui conectar agora. Volte ao RENDERIA e tente de novo.')}</p>`);
};
app.get('/agenda/google/retorno', async (req, res) => {
  try {
    const r = await projetosAgenda.voltouDoGoogle(req.query || {});
    paginaDaAgenda(res, 200, `<h1>Falta um clique</h1><p>As reuniões do RENDERIA do escritório <b>${escaparHtml_(r.escritorio)}</b> vão poder entrar no Google Agenda de <b>${escaparHtml_(r.email || 'sua conta')}</b>.</p><p>Só continue se foi você que clicou em "Conectar com o Google" agora.</p><form method="post" action="/agenda/google/retorno"><input type="hidden" name="confirmacao" value="${escaparHtml_(r.confirmacao)}"><button>Ligar a agenda</button></form>`);
  } catch (e) { erroNaAgenda(res, e); }
});
app.post('/agenda/google/retorno', express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
  try {
    const r = await projetosAgenda.confirmar(CAMINHO_DADOS, (req.body || {}).confirmacao);
    paginaDaAgenda(res, 200, `<h1>Pronto, agenda conectada</h1><p><b>${escaparHtml_(r.email)}</b></p><p>Pode fechar esta página e voltar ao RENDERIA para escolher em qual agenda as reuniões entram.</p>`);
  } catch (e) { erroNaAgenda(res, e); }
});
app.get('/api/app/projetos/lixeira', ...portasDeProjeto, rotaProjeto((req, base) => ({ projetos: projetosLib.lixeira(...base) })));
app.get('/api/app/projetos/:id', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.ver(...base, req.params.id, req.query.rev)));
app.post('/api/app/projetos/:id/mudancas', ...portasDeProjeto, rotaProjeto((req, base) => { const r = projetosLib.mudar(...base, req.params.id, req.body || {}); projetosAgenda.cutucar(CAMINHO_DADOS, req.licencaUsuario); return r; }));
app.get('/api/app/projetos/:id/historico', ...portasDeProjeto, rotaProjeto((req, base) => ({ historico: projetosLib.historico(...base, req.params.id) })));
app.delete('/api/app/projetos/:id', ...portasDeProjeto, rotaProjeto((req, base) => { projetosLib.excluir(...base, req.params.id, (req.body || {}).confirmacao); return {}; }));
// um projeto pronto que vem de outro lugar (o programa manda as fotos antes, por projetos-fotos)
app.post('/api/app/projetos/:id/importar', ...portasDeProjeto, rotaProjeto((req, base) => projetosLib.importar(...base, req.params.id, req.body || {})));
app.post('/api/app/projetos/:id/restaurar', ...portasDeProjeto, rotaProjeto((req, base) => { projetosLib.restaurar(...base, req.params.id); return {}; }));
// cópias de segurança de um projeto: os dias, o que havia em uma, e voltar para ela
app.get('/api/app/projetos/:id/copias', ...portasDeProjeto, rotaProjeto((req, base) => projetosCopias.listar(...base, req.params.id)));
app.get('/api/app/projetos/:id/copias/:qual', ...portasDeProjeto, rotaProjeto((req, base) => projetosCopias.ver(...base, req.params.id, req.params.qual)));
app.post('/api/app/projetos/:id/copias/:qual/voltar', ...portasDeProjeto, rotaProjeto((req, base) => projetosCopias.voltar(...base, req.params.id, req.params.qual)));
// `escritorio`: o nome cadastrado, para assinar as mensagens prontas (aniversário do cliente)
app.get('/api/app/projetos-modelo', ...portasDeProjeto, rotaProjeto((req, base) => ({ ...projetosModelo.ver(...base), escritorio: galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), req.licencaUsuario) })));
app.put('/api/app/projetos-modelo', ...portasDeProjeto, rotaProjeto((req, base) => projetosModelo.salvar(...base, req.body || {})));
app.put('/api/app/projetos-ajustes', ...portasDeProjeto, rotaProjeto((req, base) => projetosModelo.salvarAjustes(...base, req.body || {})));
// --------------------------------------------------------------------
// FINANCEIRO do escritório (lib/financeiro.js): contratos, comissões e o que pagar. Só quem tem o recurso "financeiro" na licença
// (nível Financeiro) ou está escrito em FINANCEIRO_CONTAS (usuários separados por vírgula). Além da sessão, a lib exige a senha de admin.
// --------------------------------------------------------------------
const contasComFinanceiro = () => String(process.env.FINANCEIRO_CONTAS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const temFinanceiro = (req) => contasComFinanceiro().includes(String(req.licencaUsuario).toLowerCase()) || recursoFinanceiro(req.recursos);
// O mesmo, sem a sessão do escritório (link do cliente): quem diz o que a conta tem é o servidor de licença. null = não deu para saber agora.
async function contaTemFinanceiro(conta) {
  if (temFinanceiro({ licencaUsuario: conta })) return true;
  const { recursos } = await recursosDono.obterEstado(conta, null, true);
  return recursos === null ? null : recursoFinanceiro(recursos);
}
function soComFinanceiro(req, res, next) {
  if (temFinanceiro(req)) return next();
  res.status(404).json({ erro: 'O Financeiro não está ligado nesta conta.', semRecurso: 'financeiro' });
}
// notinhas e comprovantes só saem com endereço assinado e temporário, e só os desta conta
async function comEnderecosDoFinanceiro(r, conta) {
  const minha = financeiroLib.chaveDoAnexo(conta), urls = {};
  const lista = r.meus ? r.meus : [...r.dados.lancamentos, ...r.dados.semPrevisao, ...r.dados.pagamentos, ...r.dados.reembolsos];
  for (const x of lista) if (x.anexo && minha.test(x.anexo)) urls[x.anexo] = await storage.urlTemporaria(x.anexo);
  for (const c of (r.dados && r.dados.contratos) || []) if (c.assinado && minha.test(c.assinado.k)) urls[c.assinado.k] = await storage.urlTemporaria(c.assinado.k);
  return { ...r, urls };
}
function erroDoFinanceiro(res, e) {
  if (e instanceof financeiroLib.ErroFinanceiro || e instanceof propostasLib.ErroPropostas || e instanceof equipeLib.ErroEquipe) return res.status(e.status).json({ erro: e.message, ...e.extra });
  console.error('Financeiro:', e.message);
  res.status(500).json({ erro: 'Não consegui mexer no Financeiro agora.' });
}
async function apagarAnexosDoFinanceiro(chaves) {
  for (const k of chaves || []) { try { await storage.excluirArquivo(k); } catch (e) { console.error('Financeiro, anexo não apagado:', e.message); } }
}
const rotaFinanceiro = (fazer) => async (req, res) => {
  try {
    const r = fazer(req, [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)]);
    await apagarAnexosDoFinanceiro(r.apagar);
    delete r.apagar;
    res.set('Cache-Control', 'no-store').json({ ok: true, ...(await comEnderecosDoFinanceiro(r, req.licencaUsuario)) });
  } catch (e) { erroDoFinanceiro(res, e); }
};
async function receberAnexoDoFinanceiro(req, res) {
  try {
    const a = financeiroLib.prepararAnexo(CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req), req.file && req.file.buffer);
    await storage.salvarArquivo(a.chave, req.file.buffer, a.mime);
    await apagarAnexosDoFinanceiro(financeiroLib.registrarAnexo(CAMINHO_DADOS, req.licencaUsuario, a.quem.id, a.chave));
    res.json({ ok: true, k: a.chave });
  } catch (e) { erroDoFinanceiro(res, e); }
}
app.get('/api/app/financeiro-acesso', exigirSessaoArquiteto, (req, res) => res.json({ ok: true, acesso: temFinanceiro(req) ? 'sim' : 'nao', contratoDoProjeto: true }));
app.get('/api/app/financeiro', exigirSessaoArquiteto, soComFinanceiro, rotaFinanceiro((req, base) => financeiroLib.ver(...base)));
app.post('/api/app/financeiro', exigirSessaoArquiteto, soComFinanceiro, (req, res, next) => {
  // conferir e comparar o histórico de outro sistema só respondem contas: não devolvem a tela inteira
  if (!['historico.conferir', 'historico.comparar'].includes((req.body || {}).op)) return next();
  try { return res.set('Cache-Control', 'no-store').json({ ok: true, ...historicoLib.mudar(CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req), req.body) }); } catch (e) { return erroDoFinanceiro(res, e); }
}, rotaFinanceiro((req, base) => {
  if (historicoLib.OPS.includes((req.body || {}).op)) return historicoLib.mudar(...base, req.body);
  const r = financeiroLib.mudar(...base, req.body || {});
  // contrato excluído: a ficha do cliente vai junto, com os documentos
  if ((req.body || {}).op === 'contrato.excluir') {
    try { r.apagar = [...(r.apagar || []), ...propostasLib.esquecerContrato(CAMINHO_DADOS, req.licencaUsuario, (req.body.dados || {}).contrato)]; } catch (e) { console.error('Ficha do contrato não apagada:', e.message); }
  }
  return r;
}));
// O retrato do Financeiro que o programa do admin grava num arquivo do computador dele (lib/financeiro-arquivo.js), para outro programa ler.
// Só a conta escrita em FINANCEIRO_ARQUIVO; a lib exige a senha de admin.
app.get('/api/app/financeiro/arquivo', exigirSessaoArquiteto, soComFinanceiro, (req, res) => {
  const pasta = financeiroArquivo.pastaDaConta(req.licencaUsuario);
  if (!pasta) return res.status(404).json({ erro: 'Esta conta não grava o arquivo do Financeiro.' });
  try { res.set('Cache-Control', 'no-store').json({ ok: true, pasta, conteudo: financeiroArquivo.montar(financeiroLib.ver(CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req))) }); } catch (e) { erroDoFinanceiro(res, e); }
});
app.post('/api/app/financeiro/anexo', exigirSessaoArquiteto, soComFinanceiro, upload.single('arquivo'), receberAnexoDoFinanceiro);
// Quem pede reembolso (em Minhas tarefas): qualquer pessoa da equipe, e só enxerga o que é dela. O endereço começa como o das
// Tarefas de propósito: o programa já põe a sessão nele.
// vão junto as propostas que estão com a pessoa e os avisos delas (só admin; sem valor, contato ou documento)
app.get('/api/app/projetos-minhas/reembolsos', exigirSessaoArquiteto, soComFinanceiro, rotaFinanceiro((req, base) => {
  const r = financeiroLib.vistaDeQuemPede(...base);
  try {
    const p = propostasLib.paraQuemPede(...base);
    return { ...r, propostas: p.propostas, avisos: [...p.avisos, ...r.avisos] };
  } catch (e) { console.error('Propostas em Minhas tarefas:', e.message); return r; }
}));
app.post('/api/app/projetos-minhas/reembolsos', exigirSessaoArquiteto, soComFinanceiro, rotaFinanceiro((req, base) => financeiroLib.pedir(...base, req.body || {})));
app.post('/api/app/projetos-minhas/reembolsos/anexo', exigirSessaoArquiteto, soComFinanceiro, upload.single('arquivo'), receberAnexoDoFinanceiro);

// PROPOSTAS (lib/propostas.js): os pedidos de orçamento e as fichas para contrato. Mesma porta do Financeiro (conta liberada,
// admin com senha, conferido lá dentro). Arquivos e documentos só saem com endereço assinado e temporário, e só os desta conta.
async function comEnderecosDasPropostas(r, conta) {
  const minha = propostasLib.chaveDaConta(conta), urls = {};
  const todos = [...r.propostas.flatMap((p) => [...(p.anexos || []), ...p.comentarios.flatMap((c) => c.anexos || [])]), ...Object.values(r.fichas).flatMap((f) => f.pessoas.flatMap((x) => x.docs || []))];
  for (const a of todos) if (minha.test(a.k)) urls[a.k] = await storage.urlTemporaria(a.k);
  return { ...r, urls };
}
const rotaPropostas = (fazer) => async (req, res) => {
  try {
    const r = fazer(req, [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)]);
    await apagarAnexosDoFinanceiro(r.apagar);
    delete r.apagar;
    res.set('Cache-Control', 'no-store').json({ ok: true, ...(await comEnderecosDasPropostas(r, req.licencaUsuario)) });
  } catch (e) { erroDoFinanceiro(res, e); }
};
app.get('/api/app/financeiro/propostas', exigirSessaoArquiteto, soComFinanceiro, rotaPropostas((req, base) => propostasLib.ver(...base)));
app.post('/api/app/financeiro/propostas', exigirSessaoArquiteto, soComFinanceiro, rotaPropostas((req, base) => propostasLib.mudar(...base, req.body || {})));
app.post('/api/app/financeiro/propostas/agenda', exigirSessaoArquiteto, soComFinanceiro, async (req, res) => {
  try {
    const base = [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)];
    const p = propostasLib.paraAgenda(...base, String((req.body || {}).id || ''));
    const evento = await projetosAgenda.avulso(CAMINHO_DADOS, req.licencaUsuario, p);
    const r = propostasLib.anotarAgenda(...base, p.id, { ...evento, quando: p.quando });
    res.set('Cache-Control', 'no-store').json({ ok: true, ...(await comEnderecosDasPropostas(r, req.licencaUsuario)) });
  } catch (e) {
    if (e instanceof projetosLib.ErroProjeto) return res.status(e.status).json({ erro: e.message });
    erroDoFinanceiro(res, e);
  }
});
app.post('/api/app/financeiro/propostas/anexo', exigirSessaoArquiteto, soComFinanceiro, upload.single('arquivo'), async (req, res) => {
  try {
    const a = propostasLib.prepararAnexo(CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req), req.file && req.file.buffer);
    await storage.salvarArquivo(a.chave, req.file.buffer, a.mime);
    await apagarAnexosDoFinanceiro(propostasLib.registrarAnexo(CAMINHO_DADOS, req.licencaUsuario, a));
    res.json({ ok: true, k: a.chave });
  } catch (e) { erroDoFinanceiro(res, e); }
});

// OS FORMULÁRIOS DO CLIENTE (sem senha): o pedido de orçamento (um link fixo do escritório) e a ficha para o contrato (um
// link por contrato, que vence). Só ENTRAM dados: a resposta nunca devolve o que já foi enviado.
const PAGINA_DO_FORMULARIO = path.join(__dirname, 'public', 'formulario', 'index.html');
// A prévia do link (Instagram, WhatsApp) não roda script: o nome do link e do escritório e o ícone já vão no HTML.
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function escritorioDoFormulario(achado) {
  const nome = (achado.doc.formulario && achado.doc.formulario.escritorio) || galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), achado.conta);
  return String(nome || '').trim();
}
const paginaDoFormulario = (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' });
  const ficha = req.path.startsWith('/ficha/');
  let titulo = ficha ? 'Cadastro para o contrato' : 'Cadastro', descricao = 'Preencha o seu cadastro.';
  try {
    const achado = propostasLib.acharPorToken(CAMINHO_DADOS, req.params.token, ficha ? 'ficha' : 'pedido');
    const escritorio = achado ? escritorioDoFormulario(achado) : '';
    if (escritorio) { titulo += ' · ' + escritorio; descricao = `Preencha o seu cadastro para ${escritorio}.`; }
  } catch (e) { console.error("PREVIA DO FORMULARIO:", e.message); }
  const imagem = imagemDaPagina(req, ficha ? 'h' : 'p', req.params.token);
  const meta = `<title>${escHtml(titulo)}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${escHtml(titulo)}">
<meta property="og:description" content="${escHtml(descricao)}">
<meta property="og:image" content="${escHtml(imagem)}">
<meta name="twitter:card" content="summary">`;
  res.type('html').send(fs.readFileSync(PAGINA_DO_FORMULARIO, 'utf8').replace('<title>Formulário</title>', meta));
};
app.get('/pedido/:token', paginaDoFormulario);
app.get('/ficha/:token', paginaDoFormulario);
const limitarFormulario = criarLimite(60);
const envioPublico = multer({ storage: multer.memoryStorage(), limits: { fileSize: propostasLib.LIMITES.arquivoBytes, files: propostasLib.LIMITES.arquivosDoPedido, fields: 30, fieldSize: 16 * 1024 } }).array('arquivos');
function arquivosDoFormulario(req, res, next) {
  envioPublico(req, res, (e) => (e ? res.status(400).json({ erro: e.code === 'LIMIT_FILE_SIZE' ? 'Cada arquivo pode ter até 10 MB.' : 'Não consegui receber os arquivos. Envie menos ou menores.' }) : next()));
}
const portaDoFormulario = (tipo) => async (req, res, next) => {
  try {
    const achado = propostasLib.acharPorToken(CAMINHO_DADOS, req.params.token, tipo);
    const tem = achado ? await contaTemFinanceiro(achado.conta) : false;
    if (tem === null) return res.status(503).json({ erro: 'Não consegui abrir agora. Tente de novo daqui a pouco.' });
    if (!tem) return res.status(404).json({ erro: 'Este link não vale mais. Peça um novo ao escritório.' });
    if ((await situacaoDoDashboard(achado.conta)) !== 'ok') return res.status(403).json({ erro: 'Este formulário está indisponível no momento. Fale com o escritório.' });
    req.formulario = achado;
    return next();
  } catch (e) { console.error('Formulário:', e.message); return res.status(500).json({ erro: 'Não consegui abrir agora. Tente de novo daqui a pouco.' }); }
};
function erroDoFormulario(res, e) {
  if (e instanceof propostasLib.ErroPropostas && e.status < 500) return res.status(e.status).json({ erro: e.message, ...e.extra });
  console.error('Formulário:', e.message);
  return res.status(500).json({ erro: 'Não consegui receber agora. Tente de novo daqui a pouco.' });
}
// guarda os arquivos e só então grava; se a gravação falhar, os arquivos não ficam sobrando
async function receberFormulario(req, res, preparar, gravarRecebido) {
  try {
    const corpo = req.body || {};
    if (String(corpo.site || '')) return res.json({ ok: true }); // campo que só um robô preenche
    const arquivos = (req.files || []).map((f) => ({ buffer: f.buffer, nome: Buffer.from(f.originalname, 'latin1').toString('utf8') }));
    const preparado = preparar(corpo, arquivos);
    const guardados = [];
    try {
      for (const a of preparado.arquivos) { await storage.salvarArquivo(a.k, a.buffer, a.mime); guardados.push(a.k); }
      gravarRecebido(preparado);
    } catch (e) { await apagarAnexosDoFinanceiro(guardados); throw e; }
    return res.json({ ok: true });
  } catch (e) { return erroDoFormulario(res, e); }
}
// o logo do escritório no topo da página (endereço fixo /marca: não vence como o assinado)
function logoDoFormulario(req, origem) {
  try {
    const chave = chaveDaMarca(origem, req.params.token, true);
    return chave ? `/marca?${origem}=${encodeURIComponent(req.params.token)}&l=1&v=${require('crypto').createHash('sha1').update(chave).digest('hex').slice(0, 8)}` : null;
  } catch (e) { return null; }
}
app.get('/api/publico/pedido/:token', limitarFormulario, portaDoFormulario('pedido'), (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, logo: logoDoFormulario(req, 'p'), ...propostasLib.capaDoPedido(req.formulario.doc), escritorio: escritorioDoFormulario(req.formulario) }));
app.get('/api/publico/ficha/:token', limitarFormulario, portaDoFormulario('ficha'), (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, logo: logoDoFormulario(req, 'h'), ...propostasLib.capaDaFicha(req.formulario.doc, req.formulario.contrato), escritorio: escritorioDoFormulario(req.formulario) }));
app.post('/api/publico/pedido/:token', limitarFormulario, portaDoFormulario('pedido'), arquivosDoFormulario, (req, res) => receberFormulario(req, res,
  (corpo, arquivos) => propostasLib.prepararPedido(CAMINHO_DADOS, req.formulario, corpo, arquivos),
  (preparado) => propostasLib.gravarPedido(CAMINHO_DADOS, req.formulario.conta, preparado)));
app.post('/api/publico/ficha/:token', limitarFormulario, portaDoFormulario('ficha'), arquivosDoFormulario, (req, res) => receberFormulario(req, res,
  (corpo, arquivos) => propostasLib.prepararFicha(CAMINHO_DADOS, req.formulario, corpo, arquivos),
  (preparado) => propostasLib.gravarFicha(CAMINHO_DADOS, req.formulario, preparado)));

// NOTAS "SÓ MINHAS" do botão de Notas (lib/notas-minhas.js): de cada pessoa da equipe, em qualquer plano. Ninguém lê as de outra pessoa.
// `rico` avisa o programa que este servidor guarda cor, checklist e foto; `conclui`, que guarda a conclusão; `tarefas`, que a nota pode
// virar tarefa nesta conta; `urls` = endereço temporário de cada foto.
const rotaNotasMinhas = (fazer) => async (req, res) => {
  try {
    const r = fazer(req, [CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)]);
    const urls = await notasFotos.enderecos(r.notas || (r.nota ? [r.nota] : []), req.licencaUsuario, (k) => storage.urlTemporaria(k));
    const tarefas = acessoAosProjetos(req) === 'sim' && equipeLib.ler(CAMINHO_DADOS, req.licencaUsuario).pessoas.length > 0;
    res.json({ ok: true, rico: true, conclui: true, tarefas, ...r, urls });
  } catch (e) {
    if (e instanceof notasMinhasLib.ErroNotasMinhas || e instanceof equipeLib.ErroEquipe) return res.status(e.status).json({ erro: e.message, ...e.extra });
    console.error('Notas pessoais:', e.message);
    res.status(500).json({ erro: 'Não consegui mexer nas suas notas agora.' });
  }
};
app.get('/api/app/notas-minhas', exigirSessaoArquiteto, rotaNotasMinhas((req, base) => notasMinhasLib.ler(...base)));
app.post('/api/app/notas-minhas', exigirSessaoArquiteto, rotaNotasMinhas((req, base) => notasMinhasLib.criar(...base, req.body || {})));
app.put('/api/app/notas-minhas/:notaId', exigirSessaoArquiteto, rotaNotasMinhas((req, base) => notasMinhasLib.salvar(...base, req.params.notaId, req.body || {})));
app.delete('/api/app/notas-minhas/:notaId', exigirSessaoArquiteto, rotaNotasMinhas((req, base) => notasMinhasLib.excluir(...base, req.params.notaId)));
// Foto de nota (das duas: do projeto e "só minhas"): entra na pasta da conta e conta no espaço. A nota guarda só a chave.
// Foto de uma nota: pelo programa (sessão) ou pelo celular (dashboard). A foto é sempre da conta de quem entrou.
function receberFotoDeNota(contaDe) {
  return async (req, res) => {
    try {
      const conta = contaDe(req);
      const extensao = req.file && notasFotos.tipoDaImagem(req.file.buffer);
      if (!extensao) return res.status(400).json({ erro: 'Envie uma imagem JPG, PNG ou WebP.' });
      const k = notasFotos.novaChave(conta, extensao);
      await storage.salvarArquivo(k, req.file.buffer, notasFotos.EXTENSOES[extensao]);
      notasFotos.anotarEnvio(CAMINHO_DADOS, conta, k);
      res.json({ ok: true, k, url: await storage.urlTemporaria(k) });
    } catch (e) { console.error('Foto de nota:', e.message); res.status(500).json({ erro: 'Não consegui guardar a foto agora.' }); }
  };
}
app.post('/api/app/notas-fotos', exigirSessaoArquiteto, upload.single('arquivo'), receberFotoDeNota((req) => req.licencaUsuario));
const faxinaDasNotas = () => notasFotos.faxinaDeTodas(CAMINHO_DADOS, galeria.lerEstado, (k) => storage.excluirArquivo(k)).catch((e) => console.error('Faxina das fotos das notas:', e.message));
setTimeout(faxinaDasNotas, 12 * 60 * 1000).unref();
setInterval(faxinaDasNotas, 24 * 60 * 60 * 1000).unref();
// Foto de comentário ou de checklist: entra na pasta da conta e conta no espaço. A tela publica a chave depois.
const quemEnvia = (req, res, next) => {
  try { projetosLib.quemEsta(CAMINHO_DADOS, req.licencaUsuario, tokensDaEquipe(req)); next(); } catch (e) { erroDeProjeto(res, e); }
};
app.post('/api/app/projetos-fotos', ...portasDeProjeto, quemEnvia, upload.single('arquivo'), async (req, res) => {
  try {
    const extensao = req.file && projetosFotos.tipoDaImagem(req.file.buffer);
    if (!extensao) return res.status(400).json({ erro: 'Envie uma imagem JPG, PNG ou WebP.' });
    const k = projetosFotos.novaChave(req.licencaUsuario, extensao);
    await storage.salvarArquivo(k, req.file.buffer, projetosFotos.EXTENSOES[extensao]);
    projetosFotos.anotarEnvio(CAMINHO_DADOS, req.licencaUsuario, k);
    res.json({ ok: true, k, url: await storage.urlTemporaria(k) });
  } catch (e) { erroDeProjeto(res, e); }
});
const faxinaDasFotos = () => projetosFotos.faxinaDeTodas(CAMINHO_DADOS, (k) => storage.excluirArquivo(k)).catch((e) => console.error('Faxina das fotos:', e.message));
setTimeout(faxinaDasFotos, 10 * 60 * 1000).unref();
setInterval(faxinaDasFotos, 24 * 60 * 60 * 1000).unref();

// --------------------------------------------------------------------
// ASSINATURA VENCIDA (dez/2026): "Baixar tudo" (só leitura; vale também com a conta bloqueada) e exclusão no dia 90 (lib/vencimento.js).
// --------------------------------------------------------------------
const paraBackup = (req, res, next) => { req.paraBackup = true; next(); };
app.get('/api/app/backup', paraBackup, exigirSessaoArquiteto, (req, res) => {
  try {
    res.json({ ok: true, projetos: vencimento.listarProjetos(galeria.lerEstado(CAMINHO_DADOS), req.licencaUsuario) });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.get('/api/app/backup/:projetoId', paraBackup, exigirSessaoArquiteto, async (req, res) => {
  try {
    const b = vencimento.backupDoProjeto(galeria.lerEstado(CAMINHO_DADOS), req.licencaUsuario, req.params.projetoId);
    for (const a of b.arquivos) a.url = await storage.urlTemporaria(a.chave);
    res.json({ ok: true, ...b });
  } catch (e) { res.status(404).json({ erro: e.message }); }
});

async function consultarVencimento(usuario) {
  const resposta = await fetch(`${String(LICENCA_SERVIDOR_URL).replace(/\/$/, '')}/api/recursos-da-conta-servidor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-segredo-servidores': process.env.RENDERIA_SEGREDO_SERVIDORES },
    body: JSON.stringify({ usuario })
  });
  if (!resposta.ok) throw new Error('resposta ' + resposta.status);
  return resposta.json();
}
async function varrerContasVencidas() {
  if (!LICENCA_SERVIDOR_URL || !process.env.RENDERIA_SEGREDO_SERVIDORES) return;
  try {
    const feitos = await vencimento.varrerVencidos({
      caminho: CAMINHO_DADOS, consultar: consultarVencimento, excluirArquivo: (k) => storage.excluirArquivo(k),
      ligada: process.env.EXCLUSAO_VENCIDOS === '1',
      antesDeApagar: () => backup.criarAgora(CAMINHO_DADOS, 'antes-de-excluir'),
      aoApagarProjeto: (conta, projetoId) => atividades.apagarDoProjeto(CAMINHO_DADOS, conta, projetoId),
      registrar: (m) => console.log(m)
    });
    for (const f of feitos) if (f.apagada) {
      for (const chave of extrasDoEspaco(f.conta).projetos || []) { try { await storage.excluirArquivo(chave); } catch (e) { console.error(e.message); } }
      projetosLib.apagarConta(CAMINHO_DADOS, f.conta); projetosAgenda.apagarConta(CAMINHO_DADOS, f.conta);
      notasMinhasLib.apagarConta(CAMINHO_DADOS, f.conta);
      financeiroLib.apagarConta(CAMINHO_DADOS, f.conta);
      notasFotos.apagarLista(CAMINHO_DADOS, f.conta); // os arquivos já saíram logo acima, com os extras do espaço
      for (const chave of equipeLib.apagarConta(CAMINHO_DADOS, f.conta)) await apagarFotoDaEquipe(chave);
    }
  } catch (e) { console.error('Varredura de contas vencidas falhou:', e.message); }
}
setTimeout(varrerContasVencidas, 2 * 60 * 1000).unref();
setInterval(varrerContasVencidas, 24 * 60 * 60 * 1000).unref();

// Trava por recurso da licença: o arquiteto sem o recurso recebe 403 (o app já esconde a tela; isto vale pra quem chamar a API direto).
const NOME_RECURSO = { paginaProjeto: 'Página do projeto', orcamentos: 'Pasta de Orçamentos', memorial: 'Memorial de itens', obra: 'Obra (relatórios de visita, fotos pelo celular e registro de fotos)', instagram: 'Assistente de posts do Instagram' };
function exigirRecurso(recurso) {
  return (req, res, next) => {
    if (req.recursos && req.recursos[recurso] === true) return next();
    res.status(403).json({ erro: `Sua licença não inclui o recurso "${NOME_RECURSO[recurso] || recurso}".`, recurso });
  };
}

// Monta a resposta da galeria com URLs temporárias do R2 no lugar dos
// r2Keys crus -- tanto o app quanto o cliente final recebem isso pronto
// pra exibir, sem saber nada sobre como o armazenamento funciona por
// dentro.
// Anotações do arquiteto nas fotos: a imagem do balão sai como endereço temporário (igual às fotos).
async function anotacoesComUrls(lista) {
  return Promise.all((Array.isArray(lista) ? lista : []).map(async (a) => ({ ...a, imagemUrl: a.imagemR2Key ? await storage.urlTemporaria(a.imagemR2Key) : null })));
}
async function galeriaComUrls({ trazidos, ...galeriaObj }) { // `trazidos`: controle interno do "Trazer de outro projeto", não sai para ninguém
  const fotos = await Promise.all(galeriaObj.fotos.map(async (f) => {
    const comentarios = await Promise.all((f.comentarios || []).map(async (c) => ({
      ...c,
      desenhoUrl: c.desenhoR2Key ? await storage.urlTemporaria(c.desenhoR2Key) : null
    })));
    // Versões anteriores: só o número, a data e o endereço temporário (nunca a chave do armazenamento).
    const versoes = await Promise.all((f.versoes || []).map(async (v) => ({ numero: v.numero, criadoEm: v.criadoEm, aprovada: !!v.aprovada, url: await storage.urlTemporaria(v.r2Key), anotacoes: await anotacoesComUrls(v.anotacoes) })));
    return { ...f, url: await storage.urlTemporaria(f.r2Key), comentarios, versoes, anotacoes: await anotacoesComUrls(f.anotacoes) };
  }));
  const categorias = await Promise.all((galeriaObj.categorias || []).map(async (c) => {
    const fotoMood = galeria.capaDaCategoria(c, fotos);
    return { ...c, moodUrl: fotoMood ? fotoMood.url : null };
  }));
  // Ícone e logo: o PRÓPRIO do projeto vence; sem ele, vale o da CONTA do arquiteto (Configurações do app).
  // `origem` diz de onde veio ('projeto' | 'conta' | null). O cliente final só usa `url` (null = nada a mostrar).
  const pers = galeria.resolverPersonalizacao(galeria.lerEstado(CAMINHO_DADOS), galeriaObj);
  const urlMarca = pers.marcaR2Key ? await storage.urlTemporaria(pers.marcaR2Key) : null;
  const urlIcone = pers.iconeR2Key ? await storage.urlTemporaria(pers.iconeR2Key) : null;
  const marcaDagua = { ...galeriaObj.marcaDagua, origem: pers.marcaOrigem, url: urlMarca };
  const iconePersonalizado = {
    ...galeriaObj.iconePersonalizado,
    exibir: pers.iconeExibir,
    origem: pers.iconeOrigem,
    urlArquivo: urlIcone,                       // o arquivo, mesmo com "Exibir ícone" desligado (o app mostra a miniatura)
    url: pers.iconeExibir ? urlIcone : null     // o que o cliente final realmente mostra
  };
  const plantas = await Promise.all((galeriaObj.plantas || []).map(async (p) => ({
    ...p,
    url: await storage.urlTemporaria(p.r2Key)
  })));
  // Hub do cliente: já manda a lista de grupos do executivo resolvida (padrão quando o projeto não personalizou).
  // `capaUrl` = a foto escolhida como capa (some se a foto foi apagada/arquivada: volta pra capa padrão).
  const fotoCapa = galeriaObj.hub.capaFotoId ? fotos.find((f) => f.id === galeriaObj.hub.capaFotoId && !f.arquivada) : null;
  // Sem o recurso "Página do projeto" no dono da galeria, o hub NÃO sai (o cliente cai na galeria clássica, como sempre foi).
  const recursosVivos = await recursosDoDono(galeriaObj); // o que o dono tem AGORA (ao vivo, com reserva)
  const novoVisual = recursosVivos.paginaProjeto === true;
  const hub = novoVisual
    ? { ...galeriaObj.hub, gruposExecutivo: hubLib.gruposDoExecutivo(galeriaObj.hub), capaUrl: fotoCapa ? fotoCapa.url : null, registroFotos: true }
    : { dadosProjeto: '', links: {}, gruposExecutivo: hubLib.gruposDoExecutivo({}), documentos: [], capaFotoId: null, capaUrl: null };
  // `orcamentos` (valores, login e senha da Pasta de Orçamentos) NUNCA sai por aqui: esta resposta vai pro app E pro cliente
  // da Pasta Cliente, e quem recebe a Pasta Cliente não pode alcançar os valores. O app lê os orçamentos por rotas próprias.
  // Memorial de itens: só aparece pro cliente quando o dono tem o recurso "memorial" E a página do projeto (o cartão mora no hub).
  // Nunca leva o valor nem as chaves do armazenamento (só a URL temporária da foto do produto).
  let memorialCliente = { itens: [], setores: memLib.SETORES, plantas: {} };
  if (novoVisual && recursosVivos.memorial === true) {
    const m = memLib.paraCliente(galeriaObj);
    // O cliente recebe só URLs temporárias (nunca as chaves do armazenamento): a capa em `fotoUrl` e as extras em `fotosExtras[].url`.
    // `disponivel`: o dono tem o recurso (mesmo com 0 itens). A página usa isso pra mostrar o cartão "Em breve" em vez de esconder.
    memorialCliente = { ...m, disponivel: true, itens: await Promise.all(m.itens.map(async ({ fotoR2Key, fotosExtras, ...i }) => ({
      ...i,
      fotoUrl: fotoR2Key ? await storage.urlTemporaria(fotoR2Key) : null,
      fotosExtras: await Promise.all((fotosExtras || []).map(async (f) => ({ id: f.id, url: await storage.urlTemporaria(f.r2Key) })))
    }))), plantas: await plantasMemorialComUrl(m.plantas) };
  }
  const { clienteSenhaHash, clienteSenhaCifrada, sessoesClienteAtivas, orcamentos, recursosAtivos, memorial, reunioes, enviosObra, envioObraLink, acompanhamento, acompanhamentoLink, acompanhamentoLixeira, obraLink, obraRelatorios, obraControle, obraLixeira, obraLixeiraOrfas, obraUltimoNumero, avisos, briefing, notas, ...resto } = galeriaObj;
  const estadoPerfil = galeria.lerEstado(CAMINHO_DADOS);
  const nomeEscritorio = galeria.nomeEscritorioDaLicenca(estadoPerfil, galeriaObj.licencaUsuario);
  const contatosEscritorio = galeria.contatosEscritorioDaLicenca(estadoPerfil, galeriaObj.licencaUsuario);
  const coresEscritorio = galeria.coresEscritorioDaLicenca(estadoPerfil, galeriaObj.licencaUsuario);
  const temaProjeto = novoVisual ? galeria.temaDoProjeto(galeriaObj) : null; // o tema do projeto faz parte do visual novo
  return { ...resto, categorias, plantas, fotos, marcaDagua, iconePersonalizado, hub, novoVisual, nomeEscritorio, contatosEscritorio, coresEscritorio, temaProjeto, memorial: memorialCliente };
}

app.get('/saude', (req, res) => res.json({ ok: true, servico: 'renderia-pasta-cliente' }));

// Só devolve um número (não é dado sensível) -- usado pelo painel do
// servidor de licenças pra mostrar "quantas fotos esse arquiteto já usa".
// Libera CORS só pra origem do servidor de licenças (não mais pra
// qualquer site -- correção B1, auditoria ago/2026: "*" deixava
// qualquer página da internet chamar isso via JavaScript do navegador
// de quem estivesse com essa aba aberta).
const LICENCA_SERVIDOR_ORIGEM = (() => {
  try { return LICENCA_SERVIDOR_URL ? new URL(LICENCA_SERVIDOR_URL).origin : null; } catch (e) { return null; }
})();
// Uso do espaço na nuvem (só números), pro painel do servidor de licenças: mesmas regras da contagem de fotos abaixo.
app.get('/api/espaco-uso/:licencaUsuario', (req, res) => {
  if (LICENCA_SERVIDOR_ORIGEM) res.header('Access-Control-Allow-Origin', LICENCA_SERVIDOR_ORIGEM);
  const u = espacoLib.usoDaConta(galeria.lerEstado(CAMINHO_DADOS), req.params.licencaUsuario, storage.tamanhoDe);
  res.json({ usadoBytes: u.bytes, medido: storage.situacaoDaMedicao().medido, trava: espacoLib.travaLigada() });
});
app.get('/api/contagem-fotos/:licencaUsuario', (req, res) => {
  if (LICENCA_SERVIDOR_ORIGEM) res.header('Access-Control-Allow-Origin', LICENCA_SERVIDOR_ORIGEM);
  const usado = galeria.contarFotosDoUsuario(CAMINHO_DADOS, req.params.licencaUsuario);
  res.json({ usado });
});

// ====================================================================
// ROTAS DO APP (o arquiteto -- precisa de sessão válida do RENDERIA)
// ====================================================================

// Espaço na nuvem da conta (barra no app): uso por tipo, limite, % e se a trava está ligada.
app.get('/api/app/espaco', exigirSessaoArquiteto, async (req, res) => {
  try { res.json(await resumoDoEspaco(req.licencaUsuario, req.limiteEspacoGB)); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});

app.post('/api/app/galeria', limitarCriacaoDeGaleria, exigirSessaoArquiteto, (req, res) => {
  try {
    const { projetoId, nomeProjeto, clienteUsuario, clienteSenha, exigirLogin, renomeado } = req.body || {};
    const g = galeria.criarOuAtualizarGaleria(CAMINHO_DADOS, {
      projetoId, licencaUsuario: req.licencaUsuario, nomeProjeto, clienteUsuario, clienteSenha, exigirLogin
    });
    // renomeado no programa (não é o nome que o cliente vê sendo ajustado em "Geral"): as Tarefas acompanham
    if (renomeado === true && g.nomeProjeto) { try { projetosLib.renomear(CAMINHO_DADOS, req.licencaUsuario, projetoId, g.nomeProjeto); } catch (e) { console.error('Nome das tarefas não acompanhou:', e.message); } }
    galeria.sincronizarRecursos(CAMINHO_DADOS, projetoId, req.licencaUsuario, req.recursos); // galeria nova já nasce com a cópia dos recursos do dono
    res.json({ ok: true, linkToken: g.linkToken });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.get('/api/app/galeria/:projetoId', exigirSessaoArquiteto, async (req, res) => {
  try {
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    // `excluida` = alguém da conta excluiu de propósito: a criação automática do programa não a traz de volta (criar pela tela continua valendo)
    if (!g) return res.status(404).json({ erro: 'Essa Pasta do Cliente ainda não foi criada.', ...(galeria.foiExcluida(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario) ? { excluida: true } : {}) });
    if (g.licencaUsuario !== req.licencaUsuario) return res.status(403).json({ erro: 'Esse projeto não pertence a essa licença.' });
    // Só aqui (rota do arquiteto, dono conferido acima) a senha do cliente sai em texto: o escritório vê login e senha de cada projeto.
    // `loginOpcional` diz ao app que este servidor sabe ligar/desligar o login; `exigirLogin` = como está agora
    // `aceitaTemaProjeto` diz ao app que este servidor conhece o tema do projeto; `temaProjetoEscolhido` = o que está gravado
    res.json({ ...(await galeriaComUrls(g)), aceitaAvisos: true, aceitaOcultar: true, aceitaTemaProjeto: true, temaProjetoEscolhido: galeria.temaDoProjeto(g), exigirLogin: g.exigirLogin !== false, loginOpcional: true, clienteSenha: galeria.senhaDoClientePeloDono(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario) });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

app.post('/api/app/galeria/:projetoId/categorias', exigirSessaoArquiteto, (req, res) => {
  try {
    const categoria = galeria.criarCategoria(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).nome, req.licencaUsuario);
    res.json({ ok: true, categoria });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Ocultar/liberar um pavimento, um ambiente ou um documento para o cliente.
app.put('/api/app/galeria/:projetoId/visibilidade', exigirSessaoArquiteto, (req, res) => {
  try {
    galeria.garantirBaseAntesDeMudar(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario); // o que for liberado aparece como novidade
    const r = ocultos.definirVisibilidade(CAMINHO_DADOS, req.params.projetoId, req.body || {}, req.licencaUsuario);
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.put('/api/app/galeria/:projetoId/categorias/:categoriaId', exigirSessaoArquiteto, (req, res) => {
  try {
    const { nome, ordem, moodFotoId } = req.body || {};
    const categoria = galeria.editarCategoria(CAMINHO_DADOS, req.params.projetoId, req.params.categoriaId, { nome, ordem, moodFotoId }, req.licencaUsuario);
    res.json({ ok: true, categoria });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.delete('/api/app/galeria/:projetoId/categorias/:categoriaId', exigirSessaoArquiteto, (req, res) => {
  try {
    galeria.excluirCategoria(CAMINHO_DADOS, req.params.projetoId, req.params.categoriaId, req.licencaUsuario);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Marca d'água: o arquivo (PNG, pode ter transparência) vai igual uma
// foto -- só que SEM converter pra webp, pra não perder o canal alfa.
app.post('/api/app/galeria/:projetoId/marca-dagua', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Pasta do Cliente não encontrada.' });
    const chave = `${req.params.projetoId}/marca-dagua-${crypto.randomUUID()}.png`;
    await storage.salvarArquivo(chave, req.file.buffer, 'image/png');
    const marcaDagua = galeria.atualizarMarcaDagua(CAMINHO_DADOS, req.params.projetoId, { r2Key: chave }, req.licencaUsuario);
    res.json({ ok: true, marcaDagua });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// O que o PDF das imagens que o CLIENTE baixa mostra (nome de cada imagem, paleta, marca no canto). Quem define é o arquiteto.
app.put('/api/app/galeria/:projetoId/pdf-cliente', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    const { nomes, paleta, marca } = req.body || {};
    res.json({ ok: true, pdfCliente: galeria.atualizarPdfCliente(CAMINHO_DADOS, req.params.projetoId, { nomes, paleta, marca }, req.licencaUsuario) });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Tema deste projeto no site do cliente (uma das paletas, ou o padrão).
app.put('/api/app/galeria/:projetoId/tema', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    const { paleta, fundo } = req.body || {};
    res.json({ ok: true, tema: galeria.definirTemaProjeto(CAMINHO_DADOS, req.params.projetoId, { paleta, fundo }, req.licencaUsuario) });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Atas das reuniões de apresentação (só o escritório vê; o cliente nunca recebe).
app.get('/api/app/galeria/:projetoId/reunioes', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), async (req, res) => {
  try {
    const lista = reunioesLib.listar(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario);
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    const reunioes = await Promise.all(lista.map(async (r) => ({
      id: r.id, titulo: r.titulo, apresentado: r.apresentado, notas: r.notas, iniciouEm: r.iniciouEm, encerrouEm: r.encerrouEm, criadaEm: r.criadaEm, presencial: !!r.presencial,
      texto: reunioesLib.textoParaCopiar(r, g && g.nomeProjeto),
      prints: await Promise.all((r.prints || []).map(async (p) => ({ rotulo: p.rotulo, url: await storage.urlTemporaria(p.r2Key) })))
    })));
    res.json({ ok: true, reunioes, aceitaReuniaoManual: true });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/reunioes', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try { res.json({ ok: true, id: reunioesLib.salvarManual(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, null, req.body).id }); } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.put('/api/app/galeria/:projetoId/reunioes/:reuniaoId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try { res.json({ ok: true, id: reunioesLib.salvarManual(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, req.params.reuniaoId, req.body).id }); } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.delete('/api/app/galeria/:projetoId/reunioes/:reuniaoId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), async (req, res) => {
  try {
    const chaves = reunioesLib.excluir(CAMINHO_DADOS, req.params.projetoId, req.params.reuniaoId, req.licencaUsuario);
    for (const chave of chaves) { try { await storage.excluirArquivo(chave); } catch (e) { console.error('Aviso: falhou excluir o print da reunião:', e.message); } }
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// Só as opções (ativar/desativar, transparência, escala) -- sem
// reenviar o arquivo (usado quando o arquiteto só mexe nos controles).
app.put('/api/app/galeria/:projetoId/marca-dagua', exigirSessaoArquiteto, (req, res) => {
  try {
    const { ativa, transparencia, escala } = req.body || {};
    const marcaDagua = galeria.atualizarMarcaDagua(CAMINHO_DADOS, req.params.projetoId, { ativa, transparencia, escala }, req.licencaUsuario);
    res.json({ ok: true, marcaDagua });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Ícone personalizado -- aparece na tela de login do cliente, na tela
// principal, e na prévia do link quando compartilhado.
app.post('/api/app/galeria/:projetoId/icone', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Pasta do Cliente não encontrada.' });
    const chave = `${req.params.projetoId}/icone-${crypto.randomUUID()}.png`;
    await storage.salvarArquivo(chave, req.file.buffer, 'image/png');
    const iconePersonalizado = galeria.atualizarIconePersonalizado(CAMINHO_DADOS, req.params.projetoId, chave);
    res.json({ ok: true, iconePersonalizado });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// "Exibir ícone" desse projeto (liga/desliga só a exibição)
app.put('/api/app/galeria/:projetoId/icone', exigirSessaoArquiteto, (req, res) => {
  try {
    const { exibir } = req.body || {};
    if (typeof exibir !== 'boolean') return res.status(400).json({ erro: 'Informe exibir: true ou false.' });
    const iconePersonalizado = galeria.atualizarExibirIcone(CAMINHO_DADOS, req.params.projetoId, exibir, req.licencaUsuario);
    res.json({ ok: true, iconePersonalizado });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Tira o ícone / o logo PRÓPRIO do projeto (volta a valer o da conta) e apaga o arquivo.
function rotaRemoverPersonalizacaoPropria(tipo) {
  return async (req, res) => {
    try {
      const antiga = galeria.removerPersonalizacaoPropria(CAMINHO_DADOS, req.params.projetoId, tipo, req.licencaUsuario);
      if (antiga) { try { await storage.excluirArquivo(antiga); } catch (e) { console.error('Aviso: falhou excluir o arquivo do armazenamento:', e.message); } }
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ erro: e.message });
    }
  };
}
app.delete('/api/app/galeria/:projetoId/icone', exigirSessaoArquiteto, rotaRemoverPersonalizacaoPropria('icone'));
app.delete('/api/app/galeria/:projetoId/marca-dagua', exigirSessaoArquiteto, rotaRemoverPersonalizacaoPropria('marca'));

// --------------------------------------------------------------------
// ÍCONE E LOGO DA CONTA do arquiteto (configurados uma vez nas Configurações do app, valem pra todos os projetos).
// A conta vem SEMPRE da sessão (req.licencaUsuario), nunca de um parâmetro: ninguém mexe no perfil de outro.
// --------------------------------------------------------------------
const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function chaveDoPerfil(licencaUsuario, tipo) {
  const pasta = crypto.createHash('sha256').update(String(licencaUsuario)).digest('hex').slice(0, 16);
  return `perfis/${pasta}/${tipo}-${crypto.randomUUID()}.png`;
}
async function perfilComUrls(licencaUsuario) {
  const p = galeria.lerPerfil(CAMINHO_DADOS, licencaUsuario);
  return {
    icone: { existe: !!p.icone.r2Key, url: p.icone.r2Key ? await storage.urlTemporaria(p.icone.r2Key) : null },
    marca: { existe: !!p.marca.r2Key, url: p.marca.r2Key ? await storage.urlTemporaria(p.marca.r2Key) : null },
    cores: galeria.coresEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), licencaUsuario),
    // nome e contatos do escritório da CONTA: o app os puxa quando o login entra num computador com esses campos em branco
    nomeEscritorio: galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), licencaUsuario),
    contatosEscritorio: galeria.contatosEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), licencaUsuario),
    // quando nome/contatos mudaram pela última vez ('' = dados de antes desta regra): o mais recente vale entre os computadores da conta
    escritorioAtualizadoEm: galeria.dadosEscritorioAtualizadoEm(galeria.lerEstado(CAMINHO_DADOS), licencaUsuario)
  };
}
app.get('/api/app/perfil', exigirSessaoArquiteto, async (req, res) => {
  try {
    res.json(await perfilComUrls(req.licencaUsuario));
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});
function rotaEnviarPerfil(tipo) {
  return async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
      if (!req.file.buffer.subarray(0, 8).equals(ASSINATURA_PNG)) return res.status(400).json({ erro: 'Envie o arquivo como PNG.' });
      const chave = chaveDoPerfil(req.licencaUsuario, tipo);
      await storage.salvarArquivo(chave, req.file.buffer, 'image/png');
      const antiga = galeria.definirArquivoPerfil(CAMINHO_DADOS, req.licencaUsuario, tipo, chave);
      if (antiga) { try { await storage.excluirArquivo(antiga); } catch (e) { console.error('Aviso: falhou excluir o arquivo antigo do perfil:', e.message); } }
      res.json({ ok: true, perfil: await perfilComUrls(req.licencaUsuario) });
    } catch (e) {
      res.status(400).json({ erro: e.message });
    }
  };
}
function rotaRemoverPerfil(tipo) {
  return async (req, res) => {
    try {
      const antiga = galeria.removerArquivoPerfil(CAMINHO_DADOS, req.licencaUsuario, tipo);
      if (antiga) { try { await storage.excluirArquivo(antiga); } catch (e) { console.error('Aviso: falhou excluir o arquivo do perfil:', e.message); } }
      res.json({ ok: true, perfil: await perfilComUrls(req.licencaUsuario) });
    } catch (e) {
      res.status(400).json({ erro: e.message });
    }
  };
}
// Nome e contatos do escritório (nome no "Projeto por:" do PDF das imagens; WhatsApp/e-mail/Instagram no rodapé e no balão de
// ajuda da Pasta do Cliente). Chamado pelo app ao salvar as Configurações. O que não vier na chamada fica como está (app antigo
// só manda o nome).
app.put('/api/app/perfil/nome', exigirSessaoArquiteto, (req, res) => {
  try {
    const { nome, whatsapp, email, instagram } = req.body || {};
    const r = galeria.definirDadosEscritorio(CAMINHO_DADOS, req.licencaUsuario, { nome, whatsapp, email, instagram });
    res.json({ ok: true, nomeEscritorio: r.nomeEscritorio, contatos: r.contatos, atualizadoEm: r.atualizadoEm });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// Cor de destaque do site do cliente (vale pra todos os projetos da conta). `destaque` vazio/nulo = volta ao visual padrão.
app.put('/api/app/perfil/cores', exigirSessaoArquiteto, (req, res) => {
  try {
    const { destaque, modelo } = req.body || {};
    const cores = galeria.definirCoresEscritorio(CAMINHO_DADOS, req.licencaUsuario, { destaque, modelo });
    res.json({ ok: true, cores });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/perfil/icone', exigirSessaoArquiteto, upload.single('arquivo'), rotaEnviarPerfil('icone'));
app.post('/api/app/perfil/marca', exigirSessaoArquiteto, upload.single('arquivo'), rotaEnviarPerfil('marca'));
app.delete('/api/app/perfil/icone', exigirSessaoArquiteto, rotaRemoverPerfil('icone'));
app.delete('/api/app/perfil/marca', exigirSessaoArquiteto, rotaRemoverPerfil('marca'));

// --------------------------------------------------------------------
// PLANTAS BAIXAS (uma por pavimento). A imagem vai igual uma foto, mas
// SEM converter pra webp aqui: planta tem linhas finas e texto, então o
// app manda no formato que achar melhor (PNG/JPG/WebP) e guardamos como
// veio. Toda rota confere a posse do projeto.
// --------------------------------------------------------------------
const TIPOS_PLANTA = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

app.post('/api/app/galeria/:projetoId/plantas', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = TIPOS_PLANTA[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a planta como PNG, JPG ou WebP.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Pasta do Cliente não encontrada.' });
    // Confere o limite ANTES de gravar no armazenamento, pra não deixar arquivo órfão.
    if ((g.plantas || []).length >= galeria.LIMITE_PLANTAS_POR_PROJETO) {
      return res.status(400).json({ erro: `Esse projeto já tem o máximo de ${galeria.LIMITE_PLANTAS_POR_PROJETO} plantas. Exclua alguma antes de adicionar outra.` });
    }
    chave = `${req.params.projetoId}/planta-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const planta = galeria.adicionarPlanta(CAMINHO_DADOS, req.params.projetoId, { nome: (req.body || {}).nome, r2Key: chave }, req.licencaUsuario);
    res.json({ ok: true, planta: { ...planta, url: await storage.urlTemporaria(planta.r2Key) } });
  } catch (e) {
    if (chave) { try { await storage.excluirArquivo(chave); } catch (e2) { /* melhor esforço */ } }
    res.status(400).json({ erro: e.message });
  }
});

app.put('/api/app/galeria/:projetoId/plantas/:plantaId', exigirSessaoArquiteto, (req, res) => {
  try {
    const { nome, ordem } = req.body || {};
    const planta = galeria.editarPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, { nome, ordem }, req.licencaUsuario);
    res.json({ ok: true, planta });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Troca só a imagem da planta -- os ícones continuam onde estavam.
// Textos escritos em cima da planta (lista completa substitui a anterior). O cliente recebe junto com a planta.
app.put('/api/app/galeria/:projetoId/plantas/:plantaId/textos', exigirSessaoArquiteto, (req, res) => {
  try {
    const planta = galeria.definirTextosDaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, (req.body || {}).textos, req.licencaUsuario);
    res.json({ ok: true, planta: { id: planta.id, textos: planta.textos } });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/plantas/:plantaId/imagem', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = TIPOS_PLANTA[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a planta como PNG, JPG ou WebP.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Pasta do Cliente não encontrada.' });
    chave = `${req.params.projetoId}/planta-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const { planta, r2KeyAntiga } = galeria.atualizarImagemPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, chave, req.licencaUsuario);
    try { await storage.excluirArquivo(r2KeyAntiga); } catch (e) { console.error('Aviso: falhou excluir a planta antiga do armazenamento:', e.message); }
    res.json({ ok: true, planta: { ...planta, url: await storage.urlTemporaria(planta.r2Key) } });
  } catch (e) {
    if (chave) { try { await storage.excluirArquivo(chave); } catch (e2) { /* melhor esforço */ } }
    res.status(400).json({ erro: e.message });
  }
});

app.delete('/api/app/galeria/:projetoId/plantas/:plantaId', exigirSessaoArquiteto, async (req, res) => {
  try {
    const r2Key = galeria.excluirPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, req.licencaUsuario);
    try { await storage.excluirArquivo(r2Key); } catch (e) { console.error('Aviso: falhou excluir a planta do armazenamento, mas já excluiu dos dados:', e.message); }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Posição do ícone de uma foto na planta (plantaId vazio = tira da planta).
app.put('/api/app/galeria/:projetoId/fotos/:fotoId/posicao', exigirSessaoArquiteto, (req, res) => {
  try {
    const { plantaId, x, y, angulo } = req.body || {};
    const foto = galeria.posicionarFotoNaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, { plantaId, x, y, angulo }, req.licencaUsuario);
    res.json({ ok: true, foto: { id: foto.id, plantaId: foto.plantaId, pinPlanta: foto.pinPlanta } });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Direção da câmera (o "leque" na planta): só o ângulo, em graus (0 = pra cima, horário). `angulo: null` tira o leque.
app.put('/api/app/galeria/:projetoId/fotos/:fotoId/direcao', exigirSessaoArquiteto, (req, res) => {
  try {
    if (!req.body || !('angulo' in req.body)) return res.status(400).json({ erro: 'Informe o ângulo (ou null pra tirar a direção).' });
    const foto = galeria.direcionarFotoNaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, { angulo: req.body.angulo }, req.licencaUsuario);
    res.json({ ok: true, foto: { id: foto.id, plantaId: foto.plantaId, pinPlanta: foto.pinPlanta } });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Leve, só pro selinho de "novo comentário" no botão -- não busca URLs.
app.get('/api/app/status/:projetoId', exigirSessaoArquiteto, (req, res) => {
  const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
  if (g && g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ existe: false, temComentarioNaoLido: false });
  // O selo do app acende também quando o cliente mexeu num orçamento (status/comentário).
  res.json({ existe: !!g, temComentarioNaoLido: g ? (g.temComentarioNaoLido || g.orcamentos.temNovidadeNaoLida) : false });
});

// SINO DO ARQUITETO: o resumo (bolinha das miniaturas) é uma chamada só pra todos os projetos da conta. "Marcar como lido" e
// "limpar" nunca apagam comentário (ver lib/avisos.js).
const rotaAvisos = (fazer) => (req, res) => {
  try { res.json({ ok: true, ...fazer(req) }); }
  catch (e) { res.status(/não foi encontrada|não encontrada/.test(e.message) ? 404 : 400).json({ erro: e.message }); }
};
app.get('/api/app/avisos', exigirSessaoArquiteto, rotaAvisos((req) => ({ projetos: galeria.resumoDeAvisos(CAMINHO_DADOS, req.licencaUsuario) })));
app.get('/api/app/galeria/:projetoId/avisos', exigirSessaoArquiteto, rotaAvisos((req) => galeria.lerAvisos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario)));
app.post('/api/app/galeria/:projetoId/avisos/ler', exigirSessaoArquiteto, rotaAvisos((req) => galeria.marcarAvisosLidos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, req.body || {})));
app.post('/api/app/galeria/:projetoId/avisos/limpar', exigirSessaoArquiteto, rotaAvisos((req) => galeria.limparAvisos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, req.body || {})));

app.post('/api/app/galeria/:projetoId/fotos', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g) return res.status(404).json({ erro: 'Essa Pasta do Cliente ainda não foi criada.' });
    if (g.licencaUsuario !== req.licencaUsuario) return res.status(403).json({ erro: 'Esse projeto não pertence a essa licença.' });

    const usadas = galeria.contarFotosDoUsuario(CAMINHO_DADOS, req.licencaUsuario);
    if (usadas >= req.limiteFotos) {
      return res.status(403).json({ erro: `Você atingiu o limite de ${req.limiteFotos} fotos na Pasta do Cliente (somando todos os projetos). Exclua alguma foto antiga ou fale com a gente pra aumentar o limite.` });
    }

    const { nomeExibicao, tag, tipo, capturaIdOrigem, categoriaId } = req.body;
    const chave = `${req.params.projetoId}/${crypto.randomUUID()}.webp`;
    await storage.salvarArquivo(chave, req.file.buffer, 'image/webp');
    const foto = galeria.adicionarFoto(CAMINHO_DADOS, req.params.projetoId, { nomeExibicao, tag, tipo, r2Key: chave, capturaIdOrigem, categoriaId });
    res.json({ ok: true, foto });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.put('/api/app/galeria/:projetoId/fotos/:fotoId', exigirSessaoArquiteto, (req, res) => {
  try {
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Não encontrado.' });
    const { nomeExibicao, tag, ordem, arquivada, categoriaId } = req.body || {};
    const foto = galeria.editarFoto(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, { nomeExibicao, tag, ordem, arquivada, categoriaId });
    res.json({ ok: true, foto });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Reordena várias fotos de uma categoria de UMA VEZ SÓ -- usado no
// arrastar-e-soltar do app. Existe pra evitar a corrida que dava quando
// o app mandava uma chamada PUT separada pra cada foto em paralelo
// (cada uma lendo/escrevendo o arquivo por conta própria podia
// sobrescrever a mudança das outras).
app.put('/api/app/galeria/:projetoId/reordenar', exigirSessaoArquiteto, (req, res) => {
  try {
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Não encontrado.' });
    const { categoriaId, ordemDosIds } = req.body || {};
    if (!Array.isArray(ordemDosIds)) return res.status(400).json({ erro: 'ordemDosIds precisa ser uma lista.' });
    const fotos = galeria.reordenarFotos(CAMINHO_DADOS, req.params.projetoId, categoriaId, ordemDosIds);
    res.json({ ok: true, fotos });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.delete('/api/app/galeria/:projetoId/fotos/:fotoId', exigirSessaoArquiteto, async (req, res) => {
  try {
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Não encontrado.' });
    const alvo = (g.fotos || []).find((f) => f.id === req.params.fotoId);
    const chavesAnotacoes = galeria.chavesDeAnotacoes(alvo); // imagens dos balões saem junto
    const chavesVersoes = ((alvo && alvo.versoes) || []).map((v) => v.r2Key); // e as versões anteriores
    const r2Key = galeria.excluirFoto(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId);
    for (const k of [r2Key, ...chavesAnotacoes, ...chavesVersoes]) { try { await storage.excluirArquivo(k); } catch (e) { console.error('Aviso: falhou excluir do R2, mas já excluiu dos dados:', e.message); } }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// NOVA VERSÃO de uma foto (REV.02, REV.03...): a anterior fica guardada para comparar. Não conta como foto nova no limite.
app.post('/api/app/galeria/:projetoId/fotos/:fotoId/versao', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const g = galeria.buscarGaleriaPorProjeto(CAMINHO_DADOS, req.params.projetoId);
    if (!g || g.licencaUsuario !== req.licencaUsuario) return res.status(404).json({ erro: 'Não encontrado.' });
    chave = `${req.params.projetoId}/${crypto.randomUUID()}.webp`;
    await storage.salvarArquivo(chave, req.file.buffer, 'image/webp');
    const foto = galeria.novaVersaoDaFoto(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, { r2Key: chave, capturaIdOrigem: (req.body || {}).capturaIdOrigem }, req.licencaUsuario);
    res.json({ ok: true, revisao: foto.revisao });
  } catch (e) {
    if (chave) { try { await storage.excluirArquivo(chave); } catch (_) { /* não ficou registrada: só não conseguiu limpar */ } }
    res.status(400).json({ erro: e.message });
  }
});
app.delete('/api/app/galeria/:projetoId/fotos/:fotoId/versao', exigirSessaoArquiteto, async (req, res) => {
  try {
    const { foto, r2KeyRemovida, chavesRemovidas } = galeria.desfazerVersaoDaFoto(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, req.licencaUsuario);
    for (const k of [r2KeyRemovida, ...chavesRemovidas]) { try { await storage.excluirArquivo(k); } catch (e) { console.error('Aviso: falhou excluir a versão desfeita:', e.message); } }
    res.json({ ok: true, revisao: foto.revisao });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// ANOTAÇÕES nas fotos: a imagem do balão sobe ANTES (rota abaixo; confere o tipo pelos BYTES) e a lista completa vai numa gravação só.
function tipoDeImagemPelosBytes(b) {
  if (!b || b.length < 12) return null;
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}
app.post('/api/app/galeria/:projetoId/fotos/:fotoId/anotacoes/imagem', exigirSessaoArquiteto, upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const tipo = tipoDeImagemPelosBytes(req.file.buffer);
    if (!tipo) return res.status(400).json({ erro: 'Envie a imagem como PNG, JPG ou WebP.' });
    galeria.exigirFotoDaLicenca(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, req.licencaUsuario); // posse + foto existe
    const chave = `${galeria.prefixoImagensAnotacao(req.params.projetoId, req.params.fotoId)}${crypto.randomUUID()}.${tipo.ext}`;
    await storage.salvarArquivo(chave, req.file.buffer, tipo.mime);
    res.json({ ok: true, imagemR2Key: chave, imagemUrl: await storage.urlTemporaria(chave) });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.put('/api/app/galeria/:projetoId/fotos/:fotoId/anotacoes', exigirSessaoArquiteto, async (req, res) => {
  try {
    const r = galeria.definirAnotacoesDaFoto(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, (req.body || {}).anotacoes, req.licencaUsuario);
    for (const k of r.chavesRemovidas) { try { await storage.excluirArquivo(k); } catch (e) { console.error('Aviso: falhou apagar imagem de anotação:', e.message); } }
    res.json({ ok: true, anotacoes: await anotacoesComUrls(r.foto.anotacoes) });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

app.post('/api/app/galeria/:projetoId/marcar-lido', exigirSessaoArquiteto, (req, res) => {
  try {
    galeria.marcarComentariosLidos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// --------------------------------------------------------------------
// HUB DO CLIENTE (nov/2026): dados do projeto, links externos e documentos (links do Google Drive).
// Toda rota confere POSSE pela licença da sessão (dentro de lib/hub.js, via exigirGaleriaDaLicenca).
// Quem vira ANTIGA é sempre decidido pelo app (substituirIds) depois de mostrar a prévia ao arquiteto.
// --------------------------------------------------------------------
app.put('/api/app/galeria/:projetoId/hub', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    const { dadosProjeto, links, gruposExecutivo, capaFotoId, ordemGrupos } = req.body || {};
    const hub = hubLib.atualizarHub(CAMINHO_DADOS, req.params.projetoId, { dadosProjeto, links, gruposExecutivo, capaFotoId, ordemGrupos }, req.licencaUsuario);
    res.json({ ok: true, hub: { ...hub, gruposExecutivo: hubLib.gruposDoExecutivo(hub) } });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// POST (e não GET) só pra mandar os campos no corpo; não grava nada.
app.post('/api/app/galeria/:projetoId/documentos/previa', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    res.json({ ok: true, ...hubLib.preverSubstituicao(CAMINHO_DADOS, req.params.projetoId, req.body || {}, req.licencaUsuario) });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.post('/api/app/galeria/:projetoId/documentos', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  if (req.body && req.body.pastaRegistro && !(req.recursos && req.recursos.obra === true)) return res.status(403).json({ erro: 'O registro de fotos faz parte do plano Black.', semRecurso: 'obra' });
  try {
    const r = hubLib.adicionarDocumento(CAMINHO_DADOS, req.params.projetoId, req.body || {}, req.licencaUsuario);
    res.json({ ok: true, documento: r.documento, substituidos: r.substituidos });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.put('/api/app/galeria/:projetoId/documentos/:docId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  if (req.body && req.body.pastaRegistro && !(req.recursos && req.recursos.obra === true)) return res.status(403).json({ erro: 'O registro de fotos faz parte do plano Black.', semRecurso: 'obra' });
  try {
    const r = hubLib.editarDocumento(CAMINHO_DADOS, req.params.projetoId, req.params.docId, req.body || {}, req.licencaUsuario);
    res.json({ ok: true, documento: r.documento, substituidos: r.substituidos });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Ordem manual dos documentos (▲▼ no app): recebe os ids na ordem desejada.
app.delete('/api/app/galeria/:projetoId/fotos/:fotoId/versoes/:numero', exigirSessaoArquiteto, async (req, res) => {
  try {
    const alvo = galeria.exigirFotoDaLicenca(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, req.licencaUsuario);
    const versao = (alvo.versoes || []).find((v) => v.numero === Number(req.params.numero));
    const imagensDosBaloes = ((versao && versao.anotacoes) || []).map((a) => a.imagemR2Key).filter(Boolean);
    const chave = galeria.apagarVersaoAntiga(CAMINHO_DADOS, req.params.projetoId, req.params.fotoId, req.params.numero, req.licencaUsuario);
    for (const k of [chave, ...imagensDosBaloes]) await apagarDoArmazenamento(k);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// TRAZER DE OUTRO PROJETO da mesma conta o executivo e/ou o memorial (lib/trazer.js). A posse dos DOIS projetos é conferida lá.
app.get('/api/app/galeria/:projetoId/trazer', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try { res.json({ ok: true, projetos: trazerLib.opcoes(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/trazer', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), async (req, res) => {
  try {
    const corpo = req.body || {};
    if (corpo.memorial === true && !(req.recursos && req.recursos.memorial === true)) return res.status(403).json({ erro: 'Sua licença não inclui o Memorial de itens.', recurso: 'memorial' });
    const r = await trazerLib.trazer(CAMINHO_DADOS, req.params.projetoId, corpo, req.licencaUsuario, {
      copiar: async (de, para) => {
        let dados;
        try { dados = await storage.lerArquivo(de); } catch (e) { if (e && (e.code === 'ENOENT' || e.name === 'NoSuchKey')) return false; throw e; } // imagem que já não existia lá
        await storage.salvarArquivo(para, dados, memLib.mimeDaChave(de));
        return true;
      },
      apagar: (k) => apagarDoArmazenamento(k),
      tamanho: storage.tamanhoDe,
      conferirEspaco: (bytes) => conferirEspaco(req.licencaUsuario, req.limiteEspacoGB, bytes)
    });
    res.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof espacoLib.ErroEspaco) return responderEspacoCheio(res, e);
    res.status(400).json({ erro: e.message });
  }
});

app.put('/api/app/galeria/:projetoId/documentos-ordem', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    const ordem = hubLib.ordenarDocumentos(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).ids, req.licencaUsuario);
    res.json({ ok: true, ordem });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.delete('/api/app/galeria/:projetoId/documentos/:docId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), (req, res) => {
  try {
    hubLib.excluirDocumento(CAMINHO_DADOS, req.params.projetoId, req.params.docId, req.licencaUsuario);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// --------------------------------------------------------------------
// PASTA DE ORÇAMENTOS -- lado do ARQUITETO (nov/2026): login/senha/link próprios, itens com valor, comentários e a lista
// de novidades (o cliente mudou um status / comentou). Posse conferida em lib/orcamentos.js (exigirGaleriaDaLicenca).
// --------------------------------------------------------------------
const rotaOrc = (fn) => (req, res) => {
  try { res.json(Object.assign({ ok: true }, fn(req))); } catch (e) { res.status(400).json({ erro: e.message }); }
};
const baseOrc = (req) => [CAMINHO_DADOS, req.params.projetoId];

// Rotas de orçamento que devolvem itens: as chaves do armazenamento viram endereços temporários (mesma forma do Memorial).
const rotaOrcAsync = (fn) => async (req, res) => {
  try { res.json(Object.assign({ ok: true }, await fn(req))); } catch (e) { res.status(400).json({ erro: e.message }); }
};
app.get('/api/app/galeria/:projetoId/orcamentos', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => { const r = orcLib.lerParaArquiteto(...baseOrc(req), req.licencaUsuario); return Object.assign(r, { itens: await Promise.all(r.itens.map(comUrlDaFoto)) }); }));
app.put('/api/app/galeria/:projetoId/orcamentos/acesso', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ acesso: orcLib.definirAcesso(...baseOrc(req), req.body || {}, req.licencaUsuario) })));
app.put('/api/app/galeria/:projetoId/orcamentos/meta', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ meta: orcLib.definirMeta(...baseOrc(req), req.body || {}, req.licencaUsuario) })));
app.put('/api/app/galeria/:projetoId/orcamentos/ordem', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => { orcLib.reordenarItens(...baseOrc(req), (req.body || {}).ids, req.licencaUsuario); return {}; }));
// Categorias (separadores): os orçamentos ficam dentro delas
app.post('/api/app/galeria/:projetoId/orcamentos/categorias', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ categoria: orcLib.adicionarCategoria(...baseOrc(req), req.body || {}, req.licencaUsuario) })));
app.put('/api/app/galeria/:projetoId/orcamentos/categorias/ordem', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => { orcLib.reordenarCategorias(...baseOrc(req), (req.body || {}).ids, req.licencaUsuario); return {}; }));
app.put('/api/app/galeria/:projetoId/orcamentos/categorias/:categoriaId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ categoria: orcLib.renomearCategoria(...baseOrc(req), req.params.categoriaId, req.body || {}, req.licencaUsuario) })));
app.delete('/api/app/galeria/:projetoId/orcamentos/categorias/:categoriaId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => {
  const { chavesDeFotos, ...r } = orcLib.excluirCategoria(...baseOrc(req), req.params.categoriaId, req.licencaUsuario);
  for (const c of chavesDeFotos) await apagarDoArmazenamento(c);
  return r;
}));
app.post('/api/app/galeria/:projetoId/orcamentos/itens', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => ({ item: await comUrlDaFoto(orcLib.adicionarItem(...baseOrc(req), req.body || {}, req.licencaUsuario)) })));
app.put('/api/app/galeria/:projetoId/orcamentos/itens/:itemId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => ({ item: await comUrlDaFoto(orcLib.editarItem(...baseOrc(req), req.params.itemId, req.body || {}, req.licencaUsuario)) })));
app.delete('/api/app/galeria/:projetoId/orcamentos/itens/:itemId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => { for (const c of orcLib.excluirItem(...baseOrc(req), req.params.itemId, req.licencaUsuario)) await apagarDoArmazenamento(c); return {}; }));
// Fotos do orçamento (o app manda já reduzidas, como no Memorial). A primeira vira a capa.
app.post('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/fotos', exigirSessaoArquiteto, exigirRecurso('orcamentos'), upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = memLib.TIPOS_FOTO[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a foto como WebP, JPG ou PNG.' });
    if (req.file.size > memLib.LIMITE_BYTES_FOTO) return res.status(400).json({ erro: 'A foto do produto está grande demais (o app reduz sozinho; tente outra imagem).' });
    orcLib.conferirPodeReceberFoto(...baseOrc(req), req.params.itemId, req.licencaUsuario); // limites/posse ANTES de gravar
    chave = `${req.params.projetoId}/orcamento-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const { item, fotoId } = orcLib.adicionarFoto(...baseOrc(req), req.params.itemId, chave, req.licencaUsuario);
    res.json({ ok: true, fotoId, item: await comUrlDaFoto(item) });
  } catch (e) {
    await apagarDoArmazenamento(chave);
    res.status(400).json({ erro: e.message });
  }
});
// :fotoId = "capa" tira a capa (a próxima foto sobe)
app.delete('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/fotos/:fotoId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => {
  const { item, r2KeyAntiga } = orcLib.removerFoto(...baseOrc(req), req.params.itemId, req.params.fotoId === 'capa' ? null : req.params.fotoId, req.licencaUsuario);
  await apagarDoArmazenamento(r2KeyAntiga);
  return { item: await comUrlDaFoto(item) };
}));
app.post('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/fotos/:fotoId/capa', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrcAsync(async (req) => ({ item: await comUrlDaFoto(orcLib.tornarCapa(...baseOrc(req), req.params.itemId, req.params.fotoId, req.licencaUsuario)) })));
app.post('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/comentarios', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ comentario: orcLib.comentarComoArquiteto(...baseOrc(req), req.params.itemId, (req.body || {}).texto, req.licencaUsuario) })));
app.put('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/comentarios/:comId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => ({ comentario: orcLib.editarComentarioDoArquiteto(...baseOrc(req), req.params.itemId, req.params.comId, (req.body || {}).texto, req.licencaUsuario) })));
app.delete('/api/app/galeria/:projetoId/orcamentos/itens/:itemId/comentarios/:comId', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => { orcLib.excluirComentarioDoArquiteto(...baseOrc(req), req.params.itemId, req.params.comId, req.licencaUsuario); return {}; }));
app.post('/api/app/galeria/:projetoId/orcamentos/marcar-lido', exigirSessaoArquiteto, exigirRecurso('orcamentos'), rotaOrc((req) => { orcLib.marcarNovidadesLidas(...baseOrc(req), req.licencaUsuario); return {}; }));

// --------------------------------------------------------------------
// MEMORIAL DE ITENS -- lado do ARQUITETO (nov/2026): tabela por setor com foto do produto e valor. Recurso `memorial`.
// A foto vem do app já reduzida (~800 px, WebP); aqui só se confere tipo/tamanho/limite, grava e troca a antiga.
// Posse conferida em lib/memorial.js (exigirGaleriaDaLicenca).
// --------------------------------------------------------------------
// Pro arquiteto: capa em `fotoUrl`; cada extra vira { id, url } (a chave do armazenamento não sai daqui).
const comUrlDaFoto = async (item) => ({
  ...item,
  fotoUrl: item.fotoR2Key ? await storage.urlTemporaria(item.fotoR2Key) : null,
  fotosExtras: await Promise.all((Array.isArray(item.fotosExtras) ? item.fotosExtras : []).map(async (f) => ({ id: f.id, url: await storage.urlTemporaria(f.r2Key) })))
});
const apagarDoArmazenamento = async (chave) => { if (chave) { try { await storage.excluirArquivo(chave); } catch (e) { console.error('Aviso: falhou excluir do armazenamento:', e.message); } } };
// Planta do memorial pro app/cliente: troca a chave do armazenamento pela URL temporária (a chave nunca sai daqui).
const plantaMemorialComUrl = async ({ r2Key, ...resto }) => ({ ...resto, url: await storage.urlTemporaria(r2Key) });
const plantasMemorialComUrl = async (plantas) => {
  const r = {};
  for (const [setor, lista] of Object.entries(plantas || {})) r[setor] = await Promise.all((lista || []).map(plantaMemorialComUrl));
  return r;
};

app.get('/api/app/galeria/:projetoId/memorial', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const r = memLib.lerParaArquiteto(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario);
    res.json({ ok: true, ...r, itens: await Promise.all(r.itens.map(comUrlDaFoto)), plantas: await plantasMemorialComUrl(r.plantas) });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// Ambientes do memorial: lista da CONTA (vale pra todos os projetos e computadores do mesmo login). Devolve { ambientes, usos, padrao }.
const rotaAmb = (fn) => (req, res) => { try { res.json({ ok: true, ...fn(req) }); } catch (e) { res.status(400).json({ erro: e.message }); } };
app.get('/api/app/memorial/ambientes', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.lerAmbientes(CAMINHO_DADOS, req.licencaUsuario)));
app.post('/api/app/memorial/ambientes', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.adicionarAmbiente(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).nome)));
app.post('/api/app/memorial/ambientes/renomear', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.renomearAmbiente(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).de, (req.body || {}).para)));
app.post('/api/app/memorial/ambientes/mover', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.moverAmbiente(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).nome, (req.body || {}).direcao)));
app.post('/api/app/memorial/ambientes/excluir', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.excluirAmbiente(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).nome)));
app.post('/api/app/memorial/ambientes/restaurar', exigirSessaoArquiteto, exigirRecurso('memorial'), rotaAmb((req) => memLib.restaurarAmbientes(CAMINHO_DADOS, req.licencaUsuario)));
// Setores do memorial (criar, renomear, excluir -- só vazio): devolve a lista nova.
app.post('/api/app/galeria/:projetoId/memorial/setores', exigirSessaoArquiteto, exigirRecurso('memorial'), (req, res) => {
  try { res.json({ ok: true, setores: memLib.adicionarSetor(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).nome, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/setores/renomear', exigirSessaoArquiteto, exigirRecurso('memorial'), (req, res) => {
  try { res.json({ ok: true, setores: memLib.renomearSetor(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).de, (req.body || {}).para, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/setores/ordem', exigirSessaoArquiteto, exigirRecurso('memorial'), (req, res) => {
  try { res.json({ ok: true, setores: memLib.ordenarSetores(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).nomes, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/setores/excluir', exigirSessaoArquiteto, exigirRecurso('memorial'), (req, res) => {
  try { res.json({ ok: true, setores: memLib.excluirSetor(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).nome, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/itens', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try { res.json({ ok: true, item: await comUrlDaFoto(memLib.adicionarItem(CAMINHO_DADOS, req.params.projetoId, req.body || {}, req.licencaUsuario)) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.put('/api/app/galeria/:projetoId/memorial/itens/:itemId', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try { res.json({ ok: true, item: await comUrlDaFoto(memLib.editarItem(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.body || {}, req.licencaUsuario)) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.delete('/api/app/galeria/:projetoId/memorial/itens/:itemId', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const chaves = memLib.excluirItemComFotos(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.licencaUsuario);
    for (const c of chaves) await apagarDoArmazenamento(c); // capa + fotos extras
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/itens/:itemId/foto', exigirSessaoArquiteto, exigirRecurso('memorial'), upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = memLib.TIPOS_FOTO[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a foto como WebP, JPG ou PNG.' });
    if (req.file.size > memLib.LIMITE_BYTES_FOTO) return res.status(400).json({ erro: 'A foto do produto está grande demais (o app reduz sozinho; tente outra imagem).' });
    memLib.conferirPodeReceberFoto(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.licencaUsuario); // limite/posse ANTES de gravar (sem arquivo órfão)
    chave = `${req.params.projetoId}/memorial-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const { item, r2KeyAntiga } = memLib.definirFoto(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, chave, req.licencaUsuario);
    await apagarDoArmazenamento(r2KeyAntiga);
    res.json({ ok: true, item: await comUrlDaFoto(item) });
  } catch (e) {
    await apagarDoArmazenamento(chave);
    res.status(400).json({ erro: e.message });
  }
});
// Fotos EXTRAS do item (além da capa). A primeira foto de um item sem capa vira a capa; as seguintes entram na lista (até o limite por item).
app.post('/api/app/galeria/:projetoId/memorial/itens/:itemId/fotos', exigirSessaoArquiteto, exigirRecurso('memorial'), upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = memLib.TIPOS_FOTO[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a foto como WebP, JPG ou PNG.' });
    if (req.file.size > memLib.LIMITE_BYTES_FOTO) return res.status(400).json({ erro: 'A foto do produto está grande demais (o app reduz sozinho; tente outra imagem).' });
    memLib.conferirPodeReceberFotoExtra(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.licencaUsuario); // limites/posse ANTES de gravar
    chave = `${req.params.projetoId}/memorial-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const { item, fotoId } = memLib.adicionarFotoExtra(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, chave, req.licencaUsuario);
    res.json({ ok: true, fotoId, item: await comUrlDaFoto(item) });
  } catch (e) {
    await apagarDoArmazenamento(chave);
    res.status(400).json({ erro: e.message });
  }
});
app.delete('/api/app/galeria/:projetoId/memorial/itens/:itemId/fotos/:fotoId', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const { item, r2KeyAntiga } = memLib.removerFotoExtra(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.params.fotoId, req.licencaUsuario);
    await apagarDoArmazenamento(r2KeyAntiga);
    res.json({ ok: true, item: await comUrlDaFoto(item) });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/app/galeria/:projetoId/memorial/itens/:itemId/fotos/:fotoId/capa', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try { res.json({ ok: true, item: await comUrlDaFoto(memLib.tornarCapa(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.params.fotoId, req.licencaUsuario)) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
// PLANTAS do setor (etapa 2 do memorial): a imagem vai como a planta da apresentação (sem converter: linhas finas e texto),
// e os círculos numerados são uma lista só ({ itemId, x, y } em fração da imagem) que o app manda inteira depois de arrastar.
app.post('/api/app/galeria/:projetoId/memorial/plantas', exigirSessaoArquiteto, exigirRecurso('memorial'), upload.single('arquivo'), async (req, res) => {
  let chave = null;
  try {
    if (!req.file) return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });
    const extensao = memLib.TIPOS_FOTO[req.file.mimetype];
    if (!extensao) return res.status(400).json({ erro: 'Envie a planta como PNG, JPG ou WebP.' });
    if (req.file.size > memLib.LIMITE_BYTES_PLANTA) return res.status(400).json({ erro: 'A imagem da planta está grande demais (o app reduz sozinho; tente uma imagem menor).' });
    const setor = (req.body || {}).setor;
    memLib.conferirPodeReceberPlanta(CAMINHO_DADOS, req.params.projetoId, setor, req.licencaUsuario); // posse/limites ANTES de gravar (sem arquivo órfão)
    chave = `${req.params.projetoId}/memorial-planta-${crypto.randomUUID()}.${extensao}`;
    await storage.salvarArquivo(chave, req.file.buffer, req.file.mimetype);
    const planta = memLib.adicionarPlanta(CAMINHO_DADOS, req.params.projetoId, setor, { nome: (req.body || {}).nome, r2Key: chave }, req.licencaUsuario);
    res.json({ ok: true, setor, planta: await plantaMemorialComUrl(planta) });
  } catch (e) {
    await apagarDoArmazenamento(chave);
    res.status(400).json({ erro: e.message });
  }
});
app.put('/api/app/galeria/:projetoId/memorial/plantas/:plantaId', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try { res.json({ ok: true, planta: await plantaMemorialComUrl(memLib.renomearPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, (req.body || {}).nome, req.licencaUsuario)) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.put('/api/app/galeria/:projetoId/memorial/plantas/:plantaId/marcas', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const planta = memLib.definirMarcasDaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, (req.body || {}).marcas, req.licencaUsuario);
    res.json({ ok: true, planta: { id: planta.id, marcas: planta.marcas } });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// Textos em cima da planta do setor (a lista completa substitui a anterior). Devolve só o que foi guardado (já validado).
app.put('/api/app/galeria/:projetoId/memorial/plantas/:plantaId/textos', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const planta = memLib.definirTextosDaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, (req.body || {}).textos, req.licencaUsuario);
    res.json({ ok: true, planta: { id: planta.id, textos: planta.textos } });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// Tamanho dos círculos numerados da planta (um valor só, fração da largura da planta).
app.put('/api/app/galeria/:projetoId/memorial/plantas/:plantaId/tamanho-marcas', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const planta = memLib.definirTamanhoMarcasDaPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, (req.body || {}).tamanho, req.licencaUsuario);
    res.json({ ok: true, planta: { id: planta.id, tamanhoMarcas: planta.tamanhoMarcas } });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.delete('/api/app/galeria/:projetoId/memorial/plantas/:plantaId', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const chave = memLib.excluirPlanta(CAMINHO_DADOS, req.params.projetoId, req.params.plantaId, req.licencaUsuario);
    await apagarDoArmazenamento(chave);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
// Modo de exibição do setor: 'lista' ou 'cards'. Devolve { modos } (todos os setores).
app.post('/api/app/galeria/:projetoId/memorial/setores/modo', exigirSessaoArquiteto, exigirRecurso('memorial'), (req, res) => {
  try { res.json({ ok: true, modos: memLib.definirModoSetor(CAMINHO_DADOS, req.params.projetoId, (req.body || {}).nome, (req.body || {}).modo, req.licencaUsuario) }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
app.delete('/api/app/galeria/:projetoId/memorial/itens/:itemId/foto', exigirSessaoArquiteto, exigirRecurso('memorial'), async (req, res) => {
  try {
    const { item, r2KeyAntiga } = memLib.definirFoto(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, null, req.licencaUsuario);
    await apagarDoArmazenamento(r2KeyAntiga);
    res.json({ ok: true, item: await comUrlDaFoto(item) });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// ====================================================================
// PASTA DE ORÇAMENTOS -- lado do CLIENTE FINAL (página /orcamentos?o=<link>, login próprio). A sessão daqui NÃO abre a
// Pasta Cliente e a de lá NÃO abre isto (listas de sessão separadas, header diferente).
// ====================================================================
app.get('/api/orcamentos/:linkToken/info-publica', async (req, res) => {
  const g = await orcamentosDisponiveis(req.params.linkToken);
  if (!g) {
    if (await orcamentosVencidos(req.params.linkToken)) return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL, indisponivel: true });
    return res.status(404).json({ erro: 'Link não encontrado.' });
  }
  let iconeUrl = null;
  try {
    const pers = galeria.resolverPersonalizacao(galeria.lerEstado(CAMINHO_DADOS), g);
    if (pers.iconeExibir && pers.iconeR2Key) iconeUrl = await storage.urlTemporaria(pers.iconeR2Key);
  } catch (e) { /* sem ícone: a página usa o padrão */ }
  const cores = galeria.coresEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), g.licencaUsuario);
  const temaProjeto = (await recursosDoDono(g)).paginaProjeto === true ? galeria.temaDoProjeto(g) : null;
  res.json({ nomeProjeto: g.nomeProjeto, iconeUrl, cores, temaProjeto, semLogin: orcLib.entraSemLogin(CAMINHO_DADOS, req.params.linkToken) });
});

app.post('/api/orcamentos/:linkToken/login', limitarPorIP, async (req, res) => {
  const dono = await orcamentosDisponiveis(req.params.linkToken);
  if (!dono) {
    if (await orcamentosVencidos(req.params.linkToken)) return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL, indisponivel: true });
    return res.status(404).json({ erro: 'Link não encontrado.' });
  }
  try {
    const { usuario, senha } = req.body || {};
    const token = orcLib.loginCliente(CAMINHO_DADOS, req.params.linkToken, usuario, senha);
    registrarAtividade(req, 'orcamentos_login', dono.licencaUsuario, dono.projetoId);
    res.json({ ok: true, token });
  } catch (e) {
    registrarAtividade(req, 'orcamentos_login_falha', dono.licencaUsuario, dono.projetoId);
    res.status(401).json({ erro: e.message });
  }
});

async function exigirSessaoOrcamento(req, res, next) {
  try {
    req.donoOrcamento = await orcamentosDisponiveis(req.params.linkToken);
  } catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  if (!req.donoOrcamento) {
    if (await orcamentosVencidos(req.params.linkToken)) return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL, indisponivel: true });
    return res.status(403).json({ erro: 'Esta pasta de orçamentos não está disponível no momento.' });
  }
  const token = req.headers['x-orcamento-token'];
  if (!orcLib.entraSemLogin(CAMINHO_DADOS, req.params.linkToken) && !(token && orcLib.validarTokenCliente(CAMINHO_DADOS, req.params.linkToken, token))) {
    return res.status(401).json({ erro: 'Faça login de novo.' });
  }
  next();
}
const rotaOrcCliente = (fn) => (req, res) => {
  try { res.json(Object.assign({ ok: true }, fn(req))); } catch (e) { res.status(400).json({ erro: e.message }); }
};
app.get('/api/orcamentos/:linkToken/itens', exigirSessaoOrcamento, rotaOrcAsync(async (req) => {
  const lista = orcLib.listarParaCliente(CAMINHO_DADOS, req.params.linkToken);
  // fotos: o cliente recebe só endereços temporários, nunca a chave do armazenamento
  lista.itens = await Promise.all(lista.itens.map(async ({ fotoR2Key, fotosExtras, ...i }) => Object.assign(i, {
    fotos: await Promise.all([fotoR2Key, ...fotosExtras.map((f) => f.r2Key)].filter(Boolean).map((k) => storage.urlTemporaria(k)))
  })));
  const g = req.donoOrcamento; // já conferido ao vivo no middleware
  const estadoPerfil = galeria.lerEstado(CAMINHO_DADOS);
  // nome e contatos do escritório: alimentam o balão de ajuda (atalho do WhatsApp) da página de orçamentos
  return Object.assign(lista, g ? { nomeEscritorio: galeria.nomeEscritorioDaLicenca(estadoPerfil, g.licencaUsuario), contatosEscritorio: galeria.contatosEscritorioDaLicenca(estadoPerfil, g.licencaUsuario), coresEscritorio: galeria.coresEscritorioDaLicenca(estadoPerfil, g.licencaUsuario) } : {});
}));
app.put('/api/orcamentos/:linkToken/itens/:itemId/status', exigirSessaoOrcamento, rotaOrcCliente((req) => orcLib.mudarStatusCliente(CAMINHO_DADOS, req.params.linkToken, req.params.itemId, (req.body || {}).status)));
app.post('/api/orcamentos/:linkToken/itens/:itemId/comentarios', exigirSessaoOrcamento, rotaOrcCliente((req) => ({ comentario: orcLib.comentarCliente(CAMINHO_DADOS, req.params.linkToken, req.params.itemId, (req.body || {}).texto) })));

// ====================================================================
// ROTAS DO CLIENTE FINAL (público, via link -- nunca vê o servidor de
// licenças, só entra com o login que o arquiteto configurou)
// ====================================================================

// Info pública, sem precisar estar logado -- só o necessário pra tela de
// login já mostrar o nome do projeto e o ícone personalizado (se tiver).
// Nada sensível aqui (nem usuário, nem senha, nem fotos).
app.get('/api/cliente/:linkToken/info-publica', async (req, res) => {
  const g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
  if (!g) return res.status(404).json({ erro: 'Link não encontrado.' });
  const iconeUrl = (g.iconePersonalizado && g.iconePersonalizado.r2Key) ? await storage.urlTemporaria(g.iconePersonalizado.r2Key) : null;
  // `novoVisual`: o dono tem o recurso "Página do projeto" -> a página (inclusive o login) usa o tema claro/escuro novo.
  const cores = galeria.coresEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), g.licencaUsuario); // cor de destaque da conta: a tela de login já nasce com ela
  const indisponivel = await galeriaIndisponivel(g); // assinatura do escritório vencida: a tela de login avisa e não deixa entrar
  const novoVisual = (await recursosDoDono(g)).paginaProjeto === true;
  res.json({ nomeProjeto: g.nomeProjeto, iconeUrl, semLogin: g.exigirLogin === false, novoVisual, cores, temaProjeto: novoVisual ? galeria.temaDoProjeto(g) : null, indisponivel, ...(indisponivel ? { aviso: MSG_PASTA_INDISPONIVEL } : {}) });
});

app.post('/api/cliente/:linkToken/login', limitarPorIP, async (req, res) => {
  try {
    const donoDoLink = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (donoDoLink && await galeriaIndisponivel(donoDoLink)) return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL, indisponivel: true });
  } catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  try {
    const { usuario, senha } = req.body || {};
    const token = galeria.loginCliente(CAMINHO_DADOS, req.params.linkToken, usuario, senha);
    const dono = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (dono) registrarAtividade(req, 'cliente_login', dono.licencaUsuario, dono.projetoId);
    res.json({ ok: true, token });
  } catch (e) {
    try { const dono = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken); if (dono) registrarAtividade(req, 'cliente_login_falha', dono.licencaUsuario, dono.projetoId); } catch (e2) { /* só o registro */ }
    res.status(401).json({ erro: e.message });
  }
});

async function exigirSessaoCliente(req, res, next) {
  try {
    const donoDoLink = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (donoDoLink && await galeriaIndisponivel(donoDoLink)) return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL, indisponivel: true });
  } catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  const token = req.headers['x-cliente-token'];
  const sessao = token ? galeria.sessaoCliente(CAMINHO_DADOS, req.params.linkToken, token) : null;
  if (!sessao) {
    if (!galeria.entraSemLogin(CAMINHO_DADOS, req.params.linkToken, token)) return res.status(401).json({ erro: 'Faça login de novo.' });
    req.semLogin = true; // o arquiteto desligou o login deste link
  }
  req.somenteLeitura = !!(sessao && sessao.escritorio === true); // aberta pelo dashboard (modo escritório): só olha
  next();
}
// Aprovar/comentar não valem em modo escritório: o arquiteto nunca registra uma decisão no lugar do cliente.
function exigirQueNaoSejaLeitura(req, res, next) {
  if (req.somenteLeitura) return res.status(403).json({ erro: 'Modo escritório: só visualização (aprovar e comentar são do cliente).' });
  next();
}

// ====================================================================
// APRESENTAÇÃO (lousa do modo escritório): o arquiteto abre a pasta pelo dashboard e apresenta o projeto numa lousa com ponteiro, caneta e anotações.
// Só vale pra sessão de ESCRITÓRIO (nunca pro cliente final). As atas ficam só pro escritório (o cliente nunca as recebe).
// ====================================================================
function exigirEscritorio(req, res, next) {
  if (!req.somenteLeitura) return res.status(403).json({ erro: 'Só o escritório (abrindo a pasta pelo dashboard) usa a apresentação.' });
  next();
}
const STATUS_DRIVE = { 'link-invalido': 400, 'nao-compartilhado': 422, 'grande-demais': 413, demorou: 504 };
// O arquivo (PDF ou imagem) de um documento do hub, buscado no Google Drive pelo servidor (o navegador não lê o Drive direto).
app.get('/api/cliente/:linkToken/apresentar/documento/:docId', exigirSessaoCliente, exigirEscritorio, async (req, res) => {
  try {
    const g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    const doc = g && ((g.hub && g.hub.documentos) || []).find((d) => d.id === req.params.docId);
    if (!doc) return res.status(404).json({ erro: 'Documento não encontrado.' });
    const r = await driveLib.baixar(doc.url, { base: process.env.RENDERIA_DRIVE_URL_BASE || undefined });
    res.setHeader('Content-Type', r.tipo);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(r.buffer);
  } catch (e) {
    res.status(STATUS_DRIVE[e.codigo] || 502).json({ erro: e.message || 'Não consegui buscar o arquivo.', motivo: e.codigo || 'falha' });
  }
});
// Salva a ata da reunião (anotações + prints). Prints chegam como imagens JPEG/PNG em base64; cada uma é conferida pelos bytes.
app.post('/api/cliente/:linkToken/reunioes', exigirSessaoCliente, exigirEscritorio, async (req, res) => {
  const gravados = [];
  try {
    const dados = reunioesLib.validarDados(req.body);
    const g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (!g) return res.status(404).json({ erro: 'Link não encontrado.' });
    const brutos = (req.body && Array.isArray(req.body.prints)) ? req.body.prints : [];
    const imagens = brutos.map((p) => {
      const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec((p && p.imagem) || '');
      if (!m) throw new Error('Imagem do print inválida (use JPEG ou PNG).');
      const buf = Buffer.from(m[2], 'base64');
      if (!buf.length || buf.length > 6 * 1024 * 1024) throw new Error('Cada print pode ter até 6 MB.');
      const ehPng = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const ehJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      if (!(ehPng || ehJpg)) throw new Error('O arquivo do print não é uma imagem válida.');
      return { buf, tipo: ehPng ? 'image/png' : 'image/jpeg', ext: ehPng ? 'png' : 'jpg' };
    });
    if (travaDoEspacoLigada() && imagens.length) {
      try { conferirEspaco(g.licencaUsuario, await limiteEspacoDaConta(g.licencaUsuario), imagens.reduce((s, i) => s + i.buf.length, 0)); }
      catch (e) { if (e instanceof espacoLib.ErroEspaco) return responderEspacoCheio(res, e); throw e; }
    }
    const pasta = crypto.randomBytes(8).toString('hex');
    const prints = [];
    for (let i = 0; i < imagens.length; i++) {
      const chave = `reunioes/${g.projetoId.replace(/[^A-Za-z0-9_-]/g, '_')}/${pasta}/print-${i + 1}.${imagens[i].ext}`;
      await storage.salvarArquivo(chave, imagens[i].buf, imagens[i].tipo);
      gravados.push(chave);
      prints.push({ rotulo: dados.rotulosDosPrints[i] || `Print ${i + 1}`, r2Key: chave });
    }
    const { reuniao } = reunioesLib.adicionar(CAMINHO_DADOS, req.params.linkToken, dados, prints);
    registrarAtividade(req, 'reuniao_salva', g.licencaUsuario, g.projetoId, `${prints.length} print(s)`);
    res.json({ ok: true, reuniao: { id: reuniao.id, titulo: reuniao.titulo, encerrouEm: reuniao.encerrouEm, prints: prints.length } });
  } catch (e) {
    for (const chave of gravados) { try { await storage.excluirArquivo(chave); } catch (e2) { /* sobra de arquivo é só lixo */ } }
    res.status(400).json({ erro: e.message });
  }
});

app.get('/api/cliente/:linkToken/galeria', exigirSessaoCliente, async (req, res) => {
  try {
    let g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (!g) return res.status(404).json({ erro: 'Link não encontrado.' });
    if (!req.somenteLeitura) {
      // Cliente de verdade: no primeiro acesso nasce a "foto base" das novidades; cada acesso entra no registro (no máx. 1 a cada 30 min).
      if (galeria.garantirBaseVistoCliente(CAMINHO_DADOS, req.params.linkToken)) g = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
      registrarAtividade(req, 'cliente_abriu', g.licencaUsuario, g.projetoId);
    }
    // O que o escritório deixou oculto não sai para o cliente; no modo escritório vem tudo (para apresentar na reunião).
    // "Ver como o cliente" (barra do modo escritório): a mesma visão dele, sem pedir a senha e sem contar como visita.
    const comoCliente = req.somenteLeitura && req.query.comoCliente === '1';
    const visao = ocultos.visaoDoCliente(g);
    const resultado = await galeriaComUrls(req.somenteLeitura && !comoCliente ? g : visao);
    resultado.fotos = resultado.fotos.filter((f) => !f.arquivada); // cliente nunca vê arquivadas
    delete resultado.meta; // etiquetas do dashboard (arquitetos etc.) são do escritório
    delete resultado.pedidosPost; // posts do escritório
    delete resultado.postsNuvem; delete resultado.postsNuvemExcluidos;
    delete resultado.clienteUsuario; // a página não usa; com o login desligado quem só tem o link não deve ficar sabendo o usuário
    delete resultado.exigirLogin;
    if (req.semLogin) resultado.semLogin = true;
    // Controle interno de avisos (quem o escritório já avisou sobre cada documento) é SÓ do escritório: nunca sai pro cliente final.
    // O mesmo vale pro registro de fotos que ainda não tem link (e pro caminho da pasta dele).
    if (resultado.hub && Array.isArray(resultado.hub.documentos)) resultado.hub = { ...resultado.hub, documentos: hubLib.documentosParaCliente(resultado.hub.documentos) };
    delete resultado.vistoCliente;
    resultado.novidadesCliente = galeria.novidadesDoCliente(visao); // bolinhas: o que mudou desde que o CLIENTE abriu cada aba (o escritório vê o mesmo, só lendo)
    if (req.somenteLeitura) resultado.modoEscritorio = true;
    if (comoCliente) resultado.comoCliente = true;
    res.json(resultado);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// O cliente abriu uma aba (Projeto executivo, Memorial...): a bolinha dela some. Em modo escritório não grava nada.
app.post('/api/cliente/:linkToken/visto', exigirSessaoCliente, (req, res) => {
  if (req.somenteLeitura) return res.json({ ok: true, ignorado: true });
  try { galeria.marcarVistoCliente(CAMINHO_DADOS, req.params.linkToken, (req.body || {}).secao); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

app.post('/api/cliente/:linkToken/fotos/:fotoId/comentar', exigirSessaoCliente, exigirQueNaoSejaLeitura, async (req, res) => {
  try {
    const { texto, desenhoDataUrl } = req.body || {};
    let desenhoR2Key = null;
    if (desenhoDataUrl && desenhoDataUrl.startsWith('data:image/png;base64,')) {
      const buffer = Buffer.from(desenhoDataUrl.split(',')[1], 'base64');
      desenhoR2Key = `${req.params.linkToken}/comentarios/${crypto.randomUUID()}.png`;
      await storage.salvarArquivo(desenhoR2Key, buffer, 'image/png');
    }
    galeria.comentarFoto(CAMINHO_DADOS, req.params.linkToken, req.params.fotoId, { texto, desenhoR2Key });
    const dono = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (dono) registrarAtividade(req, 'cliente_comentou', dono.licencaUsuario, dono.projetoId);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.post('/api/cliente/:linkToken/documentos/:docId/comentar', exigirSessaoCliente, exigirQueNaoSejaLeitura, (req, res) => {
  try {
    const comentario = galeria.comentarDocumento(CAMINHO_DADOS, req.params.linkToken, req.params.docId, (req.body || {}).texto);
    const dono = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (dono) registrarAtividade(req, 'cliente_comentou', dono.licencaUsuario, dono.projetoId);
    res.json({ ok: true, comentario });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// Editar (PUT) e apagar (DELETE) observações: o cliente nas próprias, pelo link.
async function mudarObservacao(res, fazer) {
  try {
    const r = fazer();
    if (r.desenhoR2Key) await apagarDoArmazenamento(r.desenhoR2Key);
    res.json({ ok: true, comentario: r.comentario });
  } catch (e) { res.status(400).json({ erro: e.message }); }
}
const textoDoPedido = (req) => (req.method === 'DELETE' ? null : String((req.body || {}).texto || ''));
['fotos', 'documentos'].forEach((tipo) => ['put', 'delete'].forEach((metodo) => {
  app[metodo](`/api/cliente/:linkToken/${tipo}/:alvoId/comentarios/:comId`, exigirSessaoCliente, exigirQueNaoSejaLeitura, (req, res) =>
    mudarObservacao(res, () => galeria.comentarioPeloCliente(CAMINHO_DADOS, req.params.linkToken, { tipo, alvoId: req.params.alvoId, comentarioId: req.params.comId, texto: textoDoPedido(req) })));
  app[metodo](`/api/app/galeria/:projetoId/${tipo}/:alvoId/comentarios/:comId`, exigirSessaoArquiteto, (req, res) =>
    mudarObservacao(res, () => galeria.comentarioPeloArquiteto(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, { tipo, alvoId: req.params.alvoId, comentarioId: req.params.comId, texto: textoDoPedido(req) })));
}));

app.post('/api/cliente/:linkToken/fotos/:fotoId/aprovar', exigirSessaoCliente, exigirQueNaoSejaLeitura, (req, res) => {
  try {
    const { aprovada } = req.body || {};
    galeria.aprovarFoto(CAMINHO_DADOS, req.params.linkToken, req.params.fotoId, aprovada !== false);
    const dono = galeria.buscarGaleriaPorLinkToken(CAMINHO_DADOS, req.params.linkToken);
    if (dono) registrarAtividade(req, aprovada !== false ? 'cliente_aprovou' : 'cliente_desaprovou', dono.licencaUsuario, dono.projetoId);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// ====================================================================
// DASHBOARD ONLINE (nov/2026) -- senha mestra por conta, lista de projetos com etiquetas e abertura "modo escritório".
// ====================================================================
const MSG_DASHBOARD_SEM_RECURSO = 'O Dashboard online não está incluído na licença deste escritório no momento.';
const MSG_DASHBOARD_VENCIDO = 'A assinatura deste escritório está vencida. Renove para voltar a acessar o Dashboard online (nada foi apagado).';
const respostaDashboard = (sit) => (sit === 'vencida' ? { erro: MSG_DASHBOARD_VENCIDO, indisponivel: true } : { erro: MSG_DASHBOARD_SEM_RECURSO, recurso: 'paginaProjeto' });
async function exigirSessaoDashboard(req, res, next) {
  const licenca = dashLib.validarSessao(CAMINHO_DADOS, req.params.linkDash, req.headers['x-dashboard-token']);
  if (!licenca) return res.status(401).json({ erro: 'Entre de novo com a senha mestra.' });
  try { const sit = await situacaoDoDashboard(licenca); if (sit !== 'ok') return res.status(403).json(respostaDashboard(sit)); }
  catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  req.licencaConta = licenca;
  next();
}
const rotaDash = (fn) => async (req, res) => {
  try { res.json(Object.assign({ ok: true }, await fn(req))); } catch (e) { res.status(400).json({ erro: e.message }); }
};

app.get('/api/dashboard/:linkDash/info-publica', (req, res) => {
  if (!dashLib.linkExiste(CAMINHO_DADOS, req.params.linkDash)) return res.status(404).json({ erro: 'Link não encontrado.' });
  res.json({ ok: true });
});
app.post('/api/dashboard/:linkDash/login', limitarPorIP, async (req, res) => {
  const dono = dashLib.licencaDoLink(CAMINHO_DADOS, req.params.linkDash);
  try { const sit = dono ? await situacaoDoDashboard(dono) : 'ok'; if (sit !== 'ok') return res.status(403).json(respostaDashboard(sit)); }
  catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  try {
    const token = dashLib.login(CAMINHO_DADOS, req.params.linkDash, (req.body || {}).senha);
    if (dono) registrarAtividade(req, 'dashboard_login', dono, null);
    res.json({ ok: true, token });
  } catch (e) {
    if (dono) registrarAtividade(req, 'dashboard_login_falha', dono, null);
    res.status(401).json({ erro: e.message });
  }
});
app.post('/api/dashboard/:linkDash/sair', exigirSessaoDashboard, rotaDash((req) => { dashLib.sair(CAMINHO_DADOS, req.params.linkDash, req.headers['x-dashboard-token']); return {}; }));
app.get('/api/dashboard/:linkDash/projetos', exigirSessaoDashboard, rotaDash(async (req) => {
  const projetos = await Promise.all(dashLib.listarProjetos(CAMINHO_DADOS, req.licencaConta).map(async ({ capaR2Key, ...p }) => ({ ...p, capaUrl: capaR2Key ? await storage.urlTemporaria(capaR2Key) : null })));
  const perfil = galeria.resolverPersonalizacao(galeria.lerEstado(CAMINHO_DADOS), { licencaUsuario: req.licencaConta });
  const iconeUrl = (perfil.iconeR2Key) ? await storage.urlTemporaria(perfil.iconeR2Key) : null;
  let espaco = null;
  try { espaco = await resumoDoEspaco(req.licencaConta); } catch (e) { /* a lista vale mais que a barra */ }
  return { projetos, iconeUrl, catalogo: dashLib.catalogoDaConta(CAMINHO_DADOS, req.licencaConta), espaco };
}));
// Aba "Prazos": em que etapa está cada projeto, com quem, e o que está atrasado. Só nas contas com as Tarefas ligadas.
app.get('/api/dashboard/:linkDash/prazos', exigirSessaoDashboard, rotaDash(async (req) => {
  const contas = contasComProjetos();
  let liga = contas.includes(String(req.licencaConta).toLowerCase());
  if (!liga) { const r = (await recursosDono.obterEstado(req.licencaConta, null, true)).recursos; liga = recursoFinanceiro(r) || (contas.includes('*') && (r === null || !!r.obra)); }
  return liga ? { ligado: true, ...projetosLib.prazos(CAMINHO_DADOS, req.licencaConta) } : { ligado: false, projetos: [] };
}));
// Listas da conta (arquitetos, tipos, situações): cadastrar um nome novo / remover um que ninguém usa. Valem pra todos os projetos.
app.post('/api/dashboard/:linkDash/catalogo', exigirSessaoDashboard, rotaDash((req) => dashLib.adicionarAoCatalogo(CAMINHO_DADOS, req.licencaConta, (req.body || {}).lista, (req.body || {}).nome, { reviver: true }))); // aqui é sempre a pessoa digitando
app.post('/api/dashboard/:linkDash/catalogo/excluir', exigirSessaoDashboard, rotaDash((req) => dashLib.excluirEmTudo(CAMINHO_DADOS, req.licencaConta, (req.body || {}).lista, (req.body || {}).nome)));
app.post('/api/dashboard/:linkDash/catalogo/renomear', exigirSessaoDashboard, rotaDash((req) => dashLib.renomearEmTudo(CAMINHO_DADOS, req.licencaConta, (req.body || {}).lista, (req.body || {}).de, (req.body || {}).para)));
app.post('/api/dashboard/:linkDash/catalogo/remover', exigirSessaoDashboard, rotaDash((req) => dashLib.removerDoCatalogo(CAMINHO_DADOS, req.licencaConta, (req.body || {}).lista, (req.body || {}).chave)));
app.put('/api/dashboard/:linkDash/projetos/:projetoId/meta', exigirSessaoDashboard, rotaDash((req) => ({ meta: dashLib.definirMeta(CAMINHO_DADOS, req.licencaConta, req.params.projetoId, req.body || {}) })));
app.post('/api/dashboard/:linkDash/projetos/:projetoId/abrir', exigirSessaoDashboard, rotaDash((req) => {
  const r = dashLib.abrirComoEscritorio(CAMINHO_DADOS, req.licencaConta, req.params.projetoId);
  registrarAtividade(req, 'escritorio_abriu', req.licencaConta, req.params.projetoId);
  return r;
}));

// Lado do ARQUITETO (app): senha mestra, link e etiquetas. Recurso da licença: o mesmo da Página do projeto (nível Completo).
app.get('/api/app/dashboard', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.infoDaConta(CAMINHO_DADOS, req.licencaUsuario)));
app.put('/api/app/dashboard/senha', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => {
  const r = dashLib.definirSenha(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).senha);
  registrarAtividade(req, 'dashboard_senha_trocada', req.licencaUsuario, null);
  return r;
}));

// ====================================================================
// EXCLUIR A PASTA DO CLIENTE INTEIRA (LGPD: eliminação) e REGISTRO DE ATIVIDADES -- só o dono (posse pela sessão).
// Exclusão: confirmação pelo NOME do projeto (o app pede pra digitar), backup na hora (por segurança: fica 60 dias), apaga TODOS os
// arquivos do projeto no armazenamento e só então o cadastro. Se algum arquivo não puder ser apagado, nada é removido e dá pra tentar de novo.
// ====================================================================
app.delete('/api/app/galeria/:projetoId', exigirSessaoArquiteto, async (req, res) => {
  try {
    const { nomeProjeto, chaves } = galeria.chavesDoProjeto(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario);
    const confirmacao = String((req.body || {}).confirmacao || '').trim().toLowerCase();
    if (!confirmacao || confirmacao !== String(nomeProjeto).trim().toLowerCase()) return res.status(400).json({ erro: 'A confirmação não confere com o nome do projeto. Nada foi excluído.' });
    try { await backup.criarAgora(CAMINHO_DADOS, 'antes-de-excluir'); } catch (e) { console.error('Backup antes de excluir FALHOU:', e.message); }
    const falhas = [];
    for (const chave of chaves) { try { await storage.excluirArquivo(chave); } catch (e) { falhas.push(chave); } }
    if (falhas.length) return res.status(502).json({ erro: `${falhas.length} de ${chaves.length} arquivos não puderam ser apagados agora. Nada foi removido do cadastro: tente de novo em alguns minutos.` });
    galeria.removerGaleria(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario);
    atividades.apagarDoProjeto(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId);
    registrarAtividade(req, 'pasta_excluida', req.licencaUsuario, null, nomeProjeto);
    res.json({ ok: true, arquivosApagados: chaves.length });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// Lista as Pastas do Cliente da CONTA (todas as da licença, de qualquer computador da equipe). O app compara com os projetos que tem e mostra as
// que ficaram SEM projeto na lista daquele computador (ex.: projeto removido do app, ou criado em outro computador). Só dados de identificação e
// tamanho: nunca link, senha, nem conteúdo. Qualquer nível de licença (é manutenção da própria conta, não um recurso).
app.get('/api/app/galerias', exigirSessaoArquiteto, (req, res) => {
  try {
    const estado = galeria.lerEstado(CAMINHO_DADOS);
    const galerias = estado.galerias.filter((g) => g.licencaUsuario === req.licencaUsuario).map((g) => ({
      projetoId: g.projetoId, nomeProjeto: g.nomeProjeto, criadoEm: g.criadoEm || null, atualizadoEm: g.atualizadoEm || null,
      nFotos: (g.fotos || []).length, nPlantas: (g.plantas || []).length, nDocumentos: ((g.hub && g.hub.documentos) || []).length,
      // dez/2026: pastas com o MESMO nome (projeto repetido) só se distinguem pelo que têm dentro
      nExecutivo: ((g.hub && g.hub.documentos) || []).filter((d) => d.secao === 'executivo').length, nMemorial: ((g.memorial && g.memorial.itens) || []).length,
      nOrcamentos: ((g.orcamentos && g.orcamentos.itens) || []).length, nNotas: (g.notas || []).length,
      nPosts: (g.postsNuvem || []).length, nPlantasMemorial: Object.values((g.memorial && g.memorial.plantas) || {}).reduce((s, l) => s + (Array.isArray(l) ? l.length : 0), 0),
      nObra: (g.obraRelatorios || []).length + (g.obraControle || []).length + (g.enviosObra || []).length, nVisitas: (g.acompanhamento || []).length + (g.reunioes || []).length, temBriefing: !!g.briefing,
      temTarefas: /^[\w-]+$/.test(String(g.projetoId)) && fs.existsSync(path.join(projetosLib.pastaDaConta(CAMINHO_DADOS, req.licencaUsuario), g.projetoId + '.json'))
    }));
    res.json({ ok: true, galerias });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});

// O programa conta, uma vez por computador, quais projetos já tiveram pasta: os que não têm mais foram excluídos (antes de o servidor lembrar disso).
// Só vale para a própria conta e não devolve nada: não dá para descobrir por aqui se um projeto de outra conta existe.
app.post('/api/app/galerias/excluidas', exigirSessaoArquiteto, (req, res) => {
  try { galeria.informarExcluidas(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).ids); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});

// Registro de atividades: com ?projetoId = daquele projeto; sem = da conta (acessos ao dashboard, exclusões). Só o que é da PRÓPRIA conta.
app.get('/api/app/atividades', exigirSessaoArquiteto, (req, res) => {
  res.json({ ok: true, atividades: atividades.listar(CAMINHO_DADOS, { licenca: req.licencaUsuario, projetoId: req.query.projetoId || null, limite: req.query.limite }) });
});
app.get('/api/app/dashboard/projetos', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => ({
  projetos: dashLib.listarProjetos(CAMINHO_DADOS, req.licencaUsuario).map(({ projetoId, nome, meta, definidas }) => ({ projetoId, nome, meta, definidas })),
  catalogo: dashLib.catalogoDaConta(CAMINHO_DADOS, req.licencaUsuario)
})));
app.post('/api/app/dashboard/catalogo', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.adicionarAoCatalogo(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).lista, (req.body || {}).nome, { reviver: (req.body || {}).reviver === true })));
app.post('/api/app/dashboard/catalogo/excluir', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.excluirEmTudo(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).lista, (req.body || {}).nome)));
app.post('/api/app/dashboard/catalogo/renomear', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.renomearEmTudo(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).lista, (req.body || {}).de, (req.body || {}).para)));
app.post('/api/app/dashboard/catalogo/remover', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.removerDoCatalogo(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).lista, (req.body || {}).chave)));
app.put('/api/app/dashboard/tipo-tag', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => dashLib.definirTipoTag(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).tipoTag)));
app.put('/api/app/galeria/:projetoId/meta', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaDash((req) => ({ meta: dashLib.definirMeta(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, req.body || {}) })));

// ====================================================================
// REGISTRO DE FOTOS PELO CELULAR (etapa 5B). A mesma tela de envio tem duas portas: o DASHBOARD (sessão da senha mestra +
// projeto da conta) e o LINK DO PROJETO (só envia fotos daquele projeto; não expira; o escritório desativa ou troca).
// As fotos ficam no armazenamento só até um computador com o RENDERIA confirmar que baixou (+ 1 dia). Ver lib/envios-obra.js.
// ====================================================================
// Limite próprio das portas de envio: um registro manda muitas fotos seguidas (o limite de login, de 20/min, travaria o envio).
const pedidosDeEnvio = new Map();
function limitarEnvios(req, res, next) {
  const agora = Date.now();
  // por porta E aparelho: atrás do Render o req.ip é o do intermediário, e um limite só por ele seria dividido entre todos os escritórios
  const quem = `${req.params.linkEnvio || req.params.linkDash || req.params.linkAcomp || req.params.linkObra || ''}|${ipDaRequisicao(req)}`;
  const r = pedidosDeEnvio.get(quem) || { n: 0, desde: agora };
  if (agora - r.desde > 60000) { r.n = 0; r.desde = agora; }
  r.n++;
  pedidosDeEnvio.set(quem, r);
  if (pedidosDeEnvio.size > 5000) pedidosDeEnvio.clear();
  if (r.n > 240) return res.status(429).json({ erro: 'Muitos envios em pouco tempo. Aguarde um minuto.' });
  next();
}
const rotaEnvio = (fn) => async (req, res) => {
  try { res.json(Object.assign({ ok: true }, await fn(req))); } catch (e) { res.status(e.status || 400).json({ erro: e.message }); }
};
async function portaDoLink(req, res, next) {
  const achado = enviosLib.resolverLink(CAMINHO_DADOS, req.params.linkEnvio);
  if (!achado) return res.status(404).json({ erro: 'Este link de envio não vale mais. Peça um novo ao escritório.' });
  try { if ((await situacaoDoDashboard(achado.licencaUsuario)) !== 'ok') return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL }); }
  catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  req.envioAlvo = Object.assign({ origem: 'link' }, achado);
  next();
}
function portaDoDashboard(req, res, next) {
  const g = galeria.lerEstado(CAMINHO_DADOS).galerias.find((x) => x.projetoId === req.params.projetoId && x.licencaUsuario === req.licencaConta);
  if (!g) return res.status(404).json({ erro: 'Projeto não encontrado nesta conta.' });
  req.envioAlvo = { origem: 'dashboard', projetoId: g.projetoId, licencaUsuario: g.licencaUsuario, nomeProjeto: g.nomeProjeto };
  next();
}
const uploadDeObra = multer({ storage: multer.memoryStorage(), limits: { fileSize: enviosLib.LIMITE_BYTES_FOTO } });
function receberArquivoDeObra(req, res, next) {
  uploadDeObra.single('arquivo')(req, res, (e) => (e ? res.status(e.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ erro: e.code === 'LIMIT_FILE_SIZE' ? 'Essa foto ficou grande demais.' : 'Não consegui receber a foto.' }) : exigirEspacoDoDono(req, res, next)));
}
const ehJpeg = (b) => !!b && b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

function rotasDeEnvio(prefixo, portas) {
  const alvo = (req) => req.envioAlvo;
  app.get(prefixo, ...portas, rotaEnvio((req) => {
    const estado = galeria.lerEstado(CAMINHO_DADOS);
    return {
      nomeProjeto: alvo(req).nomeProjeto, nomeEscritorio: galeria.nomeEscritorioDaLicenca(estado, alvo(req).licencaUsuario),
      envios: enviosLib.listarDoProjeto(CAMINHO_DADOS, alvo(req).projetoId, alvo(req).licencaUsuario),
      limites: { fotosPorEnvio: enviosLib.LIMITE_FOTOS_POR_ENVIO }
    };
  }));
  app.post(`${prefixo}/registros`, ...portas, rotaEnvio((req) => ({
    envio: enviosLib.criarEnvio(CAMINHO_DADOS, alvo(req).projetoId, Object.assign({}, req.body, { origem: alvo(req).origem }), alvo(req).licencaUsuario)
  })));
  app.post(`${prefixo}/registros/:envioId/fotos`, ...portas, receberArquivoDeObra, rotaEnvio(async (req) => {
    if (!req.file || !ehJpeg(req.file.buffer)) throw new enviosLib.ErroEnvio('A foto não chegou como imagem JPEG.');
    const { projetoId, licencaUsuario } = alvo(req);
    const chave = (req.body || {}).chave;
    const pode = enviosLib.conferirPodeReceberFoto(CAMINHO_DADOS, projetoId, req.params.envioId, { chave, bytes: req.file.size }, licencaUsuario);
    if (pode.jaExiste) return { envio: pode.envio, repetida: true };
    await storage.salvarArquivo(pode.r2Key, req.file.buffer, 'image/jpeg');
    let r;
    try {
      r = enviosLib.registrarFoto(CAMINHO_DADOS, projetoId, req.params.envioId, {
        fotoId: pode.fotoId, r2Key: pode.r2Key, chave, nome: (req.body || {}).nome, bytes: req.file.size, sha1: crypto.createHash('sha1').update(req.file.buffer).digest('hex')
      }, licencaUsuario);
    } catch (e) { await apagarDoArmazenamento(pode.r2Key); throw e; }
    if (r.descartar) await apagarDoArmazenamento(pode.r2Key);
    return { envio: r.envio, repetida: r.descartar };
  }));
  app.post(`${prefixo}/registros/:envioId/concluir`, ...portas, rotaEnvio((req) => {
    const envio = enviosLib.concluirEnvio(CAMINHO_DADOS, alvo(req).projetoId, req.params.envioId, alvo(req).licencaUsuario);
    return { envio };
  }));
  app.delete(`${prefixo}/registros/:envioId`, ...portas, rotaEnvio(async (req) => {
    const { projetoId, licencaUsuario } = alvo(req);
    for (const chave of enviosLib.cancelarEnvio(CAMINHO_DADOS, projetoId, req.params.envioId, licencaUsuario)) await storage.excluirArquivo(chave);
    enviosLib.removerEnvio(CAMINHO_DADOS, projetoId, req.params.envioId);
    return {};
  }));
}
rotasDeEnvio('/api/envio/:linkEnvio', [limitarEnvios, portaDoLink]);
rotasDeEnvio('/api/dashboard/:linkDash/projetos/:projetoId/envio', [limitarEnvios, exigirSessaoDashboard, portaDoDashboard]);

// O link do projeto, gerenciado pelo dashboard e pelo app.
const urlDoLinkDeEnvio = (token) => (token ? `/enviar-fotos?l=${token}` : null);
function rotasDoLinkDeEnvio(prefixo, portas, licencaDe) {
  app.get(prefixo, ...portas, rotaEnvio((req) => ({ link: urlDoLinkDeEnvio(enviosLib.lerLink(CAMINHO_DADOS, req.params.projetoId, licencaDe(req))) })));
  app.post(prefixo, ...portas, rotaEnvio((req) => ({ link: urlDoLinkDeEnvio(enviosLib.criarLink(CAMINHO_DADOS, req.params.projetoId, licencaDe(req), { trocar: (req.body || {}).trocar === true })) })));
  app.delete(prefixo, ...portas, rotaEnvio((req) => { enviosLib.desativarLink(CAMINHO_DADOS, req.params.projetoId, licencaDe(req)); return { link: null }; }));
}
// O dashboard também só cria link de envio de fotos se a conta tem a OBRA (Black); sem como confirmar, vale como antes.
const exigirObraDaConta = async (req, res, next) => {
  try { const r = await recursosDono.obter(req.licencaConta, null); if (!r || r.obra !== false) return next(); } catch (e) { return next(); }
  res.status(403).json({ erro: 'Fotos da obra e acompanhamento fazem parte do plano Black.', recurso: 'obra' });
};
rotasDoLinkDeEnvio('/api/dashboard/:linkDash/projetos/:projetoId/link-envio', [exigirSessaoDashboard, exigirObraDaConta], (req) => req.licencaConta);
// Obra (Black): relatórios de visita, fotos pelo celular e links de envio. Antes saíam com a Página do projeto.
const portasDoApp = [exigirSessaoArquiteto, exigirRecurso('obra')];
rotasDoLinkDeEnvio('/api/app/galeria/:projetoId/link-envio', portasDoApp, (req) => req.licencaUsuario);

// Lado do COMPUTADOR: o que está esperando, pegar a vez, confirmar.
app.get('/api/app/envios-obra', ...portasDoApp, rotaEnvio(async (req) => ({
  envios: await Promise.all(enviosLib.pendentesDaConta(CAMINHO_DADOS, req.licencaUsuario, String(req.query.computador || '')).map(async (e) => ({
    ...e, fotos: await Promise.all(e.fotos.map(async ({ r2Key, ...f }) => ({ ...f, url: await storage.urlTemporaria(r2Key) })))
  })))
})));
app.get('/api/app/galeria/:projetoId/envios-obra', ...portasDoApp, rotaEnvio((req) => ({ envios: enviosLib.listarDoProjeto(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario) })));
app.post('/api/app/galeria/:projetoId/envios-obra/:envioId/reservar', ...portasDoApp, rotaEnvio((req) => enviosLib.reservar(CAMINHO_DADOS, req.params.projetoId, req.params.envioId, req.body || {}, req.licencaUsuario)));
app.post('/api/app/galeria/:projetoId/envios-obra/:envioId/confirmar', ...portasDoApp, rotaEnvio((req) => enviosLib.confirmar(CAMINHO_DADOS, req.params.projetoId, req.params.envioId, req.body || {}, req.licencaUsuario)));

// Apaga o que um computador já confirmou há mais de 1 dia (e registros vazios abandonados). Roda ao ligar e a cada 6 h.
const limparEnviosDeObra = () => enviosLib.limpar(CAMINHO_DADOS, (chave) => storage.excluirArquivo(chave)).catch((e) => console.error('Limpeza das fotos de obra falhou:', e.message));
limparEnviosDeObra();
setInterval(limparEnviosDeObra, 6 * 60 * 60 * 1000).unref();

// A tela de envio (celular).
const CAMINHO_ENVIO_HTML = path.join(__dirname, 'public', 'enviar-fotos.html');
const ENVIO_HTML_BRUTO = fs.existsSync(CAMINHO_ENVIO_HTML) ? fs.readFileSync(CAMINHO_ENVIO_HTML, 'utf8') : '';
app.get('/enviar-fotos', (req, res) => {
  let nome = null;
  const achado = enviosLib.resolverLink(CAMINHO_DADOS, req.query.l);
  if (achado) nome = achado.nomeProjeto;
  const html = comVersaoNosAssets(storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_ENVIO_HTML, 'utf8') : ENVIO_HTML_BRUTO)
    .split('__OG_TITULO__').join(nome ? `${String(nome).replace(/[<>&"]/g, ' ')} — Enviar fotos` : 'Enviar fotos da obra')
    .split('__OG_IMAGEM__').join(`${req.protocol}://${req.get('host')}/assets/img/logo.jpg`);
  res.set('Referrer-Policy', 'no-referrer').send(html); // o endereço carrega o link de envio
});

// ====================================================================
// ACOMPANHAMENTO DE OBRA (dez/2026): registros de texto + fotos feitos pelo arquiteto no celular, por um link do projeto (sem senha).
// Só o escritório vê (nada vai pra página do cliente). As fotos ficam no armazenamento enquanto o registro existir. Ver lib/acompanhamento.js.
// ====================================================================
async function portaDoLinkAcomp(req, res, next) {
  const achado = acompLib.resolverLink(CAMINHO_DADOS, req.params.linkAcomp);
  if (!achado) return res.status(404).json({ erro: 'Este link de Reuniões e Visitas não vale mais. Peça um novo no RENDERIA.' });
  try { if ((await situacaoDoDashboard(achado.licencaUsuario)) !== 'ok') return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL }); }
  catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  req.acompAlvo = achado;
  next();
}
const uploadDeAcomp = multer({ storage: multer.memoryStorage(), limits: { fileSize: acompLib.LIMITE_BYTES_FOTO } });
function receberArquivoDeAcomp(req, res, next) {
  uploadDeAcomp.single('arquivo')(req, res, (e) => (e ? res.status(e.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ erro: e.code === 'LIMIT_FILE_SIZE' ? 'Essa foto ficou grande demais.' : 'Não consegui receber a foto.' }) : exigirEspacoDoDono(req, res, next)));
}
const urlDaFotoDeAcomp = (r2Key) => storage.urlTemporaria(r2Key);
// o arquivo é enviado ao armazenamento ANTES de entrar no cadastro; se o cadastro recusar, o arquivo sobrando é apagado
async function receberFotoDeAcomp(req, { projetoId, licencaUsuario }) {
  if (!req.file || !ehJpeg(req.file.buffer)) throw new acompLib.ErroAcompanhamento('A foto não chegou como imagem JPEG.');
  const corpo = req.body || {};
  const pode = acompLib.conferirPodeReceberFoto(CAMINHO_DADOS, projetoId, req.params.registroId, { fotoId: corpo.chave, bytes: req.file.size }, licencaUsuario);
  if (pode.jaExiste) return { repetida: true };
  await storage.salvarArquivo(pode.r2Key, req.file.buffer, 'image/jpeg');
  let r;
  try {
    r = acompLib.registrarFoto(CAMINHO_DADOS, projetoId, req.params.registroId, {
      fotoId: corpo.chave, r2Key: pode.r2Key, nome: corpo.nome, bytes: req.file.size, sha1: crypto.createHash('sha1').update(req.file.buffer).digest('hex'), apos: corpo.apos
    }, licencaUsuario);
  } catch (e) { await apagarDoArmazenamento(pode.r2Key); throw e; }
  if (r.descartar) await apagarDoArmazenamento(pode.r2Key);
  return { repetida: r.descartar };
}

// Lado do CELULAR (link do projeto)
{
  const P = '/api/acomp/:linkAcomp';
  const portas = [limitarEnvios, portaDoLinkAcomp];
  const alvo = (req) => req.acompAlvo;
  app.get(P, ...portas, rotaEnvio((req) => ({
    nomeProjeto: alvo(req).nomeProjeto, nomeEscritorio: galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), alvo(req).licencaUsuario),
    registros: acompLib.listarDoProjeto(CAMINHO_DADOS, alvo(req).projetoId, alvo(req).licencaUsuario),
    limites: { fotosPorRegistro: acompLib.LIMITE_FOTOS_POR_REGISTRO, textoDoBloco: acompLib.LIMITE_TEXTO_DO_BLOCO }
  })));
  // o cabeçalho do PDF das visitas: nome do cliente e logo (o link não tem senha: nada além disso)
  app.get(`${P}/cabecalho-pdf`, ...portas, rotaEnvio(async (req) => ({
    cliente: (await cabecalhoDaObra(alvo(req).projetoId, alvo(req).licencaUsuario)).cliente.nome,
    ficha: (await cabecalhoDaObra(alvo(req).projetoId, alvo(req).licencaUsuario)).cliente, // só nome e endereço: o link não tem senha
    logo: await logoEmbutido(alvo(req).projetoId, alvo(req).licencaUsuario)
  })));
  app.delete(`${P}/registros/:registroId`, ...portas, rotaEnvio((req) => { acompLib.paraLixeira(CAMINHO_DADOS, alvo(req).projetoId, req.params.registroId, alvo(req).licencaUsuario, 'celular'); return {}; }));
  app.post(`${P}/registros`, ...portas, rotaEnvio((req) => ({ registro: acompLib.criarRegistro(CAMINHO_DADOS, alvo(req).projetoId, req.body, alvo(req).licencaUsuario) })));
  app.get(`${P}/registros/:registroId`, ...portas, rotaEnvio(async (req) => ({
    registro: await acompLib.obterRegistro(CAMINHO_DADOS, alvo(req).projetoId, req.params.registroId, alvo(req).licencaUsuario, urlDaFotoDeAcomp)
  })));
  app.put(`${P}/registros/:registroId`, ...portas, rotaEnvio((req) => ({
    registro: acompLib.salvarRegistro(CAMINHO_DADOS, alvo(req).projetoId, req.params.registroId, req.body, alvo(req).licencaUsuario)
  })));
  app.post(`${P}/registros/:registroId/fotos`, ...portas, receberArquivoDeAcomp, rotaEnvio((req) => receberFotoDeAcomp(req, alvo(req))));
  app.delete(`${P}/registros/:registroId/fotos/:fotoId`, ...portas, rotaEnvio(async (req) => {
    const chave = acompLib.removerFoto(CAMINHO_DADOS, alvo(req).projetoId, req.params.registroId, req.params.fotoId, alvo(req).licencaUsuario);
    if (chave) await apagarDoArmazenamento(chave);
    return {};
  }));
}

// Atas das reuniões para quem entrou pelo DASHBOARD (senha mestra). O link sem senha das visitas nunca as recebe.
app.get('/api/dashboard/:linkDash/projetos/:projetoId/reunioes', exigirSessaoDashboard, rotaDash(async (req) => {
  const lista = reunioesLib.listar(CAMINHO_DADOS, req.params.projetoId, req.licencaConta);
  return { reunioes: await Promise.all(lista.map(async (r) => ({
    id: r.id, titulo: r.titulo, apresentado: r.apresentado, notas: r.notas, quando: r.encerrouEm || r.criadaEm, presencial: !!r.presencial,
    prints: await Promise.all((r.prints || []).map(async (p) => ({ rotulo: p.rotulo, url: await storage.urlTemporaria(p.r2Key) })))
  }))) };
}));
app.post('/api/dashboard/:linkDash/projetos/:projetoId/reunioes', exigirSessaoDashboard, rotaDash((req) => ({ id: reunioesLib.salvarManual(CAMINHO_DADOS, req.params.projetoId, req.licencaConta, null, req.body).id })));
app.put('/api/dashboard/:linkDash/projetos/:projetoId/reunioes/:reuniaoId', exigirSessaoDashboard, rotaDash((req) => ({ id: reunioesLib.salvarManual(CAMINHO_DADOS, req.params.projetoId, req.licencaConta, req.params.reuniaoId, req.body).id })));

// Logo (se o projeto mostra) como texto embutido, para entrar nos PDFs gerados no aparelho sem depender de outro endereço.
async function logoEmbutido(projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(CAMINHO_DADOS);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  const chave = galeria.resolverPersonalizacao(estado, g).marcaR2Key;
  if (!chave || (g.marcaDagua && g.marcaDagua.ativa === false)) return null;
  try { return 'data:image/png;base64,' + (await storage.lerArquivo(chave)).toString('base64'); } catch (e) { return null; }
}

// Relatório de orçamentos pelo celular: só quem entrou pelo dashboard (a meta é do escritório).
app.get('/api/dashboard/:linkDash/projetos/:projetoId/orcamentos-relatorio', exigirSessaoDashboard, rotaDash(async (req) => {
  const recursos = await recursosDono.obter(req.licencaConta, null).catch(() => null);
  if (recursos && recursos.orcamentos === false) throw new Error('Orçamentos fazem parte do plano Black.');
  const r = orcLib.lerParaArquiteto(CAMINHO_DADOS, req.params.projetoId, req.licencaConta);
  const cab = await cabecalhoDaObra(req.params.projetoId, req.licencaConta);
  return {
    nomeProjeto: cab.nomeProjeto, nomeEscritorio: cab.nomeEscritorio, cliente: cab.cliente.nome, ficha: fichaCompleta(req.params.projetoId, req.licencaConta), meta: r.meta,
    logo: await logoEmbutido(req.params.projetoId, req.licencaConta), categorias: r.categorias,
    itens: r.itens.map((i) => ({ categoriaId: i.categoriaId, item: i.item, empresa: i.empresa, ambientes: i.ambientes, observacao: i.observacao, status: i.status, valor: i.valor, opcao: i.opcao }))
  };
}));

const limparLixeiraDasVisitas = () => acompLib.limparVencidas(CAMINHO_DADOS, apagarDoArmazenamento).catch((e) => console.error('Limpeza da lixeira das visitas falhou:', e.message));
setTimeout(limparLixeiraDasVisitas, 20000).unref();
setInterval(limparLixeiraDasVisitas, 6 * 60 * 60 * 1000).unref();

// Lado do APP (sessão do arquiteto): o link, a lista completa (pra copiar pra pasta do projeto e gerar PDF) e excluir registro
{
  const urlDoLink = (token) => (token ? `/acompanhamento?l=${token}` : null);
  const P = '/api/app/galeria/:projetoId';
  app.get(`${P}/link-acompanhamento`, ...portasDoApp, rotaEnvio((req) => ({ link: urlDoLink(acompLib.lerLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario)) })));
  app.post(`${P}/link-acompanhamento`, ...portasDoApp, rotaEnvio((req) => ({ link: urlDoLink(acompLib.criarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, { trocar: (req.body || {}).trocar === true })) })));
  app.delete(`${P}/link-acompanhamento`, ...portasDoApp, rotaEnvio((req) => { acompLib.desativarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario); return { link: null }; }));
  // o MESMO link pelo dashboard (dez/2026): quem está longe do computador abre, copia ou manda o link pra quem vai fazer o levantamento.
  // O link continua sem senha e só abre os registros daquele projeto. Só com a obra (Black), como no app.
  const D = '/api/dashboard/:linkDash/projetos/:projetoId/link-acompanhamento';
  const portasDash = [exigirSessaoDashboard, exigirObraDaConta];
  app.get(D, ...portasDash, rotaEnvio((req) => ({ link: urlDoLink(acompLib.lerLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta)) })));
  app.post(D, ...portasDash, rotaEnvio((req) => ({ link: urlDoLink(acompLib.criarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta, { trocar: (req.body || {}).trocar === true })) })));
  app.delete(D, ...portasDash, rotaEnvio((req) => { acompLib.desativarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta); return { link: null }; }));
  app.get(`${P}/acompanhamento`, ...portasDoApp, rotaEnvio(async (req) => ({
    registros: await acompLib.registrosCompletos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, urlDaFotoDeAcomp)
  })));
  app.delete(`${P}/acompanhamento/:registroId`, ...portasDoApp, rotaEnvio((req) => {
    acompLib.paraLixeira(CAMINHO_DADOS, req.params.projetoId, req.params.registroId, req.licencaUsuario, 'app');
    return { lixeira: true };
  }));
  app.get(`${P}/acompanhamento-lixeira`, ...portasDoApp, rotaEnvio((req) => ({ itens: acompLib.listarLixeira(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario), dias: acompLib.DIAS_NA_LIXEIRA })));
  app.post(`${P}/acompanhamento-lixeira/:registroId/restaurar`, ...portasDoApp, rotaEnvio((req) => { acompLib.restaurarDaLixeira(CAMINHO_DADOS, req.params.projetoId, req.params.registroId, req.licencaUsuario); return {}; }));
  app.delete(`${P}/acompanhamento-lixeira/:registroId`, ...portasDoApp, rotaEnvio(async (req) => {
    for (const chave of acompLib.apagarDaLixeira(CAMINHO_DADOS, req.params.projetoId, req.params.registroId, req.licencaUsuario)) await apagarDoArmazenamento(chave);
    return {};
  }));
}

// ====================================================================
// OBRA (dez/2026, plano Black): painel do ENGENHEIRO por um link do projeto (sem senha): relatórios de visita numerados, lista de
// controle e PDF técnico. Só o escritório vê (nada vai pra página do cliente). Excluir manda para a lixeira (30 dias). Ver lib/obra.js.
// ====================================================================
async function portaDoLinkObra(req, res, next) {
  const achado = obraLib.resolverLink(CAMINHO_DADOS, req.params.linkObra);
  if (!achado) return res.status(404).json({ erro: 'Este link da obra não vale mais. Peça um novo ao escritório.' });
  try { if ((await situacaoDoDashboard(achado.licencaUsuario)) !== 'ok') return res.status(403).json({ erro: MSG_PASTA_INDISPONIVEL }); }
  catch (e) { return res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
  req.obraAlvo = achado;
  next();
}
const uploadDeObraEng = multer({ storage: multer.memoryStorage(), limits: { fileSize: obraLib.LIMITE_BYTES_FOTO } });
function receberArquivoDeObraEng(req, res, next) {
  uploadDeObraEng.single('arquivo')(req, res, (e) => (e ? res.status(e.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ erro: e.code === 'LIMIT_FILE_SIZE' ? 'Essa foto ficou grande demais.' : 'Não consegui receber a foto.' }) : exigirEspacoDoDono(req, res, next)));
}
const urlDaFotoDeObra = (r2Key) => storage.urlTemporaria(r2Key);
// o arquivo vai ao armazenamento ANTES de entrar no cadastro; se o cadastro recusar, o arquivo sobrando é apagado
async function receberFotoDeObra(req, { projetoId, licencaUsuario }, conferir, registrar, paiId) {
  if (!req.file || !ehJpeg(req.file.buffer)) throw new obraLib.ErroObra('A foto não chegou como imagem JPEG.');
  const corpo = req.body || {};
  const pode = conferir(CAMINHO_DADOS, projetoId, paiId, { fotoId: corpo.chave, bytes: req.file.size }, licencaUsuario);
  if (pode.jaExiste) return { repetida: true };
  await storage.salvarArquivo(pode.r2Key, req.file.buffer, 'image/jpeg');
  let r;
  try {
    r = registrar(CAMINHO_DADOS, projetoId, paiId, {
      fotoId: corpo.chave, r2Key: pode.r2Key, nome: corpo.nome, bytes: req.file.size, sha1: crypto.createHash('sha1').update(req.file.buffer).digest('hex'), apos: corpo.apos
    }, licencaUsuario);
  } catch (e) { await apagarDoArmazenamento(pode.r2Key); throw e; }
  if (r.descartar) await apagarDoArmazenamento(pode.r2Key);
  return { repetida: r.descartar };
}
// Todos os dados do cliente: só para quem entrou com senha (dashboard)
function fichaCompleta(projetoId, licencaUsuario) {
  const g = galeria.exigirGaleriaDaLicenca(galeria.lerEstado(CAMINHO_DADOS), projetoId, licencaUsuario);
  return DadosProjeto.interpretar((g.hub && g.hub.dadosProjeto) || '');
}
// Cabeçalho dos relatórios: escritório, logo e os dados do cliente ("Dados do projeto")
async function cabecalhoDaObra(projetoId, licencaUsuario) {
  const estado = galeria.lerEstado(CAMINHO_DADOS);
  const g = galeria.exigirGaleriaDaLicenca(estado, projetoId, licencaUsuario);
  const pers = galeria.resolverPersonalizacao(estado, g);
  const usarLogo = !(g.marcaDagua && g.marcaDagua.ativa === false);
  const dp = DadosProjeto.interpretar((g.hub && g.hub.dadosProjeto) || '');
  return {
    nomeProjeto: g.nomeProjeto, nomeEscritorio: galeria.nomeEscritorioDaLicenca(estado, licencaUsuario),
    logoUrl: usarLogo && pers.marcaR2Key ? await storage.urlTemporaria(pers.marcaR2Key) : null,
    cliente: { nome: dp.nome || '', endereco: dp.endereco || '' }
  };
}

// Lado do ENGENHEIRO (link do projeto). O escritório usa a MESMA tela para editar.
{
  const P = '/api/obra/:linkObra';
  const portas = [limitarEnvios, portaDoLinkObra];
  const alvo = (req) => req.obraAlvo;
  const pid = (req) => alvo(req).projetoId;
  const lic = (req) => alvo(req).licencaUsuario;
  app.get(P, ...portas, rotaEnvio(async (req) => Object.assign(await cabecalhoDaObra(pid(req), lic(req)), {
    relatorios: obraLib.listarRelatorios(CAMINHO_DADOS, pid(req), lic(req)),
    limites: obraLib.LIMITES, hoje: obraLib.hojeSP()
  })));
  // relatórios
  app.post(`${P}/relatorios`, ...portas, rotaEnvio((req) => ({ relatorio: obraLib.criarRelatorio(CAMINHO_DADOS, pid(req), req.body, lic(req)) })));
  app.get(`${P}/relatorios/:relatorioId`, ...portas, rotaEnvio(async (req) => ({ relatorio: await obraLib.obterRelatorio(CAMINHO_DADOS, pid(req), req.params.relatorioId, lic(req), urlDaFotoDeObra) })));
  app.put(`${P}/relatorios/:relatorioId`, ...portas, rotaEnvio((req) => ({ relatorio: obraLib.salvarRelatorio(CAMINHO_DADOS, pid(req), req.params.relatorioId, req.body, lic(req)) })));
  app.delete(`${P}/relatorios/:relatorioId`, ...portas, rotaEnvio((req) => { obraLib.excluirRelatorio(CAMINHO_DADOS, pid(req), req.params.relatorioId, lic(req)); return {}; }));
  app.post(`${P}/relatorios/:relatorioId/fotos`, ...portas, receberArquivoDeObraEng, rotaEnvio((req) => receberFotoDeObra(req, alvo(req), obraLib.conferirPodeReceberFotoRelatorio, obraLib.registrarFotoRelatorio, req.params.relatorioId)));
  app.delete(`${P}/relatorios/:relatorioId/fotos/:fotoId`, ...portas, rotaEnvio((req) => { obraLib.removerFotoRelatorio(CAMINHO_DADOS, pid(req), req.params.relatorioId, req.params.fotoId, lic(req)); return {}; }));
  // lista de controle
  app.get(`${P}/controle`, ...portas, rotaEnvio(async (req) => ({ itens: await obraLib.listarControle(CAMINHO_DADOS, pid(req), lic(req), urlDaFotoDeObra), hoje: obraLib.hojeSP() })));
  app.post(`${P}/controle`, ...portas, rotaEnvio(async (req) => ({ item: await obraLib.criarItem(CAMINHO_DADOS, pid(req), req.body, lic(req)) })));
  app.get(`${P}/controle/:itemId`, ...portas, rotaEnvio(async (req) => ({ item: await obraLib.obterItem(CAMINHO_DADOS, pid(req), req.params.itemId, lic(req), urlDaFotoDeObra) })));
  app.put(`${P}/controle/:itemId`, ...portas, rotaEnvio(async (req) => ({ item: await obraLib.salvarItem(CAMINHO_DADOS, pid(req), req.params.itemId, req.body, lic(req)) })));
  app.delete(`${P}/controle/:itemId`, ...portas, rotaEnvio((req) => { obraLib.excluirItem(CAMINHO_DADOS, pid(req), req.params.itemId, lic(req)); return {}; }));
  app.post(`${P}/controle/:itemId/comentarios`, ...portas, rotaEnvio(async (req) => ({ item: await obraLib.comentar(CAMINHO_DADOS, pid(req), req.params.itemId, req.body, lic(req)) })));
  app.delete(`${P}/controle/:itemId/comentarios/:comentarioId`, ...portas, rotaEnvio(async (req) => ({ item: await obraLib.removerComentario(CAMINHO_DADOS, pid(req), req.params.itemId, req.params.comentarioId, lic(req)) })));
  app.post(`${P}/controle/:itemId/fotos`, ...portas, receberArquivoDeObraEng, rotaEnvio((req) => receberFotoDeObra(req, alvo(req), obraLib.conferirPodeReceberFotoItem, obraLib.registrarFotoItem, req.params.itemId)));
  app.delete(`${P}/controle/:itemId/fotos/:fotoId`, ...portas, rotaEnvio((req) => { obraLib.removerFotoItem(CAMINHO_DADOS, pid(req), req.params.itemId, req.params.fotoId, lic(req)); return {}; }));
}

// Lado do APP (sessão do arquiteto): o link, tudo (relatórios completos, lista, lixeira), excluir relatório e a lixeira.
{
  const urlDoLink = (token) => (token ? `/obra?l=${token}` : null);
  const P = '/api/app/galeria/:projetoId';
  app.get(`${P}/link-obra`, ...portasDoApp, rotaEnvio((req) => ({ link: urlDoLink(obraLib.lerLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario)) })));
  app.post(`${P}/link-obra`, ...portasDoApp, rotaEnvio((req) => ({ link: urlDoLink(obraLib.criarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, { trocar: (req.body || {}).trocar === true })) })));
  app.delete(`${P}/link-obra`, ...portasDoApp, rotaEnvio((req) => { obraLib.desativarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario); return { link: null }; }));
  // o MESMO link pelo dashboard (para mandar ao engenheiro estando longe do computador)
  const D = '/api/dashboard/:linkDash/projetos/:projetoId/link-obra';
  const portasDash = [exigirSessaoDashboard, exigirObraDaConta];
  app.get(D, ...portasDash, rotaEnvio((req) => ({ link: urlDoLink(obraLib.lerLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta)) })));
  app.post(D, ...portasDash, rotaEnvio((req) => ({ link: urlDoLink(obraLib.criarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta, { trocar: (req.body || {}).trocar === true })) })));
  app.delete(D, ...portasDash, rotaEnvio((req) => { obraLib.desativarLink(CAMINHO_DADOS, req.params.projetoId, req.licencaConta); return { link: null }; }));
  app.get(`${P}/obra`, ...portasDoApp, rotaEnvio(async (req) => Object.assign(await cabecalhoDaObra(req.params.projetoId, req.licencaUsuario), {
    relatorios: await obraLib.relatoriosCompletos(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, urlDaFotoDeObra),
    controle: await obraLib.listarControle(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, urlDaFotoDeObra),
    lixeira: await obraLib.listarLixeira(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, urlDaFotoDeObra),
    limites: obraLib.LIMITES, hoje: obraLib.hojeSP()
  })));
  app.delete(`${P}/obra/relatorios/:relatorioId`, ...portasDoApp, rotaEnvio((req) => { obraLib.excluirRelatorio(CAMINHO_DADOS, req.params.projetoId, req.params.relatorioId, req.licencaUsuario); return {}; }));
  app.delete(`${P}/obra/controle/:itemId`, ...portasDoApp, rotaEnvio((req) => { obraLib.excluirItem(CAMINHO_DADOS, req.params.projetoId, req.params.itemId, req.licencaUsuario); return {}; }));
  app.post(`${P}/obra/lixeira/:lixeiraId/restaurar`, ...portasDoApp, rotaEnvio((req) => obraLib.restaurar(CAMINHO_DADOS, req.params.projetoId, req.params.lixeiraId, req.licencaUsuario)));
  // esvaziar: { ids } = só esses; sem ids = a lixeira inteira
  app.post(`${P}/obra/lixeira/esvaziar`, ...portasDoApp, rotaEnvio(async (req) => {
    const ids = Array.isArray((req.body || {}).ids) ? req.body.ids.map(String) : null;
    const alvo = obraLib.chavesDaLixeira(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, ids);
    for (const chave of alvo.chaves) await apagarDoArmazenamento(chave);
    obraLib.removerDaLixeira(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, alvo.ids, { orfas: !ids });
    return { removidos: alvo.ids.length };
  }));
}
// O que passou de 30 dias na lixeira da obra sai de vez. Roda ao ligar e a cada 6 h.
const limparLixeiraDaObra = () => obraLib.limparVencidas(CAMINHO_DADOS, apagarDoArmazenamento).catch((e) => console.error('Limpeza da lixeira da obra falhou:', e.message));
limparLixeiraDaObra();
setInterval(limparLixeiraDaObra, 6 * 60 * 60 * 1000).unref();


// BRIEFING do projeto (modelos, preenchimento e anotações). Só o escritório vê: nada vai pra página do cliente. Ver lib/briefing.js. Plano: Pro e Black (recurso paginaProjeto), decisão de dez/2026.
{
  const P = '/api/app/galeria/:projetoId/briefing';
  // modelos: os de fábrica + os da conta (etapa 2), com a estrutura de cada um
  app.get('/api/app/briefing-modelos', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => Object.assign(modelosContaLib.listarComEstrutura(CAMINHO_DADOS, req.licencaUsuario), { limites: modelosContaLib.LIMITES, editorModelos: true })));
  app.post('/api/app/briefing-modelos', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => ({ modelo: modelosContaLib.criar(CAMINHO_DADOS, req.licencaUsuario, req.body || {}) })));
  app.put('/api/app/briefing-modelos-padrao', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => modelosContaLib.definirPadrao(CAMINHO_DADOS, req.licencaUsuario, (req.body || {}).id || null)));
  app.put('/api/app/briefing-modelos/:modeloId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => ({ modelo: modelosContaLib.salvar(CAMINHO_DADOS, req.licencaUsuario, req.params.modeloId, req.body || {}) })));
  app.delete('/api/app/briefing-modelos/:modeloId', exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => { modelosContaLib.remover(CAMINHO_DADOS, req.licencaUsuario, req.params.modeloId); return {}; }));
  app.get(P, exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => {
    const lista = modelosContaLib.listar(CAMINHO_DADOS, req.licencaUsuario);
    return { briefing: briefingLib.ler(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario), modelos: lista.modelos, padrao: lista.padrao, limites: briefingLib.LIMITES, salvarComoModelo: true };
  }));
  app.post(P, exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => ({ briefing: briefingLib.criar(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, req.body || {}) })));
  app.put(P, exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => briefingLib.salvar(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario, req.body || {})));
  app.delete(P, exigirSessaoArquiteto, exigirRecurso('paginaProjeto'), rotaEnvio((req) => { briefingLib.remover(CAMINHO_DADOS, req.params.projetoId, req.licencaUsuario); return {}; }));
}

// NOTAS do projeto (post-its do escritório, dez/2026). Só o escritório vê: nada vai pra página do cliente. Ver lib/notas.js.
{
  // `mesclar:true` no GET avisa o app que este servidor junta nota por nota (ver lib/notas.js)
  // `fotos:true`: este servidor guarda foto nas notas; `urls` = endereço temporário de cada foto.
  const urlsDe = (notas, licenca) => notasFotos.enderecos(notas, licenca, (k) => storage.urlTemporaria(k));
  // quem está mexendo, para o dono da nota e para quem pode apagar. Sai SEMPRE do x-pessoa-token; o dashboard entra com a senha mestra.
  const quemDaNota = (req, licenca, celular) => {
    if (celular) return { livre: true, celular: true };
    const doc = equipeLib.ler(CAMINHO_DADOS, licenca);
    if (!doc.pessoas.length) return { livre: true };
    const { pessoa } = equipeLib.identificar(doc, tokensDaEquipe(req));
    return pessoa ? { id: pessoa.id, nome: pessoa.nome, admin: !!pessoa.admin } : { antigo: true };
  };
  // o que a tela precisa para mostrar só os botões que a pessoa pode usar
  const euNaNota = (q) => ({ id: q.id || '', admin: !!q.admin, livre: !!q.livre });
  const ler = async (req, licenca, celular) => {
    const notas = notasLib.ler(CAMINHO_DADOS, req.params.projetoId, licenca);
    return { notas, limites: notasLib.LIMITES, mesclar: true, fotos: true, donos: true, eu: euNaNota(quemDaNota(req, licenca, celular)), urls: await urlsDe(notas, licenca) };
  };
  const salvar = async (req, licenca, celular) => {
    const corpo = req.body || {};
    const r = notasLib.salvar(CAMINHO_DADOS, req.params.projetoId, licenca, corpo.notas, new Date(), { mesclar: corpo.mesclar === true, removidas: corpo.removidas, quem: quemDaNota(req, licenca, celular) });
    return { ...r, urls: await urlsDe(r.notas, licenca) };
  };
  // as notas de todos os projetos da conta, juntas (só leitura: para editar, o programa abre o projeto)
  app.get('/api/app/notas-todas', exigirSessaoArquiteto, rotaEnvio(async (req) => {
    const projetos = galeria.lerEstado(CAMINHO_DADOS).galerias
      .filter((g) => g.licencaUsuario === req.licencaUsuario && Array.isArray(g.notas) && g.notas.length)
      .map((g) => ({ projetoId: g.projetoId, nome: g.nomeProjeto || '', notas: g.notas }));
    const fora = arquivadosLib.ids(CAMINHO_DADOS, req.licencaUsuario);
    projetos.forEach((p) => { if (fora.has(p.projetoId)) p.arquivado = true; });
    return { projetos, donos: true, eu: euNaNota(quemDaNota(req, req.licencaUsuario)), urls: await urlsDe(projetos.flatMap((p) => p.notas), req.licencaUsuario) };
  }));
  const P = '/api/app/galeria/:projetoId/notas';
  app.get(P, exigirSessaoArquiteto, rotaEnvio((req) => ler(req, req.licencaUsuario)));
  app.put(P, exigirSessaoArquiteto, rotaEnvio((req) => salvar(req, req.licencaUsuario)));
  // pelo DASHBOARD (celular, com a senha mestra): as mesmas notas, de qualquer projeto da conta
  const D = '/api/dashboard/:linkDash/projetos/:projetoId/notas';
  app.get(D, exigirSessaoDashboard, rotaEnvio(async (req) => {
    const r = await ler(req, req.licencaConta, true);
    const g = galeria.lerEstado(CAMINHO_DADOS).galerias.find((x) => x.projetoId === req.params.projetoId && x.licencaUsuario === req.licencaConta);
    const extra = { nomeProjeto: g ? g.nomeProjeto : '' };
    if (g) Object.assign(extra, { nomeEscritorio: galeria.nomeEscritorioDaLicenca(galeria.lerEstado(CAMINHO_DADOS), req.licencaConta), ficha: fichaCompleta(req.params.projetoId, req.licencaConta) });
    return Object.assign(r, extra);
  }));
  app.put(D, exigirSessaoDashboard, rotaEnvio((req) => salvar(req, req.licencaConta, true)));
  // foto tirada ou escolhida no celular (a mesma guarda da foto que o programa envia)
  app.post('/api/dashboard/:linkDash/notas-fotos', exigirSessaoDashboard, upload.single('arquivo'), receberFotoDeNota((req) => req.licencaConta));
}

// A tela do celular.
const CAMINHO_ACOMP_HTML = path.join(__dirname, 'public', 'acompanhamento.html');
const ACOMP_HTML_BRUTO = fs.existsSync(CAMINHO_ACOMP_HTML) ? fs.readFileSync(CAMINHO_ACOMP_HTML, 'utf8') : '';
app.get('/acompanhamento', (req, res) => {
  const achado = acompLib.resolverLink(CAMINHO_DADOS, req.query.l);
  const html = comVersaoNosAssets(storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_ACOMP_HTML, 'utf8') : ACOMP_HTML_BRUTO)
    .split('__OG_TITULO__').join(achado ? `${String(achado.nomeProjeto).replace(/[<>&"]/g, ' ')} — Reuniões e Visitas` : 'Reuniões e Visitas')
    .split('__OG_IMAGEM__').join(`${req.protocol}://${req.get('host')}/assets/img/logo.jpg`);
  res.set('Referrer-Policy', 'no-referrer').send(html); // o endereço carrega o link
});

// A tela do engenheiro (celular) e a folha do relatório para imprimir/salvar em PDF.
const CAMINHO_OBRA_HTML = path.join(__dirname, 'public', 'obra.html');
const OBRA_HTML_BRUTO = fs.existsSync(CAMINHO_OBRA_HTML) ? fs.readFileSync(CAMINHO_OBRA_HTML, 'utf8') : '';
app.get('/obra', (req, res) => {
  const achado = obraLib.resolverLink(CAMINHO_DADOS, req.query.l);
  const html = comVersaoNosAssets(storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_OBRA_HTML, 'utf8') : OBRA_HTML_BRUTO)
    .split('__OG_TITULO__').join(achado ? `${String(achado.nomeProjeto).replace(/[<>&"]/g, ' ')} — Obra` : 'Obra')
    .split('__OG_IMAGEM__').join(`${req.protocol}://${req.get('host')}/assets/img/logo.jpg`);
  res.set('Referrer-Policy', 'no-referrer').send(html); // o endereço carrega o link
});
const CAMINHO_OBRA_PDF_HTML = path.join(__dirname, 'public', 'obra-pdf.html');
const OBRA_PDF_HTML_BRUTO = fs.existsSync(CAMINHO_OBRA_PDF_HTML) ? fs.readFileSync(CAMINHO_OBRA_PDF_HTML, 'utf8') : '';
app.get('/orcamentos-pdf', (req, res) => {
  res.set('Referrer-Policy', 'no-referrer').send(comVersaoNosAssets(fs.readFileSync(path.join(__dirname, 'public', 'orcamentos-pdf.html'), 'utf8')));
});
app.get('/obra-pdf', (req, res) => {
  res.set('Referrer-Policy', 'no-referrer').send(comVersaoNosAssets(storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_OBRA_PDF_HTML, 'utf8') : OBRA_PDF_HTML_BRUTO));
});


// Notas do projeto pelo celular (dez/2026): a página só tem o desenho; os dados vêm pela sessão do dashboard.
const CAMINHO_NOTAS_HTML = path.join(__dirname, 'public', 'notas.html');
const NOTAS_HTML_BRUTO = fs.existsSync(CAMINHO_NOTAS_HTML) ? fs.readFileSync(CAMINHO_NOTAS_HTML, 'utf8') : '';
app.get('/notas', (req, res) => {
  res.set('Referrer-Policy', 'no-referrer').send(comVersaoNosAssets(storage.MODO_LOCAL ? fs.readFileSync(CAMINHO_NOTAS_HTML, 'utf8') : NOTAS_HTML_BRUTO));
});

// ====================================================================
// PEDIDO DE POST PELO CELULAR (lib/pedidos-post.js): o dashboard pede, um computador com o RENDERIA faz e devolve as imagens.
// ====================================================================
async function exigirInstagramDaConta(req, res, next) {
  try {
    const estado = await recursosDono.obterEstado(req.licencaConta, null, true);
    // Sem como confirmar aqui (recursos null), segue: quem GASTA é o computador, e as rotas dele já exigem o recurso na sessão.
    if (estado.recursos && estado.recursos.instagram !== true) return res.status(403).json({ erro: 'O assistente de Instagram faz parte do plano Black.', semRecurso: 'instagram' });
    next();
  } catch (e) { res.status(500).json({ erro: 'Erro conferindo a licença do escritório.' }); }
}
const portasDoPedido = [limitarEnvios, exigirSessaoDashboard, exigirInstagramDaConta];
const BASE_PEDIDO = '/api/dashboard/:linkDash/projetos/:projetoId/post';
app.get('/post', (req, res) => res.sendFile(path.join(__dirname, 'public', 'post.html')));
app.get(BASE_PEDIDO, ...portasDoPedido, rotaEnvio(async (req) => {
  const r = pedidosLib.ler(CAMINHO_DADOS, req.licencaConta, req.params.projetoId);
  r.fotos = await Promise.all(r.fotos.map(async ({ r2Key, ...f }) => ({ ...f, url: await storage.urlTemporaria(r2Key) })));
  r.posts = await Promise.all(postsNuvem.listar(CAMINHO_DADOS, req.licencaConta, req.params.projetoId).map(postParaTela));
  r.pedidos = await Promise.all(r.pedidos.map(async (p) => ({ ...p, imagens: await Promise.all(p.imagens.map(async ({ r2Key, ...i }) => ({ ...i, url: await storage.urlTemporaria(r2Key) }))) })));
  return r;
}));
app.post(BASE_PEDIDO, ...portasDoPedido, rotaEnvio((req) => ({ id: pedidosLib.criar(CAMINHO_DADOS, req.params.projetoId, req.body, req.licencaConta).id })));
app.post(`${BASE_PEDIDO}/:pedidoId/repetir`, ...portasDoPedido, rotaEnvio((req) => ({ id: pedidosLib.repetir(CAMINHO_DADOS, req.licencaConta, req.params.projetoId, req.params.pedidoId).id })));
app.post(`${BASE_PEDIDO}/pronto/:postId/refazer`, ...portasDoPedido, rotaEnvio((req) => ({ id: pedidosLib.criarRefazer(CAMINHO_DADOS, req.params.projetoId, req.params.postId, req.body, req.licencaConta).id })));
app.delete(`${BASE_PEDIDO}/pronto/:postId`, ...portasDoPedido, rotaEnvio(async (req) => {
  for (const k of postsNuvem.excluir(CAMINHO_DADOS, req.licencaConta, req.params.projetoId, req.params.postId)) await apagarDoArmazenamento(k);
  return {};
}));
app.delete(`${BASE_PEDIDO}/:pedidoId`, ...portasDoPedido, rotaEnvio(async (req) => {
  for (const k of pedidosLib.excluir(CAMINHO_DADOS, req.licencaConta, req.params.projetoId, req.params.pedidoId)) await apagarDoArmazenamento(k);
  return {};
}));

// O post como a página e o programa recebem: endereços temporários no lugar das chaves do armazenamento.
async function postParaTela({ arquivos, publicado, web, ...p }) {
  return { ...p, itens: await Promise.all(arquivos.map(async ({ r2Key, capa, ...a }) => {
    const item = { ...a, url: await storage.urlTemporaria(r2Key) };
    if (capa) { const { base, ...dadosDaCapa } = capa; item.capa = { ...dadosDaCapa, baseUrl: base ? await storage.urlTemporaria(base.r2Key) : null }; }
    return item;
  })) };
}
// Editar pelo celular/web: textos e capa.
app.put(`${BASE_PEDIDO}/pronto/:postId/textos`, ...portasDoPedido, rotaEnvio((req) => ({ edicaoWeb: postsNuvem.editarTextos(CAMINHO_DADOS, req.licencaConta, req.params.projetoId, req.params.postId, req.body) })));
const uploadDaCapa = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });
app.post(`${BASE_PEDIDO}/pronto/:postId/capa`, ...portasDoPedido, uploadDaCapa.single('arquivo'), rotaEnvio(async (req) => {
  const { projetoId, postId } = req.params;
  if (!req.file || !ehJpeg(req.file.buffer)) throw new postsNuvem.ErroPostNuvem('A capa precisa ser uma imagem JPEG.');
  postsNuvem.conferirPodeTrocarCapa(CAMINHO_DADOS, req.licencaConta, projetoId, postId); // posse antes de gravar
  let capa = null;
  try { capa = JSON.parse((req.body || {}).capa); } catch (e) { throw new postsNuvem.ErroPostNuvem('Dados da capa inválidos.'); }
  const chave = `posts-nuvem/${crypto.randomBytes(16).toString('hex')}.jpg`;
  await storage.salvarArquivo(chave, req.file.buffer, 'image/jpeg');
  let antiga;
  try { antiga = postsNuvem.trocarCapa(CAMINHO_DADOS, req.licencaConta, projetoId, postId, { r2Key: chave, capa }); }
  catch (e) { await apagarDoArmazenamento(chave); throw e; }
  await apagarDoArmazenamento(antiga);
  return {};
}));

// TELA POSTS: todos os posts da conta, com a marca de "postado".
const postsDaConta = async (conta) => ({ projetos: await Promise.all(postsNuvem.listarDaConta(CAMINHO_DADOS, conta).map(async (pr) => ({
  ...pr, posts: await Promise.all(pr.posts.map(postParaTela))
}))) });
const marcarPostado = (conta, req) => ({ postadoEm: postsNuvem.marcarPostado(CAMINHO_DADOS, conta, req.params.projetoId, req.params.postId, (req.body || {}).postado) });
app.get('/posts', (req, res) => res.set('Referrer-Policy', 'no-referrer').sendFile(path.join(__dirname, 'public', 'posts.html')));
app.get('/api/dashboard/:linkDash/posts', ...portasDoPedido, rotaEnvio((req) => postsDaConta(req.licencaConta)));
app.put(`${BASE_PEDIDO}/pronto/:postId/postado`, ...portasDoPedido, rotaEnvio((req) => marcarPostado(req.licencaConta, req)));

// lado do computador
const portasDoComputador = [exigirSessaoArquiteto, exigirRecurso('instagram')];
app.get('/api/app/posts-nuvem', ...portasDoComputador, rotaEnvio((req) => postsDaConta(req.licencaUsuario)));
// o computador pergunta o que foi editado no celular/web, para trazer para a pasta do projeto
app.get('/api/app/galeria/:projetoId/posts-nuvem', ...portasDoComputador, rotaEnvio(async (req) => ({ posts: await Promise.all(postsNuvem.listar(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId).map(postParaTela)) })));
app.put('/api/app/galeria/:projetoId/posts-nuvem/:postId/postado', ...portasDoComputador, rotaEnvio((req) => marcarPostado(req.licencaUsuario, req)));
const BASE_ATENDER = '/api/app/pedidos-post';
app.post(`${BASE_ATENDER}/proximo`, ...portasDoComputador, rotaEnvio((req) => ({ pedido: pedidosLib.proximo(CAMINHO_DADOS, req.licencaUsuario, req.body) })));
app.post(`${BASE_ATENDER}/:projetoId/:pedidoId/andamento`, ...portasDoComputador, rotaEnvio((req) => { pedidosLib.andamento(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, req.params.pedidoId, req.body); return {}; }));
const uploadDoPedido = multer({ storage: multer.memoryStorage(), limits: { fileSize: pedidosLib.LIMITE_BYTES_IMAGEM } });
app.post(`${BASE_ATENDER}/:projetoId/:pedidoId/imagens`, ...portasDoComputador, uploadDoPedido.single('arquivo'), exigirEspacoDoArquiteto, rotaEnvio(async (req) => {
  if (!req.file || !ehJpeg(req.file.buffer)) throw new pedidosLib.ErroPedido('A imagem do post precisa ser JPEG.');
  const { projetoId, pedidoId } = req.params;
  galeria.exigirGaleriaDaLicenca(galeria.lerEstado(CAMINHO_DADOS), projetoId, req.licencaUsuario); // posse antes de gravar
  const chave = `pedidos-post/${crypto.randomBytes(16).toString('hex')}.jpg`;
  await storage.salvarArquivo(chave, req.file.buffer, 'image/jpeg');
  let antiga;
  try { antiga = pedidosLib.guardarImagem(CAMINHO_DADOS, req.licencaUsuario, projetoId, pedidoId, Object.assign({}, req.body, { r2Key: chave })); }
  catch (e) { await apagarDoArmazenamento(chave); throw e; }
  await apagarDoArmazenamento(antiga);
  return {};
}));
['concluir', 'falhar'].forEach((acao) => app.post(`${BASE_ATENDER}/:projetoId/:pedidoId/${acao}`, ...portasDoComputador, rotaEnvio(async (req) => {
  const r = pedidosLib[acao](CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, req.params.pedidoId, req.body);
  if (acao === 'concluir') r.apagar.push(...postsNuvem.limparPedidoJaPublicado(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, r.pedido.postId));
  for (const k of r.apagar) await apagarDoArmazenamento(k);
  return {};
})));

// posts prontos enviados pelo computador
const BASE_NUVEM = '/api/app/galeria/:projetoId/posts-nuvem/:postId';
const uploadDoPost = multer({ storage: multer.memoryStorage(), limits: { fileSize: postsNuvem.LIMITE_BYTES_ARQUIVO } });
app.post(`${BASE_NUVEM}/arquivos`, ...portasDoComputador, uploadDoPost.single('arquivo'), exigirEspacoDoArquiteto, rotaEnvio(async (req) => {
  const buf = req.file && req.file.buffer;
  const video = !!buf && buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp';
  if (!buf || !(video || ehJpeg(buf))) throw new postsNuvem.ErroPostNuvem('O arquivo do post precisa ser JPEG ou MP4.');
  const { projetoId, postId } = req.params;
  galeria.exigirGaleriaDaLicenca(galeria.lerEstado(CAMINHO_DADOS), projetoId, req.licencaUsuario); // posse antes de gravar
  const chave = `posts-nuvem/${crypto.randomBytes(16).toString('hex')}.${video ? 'mp4' : 'jpg'}`;
  await storage.salvarArquivo(chave, buf, video ? 'video/mp4' : 'image/jpeg');
  let antiga;
  try { antiga = postsNuvem.guardarArquivo(CAMINHO_DADOS, req.licencaUsuario, projetoId, postId, { nome: req.body.nome, tipo: video ? 'video' : 'imagem', r2Key: chave }); }
  catch (e) { await apagarDoArmazenamento(chave); throw e; }
  await apagarDoArmazenamento(antiga);
  return {};
}));
app.put(BASE_NUVEM, ...portasDoComputador, rotaEnvio(async (req) => {
  for (const k of postsNuvem.publicar(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, req.params.postId, req.body)) await apagarDoArmazenamento(k);
  return {};
}));
app.delete(BASE_NUVEM, ...portasDoComputador, rotaEnvio(async (req) => {
  for (const k of postsNuvem.excluir(CAMINHO_DADOS, req.licencaUsuario, req.params.projetoId, req.params.postId)) await apagarDoArmazenamento(k);
  return {};
}));
// --------------------------------------------------------------------
// ATUALIZAÇÃO DO PROGRAMA (lib/programa.js). O programa pergunta com a sessão da pessoa; publicar e liberar só com pedido assinado.
// --------------------------------------------------------------------
app.get('/api/app/programa/versao', exigirSessaoArquiteto, async (req, res) => {
  try {
    const v = programaLib.paraConta(CAMINHO_DADOS, req.licencaUsuario);
    res.set('Cache-Control', 'no-store').json(v ? { ok: true, versao: v.pacote, url: await storage.urlTemporaria(v.chave) } : { ok: true, versao: null });
  } catch (e) { console.error('Programa:', e.message); res.status(500).json({ erro: 'Não consegui ver se há versão nova.' }); }
});
app.post('/api/programa', limitarPorIP, async (req, res) => {
  try { res.json({ ok: true, ...(await programaLib.atender(CAMINHO_DADOS, req.body, storage)) }); }
  catch (e) {
    if (e instanceof programaLib.ErroPrograma) return res.status(e.status).json({ erro: e.message });
    console.error('Programa:', e.message);
    res.status(500).json({ erro: 'Não consegui atender o pedido.' });
  }
});

projetosAgenda.iniciar(CAMINHO_DADOS, Number(process.env.RENDERIA_AGENDA_CADA_MS) || 60000);

app.listen(PORTA, () => console.log(`Servidor da Pasta do Cliente rodando na porta ${PORTA}`));
