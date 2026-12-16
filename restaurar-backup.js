// Restaura um backup da Pasta do Cliente. Rodar no servidor (Render > Shell), com as variáveis do R2 já presentes.
//   node restaurar-backup.js                      -> lista os backups de tudo (mais novo primeiro)
//   node restaurar-backup.js <chave-do-backup>    -> põe o backup no lugar dos dados atuais
//   node restaurar-backup.js <chave> <trecho>     -> só os arquivos com esse trecho no nome (projetos, equipe e notas pessoais)
// Há quatro: os dados das galerias (um arquivo só), os projetos (tarefas), a equipe e as notas "Só minhas" (uma pasta cada).
// O que estava lá NÃO é jogado fora: vira "<nome>.antes-da-restauracao-<data>". Depois de restaurar, reinicie o serviço no Render.
// Para voltar UM projeto de tarefas não precisa disto: o admin faz pelo programa, em Histórico > Cópias de segurança.
const fs = require('fs');
const path = require('path');
const storage = require('./lib/storage');
const backup = require('./lib/backup');
const galeria = require('./lib/galeria');

const PASTAS = [[backup.PREFIXO_PROJETOS, 'projetos', 'projetos (tarefas)'], [backup.PREFIXO_EQUIPE, 'equipes', 'equipe'], [backup.PREFIXO_NOTAS_MINHAS, 'notas-minhas', 'notas pessoais']];
const carimbo = () => new Date().toISOString().replace(/[:.]/g, '-');

function restaurarPasta(raiz, conteudo, trecho) {
  const arquivos = JSON.parse(conteudo.toString('utf8'));
  // só nomes simples, dentro da pasta: conferido ANTES de mexer em qualquer coisa
  for (const nome of Object.keys(arquivos)) if (!nome.split('/').every((p) => /^[\w-][\w.-]*$/.test(p)) || !/\.jsonl?$/.test(nome)) throw new Error('O backup tem um nome de arquivo inesperado: ' + nome);
  const nomes = Object.keys(arquivos).filter((n) => !trecho || n.includes(trecho));
  if (!nomes.length) throw new Error(trecho ? `Nenhum arquivo com "${trecho}" nesse backup.` : 'O backup está vazio.');
  const guardada = `${raiz}.antes-da-restauracao-${carimbo()}`;
  if (fs.existsSync(raiz)) fs.cpSync(raiz, guardada, { recursive: true });
  for (const nome of nomes) {
    const destino = path.join(raiz, nome), temporario = destino + '.tmp-restauracao';
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(temporario, typeof arquivos[nome] === 'string' ? arquivos[nome] : JSON.stringify(arquivos[nome]));
    fs.renameSync(temporario, destino);
    fs.rmSync(destino + '.bak', { force: true }); // a reserva era do arquivo que saiu
  }
  return { nomes, guardada };
}

(async () => {
  const [chave, trecho] = process.argv.slice(2);
  if (!chave) {
    const lista = await backup.listar();
    if (!lista.length) console.log('Nenhum backup das galerias encontrado.');
    lista.forEach((b) => console.log(b.chave, ' ', new Date(b.modificadoEm).toISOString()));
    for (const [prefixo, , nome] of PASTAS) {
      const outros = (await storage.listarArquivos(prefixo)).sort((a, b) => (a.chave < b.chave ? 1 : -1));
      console.log(`\n${nome}: ${outros.length || 'nenhum'}`);
      outros.forEach((b) => console.log(b.chave, ' ', new Date(b.modificadoEm).toISOString()));
    }
    console.log('\nPara restaurar: node restaurar-backup.js <chave>');
    return;
  }
  const destino = galeria.caminhoPadrao();
  const pasta = PASTAS.find(([prefixo]) => chave.startsWith(prefixo));
  if (pasta) {
    const r = restaurarPasta(path.join(path.dirname(destino), pasta[1]), await storage.lerArquivo(chave), trecho);
    console.log(`Restaurado: ${chave} (${r.nomes.length} arquivo(s) de ${pasta[2]}). O que estava lá ficou em ${r.guardada}\nReinicie o serviço no Render para valer.`);
    return;
  }
  if (!chave.startsWith(backup.PREFIXO)) throw new Error('Essa chave não é de um backup da Pasta do Cliente.');
  const conteudo = await storage.lerArquivo(chave);
  const estado = JSON.parse(conteudo.toString('utf8')); // confere que é um JSON de verdade antes de mexer em qualquer coisa
  if (!Array.isArray(estado.galerias)) throw new Error('O backup não parece ser o arquivo de dados da Pasta do Cliente.');
  if (fs.existsSync(destino)) fs.copyFileSync(destino, `${destino}.antes-da-restauracao-${carimbo()}`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, conteudo);
  console.log(`Restaurado: ${chave} (${estado.galerias.length} galeria(s)) -> ${destino}\nReinicie o serviço no Render para valer.`);
})().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
