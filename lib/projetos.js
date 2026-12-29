// lib/projetos.js -- os PROJETOS do RENDERIA 3.0 (etapas, tarefas, ligações, comentários, checklists e entregas ao cliente).
//
// Um arquivo POR projeto (projetos/<conta>/<id>.json) e o histórico dele ao lado (<id>.historico.jsonl). A pasta é a da conta da
// licença: um escritório não tem como nem apontar para o projeto de outro.
// Ninguém grava o projeto inteiro: quem está usando manda só as MUDANÇAS (operações). Duas pessoas em tarefas ou campos diferentes
// não se apagam; no mesmo campo vale a última, e o histórico guarda o valor de antes. O pedido vale inteiro ou não vale.
// Quem é quem (lib/equipe.js): admin é a pessoa admin que provou que é ela (PIN, ou a senha de admin); o resto da equipe vê só os
// projetos em que participa.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');
const arquivados = require('./arquivados');
const fotos = require('./projetos-fotos');
const avisos = require('./projetos-avisos');

const LIMITES = {
  projetos: 500, etapas: 80, tarefas: 3000, comentarios: 500, itens: 400, entregas: 100, ligacoes: 40, operacoes: 500, bases: 20,
  bytes: 4 * 1024 * 1024, historico: 2 * 1024 * 1024
};

class ErroProjeto extends Error {
  constructor(mensagem, status = 400, extra = {}) { super(mensagem); this.status = status; this.extra = extra; }
}
const negar = (mensagem) => new ErroProjeto(mensagem, 403);

// Os modelos do escritório são projetos com estes ids: mesma tela e mesmas operações, só o admin vê, e não entram nas listas.
const MODELOS_DE_TELA = ['modelo_arquitetura', 'modelo_interiores', 'modelo_completo'];

// ---------------- formatos ----------------
const PROIBIDOS = ['__proto__', 'prototype', 'constructor']; // viram chave de objeto: nunca como identificador
const idValido = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !PROIBIDOS.includes(v);
const idDeProjeto = (v) => typeof v === 'string' && /^[a-z0-9_]{6,40}$/.test(v) && !PROIBIDOS.includes(v) && v !== 'lixeira' && v !== 'agenda'; // "lixeira" e "agenda" são endereços de rota
// As tarefas SEM projeto de cada pessoa moram num projeto só dela ("pessoal_<pessoa>"): mesmas operações, e ninguém mais abre, nem o admin.
const PESSOAL = /^pessoal_/;
const novoId = (prefixo) => prefixo + '_' + crypto.randomBytes(8).toString('hex');
const exigirId = (v, oQue) => { if (!idValido(v)) throw new ErroProjeto(`Identificador inválido (${oQue}).`); return v; };

const limpar = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').slice(0, max);
const linha = (max) => (v) => limpar(v, max).replace(/[\t\n]/g, ' ').trim();
const texto = (max) => (v) => limpar(v, max);
const dataValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && new Date(t + 'T12:00:00Z').toISOString().slice(0, 10) === t;
const data = (v) => { const t = String(v || ''); return dataValida(t) ? t : ''; };
const sim = (v) => v === true;
const inteiro = (min, max) => (v) => Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
const inteiroOuNada = (v) => (v === null || v === undefined || v === '' ? null : inteiro(-4000, 4000)(v));
const um = (lista) => (v) => (lista.includes(v) ? v : lista[0]);
const listaDe = (max, um1) => (v) => (Array.isArray(v) ? v.slice(0, max).map(um1).filter((x) => x !== null && x !== '') : []);
const pessoasOuNada = (v) => (Array.isArray(v) ? [...new Set(listaDe(60, (x) => (idValido(x) ? x : null))(v))] : null);
const horario = (v) => {
  const h = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || '')) ? String(t) : '');
  return v && h(v.de) ? { de: h(v.de), ate: h(v.ate) > h(v.de) ? h(v.ate) : '' } : null;
};
const repeticao = (v) => (v && typeof v === 'object' ? {
  cada: inteiro(1, 100)(v.cada || 1), un: um(['semana', 'dia', 'mes', 'ano'])(v.un), dias: listaDe(7, (d) => (d >= 1 && d <= 7 ? Math.round(d) : null))(v.dias),
  fim: um(['nunca', 'data', 'vezes'])(v.fim), ate: data(v.ate), vezes: inteiro(0, 1000)(v.vezes)
} : null);
const vezesFeitas = listaDe(300, (v) => (v && typeof v === 'object' ? { quando: linha(30)(v.quando), quem: idValido(v.quem) ? v.quem : '', ref: data(v.ref) } : null));
const pontes = listaDe(LIMITES.ligacoes, (v) => (v && idValido(v.i) ? { i: v.i, n: inteiro(-4000, 4000)(v.n) } : null));
// as outras tarefas mãe de que uma mãe também depende (a primeira continua em `apos`)
const tambemApos = listaDe(LIMITES.ligacoes, (v) => (v && idValido(v.i) ? { i: v.i, tipo: um(['FS', 'SS', 'FF'])(v.tipo), lag: inteiro(-4000, 4000)(v.lag) } : null));
const paradaDaTarefa = (v) => (v && typeof v === 'object' ? { ini: data(v.ini), fim: data(v.fim), ...(data(v.ate) ? { ate: data(v.ate) } : {}) } : null);
const paradaDaEtapa = (v) => (v && data(v.de) ? { de: data(v.de), prazo: data(v.prazo), ate: data(v.ate) } : null);
const aniversario = (v) => (v && typeof v === 'object' ? { nome: linha(80)(v.nome), quem: linha(80)(v.quem) } : null);

// Só estes campos existem. O que não vier numa mudança FICA COMO ESTÁ.
const DO_PROJETO = { nome: linha(120), inicio: data, uteis: sim, arq: sim, int: sim, responsavel: (v) => (idValido(v) ? v : ''), pessoas: (v) => pessoasOuNada(v) || [],
  // ordem dos grupos de fora do cronograma (avulsas, reuniões, CX); o que faltar fica no fim, na ordem de sempre
  ordemGrupos: (v) => [...new Set(Array.isArray(v) ? v.filter((g) => ['avulsa', 'reuniao', 'cx'].includes(g)) : [])] };
const DA_ETAPA = {
  nome: linha(200), bloco: linha(40), ordem: inteiro(0, 10000), dur: inteiro(1, 2000), resps: pessoasOuNada, prog: sim,
  lag: inteiro(-4000, 4000), tipo: um(['FS', 'SS', 'FF']), apos: (v) => (v === '' ? '' : idValido(v) ? v : 'auto'), fixo: data,
  status: linha(30), pontes, tambem: tambemApos, parada: paradaDaEtapa,
  // como a etapa estava antes de sair do prazo (para o "voltar ao prazo")
  antes: (v) => (v && typeof v === 'object' ? { lag: inteiro(-4000, 4000)(v.lag), apos: v.apos === '' ? '' : idValido(v.apos) ? v.apos : 'auto', fixo: data(v.fixo), status: linha(30)(v.status) } : null)
};
const DA_TAREFA = {
  nome: linha(400), grupo: um(['etapa', 'reuniao', 'acomp', 'cx', 'avulsa', 'aniv']), etapa: (v) => (idValido(v) ? v : null), ordem: inteiro(0, 100000),
  resps: pessoasOuNada, padrao: pessoasOuNada, ini: data, prazo: data, di: inteiroOuNada, df: inteiroOuNada, sem: sim, dur: inteiro(0, 2000),
  status: linha(30), feita: sim, repete: um(['', 'dia', 'semana', 'quinzena', 'mes', 'ano', 'custom']), rep: repeticao, ancora: data, hora: horario,
  vezes: vezesFeitas, pontes, parada: paradaDaTarefa, aniv: aniversario
};

