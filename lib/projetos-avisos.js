// lib/projetos-avisos.js -- os avisos das TAREFAS que vão para o sino: "colocou você", "está liberada", as marcações com @ e o
// resumo do dia. Só contas: quem lê e grava os arquivos é lib/projetos.js. As datas saem do MESMO cálculo da tela (calculo.js).
//
// O aviso mora na própria tarefa (campo `avisos`: um por pessoa e tipo, sempre o mais novo) e só vale enquanto for verdade: tarefa
// concluída, pessoa que saiu dela ou tarefa anterior reaberta fazem o aviso sumir sem ninguém apagar nada.
const crypto = require('crypto');
const calculo = require('../public/projetos/calculo.js');
const { deServidor } = require('../public/projetos/sincronia.js');

// o projeto do servidor no formato em que a tela calcula
function montar(doc) {
  const numeros = new Map();
  const numero = (sid) => { if (!numeros.has(sid)) numeros.set(sid, numeros.size + 1); return numeros.get(sid); };
  return deServidor(doc, { numero, url: () => '', marcado: () => '' });
}
const porSid = (P) => new Map([...P.etapas, ...P.tarefas].map((x) => [x.sid, x]));
const conclui = (op) => !!op && !!op.campos && ((op.op === 'tarefa.mudar' && op.campos.feita === true) || (op.op === 'etapa.mudar' && op.campos.status === 'feito'));
const mexeEmQuem = (op) => !!op && !!op.campos && op.campos.resps !== undefined && ['tarefa.criar', 'tarefa.mudar', 'etapa.mudar'].includes(op.op);

// ---------------- criar os avisos
// uma foto de antes da mudança (null = nada nela gera aviso)
function antes(doc, operacoes, hoje, quemFaz) {
  if (doc.modelo) return null;
  const alvos = [...new Set(operacoes.filter(mexeEmQuem).map((op) => op.id))], concluiu = operacoes.some(conclui);
  if (!alvos.length && !concluiu) return null;
  calculo.fixar(hoje, quemFaz);
  const P = montar(doc);
  return calculo.noProjeto(P, () => {
    const itens = porSid(P);
    return {
      concluiu, quem: new Map(alvos.map((id) => [id, itens.has(id) ? [...calculo.respsDe(itens.get(id))] : []])),
      // as que estavam esperando outra terminar, e as que já estavam prontas (para saber qual terminou agora)
      presas: new Set(concluiu ? [...P.etapas, ...calculo.vivas()].filter(calculo.presa).map((x) => x.sid) : []),
      prontas: new Set([...itens.values()].filter((x) => calculo.prontaDe(x)).map((x) => x.sid))
    };
  });
}
function depois(doc, foto, autor, agora, hoje, quemFaz) {
  if (!foto) return;
  calculo.fixar(hoje, quemFaz);
  const P = montar(doc), donos = new Map([...doc.etapas, ...doc.tarefas].map((x) => [x.id, x]));
  const por = (sid, tipo, pessoas, ant) => {
    const x = donos.get(sid);
    pessoas.filter((p) => p !== autor && doc.pessoas.includes(p)).forEach((para) => {
      x.avisos = (x.avisos || []).filter((a) => !(a.tipo === tipo && a.para === para));
      x.avisos.push({ id: 'v_' + crypto.randomBytes(6).toString('hex'), tipo, para, por: autor, em: agora, lido: false, ...(ant ? { ant } : {}) });
    });
  };
  calculo.noProjeto(P, () => {
    const itens = porSid(P);
    foto.quem.forEach((eram, sid) => {
      const x = itens.get(sid);
      if (!x || x.removida) return;
      const sao = calculo.respsDe(x), dono = donos.get(sid);
      if (dono.avisos) dono.avisos = dono.avisos.filter((a) => a.tipo !== 'posto' || sao.includes(a.para));
      if (!calculo.prontaDe(x)) por(sid, 'posto', sao.filter((p) => !eram.includes(p)));
    });
    if (!foto.concluiu) return;
    const agoraPronta = (x) => calculo.prontaDe(x) && !foto.prontas.has(x.sid);
    [...P.etapas, ...calculo.vivas()].forEach((x) => {
      if (!foto.presas.has(x.sid) || !calculo.liberada(x)) return;
      const dono = donos.get(x.sid);
      if (dono.avisos) dono.avisos = dono.avisos.filter((v) => v.tipo !== 'livre'); // reaberta e concluída de novo: o aviso de antes não volta
      if (calculo.prontaDe(x) || calculo.comecou(x)) return;
      const ant = calculo.anteriores(x).find(agoraPronta);
      por(x.sid, 'livre', calculo.interessados(x), ant && ant.nome);
    });
  });
}

