// lib/propostas.js -- PROPOSTAS do escritório (etapa 3 do Financeiro): os pedidos de orçamento (do formulário público ou
// digitados), a proposta como tarefa de um admin, e a FICHA que o cliente preenche para o contrato.
//
// Arquivo PRÓPRIO por escritório (financeiro/<conta>/propostas.json), separado do dinheiro de propósito: o que chega da
// internet nunca grava no arquivo dos contratos e lançamentos.
// Quem mexe: admin com a SENHA. Em "Minhas tarefas" e no sino (só o PIN) vai apenas o nome, o passo e o prazo: nunca valor,
// contato ou documento. Das páginas públicas só ENTRAM dados: elas recebem o nome do escritório e as opções das listas.
// CPF, RG e CNPJ ficam cifrados; a foto do documento fica numa pasta à parte do armazenamento.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');
const financeiro = require('./financeiro');
const cofre = require('./senha-reversivel');
const conferir = require('../public/formulario/conferir');

const LIMITES = {
  propostas: 5000, pedidosPorDia: 40, bytesPorDia: 200 * 1024 * 1024, arquivosDoPedido: 5, arquivosDaFicha: 3,
  arquivoBytes: 10 * 1024 * 1024, pessoas: 12, comentarios: 300, itens: 50, anexos: 20000, avisos: 300,
  diasDaFicha: 30, bytes: 12 * 1024 * 1024, historico: 2 * 1024 * 1024, opcoes: 30
};
const STATUS = ['fazer', 'analise', 'feita', 'agendada', 'standby', 'fechou', 'nao'];
const ABERTAS = ['fazer', 'analise', 'feita', 'agendada'];
const PASSOS = { fazer: 'Montar o orçamento', analise: 'Terminar o orçamento', feita: 'Marcar a apresentação', agendada: 'Apresentar e dizer se fechou' };

class ErroPropostas extends Error {
  constructor(mensagem, status = 400, extra = {}) { super(mensagem); this.status = status; this.extra = extra; }
}
const falha = (mensagem, status, extra) => { throw new ErroPropostas(mensagem, status, extra); };

const linha = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const dataValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t + 'T12:00:00Z')) && new Date(t + 'T12:00:00Z').toISOString().slice(0, 10) === t && t >= '1900-01-01' && t <= '2100-12-31';
const dataOuVazio = (v, oQue) => (!v ? '' : dataValida(String(v)) ? String(v) : falha(`Confira a data (${oQue}).`));
const reuniaoOuVazio = (v) => (!v ? '' : /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(v) && dataValida(v.slice(0, 10)) ? v : falha('Confira o dia e a hora da apresentação.'));
const valorOuZero = (v) => (v === undefined || v === null || v === '' || v === 0 ? 0 : Number.isInteger(v) && v > 0 && v <= 100000000000 ? v : falha('Confira o valor.'));
const metros = (v) => { const n = Math.round(Number(String(v === undefined || v === null ? '' : v).replace(',', '.')) * 100) / 100; return n > 0 && n < 100000 ? n : 0; };
const linkOuVazio = (v) => { const s = linha(v, 500); return !s ? '' : /^https?:\/\/[^\s]+$/i.test(s) ? s : falha('O link precisa começar com http:// ou https://'); };
const novoId = (p) => p + '_' + crypto.randomBytes(8).toString('hex');
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------- anexos ----------------
const TIPOS_DE_ANEXO = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
function tipoDoAnexo(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return null;
}
// duas pastas: os arquivos das propostas e, à parte, os documentos das fichas
const chaveValida = (idDaConta) => new RegExp(`^(propostas|fichas)/${idDaConta}/[a-f0-9]{32}\\.(jpg|png|webp|pdf)$`);
const novaChave = (onde, idDaConta, ext) => `${onde}/${idDaConta}/${crypto.randomBytes(16).toString('hex')}.${ext}`;
function conferirArquivos(arquivos, maximo, onde, idDaConta) {
  const lista = Array.isArray(arquivos) ? arquivos : [];
  if (lista.length > maximo) falha(`São no máximo ${maximo} arquivos.`);
  return lista.map((a) => {
    const ext = tipoDoAnexo(a.buffer);
    if (!ext) falha('Envie só fotos (JPG, PNG ou WebP) ou PDF.');
    if (a.buffer.length > LIMITES.arquivoBytes) falha('Cada arquivo pode ter até 10 MB.', 413);
    return { k: novaChave(onde, idDaConta, ext), nome: linha(a.nome, 80) || 'arquivo.' + ext, mime: TIPOS_DE_ANEXO[ext], bytes: a.buffer.length, buffer: a.buffer };
  });
}
const guardado = (a) => ({ k: a.k, nome: a.nome, mime: a.mime });