// Foto é só a CHAVE de um arquivo da própria conta (senão daria para apontar para a foto de outro escritório). As que vêm do
// modelo não têm autor.
const arrumarFotos = (v, quem, agora, doModelo) => (Array.isArray(v) ? v.slice(0, fotos.POR_LISTA) : []).map((f) => {
  const k = typeof f === 'string' ? f : f && f.k;
  if (!fotos.chaveDaConta(k, quem.idConta)) throw new ErroProjeto('Imagem inválida.');
  return doModelo ? { k, quem: '', quando: '' } : { k, quem: quem.id, quando: agora };
});
const aplicarCampos = (alvo, campos, regras) => {
  const mudou = {};
  for (const [campo, arrumar] of Object.entries(regras)) {
    if (!campos || !Object.prototype.hasOwnProperty.call(campos, campo)) continue;
    const novo = arrumar(campos[campo]);
    if (JSON.stringify(alvo[campo]) === JSON.stringify(novo)) continue;
    mudou[campo] = [alvo[campo] === undefined ? null : alvo[campo], novo];
    alvo[campo] = novo;
  }
  return mudou;
};

const etapaVazia = () => ({
  nome: '', bloco: '', ordem: 0, dur: 1, resps: null, prog: true, lag: 0, tipo: 'FS', apos: 'auto', fixo: '', status: '', pontes: [], tambem: [],
  parada: null, antes: null, checklist: [], comentarios: [], entregas: []
});
const tarefaVazia = () => ({
  nome: '', grupo: 'avulsa', etapa: null, ordem: 0, resps: null, padrao: null, ini: '', prazo: '', di: null, df: null, sem: false, dur: 0,
  status: '', feita: false, feitaEm: '', feitaPor: '', repete: '', rep: null, ancora: '', hora: null, vezes: [], pontes: [], parada: null,
  aniv: null, ligacoes: {}, checklist: [], comentarios: [], entregas: [], removida: false, anexos: []
});

// ---------------- disco ----------------
const pastaDosProjetos = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'projetos');
const pastaDaConta = (caminhoEstado, conta) => path.join(pastaDosProjetos(caminhoEstado), equipe.idConta(conta));
const arquivo = (caminhoEstado, conta, id) => path.join(pastaDaConta(caminhoEstado, conta), id + '.json');
const arquivoDoHistorico = (caminhoEstado, conta, id) => path.join(pastaDaConta(caminhoEstado, conta), id + '.historico.jsonl');

// Dois status saíram em 16/12/2026: "Em revisão" é "Em andamento" e "Em análise" é "Entregue cliente". A troca é feita ao ler, e fica
// gravada na primeira mudança do projeto. "Entregue cliente" conta o tempo do cliente: o que estava em análise conta desde o dia da troca.
const DIA_DA_TROCA_DE_STATUS = '2026-12-16';
function semStatusAntigos(doc) {
  const contar = (x) => {
    if (!Array.isArray(x.entregas)) x.entregas = [];
    if (!x.entregas.some((r) => !r.ate)) x.entregas.push({ id: 'r_em_analise', de: DIA_DA_TROCA_DE_STATUS, ate: '' });
  };
  const emAnalise = new Set();
  for (const e of doc.etapas) {
    if (e.status === 'revisao') e.status = 'andamento';
    else if (e.status === 'analise') { e.status = 'entregue'; if (e.prog) { contar(e); emAnalise.add(e.id); } }
    if (e.antes && e.antes.status === 'revisao') e.antes.status = 'andamento';
    if (e.antes && e.antes.status === 'analise') e.antes.status = '';
  }
  const programadas = new Set(doc.etapas.filter((e) => e.prog && e.status !== 'feito').map((e) => e.id));
  for (const t of doc.tarefas) {
    if (t.status === 'revisao') t.status = 'andamento';
    const conta = !t.feita && !t.removida && (t.etapa === null ? !!t.prazo : programadas.has(t.etapa) && !t.sem);
    // a mãe em análise leva as subtarefas abertas, como ao entregar a mãe inteira
    if (t.status === 'analise' || (conta && emAnalise.has(t.etapa))) { t.status = 'entregue'; if (conta) contar(t); }
  }
  return doc;
}

// Arquivo ilegível NUNCA vira "projeto vazio": usa a cópia .bak ou para com erro.
function lerArquivo(arq) {
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(tentativa, 'utf8'));
      if (doc && Array.isArray(doc.tarefas) && Array.isArray(doc.etapas)) return semStatusAntigos(doc);
    } catch (e) { console.error('ARQUIVO DE PROJETO ILEGÍVEL:', tentativa, e.message); }
  }
  if (fs.existsSync(arq) || fs.existsSync(arq + '.bak')) throw new ErroProjeto('Este projeto está ilegível no servidor. Nada foi alterado.', 500);
  return null;
}
function gravar(caminhoEstado, conta, doc) {
  const arq = arquivo(caminhoEstado, conta, doc.id);
  const conteudo = JSON.stringify(doc);
  if (Buffer.byteLength(conteudo) > LIMITES.bytes) throw new ErroProjeto('Este projeto ficou grande demais para salvar. Nada foi alterado.', 413);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  const fd = fs.openSync(temporario, 'w');
  try { fs.writeSync(fd, conteudo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(arq)) {
    try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ }
  }
  fs.renameSync(temporario, arq);
}
function anotar(caminhoEstado, conta, id, quem, linhas) {
  if (!linhas.length) return;
  const arq = arquivoDoHistorico(caminhoEstado, conta, id);
  try {
    fs.mkdirSync(path.dirname(arq), { recursive: true });
    const em = new Date().toISOString();
    fs.appendFileSync(arq, linhas.map((l) => JSON.stringify({ em, p: quem.id, n: quem.nome, ...l })).join('\n') + '\n');
    if (fs.statSync(arq).size > LIMITES.historico) { // fica a metade mais nova
      const todas = fs.readFileSync(arq, 'utf8').split('\n').filter(Boolean);
      fs.writeFileSync(arq, todas.slice(Math.floor(todas.length / 2)).join('\n') + '\n');
    }
  } catch (e) { console.error('Histórico do projeto não gravado:', e.message); }
}

// ---------------- quem está usando ----------------
function quemEsta(caminhoEstado, conta, tokens) {
  const doc = equipe.ler(caminhoEstado, conta);
  if (!doc.pessoas.length) throw new ErroProjeto('Cadastre a equipe do escritório antes de usar os projetos.', 409, { precisaEquipe: true });
  const { pessoa, admin: comSenha } = equipe.identificar(doc, tokens);
  if (!pessoa) throw new ErroProjeto('Escolha quem você é.', 401, { precisaPessoa: true });
  // perfil de admin sem PIN qualquer um escolhe no computador: aí os poderes de admin pedem a senha
  return { id: pessoa.id, nome: pessoa.nome, admin: !!pessoa.admin && (comSenha || !!pessoa.pinHash), equipe: doc.pessoas, idConta: equipe.idConta(conta) };
}
const exigirAdmin = (quem, oQue) => { if (!quem.admin) throw negar(`Só o admin pode ${oQue}.`); };
const participa = (doc, quem) => (doc.pessoal ? doc.pessoal === quem.id : quem.admin || doc.pessoas.includes(quem.id));
const soDaEquipe = (ids, quem) => ids.filter((id) => quem.equipe.some((p) => p.id === id));

function abrir(caminhoEstado, conta, quem, id) {
  const doc = idDeProjeto(id) ? lerArquivo(arquivo(caminhoEstado, conta, id)) : null;
  // para quem não participa, o projeto não existe
  if (!doc || !participa(doc, quem) || (doc.modelo && !quem.admin)) throw new ErroProjeto('Projeto não encontrado.', 404);
  return doc;
}

