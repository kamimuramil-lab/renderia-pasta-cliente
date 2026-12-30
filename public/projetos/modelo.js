// O MODELO do escritório (janela Templates do programa, aba "Projetos (tarefas)"). Cada modelo é um projeto de verdade, guardado
// à parte no servidor: a tela é a MESMA das tarefas (datas, responsáveis, ligações, listas) e o que está nele é o que nasce no
// projeto. Salva sozinho, como as tarefas. Não muda projetos já começados.
'use strict';

const DE_MODELO = [
  { id: 'modelo_arquitetura', nome: 'Arquitetura', arq: true, int: false },
  { id: 'modelo_interiores', nome: 'Interiores', arq: false, int: true },
  { id: 'modelo_completo', nome: 'Arquitetura + Interiores', arq: true, int: true }
];
const doContratado = (arq, int) => DE_MODELO.find((m) => m.arq === !!arq && m.int === !!int);
let QUAL_MODELO = 'modelo_arquitetura';
let DOS_MODELOS = {}; // id -> documento do servidor, lidos ao começar um projeto

async function lerModelo(id) {
  try { return (await api('GET', '/api/app/projetos/' + id)).projeto; }
  catch (e) { if (e.status === 404 && !(e.dados || {}).semRecurso) return null; throw e; }
}
// as datas do modelo são de exemplo: contam a partir de uma segunda-feira
const segundaDesta = () => { const h = new Date(); const d = dia(h.getFullYear(), h.getMonth(), h.getDate()); return soma(d, -((d.getDay() + 6) % 7)); };

// monta os modelos a partir do arquivo importado (o formato antigo, só com etapas, atividades e dias)
async function gerarModelos({ substituir = false } = {}) {
  const hoje = HOJE, inicio = segundaDesta();
  const todos = USUARIOS.filter((u) => u.ativo).map((u) => u.id);
  HOJE = inicio; hojeFixo = true;
  try {
    for (const m of DE_MODELO) {
      if (!temModeloDe(m.arq, m.int) || (!m.arq && !MODELOS.interiores)) continue;
      const p = criarProjeto({ nome: m.nome, arq: m.arq, int: m.int, uteis: true, inicio: iso(inicio), pessoas: todos, arquiteto: EU });
      await api('POST', '/api/app/projetos', { id: m.id, substituir, ...Sincronia.paraCriar(p, registrarNumero), responsavel: EU });
    }
  } finally { HOJE = hoje; hojeFixo = false; }
}

// ---------------- a tela
async function abrirModelo() {
  await sairDoProjeto();
  NO_MODELO = true;
  document.documentElement.classList.add('no-modelo');
  try {
    await carregarBasico();
    if (!ADMIN) { TELA = 'modelo'; desenhar(); return; }
    let doc = await lerModelo(QUAL_MODELO);
    if (!doc && MODELOS) { await gerarModelos(); doc = await lerModelo(QUAL_MODELO); }
    if (doc) mostrarModelo(doc); else { TELA = 'modelo'; desenhar(); }
  } catch (e) { tratarErro(e); }
}
function mostrarModelo(doc) {
  HOJE = deIso(doc.inicio); // no modelo nada está atrasado
  mostrarProjeto(doc);
  // no modelo, qualquer pessoa da equipe pode ser escolhida
  const ativos = USUARIOS.filter((u) => u.ativo).map((u) => u.id);
  if (ativos.some((id) => !P.pessoas.includes(id))) { P.pessoas = [...new Set([...P.pessoas, ...ativos])]; desenhar(); }
}
async function trocarModelo(id) {
  await sairDoProjeto();
  QUAL_MODELO = id; TELA = 'carregando'; desenhar();
  try {
    const doc = await lerModelo(id);
    if (doc) mostrarModelo(doc); else { TELA = 'modelo'; desenhar(); }
  } catch (e) { tratarErro(e); }
}

