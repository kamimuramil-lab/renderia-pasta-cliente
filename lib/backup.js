// lib/backup.js
// Backup do arquivo de dados da Pasta do Cliente (dados-galerias.json) no Cloudflare R2, em pasta própria do bucket
// (_backups_sistema/pasta-cliente/), SEM misturar com as fotos dos clientes. Um backup por dia (o primeiro que for possível no dia),
// guardando os 60 mais recentes; antes de excluir uma Pasta do Cliente inteira sai mais um, na hora ("antes-de-excluir").
// O backup tem só TEXTO (dados, comentários, orçamentos, senhas já criptografadas): as fotos moram no próprio R2.
// Nunca faz backup de um arquivo ilegível (senão o backup bom seria trocado por um estragado).
// Privacidade: o dado apagado do sistema ainda existe nos backups por até 60 dias -- isso precisa constar na política de privacidade.
const fs = require('fs');
const path = require('path');
const storage = require('./storage');

const PREFIXO = '_backups_sistema/pasta-cliente/';
const MANTER = 60;

const doisDigitos = (n) => String(n).padStart(2, '0');
const dataUTC = (d) => `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())}`;
const nomeDoDia = (d) => `${PREFIXO}estado-${dataUTC(d)}.json`;
const nomeAvulso = (d, motivo) => `${PREFIXO}estado-${d.toISOString().replace(/[:.]/g, '-')}-${String(motivo || 'manual').replace(/[^a-z0-9-]/gi, '')}.json`;

function lerArquivoValido(caminhoEstado) {
  if (!fs.existsSync(caminhoEstado)) return null; // ainda não há dados: nada pra guardar
  const texto = fs.readFileSync(caminhoEstado, 'utf8');
  JSON.parse(texto); // lança se estiver estragado
  return Buffer.from(texto, 'utf8');
}

async function limparAntigos(manter = MANTER) {
  const lista = (await storage.listarArquivos(PREFIXO)).sort((a, b) => (a.chave < b.chave ? 1 : -1)); // mais novos primeiro (a data está no nome)
  const apagar = lista.slice(manter);
  for (const a of apagar) { try { await storage.excluirArquivo(a.chave); } catch (e) { console.error('Backup: não consegui apagar o antigo', a.chave, e.message); } }
  return apagar.length;
}

// Faz o backup do dia se ainda não existe. -> { criado, chave }
async function garantirBackupDoDia(caminhoEstado, agora = new Date()) {
  const chave = nomeDoDia(agora);
  const existentes = await storage.listarArquivos(PREFIXO);
  if (existentes.some((a) => a.chave === chave)) return { criado: false, chave };
  const conteudo = lerArquivoValido(caminhoEstado);
  if (!conteudo) return { criado: false, chave, semDados: true };
  await storage.salvarArquivo(chave, conteudo, 'application/json');
  await limparAntigos();
  return { criado: true, chave };
}

// Backup na hora (antes de algo sem volta, como excluir uma Pasta do Cliente). -> { chave }
async function criarAgora(caminhoEstado, motivo, agora = new Date()) {
  const conteudo = lerArquivoValido(caminhoEstado);
  if (!conteudo) return { chave: null };
  const chave = nomeAvulso(agora, motivo);
  await storage.salvarArquivo(chave, conteudo, 'application/json');
  return { chave };
}

async function listar() {
  return (await storage.listarArquivos(PREFIXO)).sort((a, b) => (a.chave < b.chave ? 1 : -1));
}

// A EQUIPE mora em arquivos separados (um por escritório): vai junto num só backup por dia, em pasta própria. CPF e dados bancários
// já estão cifrados dentro dos arquivos. -> { criado, chave }
const PREFIXO_EQUIPE = '_backups_sistema/pasta-cliente-equipe/';
async function garantirBackupDaEquipe(caminhoEstado, agora = new Date()) {
  const pasta = path.join(path.dirname(caminhoEstado), 'equipes');
  const chave = `${PREFIXO_EQUIPE}equipes-${dataUTC(agora)}.json`;
  if (!fs.existsSync(pasta)) return { criado: false, chave, semDados: true };
  const existentes = await storage.listarArquivos(PREFIXO_EQUIPE);
  if (existentes.some((a) => a.chave === chave)) return { criado: false, chave };
  const tudo = {};
  for (const nome of fs.readdirSync(pasta).filter((n) => n.endsWith('.json'))) {
    try { tudo[nome] = JSON.parse(fs.readFileSync(path.join(pasta, nome), 'utf8')); } catch (e) { console.error('Backup da equipe: arquivo ilegível fora:', nome); }
  }
  if (!Object.keys(tudo).length) return { criado: false, chave, semDados: true };
  await storage.salvarArquivo(chave, Buffer.from(JSON.stringify(tudo), 'utf8'), 'application/json');
  const sobram = (await storage.listarArquivos(PREFIXO_EQUIPE)).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(MANTER);
  for (const a of sobram) { try { await storage.excluirArquivo(a.chave); } catch (e) { console.error('Backup: não consegui apagar o antigo', a.chave, e.message); } }
  return { criado: true, chave };
}