// ---------------- o que a tela recebe ----------------
const resumo = (doc) => {
  const vivas = doc.tarefas.filter((t) => !t.removida); // as mesmas que a aba Tarefas conta
  return {
    id: doc.id, nome: doc.nome, inicio: doc.inicio, rev: doc.rev, responsavel: doc.responsavel, pessoas: doc.pessoas,
    tarefas: vivas.length, feitas: vivas.filter((t) => t.feita).length
  };
};
const paraTela = (doc, quem) => (quem.admin ? doc : { ...doc, tarefas: doc.tarefas.filter((t) => !t.removida) });

function listar(caminhoEstado, conta, tokens) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const pasta = pastaDaConta(caminhoEstado, conta);
  const nomes = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((n) => n.endsWith('.json')) : [];
  const projetos = [];
  const ilegiveis = [], fora = arquivados.ids(caminhoEstado, conta);
  for (const n of nomes) {
    try { const doc = lerArquivo(path.join(pasta, n)); if (doc && !doc.modelo && !doc.pessoal && participa(doc, quem)) projetos.push({ ...resumo(doc), ...(fora.has(doc.id) ? { arquivado: true } : {}) }); }
    catch (e) { ilegiveis.push(n.replace(/\.json$/, '')); }
  }
  projetos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { projetos, eu: quem.id, admin: quem.admin, ...(quem.admin && ilegiveis.length ? { ilegiveis } : {}) };
}

function ver(caminhoEstado, conta, tokens, id, rev) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  if (quem.admin && naLixeira(caminhoEstado, conta, id)) throw new ErroProjeto('As tarefas deste projeto foram excluídas.', 404, { naLixeira: true });
  const doc = abrir(caminhoEstado, conta, quem, id);
  if (String(rev) === String(doc.rev)) return { igual: true, rev: doc.rev };
  return { projeto: paraTela(doc, quem), eu: quem.id, admin: quem.admin };
}

// "Minhas tarefas": os projetos da pessoa sem o que pesa (comentários, checklists e imagens), para a tela calcular as datas.
// (dos comentários ficam só os em que a pessoa foi marcada, sem o texto: é o que a tela precisa para os avisos)
const soAvisos = (x, quem) => (x.comentarios || []).filter((c) => (c.marcados || []).includes(quem.id)).map((c) => ({ id: c.id, quem: c.quem, quando: c.quando, texto: '', titulo: '', itens: [], fotos: [], marcados: c.marcados, lidoPor: c.lidoPor || [] }));
const avisosMeus = (x, quem) => (x.avisos || []).filter((a) => a.para === quem.id);
const magro = (doc, quem) => ({
  ...doc,
  bases: [],
  etapas: doc.etapas.map((e) => ({ ...e, checklist: [], comentarios: soAvisos(e, quem), avisos: avisosMeus(e, quem), anexos: [] })),
  tarefas: doc.tarefas.filter((t) => !t.removida).map((t) => ({ ...t, checklist: [], comentarios: soAvisos(t, quem), avisos: avisosMeus(t, quem), anexos: [] }))
});
function minhas(caminhoEstado, conta, tokens) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const pasta = pastaDaConta(caminhoEstado, conta);
  const nomes = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((n) => n.endsWith('.json')) : [];
  const docs = [], fora = arquivados.ids(caminhoEstado, conta);
  for (const n of nomes) {
    try { const doc = lerArquivo(path.join(pasta, n)); if (doc && !doc.modelo && participa(doc, quem) && !fora.has(doc.id)) docs.push(magro(doc, quem)); } // arquivado: as tarefas saem das listas gerais
    catch (e) { console.error('Projeto ilegível fora de Minhas tarefas:', n); }
  }
  return { docs, eu: quem.id, admin: quem.admin };
}

// Tarefa nova da própria pessoa, criada em "Minhas tarefas" ou a partir de uma nota: com projeto, entra nas avulsas dele; sem, no pessoal.
function abrirPessoal(caminhoEstado, conta, quem) {
  const id = 'pessoal_' + quem.id;
  if (!idDeProjeto(id)) throw new ErroProjeto('Pessoa inválida.');
  const tem = lerArquivo(arquivo(caminhoEstado, conta, id));
  if (tem) return tem;
  const doc = {
    v: 1, id, rev: 1, pessoal: quem.id, criadoPor: quem.id, criadoEm: new Date().toISOString(), nome: 'Sem projeto', inicio: hoje(), uteis: true, arq: false, int: false,
    pessoas: [quem.id], responsavel: quem.id, etapas: [], tarefas: []
  };
  gravar(caminhoEstado, conta, doc);
  return doc;
}
const proximaOrdem = (doc) => doc.tarefas.reduce((m, t) => Math.max(m, t.ordem + 1), 0);
const minhaJaCriada = (doc, id) => doc.tarefas.find((t) => t.id === id && !t.removida);
function criarMinha(caminhoEstado, conta, tokens, dados = {}) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const doc = dados.projeto ? abrir(caminhoEstado, conta, quem, String(dados.projeto)) : abrirPessoal(caminhoEstado, conta, quem);
  if (doc.modelo) throw new ErroProjeto('Escolha um projeto.');
  let id = idValido(dados.id) ? dados.id : novoId('t');
  if (minhaJaCriada(doc, id)) return { projetoId: doc.id, tarefaId: id, jaExistia: true }; // pedido repetido
  if ([...doc.tarefas, ...doc.etapas].some((x) => x.id === id)) id = novoId('t'); // a de antes foi excluída
  const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  const operacoes = [{ op: 'tarefa.criar', id, campos: { nome: dados.nome, grupo: 'avulsa', resps: [quem.id], prazo: dados.prazo, ordem: proximaOrdem(doc) } }];
  for (const i of lista(dados.itens, 80)) {
    const item = novoId('i');
    if (!i || !texto(2000)(i.t).trim()) continue;
    operacoes.push({ op: 'item.criar', alvo: id, id: item, t: i.t, marca: true });
    if (i.feito === true) operacoes.push({ op: 'item.mudar', alvo: id, id: item, campos: { feito: true } });
  }
  if (texto(8000)(dados.texto).trim() || lista(dados.fotos, 1).length) operacoes.push({ op: 'comentario.criar', alvo: id, id: novoId('c'), texto: dados.texto, fotos: dados.fotos });
  mudar(caminhoEstado, conta, tokens, doc.id, { operacoes });
  return { projetoId: doc.id, tarefaId: id };
}
// Uma tarefa sem projeto vai para as avulsas de um projeto, com tudo o que tem dentro. Entra lá ANTES de sair daqui: se algo falhar no
// meio, ela aparece nos dois, nunca some.
function moverMinha(caminhoEstado, conta, tokens, { tarefa, projeto } = {}) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const de = abrirPessoal(caminhoEstado, conta, quem), para = abrir(caminhoEstado, conta, quem, String(projeto || ''));
  if (para.modelo || para.pessoal) throw new ErroProjeto('Escolha um projeto.');
  const t = minhaJaCriada(de, tarefa);
  if (!t) throw new ErroProjeto('Essa tarefa não existe mais.', 404);
  if (!minhaJaCriada(para, t.id)) {
    if (para.tarefas.length >= LIMITES.tarefas) throw new ErroProjeto(`Um projeto tem no máximo ${LIMITES.tarefas} tarefas.`);
    para.tarefas = para.tarefas.filter((x) => x.id !== t.id);
    para.tarefas.push({ ...t, grupo: 'avulsa', etapa: null, ligacoes: {}, pontes: [], ordem: proximaOrdem(para) });
    para.rev += 1;
    gravar(caminhoEstado, conta, para);
    anotar(caminhoEstado, conta, para.id, quem, [{ op: 'tarefa.criar', alvo: t.id, nome: t.nome }]);
  }
  de.tarefas = de.tarefas.filter((x) => x !== t);
  de.tarefas.forEach((x) => { delete x.ligacoes[t.id]; x.pontes = (x.pontes || []).filter((p) => p.i !== t.id); });
  de.rev += 1;
  gravar(caminhoEstado, conta, de);
  return { projetoId: para.id, tarefaId: t.id };
}