// ---------------- disco ----------------
const arquivoDe = (caminhoEstado, idDaConta) => path.join(financeiro.pasta(caminhoEstado), idDaConta, 'propostas.json');
const FORMULARIO = () => ({
  token: '', ligado: true, escritorio: '', texto: 'Conte um pouco do que você precisa. Em breve entramos em contato.',
  tipos: ['Arquitetura', 'Interiores', 'Arquitetura + Interiores', 'Comercial', 'Consultoria', 'Outro'],
  como: ['Indicação', 'Instagram', 'Google', 'Outro'], quem: '',
  campos: {} // o que o cliente vê e o que é obrigatório (conferir.js, situacaoDoCampo); vazio = o padrão
});
const vazio = () => ({ versao: 1, rev: 0, conta: '', formulario: FORMULARIO(), propostas: [], fichas: {}, anexos: [], avisos: [] });

// Arquivo ilegível NUNCA vira "nenhuma proposta": usa a cópia .bak ou para com erro.
function lerArquivo(arq) {
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(tentativa, 'utf8'));
      if (doc && Array.isArray(doc.propostas) && doc.fichas) return { ...vazio(), ...doc, formulario: { ...FORMULARIO(), ...doc.formulario } };
    } catch (e) { console.error('ARQUIVO DE PROPOSTAS ILEGÍVEL:', tentativa, e.message); }
  }
  if (fs.existsSync(arq) || fs.existsSync(arq + '.bak')) falha('As propostas estão ilegíveis no servidor. Nada foi alterado.', 500);
  return vazio();
}
const ler = (caminhoEstado, conta) => lerArquivo(arquivoDe(caminhoEstado, equipe.idConta(conta)));
function gravar(caminhoEstado, conta, doc) {
  const arq = arquivoDe(caminhoEstado, equipe.idConta(conta));
  doc.conta = String(conta);
  doc.rev += 1;
  doc.avisos = doc.avisos.slice(-LIMITES.avisos);
  const conteudo = JSON.stringify(doc);
  if (Buffer.byteLength(conteudo) > LIMITES.bytes) falha('As propostas ficaram grandes demais para salvar. Nada foi alterado.', 413);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  const fd = fs.openSync(temporario, 'w');
  try { fs.writeSync(fd, conteudo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(arq)) {
    try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ }
  }
  fs.renameSync(temporario, arq);
}
// no histórico vai só o que foi feito e em quê: nunca o conteúdo (há documento de cliente no meio)
function anotar(caminhoEstado, conta, quem, op, dados) {
  const arq = path.join(path.dirname(arquivoDe(caminhoEstado, equipe.idConta(conta))), 'propostas-historico.jsonl');
  const d = dados || {};
  try {
    fs.appendFileSync(arq, JSON.stringify({ em: new Date().toISOString(), p: quem.id, n: quem.nome, op, id: d.id || d.contrato || '', status: d.status || '' }) + '\n');
    if (fs.statSync(arq).size > LIMITES.historico) {
      const todas = fs.readFileSync(arq, 'utf8').split('\n').filter(Boolean);
      fs.writeFileSync(arq, todas.slice(Math.floor(todas.length / 2)).join('\n') + '\n');
    }
  } catch (e) { console.error('Histórico das propostas não gravado:', e.message); }
}

// ---------------- apoio ----------------
const admins = (quem) => quem.equipe.filter((p) => p.admin && p.ativo);
const exigirAdmin = (quem, id) => (admins(quem).some((p) => p.id === id) ? id : falha('A proposta só fica com quem é admin.'));
const propostaDe = (doc, id) => doc.propostas.find((p) => p.id === id) || falha('Proposta não encontrada.', 404);
function avisar(doc, para, dados) {
  if (!para.length) return;
  doc.avisos.push({ id: novoId('av'), para, lido: [], em: new Date().toISOString(), ...dados });
}
const lerAvisos = (doc, quem, filtro) => { for (const a of doc.avisos) if (a.para.includes(quem) && !a.lido.includes(quem) && filtro(a)) a.lido.push(quem); };
const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// quem foi chamado com @: o nome inteiro, ou só o primeiro quando não há outro admin com o mesmo
function marcados(quem, frase) {
  const t = semAcento(frase), lista = admins(quem);
  const primeiro = (p) => semAcento(p.nome).split(/\s+/)[0];
  return lista.filter((p) => {
    const nomes = [semAcento(p.nome), ...(lista.filter((o) => primeiro(o) === primeiro(p)).length === 1 ? [primeiro(p)] : [])];
    return nomes.some((n) => new RegExp('@' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])').test(t));
  }).map((p) => p.id);
}
function comentar(doc, p, quem, d) {
  const frase = texto(d.texto, 3000);
  const itens = (Array.isArray(d.itens) ? d.itens : []).map((i) => linha(i, 200)).filter(Boolean).slice(0, LIMITES.itens).map((t) => ({ t, feito: false }));
  const anexos = (Array.isArray(d.anexos) ? d.anexos : []).slice(0, LIMITES.arquivosDoPedido).map((a) => {
    const enviado = doc.anexos.find((x) => x.k === (a && a.k));
    if (!enviado || emUso(doc).has(enviado.k)) falha('Anexe o arquivo de novo.');
    return { k: enviado.k, nome: linha(a.nome, 80) || 'arquivo', mime: enviado.mime };
  });
  if (!frase && !itens.length && !anexos.length) falha('Escreva alguma coisa primeiro.');
  if (p.comentarios.length >= LIMITES.comentarios) falha('Comentários demais nesta proposta.');
  const quais = marcados(quem, frase);
  p.comentarios.push({ id: novoId('cm'), p: quem.id, n: quem.nome, em: new Date().toISOString(), texto: frase, itens, anexos, marcados: quais });
  const para = quais.filter((i) => i !== quem.id);
  avisar(doc, para, { tipo: 'marcou', pid: p.id, de: quem.nome, texto: `${p.nome}: ${frase.slice(0, 120)}` });
  return para;
}
const arquivosDaProposta = (p) => [...(p.anexos || []), ...p.comentarios.flatMap((c) => c.anexos || [])];
const arquivosDaFicha = (f) => (f.pessoas || []).flatMap((x) => x.docs || []);
const emUso = (doc) => new Set([...doc.propostas.flatMap(arquivosDaProposta), ...Object.values(doc.fichas).flatMap(arquivosDaFicha)].map((a) => a.k));
const todasAsChaves = (doc) => [...new Set([...emUso(doc), ...doc.anexos.map((a) => a.k)])];
function novaProposta(doc, dados, hoje, quemFica) {
  if (doc.propostas.length >= LIMITES.propostas) falha('Propostas demais guardadas.');
  const p = {
    id: novoId('pp'), nome: '', tipo: '', m2: 0, status: 'fazer', chegou: hoje, mudou: hoje, fone: '', email: '', end: '', niver: '', prof: '',
    como: '', quer: '', porque: '', invest: '', link: '', valor: 0, reuniao: '', obs: '', quem: quemFica, prazo: '', proj: '', contrato: '', fechouEm: '', acomp: 0,
    origem: 'manual', anexos: [], comentarios: [], ...dados
  };
  doc.propostas.push(p);
  return p;
}

