// lib/projetos-prazos.js -- como está cada projeto em relação aos prazos (aba "Prazos" do dashboard). Só contas; as datas saem do
// MESMO cálculo da tela das Tarefas (public/projetos/calculo.js). Quem lê os arquivos é lib/projetos.js.
//   situacao: concluido | atrasado | parado | cliente | dia | sem (sem tarefa mãe programada)
const calculo = require('../public/projetos/calculo.js');
const { deServidor } = require('../public/projetos/sincronia.js');

function doProjeto(doc, hoje, quemFaz) {
  calculo.fixar(hoje, quemFaz);
  const numeros = new Map(), numero = (sid) => { if (!numeros.has(sid)) numeros.set(sid, numeros.size + 1); return numeros.get(sid); };
  const P = deServidor(doc, { numero, url: () => '', marcado: () => '' });
  return calculo.noProjeto(P, () => {
    const atraso = (fim) => (fim < hoje ? Math.max(1, calculo.contar(calculo.deIso(fim), calculo.deIso(hoje), P.uteis) - 1) : 0);
    const etapas = P.etapas.map((e, i) => {
      if (!e.prog) return null;
      const l = calculo.daEtapa(i), feita = calculo.etapaFeita(i), fim = calculo.iso(e.prazo), de = calculo.iso(e.de);
      const abertas = l.filter((t) => !t.feita);
      const cliente = !!calculo.rodadaAberta(e) || (abertas.length > 0 && abertas.every((t) => calculo.rodadaAberta(t))), parada = !!calculo.pausaAberta(e) || e.status === 'parado';
      const situacao = feita ? 'concluida' : parada ? 'parada' : cliente ? 'cliente' : fim < hoje ? 'atrasada' : de <= hoje || calculo.comecou(e) ? 'andamento' : 'depois';
      return { nome: e.nome, situacao, de, fim, dias: situacao === 'atrasada' ? atraso(fim) : 0, feitas: l.length - abertas.length, total: l.length, quem: [...calculo.respsEtapa(i)] };
    }).filter(Boolean);
    const atrasadas = calculo.vivas().filter((t) => !t.feita && !t.aniv && !t.sem && !t.repete && !calculo.ficouDeFora(t) && !calculo.naoProg(t) && !calculo.rodadaAberta(t) && !calculo.pausaAberta(t))
      .map((t) => ({ t, fim: calculo.prazoDe(t) })).filter((x) => x.fim && x.fim < hoje).sort((a, b) => a.fim.localeCompare(b.fim))
      .map(({ t, fim }) => ({ nome: t.nome, fim, dias: atraso(fim), quem: [...calculo.respsDe(t)] }));
    const abertas = etapas.filter((e) => e.situacao !== 'concluida');
    // onde o projeto está: as que já começaram; se nenhuma começou, a próxima
    const agora = abertas.filter((e) => e.situacao !== 'depois'), atuais = agora.length ? agora : abertas.slice(0, 1);
    const tem = (s) => atuais.some((e) => e.situacao === s);
    const situacao = !etapas.length ? 'sem' : !abertas.length ? 'concluido' : tem('atrasada') || atrasadas.length ? 'atrasado' : tem('andamento') || tem('depois') ? 'dia' : tem('cliente') ? 'cliente' : 'parado';
    return {
      id: doc.id, nome: doc.nome, situacao, agora: atuais.map((e) => etapas.indexOf(e)), feitas: etapas.length - abertas.length,
      dias: Math.max(0, ...atuais.map((e) => e.dias), ...atrasadas.map((a) => a.dias)), fim: etapas.reduce((m, e) => (e.fim > m ? e.fim : m), ''),
      etapas, nAtrasadas: atrasadas.length, atrasadas: atrasadas.slice(0, 30)
    };
  });
}
module.exports = { doProjeto };