// ---------------- ler os avisos
// tudo o que um projeto tem a dizer a cada pessoa hoje (quem chama guarda o resultado até o projeto ou o dia mudar)
function doProjeto(doc, hoje, quemFaz) {
  calculo.fixar(hoje, quemFaz);
  const P = montar(doc);
  return calculo.noProjeto(P, () => {
    const avisos = [], faltas = [];
    const itens = [...P.etapas, ...calculo.vivas()];
    for (const x of itens) {
      const base = { projetoId: doc.id, projetoNome: doc.nome, tarefaId: x.sid, tarefaNome: x.nome };
      const novo = (a) => avisos.push({ ...base, ...a, id: `${doc.id}:${x.sid}:${a.id}` });
      x.comentarios.forEach((c) => c.marcados.filter((p) => p !== c.quem).forEach((para) => novo({ id: c.sid, tipo: 'arroba', para, de: c.quem, quando: +c.quando || 0, lida: c.lidoPor.includes(para) })));
      x.avisos.filter((a) => calculo.avisoVale(x, a)).forEach((a) => novo({ id: a.id, tipo: a.tipo, para: a.para, de: a.por, quando: Date.parse(a.em) || 0, lida: !!a.lido, ant: a.ant || '' }));
      if (x.ehEtapa || calculo.rodadaAberta(x) || calculo.pausaAberta(x)) continue; // com o cliente ou parada: não cobra prazo
      const data = x.feita ? '' : calculo.prazoDe(x), grupo = data && calculo.qualGrupo(data);
      if (!['atrasadas', 'hoje'].includes(grupo)) continue;
      const para = doc.pessoas.filter((p) => calculo.faltaPara(x, p));
      if (para.length) faltas.push({ ...base, grupo, data, para, mae: x.etapa === null ? '' : P.etapas[x.etapa].nome });
    }
    return { pessoas: [...doc.pessoas], ...(doc.pessoal ? { pessoal: doc.pessoal } : {}), avisos, faltas };
  });
}

const LIMITE = 40;
function juntar(partes, eu, hoje, nomeDe) {
  const semPara = ({ para, ...x }) => x;
  const avisos = partes.flatMap((p) => p.avisos).filter((a) => a.para === eu).map((a) => ({ ...semPara(a), nomeDe: nomeDe(a.de) }));
  avisos.sort((a, b) => (a.lida - b.lida) || (b.quando - a.quando)); // os não lidos primeiro, depois os mais novos
  const faltas = partes.flatMap((p) => p.faltas).filter((f) => f.para.includes(eu)).sort((a, b) => a.data.localeCompare(b.data));
  const doGrupo = (g) => faltas.filter((f) => f.grupo === g);
  const lista = (g) => doGrupo(g).slice(0, LIMITE).map(semPara);
  return {
    eu, avisos: avisos.slice(0, LIMITE),
    resumo: { dia: hoje, atrasadas: doGrupo('atrasadas').length, hoje: doGrupo('hoje').length, tarefas: [...lista('hoje'), ...lista('atrasadas')] }
  };
}

module.exports = { antes, depois, doProjeto, juntar };
