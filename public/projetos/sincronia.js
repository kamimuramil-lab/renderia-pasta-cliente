// A tela trabalha com o projeto "montado" (índices, datas, números curtos). O servidor guarda outro formato e só aceita MUDANÇAS.
// Aqui ficam as três contas, sem tela, para dar para testar com node: ler do servidor, voltar ao formato dele e achar o que mudou.
(function (raiz) {
  'use strict';

  const novoSid = (prefixo) => {
    const b = new Uint8Array(8);
    (raiz.crypto || require('crypto').webcrypto).getRandomValues(b);
    return prefixo + '_' + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  };
  const dataLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const meioDia = (s) => new Date(s + 'T12:00:00');
  const quandoFoi = (s) => (s ? new Date(s) : null);
  const copia = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------------- servidor -> tela
  // ctx: { numero(sid) -> número curto, sempre o mesmo; url(chave); marcado(pessoa, quando) -> "feito por ..." }
  function deServidor(doc, ctx) {
    const imagens = (fotos) => (fotos || []).map((f) => ({ k: f.k, url: ctx.url(f.k), quem: f.quem || null, quando: quandoFoi(f.quando) }));
    const item = (i, pai) => ({
      sid: i.id, id: ctx.numero(i.id), t: i.t, marca: i.marca !== false, feito: !!i.feito, por: i.feito ? ctx.marcado(i.por, i.feitoEm) : '',
      imgs: imagens(i.fotos), orig: i.orig || '',
      // o que veio junto do modelo não diz "incluído por"
      ...(pai.doModelo && i.criadoEm === pai.criadaEm ? {} : { criado: { quem: i.criadoPor, quando: quandoFoi(i.criadoEm) } })
    });
    const comum = (x) => ({
      sid: x.id, nome: x.nome, resps: x.resps || null, status: x.status || '', doModelo: !!x.doModelo, criadaPor: x.criadaPor, criadaEm: quandoFoi(x.criadaEm),
      comentarios: (x.comentarios || []).map((c) => ({
        sid: c.id, id: ctx.numero(c.id), quem: c.quem, quando: quandoFoi(c.quando), texto: c.texto, titulo: c.titulo || '', imgs: imagens(c.fotos),
        marcados: [...(c.marcados || [])], lidoPor: [...(c.lidoPor || [])],
        itens: (c.itens || []).map((i) => item(i, x))
      })),
      checklist: (x.checklist || []).map((i) => item(i, x)),
      avisos: (x.avisos || []).map((a) => ({ ...a })), // "colocou você" e "está liberada": quem cria é o servidor; daqui só sai o "li"
      cliente: (x.entregas || []).filter((r) => r.tipo !== 'parado').map((r) => ({ sid: r.id, de: r.de, ate: r.ate || null })),
      pausas: (x.entregas || []).filter((r) => r.tipo === 'parado').map((r) => ({ sid: r.id, de: r.de, ate: r.ate || null }))
    });
    const ordenadas = [...doc.etapas].sort((a, b) => a.ordem - b.ordem);
    const posicao = new Map(ordenadas.map((e, i) => [e.id, i]));
    const indice = (sid) => (posicao.has(sid) ? posicao.get(sid) : 'auto');
    const etapas = ordenadas.map((e, i) => ({
      ...comum(e), id: 'E' + i, ehEtapa: true, bloco: e.bloco, ordem: e.ordem, dur: e.dur, prog: e.prog, lag: e.lag, tipo: e.tipo,
      apos: e.apos === '' ? '' : indice(e.apos), fixo: e.fixo,
      tambem: (e.tambem || []).filter((l) => posicao.has(l.i)).map((l) => ({ i: posicao.get(l.i), tipo: l.tipo, lag: l.lag })),
      pontes: (e.pontes || []).filter((p) => posicao.has(p.i)).map((p) => ({ i: posicao.get(p.i), n: p.n })),
      parada: e.parada ? { de: meioDia(e.parada.de), prazo: meioDia(e.parada.prazo), ate: meioDia(e.parada.ate) } : undefined,
      antes: e.antes ? { ...e.antes, apos: e.antes.apos === '' ? '' : indice(e.antes.apos) } : null,
      anexos: []
    }));
    const tarefas = [...doc.tarefas].sort((a, b) => a.ordem - b.ordem).map((t) => {
      const pred = Object.keys(t.ligacoes || {});
      const tipo = {}, lag = {};
      pred.forEach((p) => { tipo[ctx.numero(p)] = t.ligacoes[p].tipo; lag[ctx.numero(p)] = t.ligacoes[p].lag; });
      return {
        ...comum(t), id: ctx.numero(t.id), grupo: t.grupo, etapa: posicao.has(t.etapa) ? posicao.get(t.etapa) : null, ordem: t.ordem, padrao: t.padrao || null,
        ini: t.ini, prazo: t.prazo, di: t.di, df: t.df, sem: t.sem, dur: t.dur, feita: t.feita, feitaEm: t.feitaEm, feitaPor: t.feitaPor, feitaHora: null,
        repete: t.repete, rep: copia(t.rep), ancora: t.ancora, hora: copia(t.hora),
        vezes: (t.vezes || []).map((v) => ({ quando: quandoFoi(v.quando), quem: v.quem, ref: v.ref ? meioDia(v.ref) : null })),
        pred: pred.map((p) => ctx.numero(p)), tipo, lag,
        pontes: (t.pontes || []).map((p) => ({ i: ctx.numero(p.i), n: p.n })),
        parada: t.parada ? { ...t.parada } : undefined, aniv: copia(t.aniv),
        anexos: imagens(t.anexos), removida: !!t.removida, img: false
      };
    });
    // a linha base guarda os identificadores do servidor; a tela usa os dela
    const daTela = (sid) => (posicao.has(sid) ? 'E' + posicao.get(sid) : ctx.numero(sid));
    const bases = (doc.bases || []).map((b) => ({
      sid: b.id, v: b.v, quando: quandoFoi(b.quando), quem: b.quem, entrega: b.entrega,
      itens: Object.fromEntries(Object.entries(b.itens || {}).map(([k, g]) => [daTela(k), { ...g }]))
    }));
    // os avisos de "marcou você" vêm dos comentários: o "lido" de cada pessoa fica no próprio comentário (lidoPor)
    const nomeDe = ctx.nome || (() => 'Alguém');
    const notifs = [...etapas, ...tarefas].filter((x) => !x.removida).flatMap((x) => x.comentarios.flatMap((c) => c.marcados.map((para) => ({
      para, de: c.quem, txt: `${nomeDe(c.quem)} marcou você em "${x.nome}"`, tid: x.id, destino: 'painel', quando: c.quando, lida: c.lidoPor.includes(para), csid: c.sid
    })))).sort((a, b) => (b.quando || 0) - (a.quando || 0));
    const textoDe = { posto: (a, x) => `${nomeDe(a.por)} colocou você em "${x.nome}"`, livre: (a, x) => `"${x.nome}" está liberada${a.ant ? `: "${a.ant}" foi concluída` : ''}` };
    [...etapas, ...tarefas].forEach((x) => x.avisos.filter((a) => textoDe[a.tipo]).forEach((a) => notifs.push({
      para: a.para, de: a.por, txt: textoDe[a.tipo](a, x), tid: x.id, destino: 'painel', quando: quandoFoi(a.em), lida: !!a.lido, aviso: a
    })));
    notifs.sort((a, b) => (b.quando || 0) - (a.quando || 0));
    return {
      bases, sid: doc.id, pessoal: !!doc.pessoal, nome: doc.nome, inicio: doc.inicio, uteis: doc.uteis, arq: doc.arq, int: doc.int, responsavel: doc.responsavel,
      ordemGrupos: Array.isArray(doc.ordemGrupos) ? [...doc.ordemGrupos] : [],
      pessoas: [...doc.pessoas], etapas, tarefas, log: [], notifs, refs: []
    };
  }

  // ---------------- tela -> servidor (quem não tem identificador ganha um agora)
  // registrar(sid, numero): para a tarefa nova continuar com o mesmo número depois de recarregar
  function paraServidor(P, registrar = () => {}) {
    const marcar = (o, prefixo) => { if (!o.sid) { o.sid = novoSid(prefixo); if (typeof o.id === 'number') registrar(o.sid, o.id); } return o.sid; };
    P.etapas.forEach((e) => marcar(e, 'e'));
    P.tarefas.forEach((t) => marcar(t, 't'));
    const sidDaEtapa = (i) => (typeof i === 'number' && P.etapas[i] ? P.etapas[i].sid : null);
    const porNumero = new Map(P.tarefas.map((t) => [t.id, t.sid]));
    const doServidor = new Map([...P.etapas.map((e) => [String(e.id), e.sid]), ...P.tarefas.map((t) => [String(t.id), t.sid])]);
    const bases = (P.bases || []).map((b) => ({
      id: b.sid || (b.sid = novoSid('b')), v: b.v, entrega: b.entrega,
      itens: Object.fromEntries(Object.entries(b.itens || {}).map(([k, g]) => [doServidor.get(String(k)), g]).filter(([k]) => k))
    }));
    const fotos = (imgs) => (imgs || []).filter((i) => i.k).map((i) => i.k);
    const item = (i) => ({ id: marcar(i, 'i'), t: i.t, marca: i.marca !== false, feito: !!i.feito, fotos: fotos(i.imgs) });
    const listas = (x) => ({
      checklist: (x.checklist || []).map(item),
      comentarios: (x.comentarios || []).map((c) => ({ id: marcar(c, 'c'), texto: c.texto, titulo: c.titulo || '', fotos: fotos(c.imgs), marcados: [...(c.marcados || [])], lidoPor: [...(c.lidoPor || [])], itens: (c.itens || []).map(item) })),
      avisosLidos: (x.avisos || []).filter((a) => a.lido).map((a) => a.id),
      entregas: [...(x.cliente || []).map((r) => [r, {}]), ...(x.pausas || []).map((r) => [r, { tipo: 'parado' }])].map(([r, tipo]) => { if (!r.sid) r.sid = novoSid('n'); return { id: r.sid, de: r.de, ate: r.ate || '', ...tipo }; })
    });
    const apos = (v) => (v === '' ? '' : sidDaEtapa(v) || 'auto');
    const parada = (p) => (p && p.de ? { de: dataLocal(p.de), prazo: dataLocal(p.prazo), ate: dataLocal(p.ate) } : null);
    return {
      bases, campos: { nome: P.nome, inicio: P.inicio, uteis: !!P.uteis, arq: !!P.arq, int: !!P.int, responsavel: P.responsavel || '', pessoas: [...P.pessoas], ordemGrupos: [...(P.ordemGrupos || [])] },
      etapas: P.etapas.map((e) => ({
        id: e.sid,
        campos: {
          nome: e.nome, bloco: e.bloco, ordem: e.ordem || 0, dur: e.dur, resps: e.resps ? [...e.resps] : null, prog: !!e.prog, lag: e.lag || 0, tipo: e.tipo || 'FS',
          apos: apos(e.apos), fixo: e.fixo || '', status: e.status || '',
          tambem: (e.tambem || []).map((l) => ({ i: sidDaEtapa(l.i), tipo: l.tipo || 'FS', lag: l.lag || 0 })).filter((l) => l.i),
          pontes: (e.pontes || []).map((p) => ({ i: sidDaEtapa(p.i), n: p.n })).filter((p) => p.i),
          parada: parada(e.parada),
          antes: e.antes ? { lag: e.antes.lag || 0, apos: apos(e.antes.apos), fixo: e.antes.fixo || '', status: e.antes.status || '' } : null
        },
        ...listas(e)
      })),
      tarefas: P.tarefas.map((t) => {
        const ligacoes = {};
        (t.pred || []).forEach((n) => { const sid = porNumero.get(n); if (sid) ligacoes[sid] = { tipo: (t.tipo || {})[n] || 'FS', lag: (t.lag || {})[n] || 0 }; });
        return {
          id: t.sid, removida: !!t.removida, ligacoes, anexos: fotos(t.anexos),
          campos: {
            nome: t.nome, grupo: t.grupo, etapa: sidDaEtapa(t.etapa), ordem: t.ordem || 0, resps: t.resps ? [...t.resps] : null, padrao: t.padrao ? [...t.padrao] : null,
            ini: t.ini || '', prazo: t.prazo || '', di: t.di === undefined ? null : t.di, df: t.df === undefined ? null : t.df, sem: !!t.sem, dur: t.dur || 0,
            status: t.status || '', feita: !!t.feita, repete: t.repete || '', rep: copia(t.rep) || null, ancora: t.ancora || '', hora: copia(t.hora) || null,
            vezes: (t.vezes || []).map((v) => ({ quando: v.quando ? new Date(v.quando).toISOString() : '', quem: v.quem, ref: v.ref ? dataLocal(v.ref) : '' })),
            pontes: (t.pontes || []).map((p) => ({ i: porNumero.get(p.i), n: p.n })).filter((p) => p.i),
            parada: t.parada ? { ini: t.parada.ini || '', fim: t.parada.fim || '', ...(t.parada.ate ? { ate: t.parada.ate } : {}) } : null, aniv: copia(t.aniv) || null
          },
          ...listas(t)
        };
      })
    };
  }

  // Dentro de cada lista (etapa ou grupo) a ordem tem de crescer. Só mexe em quem saiu do lugar.
  function ajustarOrdem(P) {
    const ultima = new Map();
    P.tarefas.forEach((t) => {
      const lista = typeof t.etapa === 'number' ? 'e' + t.etapa : 'g' + t.grupo;
      const antes = ultima.has(lista) ? ultima.get(lista) : -1;
      if (!(t.ordem > antes)) t.ordem = antes + 1;
      ultima.set(lista, t.ordem);
    });
  }

  // ---------------- o que mudou
  const mudaram = (antes, depois) => Object.fromEntries(Object.entries(depois).filter(([k, v]) => !antes || !igual(antes[k], v)));
  const porId = (lista) => new Map((lista || []).map((x) => [x.id, x]));

  function diferencas(base, atual) {
    const criar = [], mudar = [], tirar = [], ligar = [], conteudo = [];
    const campos = mudaram(base.campos, atual.campos);
    if (Object.keys(campos).length) mudar.push({ op: 'projeto.mudar', campos });

    const itens = (alvo, comentario, antes, depois) => {
      const a = porId(antes), onde = { alvo, ...(comentario ? { comentario } : {}) };
      depois.forEach((i) => {
        const v = a.get(i.id);
        if (!v) {
          conteudo.push({ op: 'item.criar', ...onde, id: i.id, t: i.t, marca: i.marca, fotos: i.fotos });
          if (i.feito) conteudo.push({ op: 'item.mudar', ...onde, id: i.id, campos: { feito: true } });
          return;
        }
        const c = mudaram({ t: v.t, marca: v.marca, feito: v.feito }, { t: i.t, marca: i.marca, feito: i.feito });
        if (Object.keys(c).length) conteudo.push({ op: 'item.mudar', ...onde, id: i.id, campos: c });
        i.fotos.filter((k) => !v.fotos.includes(k)).forEach((k) => conteudo.push({ op: 'foto.por', ...onde, item: i.id, k }));
      });
      const d = porId(depois);
      (antes || []).filter((i) => !d.has(i.id)).forEach((i) => conteudo.push({ op: 'item.excluir', ...onde, id: i.id }));
    };
    const dentro = (antes, x) => {
      itens(x.id, '', antes ? antes.checklist : [], x.checklist);
      const a = porId(antes && antes.comentarios);
      x.comentarios.forEach((c) => {
        const v = a.get(c.id);
        if (!v) {
          conteudo.push({ op: 'comentario.criar', alvo: x.id, id: c.id, texto: c.texto, titulo: c.titulo, fotos: c.fotos, marcados: c.marcados, itens: c.itens.map((i) => ({ id: i.id, t: i.t, marca: i.marca, fotos: i.fotos })) });
          c.itens.filter((i) => i.feito).forEach((i) => conteudo.push({ op: 'item.mudar', alvo: x.id, comentario: c.id, id: i.id, campos: { feito: true } }));
          return;
        }
        c.fotos.filter((k) => !v.fotos.includes(k)).forEach((k) => conteudo.push({ op: 'foto.por', alvo: x.id, comentario: c.id, k }));
        if (c.lidoPor.some((p) => !(v.lidoPor || []).includes(p))) conteudo.push({ op: 'comentario.ler', alvo: x.id, id: c.id });
        itens(x.id, c.id, v.itens, c.itens);
      });
      const d = porId(x.comentarios);
      ((antes && antes.comentarios) || []).filter((c) => !d.has(c.id)).forEach((c) => conteudo.push({ op: 'comentario.excluir', alvo: x.id, id: c.id }));
      x.avisosLidos.filter((id) => !((antes && antes.avisosLidos) || []).includes(id)).forEach((id) => conteudo.push({ op: 'aviso.ler', alvo: x.id, id }));
      const ea = porId(antes && antes.entregas);
      x.entregas.forEach((r) => {
        const v = ea.get(r.id);
        if (!v) return conteudo.push({ op: 'entrega.criar', alvo: x.id, id: r.id, de: r.de, ate: r.ate, ...(r.tipo ? { tipo: r.tipo } : {}) });
        const c = mudaram({ de: v.de, ate: v.ate }, { de: r.de, ate: r.ate });
        if (Object.keys(c).length) conteudo.push({ op: 'entrega.mudar', alvo: x.id, id: r.id, campos: c });
      });
      const ed = porId(x.entregas);
      ((antes && antes.entregas) || []).filter((r) => !ed.has(r.id)).forEach((r) => conteudo.push({ op: 'entrega.excluir', alvo: x.id, id: r.id }));
    };

    const etapas = porId(base.etapas);
    atual.etapas.forEach((e) => {
      const v = etapas.get(e.id);
      if (!v) return; // a tela não cria etapa
      const c = mudaram(v.campos, e.campos);
      if (Object.keys(c).length) mudar.push({ op: 'etapa.mudar', id: e.id, campos: c });
      dentro(v, e);
    });

    const tarefas = porId(base.tarefas);
    atual.tarefas.forEach((t) => {
      const v = tarefas.get(t.id);
      if (!v) {
        if (t.removida) return; // criada e apagada antes de salvar
        criar.push({ op: 'tarefa.criar', id: t.id, campos: t.campos });
      } else {
        const c = mudaram(v.campos, t.campos);
        if (Object.keys(c).length) mudar.push({ op: 'tarefa.mudar', id: t.id, campos: c });
        if (t.removida !== v.removida) mudar.push({ op: t.removida ? 'tarefa.excluir' : 'tarefa.restaurar', id: t.id });
      }
      const antes = v ? v.ligacoes : {};
      Object.keys(antes).filter((p) => !t.ligacoes[p]).forEach((pred) => tirar.push({ op: 'ligacao.tirar', alvo: t.id, pred }));
      Object.entries(t.ligacoes).filter(([p, l]) => !igual(antes[p], l)).forEach(([pred, l]) => ligar.push({ op: 'ligacao.por', alvo: t.id, pred, tipo: l.tipo, lag: l.lag }));
      dentro(v, t);
    });
    const daBase = porId(base.bases), agora = porId(atual.bases);
    (atual.bases || []).filter((b) => !daBase.has(b.id)).forEach((b) => conteudo.push({ op: 'base.criar', id: b.id, v: b.v, entrega: b.entrega, itens: b.itens }));
    (base.bases || []).filter((b) => !agora.has(b.id)).forEach((b) => conteudo.push({ op: 'base.excluir', id: b.id }));
    // tira as ligações antes de pôr as novas (inverter duas não pode parecer um círculo)
    return [...criar, ...mudar, ...tirar, ...ligar, ...conteudo];
  }

  // O projeto novo vai inteiro (POST), com tudo dentro de cada item.
  function paraCriar(P, registrar) {
    ajustarOrdem(P);
    const s = paraServidor(P, registrar);
    const lista = (x) => x.checklist.map((i) => ({ id: i.id, t: i.t, marca: i.marca, fotos: i.fotos, orig: undefined }));
    return {
      ...s.campos,
      // (a linha base fica de fora: projeto novo nasce sem nenhuma)
      etapas: s.etapas.map((e) => ({ id: e.id, ...e.campos, checklist: lista(e) })),
      tarefas: s.tarefas.map((t) => ({ id: t.id, ...t.campos, anexos: t.anexos, ligacoes: t.ligacoes, checklist: lista(t) }))
    };
  }

  const api = { novoSid, deServidor, paraServidor, ajustarOrdem, diferencas, paraCriar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.Sincronia = api;
})(typeof window !== 'undefined' ? window : globalThis);
