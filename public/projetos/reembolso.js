// PEDIR REEMBOLSO, em "Minhas tarefas". Só aparece nas contas que têm o Financeiro; cada pessoa vê só os pedidos dela.
// Quem confere e paga é o admin, no Financeiro. Usa api() (app.js) e window.rkAnexo (financeiro/anexo.js).
'use strict';

(function () {
  const ROTA = '/api/app/projetos-minhas/reembolsos';
  let meus = null;                        // o que veio do servidor; null = a conta não tem Financeiro
  let propostas = [];                     // as propostas que estão com a pessoa (só admin recebe); vêm no mesmo pedido
  // o programa que sabe abrir a proposta avisa no endereço do quadro
  const ABRE_PROPOSTA = new URLSearchParams(location.search).get('prop') === '1';
  const SITUACAO = { fazer: 'A fazer', analise: 'Em análise', feita: 'Proposta feita', agendada: 'Reunião marcada' };
  const deReembolso = (a) => a.tipo !== 'pediu' && !a.tipo.startsWith('prop-');
  let aberto = false, tela = 'lista', vendo = '', digitou = false, enviando = false, cancelar = '', querAbrir = location.hash === '#reembolsos';
  const caixa = document.createElement('div');
  caixa.id = 'reemb';
  document.body.appendChild(caixa);

  const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dia = (d) => (d ? d.split('-').reverse().join('/') : '');
  const centavos = (t) => {
    const s = String(t).replace(/[^\d,.]/g, '');
    const n = s.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s;
    return Math.round((Number(n) || 0) * 100);
  };
  const situacao = (r) => (r.pagoEm ? `<span class="reemb-selo ok">pago ${dia(r.pagoEm)}</span>`
    : r.sit === 'conferir' ? '<span class="reemb-selo">esperando conferir</span>'
      : r.sit === 'nao' ? '<span class="reemb-selo ruim">recusado</span>'
        : `<span class="reemb-selo ok">aprovado: entra em 1º/${r.entra.slice(5)}</span>`);

  const botao = () => {
    if (!meus) return '';
    const n = meus.avisos.filter(deReembolso).length;
    return `<button class="peq" data-reemb="abrir">Reembolsos${n ? ` <i class="reemb-n">${n}</i>` : ''}</button>`;
  };
  window.rkReembolsoBotao = botao;
  const quandoProp = (p) => (p.status === 'agendada' && p.reuniao ? `reunião ${dia(p.reuniao.slice(0, 10)).slice(0, 5)} ${p.reuniao.slice(11)}` : p.prazo ? `até ${dia(p.prazo).slice(0, 5)}` : `chegou ${dia(p.chegou).slice(0, 5)}`);
  const listaDePropostas = () => (!propostas.length ? '' : `<div class="gr">Propostas<span>${propostas.length}</span></div><div class="etapa">${propostas.map((p) => `<button class="prop-lin" ${ABRE_PROPOSTA ? `data-prop="${esc(p.id)}" title="Abrir no Financeiro"` : 'disabled'}><b>${esc(p.nome)}</b><span>${esc(p.passo || '')}</span><span class="dim">${SITUACAO[p.status] || ''}</span><span class="dim">${quandoProp(p)}</span></button>`).join('')}</div>`);
  window.rkPropostasDeMinhas = () => `<div id="propMinhas">${listaDePropostas()}</div>`;
  const pintarBotao = () => {
    const s = document.getElementById('reembBotao'), l = document.getElementById('propMinhas');
    if (s) s.innerHTML = botao();
    if (l) l.innerHTML = listaDePropostas();
  };

  async function conferir() {
    try { meus = await api('GET', ROTA); propostas = meus.propostas || []; }
    catch (e) { if (e.status === 404) { meus = null; propostas = []; } } // sem Financeiro nesta conta; sem conexão fica o que estava
    pintarBotao();
    if (aberto && tela === 'lista') desenharCaixa();
    if (querAbrir && meus) { querAbrir = false; abrir(); }
  }
  window.rkReembolsoConferir = conferir;

  async function abrir() {
    if (!meus) await conferir();
    if (!meus) return false;
    aberto = true; tela = 'lista'; vendo = ''; digitou = false; cancelar = '';
    desenharCaixa();
    if (meus.avisos.some(deReembolso)) {
      try { meus = await api('POST', ROTA, { op: 'visto' }); pintarBotao(); } catch (e) { /* conta como novo até a próxima */ }
    }
    return true;
  }
  window.rkReembolsos = abrir;
  function fechar() { aberto = false; digitou = false; caixa.innerHTML = ''; }

  const anexo = (r) => {
    const url = (meus.urls || {})[r.anexo];
    if (!url) return '';
    return /\.pdf$/.test(r.anexo) ? '<span class="dim">PDF anexado</span>' : `<button type="button" class="reemb-foto" data-reemb="ver" data-k="${esc(r.anexo)}" title="Ver a notinha"><img src="${esc(url)}" alt="Notinha"></button>`;
  };

  function desenharCaixa() {
    if (!aberto || !meus) { caixa.innerHTML = ''; return; }
    let corpo;
    if (tela === 'ver') {
      corpo = `<div class="botoes" style="justify-content:flex-start"><button class="peq" data-reemb="voltar">‹ Voltar</button></div><img src="${esc((meus.urls || {})[vendo] || '')}" alt="Notinha" style="max-height:70vh;align-self:center">`;
    } else if (tela === 'novo') {
      corpo = `<div class="reemb-campos">
        <label>Tipo<select id="reTipo">${meus.tipos.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
        <label>Dia do gasto<input type="date" id="reData" value="${esc(meus.hoje)}" max="${esc(meus.hoje)}"></label>
        <label>Valor (R$)<input id="reValor" inputmode="decimal" placeholder="0,00"></label>
        <label>Projeto (se tiver)<input id="reProj" list="reProjetos" maxlength="80"><datalist id="reProjetos">${MEUS_PROJETOS.map((p) => `<option>${esc(p.nome)}</option>`).join('')}</datalist></label>
        <label class="tudo">O que foi<input id="reDesc" maxlength="140" placeholder="Ex.: ida à obra"></label>
        <label class="tudo">Foto da notinha ou comprovante (obrigatório)<input type="file" id="reArq" accept="image/*,application/pdf"></label></div>
        <p class="reemb-erro" id="reErro" role="alert"></p>
        <div class="botoes"><button data-reemb="voltar">Cancelar</button><button class="pri" data-reemb="enviar">Enviar</button></div>`;
    } else {
      const linhas = meus.meus.map((r) => `<div class="reemb-linha">${anexo(r)}<div class="reemb-texto"><b>${esc(r.tipo)}</b> · ${reais(r.valor)}<br><span class="dim">${esc(r.desc)} · ${dia(r.data)}${r.proj ? ' · ' + esc(r.proj) : ''}</span>${r.sit === 'nao' ? `<br><span class="reemb-motivo">Motivo: ${esc(r.motivo)}</span>` : ''}</div>
        <div class="reemb-lado">${situacao(r)}${r.sit === 'conferir' || r.sit === 'nao' ? `<button class="peq" data-reemb="cancelar" data-id="${esc(r.id)}">${r.sit === 'nao' ? (cancelar === r.id ? 'Confirmar: apagar' : 'Apagar') : cancelar === r.id ? 'Confirmar cancelamento' : 'Cancelar o pedido'}</button>` : ''}</div></div>`).join('');
      corpo = `<div class="botoes" style="justify-content:flex-start"><button class="pri" data-reemb="novo">Pedir reembolso</button></div>
        <p class="dim">Depois de conferido, o valor sai junto com o pagamento do dia 1º do mês seguinte ao do gasto.</p>
        <p class="reemb-erro" id="reErro" role="alert"></p>${linhas || '<p class="dim">Você ainda não pediu nenhum reembolso.</p>'}`;
    }
    caixa.innerHTML = `<div class="veu" role="dialog" aria-modal="true" aria-label="Reembolsos"><div class="caixa grande"><div class="botoes" style="justify-content:space-between;align-items:center"><h2>${tela === 'novo' ? 'Pedir reembolso' : 'Meus reembolsos'}</h2><button class="peq" data-reemb="fechar">Fechar</button></div>${corpo}</div></div>`;
  }

  const erroNaCaixa = (t) => { const p = document.getElementById('reErro'); if (p) p.textContent = t; };
  async function enviar(b) {
    if (enviando) return;
    const campo = (id) => document.getElementById(id);
    const d = { tipo: campo('reTipo').value, data: campo('reData').value, valor: centavos(campo('reValor').value), proj: campo('reProj').value.trim(), desc: campo('reDesc').value.trim() };
    const arquivo = campo('reArq').files[0];
    if (!d.valor) return erroNaCaixa('Confira o valor.');
    if (!d.data) return erroNaCaixa('Escolha o dia do gasto.');
    if (!d.desc) return erroNaCaixa('Diga o que foi.');
    if (!arquivo) return erroNaCaixa('Anexe a foto da notinha ou o comprovante.');
    enviando = true; b.disabled = true; erroNaCaixa('Enviando...');
    try {
      const k = await window.rkAnexo.enviar(ROTA + '/anexo', arquivo, credenciais());
      meus = await api('POST', ROTA, { op: 'reembolso.pedir', dados: { ...d, anexo: k } });
      tela = 'lista'; digitou = false; desenharCaixa(); pintarBotao();
    } catch (e) { erroNaCaixa(e.message); b.disabled = false; }
    finally { enviando = false; }
    return undefined;
  }

  async function cancelarPedido(id) {
    if (cancelar !== id) { cancelar = id; return desenharCaixa(); } // o segundo clique é a confirmação
    cancelar = '';
    try { meus = await api('POST', ROTA, { op: 'reembolso.cancelar', dados: { id } }); desenharCaixa(); }
    catch (e) { desenharCaixa(); erroNaCaixa(e.message); }
    return undefined;
  }

  document.addEventListener('click', (ev) => {
    const p = ev.target.closest && ev.target.closest('[data-prop]');
    if (p) { location.hash = 'proposta-' + Date.now() + '|' + encodeURIComponent(p.dataset.prop); return; } // o programa abre o Financeiro
    const b = ev.target.closest && ev.target.closest('[data-reemb]');
    if (!b) return;
    const a = b.dataset.reemb;
    if (a === 'abrir') abrir();
    else if (a === 'fechar') fechar();
    else if (a === 'novo') { tela = 'novo'; digitou = false; desenharCaixa(); document.getElementById('reValor').focus(); }
    else if (a === 'voltar') { tela = 'lista'; digitou = false; desenharCaixa(); }
    else if (a === 'ver') { vendo = b.dataset.k; tela = 'ver'; desenharCaixa(); }
    else if (a === 'enviar') enviar(b);
    else if (a === 'cancelar') cancelarPedido(b.dataset.id);
  });
  caixa.addEventListener('input', () => { digitou = true; });
  // Esc fecha a janela; com coisa digitada, só o "Cancelar" descarta
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !aberto) return;
    ev.stopImmediatePropagation();
    if (tela === 'novo' && digitou) erroNaCaixa('Há coisas digitadas. Use "Cancelar" para descartar.'); else fechar();
  }, true);

  // o programa pergunta antes de trocar de tela
  const antes = window.rkMudouSemSalvar;
  window.rkMudouSemSalvar = () => (antes ? antes() : false) || (aberto && tela === 'novo' && digitou);
}());
