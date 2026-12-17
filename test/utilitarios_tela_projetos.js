// Simulador da tela das Tarefas para os testes (sem navegador): roda os arquivos REAIS da página (ordem, sincronia, tela, modelo e app) num
// contexto isolado, com uma página de mentira, falando direto com lib/projetos.js. Cada cliente() é uma pessoa com a tela aberta.
//   red.fora = sem internet; red.ida / red.volta = segurar o pedido ou a resposta; rel.agora = o relógio dela.
const vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os');
const R = path.join(__dirname, '..');
const lib = require(R + '/lib/projetos'), equipe = require(R + '/lib/equipe'), modelo = require(R + '/lib/projetos-modelo');
const PASTA = R + '/public/projetos/';
const el = (nome) => { const e = { nome, innerHTML: '', dataset: {}, style: {}, classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, scrollTop: 0, className: '',
  querySelector: () => null, querySelectorAll: () => [], appendChild() {}, insertAdjacentHTML(_, h) { e.innerHTML2 = h; }, addEventListener() {}, remove() {}, setAttribute() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 0, right: 0 }), offsetWidth: 1, offsetHeight: 1, value: '', scrollIntoView() {} }; return e; };
function cliente({ estado, conta, tk, hash, hoje, servidor }) {
  const els = { '#tela': el('tela'), '#extra': el('extra'), '#dialogo': el('dialogo'), '#topo': el('topo'), '.gaveta': el('gaveta') };
  els['#extra'].querySelectorAll = () => [];
  els['#dialogo'].querySelector = () => el('x');
  const avisos = [], ouvintes = {}, rel = { agora: hoje ? Date.parse(hoje + 'T13:00:00') : Date.now() };
  const D = class extends Date { constructor(...a) { if (a.length) super(...a); else super(rel.agora); } static now() { return rel.agora; } };
  const doc = { getElementById: () => el('id'), head: el('head'), body: el('body'), querySelector: (s) => els[s] || null,
    querySelectorAll: (s) => (s !== '#tela .sel-ck' ? [] : [...els['#tela'].innerHTML.matchAll(/class="sel-ck" data-sel="([^"]+)"/g)].map((m) => ({ dataset: { sel: m[1] }, checked: false, closest: () => null }))), // as caixas de seleção que estão na tela
    addEventListener: (t, f) => (ouvintes[t] = ouvintes[t] || []).push(f), createElement: () => { const e = el('novo'); Object.defineProperty(e, 'textContent', { set(v) { avisos.push(v); }, get() { return ''; } }); e.querySelector = () => ({}); return e; }, documentElement: el('html'), visibilityState: 'visible', activeElement: null };
  const red = { atraso: 0, fora: false, antes: null, pedidos: [] };
  const base = [estado, conta, tk];
  const rota = (m, c, corpo) => {
    const [p, q] = c.split('?'); let r;
    if (p === '/saude') return { ok: true };
    if (p === '/api/app/equipe') return { pessoas: equipe.ler(estado, conta).pessoas.map((x) => ({ id: x.id, nome: x.nome, admin: x.admin, ativo: x.ativo })) };
    if (p === '/api/app/projetos-modelo') return modelo.ver(...base);
    if (p === '/api/app/projetos-minhas') return m === 'POST' ? lib.criarMinha(...base, corpo) : lib.minhas(...base);
    if (p === '/api/app/projetos-minhas/mover') return lib.moverMinha(...base, corpo);
    if (p === '/api/app/projetos-ajustes') return {};
    if (p === '/api/app/projetos-avisos') return lib.sino(...base);
    if (p === '/api/app/projetos/lixeira') return { projetos: lib.lixeira(...base) };
    if (p === '/api/app/projetos') return lib.criar(...base, corpo);
    if ((r = /^\/api\/app\/projetos\/([^/]+)\/mudancas$/.exec(p))) return lib.mudar(...base, r[1], corpo);
    if ((r = /^\/api\/app\/projetos\/([^/]+)\/historico$/.exec(p))) return { historico: lib.historico(...base, r[1]) };
    if ((r = /^\/api\/app\/projetos\/([^/]+)$/.exec(p))) return lib.ver(...base, r[1], new URLSearchParams(q).get('rev') || undefined);
    throw new Error('rota? ' + c);
  };
  const ctx = { document: doc, location: { hash: hash || '', search: '?app=1' }, sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null, setItem() {} }, console, URLSearchParams, URL, AbortController, FormData: class {}, Blob: class {}, TextEncoder,
    structuredClone, setTimeout: (f, n) => setTimeout(f, n), clearTimeout, setInterval: (f, n) => { (ctx.__int = ctx.__int || []).push([f, n]); return 0; }, clearInterval() {}, innerHeight: 900, innerWidth: 1500, scrollTo() {}, addEventListener() {}, requestAnimationFrame: (f) => setTimeout(f, 0), CSS: { escape: (x) => x },
    ResizeObserver: class { observe() {} }, MutationObserver: class { observe() {} }, crypto: require('crypto').webcrypto, Date: D, Node: {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async (c, o) => { const corpo = o.body ? JSON.parse(o.body) : undefined; red.pedidos.push([o.method, c, corpo]);
      if (red.fora) throw new Error('rede');
      if (red.ida) await red.ida(o.method, c);
      let st = 200, j; try { j = JSON.parse(JSON.stringify(rota(o.method, c, corpo))); } catch (e) { if (!e.status) throw e; st = e.status; j = { erro: e.message, ...e.extra }; }
      if (red.volta) await red.volta(o.method, c);
      return { ok: st === 200, status: st, json: async () => j }; } };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['conexao.js', 'ordem.js', 'sincronia.js', 'calculo.js', 'tela.js', 'modelo.js', 'app.js', 'lote.js']) vm.runInContext(fs.readFileSync(PASTA + f, 'utf8'), ctx, { filename: f });
  const ev = (s) => vm.runInContext(s, ctx);
  return { ev, ctx, els, avisos, ouvintes, rel, red, espera: (n) => new Promise((k) => setTimeout(k, n)), intervalo: (n) => Promise.all(ctx.__int.filter((x) => x[1] === n).map((x) => x[0]())) };
}
// um projeto com n tarefas mãe e duas pessoas (Ana, admin, e Bia)
const novo = (n = 4, tarefasPor = 3, mexer = () => {}) => {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-duas-')), estado = path.join(TMP, 'g.json');
  const eq = equipe.iniciar(estado, 'a', { nome: 'Ana Souza', senha: 'segredo1' }), tkA = { pessoa: eq.token, admin: eq.tokenAdmin };
  const ana = equipe.ler(estado, 'a').pessoas[0].id;
  equipe.salvarPessoa(estado, 'a', tkA, null, { nome: 'Bia Lima' });
  const pes = equipe.ler(estado, 'a').pessoas, bia = pes.find((p) => p.nome.startsWith('Bia')).id;
  const tkB = { pessoa: equipe.entrar(estado, 'a', { pessoaId: bia }).token };
  const etapas = [], tarefas = [];
  for (let i = 0; i < n; i++) { etapas.push({ id: 'e' + i, nome: 'Mae ' + i, bloco: 'Arquitetura', ordem: i, dur: 5, prog: true, apos: 'auto' }); for (let k = 0; k < tarefasPor; k++) tarefas.push({ id: `t${i}_${k}`, nome: `Tar ${i}.${k}`, grupo: 'etapa', etapa: 'e' + i, ordem: k, ligacoes: {} }); }
  const dados = { id: 'pj_teste1', nome: 'Casa', inicio: '2026-12-14', uteis: true, arq: true, pessoas: [ana, bia], responsavel: ana, etapas, tarefas }; mexer(dados);
  lib.criar(estado, 'a', tkA, dados);
  return { estado, ana, bia, tkA, tkB, doc: () => lib.ver(estado, 'a', tkA, 'pj_teste1').projeto, abrir: async (tk, hoje, hash) => { const c = cliente({ estado, conta: 'a', tk, hoje, hash: hash === undefined ? '#projeto=pj_teste1' : hash }); await c.espera(60); return c; }, lib };
};
module.exports = { cliente, novo, lib };