// ---------------- a tela (admin com senha) ----------------
const contratoExiste = (caminhoEstado, conta, id) => financeiro.ler(caminhoEstado, conta).contratos.some((c) => c.id === id);
function fichaNaTela(f, caminhoEstado) {
  return {
    token: f.token, ate: f.ate, aberta: !!f.aberta,
    pessoas: f.pessoas.map(({ sigilo, ...p }) => {
      const aberto = sigilo ? cofre.decifrar(sigilo, caminhoEstado) : '';
      let s = {};
      try { s = aberto ? JSON.parse(aberto) : {}; } catch (e) { /* sem os documentos */ }
      return { ...p, rg: s.rg || '', cpf: s.cpf || '', cnpj: s.cnpj || '', semSigilo: !!sigilo && aberto === null };
    })
  };
}
function paraTela(doc, quem, hoje, caminhoEstado, extra) {
  return {
    propostas: doc.propostas,
    formulario: doc.formulario,
    fichas: Object.fromEntries(Object.entries(doc.fichas).map(([k, f]) => [k, fichaNaTela(f, caminhoEstado)])),
    avisos: doc.avisos.filter((a) => a.para.includes(quem.id) && !a.lido.includes(quem.id)).map((a) => ({ id: a.id, pid: a.pid || '', ct: a.ct || '' })),
    admins: admins(quem).map((p) => ({ id: p.id, nome: p.nome })),
    eu: quem.id, hoje, rev: doc.rev, ...extra
  };
}
function ver(caminhoEstado, conta, tokens, agora = Date.now()) {
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens);
  const doc = ler(caminhoEstado, conta);
  // o link do formulário nasce na primeira vez que alguém abre a tela
  if (!doc.formulario.token) { doc.formulario.token = novoToken(conta); gravar(caminhoEstado, conta, doc); }
  return paraTela(doc, quem, financeiro.hojeNoBrasil(agora), caminhoEstado);
}
const novoToken = (conta) => equipe.idConta(conta) + crypto.randomBytes(16).toString('hex');
const somarDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// campos que a tela pode mudar numa proposta, com o que cada um aceita
const CAMPOS = {
  nome: (v) => linha(v, 120) || falha('Dê um nome.'), fone: (v) => linha(v, 40), email: (v) => linha(v, 120), end: (v) => linha(v, 200),
  tipo: (v) => linha(v, 60), como: (v) => linha(v, 60), invest: (v) => linha(v, 200), prof: (v) => linha(v, 120), quer: (v) => texto(v, 3000), porque: (v) => texto(v, 3000), proj: (v) => linha(v, 80),
  m2: metros, valor: valorOuZero, acomp: valorOuZero, obs: (v) => texto(v, 1000), link: linkOuVazio, reuniao: reuniaoOuVazio,
  prazo: (v) => dataOuVazio(v, 'fazer até'), niver: (v) => dataOuVazio(v, 'aniversário'), chegou: (v) => dataOuVazio(v, 'chegada') || falha('Diga o dia em que chegou.'),
  fechouEm: (v) => dataOuVazio(v, 'fechamento')
};