// ---------------- o sino ----------------
// quem faz o executivo e o administrativo vem dos ajustes (pedido só aqui: projetos-modelo.js também usa este arquivo)
const quemFaz = (caminhoEstado, conta) => { try { return require('./projetos-modelo').quemFaz(caminhoEstado, conta); } catch (e) { return { executivo: '', adm: '' }; } };
// O programa pergunta de 3 em 3 minutos: o resultado de cada projeto fica guardado até o arquivo, o dia ou os ajustes mudarem.
const SINO = new Map(); // arquivo -> { chave, r }
const SINO_MAXIMO = 2000;
function sinoDoArquivo(arq, hj, faz) {
  const st = fs.statSync(arq), chave = [st.mtimeMs, st.size, st.ino, hj, faz.executivo, faz.adm].join('|');
  const tem = SINO.get(arq);
  if (tem && tem.chave === chave) return tem.r;
  const doc = lerArquivo(arq), r = !doc || doc.modelo ? null : avisos.doProjeto(doc, hj, faz);
  SINO.delete(arq); SINO.set(arq, { chave, r });
  if (SINO.size > SINO_MAXIMO) SINO.delete(SINO.keys().next().value);
  return r;
}
function sino(caminhoEstado, conta, tokens) {
  const quem = quemEsta(caminhoEstado, conta, tokens), pasta = pastaDaConta(caminhoEstado, conta), hj = hoje(), faz = quemFaz(caminhoEstado, conta);
  const partes = [], fora = arquivados.ids(caminhoEstado, conta);
  for (const n of fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((x) => x.endsWith('.json') && !fora.has(x.slice(0, -5))) : []) {
    try { const r = sinoDoArquivo(path.join(pasta, n), hj, faz); if (r && participa(r, quem)) partes.push(r); }
    catch (e) { console.error('Projeto fora do sino:', n, e.message); }
  }
  return avisos.juntar(partes, quem.id, hj, (id) => (quem.equipe.find((p) => p.id === id) || {}).nome || 'Alguém');
}
// ---------------- painel de prazos (dashboard): todos os projetos em andamento do escritório, sem comentário, nota ou valor ----------------
const PRAZOS = new Map(); // arquivo -> { chave, r }
function prazos(caminhoEstado, conta) {
  const pasta = pastaDaConta(caminhoEstado, conta), hj = hoje(), faz = quemFaz(caminhoEstado, conta), fora = arquivados.ids(caminhoEstado, conta);
  const gente = new Map(equipe.ler(caminhoEstado, conta).pessoas.map((p) => [p.id, p.nome])), l = [];
  for (const n of fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((x) => x.endsWith('.json') && !fora.has(x.slice(0, -5))) : []) {
    const arq = path.join(pasta, n);
    try {
      const st = fs.statSync(arq), chave = [st.mtimeMs, st.size, st.ino, hj, faz.executivo, faz.adm].join('|');
      let g = PRAZOS.get(arq);
      if (!g || g.chave !== chave) {
        const doc = lerArquivo(arq);
        g = { chave, r: !doc || doc.modelo || doc.pessoal ? null : require('./projetos-prazos').doProjeto(doc, hj, faz) };
        PRAZOS.delete(arq); PRAZOS.set(arq, g);
        if (PRAZOS.size > SINO_MAXIMO) PRAZOS.delete(PRAZOS.keys().next().value);
      }
      if (g.r) l.push({ ...g.r, etapas: g.r.etapas.map((e) => ({ ...e, quem: e.quem.map((id) => gente.get(id) || '').filter(Boolean) })), atrasadas: g.r.atrasadas.map((a) => ({ ...a, quem: a.quem.map((id) => gente.get(id) || '').filter(Boolean) })) });
    } catch (e) { console.error('Projeto fora do painel de prazos:', n, e.message); }
  }
  return { projetos: l, hoje: hj };
}
// "Marcar todas como lidas" do sino: cada aviso é "projeto:tarefa:aviso". Vale só para quem pediu.
function lerDoSino(caminhoEstado, conta, tokens, ids) {
  const quem = quemEsta(caminhoEstado, conta, tokens), porProjeto = new Map();
  for (const v of (Array.isArray(ids) ? ids : []).slice(0, 200)) {
    const [p, alvo, id] = String(v).split(':');
    if (!idDeProjeto(p) || !idValido(alvo) || !idValido(id)) continue;
    if (!porProjeto.has(p)) porProjeto.set(p, []);
    porProjeto.get(p).push({ op: 'comentario.ler', alvo, id }, { op: 'aviso.ler', alvo, id });
  }
  for (const [p, operacoes] of porProjeto) {
    let doc;
    try { doc = abrir(caminhoEstado, conta, quem, p); } catch (e) { if (e.status === 404) continue; throw e; }
    const existe = new Set([...doc.etapas, ...doc.tarefas].map((x) => x.id));
    if (!aplicar(doc, operacoes.filter((o) => existe.has(o.alvo)), quem, new Date().toISOString()).length) continue;
    doc.rev += 1;
    gravar(caminhoEstado, conta, doc);
  }
  return sino(caminhoEstado, conta, tokens);
}

// ---------------- comentários e listas ----------------
const novoItem = (dados, quem, agora, doModelo) => ({
  id: exigirId(dados.id || novoId('i'), 'item'), t: texto(2000)(dados.t), marca: dados.marca !== false,
  feito: false, por: '', feitoEm: '', criadoPor: quem.id, criadoEm: agora,
  fotos: arrumarFotos(dados.fotos, quem, agora, doModelo), ...(dados.orig ? { orig: linha(200)(dados.orig) } : {})
});
const acharAlvo = (doc, id) => {
  const alvo = doc.tarefas.find((t) => t.id === id) || doc.etapas.find((e) => e.id === id);
  if (!alvo) throw new ErroProjeto('Essa tarefa não existe mais.', 404);
  return alvo;
};
const listaDeItens = (alvo, comentarioId) => {
  if (!comentarioId) return alvo.checklist;
  const c = alvo.comentarios.find((x) => x.id === comentarioId);
  if (!c) throw new ErroProjeto('Esse comentário não existe mais.', 404);
  return c.itens;
};
const acharEm = (lista, id, oQue) => {
  const x = lista.find((i) => i.id === id);
  if (!x) throw new ErroProjeto(`${oQue} não existe mais.`, 404);
  return x;
};
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // o servidor roda em UTC

// a tarefa `de` depende (direta ou indiretamente) de `ate`?
function depende(doc, de, ate, vistos = new Set()) {
  if (vistos.has(de)) return false;
  vistos.add(de);
  const t = doc.tarefas.find((x) => x.id === de);
  return !!t && Object.keys(t.ligacoes).some((p) => p === ate || depende(doc, p, ate, vistos));
}

