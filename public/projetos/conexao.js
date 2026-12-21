// SEM CONEXÃO: quando a internet (ou o servidor) cai, a tela das tarefas trava. Dá para ver tudo, mas não para mudar; destrava sozinha.
// Vem ANTES dos outros arquivos: quem escuta primeiro o clique e o arrastar é este, e o que não pode nem chega aos outros.
// Só é livre o que está nas listas daqui: botão novo já nasce travado (se ele só MOSTRA alguma coisa, acrescente-o em VER_BOTOES).
// O que ainda estiver sendo salvo quando a internet cai não se perde: gravar() (app.js) continua tentando.
'use strict';

let SEM_CONEXAO = false;
let ultimoContato = Date.now(), demoras = 0, sondando = false;
const VER_BOTOES = new Set(['aba', 'abaCli', 'abaGeral', 'abre', 'abrir', 'fechar', 'fecharVer', 'filtrar', 'gtAbre', 'gtHoje', 'gtStatus', 'gtTodas', 'gtZoom', 'nao', 'pop', 'quemFechar', 'sino', 'stFim', 'todas', 'ver', 'verAviso', 'verEtapa']);
const VER_CAMPOS = new Set(['letra', 'tema', 'fquem', 'fsit', 'fst', 'gtQuem', 'gtBloco']);
// o que a pessoa está escrevendo ainda não foi para o projeto: continua na tela, para enviar depois. O "Desfazer" também vale.
// (Selecionar tarefas também é livre: só mudar é que não.)
const RASCUNHOS = '#coment, .ri, #ckTit, #sug button, [data-novo], .avisoT button, #novaMinha, #novaMinhaDia, #novaMinhaProj, #levarProj, .sel-ck, [data-lote-painel], [data-lote=limpar], .lote-painel input, .lote-painel select, [data-reemb=abrir], [data-reemb=fechar], [data-reemb=ver], [data-reemb=novo], [data-reemb=voltar], #reemb input, #reemb select, [data-prop]';
const CLICAVEIS = 'button, a[href], input, select, textarea, label, summary, [role=button], [data-ac]';
const ARRASTAVEIS = '[data-alca-arrastar], .gt-alca, .gt-barra[data-mover]';

// ---------------- perceber que caiu, e que voltou
function caiu() {
  if (SEM_CONEXAO) return;
  SEM_CONEXAO = true; mostrarFaixa();
}
function contato() {
  ultimoContato = Date.now(); demoras = 0;
  if (!SEM_CONEXAO) return;
  SEM_CONEXAO = false; mostrarFaixa(); voltouConexao(); // voltouConexao: app.js
}
const SERVIDOR_FORA = [502, 503, 504]; // quem responde é o caminho até o servidor, não ele
async function sondar() {
  if (sondando) return;
  sondando = true;
  const c = new AbortController(), tempo = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch('/saude', { cache: 'no-store', signal: c.signal });
    if (SERVIDOR_FORA.includes(r.status)) caiu(); else contato();
  } catch (e) {
    // demorou: pode ser só a internet lenta (uma foto subindo). Na segunda vez seguida, é queda
    if (!c.signal.aborted || ++demoras >= 2) caiu();
  } finally { clearTimeout(tempo); sondando = false; }
}
setInterval(() => { if (SEM_CONEXAO || Date.now() - ultimoContato > 12000) sondar(); }, 5000);
window.addEventListener('offline', caiu);
window.addEventListener('online', sondar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sondar(); });

function mostrarFaixa() {
  const f = document.getElementById('semConexao');
  document.documentElement.classList.toggle('sem-conexao', SEM_CONEXAO);
  if (!f) return;
  f.hidden = !SEM_CONEXAO;
  f.textContent = SEM_CONEXAO ? 'Sem conexão. Dá para ver, mas não para mudar. Destrava sozinho quando a internet voltar.' : '';
}

// ---------------- travar
function livreSemConexao(alvo) {
  const b = alvo && alvo.closest && alvo.closest(CLICAVEIS);
  if (!b || b.matches(RASCUNHOS) || b.matches('a[href], [data-base-v]')) return true;
  if (b.matches('label')) return !b.control || livreSemConexao(b.control);
  const d = b.dataset;
  if (d.mudar) return VER_CAMPOS.has(d.mudar);
  if (d.gaba) return true;                     // abas da tarefa aberta
  if (d.base) return d.base === 'ver';         // mostrar ou esconder a linha base
  if (d.app) return d.app === 'voltar' && TELA === 'aviso'; // "Tentar de novo"
  if (d.ac) return VER_BOTOES.has(d.ac);
  // botão sem marca própria: vale a linha em que ele está (ex.: o nome da tarefa mãe, que abre e fecha)
  const linha = b.matches('button') && !Object.keys(d).length && b.closest('[data-ac]');
  return !!linha && VER_BOTOES.has(linha.dataset.ac);
}
const avisarSemConexao = () => avisar('Sem conexão: por enquanto dá só para ver. Destrava sozinho quando a internet voltar.');
function segurar(ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
document.addEventListener('click', (ev) => {
  if (!SEM_CONEXAO || livreSemConexao(ev.target)) return;
  segurar(ev); avisarSemConexao();
}, true);
// a lista de opções, o calendário e o campo abrem no apertar, antes do clique
document.addEventListener('mousedown', (ev) => {
  if (SEM_CONEXAO && ev.target.closest('input, select, textarea') && !livreSemConexao(ev.target)) ev.preventDefault();
}, true);
document.addEventListener('pointerdown', (ev) => {
  if (SEM_CONEXAO && ev.target.closest(ARRASTAVEIS)) ev.stopImmediatePropagation(); // o clique na barra continua abrindo a tarefa
}, true);
document.addEventListener('keydown', (ev) => {
  if (!SEM_CONEXAO) return;
  const criando = ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.enter;
  if (!criando && !(/^Arrow(Up|Down)$/.test(ev.key) && ev.target.closest('[data-alca-arrastar]'))) return;
  segurar(ev); avisarSemConexao(); // o que foi escrito continua no campo
}, true);
// mudou pelo teclado: o campo volta ao que era. (Campo que só cria quando se aperta o botão fica como está, com o texto.)
document.addEventListener('change', (ev) => {
  if (!SEM_CONEXAO || livreSemConexao(ev.target)) return;
  ev.stopImmediatePropagation();
  const d = ev.target.dataset;
  if (!(d.mudar || d.rod || d.reu || d.mod || d.quem)) return;
  avisarSemConexao(); desenhar();
}, true);