const OPERACOES = {
  'prop.nova'(doc, d, quem, hoje) {
    const fica = d.quem ? exigirAdmin(quem, d.quem) : admins(quem).some((p) => p.id === doc.formulario.quem) ? doc.formulario.quem : quem.id;
    const p = novaProposta(doc, {
      nome: CAMPOS.nome(d.nome), fone: CAMPOS.fone(d.fone), email: CAMPOS.email(d.email), tipo: CAMPOS.tipo(d.tipo),
      end: CAMPOS.end(d.end), como: CAMPOS.como(d.como), m2: metros(d.m2), proj: CAMPOS.proj(d.proj), prof: CAMPOS.prof(d.prof), niver: CAMPOS.niver(d.niver),
      invest: CAMPOS.invest(d.invest), quer: CAMPOS.quer(d.quer), porque: CAMPOS.porque(d.porque), valor: valorOuZero(d.valor || 0), prazo: CAMPOS.prazo(d.prazo),
      chegou: dataOuVazio(d.chegou, 'chegada') || hoje
    }, hoje, fica);
    if (fica !== quem.id) avisar(doc, [fica], { tipo: 'passou', pid: p.id, de: quem.nome, texto: p.nome });
    return { proposta: p.id };
  },
  'prop.mudar'(doc, d, quem, hoje) {
    const p = propostaDe(doc, d.id);
    for (const [campo, limpar] of Object.entries(CAMPOS)) if (d[campo] !== undefined) p[campo] = limpar(d[campo]);
    if (d.status !== undefined) {
      if (!STATUS.includes(d.status)) falha('Situação desconhecida.');
      if (d.status !== p.status) {
        p.status = d.status;
        p.mudou = hoje;
        if (d.status === 'fechou' && !p.fechouEm) p.fechouEm = hoje;
        if (d.status !== 'fechou' && d.fechouEm === undefined) p.fechouEm = '';
      }
    }
    if (d.quem !== undefined && d.quem !== p.quem) {
      p.quem = exigirAdmin(quem, d.quem);
      if (p.quem !== quem.id) avisar(doc, [p.quem], { tipo: 'passou', pid: p.id, de: quem.nome, texto: p.nome });
    }
    return undefined;
  },
  // "Pronto: passar para..." : o orçamento fica feito e a proposta muda de mãos, com um recado
  'prop.passar'(doc, d, quem, hoje) {
    const p = propostaDe(doc, d.id);
    const para = exigirAdmin(quem, d.quem);
    if (!valorOuZero(d.valor)) falha('Diga o valor da proposta.');
    Object.assign(p, { status: 'feita', quem: para, mudou: hoje, prazo: '', valor: d.valor, link: linkOuVazio(d.link) });
    const avisados = comentar(doc, p, quem, { texto: d.recado });
    if (para !== quem.id && !avisados.includes(para)) avisar(doc, [para], { tipo: 'passou', pid: p.id, de: quem.nome, texto: p.nome });
    return undefined;
  },
  'prop.excluir'(doc, d) {
    const p = propostaDe(doc, d.id);
    const chaves = arquivosDaProposta(p).map((a) => a.k);
    doc.propostas = doc.propostas.filter((x) => x !== p);
    doc.avisos = doc.avisos.filter((a) => a.pid !== p.id);
    doc.anexos = doc.anexos.filter((a) => !chaves.includes(a.k));
    return { apagar: chaves };
  },
  'prop.comentar'(doc, d, quem) { return { avisados: comentar(doc, propostaDe(doc, d.id), quem, d) }; },
  'prop.marcar'(doc, d) {
    const c = propostaDe(doc, d.id).comentarios.find((x) => x.id === d.comentario) || falha('Comentário não encontrado.', 404);
    const item = c.itens[Number(d.i)] || falha('Item não encontrado.', 404);
    item.feito = d.feito === true;
  },
  'prop.tirarComentario'(doc, d, quem) {
    const p = propostaDe(doc, d.id);
    const c = p.comentarios.find((x) => x.id === d.comentario) || falha('Comentário não encontrado.', 404);
    if (c.p !== quem.id) falha('Só quem escreveu apaga o comentário.', 403);
    p.comentarios = p.comentarios.filter((x) => x !== c);
    const chaves = (c.anexos || []).map((a) => a.k);
    doc.anexos = doc.anexos.filter((a) => !chaves.includes(a.k));
    return { apagar: chaves };
  },
  // abriu a proposta, ou a ficha de um contrato: os avisos dela ficam lidos para esta pessoa
  'prop.lida'(doc, d, quem) { lerAvisos(doc, quem.id, (a) => (d.id && a.pid === d.id) || (d.contrato && a.ct === d.contrato)); },

  'form.salvar'(doc, d, quem) {
    const f = doc.formulario;
    const lista = (v, atual) => {
      if (v === undefined) return atual;
      const l = [...new Set((Array.isArray(v) ? v : []).map((x) => linha(x, 60)).filter(Boolean))].slice(0, LIMITES.opcoes);
      return l.length ? l : falha('Deixe pelo menos uma opção em cada lista.');
    };
    if (d.escritorio !== undefined) f.escritorio = linha(d.escritorio, 80);
    if (d.texto !== undefined) f.texto = texto(d.texto, 600);
    f.tipos = lista(d.tipos, f.tipos);
    f.como = lista(d.como, f.como);
    if (d.campos !== undefined) {
      const novo = {};
      for (const c of [...conferir.PEDIDO, conferir.ARQUIVOS]) if (c.n !== 'nome' && d.campos && tem(d.campos, c.n) && ['nao', 'sim', 'ob'].includes(d.campos[c.n])) novo[c.n] = d.campos[c.n];
      const lidos = conferir.camposDoPedido(novo);
      if (!lidos.some((c) => ['fone', 'email'].includes(c.n) && c.ob)) falha('Deixe o telefone ou o e-mail obrigatório: sem um deles você não consegue responder.');
      f.campos = novo;
    }
    if (d.ligado !== undefined) f.ligado = d.ligado === true;
    if (d.quem !== undefined) f.quem = d.quem ? exigirAdmin(quem, d.quem) : '';
  },
  'form.novoLink'(doc, d, quem, hoje, ctx) { doc.formulario.token = novoToken(ctx.conta); },

  // o link da ficha é de UM contrato: vale 30 dias e pode ser encerrado. `novo` troca o link (o antigo para de abrir)
  'ficha.abrir'(doc, d, quem, hoje, ctx) {
    if (!contratoExiste(ctx.caminhoEstado, ctx.conta, d.contrato)) falha('Contrato não encontrado.', 404);
    abrirFicha(doc, ctx.conta, d.contrato, hoje, d.novo === true);
  },
  'ficha.encerrar'(doc, d) { fichaDe(doc, d.contrato).aberta = false; },
  'ficha.corrigir'(doc, d, quem, hoje, ctx) {
    // sem ficha do cliente (contrato feito à mão): o escritório digita os dados na hora de conferir o contrato
    if (!d.pessoa) {
      if (!contratoExiste(ctx.caminhoEstado, ctx.conta, d.contrato)) falha('Contrato não encontrado.', 404);
      if (!tem(doc.fichas, String(d.contrato))) { abrirFicha(doc, ctx.conta, d.contrato, hoje, false); doc.fichas[d.contrato].aberta = false; }
      if (doc.fichas[d.contrato].pessoas.length) falha('Este contrato já tem cadastro: abra de novo.', 409);
    }
    const f = fichaDe(doc, d.contrato);
    const nova = { id: novoId('pe'), docs: [], em: new Date().toISOString() };
    const p = d.pessoa ? f.pessoas.find((x) => x.id === d.pessoa) || falha('Pessoa não encontrada.', 404) : nova;
    const dados = {};
    for (const c of conferir.FICHA) dados[c.n] = c.texto ? texto(d[c.n], c.max) : linha(d[c.n], c.max);
    // ao corrigir, o escritório pode deixar campo em branco; o que está escrito continua tendo de estar certo
    for (const c of conferir.FICHA) {
      if (!dados[c.n]) continue;
      const erro = conferir.conferirCampo(c, dados[c.n], { hoje, listas: { papeis: conferir.PAPEIS } });
      if (erro) falha(`${c.t}: ${erro}`);
    }
    if (!dados.nome || !dados.papel) falha('O nome e o tipo de cadastro são obrigatórios.');
    // documentos que o servidor não conseguiu ler não são apagados por uma correção em branco
    const ilegivel = p.sigilo && cofre.decifrar(p.sigilo, ctx.caminhoEstado) === null;
    Object.assign(p, {
      papel: dados.papel, nome: dados.nome, nasc: dados.nasc, fone: dados.fone, email: dados.email, end: dados.end, cep: dados.cep, obra: dados.obra, alim: dados.alim,
      ...(ilegivel && !dados.rg && !dados.cpf && !dados.cnpj ? {} : { sigilo: sigiloDe(dados, ctx.caminhoEstado) })
    });
    if (!d.pessoa) f.pessoas.push(p);
  },
  'ficha.apagarPessoa'(doc, d) {
    const f = fichaDe(doc, d.contrato);
    const p = f.pessoas.find((x) => x.id === d.pessoa) || falha('Pessoa não encontrada.', 404);
    f.pessoas = f.pessoas.filter((x) => x !== p);
    return { apagar: (p.docs || []).map((a) => a.k) };
  }
};
const fichaDe = (doc, contrato) => (tem(doc.fichas, String(contrato)) ? doc.fichas[contrato] : falha('Ficha não encontrada.', 404));
function abrirFicha(doc, conta, contrato, hoje, novoLink) {
  const f = tem(doc.fichas, contrato) ? doc.fichas[contrato] : { token: '', pessoas: [] };
  if (!f.token || novoLink) f.token = novoToken(conta);
  f.ate = somarDias(hoje, LIMITES.diasDaFicha);
  f.aberta = true;
  doc.fichas[contrato] = f;
}
function sigiloDe(dados, caminhoEstado) {
  const s = { rg: dados.rg || '', cpf: dados.cpf || '', cnpj: dados.cnpj || '' };
  return Object.values(s).some(Boolean) ? cofre.cifrar(JSON.stringify(s), caminhoEstado) : '';
}