// ---------------- as operações ----------------
// Cada uma muda `doc` e devolve a linha do histórico (ou null quando não mudou nada: repetir um envio não duplica).
const OPERACOES = {
  'projeto.mudar': (doc, op, quem) => {
    const campos = { ...(op.campos || {}) };
    if (campos.pessoas !== undefined) {
      exigirAdmin(quem, 'mudar quem participa do projeto');
      campos.pessoas = soDaEquipe(pessoasOuNada(campos.pessoas) || [], quem);
    }
    if (campos.responsavel !== undefined && campos.responsavel !== doc.responsavel) exigirAdmin(quem, 'mudar o arquiteto responsável');
    if (campos.nome !== undefined && !linha(120)(campos.nome)) throw new ErroProjeto('O projeto precisa de um nome.');
    if (campos.inicio !== undefined && !data(campos.inicio)) throw new ErroProjeto('Data inicial inválida.');
    const mudou = aplicarCampos(doc, campos, DO_PROJETO);
    return Object.keys(mudou).length ? { op: 'projeto.mudar', campos: mudou } : null;
  },

  'etapa.criar': (doc, op, quem, agora) => {
    const id = exigirId(op.id, 'etapa');
    if (doc.etapas.some((e) => e.id === id)) return null;
    if (doc.tarefas.some((t) => t.id === id)) throw new ErroProjeto('Identificador já usado.');
    if (doc.etapas.length >= LIMITES.etapas) throw new ErroProjeto(`Um projeto tem no máximo ${LIMITES.etapas} etapas.`);
    const e = { id, ...etapaVazia(), ordem: doc.etapas.length, criadaPor: quem.id, criadaEm: agora };
    aplicarCampos(e, op.campos, DA_ETAPA);
    if (!e.nome) throw new ErroProjeto('A etapa precisa de um nome.');
    doc.etapas.push(e);
    return { op: 'etapa.criar', alvo: id, nome: e.nome };
  },
  'etapa.mudar': (doc, op) => {
    const e = doc.etapas.find((x) => x.id === op.id);
    if (!e) throw new ErroProjeto('Essa etapa não existe mais.', 404);
    const mudou = aplicarCampos(e, op.campos, DA_ETAPA);
    if (!e.nome) throw new ErroProjeto('A etapa precisa de um nome.');
    return Object.keys(mudou).length ? { op: 'etapa.mudar', alvo: e.id, nome: e.nome, campos: mudou } : null;
  },
  // tirar uma tarefa mãe inteira: só existe no modelo (num projeto, a etapa guarda história)
  'etapa.excluir': (doc, op) => {
    if (!doc.modelo) throw new ErroProjeto('Só dá para excluir uma tarefa mãe no modelo.');
    const e = doc.etapas.find((x) => x.id === op.id);
    if (!e) return null;
    const fora = new Set(doc.tarefas.filter((t) => t.etapa === e.id).map((t) => t.id));
    doc.tarefas = doc.tarefas.filter((t) => t.etapa !== e.id);
    doc.tarefas.forEach((t) => { fora.forEach((id) => delete t.ligacoes[id]); t.pontes = (t.pontes || []).filter((p) => !fora.has(p.i)); });
    doc.etapas = doc.etapas.filter((x) => x !== e);
    doc.etapas.forEach((x) => {
      if (x.apos === e.id) x.apos = 'auto';
      if (x.antes && x.antes.apos === e.id) x.antes.apos = 'auto';
      x.pontes = (x.pontes || []).filter((p) => p.i !== e.id);
      if (x.tambem) x.tambem = x.tambem.filter((l) => l.i !== e.id);
    });
    return { op: 'etapa.excluir', alvo: e.id, nome: e.nome };
  },

  // linha do tempo base: uma foto das datas, para comparar depois
  'base.criar': (doc, op, quem, agora) => {
    const id = exigirId(op.id, 'linha base');
    const bases = doc.bases || (doc.bases = []);
    if (bases.some((b) => b.id === id)) return null;
    if (bases.length >= LIMITES.bases) throw new ErroProjeto(`Um projeto guarda no máximo ${LIMITES.bases} linhas base.`);
    const itens = {};
    for (const [alvo, g] of Object.entries(op.itens && typeof op.itens === 'object' ? op.itens : {}).slice(0, LIMITES.etapas + LIMITES.tarefas)) {
      if (idValido(alvo) && g && data(g.ini) && data(g.fim)) itens[alvo] = { ini: data(g.ini), fim: data(g.fim) };
    }
    const maior = bases.reduce((m, b) => Math.max(m, b.v), 0);
    bases.push({ id, v: Math.max(maior + 1, inteiro(0, 1000)(op.v)), quando: agora, quem: quem.id, entrega: data(op.entrega), itens });
    return { op: 'base.criar', alvo: id, nome: `V${bases[bases.length - 1].v}` };
  },
  'base.excluir': (doc, op) => {
    const b = (doc.bases || []).find((x) => x.id === op.id);
    if (!b) return null;
    doc.bases = doc.bases.filter((x) => x !== b);
    return { op: 'base.excluir', alvo: b.id, nome: `V${b.v}` };
  },

  'tarefa.criar': (doc, op, quem, agora) => {
    const id = exigirId(op.id, 'tarefa');
    if (doc.tarefas.some((t) => t.id === id)) return null;
    if (doc.etapas.some((e) => e.id === id)) throw new ErroProjeto('Identificador já usado.');
    if (doc.tarefas.length >= LIMITES.tarefas) throw new ErroProjeto(`Um projeto tem no máximo ${LIMITES.tarefas} tarefas.`);
    const t = { id, ...tarefaVazia(), criadaPor: quem.id, criadaEm: agora };
    aplicarCampos(t, op.campos, DA_TAREFA);
    if (!t.nome) throw new ErroProjeto('A tarefa precisa de um nome.');
    if (t.etapa !== null && !doc.etapas.some((e) => e.id === t.etapa)) throw new ErroProjeto('Essa etapa não existe.');
    if (t.feita) { t.feitaEm = hoje(); t.feitaPor = quem.id; }
    if (op.anexos) t.anexos = arrumarFotos(op.anexos, quem, agora, op.doModelo);
    doc.tarefas.push(t);
    return { op: 'tarefa.criar', alvo: id, nome: t.nome };
  },
  'tarefa.mudar': (doc, op, quem) => {
    const t = doc.tarefas.find((x) => x.id === op.id);
    if (!t) throw new ErroProjeto('Essa tarefa não existe mais.', 404);
    const mudou = aplicarCampos(t, op.campos, DA_TAREFA);
    if (!t.nome) throw new ErroProjeto('A tarefa precisa de um nome.');
    if (t.etapa !== null && !doc.etapas.some((e) => e.id === t.etapa)) throw new ErroProjeto('Essa etapa não existe.');
    if (mudou.feita) { t.feitaEm = t.feita ? hoje() : ''; t.feitaPor = t.feita ? quem.id : ''; }
    return Object.keys(mudou).length ? { op: 'tarefa.mudar', alvo: t.id, nome: t.nome, campos: mudou } : null;
  },
  'tarefa.excluir': (doc, op, quem, agora) => {
    const t = doc.tarefas.find((x) => x.id === op.id);
    if (!t || t.removida) return null;
    Object.assign(t, { removida: true, removidaPor: quem.id, removidaEm: agora });
    return { op: 'tarefa.excluir', alvo: t.id, nome: t.nome };
  },
  'tarefa.restaurar': (doc, op, quem) => {
    exigirAdmin(quem, 'restaurar uma tarefa excluída');
    const t = doc.tarefas.find((x) => x.id === op.id);
    if (!t || !t.removida) return null;
    t.removida = false; delete t.removidaPor; delete t.removidaEm;
    return { op: 'tarefa.restaurar', alvo: t.id, nome: t.nome };
  },

  'ligacao.por': (doc, op) => {
    const t = doc.tarefas.find((x) => x.id === op.alvo);
    const p = doc.tarefas.find((x) => x.id === op.pred);
    if (!t || !p) throw new ErroProjeto('Essa tarefa não existe mais.', 404);
    if (t === p || depende(doc, p.id, t.id)) throw new ErroProjeto(`Não dá: "${p.nome}" já vem depois de "${t.nome}".`);
    if (!t.ligacoes[p.id] && Object.keys(t.ligacoes).length >= LIMITES.ligacoes) throw new ErroProjeto('Ligações demais nesta tarefa.');
    const antes = t.ligacoes[p.id] || null;
    const depois = { tipo: um(['FS', 'SS', 'FF'])(op.tipo), lag: inteiro(-4000, 4000)(op.lag) };
    if (JSON.stringify(antes) === JSON.stringify(depois)) return null;
    t.ligacoes[p.id] = depois;
    return { op: 'ligacao.por', alvo: t.id, nome: t.nome, campos: { [p.id]: [antes, depois] } };
  },
  'ligacao.tirar': (doc, op) => {
    const t = doc.tarefas.find((x) => x.id === op.alvo);
    if (!t || !idValido(op.pred) || !Object.prototype.hasOwnProperty.call(t.ligacoes, op.pred)) return null;
    const antes = t.ligacoes[op.pred];
    delete t.ligacoes[op.pred];
    return { op: 'ligacao.tirar', alvo: t.id, nome: t.nome, campos: { [op.pred]: [antes, null] } };
  },

  'comentario.criar': (doc, op, quem, agora) => {
    const alvo = acharAlvo(doc, op.alvo);
    const id = exigirId(op.id, 'comentário');
    if (alvo.comentarios.some((c) => c.id === id)) return null;
    if (alvo.comentarios.length >= LIMITES.comentarios) throw new ErroProjeto('Comentários demais nesta tarefa.');
    const itens = (Array.isArray(op.itens) ? op.itens : []).slice(0, LIMITES.itens).map((i) => novoItem(i || {}, quem, agora));
    // quem foi marcado com @: só gente que participa do projeto e nunca o próprio autor. O aviso de cada um é "lido" só para ele.
    const marcados = [...new Set(listaDe(20, (x) => (idValido(x) ? x : null))(op.marcados))].filter((p) => p !== quem.id && doc.pessoas.includes(p));
    const c = { id, quem: quem.id, quando: agora, texto: texto(8000)(op.texto), titulo: linha(120)(op.titulo), itens, fotos: arrumarFotos(op.fotos, quem, agora), marcados, lidoPor: [] };
    if (!c.texto.trim() && !itens.length && !c.fotos.length) throw new ErroProjeto('O comentário está vazio.');
    alvo.comentarios.push(c);
    return { op: 'comentario.criar', alvo: alvo.id, nome: alvo.nome };
  },
  // "li o comentário em que me marcaram": vale só para quem leu (nunca para outra pessoa) e não vai para o histórico
  'comentario.ler': (doc, op, quem) => {
    const alvo = acharAlvo(doc, op.alvo);
    const c = alvo.comentarios.find((x) => x.id === op.id);
    if (!c || !(c.marcados || []).includes(quem.id)) return null;
    if (!Array.isArray(c.lidoPor)) c.lidoPor = [];
    if (c.lidoPor.includes(quem.id)) return null;
    c.lidoPor.push(quem.id);
    return { op: 'comentario.ler', alvo: alvo.id, nome: alvo.nome, silencioso: true };
  },
  // o mesmo para "colocou você" e "está liberada"
  'aviso.ler': (doc, op, quem) => {
    const alvo = doc.tarefas.find((t) => t.id === op.alvo) || doc.etapas.find((e) => e.id === op.alvo);
    const a = alvo && (alvo.avisos || []).find((x) => x.id === op.id && x.para === quem.id);
    if (!a || a.lido) return null;
    a.lido = true;
    return { op: 'aviso.ler', alvo: alvo.id, nome: alvo.nome, silencioso: true };
  },
  'comentario.excluir': (doc, op, quem) => {
    const alvo = acharAlvo(doc, op.alvo);
    const c = alvo.comentarios.find((x) => x.id === op.id);
    if (!c) return null;
    if (c.quem !== quem.id) exigirAdmin(quem, 'apagar o comentário de outra pessoa');
    alvo.comentarios = alvo.comentarios.filter((x) => x !== c);
    return { op: 'comentario.excluir', alvo: alvo.id, nome: alvo.nome, campos: { texto: [c.texto.slice(0, 500), null] } };
  },

  // checklist da tarefa, ou o de um comentário dela (op.comentario)
  'item.criar': (doc, op, quem, agora) => {
    const alvo = acharAlvo(doc, op.alvo);
    const lista = listaDeItens(alvo, op.comentario);
    const id = exigirId(op.id, 'item');
    if (lista.some((i) => i.id === id)) return null;
    if (lista.length >= LIMITES.itens) throw new ErroProjeto('Itens demais neste checklist.');
    const item = novoItem({ id, t: op.t, marca: op.marca, fotos: op.fotos, orig: op.orig }, quem, agora, op.doModelo);
    lista.push(item);
    return { op: 'item.criar', alvo: alvo.id, nome: alvo.nome, campos: { item: [null, item.t.slice(0, 200)] } };
  },
  'item.mudar': (doc, op, quem, agora) => {
    const alvo = acharAlvo(doc, op.alvo);
    const item = acharEm(listaDeItens(alvo, op.comentario), op.id, 'Esse item');
    const mudou = aplicarCampos(item, op.campos, { t: texto(2000), marca: sim, feito: sim });
    if (mudou.feito) { item.por = item.feito ? quem.id : ''; item.feitoEm = item.feito ? agora : ''; }
    return Object.keys(mudou).length ? { op: 'item.mudar', alvo: alvo.id, nome: alvo.nome, item: item.t.slice(0, 80), campos: mudou } : null;
  },
  'item.excluir': (doc, op) => {
    const alvo = acharAlvo(doc, op.alvo);
    const lista = listaDeItens(alvo, op.comentario);
    const i = lista.findIndex((x) => x.id === op.id);
    if (i < 0) return null;
    const [item] = lista.splice(i, 1);
    return { op: 'item.excluir', alvo: alvo.id, nome: alvo.nome, campos: { item: [item.t.slice(0, 200), null] } };
  },

  // foto num item do checklist (da tarefa ou de um comentário), num comentário ou solta na tarefa
  'foto.por': (doc, op, quem, agora) => {
    const alvo = acharAlvo(doc, op.alvo);
    let dono = alvo, campo = 'anexos';
    if (op.item) { dono = acharEm(listaDeItens(alvo, op.comentario), op.item, 'Esse item'); campo = 'fotos'; }
    else if (op.comentario) { dono = acharEm(alvo.comentarios, op.comentario, 'Esse comentário'); campo = 'fotos'; }
    const [foto] = arrumarFotos([op.k], quem, agora);
    if (!foto) throw new ErroProjeto('Imagem inválida.');
    const atuais = dono[campo] || (dono[campo] = []);
    if (atuais.some((f) => f.k === foto.k)) return null;
    if (atuais.length >= fotos.POR_LISTA) throw new ErroProjeto(`No máximo ${fotos.POR_LISTA} imagens aqui.`);
    atuais.push(foto);
    return { op: 'foto.por', alvo: alvo.id, nome: alvo.nome, campos: { foto: [null, foto.k] } };
  },

  // idas e voltas com o cliente ("Entregue cliente")
  'entrega.criar': (doc, op) => {
    const alvo = acharAlvo(doc, op.alvo);
    const id = exigirId(op.id, 'entrega');
    if (alvo.entregas.some((x) => x.id === id)) return null;
    if (alvo.entregas.length >= LIMITES.entregas) throw new ErroProjeto('Entregas demais nesta tarefa.');
    alvo.entregas.push({ id, de: data(op.de) || hoje(), ate: data(op.ate), ...(op.tipo === 'parado' ? { tipo: 'parado' } : {}) });
    return { op: 'entrega.criar', alvo: alvo.id, nome: alvo.nome };
  },
  'entrega.mudar': (doc, op) => {
    const alvo = acharAlvo(doc, op.alvo);
    const r = acharEm(alvo.entregas, op.id, 'Essa entrega');
    if (op.campos && op.campos.de !== undefined && !data(op.campos.de)) throw new ErroProjeto('Data de entrega inválida.');
    const mudou = aplicarCampos(r, op.campos, { de: data, ate: data });
    return Object.keys(mudou).length ? { op: 'entrega.mudar', alvo: alvo.id, nome: alvo.nome, campos: mudou } : null;
  },
  'entrega.excluir': (doc, op) => {
    const alvo = acharAlvo(doc, op.alvo);
    const r = alvo.entregas.find((x) => x.id === op.id);
    if (!r) return null;
    alvo.entregas = alvo.entregas.filter((x) => x !== r);
    return { op: 'entrega.excluir', alvo: alvo.id, nome: alvo.nome, campos: { entrega: [r.de, null] } };
  }
};

