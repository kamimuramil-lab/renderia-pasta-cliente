// A aba SAÚDE DA EMPRESA (dentro do Financeiro): cinco sinais, o dinheiro nas contas e o ano a ano. Só mostra:
// tudo sai dos lançamentos, e as contas são de calculo.js.
window.FinanceiroSaude = function (t) {
  const { K, esc, R, mesNome, desenhar } = t;
  const { M3, R0, mil, colunas, linhas, barras, emNumeros } = window.FinanceiroGraficos;
  let ano = '';

  const nomeDe = (id) => (t.pessoa(id) ? t.pessoa(id).nome : 'Pessoa removida');
  const vezes = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;
  const NOTAS = [['ruim', 'ruim'], ['novo', 'atenção'], ['ok', 'bom']];
  // nota: 0 ruim, 1 atenção, 2 bom; null = não dá para julgar (a etiqueta diz por quê)
  const sinal = (titulo, valor, texto, nota, semNota = 'sem dados') => `<div class="sinal"><div class="topo"><span class="dim men">${titulo}</span><span class="selo ${nota === null ? '' : NOTAS[nota][0]}">${nota === null ? semNota : NOTAS[nota][1]}</span></div><b>${valor}</b><span class="dim men">${texto}</span></div>`;

  function sinais(s) {
    // com menos de 3 meses inteiros o número aparece, mas sem julgar
    const julga = (meses, nota) => (meses >= 3 ? nota : null);
    const base = (meses, cheio) => (meses >= cheio ? `em ${cheio} meses` : `nos ${vezes(meses, 'mês inteiro que o sistema tem', 'meses inteiros que o sistema tem')}`);
    const falta = 'Aparece depois do primeiro mês inteiro de lançamentos.';
    const folego = s.emContas === null ? sinal('Fôlego do caixa', '—', 'Cadastre as contas do escritório nos Lançamentos.', null)
      : s.folego === null ? sinal('Fôlego do caixa', '—', falta, null)
        : sinal('Fôlego do caixa', vezes(Number(s.folego.toFixed(1)), 'mês', 'meses').replace('.', ','), `${R0(s.emContas)} nas contas pagam os gastos sem entrar mais nada (média ${base(s.mesesFolego, 6)}). Bom é 3 ou mais.`, julga(s.mesesFolego, s.folego >= 3 ? 2 : s.folego >= 1 ? 1 : 0), 'pouco tempo');
    const lucro = s.lucro === null ? sinal('Lucro', '—', falta, null)
      : sinal('Lucro', `${Math.round(s.lucro)}% do que entrou`, `De cada R$ 100 que entraram ${base(s.mesesAno, 12)}, ficaram R$ ${Math.round(s.lucro)} antes da retirada dos sócios. Bom é 15 ou mais.`, julga(s.mesesAno, s.lucro >= 15 ? 2 : s.lucro >= 5 ? 1 : 0), 'pouco tempo');
    const fixo = s.fixo === null ? sinal('Peso do custo fixo', '—', falta, null)
      : sinal('Peso do custo fixo', `${Math.round(s.fixo)}% do que entrou`, `Aluguel, salários e assinaturas ${base(s.mesesAno, 12)}. Bom é até 50%.`, julga(s.mesesAno, s.fixo <= 50 ? 2 : s.fixo <= 70 ? 1 : 0), 'pouco tempo');
    const devendo = s.devendo.slice(0, 4).map(esc).join(', ') + (s.devendo.length > 4 ? ` e mais ${s.devendo.length - 4}` : '');
    const atraso = sinal('Clientes atrasados', R0(s.atrasados), s.atrasados ? devendo : 'Ninguém devendo.', s.atrasados ? 1 : 2);
    const receber = sinal('Ainda para receber', R0(s.aReceber), s.maior ? `${Math.round(s.maior.pct)}% vem de um projeto só, ${esc(s.maior.proj)}. Bom é até 40%.` : 'Nenhum contrato em aberto.', s.maior ? (s.maior.pct <= 40 ? 2 : 1) : 1);
    const previstas = s.comissoesPrevistas ? sinal('Comissões previstas', R0(s.comissoesPrevistas), 'O que a equipe vai receber quando os clientes pagarem o que falta. Já está descontado na linha "previsto" do caixa.', null) : '';
    return `<div class="sinais">${folego}${lucro}${fixo}${atraso}${receber}${previstas}</div>`;
  }

  function caixa(s) {
    const d = t.E().dados, hoje = t.E().hoje, m0 = hoje.slice(0, 7);
    if (s.emContas === null) return '';
    const ms = [...s.historico.map((x) => x.mes), ...s.futuro.map((x) => x.mes)];
    const i0 = s.historico.length - 1;
    const rot = ms.map((m, i) => M3[Number(m.slice(5, 7)) - 1] + (i === 0 || m.slice(5) === '01' ? ` ${m.slice(2, 4)}` : ''));
    const tit = ms.map((m, i) => (m === m0 ? 'hoje' : 'fim de ' + mesNome(m)) + (i > i0 ? ', previsto' : ''));
    const cor = 'var(--g1)';
    const o = {
      rot, tit, fmt: R0, tick: mil,
      series: [{ nome: 'nas contas', cor, v: ms.map((_, i) => (i <= i0 ? s.historico[i].saldo : null)) }, { nome: 'previsto', cor, t: 1, v: ms.map((_, i) => (i === i0 ? s.historico[i0].saldo : i > i0 ? s.futuro[i - i0 - 1].saldo : null)) }],
      leg: [{ nome: 'já aconteceu', cor, l: 1 }, { nome: 'previsto, só com o que já está contratado ou lançado', cor, t: 1 }]
    };
    const menor = s.futuro.reduce((a, b) => (b.saldo < a.saldo ? b : a));
    const saldos = K.saldos(d, hoje), fora = d.contas.filter((c) => c.fora && saldos[c.id]).reduce((n, c) => n + saldos[c.id], 0);
    return `<div class="caixa"><h2>Dinheiro nas contas</h2><p class="dim men">Sem fechar nenhum projeto novo, o ponto mais baixo dos próximos 6 meses é ${R(menor.saldo)}, em ${mesNome(menor.mes)}. Conta parcelas assinadas, fixos, contas já lançadas e comissões; não adivinha gasto que ninguém lançou, nem retirada.${fora ? ` Inclui ${R(fora)} de conta fora de uso.` : ''}</p>${linhas(o)}${emNumeros(o, 'Mês')}</div>`;
  }

  function porAno(s) {
    const cx = s.cx, m0 = t.E().hoje.slice(0, 7), y0 = m0.slice(0, 4);
    const anos = [...new Set(Object.keys(cx).map((m) => m.slice(0, 4)))].sort();
    if (!anos.length) return '<div class="caixa vazio">O ano a ano aparece quando o primeiro lançamento for marcado como recebido ou pago.</div>';
    if (ano !== 'todos' && !anos.includes(ano)) ano = anos[anos.length - 1];
    const somaAno = (y) => K.somaMeses(cx, K.mesesDoAno(y));
    const total = K.somaMeses(cx, ano === 'todos' ? Object.keys(cx) : K.mesesDoAno(ano));
    const botoes = [...anos.slice().reverse(), 'todos'].map((y) => `<button class="peq ${y === ano ? 'pri' : ''}" aria-pressed="${y === ano}" data-ac="saAno" data-v="${y}">${y === 'todos' ? 'Todos' : y}</button>`).join('');

    // o mesmo trecho do ano anterior, só quando o sistema já o tinha desde janeiro
    const ant = ano !== 'todos' ? String(Number(ano) - 1) : '';
    const ate = ano === y0 ? Number(m0.slice(5)) : 12;
    const a = ant && s.inicio && s.inicio <= ant + '-01' ? K.somaMeses(cx, K.mesesDoAno(ant).slice(0, ate)) : null;
    const dif = (k, subirEBom) => {
      if (!a || !a[k]) return '';
      const p = Math.round((total[k] - a[k]) / Math.abs(a[k]) * 100);
      return `<span class="${(p >= 0) === subirEBom ? 'ent' : 'sai'}">${p >= 0 ? '+' : '−'}${Math.abs(p)}% que em ${ant}${ate < 12 ? ', até o mesmo mês' : ''}</span>`;
    };
    // o que falta pagar hoje, de todos os anos (o mesmo total do quadro por pessoa)
    const devo = K.soma(K.emprestimos(t.E().dados, t.E().hoje).filter((x) => x.falta > 0), (x) => x.falta);
    const num = (titulo, v, d) => `<div class="num"><span>${titulo}</span><b>${R(v)}</b><span>${d}</span></div>`;

    const porMes = ano !== 'todos';
    const lista = porMes ? K.mesesDoAno(ano) : anos;
    const vale = (m) => !porMes || (m >= s.inicio && m <= m0);
    const tem = lista.map((k) => (!vale(k) ? null : porMes ? K.somaMeses(cx, [k]) : somaAno(k)));
    const rot = porMes ? M3 : anos, tit = porMes ? lista.map(mesNome) : anos;
    const ac = porMes ? (i) => (tem[i] ? `data-ac="saMes" data-v="${lista[i]}"` : '') : (i) => `data-ac="saAno" data-v="${anos[i]}"`;
    const serie = (nome, cor, k, corDe) => ({ nome, cor, corDe, v: tem.map((x) => (x ? x[k] : null)) });
    const es = { rot, tit, ac, fmt: R0, tick: mil, series: [serie('entrou', 'var(--g1)', 'entrou'), serie('saiu', 'var(--g2)', 'saiu')] };
    const so = { rot, tit, ac, fmt: R0, tick: mil, series: [serie('sobrou', 'var(--g3)', 'sobrou', (v) => (v < 0 ? 'var(--neg)' : 'var(--g3)'))] };

    const fatias = (o) => Object.entries(o).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]);
    const quando = ano === 'todos' ? 'todos os anos' : ano;
    const tabela = anos.slice().reverse().map((y) => {
      const x = somaAno(y);
      return `<tr class="clica" data-ac="saAno" data-v="${y}"><td><button class="lk" data-ac="saAno" data-v="${y}">${y}</button>${y === y0 ? ' <span class="dim men">até hoje</span>' : ''}</td><td class="d n">${R(x.entrou)}</td><td class="d n">${R(x.saiu - x.retirada)}</td><td class="d n"><b>${R(x.lucro)}</b></td><td class="d n">${x.entrou ? Math.round(x.lucro / x.entrou * 100) + '%' : '—'}</td><td class="d n">${R(x.retirada)}</td><td class="d n">${R(x.sobrou)}</td></tr>`;
    }).join('');

    return `<div class="cab"><div class="lin"><h2>Por ano</h2><div class="lin" role="group" aria-label="Ano">${botoes}</div></div><span class="dim men">Conta o dia em que o dinheiro entrou ou saiu. Transferência entre contas não entra.</span></div>
      <div class="nums">${num('Entrou', total.entrou, dif('entrou', true))}${num('Saiu, sem a retirada', total.saiu - total.retirada, '')}${num('Lucro', total.lucro, dif('lucro', true))}${num('Retirada dos sócios', total.retirada, '')}${devo || total.emprestimo ? num('Empréstimos a pagar', devo, `total em aberto hoje${total.emprestimo ? `. ${ano === 'todos' ? 'No total' : 'Em ' + ano}, pego menos devolvido: ${R(total.emprestimo)}, já no "Ficou no caixa"` : ''}`) : ''}${num('Ficou no caixa', total.sobrou, '')}</div>
      <div class="pain"><div class="caixa"><h2>Entrou e saiu em ${quando}</h2><p class="dim men">${porMes ? 'Clique num mês para ver os lançamentos.' : 'Clique num ano para abrir.'}</p>${colunas(es)}${emNumeros(es, porMes ? 'Mês' : 'Ano')}</div>
      <div class="caixa"><h2>Sobrou em ${quando}</h2><p class="dim men">O que entrou menos tudo o que saiu${total.emprestimo ? ', com os empréstimos' : ''}. Abaixo da linha, faltou.</p>${colunas(so)}${emNumeros(so, porMes ? 'Mês' : 'Ano')}</div>
      <div class="caixa"><h2>De onde veio</h2>${barras(fatias(total.e), { fmt: R0, nome: 'entrou' })}</div><div class="caixa"><h2>Para onde foi</h2>${barras(fatias(total.s), { fmt: R0, nome: 'saiu', cor: 'var(--g2)' })}</div></div>
      <div class="caixa rola"><h2>Ano a ano</h2><table class="tab"><thead><tr><th>Ano</th><th class="d">Entrou</th><th class="d">Saiu, sem a retirada</th><th class="d">Lucro</th><th class="d">Lucro em %</th><th class="d">Retirada</th><th class="d">Ficou no caixa</th></tr></thead><tbody>${tabela}</tbody></table></div>`;
  }

  function tela() {
    const s = K.saude(t.E().dados, t.E().hoje, nomeDe);
    const sem = s.semAssinar.n ? `<p class="dim men">Ficam fora destas contas: ${vezes(s.semAssinar.n, 'contrato ainda sem assinatura', 'contratos ainda sem assinatura')}, ${R(s.semAssinar.valor)}.</p>` : '';
    return `<div class="cab"><h2>Como a empresa está hoje</h2><span class="dim men">Sai sozinho dos Lançamentos. Ninguém preenche nada aqui.</span></div>${sinais(s)}${sem}${caixa(s)}${t.emprestimos()}${porAno(s)}`;
  }

  return {
    tela,
    acoes: {
      saAno: (v) => { ano = v; desenhar(); },
      saEmprestimos: () => t.irEmprestimos(),
      saMes: (v) => t.irMes(v)
    }
  };
};
