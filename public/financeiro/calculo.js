// AS CONTAS DO FINANCEIRO, sem tela: parcelas, quem recebe cada comissão e quando. A página (app.js) e o servidor
// (lib/financeiro.js) usam ESTE arquivo: o que a tela mostra é o que o servidor grava. Valores em CENTAVOS, datas 'AAAA-MM-DD'.
// Nenhum percentual, nome ou regra de um escritório mora aqui: tudo vem dos dados da conta.
(function (raiz) {
  'use strict';
  const doisDig = (n) => String(n).padStart(2, '0');
  const mesMais = (mes, n) => { const t = +mes.slice(0, 4) * 12 + (+mes.slice(5, 7) - 1) + n; return Math.floor(t / 12) + '-' + doisDig(t % 12 + 1); };
  const ultimoDia = (mes) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate();
  const noMes = (mes, dia) => mes + '-' + doisDig(Math.min(dia, ultimoDia(mes)));
  const soma = (lista, f = (x) => x.valor) => lista.reduce((s, x) => s + f(x), 0);
  // % com até duas casas, sem erro de arredondamento de número quebrado
  const parte = (valor, pct, divide = 1) => Math.round(valor * Math.round(pct * 100) / 10000 / divide);

  // Parcelas iguais, mês a mês no mesmo dia; a sobra dos centavos vai na última. `entrada` = valor diferente na primeira.
  function parcelar(valor, n, primeiro, entrada = 0) {
    const dia = +primeiro.slice(8), mes0 = primeiro.slice(0, 7), lista = [];
    const comEntrada = entrada > 0 && n > 1;
    const resto = valor - (comEntrada ? entrada : 0), k = comEntrada ? n - 1 : n, cada = Math.floor(resto / k);
    for (let i = 0; i < n; i++) lista.push({ venc: noMes(mesMais(mes0, i), dia), valor: comEntrada && i === 0 ? entrada : i === n - 1 ? resto - cada * (k - 1) : cada });
    return lista;
  }

  const saiuAte = (doc, id, dia) => { const p = doc.pessoas && Object.prototype.hasOwnProperty.call(doc.pessoas, id) ? doc.pessoas[id] : null; return !!(p && p.saiu && dia >= p.saiu); };

  // Quem responde pela fase no dia em que o cliente pagou. Quem assume depois leva o que o cliente pagar dali em diante; o que
  // ficou sem ninguém espera e vai para quem for definido ("desde" diz a partir de quando isso é devido). `historico` em ordem.
  function quemNaFase(doc, item, dia) {
    const hist = item.hist || [];
    let i = -1;
    for (let k = 0; k < hist.length; k++) if (hist[k].de < dia) i = k;
    if (i >= 0 && hist[i].quem && !saiuAte(doc, hist[i].quem, dia)) return { quem: hist[i].quem, desde: dia };
    for (let k = i + 1; k < hist.length; k++) {
      const h = hist[k];
      if (h.quem && !saiuAte(doc, h.quem, h.de > dia ? h.de : dia)) return { quem: h.quem, desde: h.de > dia ? h.de : dia };
    }
    return { quem: '', desde: dia };
  }

  // Uma comissão por parcela paga pelo cliente × item × pessoa, com identidade própria (`chave`): não duplica.
  // Nada é lançado à mão; a que já foi paga fica congelada em doc.pagos e nunca some nem muda.
  function comissoes(doc) {
    const lista = [], pagos = doc.pagos || {}, tem = new Set();
    const por = (x) => {
      tem.add(x.chave);
      const g = Object.prototype.hasOwnProperty.call(pagos, x.chave) ? pagos[x.chave] : null;
      lista.push(g ? { ...g.linha, chave: x.chave, valor: g.valor, quem: g.quem, mesPago: g.mesPago, pg: g.pg, paga: true, sem: false, caixa: '' } : x);
    };
    for (const c of doc.contratos || []) {
      c.parcelas.forEach((p, n) => {
        const dia = p.pagoEm;
        // `acertada`: parcela de antes do sistema, com as comissões já pagas por fora
        if (!dia || p.acertada) return;
        const base = { contrato: c.id, proj: c.proj, parcelaId: p.id, np: n + 1, parcela: `${n + 1}/${c.parcelas.length}`, base: p.valor, clientePagou: dia, quem: '', sem: false, caixa: '', paga: false };
        for (const it of c.itens) {
          const dado = { ...base, itemId: it.id, item: it.nome, pct: it.pct };
          if (it.modo === 'time') {
            for (const id of c.time) {
              const x = { ...dado, chave: [c.id, p.id, it.id, id].join('|'), divide: c.time.length, valor: parte(p.valor, it.pct, c.time.length), mes: mesMais(dia.slice(0, 7), 1), quem: id };
              // quem saiu antes de o cliente pagar: a parte fica no caixa (a das outras pessoas não muda)
              if (saiuAte(doc, id, dia)) por({ ...x, quem: '', caixa: id }); else por(x);
            }
          } else {
            const { quem, desde } = quemNaFase(doc, it, dia);
            por({ ...dado, chave: [c.id, p.id, it.id].join('|'), divide: 1, valor: parte(p.valor, it.pct), mes: mesMais(desde.slice(0, 7), 1), quem, sem: !quem });
          }
        }
      });
    }
    // reembolso aprovado sai junto, no dia 1º do mês seguinte ao do gasto
    for (const r of doc.reembolsos || []) {
      if (r.sit !== 'ok') continue;
      por({ chave: 're|' + r.id, re: r.id, proj: r.proj || 'Escritório', item: 'Reembolso', parcela: r.desc, np: 0, tipoRe: r.tipo, base: r.valor, clientePagou: r.data, valor: r.valor, mes: mesMais(r.data.slice(0, 7), 1), quem: r.quem, divide: 1, sem: false, caixa: '', paga: false });
    }
    // RT recebida: a % (gravada em cada uma) é do total e se divide entre quem estava no time no dia em que ela entrou
    for (const a of doc.lancamentos || []) {
      if (a.tipo !== 'E' || a.cat !== 'RT' || !a.pagoEm || !(a.rtPct > 0) || !a.time || !a.time.length) continue;
      for (const id of a.time) {
        const x = { chave: ['rt', a.id, id].join('|'), rt: a.id, proj: a.proj || 'Sem projeto', item: 'RT', parcela: a.desc.replace(/^RT\s+/i, ''), np: 0, pct: a.rtPct, divide: a.time.length, base: a.valor, clientePagou: a.pagoEm, valor: parte(a.valor, a.rtPct, a.time.length), mes: mesMais(a.pagoEm.slice(0, 7), 1), quem: id, sem: false, caixa: '', paga: false };
        if (saiuAte(doc, id, a.pagoEm)) por({ ...x, quem: '', caixa: id }); else por(x);
      }
    }
    for (const [chave, g] of Object.entries(pagos)) if (!tem.has(chave)) lista.push({ ...g.linha, chave, valor: g.valor, quem: g.quem, mesPago: g.mesPago, pg: g.pg, paga: true, sem: false, caixa: '' });
    return lista;
  }

  // o que há para pagar a uma pessoa num mês: o do mês e o que ficou para trás
  const aPagar = (lista, pessoaId, mes) => lista.filter((x) => x.quem === pessoaId && !x.paga && !x.caixa && !x.sem && x.mes <= mes);
  const pagasNoMes = (lista, pessoaId, mes) => lista.filter((x) => x.quem === pessoaId && x.paga && x.mesPago === mes);

  // ---------------------------------------------------------------- lançamentos (tudo que entra e sai)
  // Empréstimo mexe no saldo, mas não é receita nem despesa (somaMeses). Quanto falta sai de `emprestimos`.
  const EMPRESTIMO = 'Empréstimo';
  const CATEGORIAS = {
    E: ['Projeto', 'Acompanhamento', 'RT', 'Consultoria', 'Adm. de obra', 'Outras entradas', EMPRESTIMO],
    S: ['Custo fixo', 'Custo variável', 'Comissões', 'Reembolso', 'Impostos', 'Investimento', 'Retirada dos sócios', EMPRESTIMO]
  };
  // Por favorecido, só o que já entrou ou saiu: `falta` > 0 = o escritório deve; < 0 = devem ao escritório; 0 = quitado
  function emprestimos(doc, hoje) {
    const por = new Map();
    for (const x of lancamentos(doc, hoje.slice(0, 7))) {
      if (x.cat !== EMPRESTIMO || !x.pagoEm || x.pagoEm > hoje) continue;
      const nome = (x.fav || '').trim(), k = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!por.has(k)) por.set(k, { nome, entrou: 0, saiu: 0, vezes: [] });
      por.get(k)[x.tipo === 'E' ? 'entrou' : 'saiu'] += x.valor;
      por.get(k).vezes.push({ tipo: x.tipo, dia: x.pagoEm, valor: x.valor });
    }
    return [...por.values()].map((x) => ({ ...x, vezes: x.vezes.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0)), falta: x.entrou - x.saiu })).sort((a, b) => Math.abs(b.falta) - Math.abs(a.falta));
  }
  const TIPOS_DE_REEMBOLSO = ['Almoço', 'Uber', 'VR da visita', 'VT da visita', 'Gráfica', 'Correio', 'Outros'];
  const nomeDoPagamento = (itens) => {
    const re = itens.some((i) => i.re), com = itens.some((i) => !i.re);
    return com ? (re ? 'Comissões e reembolsos' : 'Comissões') : 'Reembolsos';
  };
  // as anotações de um pagamento à equipe continuam as mesmas depois de pago
  const chaveDaNota = (x) => (x.origem === 'comissao' ? `cp|${x.pessoa}|${x.mesCom}` : x.id);
  const valorDoFixo = (f, mes) => (f.valores.filter((v) => v.desde <= mes).pop() || f.valores[0]).valor;

  // Parcela de contrato, pagamento à equipe e fixo aparecem sozinhos; o resto é o que a pessoa lançou. O mês e a ordem seguem o
  // dia do pagamento; o que está em aberto, o vencimento. Os mais recentes primeiro. `ateMes` = até onde repetir os fixos.
  function lancamentos(doc, ateMes, nomeDe = () => '') {
    const l = [], com = comissoes(doc);
    for (const c of doc.contratos || []) {
      c.parcelas.forEach((p, n) => l.push({ id: `pa|${c.id}|${p.id}`, origem: 'parcela', tipo: 'E', desc: `${c.cliente || c.proj}, parcela ${n + 1}/${c.parcelas.length}`, proj: c.proj, cat: 'Projeto', valor: p.valor, venc: p.venc, pagoEm: p.pagoEm, conta: p.conta || '', contrato: c.id, parcelaId: p.id, np: n + 1 }));
    }
    for (const pg of doc.pagamentos || []) {
      const itens = com.filter((x) => x.pg === pg.id);
      l.push({ id: pg.id, origem: 'comissao', tipo: 'S', desc: `${nomeDoPagamento(itens)} ${nomeDe(pg.quem) || pg.nome}`, pessoa: pg.quem, mesCom: pg.mes, itens, proj: '', cat: itens.length && itens.every((i) => i.re) ? 'Reembolso' : 'Comissões', valor: pg.valor, venc: pg.mes + '-01', pagoEm: pg.data, conta: pg.conta || '', anexo: pg.anexo || '' });
    }
    const porPessoa = new Map();
    for (const x of com) if (!x.paga && x.quem && !x.sem) { const k = x.quem + '|' + x.mes; if (!porPessoa.has(k)) porPessoa.set(k, []); porPessoa.get(k).push(x); }
    for (const [k, itens] of porPessoa) {
      const [quem, mes] = k.split('|');
      l.push({ id: 'cp|' + k, origem: 'comissao', tipo: 'S', desc: `${nomeDoPagamento(itens)} ${nomeDe(quem)}`, pessoa: quem, mesCom: mes, itens, proj: '', cat: itens.every((i) => i.re) ? 'Reembolso' : 'Comissões', valor: soma(itens), venc: mes + '-01', pagoEm: '', conta: '' });
    }
    for (const f of doc.fixos || []) {
      for (let m = f.desde; m <= ateMes && (!f.ate || m <= f.ate); m = mesMais(m, f.cada === 'ano' ? 12 : 1)) {
        const id = `fx|${f.id}|${m}`, g = (doc.fixosPagos || {})[id];
        l.push({ id, origem: 'fixo', tipo: 'S', desc: g && g.desc ? g.desc : f.desc, proj: '', cat: f.cat, valor: g ? g.valor : valorDoFixo(f, m), venc: noMes(m, f.dia), pagoEm: g ? g.data : '', conta: g ? g.conta : f.conta, fixo: f.id, mesFixo: m });
      }
    }
    // o que já foi pago de um fixo nunca some, mesmo que ele tenha sido encerrado ou mudado depois
    const tem = new Set(l.map((x) => x.id));
    for (const [id, g] of Object.entries(doc.fixosPagos || {})) if (!tem.has(id)) l.push({ id, origem: 'fixo', tipo: 'S', desc: g.desc || 'Fixo', proj: '', cat: g.cat || 'Custo fixo', valor: g.valor, venc: g.venc || g.data, pagoEm: g.data, conta: g.conta, fixo: id.split('|')[1], mesFixo: id.split('|')[2] });
    for (const a of doc.lancamentos || []) l.push({ ...a, origem: 'avulso' });
    return l.map((x, i) => ({ ...x, ordem: i, dia: x.pagoEm || x.venc })).sort((a, b) => b.dia.localeCompare(a.dia) || b.ordem - a.ordem);
  }

  // Saldo de cada conta: o que ela tinha no começo do dia `desde` mais tudo que foi pago dali em diante, até `hoje`.
  // Ao fechar um ano a conta recomeça com o que tem no banco; `antes` guarda os começos anteriores, para o saldo de um dia passado.
  const comecoDaConta = (c, dia) => [c, ...(c.antes || []).slice().reverse()].find((x) => x.desde <= dia) || (c.antes && c.antes[0]) || c;
  const primeiroDia = (c) => (c.antes && c.antes.length ? c.antes[0].desde : c.desde);
  function saldos(doc, hoje) {
    const comeco = Object.fromEntries((doc.contas || []).map((c) => [c.id, comecoDaConta(c, hoje)]));
    const s = Object.fromEntries(Object.entries(comeco).map(([id, x]) => [id, x.saldo]));
    const poe = (conta, dia, valor) => { if (conta in s && dia >= comeco[conta].desde) s[conta] += valor; };
    for (const x of lancamentos(doc, hoje.slice(0, 7))) {
      if (!x.pagoEm || x.pagoEm > hoje) continue;
      poe(x.conta, x.pagoEm, x.tipo === 'E' ? x.valor : -x.valor);
      if (x.tipo === 'T') poe(x.destino, x.pagoEm, x.valor);
    }
    return s;
  }

  // As parcelas de que este lançamento faz parte, em ordem: as do contrato, as lançadas juntas (`grupo`) ou, no que veio de outro
  // sistema, as de mesmo nome com "(3/12)" no fim (a mais próxima do mês esperado: a mesma conta pode se repetir todo ano).
  const PARCELADO = /^(.*?)\s*\((\d{1,3})\/(\d{1,3})\)\s*$/;
  function parcelasDe(x, lista) {
    if (!x || x.origem === 'comissao' || x.origem === 'fixo' || x.tipo === 'T') return [];
    const ordem = (l) => l.sort((a, b) => a.np - b.np || a.venc.localeCompare(b.venc));
    if (x.contrato && x.origem === 'parcela') return ordem(lista.filter((y) => y.origem === 'parcela' && y.contrato === x.contrato));
    if (x.grupo) return ordem(lista.filter((y) => y.grupo === x.grupo));
    const m = PARCELADO.exec(x.desc || '');
    if (!m || Number(m[3]) < 2) return [];
    const nome = m[1].trim().toLowerCase(), eu = Number(m[2]), melhor = new Map();
    const longe = (y, np) => Math.abs((Date.parse(y.venc) - Date.parse(noMes(mesMais(x.venc.slice(0, 7), np - eu), Number(x.venc.slice(8))))) / 86400000);
    for (const y of lista) {
      const k = y.origem === 'avulso' && !y.grupo && y.tipo === x.tipo && (y.proj || '') === (x.proj || '') ? PARCELADO.exec(y.desc || '') : null;
      if (!k || k[3] !== m[3] || k[1].trim().toLowerCase() !== nome) continue;
      const np = Number(k[2]), d = y.id === x.id ? -1 : longe(y, np);
      if (np === eu && y.id !== x.id) continue;
      if (d <= 183 && (!melhor.has(np) || d < melhor.get(np).d)) melhor.set(np, { d, y: { ...y, np, nParcelas: Number(m[3]) } });
    }
    return melhor.size > 1 ? ordem([...melhor.values()].map((v) => v.y)) : [];
  }

  // ---------------------------------------------------------------- saúde da empresa (só leitura dos lançamentos)
  const RETIRADA = 'Retirada dos sócios';
  // contrato novo que ainda não foi assinado nem recebeu nada: não é dinheiro com que se possa contar
  const semAssinatura = (c) => !!(c.passos && !c.passos.antigo && !c.passos.assinado && !c.parcelas.some((p) => p.pagoEm));
  const mesesDoAno = (ano) => Array.from({ length: 12 }, (_, i) => ano + '-' + doisDig(i + 1));

  // o que entrou e saiu de verdade, mês a mês e por categoria (transferência não conta). Pagamento à equipe separa reembolso
  function caixaMeses(doc, hoje, lista) {
    const r = {};
    const poe = (mes, t, cat, v) => { const m = r[mes] || (r[mes] = { e: {}, s: {} }); m[t][cat] = (m[t][cat] || 0) + v; };
    for (const x of lista || lancamentos(doc, hoje.slice(0, 7))) {
      if (!x.pagoEm || x.pagoEm > hoje || x.tipo === 'T') continue;
      const mes = x.pagoEm.slice(0, 7);
      if (x.tipo === 'E') poe(mes, 'e', x.cat, x.valor);
      else if (x.itens && x.itens.length) {
        const re = soma(x.itens.filter((i) => i.re));
        if (re) poe(mes, 's', 'Reembolso', re);
        if (x.valor - re) poe(mes, 's', 'Comissões', x.valor - re);
      } else poe(mes, 's', x.cat, x.valor);
    }
    return r;
  }
  // `lucro` = entrou menos saiu, antes da retirada dos sócios; `sobrou` = o que ficou no caixa depois de tudo.
  // Empréstimo fica à parte (`emprestimo` = pego menos devolvido): só entra no `sobrou`
  function somaMeses(cx, meses) {
    const t = { entrou: 0, saiu: 0, retirada: 0, emprestimo: 0, e: {}, s: {} };
    for (const m of meses) {
      if (!cx[m]) continue;
      for (const k of ['e', 's']) {
        for (const [cat, v] of Object.entries(cx[m][k])) {
          if (cat === EMPRESTIMO) { t.emprestimo += k === 'e' ? v : -v; continue; }
          t[k][cat] = (t[k][cat] || 0) + v;
          t[k === 'e' ? 'entrou' : 'saiu'] += v;
          if (cat === RETIRADA) t.retirada += v;
        }
      }
    }
    t.lucro = t.entrou - t.saiu + t.retirada;
    t.sobrou = t.entrou - t.saiu + t.emprestimo;
    return t;
  }
  // PREVISÃO: as comissões que as parcelas ainda não pagas vão gerar, fazendo de conta que o cliente paga no vencimento (o
  // atrasado, hoje). Contrato sem assinatura fica de fora. Cada linha leva `previsao: true` e `venc` (o vencimento da parcela);
  // nunca entra em "a pagar" nem pode ser paga: é só para saber o que vem.
  function comissoesPrevistas(doc, hoje) {
    const contratos = (doc.contratos || []).filter((c) => !semAssinatura(c)), futuras = new Map();
    const copia = { ...doc, contratos: contratos.map((c) => ({ ...c, parcelas: c.parcelas.map((p) => {
      if (p.pagoEm) return { ...p, acertada: true };
      futuras.set(c.id + '|' + p.id, p.venc);
      return { ...p, pagoEm: p.venc > hoje ? p.venc : hoje, acertada: false };
    }) })), pagos: {} };
    return comissoes(copia).filter((x) => x.contrato && !x.caixa && futuras.has(x.contrato + '|' + x.parcelaId))
      .map((x) => ({ ...x, previsao: true, venc: futuras.get(x.contrato + '|' + x.parcelaId), clientePagou: '' }));
  }
  // Os próximos meses só com o que já está contratado ou lançado: parcelas assinadas, fixos, contas em aberto e as
  // comissões que as parcelas a receber vão gerar. O que está atrasado cai no mês que vem.
  function previsto(doc, hoje, n, nomeDe) {
    const m0 = hoje.slice(0, 7), fim = mesMais(m0, n), r = {};
    for (let i = 1; i <= n; i++) r[mesMais(m0, i)] = { e: 0, s: 0 };
    const em = (mes, k, v) => { const o = r[mes <= m0 ? mesMais(m0, 1) : mes]; if (o) o[k] += v; };
    const contratos = (doc.contratos || []).filter((c) => !semAssinatura(c)), conta = new Set(contratos.map((c) => c.id));
    for (const x of lancamentos(doc, fim, nomeDe)) {
      if (x.pagoEm || x.tipo === 'T' || (x.contrato && !conta.has(x.contrato))) continue;
      em(x.venc.slice(0, 7), x.tipo === 'E' ? 'e' : 's', x.valor);
    }
    for (const x of comissoesPrevistas(doc, hoje)) em(x.mes, 's', x.valor);
    // o que já é devido e espera alguém ser definido também vai sair
    for (const x of comissoes(doc)) if (x.sem && !x.paga && conta.has(x.contrato)) em(x.mes, 's', x.valor);
    return r;
  }

  // AVISOS DE VENCIMENTO: o que entra ou sai e vence daqui a 5, 3 ou 1 dia, ou hoje (ainda em aberto). Contrato sem assinatura
  // fica de fora. `faltam` = dias até vencer.
  const DIAS_DE_AVISO = [5, 3, 1, 0];
  const diasEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  function vencendo(doc, hoje, nomeDe) {
    const fora = new Set((doc.contratos || []).filter(semAssinatura).map((c) => c.id));
    return lancamentos(doc, mesMais(hoje.slice(0, 7), 1), nomeDe)
      .filter((x) => !x.pagoEm && (x.tipo === 'E' || x.tipo === 'S') && !(x.contrato && fora.has(x.contrato)))
      .map((x) => ({ ...x, faltam: diasEntre(hoje, x.venc) }))
      .filter((x) => DIAS_DE_AVISO.includes(x.faltam))
      .sort((a, b) => a.faltam - b.faltam || a.tipo.localeCompare(b.tipo));
  }

  // Tudo o que a aba "Saúde da empresa" mostra sobre hoje. Onde não há dado suficiente vai null (a tela diz "sem dados").
  function saude(doc, hoje, nomeDe) {
    const m0 = hoje.slice(0, 7), lista = lancamentos(doc, m0, nomeDe), cx = caixaMeses(doc, hoje, lista);
    const inicio = Object.keys(cx).sort()[0] || '';
    // meses inteiros já passados em que o sistema tinha movimento (no máximo n)
    const completos = (n) => Array.from({ length: n }, (_, i) => mesMais(m0, i - n)).filter((m) => inicio && m >= inicio);
    const contas = doc.contas || [];
    const desde = contas.map(primeiroDia).sort()[0] || '';
    const saldoEm = (dia) => soma(Object.values(saldos({ ...doc, contas: contas.filter((c) => primeiroDia(c) <= dia) }, dia)), (v) => v);
    const emContas = contas.length ? saldoEm(hoje) : null;
    const historico = Array.from({ length: 12 }, (_, i) => {
      const mes = mesMais(m0, i - 11), dia = mes === m0 ? hoje : noMes(mes, 31);
      return { mes, saldo: desde && dia >= desde ? saldoEm(dia) : null };
    });
    const futuro = previsto(doc, hoje, 6, nomeDe);
    let corre = emContas;
    const vem = Object.keys(futuro).map((mes) => ({ mes, saldo: corre === null ? null : (corre += futuro[mes].e - futuro[mes].s) }));

    const seis = completos(6), doze = completos(12), t6 = somaMeses(cx, seis), t12 = somaMeses(cx, doze);
    const porMes = seis.length ? t6.saiu / seis.length : 0;
    const fora = (doc.contratos || []).filter(semAssinatura), semAssinar = new Set(fora.map((c) => c.id));
    const atrasados = lista.filter((x) => x.tipo === 'E' && !x.pagoEm && x.venc < hoje && !(x.contrato && semAssinar.has(x.contrato)));
    const falta = (doc.contratos || []).filter((c) => !semAssinar.has(c.id)).map((c) => [c.proj, soma(c.parcelas.filter((p) => !p.pagoEm))]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const aReceber = soma(falta, (x) => x[1]);
    return {
      cx, inicio, emContas, historico, futuro: vem,
      folego: emContas === null || !porMes ? null : Math.max(0, emContas) / porMes, mesesFolego: seis.length,
      lucro: t12.entrou ? t12.lucro / t12.entrou * 100 : null, fixo: t12.entrou ? (t12.s['Custo fixo'] || 0) / t12.entrou * 100 : null, mesesAno: doze.length,
      atrasados: soma(atrasados), devendo: [...new Set(atrasados.map((x) => x.proj || x.desc))],
      aReceber, maior: aReceber ? { proj: falta[0][0], pct: falta[0][1] / aReceber * 100 } : null,
      semAssinar: { n: fora.length, valor: soma(fora.flatMap((c) => c.parcelas)) },
      comissoesPrevistas: soma(comissoesPrevistas(doc, hoje))
    };
  }

  // O "Tipo" do contrato: os serviços marcados (na ordem abaixo), um outro escrito à mão e o pacote entre parênteses no fim.
  // Ex.: "Interiores + Acompanhamento (Gold)". É só texto: contrato antigo com tipo livre continua valendo.
  const SERVICOS = ['Arquitetura', 'Interiores', 'Acompanhamento', 'Consultoria'];
  const simples = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function partesDoTipo(tipo) {
    let resto = String(tipo || '').trim(), pacote = '';
    const m = /\(([^()]*)\)\s*$/.exec(resto);
    if (m) { pacote = m[1].trim(); resto = resto.slice(0, m.index).trim(); }
    const servicos = [], outros = [];
    for (const p of resto.split('+').map((x) => x.trim()).filter(Boolean)) {
      const s = SERVICOS.find((x) => simples(x) === simples(p));
      if (s) { if (!servicos.includes(s)) servicos.push(s); } else outros.push(p);
    }
    return { servicos: SERVICOS.filter((s) => servicos.includes(s)), outro: outros.join(' + '), pacote };
  }
  const montarTipo = ({ servicos = [], outro = '', pacote = '' }) => {
    const base = [...SERVICOS.filter((s) => servicos.includes(s)), String(outro).trim()].filter(Boolean).join(' + ');
    const pc = String(pacote).replace(/[()]/g, '').trim();
    return base && pc ? `${base} (${pc})` : base || (pc ? `(${pc})` : '');
  };

  const fora = { parcelasDe, SERVICOS, partesDoTipo, montarTipo, RETIRADA, EMPRESTIMO, emprestimos, semAssinatura, mesesDoAno, caixaMeses, somaMeses, previsto, comissoesPrevistas, vencendo, DIAS_DE_AVISO, saude, mesMais, noMes, ultimoDia, soma, parte, parcelar, saiuAte, quemNaFase, comissoes, aPagar, pagasNoMes, CATEGORIAS, TIPOS_DE_REEMBOLSO, chaveDaNota, valorDoFixo, lancamentos, saldos };
  if (typeof module === 'object' && module.exports) module.exports = fora; else raiz.FinanceiroCalculo = fora;
}(typeof window === 'object' ? window : globalThis));
