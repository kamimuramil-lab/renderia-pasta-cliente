// lib/financeiro.js -- o FINANCEIRO do escritório (dez/2026): contratos com parcelas, comissões e o que pagar a cada pessoa,
// lançamentos (o que entra e sai), contas, fixos, RT e reembolsos.
//
// Um arquivo POR escritório (financeiro/<conta>/dados.json) e o histórico ao lado; fora do dados-galerias.json.
// SÓ ADMIN, e só com a SENHA de admin digitada (o PIN não basta: ali estão os valores de todo mundo). A única exceção é quem
// PEDE reembolso (`pedir`): qualquer pessoa da equipe, que só enxerga os pedidos dela.
// Ninguém grava o arquivo inteiro: a tela manda UMA operação; o servidor confere, aplica e devolve como ficou.
// As contas são de public/financeiro/calculo.js, o mesmo que a tela usa. Valores em centavos.
// O RENDERIA não movimenta dinheiro: só mostra o que pagar e anota o que a pessoa disser que pagou.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const equipe = require('./equipe');
const calculo = require('../public/financeiro/calculo');

const LIMITES = { contratos: 3000, parcelas: 120, itens: 20, regras: 20, time: 30, pagamentos: 20000, contas: 20, lancamentos: 30000, semPrevisao: 1000, baixa: 200, fixos: 300, reembolsos: 20000, notas: 100, anexos: 30000, anexoBytes: 10 * 1024 * 1024, bytes: 12 * 1024 * 1024, historico: 2 * 1024 * 1024, valor: 100000000000 };

class ErroFinanceiro extends Error {
  constructor(mensagem, status = 400, extra = {}) { super(mensagem); this.status = status; this.extra = extra; }
}
const falha = (mensagem, status, extra) => { throw new ErroFinanceiro(mensagem, status, extra); };

// ---------------- campos ----------------
const linha = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const dataValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t + 'T12:00:00Z')) && new Date(t + 'T12:00:00Z').toISOString().slice(0, 10) === t && t >= '2000-01-01' && t <= '2100-12-31';
const exigirData = (v, oQue) => (dataValida(String(v || '')) ? String(v) : falha(`Confira a data (${oQue}).`));
const exigirValor = (v, oQue) => (Number.isInteger(v) && v > 0 && v <= LIMITES.valor ? v : falha(`Confira o valor (${oQue}).`));
const exigirPct = (v) => { const n = Math.round(Number(v) * 100) / 100; return n > 0 && n <= 100 ? n : falha('A porcentagem vai de 0,01 a 100.'); };
const novoId = (prefixo) => prefixo + '_' + crypto.randomBytes(8).toString('hex');
const hojeNoBrasil = (agora = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(agora));

