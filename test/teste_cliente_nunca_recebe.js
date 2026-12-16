// O LINK DO CLIENTE NUNCA RECEBE o que é só do escritório: briefing, notas, obra, visitas, fotos do celular, atas, avisos, meta dos
// orçamentos, itens ocultos, senhas e valores do memorial. (No link de ORÇAMENTOS o cliente vê os itens e valores liberados.) Servidor de verdade, projeto com TUDO preenchido
// (utilitarios_mundo.js) e todas as rotas que o cliente alcança (lidas do próprio servidor: rota nova entra sozinha).
const assert = require('assert');
const { montarMundo, MARCAS, VALORES } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

// formas em que um número pode vazar: 918273.64 / 918273,64 / 918.273,64
const formas = (v) => [String(v), String(v).replace('.', ','), v.toLocaleString('pt-BR'), v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })];
// nomes de campo que não podem existir em NENHUMA resposta ao cliente, em qualquer profundidade
const CAMPO_PROIBIDO = /senha|hash|cifrad|sessoes|^briefing|^notas$|^avisos$|^obra|^acompanhamento|^envio|^reunioes$|^meta$|^pedidosPost$|^postsNuvem$/i;
const chaves = (v, saida = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => chaves(x, saida));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { saida.add(k); chaves(x, saida); }
  return saida;
};

