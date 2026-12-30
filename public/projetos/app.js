// A parte que liga a tela (tela.js, da prévia aprovada) ao servidor. O programa abre a página de três jeitos:
//   #projeto=<id>&nome=<nome>  as tarefas de UM projeto do RENDERIA (o mesmo id dos dois lados: é o vínculo);
//   #tela=modelo               o modelo do escritório (janela Templates, aba "Projetos (tarefas)");
//   sem nada                   "Minhas tarefas": o que é da pessoa em todos os projetos.
// Vai depois do # de propósito: essa parte do endereço não chega ao servidor (o nome do projeto costuma ter nome de cliente).
'use strict';

const CORES_DA_EQUIPE = ['#c7cbd1', '#e0a9c0', '#9cc9a8', '#e3c286', '#a9b8e8', '#f0b38a', '#9fd3e0', '#d0b0e8', '#e8a8a0', '#bcd59a'];
const PEDIDO = new URLSearchParams(location.hash.slice(1));
const DO_RENDERIA = { id: PEDIDO.get('projeto') || '', nome: (PEDIDO.get('nome') || '').trim().slice(0, 120) };
const MODO = DO_RENDERIA.id ? 'projeto' : PEDIDO.get('tela') === 'modelo' ? 'modelo' : 'minhas';
let TELA = 'carregando'; // carregando | aviso | minhas | novo | modelo | projeto
let AVISO = null, LIXO = null, AJUSTES_SALVOS = '', ADMIN = false;
let ATUAL = null; // { id, P, base, rev, carregadoEm, atrasado }: atrasado = o servidor tem coisa de outra pessoa que ainda não veio para a tela
let gravando = null, agendado = null, repetir_ = false, semRede = false;
const NUMEROS = new Map(); // identificador do servidor -> número curto da tela (o mesmo depois de recarregar)
const numeroDe = (sid) => { if (!NUMEROS.has(sid)) NUMEROS.set(sid, proxId++); return NUMEROS.get(sid); };
const registrarNumero = (sid, n) => NUMEROS.set(sid, n);

// ---------------- servidor
// Dentro do programa quem põe a sessão nos pedidos é o próprio programa (a página nunca vê a senha nem o token).
function credenciais() {
  try {
    const c = JSON.parse(sessionStorage.getItem('rk-projetos-cred') || 'null');
    return c ? { 'x-sessao-token': c.sessao || '', 'x-pessoa-token': c.pessoa || '', 'x-admin-token': c.admin || '' } : {};
  } catch (e) { return {}; }
}
async function api(metodo, caminho, corpo) {
  const cabecalhos = credenciais();
  const arquivo = corpo instanceof FormData;
  if (corpo && !arquivo) cabecalhos['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch(caminho, { method: metodo, headers: cabecalhos, body: corpo ? (arquivo ? corpo : JSON.stringify(corpo)) : undefined, cache: 'no-store' }); }
  catch (e) { caiu(); const err = new Error('sem conexão com o servidor'); err.rede = err.semConexao = true; throw err; }
  const fora = SERVIDOR_FORA.includes(r.status);
  if (fora) caiu(); else contato();
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j.erro || `o servidor respondeu ${r.status}`);
    Object.assign(err, { status: r.status, dados: j, rede: r.status >= 500 || r.status === 429, semConexao: fora }); // os dois passam sozinhos: tenta de novo
    throw err;
  }
  Object.assign(URLS, j.urls || {});
  return j;
}
function situacaoDaGravacao(texto, ruim) {
  const el = $('#gravacao');
  if (el) { el.textContent = texto; el.className = 'gravacao' + (ruim ? ' ruim' : ''); }
}

