// APOIO aos testes (não é um teste: rodado sozinho não faz nada). Sobe o server.js de verdade, com licença de mentira e
// armazenamento local numa pasta temporária, e monta a conta A com TUDO preenchido (inclusive o que o cliente nunca pode ver) e
// a conta B, a "intrusa". Usado por teste_cliente_nunca_recebe.js e teste_posse_rotas.js.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');
const { subirGoogle } = require('./utilitarios_google_falso');

const RAIZ = path.join(__dirname, '..');
const RECURSOS = { paginaProjeto: true, orcamentos: true, memorial: true, obra: true, instagram: true };
const CONTAS = { tokA: 'arqA', tokB: 'arqB' };
const portaLivre = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const jpeg = (n = 1) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, n), Buffer.from([0xff, 0xd9])]);

// Anota as rotas que o servidor registrou (lidas do próprio Express na hora do listen): rota nova entra nos testes sozinha.
const PRELOAD = `
const express = require(${JSON.stringify(require.resolve('express', { paths: [RAIZ] }))});
const ouvir = express.application.listen;
express.application.listen = function (...a) {
  const rotas = this._router.stack.filter((c) => c.route).map((c) => ({
    caminho: c.route.path, metodo: Object.keys(c.route.methods)[0].toUpperCase(), porteiros: c.route.stack.map((s) => s.name)
  }));
  require('fs').writeFileSync(process.env.ARQ_ROTAS, JSON.stringify(rotas));
  return ouvir.apply(this, a);
};
`;

// Textos que só o escritório pode ver. Se qualquer um aparecer numa resposta para o cliente (ou para a conta B), vazou.
const MARCAS = {
  briefing: 'MARCA-BRIEFING-SIGILO', modelo: 'MARCA-MODELO-SIGILO', nota: 'MARCA-NOTA-SIGILO', obra: 'MARCA-OBRA-SIGILO',
  controle: 'MARCA-CONTROLE-SIGILO', visita: 'MARCA-VISITA-SIGILO', envio: 'MARCA-ENVIO-SIGILO', reuniao: 'MARCA-ATA-SIGILO',
  ocultaCategoria: 'MARCA-AMBIENTE-OCULTO', ocultaFoto: 'MARCA-FOTO-OCULTA', ocultaPlanta: 'MARCA-PAVIMENTO-OCULTO',
  ocultoDocumento: 'MARCA-DOCUMENTO-OCULTO', antiga: 'MARCA-ITEM-ANTIGO', projeto: 'MARCA-PROJETO-SIGILO', notaMinha: 'MARCA-NOTA-PESSOAL-SIGILO', agenda: 'MARCA-AGENDA-SIGILO', financeiro: 'MARCA-FINANCEIRO-SIGILO'
};
const VALORES = { memorial: 918273.64, meta: 827364, orcamento: 736455 };

