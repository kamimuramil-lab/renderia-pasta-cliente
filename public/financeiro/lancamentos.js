// LANÇAMENTOS (tudo que entra e sai), contas do escritório, fixos, RT e reembolsos. app.js entrega as ferramentas da tela e
// este arquivo devolve as telas e o que cada botão faz. As contas são de calculo.js. O RENDERIA não movimenta dinheiro.
window.FinanceiroLancamentos = function (t) {
  'use strict';
  const { K, $, esc, R, D, pc, mesNome, lerValor, emTexto, opcoes, janela, confirmar, erroNaJanela, fecharJanela, fazer, avisar, desenhar } = t;
  const d = () => t.E().dados, hoje = () => t.E().hoje, urls = () => t.E().urls || {};
  const ROTA_ANEXO = '/api/app/financeiro/anexo';
  const ACEITA = 'image/*,application/pdf';

  let mesLan = '', lanAberto = '', fixos = false, verRts = false, verSem = false;
  const filtro = { q: '', tipo: '', cat: '', sit: '' };
  let rascunho = null; // { id, campos }: o que foi digitado no lançamento aberto e ainda não foi salvo
  let nota = '';       // anotação sendo escrita
  const marcados = new Set(); // lançamentos com a caixinha marcada (somar, dar baixa, corrigir ou desfazer juntos)

  const nomeDe = (id) => (t.pessoa(id) ? t.pessoa(id).nome : 'Pessoa removida');
  const todos = (ate) => K.lancamentos(d(), ate, nomeDe);
  const achar = (id) => todos(K.mesMais(hoje().slice(0, 7), 24)).find((x) => x.id === id);
  const emUso = () => d().contas.filter((c) => !c.fora);
  const contaNome = (id) => (d().contas.find((c) => c.id === id) || {}).nome || '';
  const contaPadrao = () => ((emUso().find((c) => c.receber) || emUso()[0]) || {}).id || '';
  const listaContas = (atual) => d().contas.filter((c) => !c.fora || c.id === atual).map((c) => [c.id, c.nome]);
  const campoConta = (nome, rotulo, atual) => (emUso().length ? `<div><label>${rotulo}</label><select name="${nome}">${opcoes(listaContas(atual), atual || contaPadrao())}</select></div>` : '');
  // todos os projetos do escritório (servidor: contratos + Tarefas). A lista é desenhada aqui: a do navegador (datalist) saía
  // deslocada dentro do programa e cortava os nomes.
  const projetos = () => (Array.isArray(t.E().projetos) ? t.E().projetos : [...new Set(d().contratos.map((c) => c.proj))].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  const campoProjeto = (atual) => `<div class="sugere"><label>Projeto (se tiver)</label><input name="proj" value="${esc(atual || '')}" maxlength="80" autocomplete="off" data-sugere="proj" role="combobox" aria-expanded="false" aria-autocomplete="list"><div class="sugestoes" role="listbox" hidden></div></div>`;
  const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // favorecidos já usados (do mais usado para o menos)
  const favorecidos = () => { const n = {}; for (const a of d().lancamentos) if (a.fav) n[a.fav] = (n[a.fav] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b, 'pt-BR')); };
  const campoFav = (atual, nome = 'fav', extra = '') => `<div class="sugere"><label>Favorecido (opcional)</label><input ${extra || `name="${nome}"`} value="${esc(atual || '')}" maxlength="80" autocomplete="off" data-sugere="fav" placeholder="Para quem foi ou de quem veio" role="combobox" aria-expanded="false" aria-autocomplete="list"><div class="sugestoes" role="listbox" hidden></div></div>`;
  const anoFechado = (dia) => !!dia && (d().anosFechados || []).includes(String(dia).slice(0, 4));
  function mostrarSugestoes(input) {
    const caixa = input.parentNode.querySelector('.sugestoes'), q = semAcento(input.value.trim());
    const l = (input.dataset.sugere === 'fav' ? favorecidos() : projetos()).filter((p) => !q || semAcento(p).includes(q)).slice(0, 60);
    caixa.innerHTML = l.map((p) => `<button type="button" role="option" data-projeto="${esc(p)}">${esc(p)}</button>`).join('');
    caixa.hidden = !l.length || (l.length === 1 && l[0] === input.value);
    input.setAttribute('aria-expanded', String(!caixa.hidden));
  }
  const fecharSugestoes = () => document.querySelectorAll('.sugestoes').forEach((c) => { c.hidden = true; const i = c.parentNode.querySelector('[data-sugere]'); if (i) i.setAttribute('aria-expanded', 'false'); });
  document.addEventListener('focusin', (ev) => { if (ev.target.matches && ev.target.matches('[data-sugere]')) mostrarSugestoes(ev.target); });
  document.addEventListener('input', (ev) => { if (ev.target.matches && ev.target.matches('[data-sugere]')) mostrarSugestoes(ev.target); });
  document.addEventListener('mousedown', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-projeto]');
    if (b) {
      ev.preventDefault();
      const input = b.closest('.sugere').querySelector('[data-sugere]');
      input.value = b.dataset.projeto;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      fecharSugestoes();
      return;
    }
    if (!(ev.target.closest && ev.target.closest('.sugere'))) fecharSugestoes();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && document.querySelector('.sugestoes:not([hidden])')) { ev.stopPropagation(); fecharSugestoes(); } }, true);
  document.addEventListener('focusout', (ev) => { if (ev.target.matches && ev.target.matches('[data-sugere]')) setTimeout(() => { if (!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.sugere'))) fecharSugestoes(); }, 150); });
  const semFixas = (tipo) => K.CATEGORIAS[tipo].filter((c) => !['Comissões', 'Projeto', 'RT', 'Reembolso'].includes(c)).map((c) => [c, c]);
  const lerPct = (s) => { const v = String(s || '').replace('%', '').trim(); if (!v) return 0; if (!/^\d{1,3}([.,]\d{1,2})?$/.test(v)) return null; const n = Number(v.replace(',', '.')); return n <= 100 ? n : null; };
  const comSinal = (s) => (String(s).trim().startsWith('-') ? -1 : 1) * lerValor(s);
  const situacao = (x) => (x.pagoEm ? `<span class="selo ok">${x.tipo === 'E' ? 'recebido' : x.tipo === 'T' ? 'feita' : 'pago'} ${D(x.pagoEm)}</span>` : x.venc < hoje() ? '<span class="selo ruim">atrasado</span>' : '<span class="selo">a vencer</span>');
  const sinal = (x) => (x.tipo === 'E' ? '+ ' : x.tipo === 'S' ? '− ' : '');
  const resumo = (x) => {
    if (!x.itens) return '';
    const p = [...new Set(x.itens.map((i) => i.proj))];
    return `${x.itens.length} ${x.itens.length === 1 ? 'item' : 'itens'}: ${p.slice(0, 4).join(', ')}${p.length > 4 ? ' e outros' : ''}`;
  };
  const notasDe = (chave) => (Object.prototype.hasOwnProperty.call(d().notas, chave) ? d().notas[chave] : []);

  // ---------------------------------------------------------------- anexos
  const ehPdf = (k) => /\.pdf$/.test(k);
  const anexoHtml = (k) => {
    if (!k || !urls()[k]) return '';
    return ehPdf(k) ? `<button type="button" class="peq" data-ac="abrirAnexo" data-v="${esc(k)}">Abrir o PDF anexado</button>`
      : `<button type="button" class="foto" data-ac="abrirAnexo" data-v="${esc(k)}" title="Abrir a imagem inteira"><img src="${esc(urls()[k])}" alt="Anexo"></button>`;
  };
  // arquivo escolhido numa janela: sobe antes da operação; erro aparece na própria janela
  async function enviarDaJanela(campo) {
    if (!campo || !campo.files[0]) return '';
    erroNaJanela('');
    try { return await window.rkAnexo.enviar(ROTA_ANEXO, campo.files[0]); } catch (e) { erroNaJanela(e.message); return null; }
  }

  // ---------------------------------------------------------------- lista
  const soEmprestimo = () => filtro.cat === K.EMPRESTIMO;
  function doMes() {
    // filtrando Empréstimo, vale a história toda (senão a conta do que falta não aparece)
    if (soEmprestimo()) return todos([mesLan, ...d().lancamentos.filter((a) => a.cat === K.EMPRESTIMO).map((a) => a.venc.slice(0, 7))].sort().pop()).filter((x) => x.cat === K.EMPRESTIMO);
    const este = mesLan === hoje().slice(0, 7);
    // no mês de hoje, o que ficou em aberto para trás continua aparecendo
    return todos(mesLan).filter((x) => x.dia.slice(0, 7) === mesLan || (este && !x.pagoEm && x.dia.slice(0, 7) < mesLan));
  }
  function filtrados() {
    const q = filtro.q.trim().toLowerCase();
    return doMes().filter((x) => (!filtro.tipo || x.tipo === filtro.tipo) && (!filtro.cat || x.cat === filtro.cat)
      && (!filtro.sit || (filtro.sit === 'pago' ? !!x.pagoEm : filtro.sit === 'atrasado' ? !x.pagoEm && x.venc < hoje() : !x.pagoEm))
      && (!q || [x.desc, x.proj, x.fav, x.cat, resumo(x), ...notasDe(K.chaveDaNota(x)).map((n) => n.texto)].join(' ').toLowerCase().includes(q)));
  }
  // comissão da equipe se paga em Comissões; passar entre contas já nasce feito
  const daBaixa = (x) => !x.pagoEm && x.origem !== 'comissao' && x.tipo !== 'T';
  // pago que ainda se corrige: não é comissão, nem entre contas, nem de ano fechado
  const seCorrige = (x) => !!x.pagoEm && x.origem !== 'comissao' && x.tipo !== 'T' && !anoFechado(x.pagoEm);
  const escolhidos = () => filtrados().filter((x) => marcados.has(x.id));
  function barraBaixa() {
    const l = escolhidos(), de = (tipo) => l.filter((x) => x.tipo === tipo), e = de('E'), s = de('S'), tr = de('T'), ab = l.filter(daBaixa), pg = l.filter(seCorrige);
    if (!l.length) return '';
    const soma = (rotulo, q, cor = '') => (q.length ? ` <span class="dim">${rotulo}</span> <b class="n${cor}">${R(K.soma(q))}</b>` : ''), quantos = (q) => (q.length < l.length ? ` (${q.length})` : '');
    return `<div class="baixa"><div><b>${l.length} ${l.length === 1 ? 'marcado' : 'marcados'}</b>${soma('Sai', s)}${soma('Entra', e, ' ent')}${e.length && s.length ? ` <span class="dim">Resultado</span> <b class="n">${R(K.soma(e) - K.soma(s))}</b>` : ''}${soma('Entre contas', tr)}</div><button data-ac="limparMarcas">Limpar</button>${pg.length ? `<button data-ac="reabrirVarios">Voltar para em aberto${quantos(pg)}</button><button data-ac="mudarVarios">Mudar conta ou dia${quantos(pg)}</button>` : ''}${ab.length ? `<button class="pri" data-ac="baixarVarios">${ab.every((x) => x.tipo === 'S') ? 'Marcar como pago' : ab.every((x) => x.tipo === 'E') ? 'Marcar como recebido' : 'Dar baixa'}${quantos(ab)}</button>` : ''}</div>`;
  }
  const tabelaMarcados = (l) => `<div class="rola" style="max-height:240px;overflow:auto;margin-bottom:14px"><table class="tab"><tbody>${l.map((x) => `<tr><td>${esc(x.desc)}${x.proj ? ` <span class="dim">${esc(x.proj)}</span>` : ''}${x.fav ? ` <span class="dim men">· ${esc(x.fav)}</span>` : ''}</td>${x.pagoEm ? `<td class="n dim men">${D(x.pagoEm)}</td>` : ''}<td class="dim men">${esc(contaNome(x.conta)) || 'sem conta'}</td><td class="d n">${sinal(x)}${R(x.valor)}</td></tr>`).join('')}</tbody></table></div>`;
  async function emVarios(op, dados, dito) {
    const r = await fazer(op, dados, dito);
    if (r) { marcados.clear(); desenhar(); }
    return !!r;
  }
  // só acerta as caixinhas e a barra: a lista não é redesenhada a cada clique
  function mostrarMarcas() {
    const podem = filtrados(), n = escolhidos().length, todas = $('#lan-todos');
    document.querySelectorAll('#lan-corpo td.cx input').forEach((i) => { i.checked = marcados.has(i.closest('td').dataset.v); });
    if (todas) { todas.disabled = !podem.length; todas.checked = !!n && n === podem.length; todas.indeterminate = !!n && n < podem.length; }
    $('#lan-baixa').innerHTML = barraBaixa();
  }
  function baixarVarios() {
    const l = escolhidos().filter(daBaixa); if (!l.length) return;
    const contas = emUso(), usavel = (id) => contas.some((c) => c.id === id), todosTem = l.every((x) => usavel(x.conta));
    const cada = l.map((x) => contaNome(x.conta)), mesma = todosTem && new Set(cada).size === 1;
    const escolhas = [...(todosTem && !mesma ? [['cada', 'A que já está em cada um']] : todosTem ? [] : [['', 'escolher']]), ...contas.map((c) => [c.id, c.nome])];
    const soE = l.every((x) => x.tipo === 'E'), soS = l.every((x) => x.tipo === 'S');
    janela(soS ? 'Marcar como pago' : soE ? 'Marcar como recebido' : 'Dar baixa', `${tabelaMarcados(l)}<div class="campos"><div><label>${soE ? 'Caíram em' : soS ? 'Pagos em' : 'Dia'}</label><input name="data" type="date" value="${esc(hoje())}" max="${esc(hoje())}"></div>${contas.length ? `<div><label>Conta</label><select name="conta">${opcoes(escolhas, mesma ? l[0].conta : escolhas[0][0])}</select></div>` : ''}</div><p class="dim men">Vale o mesmo dia para todos. Se algum foi em outro dia ou com outro valor, marque separado.</p>`, 'Confirmar', async (f) => {
      if (!f.data.value) return erroNaJanela('Escolha o dia.');
      if (f.conta && !f.conta.value) return erroNaJanela('Escolha a conta.');
      return emVarios('lanc.pagarVarios', { data: f.data.value, itens: l.map((x) => ({ id: x.id, conta: !f.conta ? '' : f.conta.value === 'cada' ? x.conta : f.conta.value })) }, `${l.length} ${l.length === 1 ? 'lançamento marcado' : 'lançamentos marcados'}.`);
    });
  }
  function mudarVarios() {
    const l = escolhidos().filter(seCorrige); if (!l.length) return;
    janela('Mudar a conta ou o dia', `${tabelaMarcados(l)}<div class="campos">${emUso().length ? `<div><label>Conta</label><select name="conta">${opcoes([['', 'deixar como está'], ...emUso().map((c) => [c.id, c.nome])], '')}</select></div>` : ''}<div><label>Dia do pagamento (vazio: deixar como está)</label><input name="data" type="date" max="${esc(hoje())}"></div></div>`, 'Mudar', async (f) => {
      const conta = f.conta ? f.conta.value : '', data = f.data.value;
      if (!conta && !data) return erroNaJanela('Escolha a conta ou o dia.');
      return emVarios('lanc.mudarVarios', { conta, data, itens: l.map((x) => ({ id: x.id })) }, `${l.length} ${l.length === 1 ? 'lançamento mudado' : 'lançamentos mudados'}.`);
    });
  }
  function reabrirVarios() {
    const l = escolhidos().filter(seCorrige); if (!l.length) return;
    janela('Voltar para em aberto', `${tabelaMarcados(l)}<p>Use se foram marcados por engano. Eles saem do saldo e voltam para "em aberto". Se algum gerou comissão ainda não paga, ela sai da lista.</p>`, 'Voltar para em aberto', () => emVarios('lanc.desfazerVarios', { itens: l.map((x) => ({ id: x.id })) }, 'Desfeito.'));
  }
  const ORIGEM = { parcela: 'do contrato', fixo: 'fixo' };
  function corpoDaLista() {
    const l = filtrados();
    const botao = (x) => (x.pagoEm ? '' : x.origem === 'comissao' ? `<button class="peq" data-ac="irPagar" data-v="${esc(x.mesCom + '|' + x.pessoa)}">Pagar</button>` : `<button class="peq" data-ac="lancPagar" data-v="${esc(x.id)}">${x.tipo === 'E' ? 'Recebi' : 'Paguei'}</button>`);
    return l.map((x) => {
      const n = notasDe(K.chaveDaNota(x)).length;
      const cx = `<td class="cx" data-ac="marcarLanc" data-v="${esc(x.id)}"><input type="checkbox" aria-label="Marcar ${esc(x.desc)}"${marcados.has(x.id) ? ' checked' : ''}></td>`;
      return `<tr class="clica" data-ac="lanc" data-v="${esc(x.id)}">${cx}<td><button class="lk" data-ac="lanc" data-v="${esc(x.id)}">${esc(x.desc)}</button>${x.proj ? ` <span class="dim">${esc(x.proj)}</span>` : ''}${x.fav ? ` <span class="dim men">· ${esc(x.fav)}</span>` : ''}${x.anexo ? ' <span class="dim men">· com anexo</span>' : ''}${n ? ` <span class="dim men">· ${n} ${n === 1 ? 'anotação' : 'anotações'}</span>` : ''}${ORIGEM[x.origem] ? ` <span class="dim men">· ${ORIGEM[x.origem]}</span>` : ''}${x.itens ? `<div class="dim men">${esc(resumo(x))}</div>` : ''}</td><td>${esc(x.cat)}</td><td class="n">${D(x.dia)}</td><td>${situacao(x)}</td><td class="d n ${x.tipo === 'E' ? 'ent' : ''}"><b>${sinal(x)}${R(x.valor)}</b></td><td class="acao">${botao(x)}</td></tr>`;
    }).join('') + previsoes().map((x) => `<tr class="previsao" title="O cliente ainda não pagou: é só previsão"><td class="cx"></td><td>${esc(x.desc)} <span class="men">· ${esc([...new Set(x.itens.map((i) => i.proj))].join(', '))}</span></td><td>Comissões</td><td class="n">${D(mesLan + '-01')}</td><td><span class="selo">previsão</span></td><td class="d n">${R(x.valor)}</td><td></td></tr>`).join('')
      || '<tr><td colspan="7" class="dim">Nada neste mês com esse filtro.</td></tr>';
  }
  const resumoEmprestimos = () => (soEmprestimo() ? quadroEmprestimos() : '');
  // o mesmo quadro aparece na Saúde da empresa (com o botão que traz para cá)
  function quadroEmprestimos(botao = '') {
    const l = K.emprestimos(d(), hoje());
    const linha = (x) => {
      const nome = x.nome ? esc(x.nome) : 'Sem favorecido';
      // quando foi: cada empréstimo e cada devolução, com o dia e o valor
      const pegou = x.falta ? x.falta > 0 : x.vezes[0].tipo === 'E';
      const quando = (tipo, rotulo) => { const v = x.vezes.filter((y) => y.tipo === tipo); return v.length ? `<div class="men">${rotulo}: ${v.map((y) => `<span class="n junto"><b>${D(y.dia)}</b> (${R(y.valor)})</span>`).join(', ')}</div>` : ''; };
      const datas = quando(pegou ? 'E' : 'S', 'Empréstimos') + quando(pegou ? 'S' : 'E', 'Devoluções');
      if (!x.falta) return `<tr><td><b>${nome}</b></td><td class="dim">${R(x.entrou)} de ida e volta${datas}</td><td class="d"><span class="selo ok">quitado</span></td></tr>`;
      const devo = x.falta > 0, total = devo ? x.entrou : x.saiu, volta = devo ? x.saiu : x.entrou;
      return `<tr><td><b>${nome}</b></td><td class="dim">${devo ? 'Pegamos' : 'Emprestamos'} <span class="n">${R(total)}</span>, ${devo ? 'devolvemos' : 'devolveram'} <span class="n">${R(volta)}</span>${datas}</td><td class="d">${devo ? 'Falta pagar' : 'Falta receber'} <b class="n ${devo ? 'sai' : 'ent'}">${R(Math.abs(x.falta))}</b></td></tr>`;
    };
    const devo = K.soma(l.filter((x) => x.falta > 0), (x) => x.falta);
    return `<div class="caixa rola"><div class="cab"><h2>Empréstimos${devo ? `: falta pagar ${R(devo)}` : ''}</h2>${botao}</div><p class="dim men" style="margin-bottom:8px">De todos os meses, só o que já entrou ou saiu. Separado pelo Favorecido: use sempre o mesmo nome. Juros se lançam à parte, como custo.</p>${l.length ? `<table class="tab"><tbody>${l.map(linha).join('')}</tbody></table>` : '<p class="dim">Nenhum empréstimo recebido ou pago ainda.</p>'}</div>`;
  }
  function totais() {
    if (soEmprestimo()) return '';
    const l = filtrados(), e = K.soma(l.filter((x) => x.tipo === 'E')), s = K.soma(l.filter((x) => x.tipo === 'S')), p = K.soma(previsoes());
    return `<span>Entra <b class="n ent">${R(e)}</b></span><span>Sai <b class="n sai">${R(s)}</b></span><span>Resultado <b class="n">${R(e - s)}</b></span>${p ? `<span class="previsao">Comissões previstas, fora da conta: <b class="n">${R(p)}</b></span>` : ''}`;
  }
  // Previsão de comissões do mês, por pessoa, em cinza: o cliente ainda não pagou. Some com filtro que não seja de saída/comissão.
  function previsoes() {
    if ((filtro.tipo && filtro.tipo !== 'S') || (filtro.cat && filtro.cat !== 'Comissões') || filtro.sit === 'pago' || filtro.sit === 'atrasado') return [];
    const q = filtro.q.trim().toLowerCase();
    const por = new Map();
    for (const x of K.comissoesPrevistas(d(), hoje()).filter((y) => y.mes === mesLan)) { const k = x.quem || ''; if (!por.has(k)) por.set(k, []); por.get(k).push(x); }
    return [...por].map(([quem, itens]) => ({ quem, itens, valor: K.soma(itens), desc: `Comissões ${quem ? nomeDe(quem) : '(sem ninguém definido)'}` }))
      .filter((x) => !q || [x.desc, 'comissões', 'previsão', ...x.itens.map((i) => i.proj)].join(' ').toLowerCase().includes(q));
  }
  function cartoes() {
    if (!emUso().length) return `<div class="alerta"><div>Cadastre as contas do escritório para ver o saldo e ter a chave Pix à mão.</div><button class="peq" data-ac="conta" data-v="">+ Conta</button></div>`;
    const s = K.saldos(d(), hoje());
    const fora = d().contas.filter((c) => c.fora);
    return `<div class="contas">${emUso().map((c) => `<div class="conta"><div class="topo"><b>${esc(c.nome)}${c.receber ? ' <span class="selo ok">para clientes</span>' : ''}</b><b class="n">${R(s[c.id])}</b></div><div class="dim men">${c.pix ? `Pix (${esc(c.tipoPix)}): ${esc(c.pix)}` : 'Sem chave Pix cadastrada'}</div><div class="lin"><button class="peq" data-ac="copiarPix" data-v="${esc(c.id)}"${c.pix ? '' : ' disabled'}>Copiar o Pix</button><button class="peq" data-ac="mensagem" data-v="${esc(c.id)}"${c.pix ? '' : ' disabled'}>Mensagem para o cliente</button><button class="peq" data-ac="conta" data-v="${esc(c.id)}">Editar</button></div></div>`).join('')}</div>
      <div class="lin" style="margin:-4px 0 14px"><button class="peq" data-ac="conta" data-v="">+ Conta</button>${fora.length ? `<span class="dim men">Fora de uso: ${fora.map((c) => `<button class="lk" data-ac="conta" data-v="${esc(c.id)}">${esc(c.nome)}</button>`).join(', ')}</span>` : ''}</div>`;
  }
  // ---------------------------------------------------------------- RT para conferir (itens "fechado" dos orçamentos)
  const rts = () => t.E().rtsParaConferir || [];
  const diaBr = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  function avisoRts() {
    const n = rts().length;
    return n ? `<div class="alerta"><div><b>${n === 1 ? '1 item fechado' : n + ' itens fechados'}</b> nos orçamentos ${n === 1 ? 'espera' : 'esperam'} conferir se tem RT.</div><button class="peq" data-ac="verRts">Conferir</button></div>` : '';
  }
  // ---------------------------------------------------------------- a receber sem previsão (fora do saldo, do mês e dos avisos)
  const sems = () => d().semPrevisao || [];
  const semDe = (id) => sems().find((x) => x.id === id);
  function avisoSem() {
    const l = sems();
    return l.length ? `<div class="alerta calmo" id="lan-sem"><div>A receber sem previsão: <b class="n">${R(K.soma(l))}</b> <span class="dim men">em ${l.length} ${l.length === 1 ? 'item' : 'itens'}, fora do saldo e do mês</span></div><button class="peq" data-ac="verSem">Ver a lista</button></div>` : '';
  }
  function telaSem() {
    const por = new Map();
    for (const x of sems()) { const k = x.proj || x.fav || 'Sem projeto'; if (!por.has(k)) por.set(k, []); por.get(k).push(x); }
    const grupos = [...por].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([k, l]) => `<div class="caixa rola"><h2>${esc(k)}: ${R(K.soma(l))}</h2><table class="tab sem-prev"><colgroup><col><col style="width:140px"><col style="width:120px"><col style="width:290px"></colgroup><tbody>${l.slice().sort((a, b) => a.desc.localeCompare(b.desc, 'pt-BR', { numeric: true })).map((x) => {
      const falas = [x.obs, ...notasDe(x.id).map((n) => n.texto)].filter(Boolean);
      return `<tr><td><b>${esc(x.desc)}</b>${x.fav && x.fav !== k ? ` <span class="dim men">· ${esc(x.fav)}</span>` : ''}${falas.map((f) => `<div class="dim men">${esc(f)}</div>`).join('')}</td><td>${esc(x.cat)}</td><td class="d n">${R(x.valor)}</td><td><div class="lin" style="justify-content:flex-end"><button class="peq pri" data-ac="semRecebi" data-v="${esc(x.id)}">Recebi</button><button class="peq" data-ac="semData" data-v="${esc(x.id)}">Colocar data</button><button class="peq" data-ac="semEditar" data-v="${esc(x.id)}">Editar</button></div></td></tr>`;
    }).join('')}</tbody></table></div>`).join('');
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="sairSem">‹ Lançamentos</button><h1>A receber sem previsão</h1></div><div class="lin"><b class="n grande">${R(K.soma(sems()))}</b><button data-ac="semEditar" data-v="">+ Acrescentar</button></div></div>
      <p class="dim men" style="margin-bottom:12px">O que ainda falta receber e não tem data. Não entra no saldo, no mês, nas previsões nem nos avisos. Ao marcar uma data, ou que recebeu, vira um lançamento normal.</p>${grupos || '<div class="vazio">Nada sem previsão.</div>'}`;
  }
  function janelaSem(id) {
    const x = id ? semDe(id) : { desc: '', cat: '', proj: '', fav: '', valor: 0, obs: '' }; if (!x) return;
    const cats = semFixas('E').filter((c) => c[0] !== K.EMPRESTIMO);
    if (x.cat && !cats.some((c) => c[0] === x.cat)) cats.unshift([x.cat, x.cat]);
    janela(id ? 'A receber sem previsão' : 'Novo a receber sem previsão', `<div class="campos"><div class="tudo"><label>O quê</label><input name="desc" maxlength="140" value="${esc(x.desc)}"></div><div><label>Categoria</label><select name="cat">${opcoes(cats, x.cat)}</select></div>${campoProjeto(x.proj)}${campoFav(x.fav || '')}<div><label>Valor (R$)</label><input name="valor" inputmode="decimal" value="${x.valor ? emTexto(x.valor) : ''}"></div><div class="tudo"><label>Observação (opcional)</label><textarea name="obs" rows="2" maxlength="2000">${esc(x.obs || '')}</textarea></div></div>${id ? `<div class="lin"><button type="button" class="peq" data-ac="semExcluir" data-v="${esc(id)}">Excluir</button></div>` : ''}`, 'Salvar', async (f) => {
      const c = { desc: f.desc.value.trim(), cat: f.cat.value, proj: f.proj.value.trim(), fav: f.fav.value.trim(), valor: lerValor(f.valor.value), obs: f.obs.value };
      if (!c.desc) return erroNaJanela('Diga o que é.');
      if (!c.valor) return erroNaJanela('Confira o valor.');
      return !!(await fazer(id ? 'semprev.mudar' : 'semprev.criar', id ? { id, ...c } : c, 'Salvo.'));
    });
  }
  // pago = "Recebi" (data e conta); senão, só marca o dia em que deve entrar
  function janelaData(id, pago) {
    const x = semDe(id); if (!x) return;
    janela(pago ? 'O dinheiro entrou' : 'Colocar data', `<p><b>${esc([x.proj, x.desc].filter(Boolean).join(': '))}</b></p><div class="campos"><div><label>${pago ? 'Caiu em' : 'Vence em'}</label><input name="data" type="date" value="${pago ? esc(hoje()) : ''}"${pago ? ` max="${esc(hoje())}"` : ''}></div><div><label>Valor (R$)</label><input name="valor" inputmode="decimal" value="${emTexto(x.valor)}"></div>${campoConta('conta', 'Conta')}</div><p class="cita" id="sem-resto" hidden></p>`, 'Confirmar', async (f) => {
      const valor = lerValor(f.valor.value);
      if (!f.data.value) return erroNaJanela('Escolha o dia.');
      if (!valor) return erroNaJanela('Confira o valor.');
      if (valor > x.valor) return erroNaJanela(`O que falta receber é ${R(x.valor)}. Se mudou, edite o item antes.`);
      if (anoFechado(f.data.value)) return erroNaJanela(`O ano de ${f.data.value.slice(0, 4)} está fechado.`);
      const dia = f.data.value, r = await fazer('semprev.datar', { id, data: dia, valor, pago, conta: f.conta ? f.conta.value : '' }, pago ? 'Recebido.' : `Agora está em ${mesNome(dia.slice(0, 7))}.`);
      if (r) { mesLan = dia.slice(0, 7); if (!sems().length) verSem = false; desenhar(); }
      return !!r;
    });
    const f = $('#janela form');
    f.addEventListener('input', () => { const v = lerValor(f.valor.value), p = $('#sem-resto'); p.hidden = !v || v >= x.valor; if (!p.hidden) p.textContent = `Os outros ${R(x.valor - v)} continuam na lista, sem previsão.`; });
  }
  function telaRts() {
    const l = rts();
    const linhas = l.map((x) => `<tr><td><b>${esc(x.item)}</b><br><span class="dim men">${esc(x.proj)} · fechado em ${esc(diaBr(x.fechadoEm))}</span></td>
      <td>${esc(x.empresa) || '<span class="dim">sem empresa</span>'}${x.representante ? `<br><span class="dim men">${esc(x.representante)}</span>` : ''}</td>
      <td class="n">${x.telefone ? esc(x.telefone) : '<span class="dim">—</span>'}</td><td class="d n">${x.valor === null ? '<span class="dim">—</span>' : R(x.valor)}</td>
      <td><div class="lin" style="justify-content:flex-end"><button class="peq pri" data-ac="rtTem" data-v="${esc(x.chave)}">Tem RT: lançar</button><button class="peq" data-ac="rtSem" data-v="${esc(x.chave)}">Não tem RT</button></div></td></tr>`).join('');
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="sairRts">‹ Lançamentos</button><h1>RT para conferir</h1></div></div>
      <div class="caixa rola"><p class="dim men" style="margin-bottom:8px">Itens marcados como <b>fechado</b> nos orçamentos dos projetos. Ligue na empresa, confirme e lance a RT, ou marque que não tem. Quem recebe o aviso no sino se escolhe em Ajustes.</p>
      ${linhas ? `<table class="tab"><thead><tr><th>Item</th><th>Empresa</th><th>Telefone</th><th class="d">Orçamento</th><th></th></tr></thead><tbody>${linhas}</tbody></table>` : '<div class="vazio">Nada para conferir.</div>'}</div>`;
  }
  function tela() {
    if (!mesLan) mesLan = hoje().slice(0, 7);
    if (verRts) return telaRts();
    if (verSem) return telaSem();
    if (lanAberto) { const x = achar(lanAberto); if (x) return detalhe(x); lanAberto = ''; }
    if (fixos) return telaFixos();
    const cats = [...new Set([...K.CATEGORIAS.E, ...K.CATEGORIAS.S, 'Transferência'])].map((c) => [c, c]);
    return `${cartoes()}${avisoRts()}${avisoSem()}
      <div class="cab"><span class="mes"><button class="peq" data-ac="mesLan" data-v="-1" aria-label="Mês anterior">‹</button><b>${mesNome(mesLan)}</b><button class="peq" data-ac="mesLan" data-v="1" aria-label="Próximo mês">›</button></span>
      <div class="lin"><button data-ac="novo" data-v="E">+ Entrada</button><button data-ac="novo" data-v="S">+ Saída</button><button data-ac="novo" data-v="RT">+ RT</button><button data-ac="novoRe">+ Reembolso</button>${emUso().length > 1 ? '<button data-ac="novo" data-v="T">+ Entre contas</button>' : ''}<button data-ac="verFixos">Fixos</button></div></div>
      <div class="filtros"><input data-f="q" placeholder="Procurar" value="${esc(filtro.q)}" aria-label="Procurar">
        <select data-f="tipo" aria-label="Entrada ou saída">${opcoes([['', 'Entradas e saídas'], ['E', 'Só entradas'], ['S', 'Só saídas'], ['T', 'Entre contas']], filtro.tipo)}</select>
        <select data-f="cat" aria-label="Categoria">${opcoes([['', 'Todas as categorias'], ...cats], filtro.cat)}</select>
        <select data-f="sit" aria-label="Situação">${opcoes([['', 'Pagos e a vencer'], ['aberto', 'Em aberto'], ['atrasado', 'Atrasados'], ['pago', 'Pagos']], filtro.sit)}</select></div>
      <div id="lan-emprestimos">${resumoEmprestimos()}</div>
      <div class="caixa rola"><table class="tab"><thead><tr><th class="cx" data-ac="marcarTodos"><input type="checkbox" id="lan-todos" aria-label="Marcar todos" title="Marcar todos"${filtrados().length ? (filtrados().every((x) => marcados.has(x.id)) ? ' checked' : '') : ' disabled'}></th><th>O quê</th><th>Categoria</th><th>Dia</th><th>Situação</th><th class="d">Valor</th><th></th></tr></thead><tbody id="lan-corpo">${corpoDaLista()}</tbody></table></div>
      <div id="lan-baixa">${barraBaixa()}</div>
      <div class="lin totais" id="lan-totais">${totais()}</div>`;
  }
  function filtrar(campo, valor) {
    filtro[campo] = valor;
    const corpo = $('#lan-corpo');
    if (corpo) { corpo.innerHTML = corpoDaLista(); $('#lan-totais').innerHTML = totais(); $('#lan-emprestimos').innerHTML = resumoEmprestimos(); mostrarMarcas(); }
  }

  // ---------------------------------------------------------------- todas as parcelas do que está aberto, num lugar só
  function painelParcelas(x) {
    const l = K.parcelasDe(x, todos('0000-00'));
    if (l.length < 2) return '';
    const muda = (y) => !y.pagoEm && !(y.origem === 'avulso' && anoFechado(y.venc)), abertas = l.filter(muda), falta = l.filter((y) => !y.pagoEm);
    const total = Math.max(l.length, x.nParcelas || 0, ...l.map((y) => y.nParcelas || 0)), alvo = (y) => esc((x.contrato || '') + '|' + (x.contrato ? y.parcelaId : y.id));
    return `<div class="caixa rola" id="parcelas"><div class="cab"><h2>Todas as parcelas</h2>${abertas.length ? `<button class="peq" data-ac="empurrar" data-v="${esc(x.id)}">Mudar várias datas</button>` : ''}</div>
      <p class="dim men" style="margin-bottom:8px">${l.length} ${l.length === total ? 'parcelas' : `de ${total} parcelas aqui`}, ${R(K.soma(l))}. ${falta.length ? `Falta${falta.length > 1 ? 'm' : ''} ${falta.length}: ${R(K.soma(falta))}.` : 'Tudo pago.'}</p>
      <table class="tab"><thead><tr><th>Nº</th><th>Vence</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${l.map((y) => `<tr${y.id === x.id ? ' class="esta"' : ''}><td class="n" style="white-space:nowrap"><b>${y.np}/${total}</b>${y.id === x.id ? ' <span class="selo">é esta</span>' : ''}</td><td>${muda(y) ? `<input type="date" value="${esc(y.venc)}" data-serie="venc" data-v="${alvo(y)}" aria-label="Vencimento da parcela ${y.np}">` : `<span class="n">${D(y.venc)}</span>`}</td><td>${muda(y) ? `<input value="${emTexto(y.valor)}" data-serie="valor" data-v="${alvo(y)}" inputmode="decimal" style="max-width:120px" aria-label="Valor da parcela ${y.np}">` : `<span class="n">${R(y.valor)}</span>`}</td><td>${situacao(y)}</td><td class="acao">${y.id === x.id ? '' : `<button class="peq" data-ac="lanc" data-v="${esc(y.id)}">Abrir</button>`}</td></tr>`).join('')}</tbody></table>
      ${abertas.length ? '<p class="dim men" style="margin-top:8px">Mude a data ou o valor direto na linha: salva sozinho.</p>' : ''}</div>`;
  }
  // empurra (ou adianta) todas as que faltam, a partir de uma: o dia do mês continua o mesmo
  function janelaEmpurrar(id) {
    const x = achar(id); if (!x) return;
    const l = K.parcelasDe(x, todos('0000-00')).filter((y) => !y.pagoEm && !(y.origem === 'avulso' && anoFechado(y.venc)));
    if (!l.length) return;
    const primeira = l.find((y) => y.id === id) || l[0];
    janela('Mudar várias datas', `<div class="campos"><div><label>A partir da parcela</label><select name="de">${opcoes(l.map((y) => [y.id, `${y.np}, vence ${D(y.venc)}`]), primeira.id)}</select></div><div><label>Quantos meses</label><input name="meses" type="number" min="1" max="60" value="1"></div><div><label>Para onde</label><select name="sentido"><option value="1">para a frente</option><option value="-1">para trás</option></select></div></div><p class="dim men" id="comoFica"></p>`, 'Mudar as datas', async (f) => {
      const itens = calcular(f);
      if (!itens.length) return erroNaJanela('Diga quantos meses, de 1 a 60.');
      return !!(await fazer('parcelas.mudar', { contrato: x.contrato || '', itens: itens.map(({ y, venc }) => ({ id: x.contrato ? y.parcelaId : y.id, venc })) }, 'Datas mudadas.'));
    });
    const f = $('#janela form');
    function calcular(form) {
      const n = Math.round(Number(form.meses.value)), i = l.findIndex((y) => y.id === form.de.value);
      return n >= 1 && n <= 60 ? l.slice(i).map((y) => ({ y, venc: K.noMes(K.mesMais(y.venc.slice(0, 7), n * Number(form.sentido.value)), Number(y.venc.slice(8))) })) : [];
    }
    const mostrar = () => { const i = calcular(f); $('#comoFica').textContent = i.length ? `${i.length} ${i.length === 1 ? 'parcela muda' : 'parcelas mudam'}: a primeira vai de ${D(i[0].y.venc)} para ${D(i[0].venc)}${i.length > 1 ? ` e a última fica em ${D(i[i.length - 1].venc)}` : ''}. As pagas não mudam.` : ''; };
    f.addEventListener('input', mostrar); f.addEventListener('change', mostrar); mostrar();
  }

  // ---------------------------------------------------------------- um lançamento aberto
  function detalhe(x) {
    const fechado = x.origem === 'avulso' && anoFechado(x.pagoEm || x.venc);
    const avulso = x.origem === 'avulso' && !fechado, rt = avulso && x.cat === 'RT' && x.tipo === 'E';
    const preso = rt && K.comissoes(d()).some((c) => c.paga && c.rt === x.id);
    const v = (k, base) => (rascunho && rascunho.id === x.id && rascunho.campos[k] !== undefined ? rascunho.campos[k] : base);
    const campo = (rotulo, k, base, extra = '') => `<div><label>${rotulo}</label><input data-l="${k}" value="${esc(v(k, base))}" ${extra}></div>`;
    const lista = (rotulo, k, base, op) => `<div><label>${rotulo}</label><select data-l="${k}">${opcoes(op, v(k, base))}</select></div>`;
    const campos = avulso ? `<div class="campos">
      <div class="tudo"><label>O quê</label><input data-l="desc" value="${esc(v('desc', x.desc))}" maxlength="140"></div>
      ${x.tipo === 'T' || rt ? '' : lista('Categoria', 'cat', x.cat, semFixas(x.tipo))}
      ${x.tipo === 'T' ? '' : `<div class="sugere"><label>Projeto</label><input data-l="proj" data-sugere="proj" value="${esc(v('proj', x.proj))}" maxlength="80" autocomplete="off" role="combobox" aria-expanded="false"><div class="sugestoes" role="listbox" hidden></div></div>`}
      ${x.tipo === 'T' || rt ? '' : campoFav(v('fav', x.fav), '', 'data-l="fav"')}
      ${preso ? '' : campo('Valor', 'valor', emTexto(x.valor), 'inputmode="decimal"')}
      ${x.pagoEm ? '' : campo('Vence em', 'venc', x.venc, 'type="date"')}
      ${x.pagoEm && !preso ? campo(x.tipo === 'E' ? 'Recebido em' : x.tipo === 'T' ? 'Feita em' : 'Pago em', 'pagoEm', x.pagoEm, `type="date" max="${esc(hoje())}"`) : ''}
      ${x.pagoEm && d().contas.length ? lista(x.tipo === 'T' ? 'Saiu de' : 'Conta', 'conta', x.conta, listaContas(x.conta)) : ''}
      ${x.tipo === 'T' ? lista('Foi para', 'destino', x.destino, listaContas(x.destino)) : ''}
      ${rt && !preso ? campo('% desta RT para a equipe', 'rtPct', String(x.rtPct || 0).replace('.', ','), 'inputmode="decimal"') : ''}
    </div>` : '';
    let explica = '';
    if (rt) {
      const n = (x.time || []).length;
      if (!x.rtPct) explica = 'A equipe não recebe nada desta RT: o valor todo fica no escritório.';
      else if (!x.pagoEm) explica = `${pc(x.rtPct)} vai para a equipe quando você marcar que recebeu.`;
      else if (!n) explica = 'Ninguém marcado em "Divide a equipe" (Ajustes) no dia em que ela entrou: o valor todo ficou no escritório.';
      else explica = `${pc(x.rtPct)} de ${R(x.valor)} = ${R(K.parte(x.valor, x.rtPct))}, dividido entre ${n}: ${R(K.parte(x.valor, x.rtPct, n))} para cada pessoa, em 1º de ${mesNome(K.mesMais(x.pagoEm.slice(0, 7), 1))}.`;
    }
    const itens = x.itens ? `<div class="caixa rola"><h2>O que tem neste pagamento</h2><table class="tab"><thead><tr><th>Projeto</th><th>Item</th><th>Parcela ou gasto</th><th class="d">Valor</th></tr></thead><tbody>${x.itens.slice().sort((a, b) => a.proj.localeCompare(b.proj, 'pt-BR') || a.np - b.np).map((i) => `<tr><td><b>${esc(i.proj)}</b></td><td>${esc(i.item)}</td><td>${esc(i.parcela)}</td><td class="d n">${R(i.valor)}</td></tr>`).join('')}</tbody></table></div>` : '';
    const podeAnexar = avulso || (x.origem === 'comissao' && x.pagoEm);
    const anexo = podeAnexar ? `<div class="caixa"><h2>Comprovante ou nota</h2>${x.anexo ? anexoHtml(x.anexo) : '<p class="dim men">Nada anexado.</p>'}<div class="lin" style="margin-top:8px"><label class="arquivo">${x.anexo ? 'Trocar o arquivo' : 'Anexar arquivo'}<input type="file" accept="${ACEITA}" data-arquivo="${esc(x.id)}"></label>${x.anexo && avulso ? `<button class="peq" data-ac="tirarAnexo" data-v="${esc(x.id)}">Tirar</button>` : ''}</div></div>` : '';
    const chave = K.chaveDaNota(x);
    const botoes = [
      !x.pagoEm && x.origem !== 'comissao' ? `<button class="pri" data-ac="lancPagar" data-v="${esc(x.id)}">${x.tipo === 'E' ? 'Recebi' : 'Paguei'}</button>` : '',
      x.origem === 'comissao' ? `<button class="${x.pagoEm ? '' : 'pri'}" data-ac="irPagar" data-v="${esc(x.mesCom + '|' + x.pessoa)}">${x.pagoEm ? 'Abrir em Comissões' : 'Ir pagar'}</button>` : '',
      x.origem === 'parcela' ? `<button data-ac="abrir" data-v="${esc(x.contrato)}">Abrir o contrato</button>` : '',
      x.origem === 'fixo' ? '<button data-ac="verFixos">Abrir os fixos</button>' : '',
      avulso && x.tipo === 'E' && !x.pagoEm && !['RT', K.EMPRESTIMO].includes(x.cat) ? `<button data-ac="semTirar" data-v="${esc(x.id)}">Ficou sem previsão</button>` : '',
      x.pagoEm && x.origem !== 'comissao' && x.tipo !== 'T' && !preso && !fechado ? `<button data-ac="engano" data-v="${esc(x.id)}">Marquei por engano</button>` : '',
      avulso && !preso ? `<button data-ac="excluirLanc" data-v="${esc(x.id)}">Excluir</button>` : ''
    ].join('');
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="fecharLanc">‹ Lançamentos</button><h1>${esc(x.desc)}</h1></div></div>
      <div class="lin" style="margin-bottom:12px"><b class="n grande ${x.tipo === 'E' ? 'ent' : ''}">${sinal(x)}${R(x.valor)}</b>${situacao(x)}<span class="dim">${esc([x.cat, x.proj, x.pagoEm && x.conta ? contaNome(x.conta) : ''].filter(Boolean).join(' · '))}</span></div>
      ${explica ? `<p class="cita">${esc(explica)}</p>` : ''}
      ${fechado ? `<p class="cita">O ano de ${esc(String(x.pagoEm || x.venc).slice(0, 4))} está fechado: este lançamento é só para consulta. Para mudar, abra o ano em Ajustes.</p>` : ''}
      ${x.origem === 'avulso' && (x.por || x.criadoEm || x.nParcelas || (fechado && x.fav)) ? `<p class="dim men" style="margin-bottom:12px">${esc([x.nParcelas ? `Parcela ${x.np} de ${x.nParcelas}` : '', fechado && x.fav ? 'Favorecido: ' + x.fav : '', x.por || x.criadoEm ? `Lançado${x.por && t.pessoa(x.por) ? ' por ' + nomeDe(x.por) : ''}${x.criadoEm ? ' em ' + D(x.criadoEm) : ''}` : ''].filter(Boolean).join(' · '))}</p>` : ''}${preso ? '<p class="dim men" style="margin-bottom:12px">As comissões deste recebimento já foram pagas, então o valor e a data não mudam mais.</p>' : ''}
      ${itens}${campos ? `<div class="caixa">${campos}<button class="peq pri" data-ac="salvarLanc" data-v="${esc(x.id)}"${rascunho && rascunho.id === x.id ? '' : ' disabled'}>Salvar alterações</button></div>` : ''}
      <div class="lin" style="margin-bottom:12px">${botoes}</div>
      ${painelParcelas(x)}
      ${anexo}
      <div class="caixa"><h2>Anotações</h2>${notasDe(chave).map((n) => `<div class="nota"><div class="dim men"><b>${esc(n.n)}</b> · ${esc(new Date(n.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}${n.p === t.E().eu ? ` · <button class="lk men" data-ac="apagarNota" data-v="${esc(n.id)}">apagar</button>` : ''}</div><div class="texto">${esc(n.texto)}</div></div>`).join('')}
        <textarea data-nota rows="2" maxlength="2000" placeholder="Escreva o que quiser sobre este lançamento" aria-label="Nova anotação">${esc(nota)}</textarea><div class="lin" style="margin-top:8px"><button class="peq" data-ac="anotar" data-v="${esc(chave)}">Anotar</button></div></div>`;
  }
  function digitou(campo, valor) {
    if (!rascunho || rascunho.id !== lanAberto) rascunho = { id: lanAberto, campos: {} };
    rascunho.campos[campo] = valor;
    const b = $('[data-ac="salvarLanc"]');
    if (b) b.disabled = false;
  }
  async function anexarNoAberto(arquivo, id) {
    const x = achar(id);
    if (!x || !arquivo) return;
    let k;
    try { avisar('Enviando o arquivo...'); k = await window.rkAnexo.enviar(ROTA_ANEXO, arquivo); } catch (e) { avisar(e.message, true); return; }
    fazer(x.origem === 'comissao' ? 'pagamento.anexo' : 'lanc.mudar', { id, anexo: k }, 'Arquivo anexado.');
  }

  // ---------------------------------------------------------------- lançar e pagar
  const TITULOS = { E: 'Nova entrada', S: 'Nova saída', T: 'Passar de uma conta para outra', RT: 'Nova RT' };
  // pre = { desc, proj, rtDe }: a RT que vem da lista "RT para conferir" já chega preenchida e marca o item como conferido
  function novo(qual, pre = {}) {
    const rt = qual === 'RT', tipo = rt ? 'E' : qual, contas = emUso();
    const pct = d().rt.liga ? d().rt.pct : 0, noTime = () => t.E().pessoas.filter((p) => p.ativo && t.ficha(p.id).noTime).length;
    janela(TITULOS[qual], `<div class="campos"><div class="tudo"><label>${rt ? 'Loja ou fornecedor' : 'O quê'}</label><input name="desc" maxlength="130" value="${esc(pre.desc || '')}"></div>
      ${tipo === 'T' ? `${campoConta('conta', 'Sai de')}<div><label>Vai para</label><select name="destino">${opcoes(contas.map((c) => [c.id, c.nome]), (contas.find((c) => c.id !== contaPadrao()) || {}).id)}</select></div>` : `${rt ? '' : `<div><label>Categoria</label><select name="cat">${opcoes(semFixas(tipo), '')}</select></div>`}${campoProjeto(pre.proj || '')}`}
      ${tipo === 'T' || rt ? '' : campoFav(pre.fav || '')}
      <div><label>Valor${rt ? ' total da RT' : ''} (R$)</label><input name="valor" inputmode="decimal"></div>
      ${tipo === 'T' || rt ? '' : '<div data-comdata><label>Em quantas vezes</label><input name="vezes" type="number" min="1" max="120" value="1"></div><div id="cadaOuTotal" hidden><label>Esse valor é</label><select name="cada"><option value="1">de cada parcela</option><option value="">o total, para dividir</option></select></div>'}
      <div data-comdata><label>${tipo === 'T' ? 'Dia' : rt ? 'Dia em que caiu' : 'Vence em'}</label><input name="venc" type="date" value="${esc(hoje())}"></div>
      ${tipo === 'T' ? '' : campoConta('conta', 'Conta')}
      ${rt ? `<div><label>% para a equipe</label><input name="rtPct" inputmode="decimal" value="${String(pct).replace('.', ',')}"></div>` : ''}
      <div class="tudo"><label>Anotação (opcional)</label><textarea name="nota" rows="2" maxlength="2000"></textarea></div>
      <div class="tudo" data-comdata><label>Comprovante ou nota (opcional)</label><input name="arq" type="file" accept="${ACEITA}"></div></div>
      ${tipo === 'T' || rt ? '' : '<p class="cita" id="conta-vezes" hidden></p>'}
      ${tipo === 'T' ? '' : `<label class="marcar"><input type="checkbox" name="pago"${rt ? ' checked' : ''}> ${tipo === 'E' ? 'Já recebi' : 'Já paguei'}</label>`}
      ${tipo === 'E' && !rt ? '<label class="marcar"><input type="checkbox" name="sem"> Sem previsão de data (fica numa lista à parte, fora do saldo)</label>' : ''}
      ${rt ? '<p class="cita" id="conta-rt"></p>' : ''}`, 'Lançar', async (f) => {
      const x = { tipo, desc: f.desc.value.trim(), cat: rt ? 'RT' : f.cat ? f.cat.value : '', proj: f.proj ? f.proj.value.trim() : '', valor: lerValor(f.valor.value), venc: f.venc.value, conta: f.conta ? f.conta.value : '', destino: f.destino ? f.destino.value : '', pago: !!(f.pago && f.pago.checked), nota: f.nota.value, fav: f.fav ? f.fav.value.trim() : '', vezes: f.vezes ? Math.round(Number(f.vezes.value) || 1) : 1 };
      if (f.sem && f.sem.checked) {
        if (!x.desc) return erroNaJanela('Diga o que é.');
        if (!x.valor) return erroNaJanela('Confira o valor.');
        return !!(await fazer('semprev.criar', { desc: x.desc, cat: x.cat, proj: x.proj, fav: x.fav, valor: x.valor, obs: x.nota }, 'Está em "A receber sem previsão".'));
      }
      if (!(x.vezes >= 1 && x.vezes <= 120)) return erroNaJanela('Em quantas vezes: de 1 a 120.');
      if (x.vezes > 1 && f.cada.value && x.valor) x.valor *= x.vezes; // o servidor recebe sempre o total
      if (x.vezes > 1 && x.valor < x.vezes) return erroNaJanela('Confira o valor.');
      if (anoFechado(x.venc)) return erroNaJanela(`O ano de ${x.venc.slice(0, 4)} está fechado. Para lançar nele, abra o ano em Ajustes.`);
      if (!x.desc) return erroNaJanela('Diga o que é.');
      if (x.cat === K.EMPRESTIMO && !x.fav) return erroNaJanela('No empréstimo, preencha o Favorecido: de quem é ou para quem foi.');
      if (!x.valor) return erroNaJanela('Confira o valor.');
      if (!x.venc) return erroNaJanela('Escolha o dia.');
      if (tipo === 'T' && x.conta === x.destino) return erroNaJanela('Escolha duas contas diferentes.');
      if ((tipo === 'T' || x.pago) && x.venc > hoje()) return erroNaJanela(`O dia ${D(x.venc)} ainda não chegou.${tipo === 'T' ? '' : ' Desmarque que já foi pago, ou mude o dia.'}`);
      if (rt) { x.rtPct = lerPct(f.rtPct.value); if (x.rtPct === null) return erroNaJanela('A porcentagem da RT vai de 0 a 100.'); }
      const anexo = await enviarDaJanela(f.arq);
      if (anexo === null) return false;
      const r = await fazer('lanc.criar', { ...x, anexo, ...(rt && pre.rtDe ? { rtDe: pre.rtDe } : {}) }, x.vezes > 1 ? `Lançado em ${x.vezes} parcelas, uma por mês.` : 'Lançado.');
      if (r) { mesLan = x.venc.slice(0, 7); desenhar(); }
      return !!r;
    });
    if (!rt && tipo !== 'T') {
      const f = $('#janela form'), pago = f.pago.closest('label').lastChild, dito = pago.textContent;
      const mostrar = () => {
        const sem = !!f.sem && f.sem.checked;
        for (const el of f.querySelectorAll('[data-comdata]')) el.hidden = sem;
        if (f.conta) f.conta.parentNode.hidden = sem;
        f.pago.closest('label').hidden = sem;
        const n = sem ? 1 : Math.round(Number(f.vezes.value) || 1), varias = n > 1 && n <= 120, v = lerValor(f.valor.value), caixa = $('#conta-vezes');
        $('#cadaOuTotal').hidden = !varias;
        pago.textContent = varias ? dito + ' a 1ª parcela' : dito;
        caixa.hidden = !varias || !v || !f.venc.value;
        if (caixa.hidden) return;
        const l = K.parcelar(f.cada.value ? v * n : v, n, f.venc.value), quebra = l[n - 1].valor !== l[0].valor;
        caixa.textContent = `${n} parcelas de ${R(l[0].valor)}${quebra ? ` (a última, ${R(l[n - 1].valor)})` : ''}, uma por mês, de ${D(l[0].venc)} a ${D(l[n - 1].venc)}. Total: ${R(K.soma(l))}.`;
      };
      f.addEventListener('input', mostrar); f.addEventListener('change', mostrar); mostrar();
    }
    if (rt) {
      const f = $('#janela form');
      const conta = () => {
        const v = lerValor(f.valor.value), p = lerPct(f.rtPct.value), n = noTime();
        $('#conta-rt').textContent = p === null ? 'A porcentagem vai de 0 a 100.' : !p ? 'A equipe não recebe nada desta RT: o valor todo fica no escritório.' : !n ? 'Ninguém está marcado em "Divide a equipe" (Ajustes).' : `${pc(p)}${v ? ` de ${R(v)} = ${R(K.parte(v, p))}` : ' do valor'}, dividido entre ${n}${v ? `: ${R(K.parte(v, p, n))} para cada pessoa` : ''}.`;
      };
      f.addEventListener('input', conta); conta();
    }
  }
  function pagar(id) {
    const x = achar(id); if (!x) return;
    const entrada = x.tipo === 'E';
    janela(entrada ? 'O dinheiro entrou' : 'Conta paga', `<p><b>${esc([x.proj, x.desc].filter(Boolean).join(': '))}</b></p><div class="campos"><div><label>${entrada ? 'Caiu em' : 'Paga em'}</label><input name="data" type="date" value="${esc(hoje())}" max="${esc(hoje())}"></div><div><label>Valor (R$)</label><input name="valor" inputmode="decimal" value="${emTexto(x.valor)}"${x.origem === 'parcela' ? ' readonly' : ''}></div>${campoConta('conta', 'Conta', x.conta)}</div>`, 'Confirmar', async (f) => {
      const valor = lerValor(f.valor.value);
      if (!valor) return erroNaJanela('Confira o valor.');
      return !!(await fazer('lanc.pagar', { id, data: f.data.value, conta: f.conta ? f.conta.value : '', ...(x.origem === 'parcela' ? {} : { valor }) }, entrada ? 'Recebido.' : 'Pago.'));
    });
  }

  // ---------------------------------------------------------------- contas e Pix
  function janelaConta(id) {
    const c = d().contas.find((x) => x.id === id) || { nome: '', saldo: 0, desde: hoje(), titular: '', doc: '', ag: '', num: '', tipoPix: 'CNPJ', pix: '', receber: !emUso().length, fora: false };
    const campo = (rotulo, nome, valor, extra = '') => `<div><label>${rotulo}</label><input name="${nome}" value="${esc(valor)}" ${extra}></div>`;
    janela(id ? 'Editar conta' : 'Nova conta', `<div class="campos">${campo('Nome da conta', 'nome', c.nome, 'maxlength="40"')}${campo('Em nome de', 'titular', c.titular, 'maxlength="120"')}${campo('CPF ou CNPJ', 'doc', c.doc, 'maxlength="25" data-mascara="doc"')}${campo('Agência', 'ag', c.ag, 'maxlength="15"')}${campo('Número da conta', 'num', c.num, 'maxlength="25"')}<div><label>Tipo da chave Pix</label><select name="tipoPix">${opcoes(['CNPJ', 'CPF', 'E-mail', 'Telefone', 'Chave aleatória'].map((v) => [v, v]), c.tipoPix)}</select></div>${campo('Chave Pix', 'pix', c.pix, 'maxlength="100"')}${campo('Saldo para começar (R$)', 'saldo', emTexto(c.saldo), 'inputmode="decimal"')}${campo('Saldo no começo do dia', 'desde', c.desde, 'type="date"')}</div>
      <p class="dim men">O saldo mostrado é esse valor mais o que for marcado como pago daquele dia em diante. O RENDERIA não se liga ao banco.</p>
      <label class="marcar"><input type="checkbox" name="receber"${c.receber ? ' checked' : ''}> É a conta que vai na cobrança dos clientes</label>${id ? `<label class="marcar"><input type="checkbox" name="fora"${c.fora ? ' checked' : ''}> Não usamos mais esta conta (o histórico continua)</label>` : ''}`, 'Salvar', async (f) => {
      if (!f.nome.value.trim()) return erroNaJanela('Dê um nome à conta.');
      return !!(await fazer('conta.salvar', { id: id || '', nome: f.nome.value, titular: f.titular.value, doc: f.doc.value, ag: f.ag.value, num: f.num.value, tipoPix: f.tipoPix.value, pix: f.pix.value.trim(), saldo: comSinal(f.saldo.value), desde: f.desde.value, receber: f.receber.checked, fora: !!(f.fora && f.fora.checked) }, 'Conta salva.'));
    });
  }
  function copiar(texto, dito) {
    const antigo = () => {
      const a = document.createElement('textarea');
      a.value = texto; document.body.appendChild(a); a.select();
      const ok = document.execCommand('copy');
      a.remove();
      avisar(ok ? dito : 'Não consegui copiar. Selecione o texto e copie.', !ok);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(texto).then(() => avisar(dito), antigo); else antigo();
  }
  const mensagemPix = (c, p) => [p ? (p.parcela ? `Olá! Seguem os dados para o pagamento da parcela ${p.parcela} do projeto ${p.proj}.` : `Olá! Seguem os dados para o pagamento de ${p.desc}${p.proj ? ` (${p.proj})` : ''}.`) : 'Olá! Seguem os nossos dados para pagamento.', '',
    ...(p ? [`Valor: ${R(p.valor)}`, `Vencimento: ${D(p.venc)}`] : []), `Chave Pix (${c.tipoPix}): ${c.pix}`, ...(c.titular ? [`Em nome de: ${c.titular}`] : []), '', 'Depois do pagamento, pode enviar o comprovante por aqui. Obrigado!'].join('\n');
  function mensagem(contaId, parcela) {
    const comPix = emUso().filter((c) => c.pix);
    if (!comPix.length) return avisar('Cadastre a chave Pix numa conta, em Lançamentos.', true);
    const conta = (id) => comPix.find((c) => c.id === id) || comPix.find((c) => c.receber) || comPix[0];
    janela(parcela ? `Cobrar a parcela ${parcela.parcela}` : 'Dados para o cliente pagar', `<div class="campos"><div><label>Receber em</label><select name="conta">${opcoes(comPix.map((c) => [c.id, c.nome]), conta(contaId).id)}</select></div></div><label>Mensagem (pode mudar antes de copiar)</label><textarea name="msg" rows="10">${esc(mensagemPix(conta(contaId), parcela))}</textarea><div class="lin" style="margin-top:8px"><button type="button" class="peq" data-ac="soPix">Copiar só a chave</button></div>`, 'Copiar a mensagem', async (f) => { copiar(f.msg.value, 'Mensagem copiada. É só colar no WhatsApp ou no e-mail.'); return true; });
    const f = $('#janela form');
    f.conta.addEventListener('change', () => { f.msg.value = mensagemPix(conta(f.conta.value), parcela); });
    return undefined;
  }

  // ---------------------------------------------------------------- fixos
  function telaFixos() {
    const agora = hoje().slice(0, 7), prox = K.mesMais(agora, 1);
    const linhas = d().fixos.map((f) => {
      const atual = K.valorDoFixo(f, agora), depois = K.valorDoFixo(f, prox);
      const pago = Object.keys(d().fixosPagos).some((k) => k.split('|')[1] === f.id);
      return `<tr><td>${esc(f.desc)} <span class="dim men">${esc(f.cat)}${f.ate ? ` · encerrado em ${mesNome(f.ate)}` : ''}</span></td><td class="dim">${f.cada === 'ano' ? 'todo ano' : 'todo mês'}</td><td class="n">dia ${f.dia}</td><td class="d n">${R(atual)}${depois !== atual ? `<br><span class="dim men">${R(depois)} a partir de ${mesNome(prox)}</span>` : ''}</td><td class="acao">${f.ate ? '' : `<button class="peq" data-ac="valorFixo" data-v="${esc(f.id)}">Mudar valor</button> <button class="peq" data-ac="${pago ? 'encerrarFixo' : 'excluirFixo'}" data-v="${esc(f.id)}">${pago ? 'Encerrar' : 'Excluir'}</button>`}</td></tr>`;
    }).join('');
    return `<div class="cab"><div class="lin"><button class="peq" data-ac="fecharFixos">‹ Lançamentos</button><h1>Fixos</h1></div><button class="pri" data-ac="novoFixo">+ Novo fixo</button></div>
      <div class="caixa rola"><p class="dim men" style="margin-bottom:8px">Cadastre uma vez e ele aparece sozinho todo mês (ou todo ano). Mudar o valor vale do mês que vem em diante.</p>${linhas ? `<table class="tab"><thead><tr><th>O quê</th><th>Repete</th><th>Dia</th><th class="d">Valor</th><th></th></tr></thead><tbody>${linhas}</tbody></table>` : '<p class="vazio">Nenhum fixo ainda.</p>'}</div>`;
  }
  function janelaFixo() {
    janela('Novo fixo', `<div class="campos"><div class="tudo"><label>O quê</label><input name="desc" maxlength="140"></div><div><label>Valor (R$)</label><input name="valor" inputmode="decimal"></div><div><label>Dia do vencimento</label><input name="dia" type="number" min="1" max="31" value="10"></div><div><label>Repete</label><select name="cada">${opcoes([['mes', 'todo mês'], ['ano', 'todo ano']], 'mes')}</select></div><div><label>Categoria</label><select name="cat">${opcoes(semFixas('S').filter((c) => c[0] !== K.EMPRESTIMO), 'Custo fixo')}</select></div>${campoConta('conta', 'Sai da conta')}</div>`, 'Adicionar', async (f) => {
      if (!f.desc.value.trim()) return erroNaJanela('Dê um nome ao fixo.');
      if (!lerValor(f.valor.value)) return erroNaJanela('Confira o valor.');
      return !!(await fazer('fixo.criar', { desc: f.desc.value, valor: lerValor(f.valor.value), dia: Number(f.dia.value), cada: f.cada.value, cat: f.cat.value, conta: f.conta ? f.conta.value : '' }, 'Fixo cadastrado.'));
    });
  }

  // ---------------------------------------------------------------- reembolsos
  const rePago = (id) => Object.prototype.hasOwnProperty.call(d().pagos, 're|' + id);
  const camposRe = (r) => `<div><label>Tipo</label><select name="tipo">${opcoes(K.TIPOS_DE_REEMBOLSO.map((v) => [v, v]), r.tipo)}</select></div><div><label>Dia do gasto</label><input name="data" type="date" value="${esc(r.data)}" max="${esc(hoje())}"></div><div><label>Valor (R$)</label><input name="valor" inputmode="decimal" value="${r.valor ? emTexto(r.valor) : ''}"></div>${campoProjeto(r.proj)}<div class="tudo"><label>O que foi</label><input name="desc" value="${esc(r.desc)}" maxlength="140"></div>`;
  const lerRe = (f) => ({ tipo: f.tipo.value, data: f.data.value, valor: lerValor(f.valor.value), proj: f.proj.value.trim(), desc: f.desc.value.trim() });
  const faltaRe = (x) => (!x.valor ? 'Confira o valor.' : !x.data ? 'Escolha o dia do gasto.' : !x.desc ? 'Diga o que foi.' : '');
  function novoReembolso() {
    janela('Lançar um reembolso', `<div class="campos"><div class="tudo"><label>Para quem</label><select name="quem">${opcoes([['', 'escolher'], ...t.E().pessoas.filter((p) => p.ativo).map((p) => [p.id, p.nome])], '')}</select></div>${camposRe({ tipo: 'Almoço', data: hoje(), valor: 0, proj: '', desc: '' })}<div class="tudo"><label>Foto da notinha ou comprovante</label><input name="arq" type="file" accept="${ACEITA}"></div></div><p class="dim men">Sai junto com as comissões da pessoa, no dia 1º do mês seguinte ao do gasto.</p>`, 'Lançar', async (f) => {
      const x = { quem: f.quem.value, ...lerRe(f) };
      if (!x.quem) return erroNaJanela('Escolha para quem.');
      if (faltaRe(x)) return erroNaJanela(faltaRe(x));
      if (!f.arq.files[0]) return erroNaJanela('Anexe a notinha ou o comprovante.');
      const anexo = await enviarDaJanela(f.arq);
      if (!anexo) return false;
      return !!(await fazer('reembolso.lancar', { ...x, anexo }, 'Reembolso lançado.'));
    });
  }
  function abrirReembolso(id) {
    const r = d().reembolsos.find((x) => x.id === id); if (!r) return;
    const topo = `${anexoHtml(r.anexo)}<p style="margin-top:10px"><b>${esc(nomeDe(r.quem))}</b> <span class="selo ${r.sit === 'nao' ? 'ruim' : r.sit === 'ok' ? 'ok' : ''}">${r.sit === 'conferir' ? 'esperando conferir' : r.sit === 'nao' ? 'recusado' : rePago(id) ? 'pago' : 'aprovado'}</span></p>`;
    if (rePago(id)) { janela(`${r.tipo}, ${R(r.valor)}`, `${topo}<p>${esc(r.desc)}, ${D(r.data)}${r.proj ? ', ' + esc(r.proj) : ''}</p>`, '', null); return; }
    janela(r.sit === 'ok' ? 'Reembolso' : 'Conferir o reembolso', `${topo}<div class="campos">${camposRe(r)}<div class="tudo"><label>Motivo (só se for recusar)</label><input name="motivo" value="${esc(r.motivo)}" maxlength="300"></div></div><button type="button" class="peq" data-ac="recusarRe" data-v="${esc(id)}">${r.sit === 'ok' ? 'Não vou pagar' : 'Recusar'}</button> <button type="button" class="peq" data-ac="excluirRe" data-v="${esc(id)}">Excluir</button>`, r.sit === 'ok' ? 'Salvar' : 'Aprovar', async (f) => {
      const x = lerRe(f);
      if (faltaRe(x)) return erroNaJanela(faltaRe(x));
      return !!(await fazer('reembolso.conferir', { id, ...x }, r.sit === 'ok' ? 'Salvo.' : 'Aprovado.'));
    });
  }
  const paraConferir = () => {
    const l = d().reembolsos.filter((r) => r.sit === 'conferir');
    return l.length ? `<div class="caixa rola"><h2>Reembolsos para conferir (${l.length})</h2><table class="tab"><tbody>${l.map((r) => `<tr class="clica" data-ac="reembolso" data-v="${esc(r.id)}"><td>${esc(nomeDe(r.quem))}</td><td><b>${esc(r.tipo)}</b> <span class="dim">${esc(r.desc)}</span></td><td>${esc(r.proj || 'Escritório')}</td><td class="n">${D(r.data)}</td><td class="d n">${R(r.valor)}</td><td class="acao"><button class="peq" data-ac="reembolso" data-v="${esc(r.id)}">Conferir</button></td></tr>`).join('')}</tbody></table></div>` : '';
  };
  // a parte de reembolsos de um pagamento (na tela de Comissões e no extrato)
  const tabelaRe = (l, papel) => `<table class="tab"><thead><tr><th>Projeto</th><th>Reembolso</th><th>O que foi</th><th>Dia do gasto</th>${papel ? '' : '<th></th>'}<th class="d">Valor</th></tr></thead><tbody>${l.map((x) => `<tr><td><b>${esc(x.proj)}</b></td><td>${esc(x.tipoRe)}</td><td>${esc(x.parcela)}</td><td class="n dim">${D(x.clientePagou)}</td>${papel ? '' : `<td><button class="peq" data-ac="reembolso" data-v="${esc(x.re)}">Notinha</button></td>`}<td class="d n">${R(x.valor)}</td></tr>`).join('')}</tbody></table>`;

  // ---------------------------------------------------------------- botões
  const acoes = {
    verSem: () => { verSem = true; lanAberto = ''; fixos = verRts = false; desenhar(); window.scrollTo(0, 0); },
    sairSem: () => { verSem = false; desenhar(); },
    semEditar: (v) => janelaSem(v),
    semRecebi: (v) => janelaData(v, true),
    semData: (v) => janelaData(v, false),
    semExcluir: (v) => { const x = semDe(v); if (x) confirmar('Excluir da lista', `Excluir ${x.desc}, ${R(x.valor)}? Use quando não vai mais receber. Não dá para desfazer.`, 'Excluir', async () => !!(await fazer('semprev.excluir', { id: v }, 'Excluído.'))); },
    semTirar: (v) => {
      if (rascunho || nota.trim()) { avisar('Salve o que digitou antes.', true); return; }
      const x = achar(v); if (!x) return;
      // projeto pausado: as outras parcelas em aberto do mesmo pagamento vão junto, se a pessoa quiser
      const outras = K.parcelasDe(x, todos('0000-00')).filter((y) => y.id !== v && !y.pagoEm && y.origem === 'avulso' && !anoFechado(y.venc));
      janela('Ficou sem previsão', `<p>${R(x.valor)} sai do mês e das previsões e vai para a lista "A receber sem previsão". Quando houver uma data, é só colocar.</p>${outras.length ? `<label class="marcar"><input type="checkbox" name="todas" checked> Levar também ${outras.length === 1 ? 'a outra parcela' : `as outras ${outras.length} parcelas`} em aberto (${R(K.soma(outras))})</label>` : ''}`, 'Tirar a data', async (f) => {
        const ids = [v, ...(f.todas && f.todas.checked ? outras.map((y) => y.id) : [])];
        const ok = !!(await fazer('semprev.tirarData', ids.length > 1 ? { ids } : { id: v }, 'Está em "A receber sem previsão".'));
        if (ok) { lanAberto = ''; desenhar(); }
        return ok;
      });
    },
    verRts: () => { verRts = true; lanAberto = ''; fixos = false; desenhar(); window.scrollTo(0, 0); },
    sairRts: () => { verRts = false; desenhar(); },
    rtTem: (v) => { const x = rts().find((y) => y.chave === v); if (x) novo('RT', { desc: x.empresa || x.item, proj: x.proj, rtDe: x.chave }); },
    rtSem: (v) => { const x = rts().find((y) => y.chave === v); if (x) confirmar('Não tem RT', `Marcar que ${x.empresa || x.item} (${x.proj}) não tem RT? O item sai desta lista.`, 'Não tem RT', async () => !!(await fazer('rt.conferir', { chave: v, sit: 'sem' }, 'Marcado: sem RT.'))); },
    mesLan: (v) => { mesLan = K.mesMais(mesLan, Number(v)); marcados.clear(); desenhar(); },
    marcarLanc: (v) => { if (marcados.has(v)) marcados.delete(v); else marcados.add(v); mostrarMarcas(); },
    marcarTodos: () => { const l = filtrados(), tudo = l.length && l.every((x) => marcados.has(x.id)); for (const x of l) if (tudo) marcados.delete(x.id); else marcados.add(x.id); mostrarMarcas(); },
    limparMarcas: () => { marcados.clear(); mostrarMarcas(); },
    baixarVarios: () => baixarVarios(),
    mudarVarios: () => mudarVarios(),
    reabrirVarios: () => reabrirVarios(),
    lanc: (v) => { if (lanAberto && (rascunho || nota.trim())) { avisar('Salve o que digitou antes de sair deste lançamento.', true); return; } lanAberto = v; rascunho = null; nota = ''; fixos = false; desenhar(); window.scrollTo(0, 0); },
    empurrar: (v) => janelaEmpurrar(v),
    fecharLanc: () => {
      const sair = () => { lanAberto = ''; rascunho = null; nota = ''; desenhar(); };
      if (rascunho || nota.trim()) confirmar('Sair sem salvar?', 'O que você digitou neste lançamento ainda não foi salvo.', 'Sair sem salvar', async () => { sair(); return true; }); else sair();
    },
    salvarLanc: async (id) => {
      if (!rascunho || rascunho.id !== id) return;
      const c = { ...rascunho.campos };
      if (c.valor !== undefined) { c.valor = lerValor(c.valor); if (!c.valor) { avisar('Confira o valor.', true); return; } }
      if (c.rtPct !== undefined) { c.rtPct = lerPct(c.rtPct); if (c.rtPct === null) { avisar('A porcentagem da RT vai de 0 a 100.', true); return; } }
      for (const k of ['venc', 'pagoEm']) if (c[k] === '') { avisar('Confira a data.', true); return; }
      const antes = rascunho;
      rascunho = null;
      if (!(await fazer('lanc.mudar', { id, ...c }, 'Salvo.'))) { rascunho = antes; desenhar(); }
    },
    lancPagar: (v) => pagar(v),
    engano: (v) => confirmar('Marquei por engano', 'Voltar este lançamento para "em aberto"? Se ele gerou comissão ainda não paga, ela sai da lista.', 'Voltar para em aberto', async () => !!(await fazer('lanc.desfazer', { id: v }, 'Desfeito.'))),
    excluirLanc: (v) => confirmar('Excluir lançamento', 'Excluir este lançamento, com as anotações e o anexo dele? Não dá para desfazer.', 'Excluir', async () => {
      const ok = !!(await fazer('lanc.excluir', { id: v }, 'Excluído.'));
      if (ok) { lanAberto = ''; rascunho = null; desenhar(); }
      return ok;
    }),
    tirarAnexo: (v) => confirmar('Tirar o anexo', 'O arquivo é apagado. Não dá para desfazer.', 'Tirar', async () => !!(await fazer('lanc.mudar', { id: v, anexo: '' }, 'Anexo tirado.'))),
    anotar: async (chave) => {
      const texto = nota;
      if (!texto.trim()) return;
      nota = '';
      if (!(await fazer('nota.criar', { chave, texto }))) { nota = texto; desenhar(); }
    },
    apagarNota: (v) => { const x = achar(lanAberto); if (x) confirmar('Apagar anotação', 'Apagar esta anotação? Não dá para desfazer.', 'Apagar', async () => !!(await fazer('nota.excluir', { chave: K.chaveDaNota(x), id: v }))); },
    abrirAnexo: (k) => { if (urls()[k]) t.abrirLink(urls()[k]); },
    novo: (v) => novo(v),
    conta: (v) => janelaConta(v),
    copiarPix: (v) => { const c = d().contas.find((x) => x.id === v); if (c) copiar(c.pix, 'Chave Pix copiada.'); },
    mensagem: (v) => mensagem(v),
    soPix: () => { const c = d().contas.find((x) => x.id === $('#janela form').conta.value); if (c) copiar(c.pix, 'Chave Pix copiada.'); },
    verFixos: () => { fixos = true; lanAberto = ''; desenhar(); },
    fecharFixos: () => { fixos = false; desenhar(); },
    novoFixo: () => janelaFixo(),
    valorFixo: (v) => {
      const f = d().fixos.find((x) => x.id === v); if (!f) return;
      janela('Mudar o valor', `<div class="campos"><div><label>${esc(f.desc)} (R$)</label><input name="valor" inputmode="decimal" value="${emTexto(K.valorDoFixo(f, '9999-12'))}"></div></div><p class="dim men">Vale do mês que vem em diante. O que já passou não muda.</p>`, 'Salvar', async (form) => (lerValor(form.valor.value) ? !!(await fazer('fixo.valor', { id: v, valor: lerValor(form.valor.value) }, 'Salvo.')) : erroNaJanela('Confira o valor.')));
    },
    encerrarFixo: (v) => confirmar('Encerrar fixo', 'Ele deixa de aparecer a partir do mês que vem. O que já passou continua.', 'Encerrar', async () => !!(await fazer('fixo.encerrar', { id: v }, 'Encerrado.'))),
    excluirFixo: (v) => confirmar('Excluir fixo', 'Ele some de todos os meses. Não dá para desfazer.', 'Excluir', async () => !!(await fazer('fixo.excluir', { id: v }, 'Excluído.'))),
    novoRe: () => novoReembolso(),
    reembolso: (v) => abrirReembolso(v),
    excluirRe: (v) => { const r = d().reembolsos.find((x) => x.id === v); if (r) confirmar('Excluir o reembolso', `Excluir ${r.tipo}, ${R(r.valor)}, de ${nomeDe(r.quem)}? Some também da lista da pessoa, com a notinha. Não dá para desfazer. Para a pessoa saber o motivo, use "${r.sit === 'ok' ? 'Não vou pagar' : 'Recusar'}".`, 'Excluir', async () => !!(await fazer('reembolso.excluir', { id: v }, 'Excluído.'))); },
    recusarRe: async (v) => {
      const motivo = $('#janela form').motivo.value.trim();
      if (!motivo) { erroNaJanela('Diga o motivo, para a pessoa saber.'); $('#janela form').motivo.focus(); return; }
      if (await fazer('reembolso.recusar', { id: v, motivo }, 'Recusado.')) fecharJanela();
    }
  };

  return {
    tela, filtrar, digitou, anexarNoAberto, acoes, paraConferir, tabelaRe, mensagem, campoConta, enviarDaJanela, ACEITA,
    anotacao: (v) => { nota = v; },
    // a Saúde da empresa abre um mês daqui (sem filtro, para aparecer tudo)
    // na Saúde: só quando há empréstimo, e o botão abre os Lançamentos já filtrados
    emprestimosNaSaude: () => (K.emprestimos(d(), hoje()).length ? quadroEmprestimos('<button class="peq" data-ac="saEmprestimos">Ver os lançamentos</button>') : ''),
    irEmprestimos: () => { mesLan = hoje().slice(0, 7); marcados.clear(); lanAberto = ''; fixos = verSem = verRts = false; filtro.q = filtro.tipo = filtro.sit = ''; filtro.cat = K.EMPRESTIMO; },
    irMes: (m) => { mesLan = m; marcados.clear(); lanAberto = ''; fixos = verSem = false; filtro.q = filtro.tipo = filtro.cat = filtro.sit = ''; },
    sair: () => { marcados.clear(); lanAberto = ''; fixos = false; verRts = verSem = false; rascunho = null; nota = ''; },
    // o sino leva a um lançamento que vence (abre o mês dele), à cobrança de uma parcela ou à lista de RT para conferir
    abrirLanc: (id, venc) => { mesLan = String(venc || hoje()).slice(0, 7); lanAberto = id; fixos = false; verRts = verSem = false; filtro.q = filtro.tipo = filtro.cat = filtro.sit = ''; },
    abrirRts: () => { verRts = true; verSem = false; lanAberto = ''; fixos = false; },
    // "Mandar mensagem" do sino: a mesma mensagem de cobrança da parcela (ou do lançamento a receber)
    cobrarDoAviso: (id, venc) => {
      mesLan = String(venc || hoje()).slice(0, 7);
      const x = achar(id); if (!x || x.tipo !== 'E' || x.pagoEm) return;
      const c = x.contrato ? d().contratos.find((y) => y.id === x.contrato) : null;
      mensagem(x.conta, c ? { parcela: `${x.np}/${c.parcelas.length}`, proj: c.proj, valor: x.valor, venc: x.venc } : { parcela: '', desc: x.desc.replace(/^RT /, ''), proj: x.proj, valor: x.valor, venc: x.venc });
    },
    pendente: () => !!rascunho || !!nota.trim()
  };
};