// "Fechou": primeiro o contrato nasce no Financeiro (que confere tudo); só então a proposta é marcada.
function fechar(caminhoEstado, conta, tokens, d, agora) {
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens);
  const hoje = financeiro.hojeNoBrasil(agora);
  const antes = propostaDe(ler(caminhoEstado, conta), d.id);
  if (antes.contrato && contratoExiste(caminhoEstado, conta, antes.contrato)) falha('Esta proposta já virou contrato.', 409);
  const fechouEm = dataOuVazio(d.fechouEm, 'fechamento') || hoje;
  if (fechouEm > hoje) falha('O fechamento não pode ser no futuro.');
  const acomp = valorOuZero(d.acomp);
  const feito = financeiro.mudar(caminhoEstado, conta, tokens, { op: 'contrato.criar', dados: d.contrato }, agora);
  const doc = ler(caminhoEstado, conta);
  const p = propostaDe(doc, d.id);
  const c = feito.dados.contratos.find((x) => x.id === feito.contrato);
  Object.assign(p, { status: 'fechou', mudou: hoje, fechouEm, acomp, contrato: c.id, proj: c.proj, valor: c.valor, m2: metros(d.m2) || p.m2 });
  abrirFicha(doc, conta, c.id, hoje, false);
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, quem, 'prop.fechar', d);
  return paraTela(doc, quem, hoje, caminhoEstado, { contrato: c.id });
}

