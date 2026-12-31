// POSSE: nenhuma rota deixa a conta B ler ou mexer no que é da conta A. O teste lê do próprio servidor a lista de rotas; rota NOVA
// entra sozinha. Para cada uma:
//   1) INTRUSO: a conta B (sessão, dashboard, cliente ou link dela) chama a rota com os identificadores da A -> nada da A muda,
//      nada da A aparece na resposta e, se o pedido aponta para algo da A, a resposta tem de ser recusa (4xx);
//   2) CONTROLE: a A chama com o MESMO pedido e precisa dar certo -- prova que a recusa foi pela conta, não por pedido mal montado.
// Rota nova que o controle não consiga atender REPROVA: acrescente o corpo dela em CORPOS.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { montarMundo, MARCAS } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

// Corpo válido de cada rota que precisa de um. "MÉTODO caminho" -> corpo. Sem entrada = corpo vazio.
const PC = 'pc-A-000001';
const CORPOS = (A, orc) => {
  const G = '/api/app/galeria/:projetoId', D = '/api/dashboard/:linkDash/projetos/:projetoId', O = '/api/obra/:linkObra';
  const reuniao = { titulo: 'Reunião nova', data: '2026-12-05', notas: '' }, catalogo = { lista: 'tipos', nome: 'Tipo novo' };
  const doc = { secao: 'conceitual', titulo: 'Doc novo', url: 'https://exemplo.com/b.pdf', status: 'ATUAL', revisao: 1 };
  const reg = { titulo: 'Visita nova', data: '2026-12-05' };
  const c = {
    'POST /api/app/financeiro': { op: 'contrato.mudar', dados: { contrato: A.contratoId, cliente: 'Outro nome' } },
    'POST /api/app/financeiro/propostas': { op: 'prop.mudar', dados: { id: A.propostaId, nome: 'Outro nome' } },
    'POST /api/app/financeiro/propostas/agenda': { id: A.propostaId },
    'POST /api/app/projetos-minhas/reembolsos': { op: 'visto' },
    'POST /api/app/projetos': { id: 'pj_novo0000001', nome: 'Outro projeto' },
    'POST /api/app/projetos/:id/mudancas': { operacoes: [{ op: 'tarefa.mudar', id: 't_a1', campos: { nome: 'Nome trocado' } }] },
    'POST /api/app/projetos/:id/importar': { nome: 'Trazido', mapa: {}, nomes: {}, projeto: { inicio: '2026-01-05', etapas: [{ id: 'e_x1', nome: 'Etapa' }], tarefas: [{ id: 't_x1', nome: 'Tarefa', etapa: 'e_x1' }] } },
    'POST /api/app/projetos-avisos/ler': { ids: [A.avisoTarefaId] },
    'POST /api/app/projetos-minhas': { id: 't_daNota1', nome: 'Da nota', projeto: A.projetoTarefasId },
    'POST /api/app/projetos-minhas/mover': { tarefa: 't_solta1', projeto: A.projetoTarefasId },
    'DELETE /api/app/projetos/:id': { confirmacao: 'Projeto do A' },
    'PUT /api/app/projetos-modelo': { modelo: { combinado: { etapas: [{ nome: 'Etapa', atividades: [] }] } } },
    'PUT /api/app/projetos-ajustes': { status: { novo1: 'Novo' } },
    'PUT /api/app/projetos/agenda': { agenda: 'time@exemplo.com' },
    'POST /api/app/projetos/:id/agenda': { tarefa: 't_reuA' },
    'DELETE /api/app/projetos/:id/agenda': { tarefa: 't_reuA' },
    'POST /api/app/notas-minhas': { id: 'nm_controle01', texto: 'nota de controle' },
    'PUT /api/app/notas-minhas/:notaId': { texto: 'texto trocado' },
    'POST /api/app/equipe/entrar': { pessoaId: A.pessoaId, pin: '1234' },
    'POST /api/app/equipe/admin': { senha: 'segredo-equipe-A' },
    'POST /api/app/equipe/segredo': { pin: '4321' },
    'POST /api/app/equipe/pessoas': { nome: 'Nova pessoa' },
    'PUT /api/app/equipe/pessoas/:pessoaId': { cargo: 'Arquiteta' },
    'POST /api/app/equipe/importar': { nomes: ['Zeca'] },
    'POST /api/app/galeria': { projetoId: 'pA', nomeProjeto: 'Tomada', clienteUsuario: 'cli', clienteSenha: 'outra-senha-1' },
    'PUT /api/app/perfil/nome': { nome: 'Outro nome' },
    'PUT /api/app/dashboard/senha': { senha: 'nova-senha-mestra' },
    'PUT /api/app/briefing-modelos-padrao': { id: A.modeloId },
    'POST /api/app/briefing-modelos': { deProjetoId: 'pA', nome: 'Cópia do projeto' },
    'PUT /api/app/briefing-modelos/:modeloId': { nome: 'Modelo renomeado' },
    'POST /api/app/memorial/ambientes': { nome: 'Sacada nova' },
    'POST /api/app/memorial/ambientes/renomear': { de: 'Ambiente do A', para: 'Outro ambiente' },
    'POST /api/app/memorial/ambientes/mover': { nome: 'Ambiente do A', direcao: 'cima' },
    'POST /api/app/memorial/ambientes/excluir': { nome: 'Ambiente do A' },
    'POST /api/app/dashboard/catalogo': catalogo,
    'POST /api/app/dashboard/catalogo/excluir': { lista: 'tipos', nome: 'Tipo do A' },
    'POST /api/app/dashboard/catalogo/renomear': { lista: 'tipos', de: 'Tipo do A', para: 'Tipo trocado' },
    'POST /api/app/dashboard/catalogo/remover': { lista: 'tipos', chave: 'Tipo do A' },
    ['DELETE ' + G]: { confirmacao: 'CASA A' },
    ['POST ' + G + '/categorias']: { nome: 'Nova categoria' },
    ['PUT ' + G + '/visibilidade']: { tipo: 'categoria', id: A.categoriaId, oculto: true },
    ['PUT ' + G + '/tema']: { paleta: null },
    ['POST ' + G + '/reunioes']: reuniao, ['PUT ' + G + '/reunioes/:reuniaoId']: reuniao,
    ['PUT ' + G + '/icone']: { exibir: false },
    ['PUT ' + G + '/plantas/:plantaId/textos']: { textos: [] },
    ['PUT ' + G + '/fotos/:fotoId/direcao']: { angulo: 90 },
    ['PUT ' + G + '/fotos/:fotoId/posicao']: { plantaId: A.plantaId, x: 0.2, y: 0.2 },
    ['POST ' + G + '/avisos/ler']: { comentarioIds: [A.comId] },
    ['POST ' + G + '/avisos/limpar']: { ids: [A.avisoId] },
    ['PUT ' + G + '/reordenar']: { categoriaId: A.categoriaId, ordemDosIds: [A.fotoId] },
    ['PUT ' + G + '/fotos/:fotoId/anotacoes']: { anotacoes: [] },
    ['POST ' + G + '/documentos/previa']: doc, ['POST ' + G + '/documentos']: doc, ['PUT ' + G + '/documentos/:docId']: doc,
    ['PUT ' + G + '/documentos-ordem']: { ids: [A.docId, A.docOculto] },
    ['POST ' + G + '/trazer']: { origem: 'pA2', executivo: true, memorial: true },
    ['PUT ' + G + '/orcamentos/acesso']: { usuario: 'orc', senha: 'senha-nova-orc' },
    ['PUT ' + G + '/orcamentos/meta']: { meta: 1000 },
    ['PUT ' + G + '/orcamentos/ordem']: { ids: orc.itens.map((i) => i.id) },
    ['POST ' + G + '/orcamentos/categorias']: { nome: 'Categoria nova' },
    ['PUT ' + G + '/orcamentos/categorias/ordem']: { ids: orc.categorias.map((x) => x.id) },
    ['PUT ' + G + '/orcamentos/categorias/:categoriaId']: { nome: 'Categoria renomeada' },
    ['POST ' + G + '/orcamentos/itens']: { item: 'Item novo' }, ['PUT ' + G + '/orcamentos/itens/:itemId']: { item: 'Item editado' },
    ['POST ' + G + '/orcamentos/itens/:itemId/comentarios']: { texto: 'novo' },
    ['PUT ' + G + '/orcamentos/itens/:itemId/comentarios/:comId']: { texto: 'editado' },
    ['POST ' + G + '/memorial/setores']: { nome: 'Setor novo' },
    ['POST ' + G + '/memorial/setores/renomear']: { de: 'Metais do A', para: 'Setor trocado' },
    ['POST ' + G + '/memorial/setores/ordem']: { nomes: ['Vazio do A', 'Metais do A'] },
    ['POST ' + G + '/memorial/setores/excluir']: { nome: 'Vazio do A' },
    ['POST ' + G + '/memorial/setores/modo']: { nome: 'Metais do A', modo: 'cards' },
    ['POST ' + G + '/memorial/itens']: { setor: 'Metais do A', item: 'Item novo' }, ['PUT ' + G + '/memorial/itens/:itemId']: { item: 'Item editado' },
    ['PUT ' + G + '/memorial/plantas/:plantaId']: { nome: 'Planta renomeada' },
    ['PUT ' + G + '/memorial/plantas/:plantaId/marcas']: { marcas: [{ itemId: A.memItemId, x: 0.5, y: 0.5 }] },
    ['PUT ' + G + '/memorial/plantas/:plantaId/textos']: { textos: [] },
    ['PUT ' + G + '/memorial/plantas/:plantaId/tamanho-marcas']: { tamanho: 0.03 },
    ['PUT ' + G + '/briefing']: { dados: { conversa: { 'q-pet': 'Um gato' } } },
    ['POST ' + G + '/briefing']: { modeloId: 'residencial-interiores' },
    ['PUT ' + G + '/notas']: { notas: [] },
    ['POST ' + G + '/envios-obra/:envioId/reservar']: { computador: PC, nome: 'PC' },
    ['POST ' + G + '/envios-obra/:envioId/confirmar']: { computador: PC, fotos: [A.envioFotoId], pastaRegistro: { local: 'projeto', caminho: 'Registro de Fotos/teste' } },
    ['PUT ' + G + '/posts-nuvem/:postId']: { itens: [{ nome: 'slide1.jpg' }] },
    'POST /api/app/pedidos-post/proximo': { computador: PC, nome: 'PC', projetos: ['pA'], provedores: { google: { modelos: [{ id: 'gemini-nano-banana-2.1' }] } } },
    'POST /api/app/pedidos-post/:projetoId/:pedidoId/andamento': { computador: PC, texto: 'Gerando', postId: 'post_novo0001' },
    'POST /api/app/pedidos-post/:projetoId/:pedidoId/concluir': { computador: PC, legenda: 'ok', hashtags: ['#a'], custoBRL: 0.5 },
    'POST /api/app/pedidos-post/:projetoId/:pedidoId/falhar': { computador: PC, erro: 'teste' },
    'POST /api/envio/:linkEnvio/registros': reg, ['POST ' + D + '/envio/registros']: reg,
    'POST /api/acomp/:linkAcomp/registros': { data: '2026-12-05' },
    ['POST ' + O + '/relatorios']: { data: '2026-12-05' },
    ['PUT ' + O + '/relatorios/:relatorioId']: { clima: 'sol' },
    ['POST ' + O + '/controle']: { titulo: 'Item novo' }, ['PUT ' + O + '/controle/:itemId']: { titulo: 'Item editado' },
    ['POST ' + O + '/controle/:itemId/comentarios']: { texto: 'novo' },
    'POST /api/dashboard/:linkDash/catalogo': catalogo,
    'POST /api/dashboard/:linkDash/catalogo/excluir': { lista: 'tipos', nome: 'Tipo do A' },
    'POST /api/dashboard/:linkDash/catalogo/renomear': { lista: 'tipos', de: 'Tipo do A', para: 'Tipo trocado' },
    'POST /api/dashboard/:linkDash/catalogo/remover': { lista: 'tipos', chave: 'Tipo do A' },
    ['PUT ' + D + '/meta']: { situacao: 'concluido' },
    ['POST ' + D + '/reunioes']: reuniao, ['PUT ' + D + '/reunioes/:reuniaoId']: reuniao,
    ['PUT ' + D + '/notas']: { notas: [] },
    ['POST ' + D + '/post']: { fotoIds: [A.fotoId], formato: 'foto', proporcao: '1:1', provedor: 'google', modelo: 'gemini-nano-banana-2.1', chave: 'pedido-novo-0001' },
    ['POST ' + D + '/post/pronto/:postId/refazer']: { nome: 'slide1.jpg', provedor: 'google', modelo: 'gemini-nano-banana-2.1' },
    ['PUT ' + D + '/post/pronto/:postId/textos']: { legenda: 'nova' },
    ['PUT ' + D + '/post/pronto/:postId/postado']: { postado: true }, ['PUT ' + G + '/posts-nuvem/:postId/postado']: { postado: true },
    'PUT /api/orcamentos/:linkToken/itens/:itemId/status': { status: 'fechado' },
    'POST /api/orcamentos/:linkToken/itens/:itemId/comentarios': { texto: 'dúvida' },
    'POST /api/cliente/:linkToken/visto': { secao: 'conceitual' },
    'POST /api/cliente/:linkToken/fotos/:fotoId/comentar': { texto: 'novo' },
    'POST /api/cliente/:linkToken/documentos/:docId/comentar': { texto: 'novo' },
    'PUT /api/cliente/:linkToken/fotos/:alvoId/comentarios/:comId': { texto: 'editado' },
    'PUT /api/cliente/:linkToken/documentos/:alvoId/comentarios/:comId': { texto: 'editado' },
    ['PUT ' + G + '/fotos/:alvoId/comentarios/:comId']: { texto: 'editado' },
    ['PUT ' + G + '/documentos/:alvoId/comentarios/:comId']: { texto: 'editado' },
    'POST /api/cliente/:linkToken/reunioes': { titulo: 'Reunião da lousa' }
  };
  return c;
};
// Envio de arquivo: campos que vão junto do arquivo (e "png" quando a rota só aceita PNG).
const CAMPOS = (A) => ({
  'POST /api/app/perfil/icone': { tipo: 'png' }, 'POST /api/app/perfil/marca': { tipo: 'png' },
  'POST /api/app/galeria/:projetoId/icone': { tipo: 'png' }, 'POST /api/app/galeria/:projetoId/marca-dagua': { tipo: 'png' },
  'POST /api/app/galeria/:projetoId/memorial/plantas': { setor: 'Metais do A', nome: 'Planta nova' },
  'POST /api/app/galeria/:projetoId/posts-nuvem/:postId/arquivos': { nome: 'slide2.jpg' },
  'POST /api/app/pedidos-post/:projetoId/:pedidoId/imagens': { computador: PC, ordem: 0 },
  'POST /api/dashboard/:linkDash/projetos/:projetoId/post/pronto/:postId/capa': { capa: JSON.stringify({ titulo: 'Capa', posicao: 'base' }) },
  'POST /api/envio/:linkEnvio/registros/:envioId/fotos': { chave: 'chave-foto-nova-1' },
  'POST /api/dashboard/:linkDash/projetos/:projetoId/envio/registros/:envioId/fotos': { chave: 'chave-foto-nova-2' },
  'POST /api/acomp/:linkAcomp/registros/:registroId/fotos': { chave: 'ft_nova000001' },
  'POST /api/obra/:linkObra/relatorios/:relatorioId/fotos': { chave: 'ft_nova000002' },
  'POST /api/obra/:linkObra/controle/:itemId/fotos': { chave: 'ft_nova000003' }
});
// O que a dona precisa fazer ANTES (vale para o intruso também: ele tenta com a situação já preparada).
const PREPARO = (A, deve, arquivo) => {
  const pegarPedido = () => deve('POST', '/api/app/pedidos-post/proximo', { app: 'tokA', corpo: { computador: PC, nome: 'PC', projetos: ['pA'], provedores: { google: { modelos: [{ id: 'gemini-nano-banana-2.1' }] } } } });
  const base = '/api/app/pedidos-post/:projetoId/:pedidoId';
  return {
    // para restaurar é preciso que o projeto esteja na lixeira
    'POST /api/app/projetos/:id/restaurar': () => deve('DELETE', `/api/app/projetos/${A.projetoTarefasId}`, { app: 'tokA', pessoa: A.pessoa, admin: A.admin, corpo: { confirmacao: 'Projeto do A' } }),
    'POST /api/app/projetos-minhas/mover': () => deve('POST', '/api/app/projetos-minhas', { app: 'tokA', pessoa: A.pessoa, admin: A.admin, corpo: { id: 't_solta1', nome: 'Solta' } }),
    // outro projeto da MESMA conta, com um documento do executivo para trazer
    'POST /api/app/galeria/:projetoId/trazer': async () => {
      await deve('POST', '/api/app/galeria', { app: 'tokA', corpo: { projetoId: 'pA2', nomeProjeto: 'CASA A antiga', clienteUsuario: 'cli', clienteSenha: 'senha-cli-2' } });
      await deve('POST', '/api/app/galeria/pA2/documentos', { app: 'tokA', corpo: { secao: 'executivo', grupo: 'Planta de Forro', titulo: 'Forro', url: 'https://exemplo.com/forro.pdf' } });
    },
    'POST /api/app/galeria/:projetoId/envios-obra/:envioId/confirmar': async () => {
      await deve('POST', `/api/envio/${A.linkEnvio}/registros/${A.envioId}/concluir`, {});
      await deve('POST', `/api/app/galeria/pA/envios-obra/${A.envioId}/reservar`, { app: 'tokA', corpo: { computador: PC, nome: 'PC' } });
    },
    'POST /api/app/galeria/:projetoId/envios-obra/:envioId/reservar': () => deve('POST', `/api/envio/${A.linkEnvio}/registros/${A.envioId}/concluir`, {}),
    'POST /api/app/galeria/:projetoId/briefing': () => deve('DELETE', '/api/app/galeria/pA/briefing', { app: 'tokA' }),
    [`POST ${base}/andamento`]: pegarPedido, [`POST ${base}/imagens`]: pegarPedido, [`POST ${base}/concluir`]: async () => { await pegarPedido(); await deve('POST', `/api/app/pedidos-post/pA/${A.pedidoId}/imagens`, { app: 'tokA', form: arquivo({ computador: PC, ordem: 0 }) }); }, [`POST ${base}/falhar`]: pegarPedido,
    'POST /api/dashboard/:linkDash/projetos/:projetoId/post/:pedidoId/repetir': async () => { await pegarPedido(); await deve('POST', `/api/app/pedidos-post/pA/${A.pedidoId}/falhar`, { app: 'tokA', corpo: { computador: PC, erro: 'x' } }); }
  };
};
// Rotas cujo CORPO (e não o endereço) aponta para algo da A: o intruso tem de ser recusado.
const APONTA_NO_CORPO = ['POST /api/app/projetos-minhas', 'POST /api/app/projetos-minhas/mover', 'POST /api/app/galeria', 'POST /api/app/equipe/entrar', 'POST /api/app/briefing-modelos', 'PUT /api/app/briefing-modelos-padrao'];
// Rotas só do "modo escritório" (pasta aberta pelo dashboard): o controle usa essa sessão.
const SO_ESCRITORIO = ['POST /api/cliente/:linkToken/reunioes', 'GET /api/cliente/:linkToken/apresentar/documento/:docId'];
// Rotas em que o intruso recebe 2xx de propósito, sem tocar em nada da A (explicar o motivo).
const INTRUSO_2XX = {
  'POST /api/app/projetos/:id/importar': 'com o mesmo identificador, cria um projeto na conta da PRÓPRIA B (cada conta tem a pasta dela); o da A não muda'
};
// Rotas sem controle de sucesso (explicar o motivo). A conferência de intruso continua valendo para elas.
const SEM_CONTROLE = {
  'POST /api/app/financeiro/propostas/agenda': 'precisa do Google Agenda ligado; a proposta é procurada só na conta de quem pede (teste_financeiro_contrato)',
  'POST /api/app/equipe/iniciar': 'a equipe do cenário já existe (criar de novo é recusado para qualquer um)',
  'GET /api/cliente/:linkToken/apresentar/documento/:docId': 'baixa o PDF do Google Drive: precisaria de internet'
};