// ---------------- entrar
function mostrarAviso(titulo, texto, botao) { TELA = 'aviso'; AVISO = { titulo, texto, botao }; P = null; ATUAL = null; desenhar(); }
function tratarErro(e) {
  const d = e.dados || {};
  if (e.semConexao) { mostrarAviso('Sem conexão', 'As tarefas precisam de internet. Esta tela abre sozinha quando a conexão voltar.'); AVISO.semConexao = true; return undefined; }
  if (d.precisaEquipe) return mostrarAviso('Falta cadastrar a equipe', 'Cadastre as pessoas do escritório em Configurações > Equipe, no programa, e volte aqui.');
  if (d.precisaPessoa) return mostrarAviso('Quem é você?', 'Clique em “Quem é você?” na barra lateral do programa para ver os projetos.');
  if (d.semRecurso) return mostrarAviso('Projetos ainda não ligados', e.message);
  if (e.status === 401 || e.status === 403) return mostrarAviso('Entre de novo', e.message + ' Feche e abra o programa, ou entre de novo na sua conta.');
  mostrarAviso('Não consegui abrir os projetos', e.message);
}
async function carregarBasico() {
  const [equipe, modelo] = await Promise.all([api('GET', '/api/app/equipe'), api('GET', '/api/app/projetos-modelo')]);
  EU = modelo.eu; ADMIN = modelo.admin;
  const usados = new Set();
  USUARIOS.length = 0;
  equipe.pessoas.forEach((p, i) => {
    // na tela vai o primeiro nome (é ele que se escreve depois do @)
    const partes = String(p.nome || '').split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
    let nome = partes[0] || 'Pessoa';
    if (usados.has(nome.toLowerCase()) && partes[1]) nome = `${nome}${partes[partes.length - 1]}`;
    while (usados.has(nome.toLowerCase())) nome += '2';
    usados.add(nome.toLowerCase());
    USUARIOS.push({ id: p.id, nome, completo: String(p.nome || '').trim(), admin: p.id === EU ? ADMIN : !!p.admin, ativo: p.ativo !== false, cor: CORES_DA_EQUIPE[i % CORES_DA_EQUIPE.length], foto: p.foto || '' });
  });
  ESCRITORIO = String(modelo.escritorio || '').trim();
  MODELOS = modelo.modelo || null;
  const a = modelo.ajustes || {};
  QUEM = a.quem || { executivo: '', adm: '' };
  Object.assign(STATUS, a.status || {}); Object.assign(CORES, a.cores || {});
  if (STATUS.entregue === 'Entregue cliente') STATUS.entregue = 'Entregue / Cliente'; // o nome de antes, que ficou salvo nos ajustes
  AJUSTES_SALVOS = JSON.stringify([STATUS, CORES]);
  pintarStatus();
}
// a conexão voltou (conexao.js): salva o que tinha ficado esperando e traz o que os outros mudaram
async function voltouConexao() {
  semRede = false;
  if (TELA === 'aviso' && AVISO && AVISO.semConexao) return inicio();
  if (ATUAL) {
    await gravar();
    if (!ocupado()) desenhar();
    return puxar().catch((e) => { if (!e.rede) tratarErro(e); });
  }
  if (TELA === 'minhas' && !NA_LISTA && !ocupado()) return abrirMinhas();
  return undefined;
}
const inicio = () => (MODO === 'projeto' ? abrirDoRenderia() : MODO === 'modelo' ? abrirModelo() : abrirMinhas());
async function sairDoProjeto() { await gravar(); tirarDesfazer(); ATUAL = null; P = null; aberta = null; }
// antes de trocar de tela: o que estava sendo digitado entra, e nada que ainda não foi salvo fica para trás
async function salvoParaSair() {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  await gravar();
  if (!ATUAL || !temMudanca()) return true;
  avisar('Ainda não consegui salvar o que você mudou aqui. Tente de novo em instantes.');
  return false;
}
// as tarefas do projeto que está aberto no RENDERIA
async function abrirDoRenderia() {
  await sairDoProjeto();
  if (!/^[a-z0-9_]{6,40}$/.test(DO_RENDERIA.id)) return mostrarAviso('Este projeto não pode ter tarefas', 'O identificador dele é de um formato antigo. Avise o suporte.');
  try {
    await carregarBasico();
    let r;
    try { r = await api('GET', '/api/app/projetos/' + DO_RENDERIA.id); }
    catch (e) {
      if (e.status !== 404 || (e.dados || {}).semRecurso) throw e;
      if (e.dados.naLixeira) return mostrarAviso('As tarefas deste projeto foram excluídas', 'Dá para trazer de volta como estavam.', { ac: 'restaurarProjeto', texto: 'Restaurar as tarefas' });
      if (!ADMIN) return mostrarAviso('Sem tarefas para você aqui', 'As tarefas deste projeto ainda não foram começadas, ou você não está entre os participantes. Peça a um admin (se você é admin, use "Entrar como admin" aqui em cima).');
      return await comecarTarefas();
    }
    mostrarProjeto(r.projeto);
    if (PEDIDO.get('tarefa')) abrirTarefaPorSid(PEDIDO.get('tarefa')); // veio do sino do programa: abre a tarefa onde marcaram a pessoa
    // projeto renomeado no RENDERIA: o nome das tarefas acompanha
    if (ADMIN && DO_RENDERIA.nome && P.nome !== DO_RENDERIA.nome) { P.nome = DO_RENDERIA.nome; desenhar(); }
  } catch (e) { tratarErro(e); }
}
// o sino do programa leva direto à tarefa (pelo identificador dela no servidor)
function abrirTarefaPorSid(sid) {
  if (!P || MODO !== 'projeto') return false;
  const t = P.tarefas.find((x) => x.sid === sid && !x.removida) || P.etapas.find((e) => e.sid === sid);
  if (!t) return false;
  aba = 'tarefas'; sino = false; aberta = t.id; desenhar();
  return true;
}
window.rkAbrirTarefa = (sid) => abrirTarefaPorSid(sid);
async function comecarTarefas() {
  const ler = async () => { for (const m of DE_MODELO) DOS_MODELOS[m.id] = await lerModelo(m.id); };
  await ler();
  // modelo importado antes desta versão: monta os três na hora
  if (MODELOS && !Object.values(DOS_MODELOS).some(Boolean)) { await gerarModelos(); await ler(); }
  if (!Object.values(DOS_MODELOS).some(Boolean)) return mostrarAviso('Falta o modelo do escritório', 'Abra Templates, aba "Projetos (tarefas)", importe o modelo e volte aqui.');
  NOVO.nome = DO_RENDERIA.nome || 'Projeto'; NOVO.pessoas = []; NOVO.inicio = iso(HOJE); NOVO.uteis = true; TELA = 'novo'; desenhar();
  return undefined;
}