// Uma operação: vale inteira ou não vale (o erro sai antes de gravar).
function mudar(caminhoEstado, conta, tokens, { op, dados } = {}, agora = Date.now()) {
  const d = dados && typeof dados === 'object' ? dados : {};
  if (op === 'prop.fechar') return fechar(caminhoEstado, conta, tokens, d, agora);
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens);
  if (!tem(OPERACOES, op)) falha('Operação desconhecida.');
  const doc = ler(caminhoEstado, conta);
  const hoje = financeiro.hojeNoBrasil(agora);
  const feito = OPERACOES[op](doc, d, quem, hoje, { caminhoEstado, conta });
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, quem, op, d);
  return paraTela(doc, quem, hoje, caminhoEstado, feito);
}

// Contrato excluído: a ficha dele vai junto, com os documentos (LGPD). A proposta volta a ficar sem contrato.
function esquecerContrato(caminhoEstado, conta, contrato) {
  const doc = ler(caminhoEstado, conta);
  const f = tem(doc.fichas, String(contrato)) ? doc.fichas[contrato] : null;
  const usada = doc.propostas.filter((p) => p.contrato === contrato);
  if (!f && !usada.length) return [];
  for (const p of usada) p.contrato = '';
  if (f) delete doc.fichas[contrato];
  doc.avisos = doc.avisos.filter((a) => a.ct !== contrato);
  gravar(caminhoEstado, conta, doc);
  return f ? arquivosDaFicha(f).map((a) => a.k) : [];
}

// ---------------- "Minhas tarefas" e o sino: só admin, sem valor, contato ou documento ----------------
function paraQuemPede(caminhoEstado, conta, tokens) {
  const quem = financeiro.quemDaEquipe(caminhoEstado, conta, tokens);
  if (!quem.perfilAdmin) return { propostas: [], avisos: [] };
  const doc = ler(caminhoEstado, conta);
  const propostas = doc.propostas.filter((p) => p.quem === quem.id && ABERTAS.includes(p.status))
    .sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999') || a.chegou.localeCompare(b.chegou))
    .map((p) => ({ id: p.id, nome: p.nome, passo: PASSOS[p.status], status: p.status, prazo: p.prazo, reuniao: p.reuniao, chegou: p.chegou }));
  const avisos = doc.avisos.filter((a) => a.para.includes(quem.id) && !a.lido.includes(quem.id))
    .map((a) => ({ id: 'pp|' + a.id, tipo: 'prop-' + a.tipo, nome: a.de || '', texto: a.texto, pid: a.pid || '', ct: a.ct || '', quando: a.em })).reverse();
  return { propostas, avisos };
}

// ---------------- o lado público: só entra ----------------
// acha o escritório pelo link; devolve null se o link não vale
function acharPorToken(caminhoEstado, token, tipo, agora = Date.now()) {
  if (!/^[a-f0-9]{56}$/.test(String(token))) return null;
  const idDaConta = token.slice(0, 24);
  if (!fs.existsSync(arquivoDe(caminhoEstado, idDaConta))) return null;
  const doc = lerArquivo(arquivoDe(caminhoEstado, idDaConta));
  if (!doc.conta || equipe.idConta(doc.conta) !== idDaConta) return null;
  const igual = (a) => !!a && a.length === token.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(token));
  if (tipo === 'pedido') return igual(doc.formulario.token) && doc.formulario.ligado ? { conta: doc.conta, doc } : null;
  const contrato = Object.keys(doc.fichas).find((k) => igual(doc.fichas[k].token));
  if (!contrato) return null;
  const f = doc.fichas[contrato];
  if (!f.aberta || financeiro.hojeNoBrasil(agora) > f.ate || !contratoExiste(caminhoEstado, doc.conta, contrato)) return null;
  return { conta: doc.conta, doc, contrato };
}
// o que a página pública recebe: nada do que já foi enviado
const capaDoPedido = (doc) => ({ escritorio: doc.formulario.escritorio, texto: doc.formulario.texto, tipos: doc.formulario.tipos, como: doc.formulario.como, campos: doc.formulario.campos });
// O 2º cadastro completa o 1º: do pedido que virou este contrato, o que o cliente já respondeu não é perguntado de novo. A página
// recebe só QUAIS campos já temos (nunca o valor); o servidor preenche ao receber. Vale para o primeiro "Cliente em contrato".
const DO_PEDIDO = { nome: 'nome', fone: 'fone', email: 'email', obra: 'end', nasc: 'niver' };
function doPrimeiroCadastro(doc, contrato, hoje) {
  const p = doc.propostas.find((x) => x.contrato === contrato);
  if (!p || doc.fichas[contrato].pessoas.some((x) => x.papel === conferir.PAPEIS[0])) return {};
  const ja = {};
  for (const [daFicha, doPedido] of Object.entries(DO_PEDIDO)) {
    const v = String(p[doPedido] || '').trim(), c = conferir.FICHA.find((x) => x.n === daFicha);
    if (v && !conferir.conferirCampo(c, v, { hoje, listas: { papeis: conferir.PAPEIS } })) ja[daFicha] = v;
  }
  return ja;
}
const capaDaFicha = (doc, contrato, agora = Date.now()) => ({ escritorio: doc.formulario.escritorio, papeis: conferir.PAPEIS, enviados: doc.fichas[contrato].pessoas.length,
  jaTemos: Object.keys(doPrimeiroCadastro(doc, contrato, financeiro.hojeNoBrasil(agora))) });

