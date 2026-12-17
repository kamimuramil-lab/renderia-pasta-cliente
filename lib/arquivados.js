// lib/arquivados.js -- quais projetos a conta ARQUIVOU no programa. Arquivar era só de cada computador; aqui a lista vale para o escritório:
// o dashboard mostra numa aba à parte, e as tarefas e as notas desses projetos saem das listas gerais. Vale a mudança mais nova (hora dela).
// Nada de projeto, tarefa ou nota é apagado ou mudado: é só uma marca. Um arquivo por conta, ao lado dos outros dados.
'use strict';
const fs = require('fs');
const path = require('path');
const equipe = require('./equipe');

const MAXIMO = 3000;
const idValido = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v) && v !== '__proto__';
const arquivoDaConta = (caminhoEstado, conta) => path.join(path.dirname(caminhoEstado), 'arquivados', equipe.idConta(conta) + '.json');
function ler(caminhoEstado, conta) {
  try {
    const d = JSON.parse(fs.readFileSync(arquivoDaConta(caminhoEstado, conta), 'utf8'));
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Lista de arquivados ilegível:', e.message);
    return {};
  }
}
// recebe o que este computador sabe ({ id: { arquivado, em } }) e devolve a lista da conta. "em" vazio = marca antiga, sem hora: só entra
// se a conta ainda não tem nada sobre o projeto.
function juntar(caminhoEstado, conta, projetos) {
  const lista = ler(caminhoEstado, conta);
  let mudou = false;
  for (const [id, v] of Object.entries(projetos && typeof projetos === 'object' ? projetos : {}).slice(0, MAXIMO)) {
    if (!idValido(id) || !v || typeof v !== 'object') continue;
    const em = /^\d{4}-\d{2}-\d{2}T[\d:.]{8,12}Z$/.test(String(v.em)) ? String(v.em) : '';
    // relógio adiantado de um computador não pode travar a marca para sempre
    const hora = em > new Date(Date.now() + 5 * 60000).toISOString() ? new Date().toISOString() : em;
    const tem = Object.prototype.hasOwnProperty.call(lista, id) ? lista[id] : null;
    if (tem ? !(hora > tem.em) : Object.keys(lista).length >= MAXIMO) continue;
    lista[id] = { arquivado: v.arquivado === true, em: hora };
    mudou = true;
  }
  if (mudou) {
    const arq = arquivoDaConta(caminhoEstado, conta), tmp = arq + '.tmp';
    fs.mkdirSync(path.dirname(arq), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(lista));
    fs.renameSync(tmp, arq);
  }
  return lista;
}
const ids = (caminhoEstado, conta) => new Set(Object.entries(ler(caminhoEstado, conta)).filter(([, v]) => v && v.arquivado).map(([k]) => k));
module.exports = { ler, juntar, ids };