// ---------------- "Minhas tarefas": o que é da pessoa em todos os projetos
let PASSO = 0;            // cada troca de tela: o que chegar atrasado de uma troca anterior não entra
let MINHAS_DE_ANTES = null; // a lista como estava, para voltar na hora
function listaDeMinhas(projetos) {
  PROJETOS = MINHAS_DE_ANTES = projetos;
  MEUS_PROJETOS = PROJETOS.filter((p) => !p.pessoal && p.pessoas.includes(EU)).map((p) => ({ id: p.sid, nome: p.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
async function abrirMinhas() {
  const vez = ++PASSO, deProjeto = TELA === 'projeto' && ATUAL ? ATUAL : null;
  await sairDoProjeto();
  // saindo de um projeto: a lista volta na hora (com o projeto visto já como ficou); o que os outros mudaram chega em seguida
  if (deProjeto && MINHAS_DE_ANTES && vez === PASSO) { listaDeMinhas(MINHAS_DE_ANTES.map((p) => (p.sid === deProjeto.P.sid ? deProjeto.P : p))); TELA = 'minhas'; desenhar(); }
  try {
    const [, r] = await Promise.all([carregarBasico(), api('GET', '/api/app/projetos-minhas')]);
    const lixo = ADMIN ? (await api('GET', '/api/app/projetos/lixeira')).projetos : null;
    if (vez !== PASSO) return; // a pessoa já foi para outro lugar
    listaDeMinhas(r.docs.map((d) => montar(d).P));
    LIXO = lixo; TELA = 'minhas'; desenhar();
    if (window.rkReembolsoConferir) window.rkReembolsoConferir(); // o botão "Reembolsos" (reembolso.js)
  } catch (e) { if (vez === PASSO) tratarErro(e); }
}
async function irAoProjeto(id, numero) {
  await abrirProjeto(id);
  if (numero && ATUAL && tarefa(numero)) { aberta = tarefa(numero).id; desenhar(); }
}
// ---------------- tarefa nova em "Minhas tarefas", e levar uma sem projeto para um projeto
let criandoMinha = false;
['input', 'change'].forEach((tipo) => document.addEventListener(tipo, (ev) => {
  const k = { novaMinha: 'nome', novaMinhaDia: 'prazo', novaMinhaProj: 'projeto' }[ev.target.id];
  if (k) NOVA_MINHA[k] = ev.target.value; // a lista pode ser redesenhada no meio: o que foi escrito continua
}));
async function adicionarMinha() {
  const nome = NOVA_MINHA.nome.trim();
  if (criandoMinha) return;
  if (!nome) { avisar('Escreva o nome da tarefa.'); return; }
  criandoMinha = true;
  // o mesmo identificador até dar certo: se a resposta se perder no caminho, tentar de novo não cria outra
  NOVA_MINHA.id = NOVA_MINHA.id || Sincronia.novoSid('t');
  const { id, projeto } = NOVA_MINHA, prazo = NOVA_MINHA.prazo === null ? iso(HOJE) : NOVA_MINHA.prazo;
  try {
    await api('POST', '/api/app/projetos-minhas', { id, nome, prazo, ...(projeto ? { projeto } : {}) });
    Object.assign(NOVA_MINHA, { nome: '', id: '', prazo: null, projeto: '' }); // a próxima começa de novo sem projeto: nada vai para a equipe por engano
    await abrirMinhas();
    const onde = (MEUS_PROJETOS.find((p) => p.id === projeto) || {}).nome;
    if (onde) avisar(`Criada nas tarefas avulsas de ${onde}.`);
    $('#novaMinha')?.focus(); // pronto para a próxima
  } catch (e) { avisar(`Não consegui criar a tarefa: ${e.message}`); }
  finally { criandoMinha = false; }
}
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'novaMinha' && !ev.isComposing) { ev.preventDefault(); adicionarMinha(); } });
async function levarParaProjeto(sids, projeto) {
  const nome = (MEUS_PROJETOS.find((p) => p.id === projeto) || {}).nome;
  if (!nome) return avisar('Escolha o projeto.');
  if (!(await salvoParaSair())) return undefined;
  let foram = 0, erro = '';
  for (const tarefa of sids) { try { await api('POST', '/api/app/projetos-minhas/mover', { tarefa, projeto }); foram++; } catch (e) { erro = e.message; break; } }
  await abrirMinhas();
  return avisar(erro ? `${foram ? `${foram} de ${sids.length} foram` : 'Não consegui levar'}: ${erro}` : `${foram === 1 ? 'A tarefa foi' : `As ${foram} tarefas foram`} para as tarefas avulsas de ${nome}.`);
}

// trocar o status direto na lista: o projeto é carregado por trás, a mudança passa pelo mesmo caminho de sempre
// (com as mesmas perguntas), e a pessoa continua em "Minhas tarefas". Enquanto NA_LISTA existe, o projeto não é desenhado.
let NA_LISTA = null; // { pronto }: pronto = já pode gravar e voltar assim que não houver menu nem pergunta na tela
async function mexerDaLista(id, numero, fazer) {
  if (NA_LISTA) return;
  const esta = NA_LISTA = { pronto: false };
  try {
    const r = await api('GET', '/api/app/projetos/' + encodeURIComponent(id));
    ATUAL = montar(r.projeto); P = ATUAL.P; calcular(P); congelar();
    const t = tarefa(numero);
    if (t) fazer(t);
    esta.pronto = true; fimDaLista();
  } catch (e) { NA_LISTA = null; ATUAL = null; P = null; avisar(e.message); if (e.semConexao) desenhar(); else await abrirMinhas(); }
}
let fechandoLista = false;
function fimDaLista() {
  setTimeout(async () => {
    if (!NA_LISTA || !NA_LISTA.pronto || fechandoLista || menuSt || dialogo.innerHTML) return;
    fechandoLista = true;
    try {
      await gravar();
      if (ATUAL && temMudanca()) return; // sem conexão: fica com o projeto carregado até conseguir salvar
      NA_LISTA = null; await abrirMinhas();
    } finally { fechandoLista = false; }
  }, 0);
}
['click', 'change', 'keyup'].forEach((tipo) => document.addEventListener(tipo, () => { if (NA_LISTA) fimDaLista(); }));
setInterval(() => { if (NA_LISTA) fimDaLista(); }, 1500);
desenhar = ((base) => function (...a) { if (NA_LISTA && P) { calcular(P); congelar(); return undefined; } return base(...a); })(desenhar);
function statusDaLista(id, numero, botao) {
  const r = botao.getBoundingClientRect();
  return mexerDaLista(id, numero, (t) => abrirMenuStatus({ dataset: { t: String(t.id) }, getBoundingClientRect: () => r }));
}

// ---------------- um projeto
function montar(doc) {
  const projeto = Sincronia.deServidor(doc, {
    numero: numeroDe, url: (k) => URLS[k] || '',
    marcado: (quem, quando) => `feito por ${U(quem).nome}${quando ? ` em ${hora(new Date(quando))}` : ''}`,
    nome: (id) => U(id).nome
  });
  const montado = { id: doc.id, P: projeto, base: Sincronia.paraServidor(projeto, registrarNumero), rev: doc.rev, carregadoEm: Date.now() };
  tirarGrupoAlteracoes(projeto);
  return montado;
}
// O grupo "Alterações" de fora do cronograma acabou (as alterações já são tarefas mãe lá em cima): o follow-up vai para CX e o resto para
// Tarefas avulsas. Feito DEPOIS de guardar a base, então a próxima gravação leva essa mudança ao servidor (uma vez só; nada é apagado).
function tirarGrupoAlteracoes(p) {
  p.tarefas.forEach((t) => { if (t.grupo === 'acomp') t.grupo = /follow.?up/i.test(t.nome) ? 'cx' : 'avulsa'; });
}
function mostrarProjeto(doc) {
  PROJETOS = []; // os status em uso passam a ser os deste projeto
  ATUAL = montar(doc); P = ATUAL.P; TELA = 'projeto'; aba = 'tarefas'; aberta = null;
  filtro.quem = 'todos'; filtro.sit = 'todas'; filtro.st = 'todos'; // todo projeto abre com os filtros em "Todas"
  sino = false;
  GV.base = null; GV.x = null; GV.y = 0;
  Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]);
  desenhar(); window.scrollTo(0, 0);
}
async function abrirProjeto(id) {
  PASSO++;
  try { mostrarProjeto((await api('GET', '/api/app/projetos/' + encodeURIComponent(id))).projeto); }
  catch (e) { tratarErro(e); }
}
// Traz o que os outros mudaram. A resposta demora, e a pessoa pode ter mexido em algo nesse meio-tempo: aí ela NÃO entra (apagaria o que
// acabou de ser feito, ou o texto que está sendo digitado). Fica marcado como atrasado, e vem de novo assim que a tela estiver livre.
//   ja:        não espera a tela ficar livre (quem chamou precisa do resultado), mas antes salva o que estiver pendente
//   descartar: a tela volta ao que está no servidor, mesmo perdendo o que não deu para salvar
async function puxar({ tudo = false, ja = false, descartar = false } = {}) {
  for (let volta = 0; volta < 5; volta++) {
    const atual = ATUAL;
    if (!atual) return;
    const rev = atual.rev;
    const r = await api('GET', `/api/app/projetos/${atual.id}${tudo || atual.atrasado ? '' : `?rev=${rev}`}`);
    if (r.igual || ATUAL !== atual) return;
    if (!descartar && (atual.rev !== rev || temMudanca() || (!ja && ocupado()))) {
      atual.atrasado = true;
      if (!ja) return;
      await gravar();
      continue;
    }
    const antes = atual.P.fimAntes, maeAberta = /^E\d+$/.test(aberta) ? (atual.P.etapas[+aberta.slice(1)] || {}).sid : '';
    tirarDesfazer(); // o "Desfazer" que estiver na tela é dos dados antigos
    ATUAL = montar(r.projeto); P = ATUAL.P; P.fimAntes = antes;
    // outra pessoa pode ter mudado a ordem das tarefas mãe: a que está aberta continua sendo a mesma
    if (maeAberta) aberta = (P.etapas.find((e) => e.sid === maeAberta) || { id: null }).id;
    const f = document.activeElement, campo = f && f.id && cursorEsquecido(f) ? f.id : '';
    desenhar();
    if (campo) document.getElementById(campo)?.focus({ preventScroll: true }); // o cursor continua onde estava
    return;
  }
}