function aplicar(doc, operacoes, quem, agora) {
  const historico = [];
  operacoes.forEach((op, i) => {
    const fazer = op && Object.prototype.hasOwnProperty.call(OPERACOES, op.op) ? OPERACOES[op.op] : null;
    if (!fazer) throw new ErroProjeto(`Operação desconhecida: ${String(op && op.op).slice(0, 40)}. O servidor precisa ser atualizado?`, 400, { operacao: i });
    try {
      const l = fazer(doc, op, quem, agora);
      if (l) historico.push(l);
    } catch (e) { if (e instanceof ErroProjeto) e.extra = { ...e.extra, operacao: i }; throw e; }
  });
  return historico;
}

// um defeito no aviso nunca pode impedir a pessoa de salvar o que fez
const comAvisos = (fazer) => { try { return fazer(); } catch (e) { console.error('Aviso do sino não criado:', e.message); return null; } };
function mudar(caminhoEstado, conta, tokens, id, { operacoes, rev } = {}) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const doc = abrir(caminhoEstado, conta, quem, id);
  if (!Array.isArray(operacoes) || !operacoes.length) throw new ErroProjeto('Nada para mudar.');
  if (operacoes.length > LIMITES.operacoes) throw new ErroProjeto('Mudanças demais num pedido só.', 413);
  const fora = doc.pessoal ? operacoes.findIndex((o) => o && /^(projeto|etapa|base)\./.test(String(o.op))) : -1;
  if (fora >= 0) throw new ErroProjeto('Isso não existe nas tarefas sem projeto.', 400, { operacao: fora });
  const revAntes = doc.rev;
  const agora = new Date().toISOString(), faz = doc.modelo ? null : quemFaz(caminhoEstado, conta);
  const foto = comAvisos(() => avisos.antes(doc, operacoes, hoje(), faz));
  const historico = aplicar(doc, operacoes, quem, agora);
  if (historico.length) {
    if (foto) comAvisos(() => avisos.depois(doc, foto, quem.id, agora, hoje(), faz));
    doc.rev += 1;
    gravar(caminhoEstado, conta, doc);
    anotar(caminhoEstado, conta, doc.id, quem, historico.filter((l) => !l.silencioso)); // "li o aviso" muda o projeto, mas não é história
  }
  // quem estava em dia só recebe o número novo; quem estava atrasado recebe o projeto para não ficar com tela velha
  return String(rev) === String(revAntes) ? { rev: doc.rev } : { rev: doc.rev, projeto: paraTela(doc, quem) };
}