function cabecaDoModelo() {
  return `<div class="abas mod-quais" role="group" aria-label="Qual modelo">${DE_MODELO.map((m) => `<button class="${QUAL_MODELO === m.id ? 'on' : ''}" data-mod="qual" data-v="${m.id}">${m.nome}</button>`).join('')}</div>
    <div class="cab"><p class="dim mod-nota">O projeto nasce exatamente como está aqui. As datas são de exemplo: no projeto, tudo anda para a data de início que você escolher, mantendo os intervalos. Salva sozinho, e não muda projetos já começados.</p>
      <div class="cab-dir"><label class="anexar">Trocar pelo arquivo…<input type="file" id="arqModelo" accept=".rkmodelo,.json"></label></div></div>
    <p class="dim" id="andamentoModelo" aria-live="polite"></p>`;
}
// sem documento para mostrar: quem não é admin, ou o modelo ainda não foi importado
function telaModelo() {
  if (!ADMIN) {
    tela.innerHTML = '<div class="novo"><div class="caixa"><h1>Modelo do escritório</h1><p class="dim" style="margin-top:8px">Só um admin muda o modelo. Se você é admin, use "Entrar como admin" aqui em cima.</p></div></div>';
    return;
  }
  tela.innerHTML = `<main>${cabecaDoModelo()}<div class="caixa"><p>Este modelo ainda não existe. Use "Trocar pelo arquivo…" para importar o arquivo do modelo do escritório.</p>${MODELOS ? '' : `
    <p style="margin-top:14px"><button class="pri" data-mod="basico">Começar pelo modelo básico</button></p>
    <p class="dim" style="margin-top:6px">Traz as etapas mais comuns de um projeto de arquitetura e de interiores, com listas do que conferir. Depois você muda, tira e acrescenta o que quiser.</p>`}</div></main>`;
}