// ---------------- salvar
function imagensPendentes(projeto) {
  const listas = [];
  const olhar = (x) => {
    listas.push(x.anexos || []);
    (x.checklist || []).forEach((i) => listas.push(i.imgs));
    (x.comentarios || []).forEach((c) => { listas.push(c.imgs); (c.itens || []).forEach((i) => listas.push(i.imgs)); });
  };
  projeto.etapas.forEach(olhar); projeto.tarefas.forEach(olhar);
  return listas.flatMap((l) => l.filter((i) => i.arquivo && !i.k).map((i) => ({ lista: l, img: i })));
}
// reduz antes de enviar (e tira os dados escondidos da foto)
async function reduzir(arquivo) {
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * escala)); c.height = Math.max(1, Math.round(bmp.height * escala));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('não consegui ler a imagem'))), 'image/jpeg', 0.85));
}
async function enviarFoto(blob) {
  const f = new FormData();
  f.append('arquivo', blob, 'foto.jpg');
  return api('POST', '/api/app/projetos-fotos', f);
}
async function enviarImagens(projeto) {
  for (const { lista, img } of imagensPendentes(projeto)) {
    situacaoDaGravacao('Enviando imagem…');
    try {
      const r = await enviarFoto(await reduzir(img.arquivo));
      img.k = r.k; URLS[r.k] = r.url; delete img.arquivo;
    } catch (e) {
      if (e.rede) throw e;
      lista.splice(lista.indexOf(img), 1);
      avisar(`Uma imagem não foi enviada: ${e.message}`);
    }
  }
}
function temMudanca() {
  if (!ATUAL) return false;
  Sincronia.ajustarOrdem(ATUAL.P);
  return imagensPendentes(ATUAL.P).length > 0 || Sincronia.diferencas(ATUAL.base, Sincronia.paraServidor(ATUAL.P, registrarNumero)).length > 0;
}
function agendarGravacao() { clearTimeout(agendado); agendado = setTimeout(gravar, 80); }
// Manda as mudanças. O servidor recusa o pacote inteiro quando UMA não vale mais (ex.: o comentário foi apagado por outra pessoa) e diz qual:
// essa sai e as outras seguem. Devolve o motivo de cada uma que ficou de fora.
async function mandar(atual, operacoes) {
  const recusadas = [];
  let fila = operacoes;
  while (fila.length) {
    const lote = fila.slice(0, 400);
    try {
      const r = await api('POST', `/api/app/projetos/${atual.id}/mudancas`, { operacoes: lote, rev: atual.rev });
      atual.rev = r.rev;
      if (r.projeto) atual.atrasado = true; // outra pessoa mudou alguma coisa no meio
      fila = fila.slice(lote.length);
    } catch (e) {
      const n = (e.dados || {}).operacao;
      if (e.rede || !Number.isInteger(n) || !lote[n] || recusadas.length >= 60) throw e;
      recusadas.push({ op: lote[n].op, motivo: e.message });
      fila = fila.filter((_, i) => i !== n);
    }
  }
  return recusadas;
}
function avisarRecusadas(recusadas) {
  const l = recusadas.filter((r) => r.op !== 'comentario.ler'); // só ter lido o que já foi apagado não é perda
  if (!l.length) return;
  const motivos = [...new Set(l.map((r) => r.motivo))].slice(0, 2).join(' ');
  avisar(`${l.length === 1 ? '1 mudança não pôde ser salva' : `${l.length} mudanças não puderam ser salvas`}: ${motivos} O resto foi salvo.`);
}
async function gravar() {
  if (gravando) { repetir_ = true; return gravando; }
  const atual = ATUAL;
  if (!atual) return undefined;
  gravando = (async () => {
    try {
      for (let volta = 0; volta < 20; volta++) {
        await enviarImagens(atual.P);
        Sincronia.ajustarOrdem(atual.P);
        const novo = Sincronia.paraServidor(atual.P, registrarNumero);
        const operacoes = Sincronia.diferencas(atual.base, novo);
        if (!operacoes.length) break;
        situacaoDaGravacao('Salvando…');
        const recusadas = await mandar(atual, operacoes);
        atual.base = novo;
        if (recusadas.length) { atual.atrasado = true; avisarRecusadas(recusadas); }
        situacaoDaGravacao('Salvo');
      }
      semRede = false;
      if (atual.atrasado && ATUAL === atual && !ocupado()) await puxar().catch((e) => { if (!e.rede) tratarErro(e); });
    } catch (e) {
      if (e.rede) {
        semRede = true;
        situacaoDaGravacao('Sem conexão: não salvo ainda. Tentando de novo…', true);
        setTimeout(agendarGravacao, 5000);
      } else if (ATUAL === atual) {
        situacaoDaGravacao('Não salvo', true);
        avisar(`Não consegui salvar: ${e.message} A tela voltou ao que está no servidor.`);
        await puxar({ tudo: true, descartar: true }).catch(tratarErro);
      }
    }
  })();
  try { await gravando; } finally {
    gravando = null;
    if (repetir_) { repetir_ = false; if (!semRede) agendarGravacao(); }
  }
  return undefined;
}
// status novos, renomeados ou com outra cor valem para o escritório todo
async function gravarAjustes() {
  const agora = JSON.stringify([STATUS, CORES]);
  if (!ADMIN || !AJUSTES_SALVOS || agora === AJUSTES_SALVOS) return;
  AJUSTES_SALVOS = agora;
  try { await api('PUT', '/api/app/projetos-ajustes', { status: STATUS, cores: CORES }); }
  catch (e) { AJUSTES_SALVOS = ''; avisar(`Não consegui salvar os status: ${e.message}`); }
}