// Os PROJETOS também são arquivos separados (um por projeto, numa pasta por escritório): um só backup por dia, com o histórico.
const PREFIXO_PROJETOS = '_backups_sistema/pasta-cliente-projetos/';
async function garantirBackupDosProjetos(caminhoEstado, agora = new Date()) {
  const pasta = path.join(path.dirname(caminhoEstado), 'projetos');
  const chave = `${PREFIXO_PROJETOS}projetos-${dataUTC(agora)}.json`;
  if (!fs.existsSync(pasta)) return { criado: false, chave, semDados: true };
  const existentes = await storage.listarArquivos(PREFIXO_PROJETOS);
  if (existentes.some((a) => a.chave === chave)) return { criado: false, chave };
  const tudo = {};
  const juntar = (dir, rel) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const nome = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory() && rel && item.name === 'copias') continue; // "como estava antes de voltar" (projetos-copias.js): só deste servidor
      if (item.isDirectory()) juntar(path.join(dir, item.name), nome);
      else if (item.name.endsWith('.json')) {
        try { tudo[nome] = JSON.parse(fs.readFileSync(path.join(dir, item.name), 'utf8')); } catch (e) { console.error('Backup dos projetos: arquivo ilegível fora:', nome); }
      } else if (item.name.endsWith('.historico.jsonl')) tudo[nome] = fs.readFileSync(path.join(dir, item.name), 'utf8');
    }
  };
  juntar(pasta, '');
  if (!Object.keys(tudo).length) return { criado: false, chave, semDados: true };
  await storage.salvarArquivo(chave, Buffer.from(JSON.stringify(tudo), 'utf8'), 'application/json');
  const sobram = (await storage.listarArquivos(PREFIXO_PROJETOS)).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(MANTER);
  for (const a of sobram) { try { await storage.excluirArquivo(a.chave); } catch (e) { console.error('Backup: não consegui apagar o antigo', a.chave, e.message); } }
  return { criado: true, chave };
}

// As notas "Só minhas" (lib/notas-minhas.js): um arquivo por pessoa, numa pasta por escritório. Também um só backup por dia.
const PREFIXO_NOTAS_MINHAS = '_backups_sistema/pasta-cliente-notas-minhas/';
async function garantirBackupDasNotasMinhas(caminhoEstado, agora = new Date()) {
  const pasta = path.join(path.dirname(caminhoEstado), 'notas-minhas');
  const chave = `${PREFIXO_NOTAS_MINHAS}notas-minhas-${dataUTC(agora)}.json`;
  if (!fs.existsSync(pasta)) return { criado: false, chave, semDados: true };
  const existentes = await storage.listarArquivos(PREFIXO_NOTAS_MINHAS);
  if (existentes.some((a) => a.chave === chave)) return { criado: false, chave };
  const tudo = {};
  for (const conta of fs.readdirSync(pasta, { withFileTypes: true }).filter((i) => i.isDirectory())) {
    for (const nome of fs.readdirSync(path.join(pasta, conta.name)).filter((n) => n.endsWith('.json'))) {
      try { tudo[`${conta.name}/${nome}`] = JSON.parse(fs.readFileSync(path.join(pasta, conta.name, nome), 'utf8')); } catch (e) { console.error('Backup das notas pessoais: arquivo ilegível fora:', nome); }
    }
  }
  if (!Object.keys(tudo).length) return { criado: false, chave, semDados: true };
  await storage.salvarArquivo(chave, Buffer.from(JSON.stringify(tudo), 'utf8'), 'application/json');
  const sobram = (await storage.listarArquivos(PREFIXO_NOTAS_MINHAS)).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(MANTER);
  for (const a of sobram) { try { await storage.excluirArquivo(a.chave); } catch (e) { console.error('Backup: não consegui apagar o antigo', a.chave, e.message); } }
  return { criado: true, chave };
}