const texto = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const saldoValido = (v) => (Number.isInteger(v) && Math.abs(v) <= LIMITES.valor ? v : falha('Confira o saldo.'));
const percentual = (v) => { const n = Math.round(Number(v) * 100) / 100; return n >= 0 && n <= 100 ? n : falha('A porcentagem vai de 0 a 100.'); };
const PIX = {
  CNPJ: (v) => v.replace(/[^0-9a-z]/gi, '').length === 14,
  CPF: (v) => v.replace(/\D/g, '').length === 11,
  'E-mail': (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  Telefone: (v) => { const d = v.replace(/\D/g, ''); return d.length >= 10 && d.length <= 13; },
  'Chave aleatória': (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
};

// ---------------- anexos (notinhas e comprovantes) ----------------
// Ficam numa pasta do armazenamento que é só da conta; o documento guarda só a chave e quem enviou.
const TIPOS_DE_ANEXO = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
const chaveDoAnexo = (conta) => new RegExp(`^financeiro/${equipe.idConta(conta)}/[a-f0-9]{32}\\.(jpg|png|webp|pdf)$`);
const novaChaveDeAnexo = (conta, extensao) => `financeiro/${equipe.idConta(conta)}/${crypto.randomBytes(16).toString('hex')}.${extensao}`;
function tipoDoAnexo(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return null;
}
const anexosEmUso = (doc) => new Set([...doc.lancamentos.map((a) => a.anexo), ...doc.semPrevisao.map((a) => a.anexo), ...doc.pagamentos.map((x) => x.anexo), ...doc.reembolsos.map((r) => r.anexo), ...doc.contratos.map((c) => c.assinado && c.assinado.k)].filter(Boolean));
// o anexo citado tem de ter sido enviado por esta conta (e, para quem não é admin, pela própria pessoa) e não estar em uso
function exigirAnexo(doc, k, quem) {
  const enviado = doc.anexos.find((a) => a.k === k);
  if (!enviado || (!quem.admin && enviado.p !== quem.id) || anexosEmUso(doc).has(k)) falha('Anexe a notinha ou o comprovante de novo.');
  return k;
}
const esquecerAnexo = (doc, k) => { if (!k) return []; doc.anexos = doc.anexos.filter((a) => a.k !== k); return [k]; };

// ---------------- disco ----------------
const pasta = (caminhoEstado) => path.join(path.dirname(caminhoEstado), 'financeiro');
const pastaDaConta = (caminhoEstado, conta) => path.join(pasta(caminhoEstado), equipe.idConta(conta));
const arquivo = (caminhoEstado, conta) => path.join(pastaDaConta(caminhoEstado, conta), 'dados.json');
// campo novo entra aqui: o arquivo gravado por uma versão anterior abre igual
const vazio = () => ({ versao: 1, rev: 0, regras: [], pessoas: {}, contratos: [], pagos: {}, pagamentos: [], contas: [], lancamentos: [], semPrevisao: [], fixos: [], fixosPagos: {}, reembolsos: [], notas: {}, anexos: [], rt: { liga: false, pct: 0 }, modeloContrato: null, rtConferir: { quem: '', feitas: {} } });

// Arquivo ilegível NUNCA vira "financeiro vazio": usa a cópia .bak ou para com erro.
function ler(caminhoEstado, conta) {
  const arq = arquivo(caminhoEstado, conta);
  for (const tentativa of [arq, arq + '.bak']) {
    if (!fs.existsSync(tentativa)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(tentativa, 'utf8'));
      if (doc && Array.isArray(doc.contratos) && doc.pagos) return { ...vazio(), ...doc };
    } catch (e) { console.error('ARQUIVO DO FINANCEIRO ILEGÍVEL:', tentativa, e.message); }
  }
  if (fs.existsSync(arq) || fs.existsSync(arq + '.bak')) falha('O financeiro está ilegível no servidor. Nada foi alterado.', 500);
  return vazio();
}
function gravar(caminhoEstado, conta, doc) {
  const arq = arquivo(caminhoEstado, conta);
  const conteudo = JSON.stringify(doc);
  if (Buffer.byteLength(conteudo) > LIMITES.bytes) falha('O financeiro ficou grande demais para salvar. Nada foi alterado.', 413);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const temporario = `${arq}.tmp-${process.pid}`;
  const fd = fs.openSync(temporario, 'w');
  try { fs.writeSync(fd, conteudo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(arq)) {
    try { JSON.parse(fs.readFileSync(arq, 'utf8')); fs.copyFileSync(arq, arq + '.bak'); } catch (e) { /* mantém o .bak bom */ }
  }
  fs.renameSync(temporario, arq);
}
function anotar(caminhoEstado, conta, quem, op, dados) {
  const arq = path.join(pastaDaConta(caminhoEstado, conta), 'historico.jsonl');
  try {
    // o texto do contrato é grande e pessoal: o histórico guarda só que mudou
    const resumo = dados && dados.texto !== undefined ? { ...dados, texto: '(texto)' } : dados;
    fs.appendFileSync(arq, JSON.stringify({ em: new Date().toISOString(), p: quem.id, n: quem.nome, op, dados: resumo }) + '\n');
    if (fs.statSync(arq).size > LIMITES.historico) { // fica a metade mais nova
      const todas = fs.readFileSync(arq, 'utf8').split('\n').filter(Boolean);
      fs.writeFileSync(arq, todas.slice(Math.floor(todas.length / 2)).join('\n') + '\n');
    }
  } catch (e) { console.error('Histórico do financeiro não gravado:', e.message); }
}

// ---------------- RT para conferir ----------------
// Item de orçamento marcado "fechado" (com a hora, `fechadoEm`: os fechados antes disso não entram) chega aqui para alguém
// ligar na empresa e dizer se tem RT. A resposta fica em `doc.rtConferir.feitas` ("projetoId|itemId"). Nada do orçamento muda.
const CHAVE_RT = /^[A-Za-z0-9_-]{1,80}\|[A-Za-z0-9_-]{1,40}$/;
const rtConferir = (doc) => ({ quem: '', feitas: {}, ...(doc.rtConferir || {}) });
function rtsParaConferir(doc, quem) {
  let estado;
  try { estado = require('./galeria').lerEstado(quem.caminhoEstado); } catch (e) { console.error('RT para conferir:', e.message); return []; }
  const feitas = rtConferir(doc).feitas, l = [];
  for (const g of estado.galerias || []) {
    if (g.licencaUsuario !== quem.conta || !g.orcamentos || !Array.isArray(g.orcamentos.itens)) continue;
    for (const i of g.orcamentos.itens) {
      const chave = g.projetoId + '|' + i.id;
      if (i.status !== 'fechado' || !i.fechadoEm || feitas[chave]) continue;
      l.push({ chave, proj: String(g.nomeProjeto || g.projetoId), item: i.item || '', empresa: i.empresa || '', representante: i.representante || '', telefone: i.telefone || '', valor: typeof i.valor === 'number' ? Math.round(i.valor * 100) : null, fechadoEm: i.fechadoEm });
    }
  }
  return l.sort((a, b) => a.fechadoEm.localeCompare(b.fechadoEm));
}
// quem recebe o aviso no sino: a pessoa escolhida em Ajustes, ou, sem escolha, todo admin
const confereRt = (doc, quem) => { const q = rtConferir(doc).quem; return q ? q === quem.id : quem.perfilAdmin; };
function marcarRt(doc, chave, sit, quem, hoje, lanc) {
  if (!CHAVE_RT.test(String(chave || ''))) falha('Item não encontrado.');
  const rc = doc.rtConferir = rtConferir(doc);
  if (!sit) { delete rc.feitas[chave]; return; }
  if (Object.keys(rc.feitas).length >= 30000) falha('Conferências demais.');
  rc.feitas[chave] = { sit, quem: quem.id, em: hoje, ...(lanc ? { lanc } : {}) };
}

// ---------------- quem está usando ----------------
function quemDaEquipe(caminhoEstado, conta, tokens) {
  const doc = equipe.ler(caminhoEstado, conta);
  if (!doc.pessoas.length) falha('Cadastre a equipe do escritório antes de usar o Financeiro.', 409, { precisaEquipe: true });
  const { pessoa, admin } = equipe.identificar(doc, tokens);
  if (!pessoa) falha('Escolha quem você é.', 401, { precisaPessoa: true });
  return { id: pessoa.id, nome: pessoa.nome, perfilAdmin: !!pessoa.admin, admin, equipe: doc.pessoas, caminhoEstado, conta };
}
function quemEsta(caminhoEstado, conta, tokens) {
  const quem = quemDaEquipe(caminhoEstado, conta, tokens);
  if (!quem.admin) falha(quem.perfilAdmin ? 'Digite a sua senha de admin para abrir o Financeiro.' : 'O Financeiro é só do admin.', 403, { precisaAdmin: quem.perfilAdmin });
  return quem;
}
// da equipe só vai o necessário: nada de documento, banco ou contato
const pessoasDaTela = (quem) => quem.equipe.map((p) => ({ id: p.id, nome: p.nome, cargo: p.cargo || '', ativo: !!p.ativo, admin: !!p.admin, saidaNaEquipe: p.saida !== undefined }));
// A data de saída mora na EQUIPE (lá ela também corta o acesso). Quem ainda não tem o campo lá (cadastro de antes) continua com a
// data posta nos Ajustes do Financeiro. Vale em toda leitura, antes de qualquer conta.
function comSaidasDaEquipe(doc, quem) {
  for (const p of quem.equipe) {
    if (p.saida === undefined) continue;
    const f = Object.prototype.hasOwnProperty.call(doc.pessoas, p.id) ? doc.pessoas[p.id] : null;
    if (f || p.saida) doc.pessoas[p.id] = { ...(f || { noTime: false }), saiu: p.saida || '' };
  }
  return doc;
}

// ---------------- operações ----------------
const contratoDe = (doc, id) => doc.contratos.find((c) => c.id === id) || falha('Contrato não encontrado.', 404);
const parcelaDe = (c, id) => c.parcelas.find((p) => p.id === id) || falha('Parcela não encontrada.', 404);
const daEquipe = (quem, id) => (quem.equipe.some((p) => p.id === id) ? id : falha('Essa pessoa não está na equipe.'));
const listaDaEquipe = (quem, lista) => [...new Set((Array.isArray(lista) ? lista : []).slice(0, LIMITES.time).map((id) => daEquipe(quem, id)))];
const pagasDe = (doc, filtro) => Object.values(doc.pagos).filter((g) => filtro(g.linha));

const OPERACOES = {
  'regras.salvar'(doc, d) {
    const lista = Array.isArray(d.regras) ? d.regras : falha('Faltam as regras.');
    if (lista.length > LIMITES.regras) falha(`São no máximo ${LIMITES.regras} itens.`);
    doc.regras = lista.map((r) => ({
      id: doc.regras.some((x) => x.id === (r && r.id)) ? r.id : novoId('rg'),
      nome: linha(r && r.nome, 40) || falha('Todo item precisa de um nome.'),
      pct: exigirPct(r.pct),
      modo: r.modo === 'time' ? 'time' : 'pessoa'
    }));
  },
  'pessoa.salvar'(doc, d, quem) {
    const id = daEquipe(quem, d.pessoa);
    const atual = doc.pessoas[id] || { noTime: false, saiu: '' };
    if (d.noTime !== undefined) atual.noTime = d.noTime === true;
    if (d.saiu !== undefined) atual.saiu = d.saiu ? exigirData(d.saiu, 'saída') : '';
    doc.pessoas[id] = atual;
  },
  // o TEXTO do contrato: um modelo do escritório e, se precisar, o texto corrigido de um contrato só
  'contrato.modelo'(doc, d) {
    doc.modeloContrato = d.texto === null ? null : paragrafos(d.texto);
  },
  'contrato.texto'(doc, d, quem, hoje) {
    const c = contratoDe(doc, d.contrato);
    if (passosDe(c).assinado) falha('Este contrato já foi assinado: o texto não muda mais.', 409);
    if (d.texto !== undefined) c.texto = d.texto === null ? null : paragrafos(d.texto);
    // texto novo = gerar e enviar de novo
    c.passos = { ...passosDe(c), gerado: hoje, enviado: '' };
  },
  'contrato.passo'(doc, d, quem, hoje) {
    const c = contratoDe(doc, d.contrato);
    // contrato de antes do RENDERIA: a tela deixa de cobrar os passos
    if (d.passo === 'antigo') { c.passos = { ...passosDe(c), antigo: d.feito === false ? '' : hoje }; return; }
    if (!['gerado', 'enviado'].includes(d.passo)) falha('Passo desconhecido.');
    if (passosDe(c).assinado) falha('Este contrato já foi assinado.', 409);
    c.passos = { ...passosDe(c), [d.passo]: d.feito === false ? '' : hoje };
    if (!c.passos.gerado) c.passos.enviado = '';
  },
  // o PDF assinado (anexado); "semArquivo" = já estava assinado antes e só se marca
  'contrato.assinado'(doc, d, quem, hoje) {
    const c = contratoDe(doc, d.contrato);
    const antes = c.assinado && c.assinado.k;
    if (d.anexo && !/\.pdf$/.test(String(d.anexo))) falha('O contrato assinado é um arquivo PDF.');
    if (d.anexo) c.assinado = { k: exigirAnexo(doc, d.anexo, quem) };
    else c.assinado = null;
    c.passos = { ...passosDe(c), assinado: d.anexo || d.semArquivo === true ? hoje : '' };
    return { apagar: antes && antes !== d.anexo ? esquecerAnexo(doc, antes) : [] };
  },
  // contrato antigo (ou feito fora do "Criar tudo") ligado ao projeto do programa; sem projetoId, desliga
  'contrato.ligar'(doc, d) {
    const c = contratoDe(doc, d.contrato), id = linha(d.projetoId, 80);
    if (!id) { delete c.projeto; return; }
    if (!/^[\w-]{1,80}$/.test(id)) falha('Projeto inválido.');
    c.projeto = { id, nome: linha(d.nome, 120) };
  },
  'contrato.projeto'(doc, d, quem, hoje) {
    const c = contratoDe(doc, d.contrato);
    const id = linha(d.projetoId, 80);
    c.projeto = { id: /^[\w-]{1,80}$/.test(id) ? id : falha('Projeto inválido.'), nome: linha(d.nome, 120) };
    c.passos = { ...passosDe(c), projeto: hoje };
  },
  'contrato.criar'(doc, d, quem, hoje) {
    if (doc.contratos.length >= LIMITES.contratos) falha('Contratos demais.');
    if (!doc.regras.length) falha('Primeiro diga as regras de comissão, em Ajustes.');
    const valor = exigirValor(d.valor, 'contrato');
    const n = Math.round(Number(d.parcelas));
    if (!(n >= 1 && n <= LIMITES.parcelas)) falha(`O contrato tem de 1 a ${LIMITES.parcelas} parcelas.`);
    const entrada = d.entrada ? exigirValor(d.entrada, 'entrada') : 0;
    if (entrada && (n < 2 || entrada >= valor)) falha('A entrada tem de ser menor que o valor, e o contrato ter 2 parcelas ou mais.');
    if (valor - entrada < n) falha('Valor pequeno demais para tantas parcelas.');
    const escolhidos = d.quem && typeof d.quem === 'object' ? d.quem : {};
    const c = {
      id: novoId('ct'), proj: linha(d.proj, 80) || falha('Dê um nome ao projeto.'), cliente: linha(d.cliente, 120), tipo: linha(d.tipo, 120),
      criadoEm: hoje, valor, time: listaDaEquipe(quem, d.time), passos: { gerado: '', enviado: '', assinado: '', projeto: '' },
      itens: doc.regras.map((r) => {
        const escolhido = r.modo === 'pessoa' && Object.prototype.hasOwnProperty.call(escolhidos, r.id) && escolhidos[r.id] ? daEquipe(quem, escolhidos[r.id]) : '';
        // quem é escolhido junto com o contrato vale desde o começo; `em` = quando foi dito (para corrigir no mesmo dia)
        return { id: r.id, nome: r.nome, pct: r.pct, modo: r.modo, hist: escolhido ? [{ quem: escolhido, de: '2000-01-01', em: hoje }] : [] };
      }),
      parcelas: calculo.parcelar(valor, n, exigirData(d.primeiro, 'primeira parcela'), entrada).map((p) => ({ id: novoId('pc'), venc: p.venc, valor: p.valor, pagoEm: '' }))
    };
    if (c.itens.some((it) => it.modo === 'time') && !c.time.length) falha('Marque quem entra na divisão da equipe.');
    doc.contratos.push(c);
    return { contrato: c.id };
  },
  'contrato.mudar'(doc, d) {
    const c = contratoDe(doc, d.contrato);
    if (d.proj !== undefined) c.proj = linha(d.proj, 80) || falha('Dê um nome ao projeto.');
    if (d.cliente !== undefined) c.cliente = linha(d.cliente, 120);
    if (d.tipo !== undefined) c.tipo = linha(d.tipo, 120);
    if (d.valor !== undefined) {
      const valor = exigirValor(d.valor, 'contrato');
      // o valor está no texto: se já tinha ido para assinar, precisa ir de novo
      if (valor !== c.valor && c.passos && c.passos.enviado && !c.passos.assinado) c.passos.enviado = '';
      c.valor = valor;
    }
  },
  // valor e parcelas acertados de uma vez (ao conferir o contrato): o que já foi recebido fica como está
  'contrato.parcelas'(doc, d) {
    const c = contratoDe(doc, d.contrato);
    const valor = exigirValor(d.valor, 'contrato');
    if (!Array.isArray(d.parcelas) || d.parcelas.length > LIMITES.parcelas) falha('Confira as parcelas.');
    const fixa = (p) => p.pagoEm || pagasDe(doc, (l) => l.parcelaId === p.id).length;
    const fixas = c.parcelas.filter(fixa);
    const abertas = d.parcelas.map((x) => {
      const atual = x && x.id ? parcelaDe(c, x.id) : null;
      if (atual && fixa(atual)) falha('Parcela recebida não muda.', 409);
      return { ...(atual || { id: novoId('pc'), pagoEm: '' }), venc: exigirData(x && x.venc, 'vencimento'), valor: exigirValor(x && x.valor, 'parcela') };
    });
    // quem já existia fica no mesmo lugar (a tela numera pela ordem); as novas entram no fim
    const novas = abertas.filter((p) => !c.parcelas.some((x) => x.id === p.id));
    const todas = [...c.parcelas.map((p) => (fixas.includes(p) ? p : abertas.find((x) => x.id === p.id))).filter(Boolean), ...novas];
    if (abertas.length + fixas.length !== todas.length) falha('Parcela repetida.');
    if (!todas.length) falha('O contrato precisa de pelo menos uma parcela.');
    if (new Set(todas.map((p) => p.id)).size !== todas.length) falha('Parcela repetida.');
    if (todas.reduce((s, p) => s + p.valor, 0) !== valor) falha('As parcelas não somam o valor do contrato.');
    for (const p of c.parcelas) if (!todas.some((x) => x.id === p.id)) delete doc.notas[`pa|${c.id}|${p.id}`];
    const mudou = valor !== c.valor || JSON.stringify(todas.map((p) => [p.venc, p.valor])) !== JSON.stringify(c.parcelas.map((p) => [p.venc, p.valor]));
    c.valor = valor;
    c.parcelas = todas;
    // valor e datas estão no texto: se já tinha ido para assinar, precisa ir de novo
    if (mudou && c.passos && c.passos.enviado && !c.passos.assinado) c.passos.enviado = '';
  },
  'contrato.time'(doc, d, quem) {
    const c = contratoDe(doc, d.contrato);
    const itensDoTime = c.itens.filter((it) => it.modo === 'time').map((it) => it.id);
    if (pagasDe(doc, (l) => l.contrato === c.id && itensDoTime.includes(l.itemId)).length) falha('A divisão da equipe deste contrato já teve pagamento: ela não muda mais.', 409);
    const time = listaDaEquipe(quem, d.time);
    if (itensDoTime.length && !time.length) falha('Marque quem entra na divisão da equipe.');
    c.time = time;
  },
  'contrato.quem'(doc, d, quem, hoje) {
    const c = contratoDe(doc, d.contrato);
    const it = c.itens.find((x) => x.id === d.item && x.modo === 'pessoa') || falha('Item não encontrado.', 404);
    const novo = d.quem ? daEquipe(quem, d.quem) : '';
    const ultimo = it.hist[it.hist.length - 1];
    if (ultimo && ultimo.quem === novo) return undefined;
    if (ultimo && ultimo.em === hoje) ultimo.quem = novo; // correção no mesmo dia: não vira duas trocas
    else it.hist.push({ quem: novo, de: hoje, em: hoje });
    return undefined;
  },
  // Quem saiu: várias trocas de uma vez (a aba "Revisar os contratos"). Vale tudo ou nada.
  'contrato.quemVarios'(doc, d, quem, hoje) {
    const trocas = Array.isArray(d.trocas) ? d.trocas : [];
    if (!trocas.length || trocas.length > LIMITES.contratos) falha('Escolha quem assume.');
    for (const t of trocas) {
      const novo = t && t.quem ? daEquipe(quem, t.quem) : '';
      if (novo && calculo.saiuAte(doc, novo, hoje)) falha(`${(quem.equipe.find((p) => p.id === novo) || {}).nome || 'Essa pessoa'} já saiu da equipe.`);
      OPERACOES['contrato.quem'](doc, { contrato: t && t.contrato, item: t && t.item, quem: novo }, quem, hoje);
    }
    return undefined;
  },
  'contrato.excluir'(doc, d) {
    const c = contratoDe(doc, d.contrato);
    if (c.parcelas.some((p) => p.pagoEm) || pagasDe(doc, (l) => l.contrato === c.id).length) falha('Este contrato já teve recebimento ou pagamento: não dá para excluir.', 409);
    for (const p of c.parcelas) delete doc.notas[`pa|${c.id}|${p.id}`];
    doc.contratos = doc.contratos.filter((x) => x !== c);
    return { apagar: c.assinado ? esquecerAnexo(doc, c.assinado.k) : [] };
  },
  'parcela.adicionar'(doc, d) {
    const c = contratoDe(doc, d.contrato);
    if (c.parcelas.length >= LIMITES.parcelas) falha('Parcelas demais.');
    c.parcelas.push({ id: novoId('pc'), venc: exigirData(d.venc, 'vencimento'), valor: exigirValor(d.valor, 'parcela'), pagoEm: '' });
  },
  'parcela.mudar'(doc, d) {
    const p = parcelaDe(contratoDe(doc, d.contrato), d.parcela);
    if (p.pagoEm) falha('Parcela recebida não muda.', 409);
    if (d.venc !== undefined) p.venc = exigirData(d.venc, 'vencimento');
    if (d.valor !== undefined) p.valor = exigirValor(d.valor, 'parcela');
  },
  // várias de uma vez (de um contrato ou de uma conta parcelada): valem todas ou nenhuma. Paga não muda.
  'parcelas.mudar'(doc, d) {
    const l = Array.isArray(d.itens) ? d.itens : [];
    if (!l.length || l.length > LIMITES.parcelas) falha('Nada para mudar.');
    const c = d.contrato ? contratoDe(doc, d.contrato) : null;
    for (const i of l) {
      const a = c ? parcelaDe(c, i && i.id) : avulsoDe(doc, i && i.id);
      if (a.pagoEm) falha('Parcela já paga não muda.', 409);
      if (a.tipo === 'T') falha('Transferência não tem parcelas.');
      const venc = i.venc === undefined ? a.venc : exigirData(i.venc, 'vencimento'), valor = i.valor === undefined ? a.valor : exigirValor(i.valor, 'parcela');
      if (c) { if (venc !== a.venc) exigirAberto(doc, venc); } else exigirAberto(doc, a.venc, venc);
      a.venc = venc; a.valor = valor;
    }
  },
  'parcela.excluir'(doc, d) {
    const c = contratoDe(doc, d.contrato);
    const p = parcelaDe(c, d.parcela);
    if (p.pagoEm || pagasDe(doc, (l) => l.parcelaId === p.id).length) falha('Parcela recebida não se apaga.', 409);
    if (c.parcelas.length === 1) falha('O contrato precisa de pelo menos uma parcela.');
    delete doc.notas[`pa|${c.id}|${p.id}`];
    c.parcelas = c.parcelas.filter((x) => x !== p);
  },
  'parcela.pagar'(doc, d, quem, hoje) {
    const p = parcelaDe(contratoDe(doc, d.contrato), d.parcela);
    if (p.pagoEm) falha('Essa parcela já está como recebida.', 409);
    const data = exigirData(d.data, 'recebimento');
    if (data > hoje) falha('O recebimento não pode ser no futuro.');
    exigirAberto(doc, data);
    p.conta = contaDe(doc, d.conta, d.acertada !== true);
    p.pagoEm = data;
    if (d.acertada === true) p.acertada = true;
  },
  // "Marquei por engano": só enquanto nenhuma comissão deste recebimento foi paga
  'parcela.desfazer'(doc, d) {
    const p = parcelaDe(contratoDe(doc, d.contrato), d.parcela);
    if (!p.pagoEm) falha('Essa parcela não está como recebida.', 409);
    exigirAberto(doc, p.pagoEm);
    if (pagasDe(doc, (l) => l.parcelaId === p.id).length) falha('Já há comissão paga sobre este recebimento. Desfaça o pagamento à equipe antes.', 409);
    p.pagoEm = '';
    delete p.acertada;
    delete p.conta;
  },
  'pagamento.fazer'(doc, d, quem, hoje) {
    const pessoa = String(d.pessoa || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.mes || '')) falha('Confira o mês.');
    const data = exigirData(d.data || hoje, 'pagamento');
    if (data > hoje) falha('O pagamento não pode ser no futuro.');
    const lista = calculo.aPagar(calculo.comissoes(doc), pessoa, d.mes);
    if (!lista.length) falha('Não há nada para pagar a essa pessoa neste mês.', 409);
    const total = calculo.soma(lista);
    // o valor que a pessoa viu na tela tem de ser o que vai ser anotado
    if (d.esperado !== total) falha('Os valores mudaram enquanto a tela estava aberta. Confira de novo antes de marcar como pago.', 409, { atualizar: true });
    if (doc.pagamentos.length >= LIMITES.pagamentos) falha('Pagamentos demais.');
    const pg = { id: novoId('pg'), quem: pessoa, nome: (quem.equipe.find((p) => p.id === pessoa) || {}).nome || '', mes: d.mes, data, valor: total, por: quem.id, conta: contaDe(doc, d.conta, true), anexo: d.anexo ? exigirAnexo(doc, d.anexo, quem) : '' };
    doc.pagamentos.push(pg);
    for (const x of lista) doc.pagos[x.chave] = { valor: x.valor, quem: pessoa, mesPago: d.mes, pg: pg.id, linha: x };
    return { pagamento: pg.id };
  },
  'pagamento.desfazer'(doc, d) {
    const pg = doc.pagamentos.find((x) => x.id === d.id) || falha('Pagamento não encontrado.', 404);
    for (const [chave, g] of Object.entries(doc.pagos)) if (g.pg === pg.id) delete doc.pagos[chave];
    doc.pagamentos = doc.pagamentos.filter((x) => x !== pg);
    return { apagar: esquecerAnexo(doc, pg.anexo) };
  },
  'pagamento.anexo'(doc, d, quem) {
    const pg = doc.pagamentos.find((x) => x.id === d.id) || falha('Pagamento não encontrado.', 404);
    const antes = pg.anexo;
    pg.anexo = exigirAnexo(doc, d.anexo, quem);
    return { apagar: esquecerAnexo(doc, antes) };
  },

  // ------------- contas do escritório (o RENDERIA só guarda os dados e a chave Pix: não movimenta nada)
  'conta.salvar'(doc, d, quem, hoje) {
    const atual = d.id ? doc.contas.find((c) => c.id === d.id) || falha('Conta não encontrada.', 404) : null;
    if (!atual && doc.contas.length >= LIMITES.contas) falha('Contas demais.');
    const tipoPix = Object.prototype.hasOwnProperty.call(PIX, d.tipoPix) ? d.tipoPix : 'CNPJ';
    const pix = linha(d.pix, 100);
    if (pix && !PIX[tipoPix](pix)) falha('Confira a chave Pix.');
    const nova = {
      id: atual ? atual.id : novoId('cb'), nome: linha(d.nome, 40) || falha('Dê um nome à conta.'), titular: linha(d.titular, 120), doc: linha(d.doc, 25),
      ag: linha(d.ag, 15), num: linha(d.num, 25), saldo: saldoValido(d.saldo || 0), desde: exigirData(d.desde || hoje, 'dia do saldo'), tipoPix, pix,
      fora: d.fora === true, receber: d.receber === true && d.fora !== true, ...(atual && atual.antes ? { antes: atual.antes } : {})
    };
    if (nova.antes && nova.antes.length && nova.desde <= nova.antes[nova.antes.length - 1].desde) falha('Esse dia é de antes do último ano fechado. Abra o ano em Ajustes para mudar.', 409);
    const todas = atual ? doc.contas.map((c) => (c === atual ? nova : c)) : [...doc.contas, nova];
    if (!todas.some((c) => !c.fora)) falha('Precisa sobrar pelo menos uma conta em uso.');
    doc.contas = nova.receber ? todas.map((c) => (c === nova ? c : { ...c, receber: false })) : todas;
  },

  // ------------- fechar o ano (só consulta) ou abrir de novo
  'ano.fechar'(doc, d, quem, hoje) {
    const ano = String(d.ano || '');
    if (!/^\d{4}$/.test(ano) || ano < '2000' || ano > hoje.slice(0, 4)) falha('Escolha um ano que já começou.');
    const l = new Set(Array.isArray(doc.anosFechados) ? doc.anosFechados : []);
    if (d.fechado === false) { l.delete(ano); reabrirSaldos(doc, ano); }
    else if (!l.has(ano)) {
      if (ano === hoje.slice(0, 4) && !hoje.endsWith('-12-31')) falha(`${ano} ainda não acabou. Feche a partir de 31/12.`);
      if (d.saldos && typeof d.saldos === 'object') recomecarSaldos(doc, ano, d.saldos, quem, hoje);
      l.add(ano);
    }
    doc.anosFechados = [...l].sort();
  },

  // ------------- o que a pessoa lança
  'lanc.criar'(doc, d, quem, hoje) {
    if (doc.lancamentos.length >= LIMITES.lancamentos) falha('Lançamentos demais.');
    // PARCELADO: o valor é o total, dividido em `vezes` lançamentos mês a mês ("(1/3)", "(2/3)"...). Só a 1ª pode já estar paga.
    const vezes = d.vezes === undefined || d.vezes === null || d.vezes === '' ? 1 : Math.round(Number(d.vezes));
    if (!(vezes >= 1 && vezes <= 120)) falha('Parcelas: de 1 a 120.');
    if (vezes > 1) {
      if (d.tipo === 'T' || d.cat === 'RT') falha('Transferência e RT não se parcelam.');
      if (doc.lancamentos.length + vezes > LIMITES.lancamentos) falha('Lançamentos demais.');
      const total = exigirValor(d.valor, 'lançamento');
      if (total < vezes) falha('Confira o valor.');
      const base = linha(d.desc, 120) || falha('Diga o que é o lançamento.');
      const grupo = novoId('pc'), ids = [];
      calculo.parcelar(total, vezes, exigirData(d.venc, 'dia')).forEach((p, i) => {
        const r = OPERACOES['lanc.criar'](doc, { ...d, vezes: 1, desc: `${base} (${i + 1}/${vezes})`, valor: p.valor, venc: p.venc, pago: i === 0 && d.pago === true, nota: i === 0 ? d.nota : '', anexo: i === 0 ? d.anexo : '' }, quem, hoje);
        const a = doc.lancamentos.find((x) => x.id === r.lancamento);
        a.grupo = grupo; a.np = i + 1; a.nParcelas = vezes;
        ids.push(a.id);
      });
      return { lancamento: ids[0], lancamentos: ids };
    }
    const tipo = ['E', 'S', 'T'].includes(d.tipo) ? d.tipo : falha('Lançamento desconhecido.');
    const cat = tipo === 'T' ? 'Transferência' : exigirCategoria(tipo, d.cat);
    const rt = tipo === 'E' && cat === 'RT';
    const venc = exigirData(d.venc, 'dia');
    exigirAberto(doc, venc);
    const pago = tipo === 'T' || d.pago === true;
    if (pago && venc > hoje) falha('Esse dia ainda não chegou.');
    let desc = linha(d.desc, 140) || falha('Diga o que é o lançamento.');
    if (rt && !/^RT /i.test(desc)) desc = 'RT ' + desc;
    const a = { id: novoId('la'), tipo, desc, cat, proj: tipo === 'T' ? '' : linha(d.proj, 80), valor: exigirValor(d.valor, 'lançamento'), venc, pagoEm: pago ? venc : '', conta: contaDe(doc, d.conta, pago), destino: '', anexo: d.anexo ? exigirAnexo(doc, d.anexo, quem) : '', criadoEm: hoje, por: quem.id };
    if (tipo !== 'T' && linha(d.fav, 80)) a.fav = linha(d.fav, 80); // favorecido: para quem foi ou de quem veio
    exigirNomeNoEmprestimo(a);
    if (tipo === 'T') {
      a.destino = contaDe(doc, d.destino, true);
      if (!a.conta || !a.destino || a.conta === a.destino) falha('Escolha duas contas diferentes.');
    }
    if (rt) {
      // a % e quem divide ficam gravados em cada RT
      a.rtPct = d.rtPct === undefined || d.rtPct === null || d.rtPct === '' ? (doc.rt.liga ? doc.rt.pct : 0) : percentual(d.rtPct);
      if (a.pagoEm) a.time = timeNoDia(doc, quem, a.pagoEm);
    }
    doc.lancamentos.push(a);
    if (texto(d.nota, 2000)) anotacao(doc, a.id, quem, d.nota);
    if (rt && d.rtDe) marcarRt(doc, d.rtDe, 'tem', quem, hoje, a.id); // veio da lista "RT para conferir"
    return { lancamento: a.id };
  },
  'lanc.mudar'(doc, d, quem, hoje) {
    const a = avulsoDe(doc, d.id);
    exigirAberto(doc, diaQueConta(a), d.venc, d.pagoEm);
    // com comissão já paga, o que entra na conta dela não muda (a descrição, o projeto e o anexo mudam)
    if (preso(doc, a.id) && ['valor', 'pagoEm', 'rtPct'].some((k) => d[k] !== undefined)) falha('As comissões deste recebimento já foram pagas: o valor e a data não mudam mais.', 409);
    if (d.desc !== undefined) a.desc = linha(d.desc, 140) || falha('Diga o que é o lançamento.');
    if (d.cat !== undefined && a.tipo !== 'T' && d.cat !== a.cat) {
      if (a.cat === 'RT') falha('A RT não muda de categoria.');
      a.cat = exigirCategoria(a.tipo, d.cat === 'RT' ? '' : d.cat);
    }
    if (d.proj !== undefined && a.tipo !== 'T') a.proj = linha(d.proj, 80);
    if (d.fav !== undefined && a.tipo !== 'T') { if (linha(d.fav, 80)) a.fav = linha(d.fav, 80); else delete a.fav; }
    exigirNomeNoEmprestimo(a);
    if (d.valor !== undefined) a.valor = exigirValor(d.valor, 'lançamento');
    if (d.venc !== undefined) a.venc = exigirData(d.venc, 'vencimento');
    if (d.conta !== undefined) a.conta = contaDe(doc, d.conta, !!a.pagoEm, a.conta);
    if (d.destino !== undefined && a.tipo === 'T') a.destino = contaDe(doc, d.destino, true, a.destino);
    if (a.tipo === 'T' && a.conta === a.destino) falha('Escolha duas contas diferentes.');
    if (d.rtPct !== undefined && a.cat === 'RT') a.rtPct = percentual(d.rtPct);
    if (d.pagoEm !== undefined && a.pagoEm) {
      const data = exigirData(d.pagoEm, 'pagamento');
      if (data > hoje) falha('Esse dia ainda não chegou.');
      if (a.cat === 'RT' && data !== a.pagoEm) a.time = timeNoDia(doc, quem, data);
      a.pagoEm = data;
      if (a.tipo === 'T') a.venc = data;
    }
    if (d.anexo === undefined) return undefined;
    const antes = a.anexo;
    if (d.anexo === antes) return undefined;
    a.anexo = d.anexo ? exigirAnexo(doc, d.anexo, quem) : '';
    return { apagar: esquecerAnexo(doc, antes) };
  },
  // "Recebi" / "Paguei" de qualquer linha da lista
  'lanc.pagar'(doc, d, quem, hoje) {
    const [tipo, um, dois] = String(d.id || '').split('|');
    if (tipo === 'pa') return OPERACOES['parcela.pagar'](doc, { contrato: um, parcela: dois, data: d.data, conta: d.conta }, quem, hoje);
    if (tipo === 'cp') falha('Comissão e reembolso se pagam em Comissões.');
    const data = exigirData(d.data, 'pagamento');
    if (data > hoje) falha('Esse dia ainda não chegou.');
    exigirAberto(doc, data);
    if (tipo === 'fx') {
      const item = fixoDoMes(doc, String(d.id), dois, hoje);
      if (item.pagoEm) falha('Já está como pago.', 409);
      doc.fixosPagos[item.id] = { data, conta: contaDe(doc, d.conta, true), valor: d.valor === undefined ? item.valor : exigirValor(d.valor, 'pagamento'), desc: item.desc, cat: item.cat, venc: item.venc };
      return undefined;
    }
    const a = avulsoDe(doc, d.id);
    if (a.pagoEm) falha('Já está como pago.', 409);
    a.conta = contaDe(doc, d.conta, true);
    if (d.valor !== undefined) a.valor = exigirValor(d.valor, 'pagamento');
    a.pagoEm = data;
    if (a.cat === 'RT') a.time = timeNoDia(doc, quem, data);
    return undefined;
  },
  // VÁRIOS DE UMA VEZ (caixinhas de Lançamentos): ou valem todos, ou nenhum
  'lanc.pagarVarios'(doc, d, quem, hoje) {
    return emVarios(doc, d.itens, 'Nada foi marcado.', (i) => OPERACOES['lanc.pagar'](doc, { id: i.id, data: d.data, conta: i.conta }, quem, hoje));
  },
  // já pagos: troca a conta, o dia, ou os dois
  'lanc.mudarVarios'(doc, d, quem, hoje) {
    if (!d.conta && !d.data) falha('Escolha a conta ou o dia.');
    const data = d.data ? exigirData(d.data, 'pagamento') : '';
    if (data > hoje) falha('Esse dia ainda não chegou.');
    return emVarios(doc, d.itens, 'Nada mudou.', (i) => {
      const [tipo, um, dois] = i.id.split('|');
      if (tipo === 'cp') falha('Comissão e reembolso se acertam em Comissões.');
      const g = tipo === 'pa' ? parcelaDe(contratoDe(doc, um), dois) : tipo === 'fx' ? (Object.prototype.hasOwnProperty.call(doc.fixosPagos, i.id) ? doc.fixosPagos[i.id] : falha('Ainda não está como pago.', 409)) : avulsoDe(doc, i.id);
      if (tipo !== 'fx' && !g.pagoEm) falha('Ainda não está como pago.', 409);
      if (tipo !== 'pa' && tipo !== 'fx') return OPERACOES['lanc.mudar'](doc, { id: i.id, ...(d.conta ? { conta: d.conta } : {}), ...(data && data !== g.pagoEm ? { pagoEm: data } : {}) }, quem, hoje);
      const campo = tipo === 'fx' ? 'data' : 'pagoEm';
      exigirAberto(doc, g[campo], data);
      if (data && data !== g[campo] && tipo === 'pa' && pagasDe(doc, (l) => l.parcelaId === g.id).length) falha('As comissões deste recebimento já foram pagas: a data não muda mais.', 409);
      if (d.conta) g.conta = contaDe(doc, d.conta, true, g.conta);
      if (data) g[campo] = data;
      return undefined;
    });
  },
  'lanc.desfazerVarios'(doc, d, quem, hoje) {
    return emVarios(doc, d.itens, 'Nada mudou.', (i) => OPERACOES['lanc.desfazer'](doc, { id: i.id }, quem, hoje));
  },
  // "Marquei por engano"
  'lanc.desfazer'(doc, d, quem, hoje) {
    const [tipo, um, dois] = String(d.id || '').split('|');
    if (tipo === 'pa') return OPERACOES['parcela.desfazer'](doc, { contrato: um, parcela: dois }, quem, hoje);
    if (tipo === 'fx') {
      if (!Object.prototype.hasOwnProperty.call(doc.fixosPagos, d.id)) falha('Não está como pago.', 409);
      exigirAberto(doc, doc.fixosPagos[d.id].data);
      delete doc.fixosPagos[d.id];
      return undefined;
    }
    const a = avulsoDe(doc, d.id);
    if (!a.pagoEm || a.tipo === 'T') falha('Este lançamento não se desmarca.', 409);
    exigirAberto(doc, a.pagoEm);
    if (preso(doc, a.id)) falha('Já há comissão paga sobre este recebimento. Desfaça o pagamento à equipe antes.', 409);
    a.pagoEm = '';
    delete a.time;
    return undefined;
  },
  'lanc.excluir'(doc, d) {
    const a = avulsoDe(doc, d.id);
    exigirAberto(doc, diaQueConta(a));
    if (preso(doc, a.id)) falha('Já há comissão paga sobre este recebimento: não dá para excluir.', 409);
    doc.lancamentos = doc.lancamentos.filter((x) => x !== a);
    delete doc.notas[a.id];
    return { apagar: esquecerAnexo(doc, a.anexo) };
  },

  // ------------- A RECEBER SEM PREVISÃO: o que o cliente deve e não tem data (projeto parado, acerto sem prazo). Mora fora dos
  // lançamentos: não entra em saldo, mês, previsão, Saúde nem aviso até ganhar uma data.
  'semprev.criar'(doc, d, quem, hoje) {
    if (doc.semPrevisao.length >= LIMITES.semPrevisao) falha('Itens demais em "A receber sem previsão".');
    const a = { id: novoId('la'), desc: linha(d.desc, 140) || falha('Diga o que é.'), cat: categoriaSemPrevisao(d.cat), proj: linha(d.proj, 80), valor: exigirValor(d.valor, 'a receber'), obs: texto(d.obs, 2000), anexo: '', criadoEm: hoje, por: quem.id };
    if (linha(d.fav, 80)) a.fav = linha(d.fav, 80);
    doc.semPrevisao.push(a);
    return { semPrevisao: a.id };
  },
  'semprev.mudar'(doc, d) {
    const a = semPrevisaoDe(doc, d.id);
    if (d.desc !== undefined) a.desc = linha(d.desc, 140) || falha('Diga o que é.');
    if (d.cat !== undefined && d.cat !== a.cat) a.cat = categoriaSemPrevisao(d.cat);
    if (d.proj !== undefined) a.proj = linha(d.proj, 80);
    if (d.fav !== undefined) { if (linha(d.fav, 80)) a.fav = linha(d.fav, 80); else delete a.fav; }
    if (d.valor !== undefined) a.valor = exigirValor(d.valor, 'a receber');
    if (d.obs !== undefined) a.obs = texto(d.obs, 2000);
  },
  // ganhou data (ou já foi pago): vira lançamento normal. Valor menor = só uma parte; o resto continua na lista.
  'semprev.datar'(doc, d, quem, hoje) {
    const p = semPrevisaoDe(doc, d.id), data = exigirData(d.data, 'dia'), pago = d.pago === true;
    exigirAberto(doc, data);
    if (pago && data > hoje) falha('Esse dia ainda não chegou.');
    if (doc.lancamentos.length >= LIMITES.lancamentos) falha('Lançamentos demais.');
    const valor = d.valor === undefined ? p.valor : exigirValor(d.valor, 'a receber');
    if (valor > p.valor) falha('O valor é maior do que o que falta receber. Se mudou, edite o item antes.');
    const { obs, ...resto } = p, parte = valor < p.valor;
    const a = { ...resto, tipo: 'E', valor, venc: data, pagoEm: pago ? data : '', conta: contaDe(doc, d.conta, pago), destino: '' };
    if (parte) { a.id = novoId('la'); a.anexo = ''; p.valor -= valor; } else doc.semPrevisao = doc.semPrevisao.filter((x) => x !== p);
    doc.lancamentos.push(a);
    if (obs) anotacao(doc, a.id, quem, obs);
    return { lancamento: a.id };
  },
  // o caminho de volta: uma entrada em aberto que perdeu a data (ou várias parcelas, em `ids`: valem todas ou nenhuma)
  'semprev.tirarData'(doc, d) {
    if (Array.isArray(d.ids)) {
      if (!d.ids.length || d.ids.length > LIMITES.parcelas) falha('Nada para mudar.');
      for (const id of d.ids) OPERACOES['semprev.tirarData'](doc, { id });
      return undefined;
    }
    const a = avulsoDe(doc, d.id);
    if (a.tipo !== 'E' || a.pagoEm) falha('Só uma entrada ainda não recebida pode ficar sem data.', 409);
    if (['RT', calculo.EMPRESTIMO].includes(a.cat)) categoriaSemPrevisao(a.cat);
    exigirAberto(doc, a.venc);
    if (doc.semPrevisao.length >= LIMITES.semPrevisao) falha('Itens demais em "A receber sem previsão".');
    const { tipo, venc, pagoEm, conta, destino, ...resto } = a;
    doc.lancamentos = doc.lancamentos.filter((x) => x !== a);
    doc.semPrevisao.push({ ...resto, obs: '' });
    return { semPrevisao: a.id };
  },
  'semprev.excluir'(doc, d) {
    const a = semPrevisaoDe(doc, d.id);
    doc.semPrevisao = doc.semPrevisao.filter((x) => x !== a);
    delete doc.notas[a.id];
    return { apagar: esquecerAnexo(doc, a.anexo) };
  },

  // ------------- fixos
  'fixo.criar'(doc, d, quem, hoje) {
    if (doc.fixos.length >= LIMITES.fixos) falha('Fixos demais.');
    const dia = Math.round(Number(d.dia));
    if (!(dia >= 1 && dia <= 31)) falha('O dia vai de 1 a 31.');
    const desde = hoje.slice(0, 7);
    doc.fixos.push({ id: novoId('fi'), desc: linha(d.desc, 140) || falha('Dê um nome ao fixo.'), cat: d.cat === calculo.EMPRESTIMO ? falha('Empréstimo não é fixo: lance a saída, parcelada se quiser.') : exigirCategoria('S', d.cat || 'Custo fixo'), dia, cada: d.cada === 'ano' ? 'ano' : 'mes', desde, ate: '', conta: contaDe(doc, d.conta, false), valores: [{ desde, valor: exigirValor(d.valor, 'fixo') }] });
  },
  'fixo.valor'(doc, d, quem, hoje) {
    const f = fixoDe(doc, d.id), valor = exigirValor(d.valor, 'fixo'), agora = hoje.slice(0, 7);
    // nada pago e começou agora: é correção do cadastro. Senão o valor novo vale do mês que vem em diante.
    if (f.desde >= agora && !Object.keys(doc.fixosPagos).some((k) => k.split('|')[1] === f.id)) { f.valores = [{ desde: f.desde, valor }]; return; }
    const desde = calculo.mesMais(agora, 1);
    f.valores = [...f.valores.filter((v) => v.desde < desde), { desde, valor }];
  },
  'fixo.encerrar'(doc, d, quem, hoje) { fixoDe(doc, d.id).ate = hoje.slice(0, 7); },
  'fixo.excluir'(doc, d) {
    const f = fixoDe(doc, d.id);
    if (Object.keys(doc.fixosPagos).some((k) => k.split('|')[1] === f.id)) falha('Este fixo já teve pagamento: use "Encerrar".', 409);
    doc.fixos = doc.fixos.filter((x) => x !== f);
  },

  // ------------- anotações de um lançamento
  'nota.criar'(doc, d, quem, hoje) {
    const chave = String(d.chave || '');
    if (!calculo.lancamentos(doc, calculo.mesMais(hoje.slice(0, 7), 24)).some((x) => calculo.chaveDaNota(x) === chave)) falha('Lançamento não encontrado.', 404);
    anotacao(doc, chave, quem, d.texto);
  },
  'nota.excluir'(doc, d, quem) {
    const chave = String(d.chave || '');
    const lista = Object.prototype.hasOwnProperty.call(doc.notas, chave) ? doc.notas[chave] : [];
    const n = lista.find((x) => x.id === d.id) || falha('Anotação não encontrada.', 404);
    if (n.p !== quem.id) falha('Só quem escreveu apaga a anotação.', 403);
    doc.notas[chave] = lista.filter((x) => x !== n);
    if (!doc.notas[chave].length) delete doc.notas[chave];
  },

  // ------------- RT para a equipe
  'rt.ajustar'(doc, d) { doc.rt = { liga: d.liga === true, pct: percentual(d.pct || 0) }; },
  // quem confere as RTs dos itens fechados ('' = todo admin)
  'rt.quemConfere'(doc, d, quem) {
    const id = linha(d.quem, 40);
    if (id && !quem.equipe.some((p) => p.id === id && p.admin && p.ativo !== false)) falha('Escolha alguém que seja admin.');
    doc.rtConferir = { ...rtConferir(doc), quem: id };
  },
  // "não tem RT" (ou desfazer a conferência: sit vazio)
  'rt.conferir'(doc, d, quem, hoje) { marcarRt(doc, d.chave, d.sit === 'sem' ? 'sem' : d.sit === '' ? '' : falha('Diga se tem RT.'), quem, hoje); },

  // ------------- reembolsos, do lado do admin (o pedido da pessoa está em `PEDIDOS`)
  'reembolso.conferir'(doc, d, quem, hoje) {
    const r = reembolsoLivre(doc, d.id);
    Object.assign(r, camposDoReembolso(d, hoje));
    if (r.sit !== 'ok') r.visto = r.quem === quem.id;
    r.sit = 'ok';
    r.motivo = '';
  },
  'reembolso.recusar'(doc, d, quem) {
    const r = reembolsoLivre(doc, d.id);
    r.motivo = linha(d.motivo, 300) || falha('Diga o motivo, para a pessoa saber.');
    r.sit = 'nao';
    r.visto = r.quem === quem.id;
  },
  // some de vez, com a notinha (quem não quer apagar usa "recusar"). Pago: só desfazendo o pagamento antes
  'reembolso.excluir'(doc, d) {
    const r = reembolsoLivre(doc, d.id);
    doc.reembolsos = doc.reembolsos.filter((x) => x !== r);
    return { apagar: esquecerAnexo(doc, r.anexo) };
  },
  'reembolso.lancar'(doc, d, quem, hoje) {
    if (doc.reembolsos.length >= LIMITES.reembolsos) falha('Reembolsos demais.');
    const pessoa = daEquipe(quem, d.quem);
    doc.reembolsos.push({ id: novoId('rb'), quem: pessoa, ...camposDoReembolso(d, hoje), anexo: exigirAnexo(doc, d.anexo, quem), sit: 'ok', motivo: '', visto: pessoa === quem.id, criadoEm: new Date().toISOString() });
  }
};

// ---------------- apoio das operações ----------------
// ANO FECHADO (Ajustes): o que conta num ano fechado (pago nele ou, em aberto, vencendo nele) só se consulta.
const anoFechado = (doc, dia) => !!dia && Array.isArray(doc.anosFechados) && doc.anosFechados.includes(String(dia).slice(0, 4));
function exigirAberto(doc, ...dias) {
  const d = dias.find((x) => anoFechado(doc, x));
  if (d) falha(`O ano de ${String(d).slice(0, 4)} está fechado: só dá para consultar. Para mudar, abra o ano em Ajustes.`, 409);
}
const diaQueConta = (a) => a.pagoEm || a.venc;
// Fechar o ano: cada conta recomeça em 1º de janeiro com o que o banco mostra. A diferença fica anotada no ano que fechou
// (`fechamentos`) e não passa para o seguinte. Reabrir devolve o começo de antes.
function recomecarSaldos(doc, ano, saldos, quem, hoje) {
  const fim = ano + '-12-31', novo = String(Number(ano) + 1) + '-01-01', calculado = calculo.saldos(doc, fim), linhas = [];
  for (const c of doc.contas) {
    if (!Object.prototype.hasOwnProperty.call(saldos, c.id) || c.desde > fim) continue;
    const banco = saldoValido(saldos[c.id]);
    linhas.push({ conta: c.id, nome: c.nome, calculado: calculado[c.id], banco });
    c.antes = [...(c.antes || []), { saldo: c.saldo, desde: c.desde }].slice(-60);
    c.saldo = banco; c.desde = novo;
  }
  if (linhas.length) doc.fechamentos = { ...(doc.fechamentos || {}), [ano]: { em: hoje, por: quem.id, contas: linhas } };
}
function reabrirSaldos(doc, ano) {
  const f = doc.fechamentos && Object.prototype.hasOwnProperty.call(doc.fechamentos, ano) ? doc.fechamentos[ano] : null;
  if (!f) return;
  if (Object.keys(doc.fechamentos).some((a) => a > ano)) falha('Um ano depois deste já foi fechado com o saldo do banco. Abra primeiro o mais novo.', 409);
  for (const l of f.contas) {
    const c = doc.contas.find((x) => x.id === l.conta), a = c && c.antes && c.antes[c.antes.length - 1];
    if (!a) continue;
    c.saldo = a.saldo; c.desde = a.desde; c.antes = c.antes.slice(0, -1);
  }
  delete doc.fechamentos[ano];
}

function contaDe(doc, id, obrigatoria, atual) {
  if (id) return doc.contas.some((c) => c.id === id && (!c.fora || c.id === atual)) ? id : falha('Conta não encontrada.', 404);
  // sem nenhuma conta cadastrada o escritório ainda não usa saldos: não trava nada
  return obrigatoria && doc.contas.some((c) => !c.fora) ? falha('Escolha a conta.') : '';
}
// sem o nome não dá para saber quanto falta de cada empréstimo
const exigirNomeNoEmprestimo = (a) => { if (a.cat === calculo.EMPRESTIMO && !a.fav) falha('No empréstimo, preencha o Favorecido: de quem é ou para quem foi.'); };
const exigirCategoria = (tipo, cat) => (calculo.CATEGORIAS[tipo].includes(cat) && !['Comissões', 'Projeto', 'Reembolso'].includes(cat) ? cat : falha('Escolha a categoria.'));
const categoriaSemPrevisao = (cat) => (cat === 'RT' ? falha('A RT se lança pelo botão "+ RT".') : cat === calculo.EMPRESTIMO ? falha('O que falta receber de empréstimo já aparece ao filtrar por Empréstimo.') : exigirCategoria('E', cat));
const semPrevisaoDe = (doc, id) => doc.semPrevisao.find((a) => a.id === id) || falha('Item não encontrado.', 404);
function emVarios(doc, itens, dito, fazer) {
  const l = Array.isArray(itens) ? itens : [];
  if (!l.length || l.length > LIMITES.baixa) falha(l.length ? `Marque até ${LIMITES.baixa} de cada vez.` : 'Marque pelo menos um lançamento.');
  for (const i of l) {
    const id = String((i && i.id) || ''), a = doc.lancamentos.find((x) => x.id === id);
    if (a && a.tipo === 'T') falha('Passar de uma conta para outra não entra aqui.');
    try { fazer({ ...i, id }); } catch (e) {
      if (e instanceof ErroFinanceiro) falha(`${dito} ${a ? a.desc + ': ' : ''}${e.message}`, e.status);
      throw e;
    }
  }
  return { mudados: l.length };
}
const avulsoDe = (doc, id) => doc.lancamentos.find((a) => a.id === id) || falha('Lançamento não encontrado.', 404);
const fixoDe = (doc, id) => doc.fixos.find((f) => f.id === id) || falha('Fixo não encontrado.', 404);
function fixoDoMes(doc, id, mes, hoje) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes || '') || mes > calculo.mesMais(hoje.slice(0, 7), 24)) falha('Lançamento não encontrado.', 404);
  return calculo.lancamentos(doc, mes).find((x) => x.id === id && x.origem === 'fixo') || falha('Lançamento não encontrado.', 404);
}
const preso = (doc, id) => pagasDe(doc, (l) => l.rt === id).length > 0;
// quem divide a RT: quem está no time no dia em que ela entrou
const timeNoDia = (doc, quem, dia) => quem.equipe.filter((p) => {
  const f = Object.prototype.hasOwnProperty.call(doc.pessoas, p.id) ? doc.pessoas[p.id] : null;
  return !!f && !!f.noTime && (f.saiu ? dia < f.saiu : !!p.ativo);
}).map((p) => p.id);
function anotacao(doc, chave, quem, t) {
  const lista = Object.prototype.hasOwnProperty.call(doc.notas, chave) ? doc.notas[chave] : [];
  if (lista.length >= LIMITES.notas) falha('Anotações demais neste lançamento.');
  doc.notas[chave] = [...lista, { id: novoId('nt'), p: quem.id, n: quem.nome, em: new Date().toISOString(), texto: texto(t, 2000) || falha('Escreva alguma coisa.') }];
}
function reembolsoLivre(doc, id) {
  const r = doc.reembolsos.find((x) => x.id === id) || falha('Reembolso não encontrado.', 404);
  if (Object.prototype.hasOwnProperty.call(doc.pagos, 're|' + r.id)) falha('Este reembolso já foi pago.', 409);
  return r;
}
function camposDoReembolso(d, hoje) {
  const data = exigirData(d.data, 'gasto');
  if (data > hoje) falha('O gasto não pode ser no futuro.');
  return { tipo: calculo.TIPOS_DE_REEMBOLSO.includes(d.tipo) ? d.tipo : falha('Escolha o tipo.'), desc: linha(d.desc, 140) || falha('Diga o que foi.'), valor: exigirValor(d.valor, 'reembolso'), data, proj: linha(d.proj, 80) };
}