// ---------------- telas fora do projeto
const pagina = (miolo) => `<main>${miolo}</main>`;
// dentro de um projeto do RENDERIA quem navega é o programa; vindo de "Minhas tarefas", há o caminho de volta
const botaoVoltar = () => (MODO === 'minhas' ? '<button data-app="voltar">← Minhas tarefas</button>' : '');
function telaSemProjeto() {
  if (TELA === 'carregando' || TELA === 'projeto') { tela.innerHTML = pagina('<p class="dim">Carregando…</p>'); return; }
  if (TELA === 'aviso') {
    const b = AVISO.botao || { ac: 'voltar', texto: 'Tentar de novo' };
    tela.innerHTML = `<div class="novo"><div class="caixa"><h1>${esc(AVISO.titulo)}</h1><p class="dim" style="margin:8px 0 14px">${esc(AVISO.texto)}</p><button class="pri" data-app="${b.ac}" data-id="${esc(DO_RENDERIA.id)}">${esc(b.texto)}</button></div></div>`;
    return;
  }
  if (TELA === 'novo') return telaNovo();
  if (TELA === 'modelo') return telaModelo();
  desenharGeral();
  if (abaGeral === 'projetos' && LIXO && LIXO.length) {
    tela.querySelector('main').insertAdjacentHTML('beforeend', `<div class="caixa" style="margin-top:16px"><h2>Tarefas excluídas</h2>${LIXO.map((p) => `<div class="log"><div style="flex:1"><b>${esc(p.nome)}</b></div><button class="peq" data-app="restaurarProjeto" data-id="${esc(p.id)}">Restaurar</button></div>`).join('')}</div>`);
  }
}
const temModeloDe = (arq, int) => !!MODELOS && (arq ? !!MODELOS.combinado : int && !!(MODELOS.interiores || MODELOS.combinado));
const modeloDoNovo = () => { const m = doContratado(NOVO.arq, NOVO.int); return m ? DOS_MODELOS[m.id] : null; };
function previaDoNovo() {
  if (!NOVO.arq && !NOVO.int) return { erro: 'Marque pelo menos um.' };
  const doc = modeloDoNovo();
  if (!doc) return { erro: 'Não há modelo para esta escolha. Importe em Templates, aba "Projetos (tarefas)".' };
  return { p: projetoDoModelo(doc, NOVO) };
}
function telaNovo() {
  const ativos = USUARIOS.filter((u) => u.ativo);
  if (!NOVO.pessoas.length) { const doc = modeloDoNovo(), dele = doc ? escolhidosNoModelo(doc) : []; NOVO.pessoas = ativos.filter((u) => u.admin || u.id === EU || dele.includes(u.id)).map((u) => u.id); }
  if (!NOVO.pessoas.includes(NOVO.arquiteto)) NOVO.arquiteto = NOVO.pessoas.includes(EU) ? EU : NOVO.pessoas[0] || '';
  const previa = previaDoNovo();
  const marca = (k, t) => `<label class="escolha ${NOVO[k] ? 'on' : ''}"><input type="checkbox" data-novo="${k}" ${NOVO[k] ? 'checked' : ''}>${t}</label>`;
  let resumo = previa.erro;
  if (previa.p) {
    const fim = previa.p.etapas.reduce((m, e) => (e.planoAte && (!m || e.planoAte > m) ? e.planoAte : m), null);
    resumo = `${previa.p.etapas.length} etapas · ${previa.p.tarefas.length} tarefas${fim ? ` · entrega prevista em <b style="color:var(--tx)">${fmt(fim)}</b>` : ''}`;
  }
  tela.innerHTML = `<div class="novo"><h1>Começar as tarefas</h1><p class="dim" style="margin-bottom:10px">${esc(NOVO.nome)}</p><div class="caixa" style="display:flex;flex-direction:column;gap:14px">
    <div><label>O que foi contratado</label><div class="escolhas">${marca('arq', 'Arquitetura')}${marca('int', 'Interiores')}</div></div>
    <div><label>Quem participa (vê o projeto)</label><div class="escolhas">${ativos.map((u) => `<label class="escolha ${NOVO.pessoas.includes(u.id) ? 'on' : ''}"><input type="checkbox" data-novo="pessoa" data-v="${u.id}" ${NOVO.pessoas.includes(u.id) ? 'checked' : ''} ${u.admin ? 'disabled' : ''}>${esc(u.nome)}</label>`).join('')}</div></div>
    <div><label for="aq">Arquiteto responsável (fica com tudo que não tem dono)</label><select id="aq" data-novo="arquiteto">${NOVO.pessoas.map((id) => `<option value="${id}" ${NOVO.arquiteto === id ? 'selected' : ''}>${esc(U(id).nome)}</option>`).join('')}</select></div>
    <div><label for="d">Data de início</label><input type="date" id="d" data-novo="inicio" value="${NOVO.inicio}"></div>
    <div><label for="u">Contar prazos em</label><select id="u" data-novo="uteis"><option value="1" ${NOVO.uteis ? 'selected' : ''}>Dias úteis (pula fim de semana e feriado nacional)</option><option value="0" ${NOVO.uteis ? '' : 'selected'}>Dias corridos</option></select></div>
    <p class="dim">${resumo}</p>
    <div class="botoes"><button class="pri" data-app="criar" ${previa.p ? '' : 'disabled'}>Começar as tarefas</button></div></div></div>`;
}
let criando = false;
async function criarNoServidor() {
  if (criando) return;
  const previa = previaDoNovo();
  if (!previa.p) return avisar(previa.erro);
  criando = true;
  try {
    await api('POST', '/api/app/projetos', { id: DO_RENDERIA.id, ...Sincronia.paraCriar(previa.p, registrarNumero), responsavel: NOVO.arquiteto });
    await abrirProjeto(DO_RENDERIA.id); // se outro computador começou antes, abre o que ele começou
  } catch (e) { avisar(`Não consegui começar as tarefas: ${e.message}`); }
  finally { criando = false; }
}
// ---------------- histórico (só admin) e excluir o projeto
let HIST = null; // { id, rev, linhas }
const NOME_CAMPO = {
  nome: 'o nome', resps: 'os responsáveis', ini: 'o início', prazo: 'o fim', di: 'o início', df: 'o fim', status: 'o status', dur: 'os dias', feita: 'a conclusão', ordem: 'a ordem',
  lag: 'a ligação', apos: 'a ligação', tambem: 'a ligação', tipo: 'a ligação', fixo: 'a data', prog: 'o prazo', sem: 'as datas', repete: 'a repetição', rep: 'a repetição', hora: 'o horário',
  inicio: 'a data inicial', pessoas: 'quem participa', responsavel: 'o arquiteto responsável', t: 'o texto', ordemGrupos: 'a ordem dos grupos de fora do cronograma'
};
function fraseDoHistorico(l) {
  const nome = l.nome ? `"${l.nome}"` : '';
  const campos = l.campos || {};
  const quais = () => [...new Set(Object.keys(campos).map((c) => NOME_CAMPO[c]).filter(Boolean))].join(', ') || 'detalhes';
  if (l.op === 'projeto.criar') return 'criou o projeto';
  if (l.op === 'projeto.copia') return `voltou o projeto para como estava em ${hora(new Date(l.nome))}`;
  if (l.op === 'projeto.importar') return 'trouxe o projeto pronto, com as tarefas';
  if (l.op === 'projeto.mudar') return `mudou ${quais()} do projeto`;
  if (l.op === 'projeto.excluir') return 'excluiu as tarefas';
  if (l.op === 'projeto.restaurar') return 'restaurou as tarefas';
  if (l.op === 'tarefa.criar' || l.op === 'etapa.criar') return `criou ${nome}`;
  if (l.op === 'tarefa.excluir') return `excluiu ${nome}`;
  if (l.op === 'tarefa.restaurar') return `restaurou ${nome}`;
  if (l.op === 'tarefa.mudar' && campos.feita) return `${campos.feita[1] ? 'concluiu' : 'reabriu'} ${nome}`;
  if (l.op === 'tarefa.mudar' || l.op === 'etapa.mudar') return `mudou ${quais()} de ${nome}`;
  if (l.op.startsWith('ligacao.')) return `mudou as ligações de ${nome}`;
  if (l.op === 'comentario.criar') return `comentou em ${nome}`;
  if (l.op === 'comentario.excluir') return `excluiu um comentário em ${nome}`;
  if (l.op === 'item.criar') return `incluiu um item em ${nome}`;
  if (l.op === 'item.excluir') return `excluiu um item de ${nome}`;
  if (l.op === 'item.mudar') return `${campos.feito ? (campos.feito[1] ? 'marcou' : 'desmarcou') : 'mudou'} "${l.item || ''}" em ${nome}`;
  if (l.op === 'foto.por') return `colocou uma imagem em ${nome}`;
  return `mexeu nas entregas de ${nome}`;
}
function telaHistorico() {
  const atual = ATUAL;
  if (!atual) return '';
  if (!HIST || HIST.id !== atual.id || HIST.rev !== atual.rev) {
    HIST = { id: atual.id, rev: atual.rev, linhas: HIST && HIST.id === atual.id ? HIST.linhas : null };
    const pedido = HIST;
    api('GET', `/api/app/projetos/${atual.id}/historico`).then((r) => { pedido.linhas = r.historico; if (HIST === pedido && aba === 'historico') desenhar(); }).catch((e) => avisar(e.message));
  }
  const excluida = (sid) => P.tarefas.find((t) => t.sid === sid && t.removida);
  const linhas = !HIST.linhas ? '<p class="dim">Carregando…</p>' : HIST.linhas.map((l) => `<div class="log">${avatar(l.p)}<div style="flex:1"><b>${esc(U(l.p).nome)}</b> ${esc(fraseDoHistorico(l))}<br><span class="dim">${hora(new Date(l.em))}</span></div>${l.op === 'tarefa.excluir' && excluida(l.alvo) ? `<button class="peq" data-app="restaurarTarefa" data-id="${esc(l.alvo)}">Restaurar</button>` : ''}</div>`).join('') || '<p class="dim">Nada ainda.</p>';
  return `${caixaDasCopias(atual)}<div class="caixa"><h2>Tudo o que aconteceu no projeto</h2>${linhas}</div><div class="caixa" style="margin-top:12px"><h2>Excluir as tarefas</h2><p class="dim" style="margin-bottom:8px">Só as tarefas: o projeto no RENDERIA e as imagens não mudam. Um admin traz de volta.</p><button class="peq" data-app="excluirProjeto">Excluir as tarefas deste projeto</button></div>`;
}
// ---------------- cópias de segurança: voltar o projeto para como estava em um dia
let COPIAS = null; // { id, r } r = null enquanto carrega
function caixaDasCopias(atual) {
  if (!ADMIN) return '';
  if (!COPIAS || COPIAS.id !== atual.id) {
    const pedido = COPIAS = { id: atual.id, r: null };
    api('GET', `/api/app/projetos/${atual.id}/copias`).then((r) => { pedido.r = r; }).catch((e) => { pedido.r = { dias: [], guardadas: [], erro: e.message }; })
      .then(() => { if (COPIAS === pedido && ATUAL === atual && aba === 'historico') desenhar(); });
  }
  const r = COPIAS.r, opcao = (c, texto) => `<option value="${esc(c.qual)}">${texto} ${hora(new Date(c.em))}</option>`;
  const corpo = !r ? '<p class="dim">Carregando…</p>' : r.erro ? `<p class="dim">${esc(r.erro)}</p>` : !r.dias.length && !r.guardadas.length ? '<p class="dim">Ainda não há nenhuma. A primeira sai sozinha hoje.</p>'
    : `<div style="display:flex;gap:8px;flex-wrap:wrap"><select id="qualCopia" aria-label="Escolha a cópia">${r.guardadas.map((c) => opcao(c, 'Antes da restauração de')).join('')}${r.dias.map((c) => opcao(c, 'Cópia de')).join('')}</select><button class="peq" data-app="verCopia">Voltar para esta cópia</button></div>`;
  return `<div class="caixa" style="margin-bottom:12px"><h2>Cópias de segurança</h2><p class="dim" style="margin-bottom:8px">O programa guarda uma por dia, durante 60 dias. Só este projeto muda.</p>${corpo}</div>`;
}
async function perguntarCopia() {
  const campo = $('#qualCopia'), qual = campo.value, nome = campo.selectedOptions[0].textContent;
  await gravar();
  const { copia, agora } = await api('GET', `/api/app/projetos/${ATUAL.id}/copias/${encodeURIComponent(qual)}`);
  const linha = (c) => `${c.tarefas} tarefas (${c.feitas} concluídas) e ${c.comentarios} comentários`;
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true" aria-label="Voltar para a cópia"><div class="caixa"><h2>Voltar "${esc(P.nome)}" para esta cópia?</h2>
    <p><b>${esc(nome)}</b><br>${linha(copia)}</p><p><b>Como está agora</b><br>${linha(agora)}</p>
    <p class="dim">Tudo o que foi feito nas tarefas depois da cópia sai da tela, para todo mundo. Como está agora fica guardado aqui, e dá para voltar. Uma imagem apagada há mais de um dia pode não voltar.</p>
    <div class="botoes"><button data-ac="nao">Cancelar</button><button class="vermelho" data-app="voltarCopia" data-id="${esc(qual)}">Voltar para a cópia</button></div></div></div>`;
}
async function voltarParaCopia(qual) {
  await gravar();
  if (temMudanca()) return avisar('Ainda não consegui salvar o que você mudou aqui. Tente de novo em instantes.');
  await api('POST', `/api/app/projetos/${ATUAL.id}/copias/${encodeURIComponent(qual)}/voltar`, {});
  dialogo.innerHTML = ''; aberta = null; COPIAS = null;
  await puxar({ ja: true });
  avisar('Pronto. O projeto voltou para a cópia escolhida.');
}
function perguntarExclusao() {
  dialogo.innerHTML = `<div class="veu" role="dialog" aria-modal="true"><div class="caixa"><h2>Excluir as tarefas deste projeto?</h2><p>Escreva o nome <b>${esc(P.nome)}</b> para confirmar.</p><input id="nomeExcluir" style="width:100%" autocomplete="off"><div class="botoes"><button data-ac="nao">Cancelar</button><button class="vermelho" data-app="excluirDeVez">Excluir</button></div></div></div>`;
  $('#nomeExcluir').focus();
}

// ---------------- botões e campos desta parte
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-app]');
  if (!b || b.disabled) return;
  const ac = b.dataset.app, id = b.dataset.id;
  try {
    if (ac === 'voltar') { if (await salvoParaSair()) await inicio(); }
    else if (ac === 'criar') await criarNoServidor();
    else if (ac === 'addMinha') await adicionarMinha();
    else if (ac === 'levar') { const t = tarefa(id); if (t) { b.disabled = true; try { await levarParaProjeto([t.sid], $('#levarProj').value); } finally { b.disabled = false; } } }
    else if (ac === 'restaurarProjeto') { await api('POST', `/api/app/projetos/${encodeURIComponent(id)}/restaurar`, {}); await inicio(); }
    else if (ac === 'restaurarTarefa') { const t = P.tarefas.find((x) => x.sid === id); if (t) { t.removida = false; desenhar(); } }
    else if (ac === 'verCopia') await perguntarCopia();
    else if (ac === 'voltarCopia') { b.disabled = true; try { await voltarParaCopia(id); } finally { b.disabled = false; } }
    else if (ac === 'excluirProjeto') perguntarExclusao();
    else if (ac === 'excluirDeVez') {
      const nome = $('#nomeExcluir').value;
      await gravar();
      await api('DELETE', `/api/app/projetos/${ATUAL.id}`, { confirmacao: nome });
      dialogo.innerHTML = ''; ATUAL = null; await inicio();
    }
  } catch (e) { avisar(e.message); }
});
document.addEventListener('change', async (ev) => {
  const c = ev.target;
  if (c.dataset.quem) {
    QUEM = { ...QUEM, [c.dataset.quem]: c.value };
    try { await api('PUT', '/api/app/projetos-ajustes', { quem: QUEM }); } catch (e) { avisar(e.message); }
    return;
  }
  if (c.dataset.mudar === 'tema') localStorage.setItem('rk-projetos-tema', c.value);
  if (c.dataset.mudar === 'letra') localStorage.setItem('rk-projetos-letra', c.value);
  const k = c.dataset.novo;
  if (!k) return;
  if (k === 'pessoa') NOVO.pessoas = c.checked ? [...NOVO.pessoas, c.dataset.v] : NOVO.pessoas.filter((x) => x !== c.dataset.v);
  else if (k === 'arq' || k === 'int') NOVO[k] = c.checked;
  else if (k === 'uteis') NOVO.uteis = c.value === '1';
  else NOVO[k] = c.value || NOVO[k];
  desenhar();
});

// ---------------- em "Minhas tarefas" não há projeto aberto: o clique na lista leva ao projeto
// (na captura, para a tela da prévia não tratar o clique como se o projeto estivesse aberto)
document.addEventListener('click', (ev) => {
  if (MODO !== 'minhas' || TELA !== 'minhas' || linhaParaSelecionar(ev)) return; // Ctrl ou Shift: seleciona a linha (lote.js)
  const b = ev.target.closest('[data-ac]');
  if (!b || !['irPara', 'abrirProj', 'stMenu', 'cartao', 'verAvisoG'].includes(b.dataset.ac)) return;
  const projeto = PROJETOS[+b.dataset.p];
  ev.stopPropagation(); ev.preventDefault();
  sino = false;
  if (NA_LISTA) { fecharMenuStatus(); return fimDaLista(); } // clicou em outra coisa com o menu aberto: só fecha
  if (!projeto) return;
  if (b.dataset.ac === 'stMenu') statusDaLista(projeto.sid, b.dataset.t, b);
  else irAoProjeto(projeto.sid, b.dataset.t);
}, true);
// outra pessoa pode ter mudado alguma coisa: o programa chama isto ao voltar para a tela
// e isto antes de trocar de projeto no mesmo quadro
window.rkGravar = () => gravar();
window.rkPendente = () => !!ATUAL && temMudanca();
window.rkAtualizar = async () => {
  if (MODO !== 'minhas' || NA_LISTA || SEM_CONEXAO) return; // sem conexão, fica o que já está na tela
  if (TELA === 'minhas') { if (!ocupado() && !gravando) abrirMinhas(); return; }
  if (TELA !== 'projeto') return;
  if (!(await salvoParaSair())) return;
  dialogo.innerHTML = ''; fecharMenuStatus(); fecharPop(); menu = null; sino = false; abaGeral = 'minhas';
  abrirMinhas();
};

// ---------------- salvar depois de cada ação, e buscar o que mudou
['click', 'change', 'keydown', 'pointerup', 'paste'].forEach((tipo) => document.addEventListener(tipo, () => { if (ATUAL) agendarGravacao(); gravarAjustes(); }));
desenhar = ((base) => function (...a) { const r = base(...a); if (ATUAL) agendarGravacao(); return r; })(desenhar);
// enquanto a pessoa está no meio de alguma coisa, a tela não é redesenhada
let mexeuEm = 0;
['keydown', 'input', 'pointerdown', 'compositionstart'].forEach((tipo) => document.addEventListener(tipo, () => { mexeuEm = Date.now(); }, true));
// O cursor fica em "Nova tarefa" depois de criar uma. Campo de texto vazio e sem ninguém mexendo há 10 s não é alguém escrevendo.
const cursorEsquecido = (f) => (f.tagName === 'TEXTAREA' || (f.tagName === 'INPUT' && f.type === 'text')) && f.value === '' && f.defaultValue === '' && Date.now() - mexeuEm > 10000;
function ocupado() {
  const f = document.activeElement;
  const escrevendo = f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && f.type !== 'checkbox' && !cursorEsquecido(f);
  // com o "Desfazer" na tela também não: ele desfaz em cima do que está aqui
  return escrevendo || !!dialogo.innerHTML || !!menuSt || !!pop || !!menu || !!document.querySelector('.arrastando, .avisoT button');
}
setInterval(async () => {
  if (!ATUAL || gravando || semRede || document.visibilityState !== 'visible' || ocupado() || temMudanca()) return;
  // os endereços das imagens valem 1 hora: de tempos em tempos vem tudo de novo
  try {
    const tudo = Date.now() - ATUAL.carregadoEm > 40 * 60 * 1000;
    if (tudo) await carregarBasico(); // as fotos da equipe também têm endereço que vence
    await puxar({ tudo });
  }
  catch (e) { if (!e.rede) tratarErro(e); }
}, 15000);
// programa aberto de um dia para o outro: os atrasos e os avisos de prazo passam a ser os do dia novo
setInterval(() => {
  virarODia();
  if (diaDesenhado !== iso(HOJE) && (TELA === 'minhas' || ATUAL) && !NA_LISTA && !gravando && !ocupado()) desenhar();
}, 30000);
window.addEventListener('beforeunload', (ev) => { if (temMudanca()) { ev.preventDefault(); ev.returnValue = ''; } });

// ---------------- começo
(function comecar() {
  const q = new URLSearchParams(location.search);
  // dentro do programa (app=1) quem manda no tema é o programa
  const noPrograma = q.get('app') === '1';
  const pedido = ['claro', 'cinza', 'bege', 'escuro'].includes(q.get('tema')) ? q.get('tema') : '';
  const tema = (noPrograma ? pedido : localStorage.getItem('rk-projetos-tema') || pedido) || 'escuro';
  document.documentElement.dataset.tema = tema;
  document.documentElement.dataset.letra = localStorage.getItem('rk-projetos-letra') || 'antes'; // 'antes' é a letra menor
  topo.innerHTML = `<span id="gravacao" class="gravacao" aria-live="polite"></span><span class="esp"></span>${noPrograma ? '' : `<label for="tm">Tema</label><select id="tm" data-mudar="tema">${['escuro', 'claro', 'cinza', 'bege'].map((x) => `<option ${x === tema ? 'selected' : ''}>${x}</option>`).join('')}</select>`}<label for="lt">Letra</label><select id="lt" data-mudar="letra">${[['antes', 'menor'], ['maior', 'maior'], ['bem', 'bem maior']].map(([v, n]) => `<option value="${v}" ${document.documentElement.dataset.letra === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  desenhar();
  // o programa recarrega a página quando a pessoa troca de usuário
  inicio();
})();