function limparCampos(campos, corpo) {
  const d = {};
  for (const c of campos) d[c.n] = c.texto ? texto(corpo[c.n], c.max + 1) : linha(corpo[c.n], c.max + 1);
  return d;
}
function cotaDoDia(doc, hoje, novos) {
  const deHoje = doc.anexos.filter((a) => a.dia === hoje && a.fora);
  if (deHoje.reduce((s, a) => s + (a.bytes || 0), 0) + novos.reduce((s, a) => s + a.bytes, 0) > LIMITES.bytesPorDia) falha('Não conseguimos receber mais arquivos hoje. Envie sem anexo ou tente amanhã.', 429);
}
// 1º passo: confere tudo (antes de guardar qualquer arquivo)
function prepararPedido(caminhoEstado, achado, corpo, arquivos, agora = Date.now()) {
  const { conta, doc } = achado, hoje = financeiro.hojeNoBrasil(agora);
  const d = limparCampos(conferir.PEDIDO, corpo);
  const erros = conferir.conferir(conferir.camposDoPedido(doc.formulario.campos), d, { hoje, listas: doc.formulario });
  if (conferir.situacaoDoCampo(conferir.ARQUIVOS, doc.formulario.campos) === 'ob' && !(arquivos || []).length) erros.arquivos = 'Envie pelo menos um arquivo.';
  if (Object.keys(erros).length) falha('Confira os campos marcados.', 400, { erros });
  if (doc.propostas.filter((p) => p.origem === 'formulario' && p.chegou === hoje).length >= LIMITES.pedidosPorDia || doc.propostas.length >= LIMITES.propostas) {
    falha('Não conseguimos receber o pedido agora. Fale com o escritório por telefone.', 429);
  }
  const novos = conferirArquivos(arquivos, LIMITES.arquivosDoPedido, 'propostas', equipe.idConta(conta));
  cotaDoDia(doc, hoje, novos);
  return { dados: d, arquivos: novos };
}
// 2º passo, depois de os arquivos estarem guardados: relê e grava (entre um passo e outro pode ter chegado outra coisa)
function gravarPedido(caminhoEstado, conta, preparado, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta), hoje = financeiro.hojeNoBrasil(agora);
  const equipeDaConta = equipe.ler(caminhoEstado, conta).pessoas.filter((p) => p.admin && p.ativo);
  const fica = equipeDaConta.some((p) => p.id === doc.formulario.quem) ? doc.formulario.quem : (equipeDaConta[0] || {}).id || '';
  const d = preparado.dados;
  for (const a of preparado.arquivos) doc.anexos.push({ k: a.k, p: '', mime: a.mime, bytes: a.bytes, dia: hoje, fora: true, em: agora });
  const p = novaProposta(doc, {
    origem: 'formulario', nome: d.nome, email: d.email.toLowerCase(), fone: d.fone, niver: d.niver, prof: d.prof, tipo: d.tipo, como: d.como,
    end: d.end, m2: metros(d.m2), invest: d.invest, quer: d.quer, porque: d.porque, anexos: preparado.arquivos.map(guardado)
  }, hoje, fica);
  avisar(doc, equipeDaConta.map((x) => x.id), { tipo: 'pedido', pid: p.id, texto: p.nome + ((t) => (t ? ` (${t})` : ''))([p.tipo, p.m2 ? `${String(p.m2).replace('.', ',')} m²` : ''].filter(Boolean).join(', ')) });
  gravar(caminhoEstado, conta, doc);
}
function prepararFicha(caminhoEstado, achado, corpo, arquivos, agora = Date.now()) {
  const { conta, doc, contrato } = achado, hoje = financeiro.hojeNoBrasil(agora);
  const d = limparCampos(conferir.FICHA, corpo);
  if (d.papel === conferir.PAPEIS[0]) for (const [k, v] of Object.entries(doPrimeiroCadastro(doc, contrato, hoje))) if (!d[k]) d[k] = v;
  const erros = conferir.conferir(conferir.FICHA, d, { hoje, listas: { papeis: conferir.PAPEIS } });
  if (Object.keys(erros).length) falha('Confira os campos marcados.', 400, { erros });
  if (doc.fichas[contrato].pessoas.length >= LIMITES.pessoas) falha('Já recebemos o máximo de cadastros por este link. Fale com o escritório.', 429);
  const novos = conferirArquivos(arquivos, LIMITES.arquivosDaFicha, 'fichas', equipe.idConta(conta));
  cotaDoDia(doc, hoje, novos);
  return { dados: d, arquivos: novos };
}
function gravarFicha(caminhoEstado, achado, preparado, agora = Date.now()) {
  const { conta, contrato } = achado, hoje = financeiro.hojeNoBrasil(agora);
  const doc = ler(caminhoEstado, conta);
  const f = fichaDe(doc, contrato);
  if (!f.aberta || f.pessoas.length >= LIMITES.pessoas) falha('Este link não vale mais.', 404);
  const d = preparado.dados;
  for (const a of preparado.arquivos) doc.anexos.push({ k: a.k, p: '', mime: a.mime, bytes: a.bytes, dia: hoje, fora: true, em: agora });
  f.pessoas.push({
    id: novoId('pf'), papel: d.papel, nome: d.nome, sigilo: sigiloDe(d, caminhoEstado), nasc: d.nasc, fone: d.fone, email: d.email.toLowerCase(),
    end: d.end, cep: d.cep, obra: d.obra, alim: d.alim, docs: preparado.arquivos.map(guardado), em: new Date(agora).toISOString()
  });
  const c = financeiro.ler(caminhoEstado, conta).contratos.find((x) => x.id === contrato);
  const todos = equipe.ler(caminhoEstado, conta).pessoas.filter((p) => p.admin && p.ativo).map((p) => p.id);
  avisar(doc, todos, { tipo: 'ficha', ct: contrato, texto: `${d.nome} (${c ? c.proj : 'contrato'})` });
  gravar(caminhoEstado, conta, doc);
}

