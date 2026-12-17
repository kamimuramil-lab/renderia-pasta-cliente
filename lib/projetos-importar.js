// lib/projetos-importar.js -- traz para a conta um projeto de tarefas que já existe em OUTRO lugar (o programa de teste, com o que veio
// do Monday), inteiro: com o autor e a data de cada comentário, o que já foi feito e as entregas. Pelas operações normais isso se
// perderia (elas carimbam quem está usando e a hora de agora). Só o admin, só num projeto sem tarefas, e tudo passa pelas mesmas
// regras de formato (projetos.js): campo desconhecido não entra, e foto só se for da própria conta.
// `mapa` diz quem é quem: { pessoa no arquivo: pessoa da equipe, ou '' = ninguém }; `nomes` é o nome de cada uma no arquivo.
module.exports = function criarImportador(r) {
  const { ErroProjeto, LIMITES, DO_PROJETO, DA_ETAPA, DA_TAREFA, etapaVazia, tarefaVazia, aplicarCampos, arrumarFotos, idValido, exigirId, linha, texto, data, inteiro, depende } = r;
  const lista = (v) => (Array.isArray(v) ? v : []);
  const momento = (v) => { const t = String(v || ''); return /^\d{4}-\d{2}-\d{2}T[\d:.]{5,12}(Z|[+-]\d{2}:\d{2})$/.test(t) && !Number.isNaN(Date.parse(t)) ? t : ''; };
  const semRepetir = (ids, oQue) => { if (new Set(ids).size !== ids.length) throw new ErroProjeto(`O arquivo tem ${oQue} repetidas.`); };
  const cabe = (v, max, oQue) => { if (lista(v).length > max) throw new ErroProjeto(`O arquivo tem ${oQue} demais.`, 413); return lista(v); };

  return function montar(id, nomeDoProjeto, pacote, quem, agora) {
    const origem = (pacote && pacote.projeto) || {}, mapa = (pacote && pacote.mapa) || {}, nomes = (pacote && pacote.nomes) || {};
    const daEquipe = new Set(quem.equipe.map((p) => p.id));
    const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const pessoa = (v) => (idValido(v) && tem(mapa, v) && daEquipe.has(mapa[v]) ? mapa[v] : '');
    const nomeDe = (v) => (idValido(v) && tem(nomes, v) ? linha(60)(nomes[v]) : '');
    const pessoas = (v) => (Array.isArray(v) ? [...new Set(v.map(pessoa).filter(Boolean))] : null);
    const fotos = (v) => lista(v).map((f) => ({ ...arrumarFotos([f && f.k], quem, agora, true)[0], quem: pessoa(f && f.quem), quando: momento(f && f.quando) }));

    const item = (i) => ({
      id: exigirId(i && i.id, 'item'), t: texto(2000)(i.t), marca: i.marca !== false, feito: i.feito === true,
      por: i.feito === true ? pessoa(i.por) : '', feitoEm: i.feito === true ? momento(i.feitoEm) : '', criadoPor: pessoa(i.criadoPor), criadoEm: momento(i.criadoEm),
      fotos: fotos(i.fotos), ...(i.orig ? { orig: linha(200)(i.orig) } : {})
    });
    const comentario = (c) => {
      const autor = pessoa(c && c.quem), semConta = autor ? '' : nomeDe(c && c.quem);
      return {
        id: exigirId(c && c.id, 'comentário'), quem: autor, quando: momento(c.quando) || agora,
        texto: texto(8000)((semConta ? `(${semConta}) ` : '') + String(c.texto || '')), titulo: linha(120)(c.titulo), itens: cabe(c.itens, LIMITES.itens, 'itens de lista').map(item),
        fotos: fotos(c.fotos), marcados: pessoas(c.marcados) || [], lidoPor: pessoas(c.lidoPor) || []
      };
    };
    const entrega = (x) => ({ id: exigirId(x && x.id, 'entrega'), de: data(x.de), ate: data(x.ate), ...(x.tipo === 'parado' ? { tipo: 'parado' } : {}) });
    // o que é igual na tarefa mãe e na tarefa
    const comuns = (alvo, x) => {
      alvo.criadaPor = pessoa(x.criadaPor); alvo.criadaEm = momento(x.criadaEm) || agora;
      alvo.checklist = cabe(x.checklist, LIMITES.itens, 'itens de lista').map(item);
      alvo.comentarios = cabe(x.comentarios, LIMITES.comentarios, 'comentários').map(comentario);
      alvo.entregas = cabe(x.entregas, LIMITES.entregas, 'entregas').map(entrega).filter((e) => e.de);
      if (lista(x.anexos).length) alvo.anexos = fotos(x.anexos);
      if (x.doModelo === true) alvo.doModelo = true;
      return alvo;
    };
    const comPessoas = (x, campos) => { const y = { ...x }; for (const c of campos) if (y[c] !== undefined) y[c] = pessoas(y[c]); return y; };

    const etapasDe = cabe(origem.etapas, LIMITES.etapas, 'tarefas mãe'), tarefasDe = cabe(origem.tarefas, LIMITES.tarefas, 'tarefas');
    if (!etapasDe.length && !tarefasDe.length) throw new ErroProjeto('O arquivo não tem tarefas.');
    semRepetir([...etapasDe, ...tarefasDe].map((x) => x && x.id), 'tarefas');

    const doc = { v: 1, id, rev: 1, criadoPor: pessoa(origem.criadoPor) || quem.id, criadoEm: momento(origem.criadoEm) || agora, pessoas: [], responsavel: '', etapas: [], tarefas: [] };
    aplicarCampos(doc, { ...comPessoas(origem, ['pessoas']), nome: nomeDoProjeto, responsavel: pessoa(origem.responsavel) || quem.id }, DO_PROJETO);
    if (!doc.nome) throw new ErroProjeto('O projeto precisa de um nome.');
    if (!doc.inicio) throw new ErroProjeto('O arquivo não tem a data inicial do projeto.');

    for (const x of etapasDe) {
      const e = { id: exigirId(x.id, 'etapa'), ...etapaVazia() };
      aplicarCampos(e, comPessoas(x, ['resps']), DA_ETAPA);
      if (!e.nome) throw new ErroProjeto('Há uma tarefa mãe sem nome no arquivo.');
      doc.etapas.push(comuns(e, x));
    }
    const etapas = new Set(doc.etapas.map((e) => e.id));
    for (const x of tarefasDe) {
      const t = { id: exigirId(x.id, 'tarefa'), ...tarefaVazia() };
      aplicarCampos(t, { ...comPessoas(x, ['resps', 'padrao']), vezes: lista(x.vezes).map((v) => ({ ...v, quem: pessoa(v && v.quem) })) }, DA_TAREFA);
      if (!t.nome) throw new ErroProjeto('Há uma tarefa sem nome no arquivo.');
      if (t.etapa !== null && !etapas.has(t.etapa)) throw new ErroProjeto(`"${t.nome}" aponta para uma tarefa mãe que não está no arquivo.`);
      if (t.feita) { t.feitaEm = data(x.feitaEm); t.feitaPor = pessoa(x.feitaPor); }
      if (x.removida === true) Object.assign(t, { removida: true, removidaPor: pessoa(x.removidaPor), removidaEm: momento(x.removidaEm) });
      doc.tarefas.push(comuns(t, x));
    }
    // ligações por último: as duas pontas precisam existir, e em círculo as datas não fecham
    const porId = new Map(doc.tarefas.map((t) => [t.id, t]));
    for (const x of tarefasDe) for (const [pred, l] of Object.entries(x.ligacoes && typeof x.ligacoes === 'object' ? x.ligacoes : {}).slice(0, LIMITES.ligacoes)) {
      if (!idValido(pred) || !porId.has(pred) || pred === x.id || depende(doc, pred, x.id)) continue;
      porId.get(x.id).ligacoes[pred] = { tipo: ['FS', 'SS', 'FF'].includes(l && l.tipo) ? l.tipo : 'FS', lag: inteiro(-4000, 4000)(l && l.lag) };
    }
    const bases = lista(origem.bases).slice(0, LIMITES.bases).map((b) => {
      const itens = {};
      for (const [alvo, g] of Object.entries((b && b.itens) || {})) if (idValido(alvo) && g && data(g.ini) && data(g.fim)) itens[alvo] = { ini: data(g.ini), fim: data(g.fim) };
      return { id: exigirId(b && b.id, 'linha base'), v: inteiro(0, 1000)(b.v), quando: momento(b.quando) || agora, quem: pessoa(b.quem), entrega: data(b.entrega), itens };
    });
    if (bases.length) doc.bases = bases;
    return doc;
  };
};