const passosDe = (c) => c.passos || { gerado: '', enviado: '', assinado: '', projeto: '' };
// o texto é uma lista de parágrafos; as lacunas ({{nome}}, {{valor}}...) são preenchidas pela tela
function paragrafos(v) {
  if (!Array.isArray(v) || !v.length || v.length > 300) falha('O texto do contrato precisa ter de 1 a 300 parágrafos.');
  const l = v.map((p) => texto(p, 6000)).filter(Boolean);
  if (!l.length) falha('O texto do contrato está vazio.');
  if (l.reduce((s, p) => s + p.length, 0) > 120000) falha('O texto do contrato é grande demais.', 413);
  return l;
}
// os nomes de projeto que a tela oferece: os dos contratos e os das Tarefas do escritório
function nomesDeProjeto(doc, quem) {
  let dasTarefas = [], arquivados = new Set();
  try { dasTarefas = require('./projetos').nomesDosProjetos(quem.caminhoEstado, quem.conta); arquivados = new Set(dasTarefas.arquivados); } catch (e) { /* sem Tarefas: só os contratos */ }
  // projeto arquivado sai da lista, também quando o nome vem de um contrato
  return [...new Set([...doc.contratos.map((c) => c.proj), ...dasTarefas].filter((p) => p && !arquivados.has(p)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
const paraTela = (doc, quem, hoje, extra) => ({ dados: { ...doc, anexos: undefined, rtConferir: rtConferir(doc) }, pessoas: pessoasDaTela(quem), eu: quem.id, hoje, projetos: nomesDeProjeto(doc, quem), rtsParaConferir: rtsParaConferir(doc, quem), ...extra });

function ver(caminhoEstado, conta, tokens, agora = Date.now()) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  return paraTela(comSaidasDaEquipe(ler(caminhoEstado, conta), quem), quem, hojeNoBrasil(agora));
}

// Uma operação: vale inteira ou não vale (o erro sai antes de gravar).
function mudar(caminhoEstado, conta, tokens, { op, dados } = {}, agora = Date.now()) {
  const quem = quemEsta(caminhoEstado, conta, tokens);
  if (!Object.prototype.hasOwnProperty.call(OPERACOES, op)) falha('Operação desconhecida.');
  const d = dados && typeof dados === 'object' ? dados : {};
  const doc = comSaidasDaEquipe(ler(caminhoEstado, conta), quem);
  const hoje = hojeNoBrasil(agora);
  const feito = OPERACOES[op](doc, d, quem, hoje);
  doc.rev += 1;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, quem, op, d);
  return paraTela(doc, quem, hoje, feito);
}

// ---------------- o lado de quem pede reembolso (qualquer pessoa da equipe, sem senha) ----------------
// Só sai o que é da própria pessoa: nada de contrato, comissão, conta ou pedido de colega. O admin recebe o aviso de que
// há pedido esperando; o VALOR só com a senha.
function meusDados(doc, quem, hoje) {
  const nomes = Object.fromEntries(quem.equipe.map((p) => [p.id, p.nome]));
  const comissoes = calculo.comissoes(doc);
  const meus = doc.reembolsos.filter((r) => r.quem === quem.id).map((r) => {
    const linhaDele = comissoes.find((x) => x.re === r.id);
    const pg = linhaDele && linhaDele.paga ? doc.pagamentos.find((x) => x.id === linhaDele.pg) : null;
    // o que já passou do dia 1º sai no próximo
    const entra = linhaDele && !linhaDele.paga ? (linhaDele.mes <= hoje.slice(0, 7) ? calculo.mesMais(hoje.slice(0, 7), 1) : linhaDele.mes) : '';
    return { id: r.id, tipo: r.tipo, desc: r.desc, valor: r.valor, data: r.data, proj: r.proj, sit: r.sit, motivo: r.motivo, anexo: r.anexo, pagoEm: pg ? pg.data : '', entra };
  }).reverse();
  const avisos = [];
  for (const r of doc.reembolsos) {
    if (quem.perfilAdmin && r.sit === 'conferir') avisos.push({ id: 'p|' + r.id, tipo: 'pediu', nome: nomes[r.quem] || '', tipoRe: r.tipo, valor: quem.admin ? r.valor : null, quando: r.criadoEm });
    else if (r.quem === quem.id && r.sit !== 'conferir' && !r.visto) avisos.push({ id: 'r|' + r.id, tipo: r.sit === 'ok' ? 'aprovado' : 'recusado', tipoRe: r.tipo, valor: r.valor, quando: r.criadoEm });
  }
  // Fora de `avisos` de propósito: o programa antigo só conhece os tipos de reembolso que já existem.
  // vencimentos (5, 3, 1 dia e no dia) para todo admin; o valor só com a senha
  const vencimentos = !quem.perfilAdmin ? [] : calculo.vencendo(doc, hoje, (id) => nomes[id] || '').slice(0, 60).map((x) => ({
    id: x.id, tipo: x.tipo, desc: x.desc, proj: x.proj || '', venc: x.venc, faltam: x.faltam, valor: quem.admin ? x.valor : null,
    contrato: x.contrato || '', parcelaId: x.parcelaId || '', np: x.np || 0, nParcelas: x.contrato ? ((doc.contratos.find((c) => c.id === x.contrato) || { parcelas: [] }).parcelas.length) : 0
  }));
  const rts = confereRt(doc, quem) ? rtsParaConferir(doc, quem).map((x) => ({ chave: x.chave, proj: x.proj, item: x.item, empresa: x.empresa, fechadoEm: x.fechadoEm })) : [];
  return { meus, avisos: avisos.reverse(), eu: quem.id, hoje, tipos: calculo.TIPOS_DE_REEMBOLSO, vencimentos, rts };
}
const vistaDeQuemPede = (caminhoEstado, conta, tokens, agora = Date.now()) => {
  const quem = quemDaEquipe(caminhoEstado, conta, tokens);
  return meusDados(comSaidasDaEquipe(ler(caminhoEstado, conta), quem), quem, hojeNoBrasil(agora));
};

const PEDIDOS = {
  'reembolso.pedir'(doc, d, quem, hoje) {
    if (doc.reembolsos.length >= LIMITES.reembolsos) falha('Reembolsos demais.');
    if (doc.reembolsos.filter((r) => r.quem === quem.id && r.sit === 'conferir').length >= 100) falha('Há muitos pedidos seus esperando conferir.');
    // por aqui ninguém aprova o próprio pedido, seja quem for, nem usa anexo de outra pessoa
    doc.reembolsos.push({ id: novoId('rb'), quem: quem.id, ...camposDoReembolso(d, hoje), anexo: exigirAnexo(doc, d.anexo, { ...quem, admin: false }), sit: 'conferir', motivo: '', visto: true, criadoEm: new Date().toISOString() });
  },
  'reembolso.cancelar'(doc, d, quem) {
    const r = doc.reembolsos.find((x) => x.id === d.id && x.quem === quem.id) || falha('Pedido não encontrado.', 404);
    if (r.sit === 'ok') falha('Este pedido já foi aprovado. Só o escritório pode excluir.', 409); // recusado: quem pediu apaga da lista
    doc.reembolsos = doc.reembolsos.filter((x) => x !== r);
    return { apagar: esquecerAnexo(doc, r.anexo) };
  },
  visto(doc, d, quem) { for (const r of doc.reembolsos) if (r.quem === quem.id && r.sit !== 'conferir') r.visto = true; }
};
function pedir(caminhoEstado, conta, tokens, { op, dados } = {}, agora = Date.now()) {
  const quem = quemDaEquipe(caminhoEstado, conta, tokens);
  if (!Object.prototype.hasOwnProperty.call(PEDIDOS, op)) falha('Operação desconhecida.');
  const d = dados && typeof dados === 'object' ? dados : {};
  const doc = ler(caminhoEstado, conta);
  const hoje = hojeNoBrasil(agora);
  const feito = PEDIDOS[op](doc, d, quem, hoje);
  doc.rev += 1;
  gravar(caminhoEstado, conta, doc);
  anotar(caminhoEstado, conta, quem, op, d);
  return { ...meusDados(doc, quem, hoje), ...feito };
}

// Antes de guardar um arquivo: quem é, que tipo é e a chave onde ele vai ficar.
function prepararAnexo(caminhoEstado, conta, tokens, buffer) {
  const quem = quemDaEquipe(caminhoEstado, conta, tokens);
  const extensao = tipoDoAnexo(buffer);
  if (!extensao) falha('Envie uma foto (JPG, PNG ou WebP) ou um PDF.');
  if (buffer.length > LIMITES.anexoBytes) falha('O arquivo passa de 10 MB.', 413);
  if (ler(caminhoEstado, conta).anexos.length >= LIMITES.anexos) falha('Anexos demais.');
  return { quem, chave: novaChaveDeAnexo(conta, extensao), mime: TIPOS_DE_ANEXO[extensao] };
}
// Depois de guardado: anota de quem é. Devolve os envios antigos que ninguém usou, para apagar.
function registrarAnexo(caminhoEstado, conta, pessoaId, chave, agora = Date.now()) {
  const doc = ler(caminhoEstado, conta);
  const emUso = anexosEmUso(doc);
  const sobras = doc.anexos.filter((a) => !emUso.has(a.k) && agora - a.em > 24 * 60 * 60 * 1000).map((a) => a.k);
  doc.anexos = [...doc.anexos.filter((a) => !sobras.includes(a.k)), { k: chave, p: pessoaId, em: agora }];
  gravar(caminhoEstado, conta, doc);
  return sobras;
}
// para o espaço em GB e para apagar com a conta. Arquivo ilegível não pode travar o resto da conta.
function chavesDaConta(caminhoEstado, conta) {
  try {
    const re = chaveDoAnexo(conta);
    return ler(caminhoEstado, conta).anexos.map((a) => a.k).filter((k) => re.test(k));
  } catch (e) { console.error('Financeiro, lista de anexos:', e.message); return []; }
}

// Conta apagada por vencimento: some tudo.
function apagarConta(caminhoEstado, conta) {
  const dir = pastaDaConta(caminhoEstado, conta);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

module.exports = { ErroFinanceiro, LIMITES, pasta, ler, gravar, anotar, quemDaEquipe, quemEsta, ver, mudar, vistaDeQuemPede, pedir, prepararAnexo, registrarAnexo, chavesDaConta, chaveDoAnexo, apagarConta, hojeNoBrasil };