// ---------------- anexos de comentário (enviados pelo programa) ----------------
function prepararAnexo(caminhoEstado, conta, tokens, buffer) {
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens);
  const [a] = conferirArquivos([{ buffer }], 1, 'propostas', equipe.idConta(conta));
  if (!a || !buffer) falha('Envie uma foto (JPG, PNG ou WebP) ou um PDF.');
  if (ler(caminhoEstado, conta).anexos.length >= LIMITES.anexos) falha('Anexos demais.');
  return { quem, chave: a.k, mime: a.mime, bytes: a.bytes };
}
function registrarAnexo(caminhoEstado, conta, preparado, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const usados = emUso(doc);
  const sobras = doc.anexos.filter((a) => !usados.has(a.k) && agora - a.em > 24 * 60 * 60 * 1000).map((a) => a.k);
  doc.anexos = [...doc.anexos.filter((a) => !sobras.includes(a.k)), { k: preparado.chave, p: preparado.quem.id, mime: preparado.mime, bytes: preparado.bytes, em: agora }];
  gravar(caminhoEstado, conta, doc);
  return sobras;
}

// para o espaço em GB e para apagar com a conta. Arquivo ilegível não pode travar o resto da conta.
function chavesDaConta(caminhoEstado, conta) {
  try {
    const re = chaveValida(equipe.idConta(conta));
    return todasAsChaves(ler(caminhoEstado, conta)).filter((k) => re.test(k));
  } catch (e) { console.error('Propostas, lista de anexos:', e.message); return []; }
}
const chaveDaConta = (conta) => chaveValida(equipe.idConta(conta));

// A apresentação marcada vai para o Google Agenda do escritório (server.js fala com o Google; aqui só se lê e se anota)
function paraAgenda(caminhoEstado, conta, tokens, id) {
  financeiro.quemEsta(caminhoEstado, conta, tokens);
  const p = propostaDe(ler(caminhoEstado, conta), id);
  if (!p.reuniao) falha('Marque o dia e a hora da apresentação primeiro.');
  return { id: p.id, titulo: `Apresentação - ${p.proj || p.nome}`, dia: p.reuniao.slice(0, 10), de: p.reuniao.slice(11), quando: p.reuniao, anterior: p.agenda || null };
}
function anotarAgenda(caminhoEstado, conta, tokens, id, agenda, agora = Date.now()) {
  const quem = financeiro.quemEsta(caminhoEstado, conta, tokens);
  const doc = ler(caminhoEstado, conta);
  propostaDe(doc, id).agenda = agenda;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, quem, 'prop.agenda', { id });
  return paraTela(doc, quem, financeiro.hojeNoBrasil(agora), caminhoEstado);
}

module.exports = {
  ErroPropostas, paraAgenda, anotarAgenda, LIMITES, STATUS, ler, gravar, ver, mudar, esquecerContrato, paraQuemPede, acharPorToken, capaDoPedido, capaDaFicha,
  prepararPedido, gravarPedido, prepararFicha, gravarFicha, prepararAnexo, registrarAnexo, chavesDaConta, chaveDaConta
};
