// Etapa 1 (dez/2026): páginas abrem direto, menu do link, tema do dashboard, botões embaixo, botão Obra e peso por projeto.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const espaco = require('../lib/espaco');
const PUB = path.join(__dirname, '..', 'public');
const ler = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');

(async () => {
  // abrir direto: cria o link na 1ª vez, guarda a origem fora do endereço; sem sessão vai para o login
  const chamadas = [], guardado = {}, local = { renderia_dash_token_C1: 'tok' };
  const location = { origin: 'https://x', href: '', search: '', replace(u) { this.href = u; } };
  const janela = {
    location,
    localStorage: { getItem: (k) => local[k] || null },
    sessionStorage: { getItem: (k) => guardado[k] || null, setItem: (k, v) => { guardado[k] = v; } },
    fetch: async (url, o) => { chamadas.push(o.method + ' ' + url); return { ok: true, status: 200, json: async () => ({ link: o.method === 'GET' ? null : '/obra?l=ABC' }) }; }
  };
  vm.runInNewContext(ler('assets/js/paginas-projeto.js'), { window: janela, URL, URLSearchParams, encodeURIComponent });
  const P = janela.PaginasDoProjeto;
  await P.abrir({ tipo: 'obra', conta: 'C1', projetoId: 'p1', volta: 'LINKPASTA' });
  assert.deepStrictEqual(chamadas, ['GET /api/dashboard/C1/projetos/p1/link-obra', 'POST /api/dashboard/C1/projetos/p1/link-obra']);
  assert.strictEqual(location.href, '/obra?l=ABC', 'o endereço da página sem senha não leva o do dashboard');
  assert.strictEqual(JSON.parse(guardado.renderia_origem_ABC).volta, 'LINKPASTA');
  await P.abrir({ tipo: 'acomp', conta: 'OUTRA', projetoId: 'p1' });
  assert.ok(location.href.startsWith('/dashboard?c=OUTRA&abrir=acomp&p=p1'));
  await P.abrir({ tipo: 'fotos', conta: 'C1', projetoId: 'p1', volta: 'x"><' });
  assert.strictEqual(location.href, '/enviar-fotos?c=C1&p=p1', 'volta estranho é ignorado');
  assert.deepStrictEqual([...P.ATALHOS].map((a) => a.tipo), ['fotos', 'acomp', 'obra', 'notas', 'orcamentos', 'post']);
  console.log('OK  abrir direto as páginas do projeto');

  assert.ok(!ler('dashboard.html').includes('modalFotosObra'), 'sem janela no meio');
  assert.ok(!ler('index.html').includes('linkAcompEscritorio') && ler('index.html').includes('paginas-projeto.js'));
  for (const f of ['acompanhamento.html', 'obra.html', 'notas.html', 'enviar-fotos.html']) assert.ok(ler(f).includes('tema-pagina.js'), f);
  for (const f of ['acompanhamento.html', 'obra.html', 'enviar-fotos.html']) assert.ok(ler(f).includes('menu-pagina.js'), f);
  assert.ok(ler('assets/css/enviar-fotos.css').includes(':root[data-tema="claro"]'));
  console.log('OK  telas ligadas (menu, tema, botões)');

  const estado = { galerias: [
    { projetoId: 'a', nomeProjeto: 'Pequeno', licencaUsuario: 'u', fotos: [{ r2Key: 'k1' }] },
    { projetoId: 'b', nomeProjeto: 'Grande', licencaUsuario: 'u', fotos: [{ r2Key: 'k2' }] },
    { projetoId: 'c', nomeProjeto: 'De outro', licencaUsuario: 'v', fotos: [{ r2Key: 'k3' }] }
  ] };
  const pesos = espaco.pesoPorProjeto(estado, 'u', (k) => ({ k1: 10, k2: 500, k3: 9 }[k] || 0));
  assert.deepStrictEqual(pesos.map((p) => [p.projetoId, p.bytes]), [['b', 500], ['a', 10]]);
  console.log('OK  peso de cada projeto, só os da conta, o maior primeiro');
})().catch((e) => { console.error(e); process.exit(1); });
