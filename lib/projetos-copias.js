// lib/projetos-copias.js -- voltar UM projeto de tarefas para como estava na cópia de segurança de um dia (lib/backup.js guarda uma por
// dia, 60 dias). Só o admin, só o projeto aberto e só da própria conta: o arquivo do dia tem todas as contas, e daqui só sai a da pessoa.
// Antes de voltar, o projeto como está agora fica guardado na pasta "copias" (as 5 últimas), e também pode ser escolhido.
const fs = require('fs');
const path = require('path');
const backup = require('./backup');
const storage = require('./storage');
const projetos = require('./projetos');
const equipe = require('./equipe');
const { ErroProjeto } = projetos;

const GUARDAR = 5;
const DIA = /^\d{4}-\d{2}-\d{2}$/, GUARDADA = /^antes-(\d{13})$/;
const pastaDasCopias = (caminho, conta) => path.join(projetos.pastaDaConta(caminho, conta), 'copias');
const guardadas = (caminho, conta, id) => {
  const pasta = pastaDasCopias(caminho, conta);
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta).map((n) => n.match(/^(.+)\.(\d{13})\.json$/)).filter((m) => m && m[1] === id).map((m) => ({ arquivo: path.join(pasta, m[0]), em: Number(m[2]) })).sort((a, b) => b.em - a.em);
};
const oAdmin = (caminho, conta, tokens, id) => {
  const quem = projetos.quemEsta(caminho, conta, tokens);
  const doc = projetos.abrir(caminho, conta, quem, id);
  projetos.exigirAdmin(quem, 'voltar para uma cópia de segurança');
  return { quem, doc };
};

async function listar(caminho, conta, tokens, id) {
  oAdmin(caminho, conta, tokens, id);
  const dias = (await storage.listarArquivos(backup.PREFIXO_PROJETOS)).map((a) => ({ qual: (a.chave.match(/projetos-(\d{4}-\d{2}-\d{2})\.json$/) || [])[1], em: new Date(a.modificadoEm).toISOString() }));
  return {
    dias: dias.filter((d) => d.qual).sort((a, b) => (a.qual < b.qual ? 1 : -1)),
    guardadas: guardadas(caminho, conta, id).map((g) => ({ qual: 'antes-' + g.em, em: new Date(g.em).toISOString() }))
  };
}
async function ler(caminho, conta, id, qual) {
  let doc = null, em = '';
  if (GUARDADA.test(qual)) {
    const g = guardadas(caminho, conta, id).find((x) => 'antes-' + x.em === qual);
    if (g) { doc = JSON.parse(fs.readFileSync(g.arquivo, 'utf8')); em = new Date(g.em).toISOString(); }
  } else if (DIA.test(qual)) {
    const chave = `${backup.PREFIXO_PROJETOS}projetos-${qual}.json`;
    const achado = (await storage.listarArquivos(backup.PREFIXO_PROJETOS)).find((a) => a.chave === chave);
    if (achado) {
      em = new Date(achado.modificadoEm).toISOString(); // a hora de verdade: o nome do arquivo está no fuso de Londres (21 h daqui já é o dia seguinte)
      const tudo = JSON.parse((await storage.lerArquivo(chave)).toString('utf8'));
      const nome = `${equipe.idConta(conta)}/${id}.json`;
      doc = Object.prototype.hasOwnProperty.call(tudo, nome) ? tudo[nome] : null;
    }
  }
  if (!doc || doc.id !== id || !Array.isArray(doc.etapas) || !Array.isArray(doc.tarefas)) throw new ErroProjeto('Este projeto ainda não tinha tarefas nessa cópia. Escolha outro dia.', 404, { semCopia: true });
  return { doc, em };
}
// o que havia na cópia, para a pessoa conferir antes
const contar = (doc) => {
  const vivas = doc.tarefas.filter((t) => !t.removida);
  return { tarefas: vivas.length, feitas: vivas.filter((t) => t.feita).length, comentarios: [...doc.etapas, ...vivas].reduce((s, x) => s + (x.comentarios || []).length, 0) };
};
async function ver(caminho, conta, tokens, id, qual) {
  const { doc } = oAdmin(caminho, conta, tokens, id);
  return { copia: contar((await ler(caminho, conta, id, String(qual))).doc), agora: contar(doc) };
}
async function voltar(caminho, conta, tokens, id, qual) {
  oAdmin(caminho, conta, tokens, id);
  const { doc: copia, em: daCopia } = await ler(caminho, conta, id, String(qual));
  // daqui para baixo nada espera: entre guardar o de agora e gravar a cópia, ninguém consegue salvar no meio
  const { quem, doc: atual } = oAdmin(caminho, conta, tokens, id);
  const pasta = pastaDasCopias(caminho, conta);
  fs.mkdirSync(pasta, { recursive: true });
  let em = Date.now();
  while (fs.existsSync(path.join(pasta, `${id}.${em}.json`))) em += 1;
  fs.writeFileSync(path.join(pasta, `${id}.${em}.json`), JSON.stringify(atual));
  projetos.gravar(caminho, conta, { ...copia, nome: atual.nome, rev: atual.rev + 1 }); // rev maior: as outras telas abertas percebem
  projetos.anotar(caminho, conta, id, quem, [{ op: 'projeto.copia', nome: daCopia }]);
  for (const velha of guardadas(caminho, conta, id).slice(GUARDAR)) fs.rmSync(velha.arquivo, { force: true });
  return { guardada: 'antes-' + em };
}
module.exports = { listar, ver, voltar, GUARDAR };