// O Financeiro (lib/financeiro.js): um arquivo por escritório. Os valores já vão como estão no disco. Também um só backup por dia.
const PREFIXO_FINANCEIRO = '_backups_sistema/pasta-cliente-financeiro/';
async function garantirBackupDoFinanceiro(caminhoEstado, agora = new Date()) {
  const pasta = path.join(path.dirname(caminhoEstado), 'financeiro');
  const chave = `${PREFIXO_FINANCEIRO}financeiro-${dataUTC(agora)}.json`;
  if (!fs.existsSync(pasta)) return { criado: false, chave, semDados: true };
  const existentes = await storage.listarArquivos(PREFIXO_FINANCEIRO);
  if (existentes.some((a) => a.chave === chave)) return { criado: false, chave };
  const tudo = {};
  for (const conta of fs.readdirSync(pasta, { withFileTypes: true }).filter((i) => i.isDirectory())) {
    // o dinheiro e as propostas são dois arquivos: a falta de um não tira o outro
    for (const [nome, chaveNoBackup] of [['dados.json', conta.name], ['propostas.json', conta.name + '/propostas']]) {
      const arq = path.join(pasta, conta.name, nome);
      if (!fs.existsSync(arq)) continue;
      try { tudo[chaveNoBackup] = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { console.error('Backup do financeiro: arquivo ilegível fora:', conta.name, nome); }
    }
  }
  if (!Object.keys(tudo).length) return { criado: false, chave, semDados: true };
  await storage.salvarArquivo(chave, Buffer.from(JSON.stringify(tudo), 'utf8'), 'application/json');
  const sobram = (await storage.listarArquivos(PREFIXO_FINANCEIRO)).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(MANTER);
  for (const a of sobram) { try { await storage.excluirArquivo(a.chave); } catch (e) { console.error('Backup: não consegui apagar o antigo', a.chave, e.message); } }
  return { criado: true, chave };
}

// Liga a rotina: confere logo depois de subir e de 6 em 6 horas (o servidor reinicia a cada atualização; assim o dia nunca fica sem backup).
function iniciarRotina(caminhoEstado, { intervaloMs = 6 * 60 * 60 * 1000, primeiroEm = 45 * 1000, log = console } = {}) {
  const rodar = async () => {
    try {
      const r = await garantirBackupDoDia(caminhoEstado);
      if (r.criado) log.log('Backup do dia criado:', r.chave);
    } catch (e) { log.error('Backup do dia FALHOU:', e.message); }
    try {
      const r = await garantirBackupDaEquipe(caminhoEstado);
      if (r.criado) log.log('Backup da equipe criado:', r.chave);
    } catch (e) { log.error('Backup da equipe FALHOU:', e.message); }
    try {
      const r = await garantirBackupDosProjetos(caminhoEstado);
      if (r.criado) log.log('Backup dos projetos criado:', r.chave);
    } catch (e) { log.error('Backup dos projetos FALHOU:', e.message); }
    try {
      const r = await garantirBackupDasNotasMinhas(caminhoEstado);
      if (r.criado) log.log('Backup das notas pessoais criado:', r.chave);
    } catch (e) { log.error('Backup das notas pessoais FALHOU:', e.message); }
    try {
      const r = await garantirBackupDoFinanceiro(caminhoEstado);
      if (r.criado) log.log('Backup do financeiro criado:', r.chave);
    } catch (e) { log.error('Backup do financeiro FALHOU:', e.message); }
  };
  const t1 = setTimeout(rodar, primeiroEm);
  const t2 = setInterval(rodar, intervaloMs);
  if (t1.unref) { t1.unref(); t2.unref(); } // não segura o processo aberto (testes)
  return { parar() { clearTimeout(t1); clearInterval(t2); }, rodar };
}

module.exports = { PREFIXO, MANTER, garantirBackupDoDia, criarAgora, limparAntigos, listar, iniciarRotina, nomeDoDia, garantirBackupDaEquipe, garantirBackupDosProjetos, PREFIXO_EQUIPE, PREFIXO_PROJETOS, PREFIXO_NOTAS_MINHAS, garantirBackupDoFinanceiro, PREFIXO_FINANCEIRO };
