// "Trazer histórico" (Ajustes): escolhe o arquivo, mostra o que entra e o que parece repetido, traz, desfaz e compara.
// Quem confere e grava é o servidor (lib/historico-financeiro.js).
window.FinanceiroHistorico = function (t) {
  'use strict';
  const { $, esc, R, D, janela, confirmar, erroNaJanela, fecharJanela, fazer, avisar } = t;
  const n = (v, um, varios) => `${v.toLocaleString('pt-BR')} ${v === 1 ? um : varios}`;
  const sinal = (x) => (x.tipo === 'E' ? '+ ' : '− ') + R(x.valor);

  function ajustesHtml() {
    const h = t.E().dados.trazido;
    return `<div class="caixa"><h2>Histórico de outro sistema</h2>${h
      ? `<p style="margin-bottom:8px">Trazido em ${D(h.em)} (${esc(h.de)}): ${n(h.lancamentos, 'lançamento', 'lançamentos')}${h.semPrevisao ? `, ${h.semPrevisao} a receber sem previsão` : ''}, ${n(h.contratos, 'contrato', 'contratos')} e ${n(h.propostas, 'proposta', 'propostas')}.</p><div class="lin"><label class="peq botao-arquivo">Comparar com um arquivo<input type="file" accept=".json,application/json" data-historico="comparar" hidden></label><button class="peq" data-ac="histDesfazer">Desfazer</button></div>`
      : '<p class="dim men" style="margin-bottom:8px">Traz lançamentos, contratos e propostas de um arquivo de histórico. Antes de entrar, mostra o que vem e o que parece repetido. Dá para desfazer.</p><label class="peq botao-arquivo">Escolher o arquivo<input type="file" accept=".json,application/json" data-historico="trazer" hidden></label>'}</div>`;
  }
  async function pedir(op, dados) {
    const r = await fetch('/api/app/financeiro', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, dados }), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui falar com o servidor.');
    return j;
  }
  async function escolheu(arq, para) {
    if (!arq) return;
    if (arq.size > 14 * 1024 * 1024) { avisar('Arquivo grande demais.', true); return; }
    let arquivo;
    try { arquivo = JSON.parse(await arq.text()); } catch (e) { avisar('Não consegui ler este arquivo.', true); return; }
    try { if (para === 'comparar') periodo(arquivo); else await conferir(arquivo, {}); } catch (e) { avisar(e.message || 'Sem conexão.', true); }
  }
  const tabela = (cab, linhas) => `<div class="rola" style="max-height:220px;overflow:auto"><table class="tab"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`;

  async function conferir(arquivo, contas) {
    const { resumo: r } = await pedir('historico.conferir', { arquivo, contas });
    const minhas = t.E().dados.contas;
    const bloco = (titulo, corpo) => `<details style="margin-top:10px"><summary>${titulo}</summary>${corpo}</details>`;
    janela('Conferir antes de trazer', `<p>De <b>${esc(r.de)}</b>: ${n(r.lancamentos, 'lançamento', 'lançamentos')}, ${n(r.contratos, 'contrato', 'contratos')} (${n(r.parcelas, 'parcela', 'parcelas')}) e ${n(r.propostas, 'proposta', 'propostas')}, sendo ${r.fecharam} que fecharam e ${r.naoFecharam} que não.${r.semPrevisao ? ` E ${R(r.valorSemPrevisao)} a receber sem previsão (${r.semPrevisao}), fora do saldo.` : ''}</p>
      ${tabela(['Ano', 'Itens', 'Entrou', 'Saiu'], r.anos.map((a) => `<tr><td>${esc(a.ano)}</td><td class="n">${a.n}</td><td class="n">${R(a.e)}</td><td class="n">${R(a.s)}</td></tr>`))}
      ${r.contas.length ? `<h3 style="margin:14px 0 6px">Qual conta é qual</h3><div class="campos">${r.contas.map((c, i) => `<div><label>${esc(c.nome)}</label><select name="conta" data-i="${i}" data-nome="${esc(c.nome)}"><option value="">Criar esta conta</option>${minhas.map((m) => `<option value="${esc(m.id)}"${m.id === c.aqui ? ' selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>`).join('')}</div><p class="dim men">Conta sua que já existe fica com o saldo e a data que você pôs nela.</p>` : ''}
      ${r.nIguais ? bloco(`${n(r.nIguais, 'lançamento parece já estar', 'lançamentos parecem já estar')} aqui: não ${r.nIguais === 1 ? 'entra' : 'entram'}`, tabela(['No arquivo', 'Aqui', 'Valor'], r.iguais.map((x) => `<tr><td>${esc(x.la)} <span class="dim">${D(x.diaLa)}</span></td><td>${esc(x.aqui)} <span class="dim">${D(x.diaAqui)}</span></td><td class="n">${sinal(x)}</td></tr>`))) : ''}
      ${r.contratosIguais.length ? bloco(`${n(r.contratosIguais.length, 'contrato já está', 'contratos já estão')} aqui: vale o seu`, `<p>${r.contratosIguais.map(esc).join(', ')}</p>`) : ''}
      ${r.propostasIguais.length ? bloco(`${n(r.propostasIguais.length, 'proposta já está', 'propostas já estão')} aqui: vale a sua`, `<p>${r.propostasIguais.map(esc).join(', ')}</p>`) : ''}
      ${r.anosFechados.length ? `<p class="dim men" style="margin-top:10px">Ficam fechados, só para consulta: ${r.anosFechados.map(esc).join(', ')}.</p>` : ''}
      <p class="dim men" style="margin-top:6px">O que já está aqui não muda. Uma cópia de antes fica guardada no servidor.</p>`, 'Trazer', async (f) => {
      const mapa = {};
      for (const s of f.querySelectorAll('select[name="conta"]')) mapa[s.dataset.nome] = s.value;
      return !!(await fazer('historico.trazer', { arquivo, contas: mapa }, 'Histórico trazido.'));
    }, { larga: true });
  }
  function periodo(arquivo) {
    const hoje = t.E().hoje;
    janela('Comparar com o arquivo', `<p class="dim men">Compara o que foi pago e recebido no período. Mesmo valor com até 5 dias de diferença conta como igual. Nada é mudado.</p><div class="campos"><div><label>De</label><input type="date" name="de" value="${esc(hoje.slice(0, 7))}-01"></div><div><label>Até</label><input type="date" name="ate" value="${esc(hoje)}"></div></div>`, 'Comparar', async (f) => {
      try { const { comparacao } = await pedir('historico.comparar', { arquivo, de: f.de.value, ate: f.ate.value }); setTimeout(() => mostrar(comparacao), 0); return true; } catch (e) { return erroNaJanela(e.message); }
    });
  }
  function mostrar(c) {
    const lado = (titulo, l, total) => `<h3 style="margin:14px 0 6px">${titulo} (${total})</h3>${l.length ? tabela(['Dia', 'O quê', 'Valor'], l.map((x) => `<tr><td class="n">${D(x.dia)}</td><td>${esc(x.desc)} <span class="dim">${esc(x.proj)}</span></td><td class="n">${sinal(x)}</td></tr>`)) : '<p class="dim">Nada.</p>'}`;
    const tudo = !c.soLa.length && !c.soAqui.length;
    janela(tudo ? 'Bateu tudo' : 'O que não bate', `${tabela(['', 'Itens', 'Entrou', 'Saiu'], [[esc(c.origem), c.la], ['RENDERIA', c.aqui]].map(([q, s]) => `<tr><td><b>${q}</b></td><td class="n">${s.n}</td><td class="n">${R(s.e)}</td><td class="n">${R(s.s)}</td></tr>`))}
      <p style="margin-top:8px">${n(c.iguais, 'igual', 'iguais')} de ${D(c.de)} a ${D(c.ate)}${c.outroDia ? `, ${c.outroDia} com dia diferente` : ''}.</p>
      ${lado('Só em ' + esc(c.origem), c.soLa, c.la.n - c.iguais)}${lado('Só no RENDERIA', c.soAqui, c.aqui.n - c.iguais)}`, '', null, { larga: true });
  }
  return {
    ajustesHtml, escolheu,
    acoes: { histDesfazer: () => confirmar('Desfazer o histórico', 'Tira tudo o que veio do arquivo: lançamentos, contratos e propostas. Mudanças feitas neles se perdem. O que foi lançado aqui fica.', 'Desfazer', async () => !!(await fazer('historico.desfazer', {}, 'Histórico tirado.'))) }
  };
};
