// A TELA DO FINANCEIRO (contratos, comissões e ajustes; lançamentos e reembolsos em lancamentos.js). Só funciona dentro do
// programa, que põe a sessão nos pedidos.
// Cada botão manda UMA operação ao servidor e redesenha com o que ele devolver. As contas são de calculo.js.
(function () {
  'use strict';
  const K = window.FinanceiroCalculo;
  const $ = (s, e = document) => e.querySelector(s);
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const NO_PROGRAMA = new URLSearchParams(window.location.search).get('app') === '1';
  const comSinal = (s) => (String(s).trim().startsWith('-') ? -1 : 1) * lerValor(s);
  const ABRE_PROJETO = new URLSearchParams(window.location.search).get('proj') === '1'; // programa que sabe abrir o projeto daqui
  let anoContrato = '', doProjeto = null;
  let nomeDoPdf = '';
  const R = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const D = (d) => (d ? d.split('-').reverse().join('/') : '');
  const pc = (v) => String(v).replace('.', ',') + '%';
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mesNome = (m) => MESES[+m.slice(5, 7) - 1] + ' de ' + m.slice(0, 4);
  // "1.234,56" ou "1234.56" -> centavos
  function lerValor(t) {
    const s = String(t).replace(/[^\d,.]/g, '');
    const n = s.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s;
    return Math.round((Number(n) || 0) * 100);
  }
  const emTexto = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let E = null; // o que veio do servidor: { dados, pessoas, eu, hoje }
  let aba = 'contratos', aberto = '', mes = '', vista = 'pessoa', enviando = false, rascunhoRegras = null;
  let revisar = '', escolhas = {}, verSairam = false; // a aba "Revisar os contratos" de quem saiu
  let pendenteDoSino = null; // o sino pediu um lançamento antes de a tela carregar
  const emVoo = new Set(); // operações a caminho do servidor
  let fila = Promise.resolve();
  const expandidos = new Set();

  const dados = () => E.dados;
  const pessoa = (id) => E.pessoas.find((p) => p.id === id);
  const nomeDe = (id) => (pessoa(id) ? pessoa(id).nome : 'Pessoa removida');
  const ficha = (id) => (Object.prototype.hasOwnProperty.call(dados().pessoas, id) ? dados().pessoas[id] : { noTime: false, saiu: '' });
  const contrato = (id) => dados().contratos.find((c) => c.id === id);
  const opcoes = (lista, atual) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const quemPodeFazer = (atual) => [['', 'escolher'], ...E.pessoas.filter((p) => (p.ativo && !K.saiuAte(dados(), p.id, E.hoje)) || p.id === atual).map((p) => [p.id, p.nome])];

  // ---------------------------------------------------------------- servidor
  async function pedir(metodo, corpo) {
    const r = await fetch('/api/app/financeiro', { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, cache: 'no-store' });
    let j = {};
    try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) { const erro = new Error(j.erro || 'Não consegui falar com o servidor.'); erro.status = r.status; erro.extra = j; throw erro; }
    return j;
  }
  function travada(mensagem) { // sem acesso: a tela não mostra nada dos valores
    E = null;
    L.sair();
    PP.sair();
    fecharJanela(); fecharExtrato();
    $('#tela').innerHTML = `<div class="caixa vazio"><p>${esc(mensagem)}</p><p style="margin-top:12px"><button data-ac="recarregar">Tentar de novo</button></p></div>`;
  }
  async function carregar() {
    try {
      E = await pedir('GET');
      if (!mes) mes = mesInicial();
      desenhar();
      if (pendenteDoSino) { const ir = pendenteDoSino; pendenteDoSino = null; ir(); }
    } catch (e) {
      if ([401, 403, 404, 409].includes(e.status)) return travada(e.message + (e.extra && e.extra.precisaAdmin ? ' Clique em "Financeiro", na barra lateral, para digitar a senha.' : ''));
      if (!E) travada('Sem conexão. O Financeiro precisa de internet.'); else avisar('Sem conexão: a tela pode estar desatualizada.', true);
    }
    return undefined;
  }
  // Em fila, uma de cada vez: um campo mudado enquanto outro grava não se perde; o mesmo pedido repetido (clique duplo) não vai duas vezes.
  function fazer(op, d, dito) {
    const marca = op + JSON.stringify(d);
    if (emVoo.has(marca)) return Promise.resolve(null);
    emVoo.add(marca);
    const vez = fila.then(async () => {
      try {
        E = await pedir('POST', { op, dados: d });
        desenhar();
        if (dito) avisar(dito);
        return E;
      } catch (e) {
        if (e.status === 403 || e.status === 401) { travada(e.message); return null; }
        avisar(e.status ? e.message : 'Sem conexão: nada foi salvo. Tente de novo.', true);
        if (e.status) await carregar();
        return null;
      } finally { emVoo.delete(marca); }
    });
    fila = vez.catch(() => {});
    return vez;
  }
  // o mês a pagar: o atual se ainda há o que pagar nele, senão o próximo
  function mesInicial() {
    const atual = E.hoje.slice(0, 7);
    return K.comissoes(dados()).some((x) => x.quem && !x.paga && !x.caixa && x.mes <= atual) ? atual : K.mesMais(atual, 1);
  }

  let relogioAviso = null;
  function avisar(texto, ruim) {
    $('#aviso').innerHTML = `<div class="${ruim ? 'ruim' : ''}">${esc(texto)}</div>`;
    clearTimeout(relogioAviso);
    relogioAviso = setTimeout(() => { $('#aviso').innerHTML = ''; }, ruim ? 7000 : 3500);
  }

  // ---------------------------------------------------------------- janelas
  let aoConfirmar = null, mexeu = false;
  function janela(titulo, corpo, botao, fn, { perigo, larga } = {}) {
    aoConfirmar = fn; mexeu = false;
    $('#janela').innerHTML = `<div class="veu"><div class="jan${larga ? ' larga' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><h2>${esc(titulo)}</h2><form novalidate>${corpo}<p class="erro" role="alert"></p><div class="pe"><button type="button" data-ac="cancelar">${botao ? 'Cancelar' : 'Fechar'}</button>${botao ? `<button type="submit" class="${perigo ? 'verm' : 'pri'}">${esc(botao)}</button>` : ''}</div></form></div></div>`;
    const foco = perigo ? $('#janela [data-ac="cancelar"]') : $('#janela input,#janela select') || $('#janela [data-ac="cancelar"]');
    if (foco) foco.focus();
  }
  function fecharJanela() { $('#janela').innerHTML = ''; aoConfirmar = null; }
  const erroNaJanela = (t) => { $('#janela .erro').textContent = t; return false; };
  const confirmar = (titulo, texto, botao, fn) => janela(titulo, `<p>${esc(texto)}</p>`, botao, fn, { perigo: true });

  // ---------------------------------------------------------------- contratos
  // o ano em que o contrato começou: o do cadastro ou, se a 1ª parcela é de antes (contrato antigo lançado depois), o dela
  const anoDoContrato = (c) => [c.criadoEm, ...c.parcelas.map((p) => p.venc)].filter(Boolean).sort()[0].slice(0, 4);
  // veio do botão "Contrato" de um projeto do programa: acha pela ligação; sem ela, pelo nome
  function contratosDoProjeto(p) {
    const igual = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
    const ligados = dados().contratos.filter((c) => c.projeto && c.projeto.id === p.id);
    return { ligados, parecidos: dados().contratos.filter((c) => !c.projeto && igual(c.proj, p.nome)) };
  }
  function telaDoProjeto(p) {
    const { ligados, parecidos } = contratosDoProjeto(p), soltos = dados().contratos.filter((c) => !c.projeto).sort((a, b) => a.proj.localeCompare(b.proj, 'pt-BR'));
    const nome = (c) => [c.proj, c.cliente, anoDoContrato(c)].filter(Boolean).join(' · ');
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="abrir" data-v="">‹ Contratos</button><h1>${esc(p.nome || 'Projeto')}</h1></div></div>
      ${ligados.length ? `<div class="caixa"><h2>Contratos deste projeto</h2>${ligados.map((c) => `<p><button class="lk" data-ac="abrir" data-v="${esc(c.id)}">${esc(nome(c))}</button> <span class="dim n">${R(c.valor)}</span></p>`).join('')}</div>` : '<div class="caixa"><h2>Nenhum contrato ligado a este projeto</h2><p class="dim">Escolha abaixo qual é o contrato dele. É só uma vez: depois o botão "Contrato" do projeto abre direto.</p></div>'}
      ${soltos.length ? `<div class="caixa"><h2>${ligados.length ? 'Ligar mais um contrato' : 'Qual é o contrato?'}</h2><div class="lin"><select id="contratoSolto" aria-label="Contrato">${opcoes([['', 'escolher'], ...soltos.map((c) => [c.id, nome(c)])], parecidos.length === 1 ? parecidos[0].id : '')}</select><button class="pri" data-ac="ligarContrato">Ligar a este projeto</button></div></div>` : ''}`;
  }
  function telaContratos() {
    if (aberto && contrato(aberto)) return telaContrato(contrato(aberto));
    aberto = '';
    if (doProjeto) return telaDoProjeto(doProjeto);
    const todosContratos = dados().contratos, lista = todosContratos.filter((c) => !anoContrato || anoDoContrato(c) === anoContrato);
    const anosTem = [...new Set([...todosContratos.map(anoDoContrato), ...(anoContrato ? [anoContrato] : [])])].sort().reverse();
    const linha = (c) => {
      const pagas = c.parcelas.filter((p) => p.pagoEm), prox = c.parcelas.filter((p) => !p.pagoEm).sort((a, b) => (a.venc < b.venc ? -1 : 1))[0];
      const falta = K.soma(c.parcelas.filter((p) => !p.pagoEm));
      return `<tr class="clica" data-ac="abrir" data-v="${esc(c.id)}"><td><button class="lk" data-ac="abrir" data-v="${esc(c.id)}">${esc(c.proj)}</button> <span class="dim">${esc(c.cliente)}</span></td><td>${esc(c.tipo)}${CT.esperando(c, PP.ficha(c.id)) && PP.pronto() ? ` <span class="selo">${CT.esperando(c, PP.ficha(c.id))}</span>` : ''}</td><td><div class="lin" style="flex-wrap:nowrap"><div class="barra" style="flex:1"><i style="width:${Math.round(pagas.length / c.parcelas.length * 100)}%"></i></div><span class="n men">${pagas.length}/${c.parcelas.length}</span></div></td><td>${!prox ? '<span class="selo ok">quitado</span>' : prox.venc < E.hoje ? `<span class="selo ruim">venceu ${D(prox.venc)}</span>` : `<span class="dim men">próxima ${D(prox.venc)}</span>`}</td><td class="d n">${R(c.valor)}</td><td class="d n dim">falta ${R(falta)}</td></tr>`;
    };
    if (!PP.pronto()) PP.carregar(); // saber se a ficha do cliente já chegou
    const antes = lista.filter((c) => CT.esperando(c, PP.ficha(c.id))), resto = lista.filter((c) => !antes.includes(c));
    const grupos = [['Antes de começar', antes], ['Em aberto', resto.filter((c) => c.parcelas.some((p) => !p.pagoEm))], ['Quitado', resto.filter((c) => c.parcelas.every((p) => p.pagoEm))]];
    const semRegras = !dados().regras.length;
    return `<div class="cab"><button class="pri" data-ac="novoContrato"${semRegras ? ' disabled' : ''}>+ Novo contrato</button>${todosContratos.length ? `<div class="lin"><label>Começou em <select data-ano-contrato aria-label="Ano do contrato">${opcoes([['', 'todos os anos'], ...anosTem.map((a) => [a, a])], anoContrato)}</select></label><span class="dim men">${lista.length} ${lista.length === 1 ? 'contrato' : 'contratos'}, ${R(K.soma(lista))}</span></div>` : ''}</div>
      ${semRegras ? '<div class="alerta"><div>Antes do primeiro contrato, diga as regras de comissão.</div><button class="peq" data-ac="aba" data-v="ajustes">Abrir Ajustes</button></div>' : ''}
      ${lista.length ? `<div class="caixa rola">${grupos.filter((g) => g[1].length).map(([t, l]) => `<div class="grupo">${t} <span class="dim">${l.length}</span></div><table class="tab"><tbody>${l.map(linha).join('')}</tbody></table>`).join('')}</div>` : `<div class="caixa vazio">${todosContratos.length ? 'Nenhum contrato nesse ano.' : 'Nenhum contrato ainda.'}</div>`}`;
  }

  function telaContrato(c) {
    const total = K.soma(c.parcelas), com = K.comissoes(dados()).filter((x) => x.contrato === c.id);
    const exemplo = c.parcelas[Math.min(1, c.parcelas.length - 1)].valor;
    const situacao = (p) => (p.pagoEm ? `<span class="selo ok">recebida ${D(p.pagoEm)}</span>${p.acertada ? ' <span class="dim men">comissões já acertadas</span>' : ''}` : p.venc < E.hoje ? '<span class="selo ruim">atrasada</span>' : '<span class="selo">a receber</span>');
    const parcelas = c.parcelas.map((p, i) => `<tr><td class="n"><b>${i + 1}/${c.parcelas.length}</b></td><td>${p.pagoEm ? `<span class="n">${D(p.venc)}</span>` : `<input type="date" value="${esc(p.venc)}" data-parc="venc" data-v="${esc(p.id)}" aria-label="Vencimento da parcela ${i + 1}">`}</td><td>${p.pagoEm ? `<span class="n">${R(p.valor)}</span>` : `<input value="${emTexto(p.valor)}" data-parc="valor" data-v="${esc(p.id)}" inputmode="decimal" style="max-width:120px" aria-label="Valor da parcela ${i + 1}">`}</td><td>${situacao(p)}</td><td class="acao">${p.pagoEm ? `<button class="peq" data-ac="desfazerRecebimento" data-v="${esc(p.id)}">Marquei por engano</button>` : `<button class="peq pri" data-ac="receber" data-v="${esc(p.id)}">Cliente pagou</button> <button class="peq" data-ac="cobrar" data-v="${esc(p.id)}">Cobrar</button> <button class="peq" data-ac="apagarParcela" data-v="${esc(p.id)}" title="Apagar esta parcela" aria-label="Apagar a parcela ${i + 1}">×</button>`}</td></tr>`).join('');
    const itens = c.itens.map((it) => {
      const valor = K.parte(exemplo, it.pct), atual = it.hist.length ? it.hist[it.hist.length - 1].quem : '';
      const quem = it.modo === 'time'
        ? `<span class="men">${c.time.map((id) => (K.saiuAte(dados(), id, E.hoje) ? `<s class="dim" title="Saiu em ${D(ficha(id).saiu)}: a parte fica no caixa">${esc(nomeDe(id))}</s>` : esc(nomeDe(id)))).join(', ')}</span> <button class="peq" data-ac="mudarTime">Mudar</button>`
        : `<select data-quem="${esc(it.id)}" aria-label="Quem faz ${esc(it.nome)}">${opcoes(quemPodeFazer(atual), atual)}</select>${it.hist.length > 1 ? `<div class="dim men">antes: ${it.hist.slice(0, -1).filter((h) => h.quem).map((h) => esc(nomeDe(h.quem))).join(', ')}</div>` : ''}`;
      return `<tr><td>${esc(it.nome)}</td><td class="n dim">${pc(it.pct)}</td><td>${quem}</td><td class="d n">${R(valor)}${it.modo === 'time' && c.time.length ? `<br><span class="dim men">${R(K.parte(exemplo, it.pct, c.time.length))} cada</span>` : ''}</td></tr>`;
    }).join('');
    const ct = CT.caixa(c, PP.ficha(c.id));
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="abrir" data-v="">‹ Contratos</button><h1>${esc(c.proj)}</h1><span class="dim">${esc([c.cliente, c.tipo].filter(Boolean).join(' · '))}</span></div><div class="lin"><b class="n" style="font-size:18px">${R(c.valor)}</b>${PP.doContrato(c.id) ? `<button class="peq" data-ac="verProposta" data-v="${esc(PP.doContrato(c.id))}">Abrir a proposta</button>` : ''}${c.projeto && ABRE_PROJETO ? `<button class="peq" data-ac="verProjeto" data-v="${esc(c.projeto.id)}">Abrir o projeto</button>` : ''}${c.projeto && !(c.passos && c.passos.projeto) ? '<button class="peq" data-ac="desligarProjeto">Desligar do projeto</button>' : ''}<button class="peq" data-ac="editarContrato">Corrigir</button><button class="peq" data-ac="excluirContrato">Excluir</button></div></div>
      ${PP.pronto() ? CT.passosHtml(c, PP.ficha(c.id)) : ''}
      <div class="duas"><div class="caixa rola"><div class="cab"><h2>Parcelas</h2><div class="lin">${c.parcelas.some((p) => !p.pagoEm) ? `<button class="peq" data-ac="empurrar" data-v="${esc(`pa|${c.id}|${c.parcelas.find((p) => !p.pagoEm).id}`)}">Mudar várias datas</button>` : ''}<button class="peq" data-ac="maisParcela">+ Parcela</button></div></div>
      ${total !== c.valor ? `<div class="alerta"><div>As parcelas somam ${R(total)} e o contrato é ${R(c.valor)}.</div></div>` : ''}
      <table class="tab"><thead><tr><th>Nº</th><th>Vence</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${parcelas}</tbody></table></div>
      <div class="caixa rola"><h2>Quem faz e quanto recebe</h2><table class="tab"><thead><tr><th>Item</th><th>%</th><th>Quem</th><th class="d">Por parcela</th></tr></thead><tbody>${itens}</tbody></table>
      <p class="dim men" style="margin-top:8px">Já pago em comissões: ${R(K.soma(com.filter((x) => x.paga)))}. A pagar: ${R(K.soma(com.filter((x) => !x.paga && x.quem && !x.sem)))}.</p></div></div>
      <div class="${ct ? 'duas' : ''}">${ct}${PP.caixaDoCliente(c)}</div>`;
  }

  function janelaContrato() {
    const time = E.pessoas.filter((p) => p.ativo && ficha(p.id).noTime).map((p) => p.id);
    const temTime = dados().regras.some((r) => r.modo === 'time');
    janela('Novo contrato', `<div class="campos">
      <div class="tudo"><label for="f-proj">Projeto</label><input id="f-proj" name="proj" maxlength="80"></div>
      <div><label for="f-cli">Cliente</label><input id="f-cli" name="cliente" maxlength="120"></div>
      ${campoTipo('tipo', '')}
      <div><label for="f-valor">Valor do contrato (R$)</label><input id="f-valor" name="valor" inputmode="decimal"></div>
      <div><label for="f-n">Parcelas</label><input id="f-n" name="parcelas" type="number" min="1" max="120" value="1"></div>
      <div><label for="f-pri">1ª parcela vence em</label><input id="f-pri" name="primeiro" type="date" value="${esc(E.hoje)}"></div>
      <div><label for="f-ent">Entrada diferente (opcional)</label><input id="f-ent" name="entrada" inputmode="decimal"></div>
      ${dados().regras.filter((r) => r.modo === 'pessoa').map((r) => `<div><label for="q-${esc(r.id)}">${esc(r.nome)} (${pc(r.pct)})</label><select id="q-${esc(r.id)}" data-regra="${esc(r.id)}">${opcoes(quemPodeFazer(''), '')}</select></div>`).join('')}
      ${temTime ? `<div class="tudo"><label>Quem divide a parte da equipe neste contrato</label><div class="lin">${E.pessoas.filter((p) => p.ativo || time.includes(p.id)).map((p) => `<label class="marcar"><input type="checkbox" data-time="${esc(p.id)}"${time.includes(p.id) ? ' checked' : ''}> ${esc(p.nome)}</label>`).join('')}</div></div>` : ''}
      </div>`, 'Criar contrato', async (f) => {
      const quem = {};
      f.querySelectorAll('[data-regra]').forEach((s) => { if (s.value) quem[s.dataset.regra] = s.value; });
      const d = { proj: f.proj.value.trim(), cliente: f.cliente.value.trim(), tipo: f.tipo.value.trim(), valor: lerValor(f.valor.value), parcelas: Number(f.parcelas.value), primeiro: f.primeiro.value, entrada: lerValor(f.entrada.value) || 0, quem, time: [...f.querySelectorAll('[data-time]:checked')].map((x) => x.dataset.time) };
      if (!d.proj) return erroNaJanela('Dê um nome ao projeto.');
      if (!d.valor) return erroNaJanela('Confira o valor do contrato.');
      if (!d.primeiro) return erroNaJanela('Escolha o dia da 1ª parcela.');
      const r = await fazer('contrato.criar', d, 'Contrato criado.');
      if (r) { aberto = r.contrato; desenhar(); }
      return !!r;
    });
  }

  // ---------------------------------------------------------------- comissões
  const soCom = (l) => l.filter((x) => !x.re), soRe = (l) => l.filter((x) => x.re);
  const tabelaItens = (l) => `<table class="tab"><thead><tr><th>Projeto</th><th>Item</th><th>Parcela</th><th>Cliente pagou</th><th>Conta</th><th class="d">Valor</th></tr></thead><tbody>${l.slice().sort((a, b) => a.proj.localeCompare(b.proj, 'pt-BR') || a.np - b.np).map((x) => `<tr><td><b>${esc(x.proj)}</b></td><td>${esc(x.item)}</td><td class="n">${esc(x.parcela)}</td><td class="n dim">${D(x.clientePagou)}</td><td class="dim">${pc(x.pct)}${x.divide > 1 ? ' ÷ ' + x.divide : ''} de ${R(x.base)}</td><td class="d n">${R(x.valor)}</td></tr>`).join('')}</tbody></table>`;

  // Previsão (em cinza): o que a equipe recebe SE o cliente pagar em dia. Não soma no "falta pagar" e não tem botão de pagar.
  function blocoPrevisao() {
    const l = K.comissoesPrevistas(dados(), E.hoje).filter((x) => x.mes === mes);
    if (!l.length) return '';
    const quem = [...new Set(l.map((x) => x.quem))].sort((a, b) => (a ? nomeDe(a) : '~').localeCompare(b ? nomeDe(b) : '~', 'pt-BR'));
    return `<div class="caixa previsao"><div class="cab" style="margin:0 0 6px"><h2>Previsão: o cliente ainda não pagou</h2><b class="n">${R(K.soma(l))}</b></div>
      <p class="men" style="margin-bottom:8px">Se os clientes pagarem em dia, isto entra para pagar em 1º de ${mesNome(mes)}. Não está somado acima.</p>
      <table class="tab"><tbody>${quem.map((id) => { const d = l.filter((x) => x.quem === id); return d.map((x, i) => `<tr><td>${i ? '' : `<b>${id ? esc(nomeDe(id)) : 'Sem ninguém definido'}</b>`}</td><td>${esc(x.proj)}</td><td>${esc(x.item)}</td><td class="n">${esc(x.parcela)} · vence ${D(x.venc)}</td><td class="d n">${R(x.valor)}</td></tr>`).join(''); }).join('')}</tbody></table></div>`;
  }
  function telaComissoes() {
    const com = K.comissoes(dados());
    const sem = com.filter((x) => x.sem);
    const ids = [...new Set(com.filter((x) => x.quem).map((x) => x.quem))];
    const gente = ids.map((id) => ({ id, devido: K.aPagar(com, id, mes), pagas: K.pagasNoMes(com, id, mes) })).filter((x) => x.devido.length || x.pagas.length).sort((a, b) => nomeDe(a.id).localeCompare(nomeDe(b.id), 'pt-BR'));
    const falta = K.soma(gente.flatMap((g) => g.devido)), pago = K.soma(gente.flatMap((g) => g.pagas)), caixa = com.filter((x) => x.caixa && x.mes === mes);
    const pessoas = gente.map((g) => {
      const ab = expandidos.has(g.id), todas = [...g.devido, ...g.pagas];
      const pgs = [...new Set(g.pagas.map((x) => x.pg))];
      const partes = soRe(todas).length ? [soCom(todas).length ? `comissões ${R(K.soma(soCom(todas)))}` : '', `reembolsos ${R(K.soma(soRe(todas)))}`].filter(Boolean).join(' + ') : `${todas.length} ${todas.length === 1 ? 'item' : 'itens'}`;
      return `<div class="pess"><div class="pess-t"><button class="nome" data-ac="expandir" data-v="${esc(g.id)}" aria-expanded="${ab}"><b>${esc(nomeDe(g.id))}</b> <span class="dim men">${partes} ${ab ? '▾' : '▸'}</span></button><span class="tot n">${R(K.soma(todas))}</span><button data-ac="extrato" data-v="${esc(g.id)}">Extrato</button>${g.devido.length ? `<button class="pri" data-ac="pagar" data-v="${esc(g.id)}">Marcar como pago${g.pagas.length ? ` (${R(K.soma(g.devido))})` : ''}</button>` : '<span class="selo ok">pago</span>'}</div>
        ${ab ? `<div class="pess-c">${soCom(todas).length ? tabelaItens(soCom(todas)) : ''}${soRe(todas).length ? L.tabelaRe(soRe(todas)) : ''}${pgs.map((id) => { const pg = dados().pagamentos.find((p) => p.id === id); return pg ? `<p class="men dim" style="margin-top:8px">Pago ${R(pg.valor)} em ${D(pg.data)}. <button class="peq" data-ac="desfazerPagamento" data-v="${esc(pg.id)}">Desfazer este pagamento</button></p>` : ''; }).join('')}</div>` : ''}</div>`;
    }).join('');
    const doMes = com.filter((x) => x.mes === mes && x.quem && !x.caixa);
    const projetos = [...new Set(doMes.map((x) => x.proj))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((p) => {
      const l = doMes.filter((x) => x.proj === p);
      return `<div class="pess"><div class="pess-t"><span class="nome"><b>${esc(p)}</b></span><span class="tot n">${R(K.soma(l))}</span></div><div class="pess-c"><table class="tab"><tbody>${l.map((x) => `<tr><td>${esc(x.item)}</td><td class="n">${esc(x.parcela)}</td><td>${esc(nomeDe(x.quem))}</td><td class="d n">${x.paga ? '<span class="selo ok">pago</span> ' : ''}${R(x.valor)}</td></tr>`).join('')}</tbody></table></div></div>`;
    }).join('');
    const alerta = sem.length ? `<div class="alerta"><div>${[...new Set(sem.map((x) => x.contrato + '|' + x.itemId))].map((k) => { const l = sem.filter((y) => y.contrato + '|' + y.itemId === k); return `<p><b>${esc(l[0].proj)}</b>: ninguém definido em ${esc(l[0].item)}. ${R(K.soma(l))} esperando. <button class="peq" data-ac="abrir" data-v="${esc(l[0].contrato)}">Definir</button></p>`; }).join('')}</div></div>` : '';
    return `<div class="cab"><span class="mes"><button class="peq" data-ac="mes" data-v="-1" aria-label="Mês anterior">‹</button><b>Pagar em 1º de ${mesNome(mes)}</b><button class="peq" data-ac="mes" data-v="1" aria-label="Próximo mês">›</button></span><div class="lin"><button data-ac="novoRe">+ Reembolso</button><button class="${vista === 'pessoa' ? 'pri' : ''}" data-ac="vista" data-v="pessoa">Por pessoa</button><button class="${vista === 'projeto' ? 'pri' : ''}" data-ac="vista" data-v="projeto">Por projeto</button></div></div>
      ${alerta}${L.paraConferir()}
      <div class="nums"><div class="num"><span>Falta pagar</span><b>${R(falta)}</b></div><div class="num"><span>Já pago neste mês</span><b>${R(pago)}</b></div>${caixa.length ? `<div class="num"><span>Ficou no caixa</span><b>${R(K.soma(caixa))}</b><span>parte de ${esc([...new Set(caixa.map((x) => nomeDe(x.caixa)))].join(', '))}</span></div>` : ''}</div>
      ${vista === 'pessoa' ? pessoas || '<div class="caixa vazio">Nada para pagar neste mês.</div>' : projetos || '<div class="caixa vazio">Nada neste mês.</div>'}${blocoPrevisao()}`;
  }

  function abrirExtrato(id) {
    const com = K.comissoes(dados()), l = [...K.aPagar(com, id, mes), ...K.pagasNoMes(com, id, mes)];
    const falta = K.soma(l.filter((x) => !x.paga));
    nomeDoPdf = 'Extrato ' + nomeDe(id) + ' ' + mes;
    $('#extrato').hidden = false;
    $('#extrato').innerHTML = `<div class="cab nao-imprime"><button data-ac="fecharExtrato">‹ Voltar</button><button class="pri" data-ac="imprimir">${NO_PROGRAMA ? 'Salvar em PDF' : 'Imprimir'}</button></div>
      <div class="papel"><h3>Extrato de ${soRe(l).length ? (soCom(l).length ? 'comissões e reembolsos' : 'reembolsos') : 'comissões'}: ${esc(nomeDe(id))}</h3><p class="dim" style="margin-bottom:14px">Pagamento de 1º de ${mesNome(mes)} · emitido em ${D(E.hoje)}</p>${soCom(l).length ? tabelaItens(soCom(l)) : ''}${soRe(l).length ? `<h4>Reembolsos</h4>${L.tabelaRe(soRe(l), true)}` : ''}
      <div class="total"><span>Total</span><span class="n">${R(K.soma(l))}</span></div>${falta && falta !== K.soma(l) ? `<p class="dim" style="margin-top:6px">Já pago: ${R(K.soma(l) - falta)}. Falta: ${R(falta)}.</p>` : !falta ? '<p class="dim" style="margin-top:6px">Pago.</p>' : ''}</div>`;
    $('#tela').hidden = true;
  }
  function abrirFolha(nome, miolo) {
    nomeDoPdf = nome;
    $('#extrato').hidden = false;
    $('#extrato').innerHTML = `<div class="cab nao-imprime"><button data-ac="fecharExtrato">‹ Voltar</button><button class="pri" data-ac="imprimir">${NO_PROGRAMA ? 'Salvar em PDF' : 'Imprimir'}</button></div>${miolo}`;
    $('#tela').hidden = true;
    window.scrollTo(0, 0);
  }
  function fecharExtrato() { $('#extrato').hidden = true; $('#extrato').innerHTML = ''; $('#tela').hidden = false; }

  // ---------------------------------------------------------------- ajustes
  // ---------------------------------------------------------------- quem saiu
  // Contratos ainda com parcela a receber em que a pessoa é a responsável de uma etapa, e os em que ela está na divisão da equipe.
  function pendencias(id) {
    const abertos = dados().contratos.filter((c) => c.parcelas.some((p) => !p.pagoEm));
    const resp = [];
    for (const c of abertos) for (const it of c.itens) if (it.modo === 'pessoa' && it.hist.length && it.hist[it.hist.length - 1].quem === id) resp.push({ c, it });
    const time = abertos.filter((c) => c.time.includes(id) && c.itens.some((it) => it.modo === 'time'));
    return { resp, time };
  }
  const jaSaiu = (p) => !p.ativo || K.saiuAte(dados(), p.id, E.hoje);
  function avisosDeSaida() {
    return E.pessoas.filter((p) => ficha(p.id).saiu && pendencias(p.id).resp.length).map((p) => {
      const n = pendencias(p.id).resp.length, quando = ficha(p.id).saiu <= E.hoje ? 'saiu' : 'sai';
      return `<div class="alerta"><div><b>${esc(p.nome)}</b> ${quando} em ${D(ficha(p.id).saiu)}: ${n === 1 ? '1 etapa de contrato ainda está' : n + ' etapas de contratos ainda estão'} com ela.</div><button class="peq" data-ac="revisar" data-v="${esc(p.id)}">Revisar os contratos</button></div>`;
    }).join('');
  }
  function quadroEquipe() {
    const linha = (p) => {
      const n = pendencias(p.id).resp.length, saiu = ficha(p.id).saiu;
      return `<tr><td>${esc(p.nome)} <span class="dim men">${esc(p.cargo)}</span></td><td><input type="checkbox" data-notime="${esc(p.id)}"${ficha(p.id).noTime ? ' checked' : ''} aria-label="${esc(p.nome)} divide a equipe"></td><td class="n">${saiu ? D(saiu) : (p.ativo ? '<span class="dim">—</span>' : '<span class="dim">desativada</span>')}</td><td class="acao">${saiu ? `<button class="peq" data-ac="revisar" data-v="${esc(p.id)}">Contratos${n ? ` (${n})` : ''}</button>` : ''}</td></tr>`;
    };
    const cabeca = '<thead><tr><th>Pessoa</th><th>Divide a equipe</th><th>Saída</th><th></th></tr></thead>';
    const atuais = E.pessoas.filter((p) => !jaSaiu(p)), sairam = E.pessoas.filter(jaSaiu);
    return `<div class="caixa rola"><h2>Equipe</h2><p class="dim men" style="margin-bottom:8px">"Divide a equipe" já vem marcado nos contratos novos. Quem saiu deixa de receber o que o cliente pagar daquele dia em diante; a parte da divisão fica no caixa. A data de saída se põe na tela de Equipe do programa: lá ela também tira o acesso.</p>
      <table class="tab">${cabeca}<tbody>${atuais.map(linha).join('')}</tbody></table>
      ${sairam.length ? `<button class="peq" style="margin-top:10px" data-ac="verSairam" aria-expanded="${verSairam}">${verSairam ? '▾' : '▸'} Quem saiu (${sairam.length})</button>${verSairam ? `<table class="tab" style="margin-top:8px">${cabeca}<tbody>${sairam.map(linha).join('')}</tbody></table>` : ''}` : ''}</div>`;
  }
  // A aba de revisão: em cada etapa que ainda está com quem saiu, quem assume. O que o cliente pagar entre a saída e a troca vai
  // para quem assumir (calculo.quemNaFase); na divisão da equipe nada muda: a parte dela fica no caixa.
  function telaRevisar(id) {
    const p = pessoa(id), { resp, time } = pendencias(id), saiu = ficha(id).saiu;
    const nome = p ? p.nome : 'Pessoa removida', chave = (x) => x.c.id + '|' + x.it.id;
    const opc = (atual) => opcoes(quemPodeFazer('').filter(([v]) => v !== id).map(([v, t]) => [v, v ? t : 'escolher']), atual);
    const linhas = resp.map((x) => `<tr><td><b>${esc(x.c.proj)}</b>${x.c.cliente ? ` <span class="dim men">${esc(x.c.cliente)}</span>` : ''}</td><td>${esc(x.it.nome)} <span class="dim men">${pc(x.it.pct)}</span></td><td><select data-troca="${esc(chave(x))}" aria-label="Quem assume ${esc(x.it.nome)} em ${esc(x.c.proj)}">${opc(escolhas[chave(x)] || '')}</select></td></tr>`).join('');
    const escolhidas = resp.filter((x) => escolhas[chave(x)]).length;
    return `<div class="cab"><button class="peq" data-ac="sairRevisar">← Ajustes</button></div>
      <div class="caixa rola"><h2>Contratos de ${esc(nome)}</h2><p class="dim men" style="margin-bottom:10px">${saiu ? `${saiu <= E.hoje ? 'Saiu' : 'Sai'} em ${D(saiu)}. ` : ''}Escolha quem assume cada etapa. O que o cliente pagar a partir da saída vai para quem assumir; o que ele pagou antes continua de ${esc(nome)}.</p>
      ${resp.length ? `<div class="lin" style="margin-bottom:10px"><label for="todos">Todos para</label><select id="todos" data-todos="1">${opc('')}</select></div>
        <table class="tab"><thead><tr><th>Contrato</th><th>Etapa</th><th>Quem assume</th></tr></thead><tbody>${linhas}</tbody></table>
        <div class="cab" style="margin:12px 0 0"><span class="dim men">${escolhidas} de ${resp.length} escolhidas. As que ficarem em "escolher" continuam com ${esc(nome)}.</span><button class="pri" data-ac="salvarTrocas"${escolhidas ? '' : ' disabled'}>Salvar as trocas</button></div>`
        : '<p>Nenhuma etapa de contrato em andamento está com ela. Nada a trocar.</p>'}</div>
      ${time.length ? `<div class="caixa rola"><h2>Na divisão da equipe</h2><p class="dim men" style="margin-bottom:8px">${saiu ? 'A partir da saída, a parte dela nestes contratos fica no caixa. Não precisa mexer.' : 'Quando a saída for marcada, a parte dela nestes contratos fica no caixa.'}</p><p>${time.map((c) => esc(c.proj)).join(', ')}</p></div>` : ''}`;
  }

  function telaAjustes() {
    if (revisar) return telaRevisar(revisar);
    const regras = rascunhoRegras || dados().regras.map((r) => ({ ...r, pct: String(r.pct).replace('.', ',') }));
    const linhas = regras.map((r, i) => `<tr><td><input value="${esc(r.nome)}" maxlength="40" data-regra-campo="nome" data-i="${i}" aria-label="Nome do item"></td><td style="width:90px"><input value="${esc(r.pct)}" inputmode="decimal" data-regra-campo="pct" data-i="${i}" aria-label="Porcentagem"></td><td style="width:250px"><select data-regra-campo="modo" data-i="${i}" aria-label="Quem recebe">${opcoes([['pessoa', 'Uma pessoa (quem faz)'], ['time', 'Dividido entre a equipe']], r.modo)}</select></td><td class="acao"><button class="peq" data-ac="tirarRegra" data-v="${i}" aria-label="Tirar este item">×</button></td></tr>`).join('');
    const total = regras.reduce((s, r) => s + (Number(String(r.pct).replace(',', '.')) || 0), 0);
    return `${avisosDeSaida()}<div class="caixa rola"><h2>Regras de comissão</h2><p class="dim men" style="margin-bottom:8px">Porcentagem sobre cada parcela que o cliente paga. Mudar aqui vale para os próximos contratos: os já criados guardam as regras do dia.</p>
      <table class="tab"><thead><tr><th>Item</th><th>%</th><th>Quem recebe</th><th></th></tr></thead><tbody>${linhas}</tbody></table>
      <div class="cab" style="margin:10px 0 0"><button class="peq" data-ac="maisRegra">+ Item</button><div class="lin"><span class="dim men">Total: ${pc(Math.round(total * 100) / 100)}</span>${rascunhoRegras ? '<button class="peq" data-ac="largarRegras">Descartar</button>' : ''}<button class="peq pri" data-ac="salvarRegras"${rascunhoRegras ? '' : ' disabled'}>Salvar regras</button></div></div></div>
      ${quadroEquipe()}
      <div class="caixa"><h2>RT para a equipe</h2><label class="marcar"><input type="checkbox" data-rt="liga"${dados().rt.liga ? ' checked' : ''}> Dividir uma parte da RT com quem divide a equipe</label><div class="lin" style="margin-top:8px"><input data-rt="pct" value="${String(dados().rt.pct).replace('.', ',')}" inputmode="decimal" style="width:90px" aria-label="Porcentagem da RT"><span>% do total da RT, dividido entre elas</span></div><p class="dim men" style="margin-top:8px">Vale para as próximas. Numa RT só dá para mudar, abrindo ela em Lançamentos.</p>
        <div class="lin" style="margin-top:12px"><label for="rt-confere" style="margin:0">Quem confere a RT dos itens fechados nos orçamentos</label><select id="rt-confere" data-rtconfere="1">${opcoes([['', 'Todos os admins'], ...E.pessoas.filter((p) => p.admin && (p.ativo || p.id === dados().rtConferir.quem)).map((p) => [p.id, p.nome])], dados().rtConferir.quem)}</select></div>
        <p class="dim men" style="margin-top:4px">Recebe o aviso no sino quando um item vira "fechado".</p></div>
      ${anosHtml()}
      ${HI.ajustesHtml()}
      ${CT.ajustesHtml()}
      <div class="caixa"><h2>Contas e Pix</h2><p class="dim men" style="margin-bottom:8px">${dados().contas.length ? dados().contas.map((c) => esc(c.nome) + (c.fora ? ' (fora de uso)' : '')).join(', ') : 'Nenhuma conta ainda.'}</p><button class="peq" data-ac="aba" data-v="lancamentos">Abrir em Lançamentos</button></div>`;
  }
  // PRIMEIROS PASSOS: só para quem está começando. Some no primeiro contrato (ou quando a pessoa fecha).
  const PASSOS_FECHADOS = 'renderia-fin-comeco';
  const fechouPassos = () => { try { return localStorage.getItem(PASSOS_FECHADOS) === '1'; } catch (e) { return false; } };
  function primeirosPassos() {
    const d = dados();
    if (d.contratos.length || fechouPassos()) return '';
    const passos = [
      [d.contas.length > 0, 'Cadastre as contas do banco', 'Com o saldo do dia em que você começa.', 'lancamentos', 'Abrir Lançamentos'],
      [d.regras.length > 0, 'Diga as regras de comissão', 'Quem recebe parte de cada parcela que o cliente paga, e quanto.', 'ajustes', 'Abrir Ajustes'],
      [!!d.modeloContrato, 'Complete o modelo do contrato', 'Já vem um texto de exemplo. Peça para um advogado conferir.', 'ajustes', 'Abrir Ajustes'],
      [false, 'Crie o primeiro contrato', 'As parcelas aparecem sozinhas em Lançamentos.', 'contratos', 'Abrir Contratos']
    ];
    const agora = passos.findIndex((p) => !p[0]);
    return `<div class="caixa comeco"><div class="cab"><h2>Primeiros passos</h2><button class="peq" data-ac="fecharPassos">Não mostrar mais</button></div><ol>${passos.map(([ok, t, dica, onde, botao], i) => `<li class="${ok ? 'ok' : i === agora ? 'agora' : ''}"><div><b>${t}</b>${ok ? ' <span class="dim">feito</span>' : ''}<p class="dim men">${dica}</p></div>${i === agora && aba !== onde ? `<button class="peq pri" data-ac="aba" data-v="${onde}">${botao}</button>` : ''}</li>`).join('')}</ol></div>`;
  }
  const rascunho = () => { if (!rascunhoRegras) rascunhoRegras = dados().regras.map((r) => ({ ...r, pct: String(r.pct).replace('.', ',') })); return rascunhoRegras; };

  // ---------------------------------------------------------------- tudo
  // Com a janela de escolher arquivo aberta, a tela espera para se redesenhar: o campo sumiria e o arquivo escolhido se perderia.
  let escolhendo = null, faltaDesenhar = false;
  const soltarEscolha = () => { if (!escolhendo) return; escolhendo = null; if (faltaDesenhar) { faltaDesenhar = false; desenhar(); } };
  document.addEventListener('click', (ev) => {
    const campo = ev.target;
    if (!campo.matches || !campo.matches('input[type=file]')) return;
    escolhendo = campo;
    // depois de quem trata o arquivo
    for (const fim of ['change', 'cancel']) campo.addEventListener(fim, () => setTimeout(() => { if (escolhendo === campo) soltarEscolha(); }, 0), { once: true });
  }, true);
  // mexeu na tela = a janela do Windows já fechou, mesmo sem aviso
  for (const gesto of ['pointerdown', 'keydown']) document.addEventListener(gesto, soltarEscolha, true);
  function desenhar() {
    if (!E) return;
    if (escolhendo) { faltaDesenhar = true; return; }
    const abas = [['propostas', 'Propostas'], ['contratos', 'Contratos'], ['lancamentos', 'Lançamentos'], ['comissoes', 'Comissões'], ['saude', 'Saúde da empresa'], ['ajustes', 'Ajustes']];
    const corpo = aba === 'propostas' ? PP.tela() : aba === 'contratos' ? telaContratos() : aba === 'lancamentos' ? L.tela() : aba === 'comissoes' ? telaComissoes() : aba === 'saude' ? SA.tela() : telaAjustes();
    const foco = ondeEstaOCursor();
    $('#tela').innerHTML = `<div class="abas" role="tablist">${abas.map(([k, t]) => `<button role="tab" aria-selected="${aba === k}" class="${aba === k ? 'on' : ''}" data-ac="aba" data-v="${k}">${t}</button>`).join('')}</div>${primeirosPassos()}${corpo}`;
    devolverCursor(foco);
    PP.desenharGaveta(aba === 'propostas');
  }
  const CAMPOS = ['data-troca', 'data-todos', 'data-parc', 'data-v', 'data-quem', 'data-notime', 'data-saiu', 'data-regra-campo', 'data-i', 'data-l', 'data-f', 'data-rt', 'data-nota'];
  function ondeEstaOCursor() {
    const el = document.activeElement;
    if (!el || !el.matches || !el.matches('#tela input:not([type=file]), #tela select, #tela textarea')) return null;
    const quais = CAMPOS.filter((a) => el.hasAttribute(a)).map((a) => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join('');
    // o que foi digitado e ainda não saiu do campo
    return quais ? { quais, digitado: el.type !== 'checkbox' && el.tagName === 'INPUT' && el.value !== el.defaultValue ? el.value : null } : null;
  }
  function devolverCursor(foco) {
    const el = foco && $(foco.quais);
    if (!el) return;
    if (foco.digitado !== null) el.value = foco.digitado;
    el.focus({ preventScroll: true });
  }

  const ACOES = {
    recarregar: () => carregar(),
    aba: (v) => { if (L.pendente()) return avisar('Há coisas digitadas num lançamento. Salve ou volte para a lista antes.', true); L.sair(); if (v === 'propostas' && aba !== 'propostas') PP.atualizar(); aba = v; aberto = ''; doProjeto = null; revisar = ''; escolhas = {}; return desenhar(); },
    revisar: (v) => { aba = 'ajustes'; revisar = v; escolhas = {}; desenhar(); return window.scrollTo(0, 0); },
    sairRevisar: () => { revisar = ''; escolhas = {}; desenhar(); },
    verSairam: () => { verSairam = !verSairam; desenhar(); },
    salvarTrocas: async () => {
      const trocas = Object.entries(escolhas).filter(([, quem]) => quem).map(([k, quem]) => { const [contrato, item] = k.split('|'); return { contrato, item, quem }; });
      if (!trocas.length) return avisar('Escolha quem assume pelo menos uma etapa.', true);
      const antes = escolhas;
      escolhas = {};
      if (!(await fazer('contrato.quemVarios', { trocas }, trocas.length === 1 ? 'Troca salva.' : trocas.length + ' trocas salvas.'))) { escolhas = antes; desenhar(); }
    },
    abrir: (v) => { if (L.pendente()) return avisar('Salve o que digitou antes de sair deste lançamento.', true); L.sair(); aba = 'contratos'; aberto = v; doProjeto = null; desenhar(); return window.scrollTo(0, 0); },
    cobrar: (v) => {
      const c = contrato(aberto), i = c.parcelas.findIndex((x) => x.id === v), p = c.parcelas[i];
      L.mensagem('', { parcela: `${i + 1}/${c.parcelas.length}`, proj: c.proj, valor: p.valor, venc: p.venc });
    },
    irPagar: (v) => { if (L.pendente()) return avisar('Salve o que digitou antes de sair deste lançamento.', true); const [m, quem] = v.split('|'); L.sair(); aba = 'comissoes'; mes = m; vista = 'pessoa'; expandidos.add(quem); desenhar(); return window.scrollTo(0, 0); },
    novoContrato: () => janelaContrato(),
    cancelar: () => fecharJanela(),
    editarContrato: () => {
      const c = contrato(aberto);
      janela('Corrigir contrato', `<div class="campos"><div class="tudo"><label>Projeto</label><input name="proj" value="${esc(c.proj)}" maxlength="80"></div><div><label>Cliente</label><input name="cliente" value="${esc(c.cliente)}" maxlength="120"></div>${campoTipo('tipo', c.tipo)}<div><label>Valor do contrato (R$)</label><input name="valor" value="${emTexto(c.valor)}" inputmode="decimal"></div></div><p class="dim men">As parcelas não mudam sozinhas: corrija cada uma na lista.</p>`, 'Salvar', async (f) => {
        if (!lerValor(f.valor.value)) return erroNaJanela('Confira o valor.');
        return !!(await fazer('contrato.mudar', { contrato: c.id, proj: f.proj.value, cliente: f.cliente.value, tipo: f.tipo.value, valor: lerValor(f.valor.value) }, 'Salvo.'));
      });
    },
    excluirContrato: () => { const c = contrato(aberto); confirmar('Excluir contrato', `Excluir o contrato de ${c.proj}? As parcelas dele somem.`, 'Excluir', async () => { const r = await fazer('contrato.excluir', { contrato: c.id }, 'Contrato excluído.'); if (r) { PP.esquecer(); desenhar(); } return !!r; }); },
    mudarTime: () => {
      const c = contrato(aberto);
      janela('Quem divide a parte da equipe', `<div>${E.pessoas.filter((p) => p.ativo || c.time.includes(p.id)).map((p) => `<label class="marcar"><input type="checkbox" data-time="${esc(p.id)}"${c.time.includes(p.id) ? ' checked' : ''}> ${esc(p.nome)}</label>`).join('')}</div><p class="dim men">Depois do primeiro pagamento à equipe, esta divisão não muda mais.</p>`, 'Salvar', async (f) => !!(await fazer('contrato.time', { contrato: c.id, time: [...f.querySelectorAll('[data-time]:checked')].map((x) => x.dataset.time) }, 'Salvo.')));
    },
    maisParcela: () => janela('Nova parcela', `<div class="campos"><div><label>Vence em</label><input name="venc" type="date" value="${esc(E.hoje)}"></div><div><label>Valor (R$)</label><input name="valor" inputmode="decimal"></div></div>`, 'Acrescentar', async (f) => {
      if (!lerValor(f.valor.value)) return erroNaJanela('Confira o valor.');
      return !!(await fazer('parcela.adicionar', { contrato: aberto, venc: f.venc.value, valor: lerValor(f.valor.value) }, 'Parcela acrescentada.'));
    }),
    apagarParcela: (v) => confirmar('Apagar parcela', 'Apagar esta parcela do contrato?', 'Apagar', async () => !!(await fazer('parcela.excluir', { contrato: aberto, parcela: v }))),
    receber: (v) => {
      const p = contrato(aberto).parcelas.find((x) => x.id === v);
      janela('Cliente pagou', `<div class="campos"><div><label>Dia em que o dinheiro entrou</label><input name="data" type="date" value="${esc(E.hoje)}" max="${esc(E.hoje)}"></div>${L.campoConta('conta', 'Entrou na conta')}</div><p>Parcela de <b>${R(p.valor)}</b>.</p><label class="marcar"><input type="checkbox" name="acertada"> As comissões desta parcela já foram pagas, antes de usar o RENDERIA</label>`, 'Confirmar recebimento', async (f) => !!(await fazer('parcela.pagar', { contrato: aberto, parcela: v, data: f.data.value, conta: f.conta && !f.acertada.checked ? f.conta.value : '', acertada: f.acertada.checked }, 'Recebimento anotado.')));
    },
    desfazerRecebimento: (v) => confirmar('Marquei por engano', 'Voltar esta parcela para "a receber"? As comissões dela somem da lista.', 'Voltar para a receber', async () => !!(await fazer('parcela.desfazer', { contrato: aberto, parcela: v }))),
    mes: (v) => { mes = K.mesMais(mes, Number(v)); desenhar(); },
    vista: (v) => { vista = v; desenhar(); },
    expandir: (v) => { if (expandidos.has(v)) expandidos.delete(v); else expandidos.add(v); desenhar(); },
    extrato: (v) => abrirExtrato(v),
    fecharExtrato: () => fecharExtrato(),
    // dentro do programa quem gera o arquivo é ele (financeiro-tela.js): a janela de imprimir do Windows travava a tela
    imprimir: () => { if (NO_PROGRAMA) window.location.hash = 'pdf-' + Date.now() + '|' + encodeURIComponent(nomeDoPdf); else window.print(); },
    pagar: (v) => {
      const lista = K.aPagar(K.comissoes(dados()), v, mes), total = K.soma(lista), doMes = mes;
      janela('Marcar como pago', `<p>Você pagou <b>${R(total)}</b> a <b>${esc(nomeDe(v))}</b>?</p><div class="campos"><div><label>Dia do pagamento</label><input name="data" type="date" value="${esc(E.hoje)}" max="${esc(E.hoje)}"></div>${L.campoConta('conta', 'Saiu da conta')}<div class="tudo"><label>Comprovante (opcional)</label><input name="arq" type="file" accept="${L.ACEITA}"></div></div><p class="dim men">O RENDERIA não envia dinheiro: ele só anota que foi pago.</p>`, 'Sim, está pago', async (f) => {
        const anexo = await L.enviarDaJanela(f.arq);
        if (anexo === null) return false;
        return !!(await fazer('pagamento.fazer', { pessoa: v, mes: doMes, data: f.data.value, esperado: total, conta: f.conta ? f.conta.value : '', anexo }, 'Pagamento anotado.'));
      });
    },
    desfazerPagamento: (v) => confirmar('Desfazer pagamento', 'Voltar estes itens para "falta pagar"? Use só se o pagamento foi marcado por engano. O comprovante anexado, se houver, é apagado.', 'Desfazer', async () => !!(await fazer('pagamento.desfazer', { id: v }, 'Pagamento desfeito.'))),
    maisRegra: () => { rascunho().push({ nome: '', pct: '', modo: 'pessoa' }); desenhar(); const campos = document.querySelectorAll('[data-regra-campo="nome"]'); campos[campos.length - 1].focus(); },
    tirarRegra: (v) => { rascunho().splice(Number(v), 1); desenhar(); },
    largarRegras: () => { rascunhoRegras = null; desenhar(); },
    salvarRegras: async () => {
      const regras = rascunho().map((r) => ({ id: r.id, nome: r.nome.trim(), pct: Number(String(r.pct).replace(',', '.')), modo: r.modo }));
      if (regras.some((r) => !r.nome)) return avisar('Todo item precisa de um nome.', true);
      if (regras.some((r) => !(r.pct > 0 && r.pct <= 100))) return avisar('Confira as porcentagens.', true);
      const antes = rascunhoRegras;
      rascunhoRegras = null;
      if (!(await fazer('regras.salvar', { regras }, 'Regras salvas.'))) { rascunhoRegras = antes; desenhar(); }
      return undefined;
    }
  };

  function abrirNoNavegador(u) { const inteiro = new URL(u, window.location.href).href; if (NO_PROGRAMA) window.location.hash = 'abrir-' + Date.now() + '|' + encodeURIComponent(inteiro); else window.open(inteiro, '_blank', 'noopener'); }
  // lançamentos, contas, fixos e reembolsos
  const L = window.FinanceiroLancamentos({
    K, $, esc, R, D, pc, mesNome, lerValor, emTexto, opcoes, janela, confirmar, erroNaJanela, fecharJanela, fazer, avisar, desenhar,
    E: () => E, pessoa, ficha,
    // o quadro não abre janelas: quem abre o anexo no navegador é o programa
    abrirLink: (u) => abrirNoNavegador(u)
  });
  Object.assign(ACOES, L.acoes);

  ACOES.ligarContrato = async () => {
    const id = $('#contratoSolto').value;
    if (!id) { avisar('Escolha o contrato.', true); return; }
    if (await fazer('contrato.ligar', { contrato: id, projetoId: doProjeto.id, nome: doProjeto.nome }, 'Contrato ligado ao projeto.')) { doProjeto = null; aberto = id; desenhar(); }
  };
  ACOES.desligarProjeto = () => { const c = contrato(aberto); confirmar('Desligar do projeto', `O contrato de ${c.proj} deixa de aparecer no projeto ${c.projeto.nome}. Nada é apagado.`, 'Desligar', async () => !!(await fazer('contrato.ligar', { contrato: c.id }, 'Desligado.'))); };
  ACOES.fecharPassos = () => { try { localStorage.setItem(PASSOS_FECHADOS, '1'); } catch (e) { /* sem guardar, volta na próxima */ } desenhar(); };
  ACOES.verProjeto = (id) => { window.location.hash = 'projeto-' + Date.now() + '|' + id; };
  ACOES.verProposta = (id) => { aba = 'propostas'; PP.abrir(id); desenhar(); };

  // Anos fechados: tudo o que conta num ano fechado fica só para consulta (o servidor confere)
  function anosHtml() {
    const dias = [...dados().lancamentos.flatMap((a) => [a.venc, a.pagoEm]), ...dados().contratos.flatMap((c) => c.parcelas.map((p) => p.pagoEm || p.venc))].filter(Boolean);
    const ate = Number(E.hoje.slice(0, 4)), de = Math.min(ate, ...dias.map((x) => Number(x.slice(0, 4))));
    const fechados = dados().anosFechados || [], anos = [];
    for (let a = ate; a >= de; a--) anos.push(String(a));
    return `<div class="caixa"><h2>Anos fechados</h2><p class="dim men" style="margin-bottom:8px">Ano fechado fica só para consulta: ninguém lança, muda, marca como pago ou exclui o que conta nele. Ao fechar, você diz quanto tem de verdade em cada conta e o ano seguinte começa com esse valor.</p>
      <div class="lin">${anos.map((a) => fechados.includes(a) ? `<button class="peq" data-ac="anoAbrir" data-v="${a}" title="Fechado: clique para abrir">${a} · fechado</button>` : `<button class="peq" data-ac="anoFechar" data-v="${a}" title="Aberto: clique para fechar">${a} · aberto</button>`).join('')}</div>${fechamentosHtml()}</div>`;
  }
  // o que cada ano mostrou ao fechar: calculado aqui, no banco e a diferença (que ficou naquele ano)
  function fechamentosHtml() {
    const f = dados().fechamentos || {}, anos = Object.keys(f).sort().reverse();
    if (!anos.length) return '';
    return `<table class="tab" style="margin-top:12px"><thead><tr><th>Ano</th><th>Conta</th><th class="d">Pelo RENDERIA</th><th class="d">No banco</th><th class="d">Diferença</th></tr></thead><tbody>${anos.map((a) => f[a].contas.map((l, i) => `<tr><td>${i ? '' : `<b>${a}</b>`}</td><td>${esc(l.nome)}</td><td class="d n">${R(l.calculado)}</td><td class="d n">${R(l.banco)}</td><td class="d n">${l.banco === l.calculado ? '<span class="dim">bateu</span>' : R(l.banco - l.calculado)}</td></tr>`).join('')).join('')}</tbody></table><p class="dim men" style="margin-top:6px">A diferença fica no ano que fechou e não passa para o seguinte.</p>`;
  }
  ACOES.anoFechar = (a) => {
    if (a === E.hoje.slice(0, 4) && !E.hoje.endsWith('-12-31')) { avisar(`${a} ainda não acabou. Dá para fechar a partir de 31/12.`, true); return; }
    const fim = a + '-12-31', novo = String(Number(a) + 1), calc = K.saldos(dados(), fim);
    // só quando a conta ainda não recomeçou depois desse ano
    const contas = dados().contas.filter((c) => c.desde <= fim && (!c.fora || calc[c.id]));
    const abertas = K.lancamentos(dados(), a + '-12').filter((x) => !x.pagoEm && x.venc <= fim).length;
    janela(`Fechar ${a}`, `<p>Tudo o que conta em ${a} fica só para consulta. Dá para abrir de novo aqui.</p>
      ${contas.length ? `<p>Quanto tinha de verdade em cada conta no fim de 31/12/${a}? ${novo} começa com esse valor.</p><table class="tab"><thead><tr><th>Conta</th><th class="d">Pelo RENDERIA</th><th>No banco (R$)</th><th class="d">Diferença</th></tr></thead><tbody>${contas.map((c) => `<tr><td>${esc(c.nome)}</td><td class="d n">${R(calc[c.id])}</td><td><input data-banco="${esc(c.id)}" inputmode="decimal" style="max-width:140px" placeholder="veja no extrato" aria-label="Saldo de ${esc(c.nome)} no banco"></td><td class="d n" data-dif="${esc(c.id)}"></td></tr>`).join('')}</tbody></table>
      <p class="dim men">A diferença fica anotada em ${a}. Conta em branco segue com o valor do RENDERIA.</p>` : ''}
      ${abertas ? `<p class="dim men">${abertas} ${abertas === 1 ? 'conta venceu' : 'contas venceram'} até o fim de ${a} e não ${abertas === 1 ? 'está marcada como paga' : 'estão marcadas como pagas'}. Depois de fechar ainda dá para pagar, com data de ${novo}.</p>` : ''}`, 'Fechar o ano', async (f) => {
      const saldos = {};
      for (const i of f.querySelectorAll('[data-banco]')) {
        if (!i.value.trim()) continue;
        if (!/\d/.test(i.value)) { i.focus(); return erroNaJanela('Confira o valor.'); }
        saldos[i.dataset.banco] = comSinal(i.value);
      }
      return !!(await fazer('ano.fechar', { ano: a, fechado: true, saldos }, `${a} fechado.`));
    });
    $('#janela form').addEventListener('input', (ev) => {
      const i = ev.target; if (!i.dataset.banco) return;
      const dif = comSinal(i.value) - calc[i.dataset.banco];
      $(`#janela [data-dif="${CSS.escape(i.dataset.banco)}"]`).textContent = !/\d/.test(i.value) ? '' : dif ? R(dif) : 'bateu';
    });
  };
  ACOES.anoAbrir = (a) => confirmar(`Abrir ${a}`, `Os lançamentos de ${a} voltam a poder ser mudados.${(dados().fechamentos || {})[a] ? ' O saldo do banco que você informou sai: as contas voltam a somar desde antes.' : ''}`, 'Abrir o ano', async () => !!(await fazer('ano.fechar', { ano: a, fechado: false }, `${a} aberto.`)));

  // O "Tipo" do contrato em caixinhas: um campo escondido (`nome`) guarda o texto montado; ver K.montarTipo.
  function campoTipo(nome, valor) {
    const p = K.partesDoTipo(valor);
    const pacotes = [...new Set(((E && E.dados.contratos) || []).map((c) => K.partesDoTipo(c.tipo).pacote).filter(Boolean))].sort();
    return `<div class="tudo" data-tipo-de="${esc(nome)}"><label>Serviços contratados</label><div class="servicos">${K.SERVICOS.map((s) => `<label class="ck"><input type="checkbox" data-servico="${esc(s)}"${p.servicos.includes(s) ? ' checked' : ''}> ${esc(s)}</label>`).join('')}
      <input data-outro value="${esc(p.outro)}" maxlength="40" placeholder="Outro (ex.: Comercial)" aria-label="Outro serviço"></div>
      <div class="lin" style="margin-top:6px"><label for="pac-${esc(nome)}" style="margin:0">Pacote</label><input id="pac-${esc(nome)}" data-pacote value="${esc(p.pacote)}" maxlength="30" list="pacotes-${esc(nome)}" placeholder="Ex.: Gold" style="max-width:180px"><datalist id="pacotes-${esc(nome)}">${pacotes.map((x) => `<option>${esc(x)}</option>`).join('')}</datalist></div>
      <input type="hidden" name="${esc(nome)}" value="${esc(K.montarTipo(p))}"></div>`;
  }
  // qualquer mudança nas caixinhas remonta o texto e avisa o formulário (a janela de conferir escuta 'input')
  const remontarTipo = (ev) => {
    const box = ev.target.closest && ev.target.closest('[data-tipo-de]');
    if (!box || ev.target.type === 'hidden') return;
    const oculto = box.querySelector('input[type="hidden"]');
    oculto.value = K.montarTipo({ servicos: [...box.querySelectorAll('[data-servico]:checked')].map((x) => x.dataset.servico), outro: box.querySelector('[data-outro]').value, pacote: box.querySelector('[data-pacote]').value });
    oculto.dispatchEvent(new Event('input', { bubbles: true }));
  };
  document.addEventListener('input', remontarTipo);
  document.addEventListener('change', remontarTipo);

  // propostas, formulário público e a ficha do cliente
  const PP = window.FinanceiroPropostas({
    campoTipo, K, $, esc, R, D, pc, mesNome, lerValor, emTexto, opcoes, janela, confirmar, erroNaJanela, fecharJanela, avisar, desenhar, travada, ficha,
    E: () => E, recarregar: () => carregar(),
    irContrato: (id) => { L.sair(); aba = 'contratos'; aberto = id; desenhar(); window.scrollTo(0, 0); },
    abrirLink: (u) => abrirNoNavegador(u)
  });
  Object.assign(ACOES, PP.acoes);

  // o contrato preenchido e os passos até o projeto nascer
  const CT = window.FinanceiroContrato({
    campoTipo, K, $, esc, R, D, lerValor, emTexto, janela, confirmar, erroNaJanela, fecharJanela, fazer, avisar, desenhar, abrirFolha, contrato,
    E: () => E, PP: () => PP, L: () => L, noPrograma: NO_PROGRAMA,
    abrirLink: (u) => abrirNoNavegador(u),
    // quem cria pasta, projeto, Pasta do Cliente e tarefas é o programa
    pedirCriacao: (id) => { window.location.hash = 'criar-' + Date.now() + '|' + encodeURIComponent(id); }
  });
  Object.assign(ACOES, CT.acoes);

  // a saúde da empresa: só mostra o que sai dos lançamentos
  const SA = window.FinanceiroSaude({
    K, esc, R, mesNome, desenhar, E: () => E, pessoa,
    emprestimos: () => L.emprestimosNaSaude(),
    irEmprestimos: () => { L.irEmprestimos(); aba = 'lancamentos'; desenhar(); window.scrollTo(0, 0); },
    irMes: (m) => { L.irMes(m); aba = 'lancamentos'; desenhar(); window.scrollTo(0, 0); }
  });
  Object.assign(ACOES, SA.acoes);

  // histórico de outro sistema (Ajustes)
  const HI = window.FinanceiroHistorico({ $, esc, R, D, janela, confirmar, erroNaJanela, fecharJanela, avisar, E: () => E, fazer: async (...a) => { const r = await fazer(...a); if (r) PP.esquecer(); return r; } });
  Object.assign(ACOES, HI.acoes);

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ac]');
    if (!b || b.disabled) return;
    if (!E && !['recarregar', 'cancelar'].includes(b.dataset.ac)) return;
    ACOES[b.dataset.ac](b.dataset.v);
  });
  document.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!aoConfirmar || enviando) return;
    const fn = aoConfirmar;
    enviando = true;
    try { if (await fn(ev.target)) fecharJanela(); } finally { enviando = false; }
  });
  document.addEventListener('input', (ev) => {
    if (ev.target.closest('#janela')) { mexeu = true; return; }
    const t = ev.target;
    if (t.dataset.f === 'q') { L.filtrar('q', t.value); return; }
    if (t.dataset.l) { L.digitou(t.dataset.l, t.value); return; }
    if (t.hasAttribute('data-nota')) { L.anotacao(t.value); return; }
    if (t.dataset.regraCampo) {
      const tinha = !!rascunhoRegras;
      rascunho()[Number(t.dataset.i)][t.dataset.regraCampo] = t.value;
      if (!tinha) { const b = $('[data-ac="salvarRegras"]'); if (b) b.disabled = false; } // sem redesenhar: o cursor fica onde está
    }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!E || t.closest('#janela') || t.closest('#gaveta')) return;
    if (t.dataset.f) { L.filtrar(t.dataset.f, t.value); return; }
    if (t.hasAttribute('data-ano-contrato')) { anoContrato = t.value; desenhar(); return; }
    if (t.dataset.serie === 'valor') {
      const valor = lerValor(t.value);
      if (!valor) { avisar('Confira o valor.', true); t.value = t.defaultValue; return; }
      mudarDaSerie(t.dataset.v, { valor });
      return;
    }
    if (t.dataset.troca) { if (t.value) escolhas[t.dataset.troca] = t.value; else delete escolhas[t.dataset.troca]; desenhar(); return; }
    if (t.dataset.todos) { if (t.value) for (const x of pendencias(revisar).resp) escolhas[x.c.id + '|' + x.it.id] = t.value; desenhar(); return; }
    if (t.dataset.l) { L.digitou(t.dataset.l, t.value); return; }
    if (t.dataset.arquivo) { L.anexarNoAberto(t.files[0], t.dataset.arquivo); t.value = ''; return; }
    if (t.dataset.historico) { HI.escolheu(t.files[0], t.dataset.historico); t.value = ''; return; }
    if (t.dataset.rtconfere) { fazer('rt.quemConfere', { quem: t.value }, 'Salvo.'); return; }
    if (t.dataset.rt) {
      const liga = $('[data-rt="liga"]').checked, pct = Number($('[data-rt="pct"]').value.replace(',', '.'));
      if (!(pct >= 0 && pct <= 100)) { avisar('A porcentagem da RT vai de 0 a 100.', true); return; }
      fazer('rt.ajustar', { liga, pct }, 'Salvo.');
      return;
    }
    if (t.type === 'date') { esperarData(t); return; }
    if (t.dataset.parc) {
      const valor = lerValor(t.value);
      if (!valor) { avisar('Confira o valor.', true); t.value = t.defaultValue; return; }
      fazer('parcela.mudar', { contrato: aberto, parcela: t.dataset.v, valor }, 'Salvo.');
    } else if (t.dataset.quem) fazer('contrato.quem', { contrato: aberto, item: t.dataset.quem, quem: t.value }, 'Salvo.');
    else if (t.dataset.notime) fazer('pessoa.salvar', { pessoa: t.dataset.notime, noTime: t.checked }, 'Salvo.');
  });
  // Data digitada pelo teclado muda a cada número (o ano passa por 0002, 0020...): só grava quando a pessoa para ou sai do campo.
  const mudarDaSerie = (v, d) => { const [contrato, id] = v.split('|'); fazer('parcelas.mudar', { contrato, itens: [{ id, ...d }] }, 'Salvo.'); };
  let relogioData = null, campoData = null;
  function esperarData(t) {
    clearTimeout(relogioData);
    campoData = t;
    relogioData = setTimeout(() => gravarData(t), 1500);
  }
  function gravarData(t) {
    clearTimeout(relogioData);
    if (campoData !== t) return;
    if (t.value === t.defaultValue || (t.value && t.value < '2000-01-01')) return;
    if ((t.dataset.parc || t.dataset.serie) && !t.value) return;
    campoData = null;
    t.defaultValue = t.value;
    if (t.dataset.serie) mudarDaSerie(t.dataset.v, { venc: t.value });
    else if (t.dataset.parc) fazer('parcela.mudar', { contrato: aberto, parcela: t.dataset.v, venc: t.value }, 'Salvo.');
    else if (t.dataset.saiu) fazer('pessoa.salvar', { pessoa: t.dataset.saiu, saiu: t.value }, 'Salvo.');
  }
  document.addEventListener('focusout', (ev) => { if (E && ev.target === campoData) gravarData(ev.target); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if ($('#janela').innerHTML) { if (!mexeu) fecharJanela(); else erroNaJanela('Há coisas digitadas. Use "Cancelar" para descartar.'); } else if (!$('#extrato').hidden) fecharExtrato(); else if (aba === 'propostas' && PP.aberta()) PP.fechar();
  });

  // voltou para a tela: outra pessoa pode ter mexido. Nunca por cima de uma janela aberta ou de regra sendo escrita.
  const atualizar = () => { if (!$('#janela').innerHTML && !rascunhoRegras && !Object.keys(escolhas).length && !emVoo.size && $('#extrato').hidden && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) carregar(); };
  const atualizarTudo = () => { atualizar(); if (!$('#janela').innerHTML) PP.atualizar(); };
  window.addEventListener('focus', atualizarTudo);
  window.rkAtualizar = atualizarTudo;
  // o sino do programa: "fulano pediu reembolso"
  // "propostas|<id>" abre a proposta; "contratos|<id>" abre o contrato (a ficha que chegou)
  window.rkIrPara = (qual) => {
    const [onde, id] = String(qual).split('|');
    if (onde === 'saida' && id) { if (!E) { aba = 'ajustes'; revisar = id; return; } if (!L.pendente() && !$('#janela').innerHTML) { L.sair(); fecharExtrato(); ACOES.revisar(id); } return; }
    // o botão "Contrato" de um projeto do programa: "projeto|<id>|<nome>"
    if (onde === 'projeto' && id) {
      const [, pid, nome] = String(qual).split('|').map(decodeURIComponent);
      const ir = () => {
        if (L.pendente() || $('#janela').innerHTML) return;
        L.sair(); fecharExtrato(); aba = 'contratos'; aberto = ''; doProjeto = { id: pid, nome: nome || '' };
        const { ligados } = contratosDoProjeto(doProjeto);
        if (ligados.length === 1) { aberto = ligados[0].id; doProjeto = null; }
        desenhar(); window.scrollTo(0, 0);
      };
      pendenteDoSino = ir;
      if (E) carregar();
      return;
    }
    if (onde === 'propostas' && id) PP.abrir(id);
    // do sino: "venc|<id do lançamento>|<vencimento>|<1 = cobrar>" e "rts"
    if (onde === 'venc' || onde === 'rts') {
      const [, lid, venc, cobrar] = String(qual).split('|').map(decodeURIComponent);
      const ir = () => {
        if (L.pendente() || $('#janela').innerHTML) return;
        L.sair(); fecharExtrato(); aba = 'lancamentos'; aberto = '';
        if (onde === 'rts') L.abrirRts(); else L.abrirLanc(lid, venc);
        desenhar(); window.scrollTo(0, 0);
        if (cobrar === '1') L.cobrarDoAviso(lid, venc);
      };
      // sempre com os dados frescos: a tela pode estar aberta há horas e não ter o lançamento que o sino mostra
      pendenteDoSino = ir;
      if (E) carregar();
      return;
    }
    if (!E) { aba = onde; if (onde === 'contratos' && id) aberto = id; return; } // ainda carregando: abre já nessa aba
    if (!L.pendente() && !$('#janela').innerHTML) { L.sair(); fecharExtrato(); aba = onde; aberto = onde === 'contratos' && id ? id : ''; desenhar(); }
  };
  // usado pelo programa antes de sair da tela
  window.rkMudouSemSalvar = () => !!rascunhoRegras || Object.keys(escolhas).length > 0 || L.pendente() || PP.pendente() || (!!$('#janela').innerHTML && mexeu);

  const tema = new URLSearchParams(window.location.search).get('tema');
  if (['claro', 'cinza', 'bege', 'escuro'].includes(tema)) document.documentElement.dataset.tema = tema;
  carregar();
})();