async function montarMundo() {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mundo-'));
  const APOIO = fs.mkdtempSync(path.join(os.tmpdir(), 'mundo-apoio-'));
  fs.writeFileSync(path.join(APOIO, 'preload.js'), PRELOAD);

  const licenca = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let p = {}; try { p = JSON.parse(corpo); } catch (e) { /* vazio */ }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url === '/api/recursos-da-conta-servidor') return res.end(JSON.stringify({ recursos: RECURSOS, ativa: true, limiteEspacoGB: 50 }));
      const usuario = CONTAS[p.token];
      res.end(JSON.stringify(usuario ? { valida: true, usuario, limiteFotos: 500, limiteEspacoGB: 50, recursos: RECURSOS } : { valida: false }));
    });
  });
  await new Promise((r) => licenca.listen(0, '127.0.0.1', r));
  const google = await subirGoogle();
  google.estado.email = MARCAS.agenda + '@exemplo.com';
  const porta = await portaLivre();
  const env = Object.assign({}, process.env, {
    GOOGLE_AGENDA_CLIENT_ID: 'cliente-de-teste', GOOGLE_AGENDA_CLIENT_SECRET: 'chave-do-google-de-teste', RENDERIA_AGENDA_GOOGLE_URL_BASE: google.url, RENDERIA_AGENDA_CADA_MS: '3600000',
    PORT: String(porta), DADOS_DIR: DIR, ARMAZENAMENTO_LOCAL_TESTE: '1', ARMAZENAMENTO_LOCAL_DIR: path.join(DIR, 'arm'),
    LICENCA_SERVIDOR_URL: `http://127.0.0.1:${licenca.address().port}`, RENDERIA_SEGREDO_SERVIDORES: 'segredo-so-de-teste',
    ARQ_ROTAS: path.join(APOIO, 'rotas.json'), PROJETOS_CONTAS: 'arqA,arqB', FINANCEIRO_CONTAS: process.env.TESTE_FINANCEIRO_CONTAS ?? 'arqA,arqB',
    FINANCEIRO_ARQUIVO: process.env.TESTE_FINANCEIRO_ARQUIVO ?? 'arqA|C:\\do-A;arqB|C:\\do-B'
  });
  delete env.EXCLUSAO_VENCIDOS;
  const filho = spawn(process.execPath, ['-r', path.join(APOIO, 'preload.js'), path.join(RAIZ, 'server.js')], { cwd: RAIZ, env });
  let log = ''; filho.stdout.on('data', (d) => { log += d; }); filho.stderr.on('data', (d) => { log += d; });
  const fechar = () => { filho.kill(); google.fechar(); licenca.close(); licenca.closeAllConnections && licenca.closeAllConnections(); };
  try {
    await new Promise((resolve, reject) => { const t0 = Date.now(); const iv = setInterval(() => { if (/rodando na porta/.test(log)) { clearInterval(iv); resolve(); } else if (Date.now() - t0 > 20000) { clearInterval(iv); reject(new Error('o servidor não subiu: ' + log)); } }, 100); });
  } catch (e) { fechar(); throw e; }
  const BASE = `http://127.0.0.1:${porta}`;
  const rotas = JSON.parse(fs.readFileSync(path.join(APOIO, 'rotas.json'), 'utf8'));

  let n = 0;
  async function api(metodo, caminho, { app, dash, cliente, orc, pessoa, admin, corpo, form, cab } = {}) {
    n++;
    const headers = { 'x-forwarded-for': `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`, ...(cab || {}) };
    if (app) headers['x-sessao-token'] = app;
    if (dash) headers['x-dashboard-token'] = dash;
    if (cliente) headers['x-cliente-token'] = cliente;
    if (orc) headers['x-orcamento-token'] = orc;
    if (pessoa) headers['x-pessoa-token'] = pessoa;
    if (admin) headers['x-admin-token'] = admin;
    const o = { method: metodo, headers, redirect: 'manual' };
    if (form) o.body = form;
    else if (corpo !== undefined && metodo !== 'GET') { headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corpo); }
    // O servidor pode recusar um envio de arquivo antes de ler o arquivo: a conexão cai do lado de quem envia. Tenta de novo.
    let r;
    for (let tentativa = 1; ; tentativa++) {
      try { r = await fetch(BASE + caminho, o); break; }
      catch (e) {
        const caiu = /ECONNRESET|EPIPE|UND_ERR_SOCKET/.test((e.cause && (e.cause.code || e.cause.message)) || '');
        if (!caiu || tentativa >= 5 || filho.exitCode !== null) throw e; // servidor que morreu não é "conexão que caiu"
        await new Promise((ok) => setTimeout(ok, 100 * tentativa));
      }
    }
    const texto = await r.text();
    let json = null; try { json = JSON.parse(texto); } catch (e) { /* página ou vazio */ }
    return { status: r.status, json, texto };
  }
  const deve = async (metodo, caminho, opcoes) => {
    const r = await api(metodo, caminho, opcoes);
    assert.ok(r.status >= 200 && r.status < 300, `montando o cenário: ${metodo} ${caminho} -> ${r.status} ${r.texto.slice(0, 300)}`);
    return r.json;
  };
  const arquivo = (campos, n2 = 1, tipo = 'jpg') => { const f = new FormData(); Object.entries(campos || {}).forEach(([k, v]) => f.append(k, String(v))); f.append('arquivo', new Blob([tipo === 'png' ? png() : jpeg(n2)], { type: tipo === 'png' ? 'image/png' : 'image/jpeg' }), 'a.' + tipo); return f; };
  const arqDados = path.join(DIR, 'dados-galerias.json');
  const estado = () => JSON.parse(fs.readFileSync(arqDados, 'utf8'));

  const ids = { A: {}, B: {} };
  const A = ids.A, B = ids.B;
  const M = MARCAS;
  try {
    // ---------- conta A ----------
    A.link = (await deve('POST', '/api/app/galeria', { app: 'tokA', corpo: { projetoId: 'pA', nomeProjeto: 'CASA A', clienteUsuario: 'cli', clienteSenha: 'senha-cliente-A' } })).linkToken;
    const P = '/api/app/galeria/pA';
    A.categoriaId = (await deve('POST', `${P}/categorias`, { app: 'tokA', corpo: { nome: 'Sala' } })).categoria.id;
    A.categoriaOculta = (await deve('POST', `${P}/categorias`, { app: 'tokA', corpo: { nome: M.ocultaCategoria } })).categoria.id;
    A.plantaId = (await deve('POST', `${P}/plantas`, { app: 'tokA', form: arquivo({ nome: 'Térreo' }) })).planta.id;
    A.plantaOculta = (await deve('POST', `${P}/plantas`, { app: 'tokA', form: arquivo({ nome: M.ocultaPlanta }) })).planta.id;
    A.fotoId = (await deve('POST', `${P}/fotos`, { app: 'tokA', form: arquivo({ nomeExibicao: 'Sala 1', categoriaId: A.categoriaId, capturaIdOrigem: 'captura-conta-A-1' }) })).foto.id;
    A.fotoOculta = (await deve('POST', `${P}/fotos`, { app: 'tokA', form: arquivo({ nomeExibicao: M.ocultaFoto, categoriaId: A.categoriaOculta }) })).foto.id;
    await deve('PUT', `${P}/fotos/${A.fotoId}/posicao`, { app: 'tokA', corpo: { plantaId: A.plantaId, x: 0.5, y: 0.5 } });
    await deve('POST', `${P}/fotos/${A.fotoId}/versao`, { app: 'tokA', form: arquivo({}, 2) });
    A.numero = estado().galerias[0].fotos.find((f) => f.id === A.fotoId).versoes[0].numero;
    await deve('PUT', `${P}/fotos/${A.fotoId}/anotacoes`, { app: 'tokA', corpo: { anotacoes: [{ texto: 'Anotação visível', x: 0.4, y: 0.4, icone: 'info' }] } });
    await deve('PUT', `${P}/hub`, { app: 'tokA', corpo: { dadosProjeto: 'Nome do Cliente: Fulano de Tal' } });
    const doc = async (titulo) => (await deve('POST', `${P}/documentos`, { app: 'tokA', corpo: { secao: 'conceitual', titulo, url: 'https://exemplo.com/a.pdf', status: 'ATUAL', revisao: 1 } }));
    await doc('Layout'); await doc(M.ocultoDocumento);
    const docs = estado().galerias[0].hub.documentos;
    A.docId = docs.find((d) => d.titulo === 'Layout').id;
    A.docOculto = docs.find((d) => d.titulo === M.ocultoDocumento).id;
    for (const [tipo, id] of [['categoria', A.categoriaOculta], ['planta', A.plantaOculta], ['documento', A.docOculto]]) await deve('PUT', `${P}/visibilidade`, { app: 'tokA', corpo: { tipo, id, oculto: true } });

    A.tokCliente = (await deve('POST', `/api/cliente/${A.link}/login`, { corpo: { usuario: 'cli', senha: 'senha-cliente-A' } })).token;
    await deve('POST', `/api/cliente/${A.link}/fotos/${A.fotoId}/comentar`, { cliente: A.tokCliente, corpo: { texto: 'Gostei da sala' } });
    await deve('POST', `/api/cliente/${A.link}/documentos/${A.docId}/comentar`, { cliente: A.tokCliente, corpo: { texto: 'Ok o layout' } });
    A.comId = estado().galerias[0].fotos.find((f) => f.id === A.fotoId).comentarios[0].id;
    A.reuniaoId = (await deve('POST', `${P}/reunioes`, { app: 'tokA', corpo: { titulo: M.reuniao, data: '2026-12-01', notas: M.reuniao } })).id;

    await deve('POST', `${P}/briefing`, { app: 'tokA', corpo: { modeloId: 'residencial-interiores' } });
    await deve('PUT', `${P}/briefing`, { app: 'tokA', corpo: { dados: { conversa: { 'q-pet': M.briefing } } } });
    A.modeloId = (await deve('POST', '/api/app/briefing-modelos', { app: 'tokA', corpo: { vazio: true } })).modelo.id;
    await deve('PUT', `/api/app/briefing-modelos/${A.modeloId}`, { app: 'tokA', corpo: { nome: M.modelo } });
    A.fotoDeNota = (await deve('POST', '/api/app/notas-fotos', { app: 'tokA', form: arquivo({}, 7) })).k;
    await deve('PUT', `${P}/notas`, { app: 'tokA', corpo: { notas: [{ titulo: M.nota, texto: M.nota, itens: [{ texto: M.nota }], fotos: [A.fotoDeNota] }] } });

    // obra (link sem senha): relatório, item da lista de controle, comentário, fotos e um excluído na lixeira
    A.linkObra = new URL((await deve('POST', `${P}/link-obra`, { app: 'tokA', corpo: {} })).link, BASE).searchParams.get('l');
    const O = `/api/obra/${A.linkObra}`;
    const rel = (await deve('POST', `${O}/relatorios`, { corpo: { data: '2026-12-03', hora: '10:00' } })).relatorio;
    A.relatorioId = rel.id;
    const bloco = (await deve('GET', `${O}/relatorios/${rel.id}`, {})).relatorio.blocos[0].id;
    await deve('PUT', `${O}/relatorios/${A.relatorioId}`, { corpo: { blocos: [{ id: bloco, tipo: 'texto', texto: M.obra }] } });
    A.obraFotoId = 'ft_relatorio0001';
    await deve('POST', `${O}/relatorios/${A.relatorioId}/fotos`, { form: arquivo({ chave: A.obraFotoId }) });
    A.obraItemId = (await deve('POST', `${O}/controle`, { corpo: { titulo: M.controle } })).item.id;
    A.controleComId = (await deve('POST', `${O}/controle/${A.obraItemId}/comentarios`, { corpo: { texto: M.controle } })).item.comentarios[0].id;
    A.controleFotoId = 'ft_controle0001';
    await deve('POST', `${O}/controle/${A.obraItemId}/fotos`, { form: arquivo({ chave: A.controleFotoId }) });
    const lixo = (await deve('POST', `${O}/relatorios`, { corpo: { data: '2026-12-02' } })).relatorio.id;
    await deve('DELETE', `${O}/relatorios/${lixo}`, {});
    A.lixeiraId = estado().galerias[0].obraLixeira[0].id;

    // reuniões e visitas (link sem senha)
    A.linkAcomp = new URL((await deve('POST', `${P}/link-acompanhamento`, { app: 'tokA', corpo: {} })).link, BASE).searchParams.get('l');
    const V = `/api/acomp/${A.linkAcomp}`;
    A.registroId = (await deve('POST', `${V}/registros`, { corpo: { data: '2026-12-02', loja: M.visita } })).registro.id;
    await deve('PUT', `${V}/registros/${A.registroId}`, { corpo: { blocos: [{ id: 'b_visita1', tipo: 'texto', texto: M.visita }] } });
    A.visitaFotoId = 'ft_visita00001';
    await deve('POST', `${V}/registros/${A.registroId}/fotos`, { form: arquivo({ chave: A.visitaFotoId }) });
    const lixoV = (await deve('POST', `${V}/registros`, { corpo: { data: '2026-12-01', loja: M.visita } })).registro.id;
    await deve('DELETE', `${V}/registros/${lixoV}`, {});
    A.registroNaLixeira = lixoV;

    // fotos da obra pelo celular
    A.linkEnvio = new URL((await deve('POST', `${P}/link-envio`, { app: 'tokA', corpo: {} })).link, BASE).searchParams.get('l');
    const E = `/api/envio/${A.linkEnvio}`;
    A.envioId = (await deve('POST', `${E}/registros`, { corpo: { titulo: M.envio, data: '2026-12-01', chave: 'chave-envio-0001' } })).envio.id;
    await deve('POST', `${E}/registros/${A.envioId}/fotos`, { form: arquivo({ chave: 'chave-foto-envio-1', nome: 'f.jpg' }) });

    A.envioFotoId = estado().galerias[0].enviosObra.find((e) => e.id === A.envioId).fotos[0].id;

    // orçamentos
    await deve('PUT', `${P}/orcamentos/acesso`, { app: 'tokA', corpo: { usuario: 'orc', senha: 'senha-orc-A' } });
    A.orcCategoriaId = (await deve('POST', `${P}/orcamentos/categorias`, { app: 'tokA', corpo: { nome: 'Marcenaria do A' } })).categoria.id;
    A.orcItemId = (await deve('POST', `${P}/orcamentos/itens`, { app: 'tokA', corpo: { item: 'Armário', empresa: 'Loja X', valor: VALORES.orcamento, status: 'analise_cliente', categoriaId: A.orcCategoriaId } })).item.id;
    await deve('PUT', `${P}/orcamentos/meta`, { app: 'tokA', corpo: { meta: VALORES.meta } });
    await deve('POST', `${P}/orcamentos/itens/${A.orcItemId}/comentarios`, { app: 'tokA', corpo: { texto: 'Comentário do escritório' } });
    A.orcComId = estado().galerias[0].orcamentos.itens.find((i) => i.id === A.orcItemId).comentarios[0].id;
    const fotoOrc = async (n2) => (await deve('POST', `${P}/orcamentos/itens/${A.orcItemId}/fotos`, { app: 'tokA', form: arquivo({}, n2) })).fotoId;
    await fotoOrc(1); // a primeira vira a capa
    A.orcFotoId = await fotoOrc(4); // a segunda é extra (a que se apaga ou vira capa)
    A.linkOrc = estado().galerias[0].orcamentos.linkToken || estado().galerias[0].orcamentos.acesso.linkToken;

    // memorial
    await deve('POST', `${P}/memorial/setores`, { app: 'tokA', corpo: { nome: 'Metais do A' } });
    const item = async (nome, extra) => (await deve('POST', `${P}/memorial/itens`, { app: 'tokA', corpo: { setor: 'Metais do A', item: nome, valor: VALORES.memorial, ...extra } })).item.id;
    A.memItemId = await item('Torneira');
    await item(M.antiga, { status: 'ANTIGA' });
    await deve('POST', `${P}/memorial/itens/${A.memItemId}/foto`, { app: 'tokA', form: arquivo({}) });
    const extra = (await deve('POST', `${P}/memorial/itens/${A.memItemId}/fotos`, { app: 'tokA', form: arquivo({}, 3) })).item;
    A.memFotoId = extra.fotosExtras[0].id;
    A.memPlantaId = (await deve('POST', `${P}/memorial/plantas`, { app: 'tokA', form: arquivo({ setor: 'Metais do A', nome: 'Planta A' }) })).planta.id;

    // dashboard, perfil, equipe e posts
    await deve('PUT', '/api/app/dashboard/senha', { app: 'tokA', corpo: { senha: 'mestra-da-conta-A' } });
    A.linkDash = (await deve('GET', '/api/app/dashboard', { app: 'tokA' })).linkToken;
    A.tokDash = (await deve('POST', `/api/dashboard/${A.linkDash}/login`, { corpo: { senha: 'mestra-da-conta-A' } })).token;
    await deve('PUT', '/api/app/perfil/nome', { app: 'tokA', corpo: { nome: 'Escritório A' } });
    const eq = await deve('POST', '/api/app/equipe/iniciar', { app: 'tokA', corpo: { nome: 'Ana do A', senha: 'segredo-equipe-A' } });
    A.pessoa = eq.token; A.admin = eq.tokenAdmin;
    A.pessoaId = (await deve('POST', '/api/app/equipe/pessoas', { app: 'tokA', pessoa: A.pessoa, admin: A.admin, corpo: { nome: 'Bia do A', cpf: '11122233344', pin: '1234' } })).id;
    // o Financeiro da A: uma regra e um contrato
    if (env.FINANCEIRO_CONTAS) {
      const fin = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
      await deve('POST', '/api/app/financeiro', { ...fin, corpo: { op: 'regras.salvar', dados: { regras: [{ nome: M.financeiro, pct: 2, modo: 'pessoa' }] } } });
      A.contratoId = (await deve('POST', '/api/app/financeiro', { ...fin, corpo: { op: 'contrato.criar', dados: { proj: M.financeiro, cliente: M.financeiro, valor: 500000, parcelas: 2, primeiro: '2026-12-10' } } })).contrato;
      // as propostas e a ficha do cliente (arquivo próprio): um pedido e uma ficha com documento
      const prop = async (op, dados) => deve('POST', '/api/app/financeiro/propostas', { ...fin, corpo: { op, dados } });
      await deve('GET', '/api/app/financeiro/propostas', fin);
      A.propostaId = (await prop('prop.nova', { nome: M.financeiro })).proposta;
      const comFicha = await prop('ficha.abrir', { contrato: A.contratoId });
      const ficha = new FormData();
      for (const [k, v] of Object.entries({ papel: 'Cliente em contrato', nome: 'Cliente ' + M.financeiro, rg: '12.345.678-9', cpf: '529.982.247-25', nasc: '1980-05-05', fone: '(11) 98765-4321', end: M.financeiro, obra: M.financeiro })) ficha.append(k, v);
      await deve('POST', '/api/publico/ficha/' + comFicha.fichas[A.contratoId].token, { form: ficha });
    }
    // projeto do RENDERIA 3.0 (arquivo próprio, fora do dados-galerias.json)
    A.projetoTarefasId = 'pj_contaa00001';
    await deve('POST', '/api/app/projetos', { app: 'tokA', pessoa: A.pessoa, admin: A.admin, corpo: {
      id: A.projetoTarefasId, nome: 'Projeto do A', etapas: [{ id: 'E0', nome: 'Conceitual' }],
      tarefas: [{ id: 't_a1', nome: M.projeto, grupo: 'etapa', etapa: 'E0', checklist: [{ id: 'i_a1', t: M.projeto }] },
        { id: 't_reuA', nome: M.projeto, grupo: 'reuniao', prazo: '2026-12-20' }]
    } });
    // a Ana colocou a Bia na tarefa: um aviso do sino que a outra conta não pode ver nem marcar como lido
    const TA = `/api/app/projetos/${A.projetoTarefasId}`, daAna = { app: 'tokA', pessoa: A.pessoa, admin: A.admin };
    await deve('POST', TA + '/mudancas', { ...daAna, corpo: { operacoes: [{ op: 'projeto.mudar', campos: { pessoas: [A.pessoaId] } }, { op: 'tarefa.mudar', id: 't_a1', campos: { resps: [A.pessoaId] } }] } });
    A.avisoTarefaId = `${A.projetoTarefasId}:t_a1:${(await deve('GET', TA, daAna)).projeto.tarefas[0].avisos[0].id}`;
    // o Google Agenda da A conectado, com uma reunião já lançada
    const ida = new URL((await deve('POST', '/api/app/projetos/agenda/conectar', daAna)).url).searchParams.get('state');
    const volta = await api('GET', '/agenda/google/retorno?' + new URLSearchParams({ state: ida, code: 'codigo-bom' }));
    const conf = await api('POST', '/agenda/google/retorno', { form: new URLSearchParams({ confirmacao: (/name="confirmacao" value="([^"]+)"/.exec(volta.texto) || [])[1] || '' }) });
    assert.ok(conf.status === 200, 'montando o cenário: conectar a agenda -> ' + conf.status + ' ' + conf.texto.slice(-300));
    await deve('PUT', '/api/app/projetos/agenda', { ...daAna, corpo: { agenda: 'time@exemplo.com' } });
    await deve('POST', TA + '/agenda', { ...daAna, corpo: { tarefa: 't_reuA' } });
    // um projeto da A ainda sem tarefas (para trazer um pronto) e a cópia de segurança de um dia, com os projetos dela dentro
    A.projetoVazioId = 'pj_contaa0vazio';
    await deve('POST', '/api/app/projetos', { ...daAna, corpo: { id: A.projetoVazioId, nome: 'Projeto vazio do A' } });
    A.diaDaCopia = '2026-01-02';
    const guardados = {}, pastaProj = path.join(DIR, 'projetos');
    for (const c of fs.readdirSync(pastaProj)) for (const n of fs.readdirSync(path.join(pastaProj, c)).filter((x) => x.endsWith('.json'))) guardados[`${c}/${n}`] = JSON.parse(fs.readFileSync(path.join(pastaProj, c, n), 'utf8'));
    fs.mkdirSync(path.join(DIR, 'arm', '_backups_sistema', 'pasta-cliente-projetos'), { recursive: true });
    fs.writeFileSync(path.join(DIR, 'arm', '_backups_sistema', 'pasta-cliente-projetos', `projetos-${A.diaDaCopia}.json`), JSON.stringify(guardados));
    A.notaMinhaId = (await deve('POST', '/api/app/notas-minhas', { app: 'tokA', pessoa: A.pessoa, corpo: { texto: M.notaMinha, projetoId: 'pA', projetoNome: 'CASA A' } })).nota.id;
    A.postId = 'post_contaA01';
    await deve('POST', `${P}/posts-nuvem/${A.postId}/arquivos`, { app: 'tokA', form: arquivo({ nome: 'slide1.jpg' }) });
    await deve('PUT', `${P}/posts-nuvem/${A.postId}`, { app: 'tokA', corpo: { itens: [{ nome: 'slide1.jpg', refazivel: true, capa: { base: 'slide1.jpg' } }], legenda: 'Legenda do A', hashtags: ['#a'] } });
    await deve('POST', `${P}/memorial/setores`, { app: 'tokA', corpo: { nome: 'Vazio do A' } });
    await deve('POST', '/api/app/memorial/ambientes', { app: 'tokA', corpo: { nome: 'Ambiente do A' } });
    await deve('POST', '/api/app/dashboard/catalogo', { app: 'tokA', corpo: { lista: 'tipos', nome: 'Tipo do A', reviver: true } });
    A.docComId = estado().galerias[0].hub.documentos.find((d) => d.id === A.docId).comentarios[0].id;
    A.avisoId = (await deve('GET', `${P}/avisos`, { app: 'tokA' })).avisos[0].id;
    A.tokEscritorio = (await deve('POST', `/api/dashboard/${A.linkDash}/projetos/pA/abrir`, { dash: A.tokDash })).token;
    A.pedidoId = (await deve('POST', `/api/dashboard/${A.linkDash}/projetos/pA/post`, { dash: A.tokDash, corpo: { fotoIds: [A.fotoId], formato: 'foto', proporcao: '1:1', provedor: 'google', modelo: 'gemini-nano-banana-2.1', chave: 'pedido-conta-A-01' } })).id;

    // ---------- conta B (intrusa): tem projeto, dashboard, links e equipe próprios ----------
    B.link = (await deve('POST', '/api/app/galeria', { app: 'tokB', corpo: { projetoId: 'pB', nomeProjeto: 'CASA B', clienteUsuario: 'cli', clienteSenha: 'senha-cliente-B' } })).linkToken;
    const Q = '/api/app/galeria/pB';
    B.tokCliente = (await deve('POST', `/api/cliente/${B.link}/login`, { corpo: { usuario: 'cli', senha: 'senha-cliente-B' } })).token;
    await deve('PUT', `${Q}/orcamentos/acesso`, { app: 'tokB', corpo: { usuario: 'orc', senha: 'senha-orc-B' } });
    const gB = () => estado().galerias.find((g) => g.projetoId === 'pB');
    B.linkOrc = gB().orcamentos.linkToken || gB().orcamentos.acesso.linkToken;
    B.tokOrc = (await deve('POST', `/api/orcamentos/${B.linkOrc}/login`, { corpo: { usuario: 'orc', senha: 'senha-orc-B' } })).token;
    B.linkObra = new URL((await deve('POST', `${Q}/link-obra`, { app: 'tokB', corpo: {} })).link, BASE).searchParams.get('l');
    B.linkAcomp = new URL((await deve('POST', `${Q}/link-acompanhamento`, { app: 'tokB', corpo: {} })).link, BASE).searchParams.get('l');
    B.linkEnvio = new URL((await deve('POST', `${Q}/link-envio`, { app: 'tokB', corpo: {} })).link, BASE).searchParams.get('l');
    await deve('PUT', '/api/app/dashboard/senha', { app: 'tokB', corpo: { senha: 'mestra-da-conta-B' } });
    B.linkDash = (await deve('GET', '/api/app/dashboard', { app: 'tokB' })).linkToken;
    B.tokDash = (await deve('POST', `/api/dashboard/${B.linkDash}/login`, { corpo: { senha: 'mestra-da-conta-B' } })).token;
    const eqB = await deve('POST', '/api/app/equipe/iniciar', { app: 'tokB', corpo: { nome: 'Caio do B', senha: 'segredo-equipe-B' } });
    B.pessoa = eqB.token; B.admin = eqB.tokenAdmin;
    A.tokOrc = (await deve('POST', `/api/orcamentos/${A.linkOrc}/login`, { corpo: { usuario: 'orc', senha: 'senha-orc-A' } })).token;
  } catch (e) { fechar(); throw e; }

  // ---------- foto do estado, para voltar depois de cada chamada que muda alguma coisa ----------
  const listar = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listar(path.join(dir, d.name)) : [path.join(dir, d.name)])) : []);
  const fotografar = () => new Map(listar(DIR).filter((f) => !/atividades/i.test(path.basename(f))).map((f) => [path.relative(DIR, f), fs.readFileSync(f)]));
  const restaurar = (foto) => {
    for (const f of listar(DIR)) { const rel = path.relative(DIR, f); if (!foto.has(rel) && !/atividades/i.test(path.basename(f))) fs.rmSync(f); }
    for (const [rel, conteudo] of foto) { const alvo = path.join(DIR, rel); fs.mkdirSync(path.dirname(alvo), { recursive: true }); fs.writeFileSync(alvo, conteudo); }
  };
  const mudou = (antes, depois) => [...new Set([...antes.keys(), ...depois.keys()])].filter((k) => !antes.has(k) || !depois.has(k) || !antes.get(k).equals(depois.get(k)));

  // o que fica gravado fora do arquivo principal (para o teste provar que as marcas existem)
  const gravadoFora = () => ['projetos', 'notas-minhas', 'agendas-google', 'financeiro'].map((p) => path.join(DIR, p)).filter((d) => fs.existsSync(d)).map((d) => fs.readdirSync(d, { recursive: true }).filter((f) => String(f).endsWith('.json')).map((f) => fs.readFileSync(path.join(d, String(f)), 'utf8')).join('')).join('');

  return { BASE, DIR, api, deve, arquivo, estado, gravadoFora, rotas, ids, fechar, fotografar, restaurar, mudou, log: () => log };
}

module.exports = { montarMundo, MARCAS, VALORES };