// Para o Google Agenda (lib/projetos-agenda.js), que trabalha sem ninguém com a tela aberta: ler um projeto e mudar uma tarefa dele.
const lerParaAgenda = (caminhoEstado, conta, id) => (idDeProjeto(id) ? lerArquivo(arquivo(caminhoEstado, conta, id)) : null);
function mudarPeloServidor(caminhoEstado, conta, id, tarefaId, campos, autor) {
  const doc = lerParaAgenda(caminhoEstado, conta, id);
  if (!doc) return false;
  const quem = { id: '', nome: autor, admin: false };
  const historico = aplicar(doc, [{ op: 'tarefa.mudar', id: tarefaId, campos }], quem, new Date().toISOString());
  if (!historico.length) return false;
  doc.rev += 1;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, id, quem, historico);
  return true;
}

// Projeto renomeado no programa: as tarefas dele acompanham, sem esperar um admin abrir.
function renomear(caminhoEstado, conta, id, nome) {
  const doc = lerParaAgenda(caminhoEstado, conta, id);
  if (!doc) return false;
  const quem = { id: '', nome: 'RENDERIA', admin: false };
  const historico = aplicar(doc, [{ op: 'projeto.mudar', campos: { nome: String(nome).slice(0, 120) } }], quem, new Date().toISOString());
  if (!historico.length) return false;
  doc.rev += 1;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, id, quem, historico);
  return true;
}

// O projeto nasce inteiro (a tela monta a partir do modelo). Repetir o mesmo pedido não cria dois.
function criar(caminhoEstado, conta, tokens, dados = {}) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  exigirAdmin(quem, 'criar um projeto');
  const id = dados.id ? String(dados.id) : novoId('pj');
  if (!idDeProjeto(id) || PESSOAL.test(id)) throw new ErroProjeto('Identificador de projeto inválido.');
  const modelo = MODELOS_DE_TELA.includes(id);
  const anterior = lerArquivo(arquivo(caminhoEstado, conta, id));
  if (anterior && !(modelo && dados.substituir === true)) return { id, jaExistia: true };
  // criar de novo por cima apagaria o excluído quando ele fosse excluído outra vez: o caminho é restaurar
  if (naLixeira(caminhoEstado, conta, id)) throw new ErroProjeto('As tarefas deste projeto foram excluídas. Restaure em vez de começar de novo.', 409, { naLixeira: true });
  const pasta = pastaDaConta(caminhoEstado, conta);
  if (!anterior && fs.existsSync(pasta) && fs.readdirSync(pasta).filter((n) => n.endsWith('.json') && !PESSOAL.test(n)).length >= LIMITES.projetos) throw new ErroProjeto(`Máximo de ${LIMITES.projetos} projetos.`);
  const nome = linha(120)(dados.nome);
  if (!nome) throw new ErroProjeto('Escreva o nome do projeto.');
  const agora = new Date().toISOString();
  const doc = {
    v: 1, id, rev: anterior ? anterior.rev + 1 : 1, ...(modelo ? { modelo: true } : {}), criadoPor: quem.id, criadoEm: agora, nome, inicio: data(dados.inicio) || hoje(), uteis: dados.uteis !== false,
    arq: dados.arq === true, int: dados.int === true, pessoas: soDaEquipe(pessoasOuNada(dados.pessoas) || [], quem), responsavel: '', etapas: [], tarefas: []
  };
  doc.responsavel = idValido(dados.responsavel) && quem.equipe.some((p) => p.id === dados.responsavel) ? dados.responsavel : quem.id;
  const lista = (x) => (Array.isArray(x) ? x : []);
  const etapas = lista(dados.etapas), tarefas = lista(dados.tarefas);
  if (etapas.length > LIMITES.etapas || tarefas.length > LIMITES.tarefas) throw new ErroProjeto('Projeto grande demais.', 413);
  aplicar(doc, etapas.map((e) => ({ op: 'etapa.criar', id: e && e.id, campos: e })), quem, agora);
  aplicar(doc, tarefas.map((t) => ({ op: 'tarefa.criar', id: t && t.id, campos: t, anexos: t && t.anexos, doModelo: true })), quem, agora);
  // ligações e checklists vêm dentro de cada item
  const extras = [];
  for (const x of [...etapas, ...tarefas]) {
    for (const i of lista(x.checklist)) extras.push({ op: 'item.criar', alvo: x.id, id: (i && i.id) || novoId('i'), t: i && i.t, marca: i && i.marca, fotos: i && i.fotos, orig: i && i.orig, doModelo: true });
  }
  for (const t of tarefas) for (const [pred, l] of Object.entries(t.ligacoes || {})) extras.push({ op: 'ligacao.por', alvo: t.id, pred, tipo: l && l.tipo, lag: l && l.lag });
  aplicar(doc, extras, quem, agora);
  [...doc.etapas, ...doc.tarefas].forEach((x) => { x.doModelo = true; });
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, id, quem, [{ op: 'projeto.criar', nome }]);
  return { id };
}