const SESSOES = ['exigirSessaoArquiteto', 'exigirSessaoDashboard', 'exigirSessaoCliente', 'exigirSessaoOrcamento'];
const tipoDaRota = (r) => {
  const s = SESSOES.find((n) => r.porteiros.includes(n));
  if (s) return s;
  if (r.porteiros.includes('portaDoLink')) return 'linkEnvio';
  if (r.porteiros.includes('portaDoLinkAcomp')) return 'linkAcomp';
  if (r.porteiros.includes('portaDoLinkObra')) return 'linkObra';
  return null; // páginas, contagens públicas e logins
};
// Rotas sem sessão conhecidas. Uma rota nova sem porteiro reconhecido REPROVA até ser classificada aqui.
const PUBLICAS = [/^GET \/(marca|orcamentos|dashboard|saude|enviar-fotos|acompanhamento|obra|orcamentos-pdf|obra-pdf|notas|post|posts)?$/, /^GET \/_local\//, /^PUT \/_local\/programa\//,
  /^POST \/api\/programa$/, // sem sessão de propósito: só vale com pedido ASSINADO (teste_programa_versoes)
  /^(GET|POST) \/agenda\/google\/retorno$/,
  /^GET \/api\/(espaco-uso|contagem-fotos)\/:licencaUsuario$/, /^GET \/api\/(orcamentos|cliente|dashboard)\/:\w+\/info-publica$/, /^POST \/api\/(orcamentos|cliente|dashboard)\/:\w+\/login$/,
  // os formulários do cliente (pedido e ficha): sem sessão de propósito; o link errado ou de outra conta é testado em teste_financeiro_propostas
  /^GET \/(pedido|ficha)\/:token$/, /^(GET|POST) \/api\/publico\/(pedido|ficha)\/:token$/];

