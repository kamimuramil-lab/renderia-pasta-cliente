// A tela das PROPOSTAS (dentro do Financeiro): quadro por situação, a proposta aberta (é uma tarefa: dono, prazo, comentários),
// o painel por ano, o formulário público e, dentro do contrato, a ficha que o cliente preenche.
// Os dados vêm de /api/app/financeiro/propostas, separados dos do dinheiro. Cada botão manda UMA operação.
window.FinanceiroPropostas = function (t) {
  'use strict';
  const { K, $, esc, R, D, lerValor, emTexto, opcoes, janela, confirmar, erroNaJanela, fecharJanela, avisar, desenhar, mesNome } = t;

  const STATUS = { fazer: ['A fazer', '#e8857c'], analise: ['Em análise', '#e0a43a'], feita: ['Proposta feita', '#7ea6e8'], agendada: ['Reunião marcada', '#b79be8'], standby: ['Stand-by', '#8d939c'], fechou: ['Fechou', '#4cb782'], nao: ['Não fechou', '#6b7078'] };
  const ABERTAS = ['fazer', 'analise', 'feita', 'agendada'];
  const PROXIMO = { fazer: ['Montar o orçamento', 'ppComecar', 'Comecei o orçamento'], analise: ['Terminar o orçamento', 'ppPassar', 'Pronto: passar adiante'], feita: ['Marcar a apresentação', 'ppMarcar', 'Marcar a apresentação'], agendada: ['Apresentar e dizer se fechou', '', ''] };
  const TIPOS = ['Interiores', 'Arquitetura', 'Arquitetura + Interiores', 'Comercial', 'Consultoria', 'Render', 'Outro'];

  let P = null, erro = '', buscando = null, vista = 'lista', aberta = '', anoP = '', deQuando = '', irAte = '', fila = Promise.resolve();
  const abertos = new Set(); // grupos que a pessoa abriu ou fechou
  const rascunhos = new Map(); // o comentário sendo escrito em cada proposta
  const emVoo = new Set(), lidas = new Set();

  const proposta = (id) => (P ? P.propostas.find((p) => p.id === id) : null);
  const nomeAdmin = (id) => ((P.admins.find((a) => a.id === id) || {}).nome || '');
  const dia = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '');
  const m2t = (v) => (v ? String(v).replace('.', ',') + ' m²' : '');
  const link = (tipo, token) => `${window.location.origin}/${tipo}/${token}`;
  const rasc = (id) => { if (!rascunhos.has(id)) rascunhos.set(id, { texto: '', itens: [], anexos: [] }); return rascunhos.get(id); };
  const temRascunho = () => [...rascunhos.values()].some((r) => r.texto.trim() || r.itens.some((i) => i.trim()) || r.anexos.length);

  // ---------------------------------------------------------------- servidor
  async function pedir(metodo, corpo) {
    const r = await fetch('/api/app/financeiro/propostas', { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, cache: 'no-store' });
    let j = {};
    try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) { const falha = new Error(j.erro || 'Não consegui falar com o servidor.'); falha.status = r.status; throw falha; }
    return j;
  }
  function carregar() {
    if (buscando) return buscando;
    buscando = pedir('GET').then((j) => {
      P = j; erro = '';
      if (irAte) { const id = irAte; irAte = ''; if (proposta(id)) { aberta = id; marcarLida(id); } }
      desenhar();
    }, (e) => {
      if (e.status === 401 || e.status === 403) { sair(); t.travada(e.message); return; }
      erro = e.status === 404 ? 'O servidor ainda precisa ser atualizado para as Propostas.' : e.message || 'Sem conexão.';
      if (!e.status) erro = 'Sem conexão. As Propostas precisam de internet.';
      desenhar();
    }).finally(() => { buscando = null; });
    return buscando;
  }
  // em fila e sem o mesmo pedido duas vezes, como no resto do Financeiro
  function fazer(op, d, dito) {
    const marca = op + JSON.stringify(d);
    if (emVoo.has(marca)) return Promise.resolve(null);
    emVoo.add(marca);
    const vez = fila.then(async () => {
      try {
        const j = await pedir('POST', { op, dados: d });
        P = j; erro = '';
        desenhar();
        if (dito) avisar(dito);
        return j;
      } catch (e) {
        if (e.status === 401 || e.status === 403) { sair(); t.travada(e.message); return null; }
        avisar(e.status ? e.message : 'Sem conexão: nada foi salvo. Tente de novo.', true);
        if (e.status) await carregar();
        return null;
      } finally { emVoo.delete(marca); }
    });
    fila = vez.catch(() => {});
    return vez;
  }
  let marcandoAgenda = false;
  async function naAgenda(id) {
    if (marcandoAgenda) return;
    marcandoAgenda = true;
    gravarPendente();
    await fila;
    try {
      const r = await fetch('/api/app/financeiro/propostas/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) avisar(j.erro || 'Não consegui lançar na agenda.', true); else { P = j; desenhar(); avisar('Está na agenda do escritório.'); }
    } catch (e) { avisar('Sem conexão: não foi para a agenda.', true); }
    marcandoAgenda = false;
  }
  function marcarLida(id) {
    if (!P || lidas.has(id) || !P.avisos.some((a) => a.pid === id || a.ct === id)) return;
    lidas.add(id);
    fazer('prop.lida', proposta(id) ? { id } : { contrato: id }).then(() => lidas.delete(id));
  }
  function sair() { P = null; aberta = ''; erro = ''; irAte = ''; $('#gaveta').innerHTML = ''; }

  function copiar(texto, dito) {
    const antigo = () => {
      const a = document.createElement('textarea'); a.value = texto; a.style.cssText = 'position:fixed;opacity:0';
      document.body.append(a); a.select();
      const ok = document.execCommand('copy');
      a.remove();
      avisar(ok ? dito : 'Não consegui copiar. Selecione o texto e copie.', !ok);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(texto).then(() => avisar(dito), antigo); else antigo();
  }

  // ---------------------------------------------------------------- lista
  const seloPrazo = (p) => {
    if (p.reuniao && p.status === 'agendada') return `<span class="selo">${dia(p.reuniao.slice(0, 10))} ${p.reuniao.slice(11)}</span>`;
    if (ABERTAS.includes(p.status) && p.prazo) return `<span class="selo ${p.prazo < P.hoje ? 'ruim' : ''}">${p.prazo < P.hoje ? 'era para' : 'até'} ${dia(p.prazo)}</span>`;
    return `<span class="dim men">chegou ${dia(p.chegou)}</span>`;
  };
  function linhaDaLista(p) {
    const nova = P.avisos.some((a) => a.pid === p.id);
    return `<tr class="clica" data-ac="ppAbrir" data-v="${esc(p.id)}"><td style="width:30%"><button class="lk" data-ac="ppAbrir" data-v="${esc(p.id)}">${esc(p.nome)}</button>${p.proj ? ` <span class="dim">${esc(p.proj)}</span>` : ''}${nova ? ' <span class="selo novo">novo</span>' : ''}${p.comentarios.length ? ` <span class="dim men" title="Comentários">${p.comentarios.length} coment.</span>` : ''}</td><td style="width:19%">${esc(p.tipo)}</td><td style="width:8%" class="n">${m2t(p.m2)}</td><td style="width:13%">${ABERTAS.includes(p.status) || p.status === 'standby' ? esc(nomeAdmin(p.quem)) : ''}</td><td style="width:16%">${seloPrazo(p)}</td><td class="d n">${p.valor ? R(p.valor) : ''}</td></tr>`;
  }
  function tela() {
    if (!P) {
      if (!erro) { carregar(); return '<p class="dim">Carregando as propostas...</p>'; }
      return `<div class="caixa vazio"><p>${esc(erro)}</p><p style="margin-top:12px"><button data-ac="ppDeNovo">Tentar de novo</button></p></div>`;
    }
    const troca = `<div class="lin linkab"><button class="${vista === 'lista' ? 'pri' : ''}" data-ac="ppVista" data-v="lista">Lista</button><button class="${vista === 'painel' ? 'pri' : ''}" data-ac="ppVista" data-v="painel">Painel por ano</button></div>`;
    if (vista === 'painel') return troca + painel();
    const ordem = Object.keys(STATUS);
    // o filtro é pelo dia em que a proposta chegou: um ano ("2026") ou um mês ("2026-11")
    const datas = P.propostas.map((p) => p.chegou), noPeriodo = P.propostas.filter((p) => p.chegou.startsWith(deQuando));
    const [fAno, fMes] = [deQuando.slice(0, 4), deQuando.slice(5, 7)];
    const anosQueTem = [...new Set([...datas.map((x) => x.slice(0, 4)), ...(fAno ? [fAno] : [])])].sort().reverse();
    const filtroData = datas.length ? `<div class="lin filtro-data"><label>Chegou em <select data-pp-quando="ano" aria-label="Ano em que chegou">${opcoes([['', 'todos os anos'], ...anosQueTem.map((a) => [a, a])], fAno)}</select></label><select data-pp-quando="mes" aria-label="Mês em que chegou"${fAno ? '' : ' disabled'}>${opcoes([['', 'o ano todo'], ...MESES.map((m, i) => [String(i + 1).padStart(2, '0'), m])], fMes)}</select><span class="dim men">${noPeriodo.length} ${noPeriodo.length === 1 ? 'proposta' : 'propostas'}</span></div>` : '';
    const grupos = ordem.map((k) => {
      const l = noPeriodo.filter((p) => p.status === k).sort((a, b) => b.chegou.localeCompare(a.chegou));
      if (!l.length) return '';
      const recolhido = ['nao', 'fechou'].includes(k) !== abertos.has(k);
      return `<button class="grupo botao-grupo" data-ac="ppGrupo" data-v="${k}" aria-expanded="${!recolhido}"><i style="background:${STATUS[k][1]}"></i>${STATUS[k][0]} <span class="dim">${l.length} ${recolhido ? '▸' : '▾'}</span></button>${recolhido ? '' : `<table class="tab"><tbody>${l.map(linhaDaLista).join('')}</tbody></table>`}`;
    }).join('');
    const f = P.formulario;
    return `${troca}<div class="cab"><div class="lin"><button class="pri" data-ac="ppNova">+ Nova proposta</button><button data-ac="ppCopiarLink"${f.ligado ? '' : ' disabled'}>Copiar o link do formulário</button><button data-ac="ppVerForm"${f.ligado ? '' : ' disabled'}>Ver o formulário</button><button data-ac="ppAjustarForm">Ajustar o formulário</button></div><span class="dim men">${f.ligado ? 'O link é sempre o mesmo: pode ficar no Instagram e no site.' : 'O formulário está desligado: quem abrir o link não consegue enviar.'}</span></div>
      ${filtroData}${grupos ? `<div class="caixa rola">${grupos}</div>` : datas.length ? '<div class="caixa vazio">Nenhuma proposta chegou nesse período.</div>' : '<div class="caixa vazio">Nenhuma proposta ainda. Mande o link do formulário para um cliente, ou use "+ Nova proposta".</div>'}`;
  }

  // ---------------------------------------------------------------- proposta aberta
  const contratoDa = (p) => (p.contrato && t.E() ? t.E().dados.contratos.find((c) => c.id === p.contrato) : null);
  const anexoHtml = (a) => `<button class="peq" type="button" data-ac="ppAnexo" data-v="${esc(a.k)}">${esc(a.nome)}</button>`;
  function comentarios(p) {
    const r = rasc(p.id), lista = p.comentarios.slice().reverse();
    const comArroba = (frase) => esc(frase).replace(/@([\p{L}]+)/gu, '<b>@$1</b>');
    const quando = (em) => new Date(em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    return `<section><h2>Comentários</h2><textarea rows="3" data-pp-texto placeholder="Escreva um comentário. Use @ para avisar outro admin." aria-label="Comentário">${esc(r.texto)}</textarea>
      <div class="lin sug">${P.admins.filter((a) => a.id !== P.eu).map((a) => `<button class="peq" type="button" data-ac="ppArroba" data-v="${esc(a.nome.split(' ')[0])}">@${esc(a.nome.split(' ')[0])}</button>`).join('')}</div>
      ${r.itens.map((x, i) => `<div class="marcar"><input type="checkbox" disabled><input data-pp-item="${i}" value="${esc(x)}" placeholder="Item da lista" aria-label="Item ${i + 1} da lista"></div>`).join('')}
      ${r.anexos.length ? `<div class="lin" style="margin-top:8px">${r.anexos.map((a, i) => `<span class="selo">${esc(a.nome)} <button type="button" class="lk" data-ac="ppTirarAnexo" data-v="${i}" aria-label="Tirar ${esc(a.nome)}">×</button></span>`).join('')}</div>` : ''}
      <div class="lin" style="margin-top:8px"><label class="arquivo">Foto ou arquivo<input type="file" multiple data-pp-arquivo accept="image/jpeg,image/png,image/webp,application/pdf"></label><button type="button" class="peq" data-ac="ppItem">Check-list</button><button type="button" class="peq pri" style="margin-left:auto" data-ac="ppComentar">Salvar</button></div>
      ${lista.map((c) => `<article class="com"><header><b>${esc(c.n)}</b><span class="dim men">${quando(c.em)}</span>${c.p === P.eu ? `<button type="button" class="peq" data-ac="ppTirarCom" data-v="${esc(c.id)}" aria-label="Excluir o comentário">×</button>` : ''}</header>${c.texto ? `<p>${comArroba(c.texto)}</p>` : ''}${c.itens.map((x, i) => `<label class="marcar"><input type="checkbox" data-pp-feito="${esc(c.id)}" data-i="${i}"${x.feito ? ' checked' : ''}> <span class="${x.feito ? 'feito' : ''}">${esc(x.t)}</span></label>`).join('')}${(c.anexos || []).length ? `<div class="lin" style="margin-top:8px">${c.anexos.map(anexoHtml).join('')}</div>` : ''}</article>`).join('')}</section>`;
  }
  function gaveta(p) {
    const ct = contratoDa(p), px = PROXIMO[p.status], solto = !ct && !['agendada', 'nao'].includes(p.status);
    const fecharOuNao = `<button class="pri" data-ac="ppFechou">Fechou</button><button data-ac="ppNaoFechou">Não fechou</button>`;
    const campo = (rotulo, nome, valor, extra = '') => `<div${extra.includes('data-tudo') ? ' class="tudo"' : ''}><label>${rotulo}</label><input data-pp="${nome}" value="${esc(valor)}" ${extra}></div>`;
    const dados = [['Serviço', [p.tipo, m2t(p.m2)].filter(Boolean).join(', ')], ['Contato', [p.fone, p.email].filter(Boolean).join(' · ')], ['Obra', p.end], ['Investimento', p.invest], ['Conheceu por', p.como], ['Profissão', p.prof], ['Aniversário', D(p.niver)], ['Chegou em', D(p.chegou) + (p.origem === 'formulario' ? ', pelo formulário' : '')]].filter((x) => x[1]);
    return `<div class="gfundo" data-ac="ppFechar"></div><aside class="gaveta" role="dialog" aria-label="Proposta de ${esc(p.nome)}"><div class="cab"><h1>${esc(p.nome)}</h1><button data-ac="ppFechar" aria-label="Fechar">×</button></div>
      ${ct ? `<div class="proximo"><b>Fechou e já virou contrato (${esc(ct.proj)})</b><button class="pri" data-ac="ppContrato" data-v="${esc(ct.id)}">Abrir o contrato</button></div>` : px ? `<div class="proximo"><span><span class="dim men">Próximo passo</span><br><b>${px[0]}</b></span>${px[1] ? `<button class="pri" data-ac="${px[1]}">${px[2]}</button>` : `<span class="lin">${fecharOuNao}</span>`}</div>` : ''}
      <div class="campos"><div><label>Com quem está</label><select data-pp="quem">${opcoes([...(P.admins.some((a) => a.id === p.quem) ? [] : [[p.quem, 'ninguém']]), ...P.admins.map((a) => [a.id, a.nome])], p.quem)}</select></div><div><label>Situação</label><select data-pp="status">${opcoes(Object.entries(STATUS).map(([k, v]) => [k, v[0]]), p.status)}</select></div>
        ${campo('Fazer até', 'prazo', p.prazo, 'type="date"')}${campo('Nome ou código do projeto', 'proj', p.proj, 'maxlength="80" placeholder="Ex.: CASA 01"')}${campo('Valor da proposta (R$)', 'valor', p.valor ? emTexto(p.valor) : '', 'inputmode="decimal" placeholder="0,00"')}${campo('Apresentação', 'reuniao', p.reuniao, 'type="datetime-local"')}${campo('Link da apresentação', 'link', p.link, 'data-tudo maxlength="500" placeholder="https://..."')}</div>
      <div class="lin" style="margin-bottom:14px">${!p.reuniao ? '' : p.agenda && p.agenda.quando === p.reuniao ? '<button class="peq" data-ac="ppVerAgenda">Na agenda: abrir</button>' : `<button class="peq" data-ac="ppAgenda">${p.agenda ? 'Atualizar na agenda' : 'Lançar na agenda'}</button>`}${p.link ? '<button class="peq" data-ac="ppAbrirLink">Abrir a apresentação</button>' : ''}${solto ? fecharOuNao.replace('class="pri"', '') : ''}</div>
      ${comentarios(p)}
      <section><div class="cab"><h2>${p.origem === 'formulario' ? 'O que o cliente escreveu' : 'Dados da proposta'}</h2><button class="peq" data-ac="ppCorrigir">Corrigir</button></div><div class="dados">${dados.map(([a, b]) => `<span>${a}</span><span>${esc(b)}</span>`).join('')}</div>
      ${p.quer ? `<label>Como podemos ajudar</label><div class="cita">${esc(p.quer)}</div>` : ''}${p.porque ? `<label>Por que nos escolheu</label><div class="cita">${esc(p.porque)}</div>` : ''}${p.obs ? `<label>Motivo de não fechar</label><div class="cita">${esc(p.obs)}</div>` : ''}
      ${(p.anexos || []).length ? `<label>Arquivos que o cliente mandou</label><div class="lin">${p.anexos.map(anexoHtml).join('')}</div>` : ''}</section>
      <button class="peq" data-ac="ppExcluir">Excluir esta proposta</button></aside>`;
  }
  // a gaveta fica fora da tela: redesenha sem perder a rolagem, o cursor nem o que foi digitado
  function desenharGaveta(mostrar) {
    const g = $('#gaveta'), p = mostrar ? proposta(aberta) : null;
    if (!p) { g.innerHTML = ''; return; }
    const antes = g.querySelector('.gaveta'), mesma = antes && antes.dataset.id === p.id;
    const rolo = mesma ? antes.scrollTop : 0, el = mesma && g.contains(document.activeElement) ? document.activeElement : null;
    const foco = el ? ['data-pp', 'data-pp-item', 'data-pp-texto', 'data-pp-feito', 'data-i'].filter((a) => el.hasAttribute(a)).map((a) => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join('') : '';
    const digitado = el && el.dataset.pp && el.tagName === 'INPUT' && el.value !== el.defaultValue ? el.value : null;
    const pos = el && el.tagName === 'TEXTAREA' ? el.selectionStart : null;
    g.innerHTML = gaveta(p);
    const nova = g.querySelector('.gaveta');
    nova.dataset.id = p.id;
    nova.scrollTop = rolo;
    const volta = foco && nova.querySelector(foco);
    if (!volta) return;
    if (digitado !== null) volta.value = digitado;
    volta.focus({ preventScroll: true });
    if (pos !== null) volta.setSelectionRange(pos, pos);
  }

  // ---------------------------------------------------------------- janelas
  const campoJ = (rotulo, nome, valor, extra = '', tudo = false) => `<div${tudo ? ' class="tudo"' : ''}><label>${rotulo}</label><input name="${nome}" value="${esc(valor || '')}" ${extra}></div>`;
  const listaJ = (rotulo, nome, lista, valor) => `<div><label>${rotulo}</label><select name="${nome}">${opcoes(lista, valor)}</select></div>`;
  const campos = (f) => Object.fromEntries([...f.querySelectorAll('[name]')].map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value.trim()]));

  const FONE = 'maxlength="40" data-mascara="fone" inputmode="tel" placeholder="(11) 90000-0000"';
  function janelaPedido(p) {
    const tipos = [...new Set([...P.formulario.tipos, ...TIPOS, ...(p && p.tipo ? [p.tipo] : [])])];
    janela(p ? 'Corrigir os dados da proposta' : 'Nova proposta', `${p ? '' : '<p class="dim">Para quem ligou ou mandou mensagem, sem usar o link. Só o nome é obrigatório.</p>'}<div class="campos">${campoJ('Nome do cliente', 'nome', p && p.nome, 'maxlength="120"')}${campoJ('Nome ou código do projeto', 'proj', p && p.proj, 'maxlength="80" placeholder="Ex.: CASA 01"')}${campoJ('Telefone', 'fone', p && p.fone, FONE)}${campoJ('E-mail', 'email', p && p.email, 'maxlength="120"')}${listaJ('Tipo de serviço', 'tipo', [['', 'escolher'], ...tipos.map((x) => [x, x])], (p && p.tipo) || '')}${campoJ('Tamanho em m²', 'm2', p && p.m2 ? String(p.m2).replace('.', ',') : '', 'inputmode="decimal"')}${listaJ('Como nos conheceu', 'como', [['', 'não sei'], ...[...new Set([...P.formulario.como, ...(p && p.como ? [p.como] : [])])].map((x) => [x, x])], (p && p.como) || '')}${campoJ('Chegou em', 'chegou', p ? p.chegou : P.hoje, 'type="date"')}${campoJ('Profissão', 'prof', p && p.prof, 'maxlength="120"')}${campoJ('Aniversário', 'niver', p && p.niver, 'type="date"')}${campoJ('Quanto pretende investir na obra', 'invest', p && p.invest, 'maxlength="200"')}${p ? '' : campoJ('Valor da proposta, se já souber (R$)', 'valor', '', 'inputmode="decimal"') + listaJ('Com quem fica', 'quem', P.admins.map((a) => [a.id, a.nome]), P.formulario.quem || P.eu) + campoJ('Fazer até', 'prazo', '', 'type="date"')}${campoJ('Endereço da obra', 'end', p && p.end, 'maxlength="200"', true)}<div class="tudo"><label>O que a pessoa precisa</label><textarea name="quer" rows="2" maxlength="3000">${esc((p && p.quer) || '')}</textarea></div><div class="tudo"><label>Por que nos escolheu</label><textarea name="porque" rows="2" maxlength="3000">${esc((p && p.porque) || '')}</textarea></div></div>`, 'Salvar', async (f) => {
      const d = campos(f);
      if (!d.nome) return erroNaJanela('Diga o nome do cliente.');
      if (!p) { const v = d.valor; d.valor = v ? lerValor(v) : 0; if (v && !d.valor) return erroNaJanela('Confira o valor.'); }
      const r = await fazer(p ? 'prop.mudar' : 'prop.nova', p ? { id: p.id, ...d } : d, 'Salvo.');
      if (r && !p) { aberta = r.proposta; desenhar(); }
      return !!r;
    });
  }
  function janelaPassar(p) {
    const outros = P.admins.filter((a) => a.id !== P.eu), lista = outros.length ? outros : P.admins;
    const recado = (id) => `@${nomeAdmin(id).split(' ')[0]} orçamento pronto, pode marcar a apresentação.`;
    janela(`${p.nome}: orçamento pronto`, `<div class="campos">${listaJ('Passar para', 'quem', lista.map((a) => [a.id, a.nome]), lista[0].id)}${campoJ('Valor da proposta (R$)', 'valor', p.valor ? emTexto(p.valor) : '', 'inputmode="decimal"')}${campoJ('Link da apresentação', 'link', p.link, 'maxlength="500" placeholder="https://..."', true)}<div class="tudo"><label>Recado</label><textarea name="recado" rows="3">${esc(recado(lista[0].id))}</textarea></div></div><p class="dim men">A proposta passa para essa pessoa, aparece em Minhas tarefas e o sino avisa.</p>`, 'Passar', async (f) => {
      const d = campos(f);
      if (!lerValor(d.valor)) return erroNaJanela('Diga o valor da proposta.');
      return !!(await fazer('prop.passar', { id: p.id, quem: d.quem, valor: lerValor(d.valor), link: d.link, recado: d.recado }, 'Passada adiante.'));
    });
    const f = $('#janela form');
    let ultimo = recado(lista[0].id);
    f.quem.addEventListener('change', () => { if (f.recado.value === ultimo) { ultimo = recado(f.quem.value); f.recado.value = ultimo; } });
  }
  function janelaMarcar(p) {
    janela(`Apresentação para ${p.nome}`, `<div class="campos">${campoJ('Dia', 'dia', p.reuniao.slice(0, 10), 'type="date"')}${campoJ('Hora', 'hora', p.reuniao.slice(11) || '15:00', 'type="time"')}</div>`, 'Marcar', async (f) => {
      if (!f.dia.value || !f.hora.value) return erroNaJanela('Escolha o dia e a hora.');
      return !!(await fazer('prop.mudar', { id: p.id, reuniao: `${f.dia.value}T${f.hora.value}`, status: 'agendada' }, 'Apresentação marcada.'));
    });
  }
  function janelaNaoFechou(p) {
    janela(`${p.nome} não fechou`, `<div class="campos">${campoJ('Motivo (se quiser)', 'obs', p.obs, 'maxlength="300" placeholder="valor, prazo, adiou..."', true)}</div><p class="dim men">Sai da frente, mas fica guardada em "Não fechou".</p>`, 'Guardar em Não fechou', async (f) => {
      const r = await fazer('prop.mudar', { id: p.id, status: 'nao', obs: f.obs.value.trim() }, 'Guardada em Não fechou.');
      if (r) { aberta = ''; desenhar(); }
      return !!r;
    });
  }
  function janelaFechou(p) {
    const E = t.E(), regras = E.dados.regras;
    if (!regras.length) { avisar('Primeiro diga as regras de comissão, em Ajustes.', true); return; }
    const time = E.pessoas.filter((x) => x.ativo && t.ficha(x.id).noTime).map((x) => x.id);
    const gente = E.pessoas.filter((x) => x.ativo && !K.saiuAte(E.dados, x.id, E.hoje));
    const temTime = regras.some((r) => r.modo === 'time');
    janela(`${p.nome} fechou`, `<div class="campos">${campoJ('Código do projeto', 'proj', p.proj, 'maxlength="80" placeholder="Ex.: CASA 01"')}${campoJ('Cliente', 'cliente', p.nome, 'maxlength="120"')}${t.campoTipo('tipo', p.tipo)}${campoJ('Valor do contrato (R$)', 'valor', p.valor ? emTexto(p.valor) : '', 'inputmode="decimal"')}${campoJ('Parcelas', 'parcelas', '1', 'type="number" min="1" max="120"')}${campoJ('1ª parcela vence em', 'primeiro', E.hoje, 'type="date"')}${campoJ('Entrada diferente (opcional)', 'entrada', '', 'inputmode="decimal"')}${campoJ('Tamanho em m²', 'm2', p.m2 ? String(p.m2).replace('.', ',') : '', 'inputmode="decimal"')}${campoJ('Acompanhamento de obra (se tiver)', 'acomp', '', 'inputmode="decimal"')}${campoJ('Fechou em', 'fechouEm', E.hoje, `type="date" max="${esc(E.hoje)}"`)}
      ${regras.filter((r) => r.modo === 'pessoa').map((r) => `<div><label>${esc(r.nome)} (${t.pc(r.pct)})</label><select data-regra="${esc(r.id)}">${opcoes([['', 'definir depois'], ...gente.map((g) => [g.id, g.nome])], '')}</select></div>`).join('')}
      ${temTime ? `<div class="tudo"><label>Quem divide a parte da equipe</label><div class="lin">${gente.map((g) => `<label class="marcar"><input type="checkbox" data-time="${esc(g.id)}"${time.includes(g.id) ? ' checked' : ''}> ${esc(g.nome)}</label>`).join('')}</div></div>` : ''}</div>`, 'Criar o contrato', async (f) => {
      const quem = {};
      f.querySelectorAll('[data-regra]').forEach((s) => { if (s.value) quem[s.dataset.regra] = s.value; });
      const contrato = { proj: f.proj.value.trim(), cliente: f.cliente.value.trim(), tipo: f.tipo.value.trim(), valor: lerValor(f.valor.value), parcelas: Number(f.parcelas.value), primeiro: f.primeiro.value, entrada: lerValor(f.entrada.value) || 0, quem, time: [...f.querySelectorAll('[data-time]:checked')].map((x) => x.dataset.time) };
      if (!contrato.proj) return erroNaJanela('Dê um código ao projeto.');
      if (!contrato.valor) return erroNaJanela('Confira o valor do contrato.');
      if (!contrato.primeiro) return erroNaJanela('Escolha o dia da 1ª parcela.');
      if (E.dados.contratos.some((c) => c.proj.toLowerCase() === contrato.proj.toLowerCase())) return erroNaJanela('Já existe um contrato com esse código.');
      const r = await fazer('prop.fechar', { id: p.id, contrato, m2: f.m2.value, acomp: lerValor(f.acomp.value) || 0, fechouEm: f.fechouEm.value });
      if (!r) return false;
      await t.recarregar();
      aberta = '';
      t.irContrato(r.contrato);
      avisar('Contrato criado. Agora mande ao cliente o link da ficha.');
      return true;
    });
  }
  function janelaFormulario() {
    const f = P.formulario, C = window.Conferir;
    const linhas = [...C.PEDIDO, C.ARQUIVOS].map((c) => {
      const s = C.situacaoDoCampo(c, f.campos);
      return `<tr><td><label for="fc-${c.n}">${esc(c.t)}</label></td><td>${c.n === 'nome' ? '<span class="dim">sempre obrigatório</span>' : `<select id="fc-${c.n}" data-campo-form="${c.n}">${opcoes([['ob', 'aparece e é obrigatório'], ['sim', 'aparece, responde se quiser'], ['nao', 'não aparece']], s)}</select>`}</td></tr>`;
    }).join('');
    janela('Ajustar o formulário', `<h3>O que o cliente preenche</h3><table class="tab campos-form"><tbody>${linhas}</tbody></table><h3>Textos e opções</h3><div class="campos">${campoJ('Nome do escritório (aparece no topo)', 'escritorio', f.escritorio, 'maxlength="80"', true)}<div class="tudo"><label>Frase de boas-vindas</label><textarea name="texto" rows="2" maxlength="600">${esc(f.texto)}</textarea></div><div><label>Tipos de serviço (um por linha)</label><textarea name="tipos" rows="7">${esc(f.tipos.join('\n'))}</textarea></div><div><label>Como nos conheceu (um por linha)</label><textarea name="como" rows="7">${esc(f.como.join('\n'))}</textarea></div>${listaJ('Pedidos novos ficam com', 'quem', [['', 'o primeiro admin'], ...P.admins.map((a) => [a.id, a.nome])], f.quem)}</div><label class="marcar"><input type="checkbox" name="ligado"${f.ligado ? ' checked' : ''}> Formulário ligado (aceita pedidos)</label><p style="margin-top:12px"><button type="button" class="peq" data-ac="ppNovoLink">Trocar o link</button> <span class="dim men">O link antigo para de funcionar.</span></p>`, 'Salvar', async (form) => {
      const d = campos(form);
      const linhas = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
      return !!(await fazer('form.salvar', { campos: Object.fromEntries([...form.querySelectorAll('[data-campo-form]')].map((s) => [s.dataset.campoForm, s.value])), escritorio: d.escritorio, texto: d.texto, tipos: linhas(d.tipos), como: linhas(d.como), quem: d.quem, ligado: d.ligado }, 'Formulário salvo.'));
    });
  }

  // ---------------------------------------------------------------- a ficha, dentro do contrato
  function caixaDoCliente(c) {
    if (!P) {
      if (!erro) carregar();
      return `<div class="caixa"><h2>Cliente</h2><p class="dim">${esc(erro || 'Carregando...')}</p></div>`;
    }
    marcarLida(c.id);
    const f = P.fichas[c.id];
    if (!f) return `<div class="caixa"><h2>Cliente</h2><p class="dim" style="margin-bottom:10px">Gere um link só deste cliente para ele preencher nome, CPF, RG, endereço e mandar a foto do documento.</p><button class="pri" data-ac="ppFichaAbrir" data-v="${esc(c.id)}">Gerar o link da ficha</button></div>`;
    const vale = f.aberta && P.hoje <= f.ate;
    const pessoaHtml = (g) => {
      const linhas = [['CPF e RG', [g.cpf, g.rg].filter(Boolean).join(' · ')], ['CNPJ', g.cnpj], ['Nascimento', D(g.nasc)], ['Contato', [g.fone, g.email].filter(Boolean).join(' · ')], ['Endereço', g.end + (g.cep ? ', CEP ' + g.cep : '')], ['Obra', g.obra], ['Restrição alimentar', g.alim]].filter((x) => x[1]);
      return `<div class="ficha-pessoa"><div class="cab" style="margin:0"><span><b>${esc(g.nome)}</b> <span class="dim men">${esc(g.papel)}</span></span><span class="lin"><button class="peq" data-ac="ppPessoa" data-v="${esc(c.id)}|${esc(g.id)}">Corrigir</button><button class="peq" data-ac="ppApagarPessoa" data-v="${esc(c.id)}|${esc(g.id)}">Apagar</button></span></div>${g.semSigilo ? '<p class="erro">Não consegui abrir os documentos guardados desta pessoa.</p>' : ''}<div class="dados">${linhas.map(([a, b]) => `<span>${a}</span><span>${esc(b)}</span>`).join('')}</div>${(g.docs || []).length ? `<div class="lin">${g.docs.map(anexoHtml).join('')}</div>` : ''}</div>`;
    };
    return `<div class="caixa"><div class="cab"><h2>Cliente</h2><span class="selo ${vale ? 'ok' : ''}">${vale ? `link aberto até ${dia(f.ate)}` : 'link fechado'}</span></div>
      <div class="lin" style="margin-bottom:12px">${vale ? `<button class="peq pri" data-ac="ppFichaCopiar" data-v="${esc(c.id)}">Copiar o link</button><button class="peq" data-ac="ppFichaVer" data-v="${esc(c.id)}">Ver a ficha</button><button class="peq" data-ac="ppFichaEncerrar" data-v="${esc(c.id)}">Encerrar o link</button>` : `<button class="peq pri" data-ac="ppFichaAbrir" data-v="${esc(c.id)}">Reabrir por 30 dias</button>`}<button class="peq" data-ac="ppFichaTrocar" data-v="${esc(c.id)}">Trocar o link</button></div>
      ${f.pessoas.length ? f.pessoas.map(pessoaHtml).join('') : '<p class="dim">A ficha ainda não chegou.</p>'}</div>`;
  }
  function janelaPessoa(contrato, id) {
    const g = P.fichas[contrato].pessoas.find((x) => x.id === id);
    if (!g) return;
    janela(`Corrigir ${g.nome}`, `<div class="campos">${listaJ('Cadastro de', 'papel', ['Cliente em contrato', 'Cônjuge', 'Filho(a)'].map((x) => [x, x]), g.papel)}${campoJ('Nome completo', 'nome', g.nome, 'maxlength="120"')}${campoJ('CPF', 'cpf', g.cpf, 'maxlength="14" data-mascara="cpf"')}${campoJ('RG', 'rg', g.rg, 'maxlength="25"')}${campoJ('CNPJ, se for empresa', 'cnpj', g.cnpj, 'maxlength="18" data-mascara="cnpj"')}${campoJ('Nascimento', 'nasc', g.nasc, 'type="date"')}${campoJ('Telefone', 'fone', g.fone, FONE)}${campoJ('E-mail', 'email', g.email, 'maxlength="120"')}${campoJ('CEP', 'cep', g.cep, 'maxlength="9" data-mascara="cep"')}${campoJ('Restrição alimentar', 'alim', g.alim, 'maxlength="200"')}${campoJ('Endereço residencial', 'end', g.end, 'maxlength="200"', true)}${campoJ('Endereço da obra', 'obra', g.obra, 'maxlength="200"', true)}</div>`, 'Salvar', async (f) => !!(await fazer('ficha.corrigir', { contrato, pessoa: id, ...campos(f) }, 'Cadastro corrigido.')));
  }

  // ---------------------------------------------------------------- painel por ano
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const { M3, N, R0, mil, colunas, linhas, barras, emNumeros } = window.FinanceiroGraficos;

  function painel() {
    const todos = P.propostas.filter((p) => p.status === 'fechou' && p.fechouEm);
    if (!todos.length) return '<div class="caixa vazio">O painel começa quando a primeira proposta for marcada como "Fechou".</div>';
    const ano = (d) => d.slice(0, 4);
    const anos = [...new Set(todos.map((x) => ano(x.fechouEm)))].sort();
    if (!anoP || (anoP !== 'todos' && !anos.includes(anoP))) anoP = anos[anos.length - 1];
    const doAno = (a) => todos.filter((x) => a === 'todos' || ano(x.fechouEm) === a);
    // "pedidos que fecharam" = fechados / (fechados + os que não fecharam naquele ano)
    const naoFecharam = (a) => P.propostas.filter((p) => p.status === 'nao' && (a === 'todos' || ano(p.mudou) === a)).length;
    const conta = (a) => {
      const q = doAno(a), cm = q.filter((x) => x.m2), nao = naoFecharam(a);
      const soma = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0);
      const metragem = soma(cm, (x) => x.m2), valor = soma(q, (x) => x.valor);
      return { n: q.length, m2: metragem, valor, acomp: soma(q, (x) => x.acomp), medio: q.length ? Math.round(valor / q.length) : 0, porM2: metragem ? Math.round(soma(cm, (x) => x.valor) / metragem) : 0, resp: q.length + nao, taxa: q.length + nao ? q.length / (q.length + nao) * 100 : 0 };
    };
    const l = doAno(anoP).sort((a, b) => b.fechouEm.localeCompare(a.fechouEm));
    const c = conta(anoP), ant = anos.includes(String(Number(anoP) - 1)) ? String(Number(anoP) - 1) : '', a = ant ? conta(ant) : null;
    const foco = anoP === 'todos' ? anos[anos.length - 1] : anoP, antes = anos.includes(String(Number(foco) - 1)) ? String(Number(foco) - 1) : '';
    const hojeA = ano(P.hoje), mHoje = Number(P.hoje.slice(5, 7)) - 1;
    const num = (titulo, v, d, f) => `<div class="num"><span>${titulo}</span><b>${v}</b><span>${[d, a ? `em ${ant}: ${f(a)}` : ''].filter(Boolean).join('<br>')}</span></div>`;
    const somando = (y) => { let s = 0; const q = doAno(y); return M3.map((_, i) => { s += q.filter((x) => Number(x.fechouEm.slice(5, 7)) === i + 1).length; return y === hojeA && i > mHoje ? null : s; }); };
    const series = [foco, antes, ...anos.filter((y) => y !== foco && y !== antes).reverse()].filter(Boolean).map((y) => ({ nome: y, cor: y === foco ? 'var(--g1)' : y === antes ? 'var(--g2)' : 'var(--eixo)', fraca: y !== foco && y !== antes, v: somando(y) }));
    const acumulado = { rot: M3, tit: MESES.map((m) => 'até ' + m), series, fmt: N, tick: N, inteiro: true, leg: [...series.filter((s) => !s.fraca).map((s) => ({ nome: s.nome, cor: s.cor, l: 1 })), ...(series.some((s) => s.fraca) ? [{ nome: 'outros anos', cor: 'var(--eixo)', l: 1 }] : [])] };
    const porAno = { rot: anos, tit: anos, series: [{ nome: 'contratos', cor: 'var(--g1)', corDe: (v, i) => (anoP === 'todos' || anos[i] === anoP ? 'var(--g1)' : 'color-mix(in srgb,var(--g1) 45%,var(--el))'), v: anos.map((y) => doAno(y).length) }], fmt: N, tick: N, inteiro: true, valor: N, on: anos.indexOf(anoP), ac: (i) => `data-ac="ppAno" data-v="${anos[i]}"` };
    const somaValor = (q) => q.reduce((s, x) => s + x.valor, 0);
    const porValor = anoP === 'todos' ? { rot: anos, tit: anos, v: anos.map((y) => somaValor(doAno(y))) } : { rot: M3, tit: MESES.map((m) => `${m} de ${anoP}`), v: M3.map((_, i) => somaValor(l.filter((x) => Number(x.fechouEm.slice(5, 7)) === i + 1))) };
    const grafValor = { ...porValor, series: [{ nome: 'valor fechado', cor: 'var(--g1)', v: porValor.v }], fmt: R0, tick: mil };
    const grupo = (k) => Object.entries(l.reduce((o, x) => ({ ...o, [x[k] || 'Não informado']: (o[x[k] || 'Não informado'] || 0) + 1 }), {})).sort((x, y) => y[1] - x[1]);
    const quando = anoP === 'todos' ? 'todos os anos' : anoP;
    const botoes = [...anos.slice().reverse(), 'todos'].map((y) => `<button class="peq ${y === anoP ? 'pri' : ''}" aria-pressed="${y === anoP}" data-ac="ppAno" data-v="${y}">${y === 'todos' ? 'Todos' : y}</button>`).join('');
    return `<div class="cab"><div class="lin" role="group" aria-label="Ano">${botoes}</div><span class="dim men">Conta as propostas marcadas como "Fechou", pelo dia em que fecharam.</span></div>
      <div class="nums seis">${num('Projetos fechados', N(c.n), '', (x) => N(x.n))}${num('Metragem fechada', N(c.m2) + ' m²', '', (x) => N(x.m2) + ' m²')}${num('Valor dos contratos', R0(c.valor), c.acomp ? `+ ${R0(c.acomp)} de acompanhamento` : '', (x) => R0(x.valor))}${num('Valor médio', R0(c.medio), '', (x) => R0(x.medio))}${num('Valor por m²', R0(c.porM2), '', (x) => R0(x.porM2))}${num('Pedidos que fecharam', Math.round(c.taxa) + '%', `${c.n} de ${c.resp} respondidos`, (x) => Math.round(x.taxa) + '%')}</div>
      <div class="pain"><div class="caixa"><h2>Contratos fechados, somando mês a mês</h2>${linhas(acumulado)}${emNumeros(acumulado, 'Até o fim de')}</div><div class="caixa"><h2>Contratos por ano</h2><p class="dim men">Clique num ano para ver só ele.</p>${colunas(porAno)}</div>
      <div class="caixa"><h2>Valor fechado em ${quando}</h2>${colunas(grafValor)}${emNumeros(grafValor, anoP === 'todos' ? 'Ano' : 'Mês')}</div><div class="caixa"><h2>Tipos de contrato em ${quando}</h2>${barras(grupo('tipo'))}<h2 style="margin:18px 0 8px">Como nos conheceram</h2>${barras(grupo('como'))}</div></div>
      <div class="caixa rola"><h2>Fechados em ${quando} (${l.length})</h2><table class="tab"><thead><tr><th>Projeto</th><th>Tipo</th><th class="d">Metragem</th><th class="d">Contrato</th><th class="d">Por m²</th><th class="d">Acompanhamento</th><th class="d">Fechou em</th></tr></thead><tbody>${l.map((x) => `<tr class="clica" data-ac="ppAbrir" data-v="${esc(x.id)}"><td><b>${esc(x.proj || x.nome)}</b>${x.proj ? ` <span class="dim">${esc(x.nome)}</span>` : ''}</td><td>${esc(x.tipo)}</td><td class="d n">${m2t(x.m2)}</td><td class="d n">${x.valor ? R0(x.valor) : ''}</td><td class="d n dim">${x.m2 && x.valor ? R0(Math.round(x.valor / x.m2)) : ''}</td><td class="d n dim">${x.acomp ? R0(x.acomp) : ''}</td><td class="d n">${D(x.fechouEm)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  // ---------------------------------------------------------------- o que muda direto na proposta aberta
  const DATAS = ['prazo', 'reuniao'];
  let relogio = null, pendente = null;
  function salvarCampo(el) {
    const p = proposta(aberta), campo = el.dataset.pp;
    if (!p) return;
    if (el.validity && el.validity.badInput) return;
    let v = el.value;
    if (campo === 'valor') {
      v = v.trim() ? lerValor(v) : 0;
      if (el.value.trim() && !v) { avisar('Confira o valor.', true); el.value = el.defaultValue; return; }
    }
    if (v === p[campo]) return;
    if (DATAS.includes(campo) && v && v < '2000') return;
    el.defaultValue = el.value;
    fazer('prop.mudar', { id: p.id, [campo]: v }, 'Salvo.');
  }
  const gravarPendente = () => { clearTimeout(relogio); const el = pendente; pendente = null; if (el) salvarCampo(el); };
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (P && el.dataset.ppQuando) {
      deQuando = el.dataset.ppQuando === 'ano' ? el.value : deQuando.slice(0, 4) + (el.value ? '-' + el.value : '');
      desenhar();
      return;
    }
    if (!P || !el.closest('#gaveta')) return;
    if (el.dataset.pp) {
      // data digitada pelo teclado muda a cada número: grava quando a pessoa para ou sai do campo
      if (el.type === 'date' || el.type === 'datetime-local') { clearTimeout(relogio); pendente = el; relogio = setTimeout(gravarPendente, 1500); } else salvarCampo(el);
    } else if (el.dataset.ppFeito) fazer('prop.marcar', { id: aberta, comentario: el.dataset.ppFeito, i: Number(el.dataset.i), feito: el.checked });
    else if (el.hasAttribute('data-pp-arquivo')) { anexar([...el.files], aberta); el.value = ''; }
  });
  document.addEventListener('focusout', (ev) => { if (ev.target === pendente) gravarPendente(); });
  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (!el.closest('#gaveta')) return;
    if (el.hasAttribute('data-pp-texto')) rasc(aberta).texto = el.value;
    else if (el.dataset.ppItem !== undefined) rasc(aberta).itens[Number(el.dataset.ppItem)] = el.value;
  });
  async function anexar(arquivos, id) {
    const r = rasc(id);
    for (const f of arquivos.slice(0, 5 - r.anexos.length)) {
      try {
        const k = await window.rkAnexo.enviar('/api/app/financeiro/propostas/anexo', f);
        r.anexos.push({ k, nome: f.name });
        desenhar();
      } catch (e) { avisar(e.message || 'Não consegui anexar.', true); }
    }
  }

  const atual = () => proposta(aberta);
  const fichaDe = (v) => P.fichas[v];
  const acoes = {
    ppDeNovo: () => { erro = ''; desenhar(); },
    ppVista: (v) => { vista = v; desenhar(); },
    ppAno: (v) => { anoP = v; desenhar(); },
    ppGrupo: (v) => { if (abertos.has(v)) abertos.delete(v); else abertos.add(v); desenhar(); },
    ppAbrir: (v) => { aberta = v; desenhar(); marcarLida(v); },
    ppFechar: () => { gravarPendente(); aberta = ''; desenhar(); },
    ppNova: () => janelaPedido(null),
    ppCorrigir: () => janelaPedido(atual()),
    ppCopiarLink: () => copiar(link('pedido', P.formulario.token), 'Link copiado.'),
    ppVerForm: () => t.abrirLink(link('pedido', P.formulario.token)),
    ppAjustarForm: () => janelaFormulario(),
    ppNovoLink: () => confirmar('Trocar o link', 'O link que está no Instagram, no site ou em mensagens para de funcionar. Trocar mesmo assim?', 'Trocar o link', async () => !!(await fazer('form.novoLink', {}, 'Link trocado. Copie o novo.'))),
    ppComecar: () => fazer('prop.mudar', { id: aberta, status: 'analise', quem: P.eu }, 'Está com você, em análise.'),
    ppPassar: () => janelaPassar(atual()),
    ppMarcar: () => janelaMarcar(atual()),
    ppFechou: () => janelaFechou(atual()),
    ppNaoFechou: () => janelaNaoFechou(atual()),
    ppContrato: (v) => { aberta = ''; t.irContrato(v); },
    ppAbrirLink: () => { const p = atual(); if (p && p.link) t.abrirLink(p.link); },
    ppAnexo: (v) => { if (P.urls[v]) t.abrirLink(P.urls[v]); },
    ppExcluir: () => { const p = atual(); confirmar('Excluir a proposta', `Excluir a proposta de ${p.nome}, com os comentários e os arquivos? Para só tirar da frente, use "Não fechou".`, 'Excluir', async () => { const r = await fazer('prop.excluir', { id: p.id }, 'Proposta excluída.'); if (r) { aberta = ''; rascunhos.delete(p.id); desenhar(); } return !!r; }); },
    ppArroba: (v) => { const r = rasc(aberta); r.texto = (r.texto && !/\s$/.test(r.texto) ? r.texto + ' ' : r.texto) + '@' + v + ' '; const c = $('#gaveta [data-pp-texto]'); c.value = r.texto; c.focus(); c.setSelectionRange(r.texto.length, r.texto.length); },
    ppItem: () => { rasc(aberta).itens.push(''); desenhar(); const l = document.querySelectorAll('#gaveta [data-pp-item]'); l[l.length - 1].focus(); },
    ppTirarAnexo: (v) => { rasc(aberta).anexos.splice(Number(v), 1); desenhar(); },
    ppComentar: async () => {
      const id = aberta, r = rasc(id), itens = r.itens.map((x) => x.trim()).filter(Boolean);
      if (!r.texto.trim() && !itens.length && !r.anexos.length) { avisar('Escreva alguma coisa primeiro.', true); return; }
      const antes = { texto: r.texto, itens: r.itens, anexos: r.anexos };
      rascunhos.delete(id);
      const feito = await fazer('prop.comentar', { id, texto: antes.texto, itens, anexos: antes.anexos });
      if (!feito) { rascunhos.set(id, antes); desenhar(); return; }
      if (feito.avisados && feito.avisados.length) avisar(`${feito.avisados.map(nomeAdmin).join(' e ')} recebe o aviso no sino.`);
    },
    ppTirarCom: (v) => confirmar('Excluir o comentário', 'Excluir este comentário e o que está anexado nele?', 'Excluir', async () => !!(await fazer('prop.tirarComentario', { id: aberta, comentario: v }, 'Excluído.'))),
    ppFichaAbrir: (v) => fazer('ficha.abrir', { contrato: v }, 'Link aberto por 30 dias.'),
    ppFichaCopiar: (v) => copiar(link('ficha', fichaDe(v).token), 'Link da ficha copiado. É só deste cliente.'),
    ppFichaVer: (v) => t.abrirLink(link('ficha', fichaDe(v).token)),
    ppFichaEncerrar: (v) => confirmar('Encerrar o link', 'O cliente não consegue mais enviar por este link. O que já chegou fica guardado.', 'Encerrar', async () => !!(await fazer('ficha.encerrar', { contrato: v }, 'Link encerrado.'))),
    ppFichaTrocar: (v) => confirmar('Trocar o link', 'O link enviado ao cliente para de funcionar e nasce um novo, por 30 dias.', 'Trocar o link', async () => !!(await fazer('ficha.abrir', { contrato: v, novo: true }, 'Link trocado. Copie o novo.'))),
    ppAgenda: () => naAgenda(aberta),
    ppVerAgenda: () => { const p = proposta(aberta); if (p && p.agenda && p.agenda.url) t.abrirLink(p.agenda.url); },
    ppPessoa: (v) => { const [c, p] = v.split('|'); janelaPessoa(c, p); },
    ppApagarPessoa: (v) => { const [c, p] = v.split('|'); const g = P.fichas[c].pessoas.find((x) => x.id === p); confirmar('Apagar o cadastro', `Apagar o cadastro de ${g.nome}, com a foto do documento? Não dá para desfazer.`, 'Apagar', async () => !!(await fazer('ficha.apagarPessoa', { contrato: c, pessoa: p }, 'Cadastro apagado.'))); }
  };

  return {
    tela, acoes, caixaDoCliente, desenharGaveta, sair,
    // o contrato (contrato.js) lê a ficha do cliente e grava o que for corrigido ao conferir
    pronto: () => !!P,
    doContrato: (id) => { const p = P && P.propostas.find((x) => x.contrato === id); return p ? p.id : ''; },
    ficha: (id) => (P && Object.prototype.hasOwnProperty.call(P.fichas, id) ? P.fichas[id] : null),
    carregar: () => carregar(),
    corrigirFicha: (contrato, pessoa, dados) => fazer('ficha.corrigir', { contrato, pessoa, ...dados }),
    esquecer: () => { P = null; },
    // voltou para a tela: busca de novo, sem passar por cima do que está sendo digitado
    atualizar: () => { if (P && !pendente && !emVoo.size && !$('#gaveta').contains(document.activeElement)) carregar(); },
    abrir: (id) => { vista = 'lista'; deQuando = ''; if (P) { if (proposta(id)) { aberta = id; marcarLida(id); desenhar(); } else { irAte = id; carregar(); } } else irAte = id; },
    aberta: () => !!aberta,
    fechar: () => { gravarPendente(); aberta = ''; desenhar(); },
    pendente: temRascunho
  };
};