// Um projeto pronto que vem de outro lugar (lib/projetos-importar.js). Nunca por cima de tarefas que já existem.
const montarImportado = require('./projetos-importar')({
  ErroProjeto, LIMITES, DO_PROJETO, DA_ETAPA, DA_TAREFA, etapaVazia, tarefaVazia, aplicarCampos, arrumarFotos, idValido, exigirId, linha, texto, data, inteiro, depende
});
function importar(caminhoEstado, conta, tokens, id, pacote = {}) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  exigirAdmin(quem, 'trazer um projeto pronto');
  if (!idDeProjeto(id) || PESSOAL.test(id) || MODELOS_DE_TELA.includes(id)) throw new ErroProjeto('Identificador de projeto inválido.');
  if (naLixeira(caminhoEstado, conta, id)) throw new ErroProjeto('As tarefas deste projeto foram excluídas. Restaure, ou use outro projeto.', 409, { naLixeira: true });
  const anterior = lerArquivo(arquivo(caminhoEstado, conta, id));
  if (anterior && (anterior.etapas.length || anterior.tarefas.length)) throw new ErroProjeto('Este projeto já tem tarefas. Nada foi alterado.', 409, { jaTem: true });
  const pasta = pastaDaConta(caminhoEstado, conta);
  if (!anterior && fs.existsSync(pasta) && fs.readdirSync(pasta).filter((n) => n.endsWith('.json') && !PESSOAL.test(n)).length >= LIMITES.projetos) throw new ErroProjeto(`Máximo de ${LIMITES.projetos} projetos.`);
  const doc = montarImportado(id, pacote.nome, pacote, quem, new Date().toISOString());
  if (anterior) doc.rev = anterior.rev + 1;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, id, quem, [{ op: 'projeto.importar', nome: doc.nome }]);
  const soma = (f) => [...doc.etapas, ...doc.tarefas].reduce((s, x) => s + f(x), 0);
  return { id, conta: { etapas: doc.etapas.length, tarefas: doc.tarefas.length, comentarios: soma((x) => x.comentarios.length), itens: soma((x) => x.checklist.length), fotos: fotos.citadas(doc, quem.idConta, new Set()).size } };
}

// Excluir manda para a lixeira (nada é apagado); só o admin traz de volta.
const pastaDaLixeira = (caminhoEstado, conta) => path.join(pastaDaConta(caminhoEstado, conta), 'lixeira');
const naLixeira = (caminhoEstado, conta, id) => idDeProjeto(id) && fs.existsSync(path.join(pastaDaLixeira(caminhoEstado, conta), id + '.json'));
function moverProjeto(origem, destino, id) {
  fs.mkdirSync(destino, { recursive: true });
  for (const sufixo of ['.json', '.json.bak', '.historico.jsonl']) {
    const de = path.join(origem, id + sufixo);
    if (fs.existsSync(de)) fs.renameSync(de, path.join(destino, id + sufixo));
  }
}
function excluir(caminhoEstado, conta, tokens, id, confirmacao) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  const doc = abrir(caminhoEstado, conta, quem, id);
  exigirAdmin(quem, 'excluir um projeto');
  if (doc.modelo) throw new ErroProjeto('O modelo não pode ser excluído.');
  if (doc.pessoal) throw new ErroProjeto('Exclua as tarefas uma a uma.');
  if (String(confirmacao || '').trim() !== doc.nome) throw new ErroProjeto('Para excluir, escreva o nome do projeto exatamente.');
  anotar(caminhoEstado, conta, id, quem, [{ op: 'projeto.excluir', nome: doc.nome }]);
  moverProjeto(pastaDaConta(caminhoEstado, conta), pastaDaLixeira(caminhoEstado, conta), id);
}
function lixeira(caminhoEstado, conta, tokens) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  exigirAdmin(quem, 'ver os projetos excluídos');
  const pasta = pastaDaLixeira(caminhoEstado, conta);
  const nomes = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((n) => n.endsWith('.json')) : [];
  return nomes.map((n) => { try { return resumo(lerArquivo(path.join(pasta, n))); } catch (e) { return null; } }).filter(Boolean);
}
function restaurar(caminhoEstado, conta, tokens, id) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  exigirAdmin(quem, 'restaurar um projeto');
  if (!idDeProjeto(id) || !fs.existsSync(path.join(pastaDaLixeira(caminhoEstado, conta), id + '.json'))) throw new ErroProjeto('Projeto não encontrado.', 404);
  if (fs.existsSync(arquivo(caminhoEstado, conta, id))) throw new ErroProjeto('Já existe um projeto com este identificador.', 409);
  moverProjeto(pastaDaLixeira(caminhoEstado, conta), pastaDaConta(caminhoEstado, conta), id);
  anotar(caminhoEstado, conta, id, quem, [{ op: 'projeto.restaurar' }]);
}

function historico(caminhoEstado, conta, tokens, id, quantos = 300) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  abrir(caminhoEstado, conta, quem, id);
  exigirAdmin(quem, 'ver o histórico');
  const arq = arquivoDoHistorico(caminhoEstado, conta, id);
  if (!fs.existsSync(arq)) return [];
  return fs.readFileSync(arq, 'utf8').split('\n').filter(Boolean).slice(-quantos).reverse()
    .map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}

// Conta apagada por vencimento: somem os projetos dela.
function apagarConta(caminhoEstado, conta) {
  for (const arq of [...SINO.keys()]) if (arq.startsWith(pastaDaConta(caminhoEstado, conta) + path.sep)) SINO.delete(arq);
  fs.rmSync(pastaDaConta(caminhoEstado, conta), { recursive: true, force: true });
}

// Só os NOMES dos projetos do escritório (para escolher o projeto de um lançamento no Financeiro). Lê cada arquivo uma vez
// enquanto ele não muda; modelo, "Sem projeto" pessoal e ARQUIVADO ficam de fora (a lista não pode ficar enorme); ilegível é
// pulado. `arquivados` devolve os nomes dos arquivados, para o Financeiro tirar também os contratos com o mesmo nome.
const nomesGuardados = new Map(); // arquivo -> { m: data da mudança, nome }
function nomesDosProjetos(caminhoEstado, conta) {
  const pasta = pastaDaConta(caminhoEstado, conta);
  if (!fs.existsSync(pasta)) return [];
  const nomes = new Set(), foraNomes = new Set(), fora = arquivados.ids(caminhoEstado, conta);
  for (const n of fs.readdirSync(pasta).filter((x) => x.endsWith('.json'))) {
    const arq = path.join(pasta, n);
    try {
      const m = fs.statSync(arq).mtimeMs;
      let g = nomesGuardados.get(arq);
      if (!g || g.m !== m) {
        const doc = lerArquivo(arq);
        g = { m, id: doc ? doc.id : '', nome: doc && !doc.modelo && !doc.pessoal ? String(doc.nome || '').trim() : '' };
        if (nomesGuardados.size > 20000) nomesGuardados.clear();
        nomesGuardados.set(arq, g);
      }
      if (g.nome) (fora.has(g.id) ? foraNomes : nomes).add(g.nome);
    } catch (e) { /* ilegível: fica de fora da lista */ }
  }
  const lista = [...nomes];
  lista.arquivados = [...foraNomes].filter((x) => !nomes.has(x));
  return lista;
}

module.exports = { nomesDosProjetos, prazos, ErroProjeto, LIMITES, pastaDosProjetos, pastaDaConta, quemEsta, exigirAdmin, abrir, gravar, anotar, listar, ver, minhas, criarMinha, moverMinha, lerParaAgenda, mudarPeloServidor, renomear, sino, lerDoSino, criar, importar, mudar, excluir, lixeira, restaurar, historico, apagarConta };