(async () => {
  const m = await montarMundo();
  try {
    const { api, rotas, ids: { A, B }, fotografar, restaurar, mudou } = m;
    const corpos = CORPOS(A, m.estado().galerias[0].orcamentos), campos = CAMPOS(A), preparo = PREPARO(A, m.deve, m.arquivo);

    // o que é da A dentro do arquivo de dados (galerias dela, entradas por conta, equipe)
    const fatiaDeA = (foto) => {
      const estado = JSON.parse(foto.get('dados-galerias.json').toString('utf8'));
      const f = { galerias: estado.galerias.filter((g) => g.licencaUsuario === 'arqA'), comPA: estado.galerias.filter((g) => g.projetoId === 'pA').length };
      for (const [k, v] of Object.entries(estado)) if (k !== 'galerias' && v && typeof v === 'object') f[k] = Array.isArray(v) ? v.filter((x) => JSON.stringify(x).includes('arqA')) : v.arqA;
      return JSON.stringify(f);
    };
    const inicio = fotografar();
    const fatiaInicial = fatiaDeA(inicio);
    const equipeDeA = [...inicio.keys()].find((k) => /^equipes.*\.json$/.test(k) && inicio.get(k).toString().includes('Ana do A'));
    assert.ok(equipeDeA && fatiaInicial.includes('CASA A'), 'cenário incompleto');
    const projetosDeA = [...inicio.keys()].find((k) => k.includes(A.projetoTarefasId)).split(A.projetoTarefasId)[0];
    assert.ok(projetosDeA.startsWith('projetos'), 'o projeto da A não está onde o teste espera');
    const arqNotasDeA = [...inicio.keys()].find((k) => k.startsWith('notas-minhas') && inicio.get(k).toString().includes(A.notaMinhaId));
    assert.ok(arqNotasDeA, 'a nota pessoal da A não está onde o teste espera');
    const notasDeA = path.dirname(arqNotasDeA);
    const mexeuNaA = (antes, depois) => {
      const problemas = [];
      if (fatiaDeA(depois) !== fatiaDeA(antes)) problemas.push('mudou dados da A');
      for (const rel of mudou(antes, depois)) {
        if (/^dados-galerias\.json(\.bak)?$/.test(rel)) continue;
        if (rel === equipeDeA) problemas.push('mudou a equipe da A');
        else if (rel.startsWith(projetosDeA)) problemas.push('mudou um projeto da A: ' + rel);
        else if (rel.startsWith(notasDeA)) problemas.push('mudou as notas pessoais de alguém da A: ' + rel);
        else if (/^arm/.test(rel) && antes.has(rel)) problemas.push('apagou ou trocou arquivo que já existia: ' + rel);
      }
      return problemas;
    };
    const SINAIS_DA_A = [...Object.values(MARCAS), 'CASA A', 'Projeto do A', 'Ana do A', 'Bia do A', 'Escritório A', 'Legenda do A', 'Marcenaria do A', 'Metais do A', 'Vazio do A', 'Ambiente do A', 'Tipo do A', A.link, A.linkOrc, A.linkObra, A.linkAcomp, A.linkEnvio, A.linkDash];

    const parametro = (caminho, nome, tipo) => {
      const orc = /orcamentos/.test(caminho), mem = /memorial/.test(caminho), controle = /controle/.test(caminho);
      const obra = /\/obra\/|:linkObra/.test(caminho), visita = /acomp/.test(caminho);
      const mapa = {
        projetoId: 'pA', licencaUsuario: 'arqA', categoriaId: orc ? A.orcCategoriaId : A.categoriaId, plantaId: mem ? A.memPlantaId : A.plantaId,
        fotoId: orc ? A.orcFotoId : mem ? A.memFotoId : obra ? (controle ? A.controleFotoId : A.obraFotoId) : visita ? A.visitaFotoId : A.fotoId,
        itemId: mem ? A.memItemId : obra || controle ? A.obraItemId : A.orcItemId, comId: orc ? A.orcComId : /documentos/.test(caminho) ? A.docComId : A.comId,
        alvoId: /documentos/.test(caminho) ? A.docId : A.fotoId, docId: A.docId, reuniaoId: A.reuniaoId, numero: A.numero, modeloId: A.modeloId,
        id: /importar$/.test(caminho) ? A.projetoVazioId : A.projetoTarefasId, qual: A.diaDaCopia, pessoaId: A.pessoaId, notaId: A.notaMinhaId, pedidoId: A.pedidoId, postId: A.postId, relatorioId: A.relatorioId, lixeiraId: A.lixeiraId, envioId: A.envioId,
        comentarioId: A.controleComId, registroId: /lixeira/.test(caminho) ? A.registroNaLixeira : A.registroId
      };
      assert.ok(mapa[nome] !== undefined, `parâmetro novo ":${nome}" em ${caminho}: acrescente em parametro()`);
      return mapa[nome];
    };
    const LINKS = ['linkDash', 'linkToken', 'linkObra', 'linkAcomp', 'linkEnvio'];
    const montar = (r, dono, tipo) => r.caminho.replace(/:(\w+)/g, (s, p) => {
      if (LINKS.includes(p)) return p === 'linkToken' ? (tipo === 'exigirSessaoOrcamento' ? dono.linkOrc : dono.link) : dono[p];
      return encodeURIComponent(parametro(r.caminho, p, tipo));
    });
    const credenciais = (tipo, quem) => {
      const dono = quem === 'A' ? A : B;
      if (tipo === 'exigirSessaoArquiteto') return { app: 'tok' + quem, pessoa: dono.pessoa, admin: dono.admin };
      if (tipo === 'exigirSessaoDashboard') return { dash: dono.tokDash };
      if (tipo === 'exigirSessaoCliente') return { cliente: dono.tokCliente };
      if (tipo === 'exigirSessaoOrcamento') return { orc: dono.tokOrc };
      return {};
    };
    const chamar = (r, caminho, tipo, quem, extra) => {
      const chave = `${r.metodo} ${r.caminho}`;
      const temArquivo = r.porteiros.some((p) => /multer|receberArquivo/i.test(p));
      const op = { ...credenciais(tipo, quem), ...extra };
      if (temArquivo) { const { tipo: formato, ...resto } = campos[chave] || {}; op.form = m.arquivo(resto, 7, formato); }
      else if (r.metodo !== 'GET') op.corpo = corpos[chave] || {};
      return api(r.metodo, caminho, op).catch((e) => { throw new Error(`o servidor não respondeu em ${chave} (conta ${quem}): ${e.cause ? e.cause.code || e.cause.message : e.message}\n--- fim do registro do servidor ---\n${m.log().slice(-1500)}`); });
    };

    const falhas = [], semControle = [], contagem = { rotas: 0, intrusoRecusado: 0, publicas: 0 };
    for (const r of rotas) {
      const chave = `${r.metodo} ${r.caminho}`;
      const tipo = tipoDaRota(r);
      if (!tipo) {
        if (!PUBLICAS.some((re) => re.test(chave))) falhas.push(`${chave}: rota sem sessão que o teste não conhece (porteiros: ${r.porteiros.join(', ')})`);
        contagem.publicas++;
        continue;
      }
      contagem.rotas++;
      const parametros = (r.caminho.match(/:(\w+)/g) || []).map((p) => p.slice(1));
      const ehLink = /^link/.test(tipo);
      const registros = parametros.filter((p) => !LINKS.includes(p));
      const aponta = registros.length > 0 || APONTA_NO_CORPO.includes(chave);
      const prepara = preparo[chave];
      // Intrusos: (a) a B nos endereços DELA, apontando para os identificadores da A; (b) a sessão da B no link/dashboard/cliente da A.
      const tentativas = [];
      if (ehLink || tipo === 'exigirSessaoDashboard') tentativas.push({ quem: 'B', caminho: montar(r, B, tipo), apontaParaA: aponta, nome: 'B no próprio endereço' });
      if (tipo === 'exigirSessaoArquiteto') tentativas.push({ quem: 'B', caminho: montar(r, B, tipo), apontaParaA: aponta, nome: 'conta B' });
      if (tipo !== 'exigirSessaoArquiteto' && !ehLink) tentativas.push({ quem: 'B', caminho: montar(r, A, tipo), apontaParaA: true, nome: 'sessão da B no endereço da A' });

      for (const t of tentativas) {
        if (prepara) await prepara();
        const antes = fotografar();
        const resp = await chamar(r, t.caminho, tipo, t.quem);
        const depois = fotografar();
        for (const p of mexeuNaA(antes, depois)) falhas.push(`${chave} [${t.nome}]: ${p} (resposta ${resp.status})`);
        // devolver o que o próprio intruso mandou (no endereço ou no corpo) não é vazamento
        const mandou = t.caminho + JSON.stringify(corpos[chave] || {});
        const vazou = SINAIS_DA_A.filter((s) => s && !mandou.includes(s) && resp.texto.includes(s));
        if (vazou.length) falhas.push(`${chave} [${t.nome}]: a resposta trouxe dado da A (${String(vazou[0]).slice(0, 30)})`);
        if (t.apontaParaA && resp.status < 400 && !INTRUSO_2XX[chave]) falhas.push(`${chave} [${t.nome}]: aceitou (${resp.status}) um pedido que aponta para a A: ${resp.texto.slice(0, 120)}`);
        if (t.apontaParaA && resp.status >= 400) contagem.intrusoRecusado++;
        if (resp.status >= 500) falhas.push(`${chave} [${t.nome}]: erro interno ${resp.status}`);
        if (prepara || mudou(antes, depois).length) restaurar(inicio);
      }

      if (prepara) await prepara();
      const controle = await chamar(r, montar(r, A, tipo), tipo, 'A', SO_ESCRITORIO.includes(chave) ? { cliente: A.tokEscritorio } : {});
      if ((controle.status < 200 || controle.status >= 300) && !SEM_CONTROLE[chave]) semControle.push(`${chave} -> ${controle.status} ${controle.texto.slice(0, 160)}`);
      restaurar(inicio);
    }

    const problemas = [...new Set(falhas)];
    if (problemas.length) console.log('\nPROBLEMAS (' + problemas.length + '):\n' + problemas.join('\n'));
    if (semControle.length) console.log('\nSEM CONTROLE (' + semControle.length + '):\n' + semControle.join('\n'));
    assert.strictEqual(problemas.length, 0, 'há rota que não barrou o intruso (lista acima)');
    assert.strictEqual(semControle.length, 0, 'há rota sem controle de sucesso (lista acima): sem ele a recusa não prova nada');
    ok(`${contagem.rotas} rotas com sessão ou link: nada da conta A foi lido nem alterado pela B; ${contagem.intrusoRecusado} recusas confirmadas pelo controle da dona (${contagem.publicas} rotas públicas conhecidas)`);
  } finally { m.fechar(); }
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