// ---------------- tarefas mãe: criar, mudar de lugar e excluir (num projeto de verdade isso não existe)
async function mexerNoModelo(operacoes) {
  await gravar();
  if (!ATUAL) return false;
  try {
    await api('POST', `/api/app/projetos/${ATUAL.id}/mudancas`, { operacoes, rev: ATUAL.rev });
    await puxar({ tudo: true, ja: true });
    return true;
  } catch (e) { avisar(e.message); return false; }
}
async function novaTarefaMae() {
  const ultima = P.etapas[P.etapas.length - 1];
  const bloco = ultima ? ultima.bloco : (QUAL_MODELO === 'modelo_interiores' ? 'Interiores' : 'Arquitetura');
  const sid = Sincronia.novoSid('e');
  const ordem = P.etapas.reduce((m, e) => Math.max(m, e.ordem || 0), -1) + 1;
  if (!(await mexerNoModelo([{ op: 'etapa.criar', id: sid, campos: { nome: 'Nova tarefa mãe', bloco, ordem, dur: 5, prog: true, apos: 'auto', tipo: 'FS', lag: 0, fixo: '' } }]))) return;
  const i = P.etapas.findIndex((e) => e.sid === sid);
  if (i >= 0) { aberta = P.etapas[i].id; ABERTOS['T' + i] = true; desenhar(); }
}
// Muda a ordem das tarefas mãe (alça de arrastar, ou Subir/Descer no modelo). Serve para projeto e para modelo.
// `novaVisivel` pode ter só parte delas (filtro na tela): as escondidas ficam onde estão.
// Quem "inicia após" uma tarefa mãe que ficou mais adiante volta para o automático (senão as datas não fecham).
// Devolve true se mudou.
async function reordenarMaes(novaVisivel) {
  const antes = P.etapas.map((e) => e.sid);
  const ordem = ArrastarOrdem.aplicarOrdemVisivel(antes, novaVisivel);
  if (ordem.join() === antes.join()) return false;
  const lugar = new Map(ordem.map((sid, n) => [sid, n]));
  const operacoes = ordem.map((sid, n) => ({ op: 'etapa.mudar', id: sid, campos: { ordem: n } }));
  P.etapas.forEach((e) => {
    const ficam = (e.tambem || []).filter((l) => P.etapas[l.i] && lugar.get(P.etapas[l.i].sid) < lugar.get(e.sid));
    if (ficam.length !== (e.tambem || []).length) operacoes.push({ op: 'etapa.mudar', id: e.sid, campos: { tambem: ficam.map((l) => ({ i: P.etapas[l.i].sid, tipo: l.tipo, lag: l.lag })) } });
    if (typeof e.apos !== 'number' || !P.etapas[e.apos]) return;
    if (lugar.get(P.etapas[e.apos].sid) >= lugar.get(e.sid)) operacoes.push({ op: 'etapa.mudar', id: e.sid, campos: { apos: 'auto' } });
  });
  // o que estava aberto continua aberto e o que estava fechado continua fechado, no lugar novo (vale o que a pessoa VIA na tela,
  // inclusive as que abrem sozinhas por padrão ou por causa do filtro)
  const viaAberta = new Map(P.etapas.map((e) => [e.sid, document.querySelector(`.etapa[data-id="${e.sid}"] > .e-topo`)?.dataset.a === '1']));
  const noCronograma = P.etapas.filter((e) => GV.abertas.has(e.id)).map((e) => e.sid);
  aberta = null;
  if (!(await mexerNoModelo(operacoes))) return false;
  Object.keys(ABERTOS).filter((k) => /^T\d+$/.test(k)).forEach((k) => delete ABERTOS[k]);
  P.etapas.forEach((e, i) => { ABERTOS['T' + i] = viaAberta.get(e.sid) === true; });
  GV.abertas = new Set([...[...GV.abertas].filter((k) => !/^E\d+$/.test(k)), ...P.etapas.filter((e) => noCronograma.includes(e.sid)).map((e) => e.id)]);
  desenhar();
  return true;
}
// Muda a ordem dos grupos de fora do cronograma (Tarefas avulsas, Reuniões e visitas, CX). A ordem vai com o projeto.
function reordenarGrupos(novaVisivel) {
  const antes = ordemDosGrupos();
  const ordem = ArrastarOrdem.aplicarOrdemVisivel(antes, novaVisivel);
  if (ordem.join() === antes.join()) return false;
  P.ordemGrupos = ordem;
  registrar('mudou a ordem dos grupos de fora do cronograma');
  desenhar();
  return true;
}
async function moverTarefaMae(i, passo) {
  const j = i + passo;
  if (j < 0 || j >= P.etapas.length) return;
  const ordem = P.etapas.map((e) => e.sid);
  [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  if (await reordenarMaes(ordem)) { aberta = 'E' + j; desenhar(); }
}
function excluirTarefaMae(i) {
  const e = P.etapas[i], n = daEtapa(i).length;
  confirmar('Excluir a tarefa mãe?', `"${esc(e.nome)}"${n ? ` e ${n === 1 ? 'a atividade dela saem' : `as ${n} atividades dela saem`}` : ' sai'} do modelo.`, 'Excluir', true, () => {
    aberta = null;
    Object.keys(ABERTOS).forEach((k) => delete ABERTOS[k]);
    mexerNoModelo([{ op: 'etapa.excluir', id: e.sid }]);
  });
}
// o que aparece a mais na tarefa mãe aberta, só no modelo
function ferramentasDaMae(e) {
  const i = +e.id.slice(1);
  const blocos = QUAL_MODELO === 'modelo_completo' ? ['Início', 'Arquitetura', 'Interiores'] : ['Início', QUAL_MODELO === 'modelo_interiores' ? 'Interiores' : 'Arquitetura'];
  return `<div class="mod-mae"><label>Parte<select data-mod="bloco" data-v="${i}">${[...new Set([...blocos, e.bloco])].map((b) => `<option ${b === e.bloco ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
    <button class="peq" data-mod="subir" data-v="${i}" ${i ? '' : 'disabled'}>Subir</button><button class="peq" data-mod="descer" data-v="${i}" ${i < P.etapas.length - 1 ? '' : 'disabled'}>Descer</button>
    <button class="peq" data-mod="excluirMae" data-v="${i}">Excluir tarefa mãe</button></div>`;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-mod]');
  if (!b || b.disabled) return;
  const ac = b.dataset.mod, v = b.dataset.v;
  if (ac === 'qual') trocarModelo(v);
  else if (ac === 'porMae') novaTarefaMae();
  else if (ac === 'basico') { b.disabled = true; usarModeloBasico(); }
  else if (ac === 'subir') moverTarefaMae(+v, -1);
  else if (ac === 'descer') moverTarefaMae(+v, 1);
  else if (ac === 'excluirMae') excluirTarefaMae(+v);
});
document.addEventListener('change', (ev) => {
  const c = ev.target;
  if (c.id === 'arqModelo') {
    const escolhido = c.files[0];
    if (!escolhido) return;
    c.value = '';
    if (!MODELOS && !P) { importarModelo(escolhido); return; }
    confirmar('Trocar pelo arquivo?', 'Os três modelos (Arquitetura, Interiores e os dois juntos) são refeitos a partir do arquivo, inclusive o que você mudou aqui. Os projetos já começados não mudam.', 'Trocar', true, () => importarModelo(escolhido));
    return;
  }
  const ac = c.dataset.mod;
  if (!P || !ac) return;
  if (ac === 'nomeMae') {
    const e = P.etapas[+c.dataset.v], nome = c.value.trim();
    if (nome) e.nome = nome;
    desenhar();
  } else if (ac === 'bloco') { P.etapas[+c.dataset.v].bloco = c.value; desenhar(); }
});

const deDataUrl = (u) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(u || '');
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
};
// escritório que ainda não tem modelo: começa pelo básico (modelo-basico.js). `versao: ''` = só se ninguém pôs um antes.
async function usarModeloBasico() {
  const falar = (t) => { const el = $('#andamentoModelo'); if (el) el.textContent = t; };
  try {
    falar('Montando os modelos…');
    await api('PUT', '/api/app/projetos-modelo', { versao: '', modelo: ModeloBasico() });
    await carregarBasico();
    await gerarModelos();
    await trocarModelo(QUAL_MODELO);
    avisar('Modelo básico pronto. Mude o que quiser: salva sozinho.');
  } catch (e) { desenhar(); avisar(`Não consegui montar: ${e.message}`); }
}
async function importarModelo(arquivo) {
  const falar = (t) => { const el = $('#andamentoModelo'); if (el) el.textContent = t; };
  try {
    falar('Lendo o arquivo…');
    const m = JSON.parse(await arquivo.text());
    if (m.tipo !== 'renderia-modelo-projetos') throw new Error('este não é um arquivo de modelo de projetos.');
    const chaves = new Map();
    const todas = Object.entries(m.imagens || {});
    let n = 0;
    for (const [nome, dados] of todas) {
      falar(`Enviando imagem ${++n} de ${todas.length}…`);
      const blob = deDataUrl(dados);
      if (blob) chaves.set(nome, (await enviarFoto(blob)).k);
    }
    const trocarImgs = (l) => (l || []).map((k) => chaves.get(k)).filter(Boolean);
    for (const parte of [m.combinado, m.interiores]) {
      for (const e of (parte && parte.etapas) || []) for (const a of e.atividades || []) {
        a.anexos = trocarImgs(a.anexos);
        for (const c of a.checklist || []) c.img = trocarImgs(c.img);
      }
    }
    falar('Montando os modelos…');
    await sairDoProjeto();
    await api('PUT', '/api/app/projetos-modelo', { modelo: { combinado: m.combinado, interiores: m.interiores } });
    await carregarBasico();
    await gerarModelos({ substituir: true });
    await trocarModelo(QUAL_MODELO);
    avisar('Modelo importado.');
  } catch (e) { falar(''); avisar(`Não consegui importar: ${e.message}`); }
}

// ---------------- o projeto que nasce do modelo
// Copia o que está no modelo, anda as datas para o início escolhido e zera o que é do andamento.
function projetoDoModelo(doc, op) {
  const p = Sincronia.deServidor(doc, { numero: numeroDe, url: (k) => URLS[k] || '', marcado: () => '' });
  const de = deIso(p.inicio), para = deIso(op.inicio), eraUteis = !!p.uteis;
  const data = (s) => (s ? iso(andar(para, saltos(de, deIso(s), eraUteis), op.uteis)) : '');
  // dias úteis <-> corridos: 5 viram 7
  const f = eraUteis === op.uteis ? 1 : op.uteis ? 5 / 7 : 7 / 5;
  const dias = (v) => (v ? Math.sign(v) * Math.max(1, Math.round(Math.abs(v) * f)) : v);
  const lista = (l) => l.map((i) => ({ ...i, feito: false, por: '' }));
  const zerado = (x) => ({ ...x, status: '', comentarios: [], cliente: [], pausas: [], parada: undefined, checklist: lista(x.checklist), pontes: (x.pontes || []).map((v) => ({ ...v, n: dias(v.n) })) });
  p.etapas = p.etapas.map((e) => ({ ...zerado(e), dur: dias(e.dur), lag: dias(e.lag), tambem: (e.tambem || []).map((l) => ({ ...l, lag: dias(l.lag) })), fixo: data(e.fixo), antes: e.antes ? { ...e.antes, lag: dias(e.antes.lag), fixo: data(e.antes.fixo), status: '' } : null }));
  p.tarefas = p.tarefas.filter((t) => !t.removida).map((t) => ({
    ...zerado(t), prazo: data(t.prazo), ini: data(t.ini), ancora: data(t.ancora), di: dias(t.di), df: dias(t.df), dur: dias(t.dur),
    lag: Object.fromEntries(Object.entries(t.lag || {}).map(([k, v]) => [k, dias(v)])), feita: false, feitaEm: '', feitaPor: '', vezes: []
  }));
  Object.assign(p, { nome: op.nome, inicio: op.inicio, uteis: op.uteis, pessoas: [...op.pessoas], responsavel: op.arquiteto, bases: [] });
  return calcular(p);
}
// quem o modelo já escolheu para alguma tarefa entra marcado como participante
const escolhidosNoModelo = (doc) => [...new Set([...doc.etapas, ...doc.tarefas].flatMap((x) => [...(x.resps || []), ...(x.padrao || [])]))];
