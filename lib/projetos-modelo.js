// lib/projetos-modelo.js -- o MODELO do escritório (as etapas, atividades e checklists de onde um projeto nasce) e os AJUSTES
// dos projetos (nomes e cores dos status; quem faz o executivo e quem faz o administrativo). Tudo é por conta: o modelo de um
// escritório tem nomes de fornecedores e nunca vai dentro do programa nem para outro escritório.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const equipe = require('./equipe');
const fotos = require('./projetos-fotos');
const { ErroProjeto, quemEsta } = require('./projetos');

const LIMITE_BYTES = 2 * 1024 * 1024;
const linha = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max).trim();
const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const idValido = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !['__proto__', 'prototype', 'constructor'].includes(v);

const arquivo = (caminhoEstado, conta, nome) => path.join(fotos.pastaDoModelo(caminhoEstado, equipe.idConta(conta)), nome);
function ler(caminhoEstado, conta, nome) {
  const arq = arquivo(caminhoEstado, conta, nome);
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try { return JSON.parse(fs.readFileSync(tentativa, 'utf8')); } catch (e) { console.error('Arquivo dos projetos ilegível:', tentativa, e.message); }
  }
  if (fs.existsSync(arq)) throw new ErroProjeto('O modelo dos projetos está ilegível no servidor. Nada foi alterado.', 500);
  return null;
}
function gravar(caminhoEstado, conta, nome, doc) {
  const conteudo = JSON.stringify(doc);
  if (Buffer.byteLength(conteudo) > LIMITE_BYTES) throw new ErroProjeto('Este modelo é grande demais.', 413);
  const arq = arquivo(caminhoEstado, conta, nome);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  fs.writeFileSync(temporario, conteudo);
  if (fs.existsSync(arq)) { try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ } }
  fs.renameSync(temporario, arq);
}

// ---------------- o modelo ----------------
function arrumarModelo(m, idConta) {
  const imagens = (v) => lista(v, fotos.POR_LISTA).map((k) => {
    if (!fotos.chaveDaConta(k, idConta)) throw new ErroProjeto('O modelo aponta para uma imagem que não é da sua conta.');
    return k;
  });
  const itemDoCheck = (c) => ({
    t: linha(c && c.t, 2000), marca: !c || c.marca !== false,
    ...(c && c.orig ? { orig: linha(c.orig, 200) } : {}), ...(c && c.img && c.img.length ? { img: imagens(c.img) } : {})
  });
  const atividade = (a) => ({
    nome: linha(a && a.nome, 200), checklist: lista(a && a.checklist, 200).map(itemDoCheck),
    ...(a && a.anexos && a.anexos.length ? { anexos: imagens(a.anexos) } : {})
  });
  const etapa = (e) => ({
    nome: linha(e && e.nome, 200), bloco: linha(e && e.bloco, 10) === 'int' ? 'int' : 'arq',
    dias: Math.min(400, Math.max(1, Math.round(Number(e && e.dias)) || 1)), atividades: lista(e && e.atividades, 100).map(atividade).filter((a) => a.nome)
  });
  const soltas = (v) => lista(v, 100).map((x) => ({ nome: linha(x && x.nome, 200), itens: lista(x && x.itens, 200).map((t) => linha(t, 2000)) })).filter((x) => x.nome);
  const parte = (p) => {
    const etapas = lista(p && p.etapas, 80).map(etapa).filter((e) => e.nome);
    if (!etapas.length) return null;
    const o = (p && p.outros) || {};
    return { etapas, outros: { reuniao: soltas(o.reuniao), acomp: soltas(o.acomp), cx: soltas(o.cx) } };
  };
  const combinado = parte(m && m.combinado), interiores = parte(m && m.interiores);
  if (!combinado && !interiores) throw new ErroProjeto('Este arquivo não tem nenhuma etapa de modelo.');
  return { combinado, interiores };
}

// ---------------- os ajustes ----------------
const COR = /^#[0-9a-f]{6}$/i;
function arrumarAjustes(a) {
  const status = {}, cores = {};
  for (const [k, nome] of Object.entries((a && a.status) || {}).slice(0, 30)) if (idValido(k) && k !== 'analise' && k !== 'revisao' && linha(nome, 40)) status[k] = linha(nome, 40);
  for (const [k, cor] of Object.entries((a && a.cores) || {}).slice(0, 30)) if (idValido(k) && k !== 'analise' && k !== 'revisao' && COR.test(String(cor))) cores[k] = cor;
  const q = (a && a.quem) || {};
  return { status, cores, quem: { executivo: idValido(q.executivo) ? q.executivo : '', adm: idValido(q.adm) ? q.adm : '' } };
}

const versaoDe = (modelo) => (modelo ? crypto.createHash('sha1').update(JSON.stringify(modelo)).digest('hex').slice(0, 16) : '');

// ---------------- o que as rotas usam ----------------
function ver(caminhoEstado, conta, tokens) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const modelo = ler(caminhoEstado, conta, 'modelo.json');
  return {
    eu: quem.id, admin: quem.admin, temModelo: !!modelo,
    ajustes: arrumarAjustes(ler(caminhoEstado, conta, 'ajustes.json') || {}),
    ...(quem.admin ? { modelo, versao: versaoDe(modelo) } : {}) // só quem cria projeto precisa dele
  };
}
function salvar(caminhoEstado, conta, tokens, dados) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  if (!quem.admin) throw new ErroProjeto('Só o admin pode trocar o modelo do escritório.', 403);
  // quem edita na tela manda a versão que abriu: dois admins não se apagam. Importar um arquivo não manda (é troca de propósito).
  if (dados && dados.versao !== undefined && dados.versao !== versaoDe(ler(caminhoEstado, conta, 'modelo.json'))) {
    throw new ErroProjeto('O modelo foi mudado em outro computador enquanto você editava. Atualize a tela e refaça a mudança.', 409, { modeloMudou: true });
  }
  const novo = arrumarModelo(dados && dados.modelo, equipe.idConta(conta));
  gravar(caminhoEstado, conta, 'modelo.json', novo);
  return { versao: versaoDe(novo) };
}
function salvarAjustes(caminhoEstado, conta, tokens, dados) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  if (!quem.admin) throw new ErroProjeto('Só o admin pode mudar os ajustes dos projetos.', 403);
  const atuais = ler(caminhoEstado, conta, 'ajustes.json') || {};
  // o que não veio fica como está
  const juntos = arrumarAjustes({ ...atuais, ...(dados || {}) });
  gravar(caminhoEstado, conta, 'ajustes.json', juntos);
  return { ajustes: juntos };
}

// quem faz o executivo e o administrativo (para o responsável automático das tarefas)
const quemFaz = (caminhoEstado, conta) => arrumarAjustes(ler(caminhoEstado, conta, 'ajustes.json') || {}).quem;

module.exports = { quemFaz, ver, salvar, salvarAjustes, arrumarModelo, arrumarAjustes };