(async () => {
  const m = await montarMundo();
  try {
    const { api, deve, rotas, ids: { A } } = m;

    // as marcas e os valores estão MESMO gravados (senão o teste passaria à toa)
    const gravado = JSON.stringify(m.estado()) + m.gravadoFora();
    for (const [nome, marca] of Object.entries(MARCAS)) assert.ok(gravado.includes(marca), 'o cenário não gravou: ' + nome);
    for (const [nome, v] of Object.entries(VALORES)) assert.ok(gravado.includes(String(v)), 'o cenário não gravou o valor: ' + nome);
    ok('o cenário tem tudo o que não pode vazar');

    const respostas = []; // { de, texto, json, publico: 'pasta' | 'orcamentos' }
    const pegar = async (publico, metodo, caminho, opcoes) => {
      const r = await api(metodo, caminho, opcoes);
      respostas.push({ publico, de: `${metodo} ${caminho.replace(/[0-9a-f]{20,}/g, '…')}`, status: r.status, texto: r.texto, json: r.json });
      return r;
    };
    const escritorio = (await deve('POST', `/api/dashboard/${A.linkDash}/projetos/pA/abrir`, { dash: A.tokDash })).token;

    const PARAMS = { linkToken: null, fotoId: A.fotoId, docId: A.docId, itemId: A.orcItemId, comId: A.comId, alvoId: A.fotoId, tipo: 'fotos', reuniaoId: A.reuniaoId, numero: A.numero };
    const montar = (caminho, link) => caminho.replace(/:(\w+)/g, (s, p) => (p === 'linkToken' ? link : (PARAMS[p] != null ? PARAMS[p] : 'x')));
    const doCliente = rotas.filter((r) => r.porteiros.includes('exigirSessaoCliente'));
    const doOrcamento = rotas.filter((r) => r.porteiros.includes('exigirSessaoOrcamento'));
    assert.ok(doCliente.length >= 5 && doOrcamento.length >= 3, 'não achei as rotas do cliente no servidor');

    // primeiro as leituras (como o cliente chega), depois as ações dele
    await pegar('pasta', 'GET', `/?g=${A.link}`);
    await pegar('pasta', 'GET', `/api/cliente/${A.link}/info-publica`);
    await pegar('pasta', 'POST', `/api/cliente/${A.link}/login`, { corpo: { usuario: 'cli', senha: 'senha-cliente-A' } });
    for (const r of doCliente.filter((x) => x.metodo === 'GET')) await pegar('pasta', 'GET', montar(r.caminho, A.link), { cliente: A.tokCliente });
    await pegar('pasta', 'GET', `/api/cliente/${A.link}/galeria?comoCliente=1`, { cliente: escritorio }); // "Ver como o cliente"
    for (const r of doCliente.filter((x) => x.metodo !== 'GET')) await pegar('pasta', r.metodo, montar(r.caminho, A.link), { cliente: A.tokCliente, corpo: { texto: 'comentário do cliente', aprovado: true } });
    await pegar('pasta', 'GET', `/api/cliente/${A.link}/galeria`, { cliente: A.tokCliente });

    await pegar('orcamentos', 'GET', `/orcamentos?g=${A.linkOrc}`);
    await pegar('orcamentos', 'GET', `/api/orcamentos/${A.linkOrc}/info-publica`);
    await pegar('orcamentos', 'POST', `/api/orcamentos/${A.linkOrc}/login`, { corpo: { usuario: 'orc', senha: 'senha-orc-A' } });
    for (const r of doOrcamento) await pegar('orcamentos', r.metodo, montar(r.caminho, A.linkOrc), { orc: A.tokOrc, corpo: { texto: 'pergunta do cliente', status: 'analise_cliente' } });

    // as vistas principais chegaram cheias (não é um teste de resposta vazia)
    const vista = respostas.filter((r) => /\/galeria$/.test(r.de) && r.publico === 'pasta').pop();
    for (const esperado of ['Sala 1', 'Layout', 'Torneira', 'Fulano de Tal', 'Anotação visível']) assert.ok(vista.texto.includes(esperado), 'a vista do cliente deveria ter: ' + esperado);
    const vistaOrc = respostas.filter((r) => /GET .*\/itens$/.test(r.de)).pop();
    assert.ok(vistaOrc.texto.includes('Armário') && vistaOrc.texto.includes(String(VALORES.orcamento)), 'o cliente dos orçamentos vê o item liberado');
    ok(`${respostas.length} respostas recolhidas (${doCliente.length + doOrcamento.length} rotas do cliente, mais páginas, login e "ver como o cliente")`);

    const falhas = [];
    for (const r of respostas) {
      for (const [nome, marca] of Object.entries(MARCAS)) if (r.texto.includes(marca)) falhas.push(`${r.de}: vazou ${nome}`);
      if (r.texto.includes(m.ids.A.fotoDeNota)) falhas.push(`${r.de}: vazou a foto de uma nota`);
      const proibidos = r.publico === 'orcamentos' ? ['memorial', 'meta'] : ['memorial', 'meta', 'orcamento'];
      for (const nome of proibidos) if (formas(VALORES[nome]).some((f) => r.texto.includes(f))) falhas.push(`${r.de}: vazou o valor "${nome}"`);
      for (const segredo of ['senha-cliente-A', 'senha-orc-A', 'mestra-da-conta-A', 'segredo-equipe-A', A.linkObra, A.linkAcomp, A.linkEnvio, A.linkDash, '11122233344']) if (r.texto.includes(segredo)) falhas.push(`${r.de}: vazou senha, documento ou link sem senha (${segredo.slice(0, 6)}…)`);
      if (r.publico === 'pasta' && r.texto.includes(A.linkOrc)) falhas.push(`${r.de}: a Pasta do Cliente recebeu o link dos orçamentos`);
      for (const k of chaves(r.json)) if (CAMPO_PROIBIDO.test(k)) falhas.push(`${r.de}: campo proibido "${k}"`);
    }
    assert.deepStrictEqual([...new Set(falhas)], [], '\n' + [...new Set(falhas)].join('\n'));
    ok('nada do que é só do escritório chega ao cliente (Pasta do Cliente e Orçamentos)');

    // Informativo (não reprova): campos que hoje saem e talvez não precisassem. A chave do arquivo sozinha não abre nada (os endereços
    // são assinados); `licencaUsuario` é o nome de usuário da licença do escritório. Fora da lista de sigilos: decidir antes de reprovar.
    for (const [nome, re] of [['chave de armazenamento (r2Key)', /r2Key/i], ['usuário da licença (licencaUsuario)', /^licencaUsuario$/]]) {
      const onde = respostas.filter((r) => [...chaves(r.json)].some((k) => re.test(k))).map((r) => r.de);
      if (onde.length) console.log(`AVISO - resposta ao cliente com ${nome}: ${[...new Set(onde)].join('; ')}`);
    }
  } finally { m.fechar(); }
})().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
