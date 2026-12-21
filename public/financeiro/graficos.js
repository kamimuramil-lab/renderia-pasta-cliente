// Os gráficos do Financeiro (painel das Propostas e Saúde da empresa): HTML e SVG feitos à mão, com os números
// acessíveis pelo mouse, pelo toque e pelo teclado. Recebem sempre os valores prontos.
window.FinanceiroGraficos = (() => {
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const M3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const N = (v) => Math.round(v).toLocaleString('pt-BR');
  // dinheiro em centavos: por extenso sem os centavos, e curto para o eixo
  const R0 = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const mil = (c) => { const v = c / 100, a = Math.abs(v), f = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); return a >= 1e6 ? f(v / 1e6) + ' mi' : a >= 1000 ? f(v / 1000) + ' mil' : f(v); };

  // o eixo sempre inclui o zero; com valor negativo, desce abaixo dele
  function escala(vals, inteiro) {
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals), bruto = (max - min) / 4 || 1, p = 10 ** Math.floor(Math.log10(bruto));
    let passo = [1, 2, 2.5, 5, 10].find((k) => k * p >= bruto * 0.999) * p;
    if (inteiro) passo = Math.max(1, Math.ceil(passo));
    const base = Math.floor(min / passo) * passo, topo = Math.max(Math.ceil(max / passo) * passo, base + passo), tq = [];
    for (let v = base; v <= topo + passo / 2; v += passo) tq.push(Math.abs(v) < passo / 1000 ? 0 : v);
    return { tq, pos: (v) => (v - base) / (topo - base) * 100 };
  }
  const dica = (titulo, l) => `tabindex="0" data-dica="${esc(JSON.stringify({ t: titulo, l }))}" aria-label="${esc(titulo + ': ' + l.map((x) => x[1] + ' ' + x[2]).join(', '))}"`;
  const legenda = (s) => `<div class="leg">${s.map((x) => `<span><i class="${x.t ? 't' : x.l ? 'l' : ''}" style="${x.t ? 'border-color' : 'background'}:${x.cor}"></i>${esc(x.nome)}</span>`).join('')}</div>`;
  // o: rot (embaixo), tit (nome inteiro, para a dica), series [{nome, cor, v}], fmt, tick, ac(i), on, inteiro, valor
  function quadro(o, e, miolo, extra = '', cls = '') {
    return `<div class="graf ${cls} ${o.rot.length > 8 ? 'muitos' : ''}" style="--n:${o.rot.length}">${e.tq.map((v) => `<div class="tq ${v === 0 ? 'zero' : ''}" style="bottom:${e.pos(v)}%"><span>${o.tick(v)}</span></div>`).join('')}${extra}<div class="slots">${o.rot.map((r, i) => {
      const l = o.series.filter((s) => s.v[i] !== null).map((s) => [s.cor, s.nome, o.fmt(s.v[i])]), ac = o.ac && o.ac(i);
      return `<div class="slot ${o.on === i ? 'on' : ''}" ${ac ? `role="button" ${ac}` : ''} ${l.length ? dica(o.tit[i], l) : ''}>${miolo(i)}<em>${r}</em></div>`;
    }).join('')}</div></div>`;
  }
  function colunas(o) {
    const e = escala(o.series.flatMap((s) => s.v.filter((v) => v !== null)), o.inteiro), z = e.pos(0);
    return (o.series.length > 1 ? legenda(o.series) : '') + quadro(o, e, (i) => o.series.map((s) => {
      const v = s.v[i], p = v === null ? z : e.pos(v);
      return `<b>${v ? `<i class="${v < 0 ? 'n' : ''}" style="bottom:${Math.min(p, z)}%;height:${Math.abs(p - z)}%;background:${s.corDe ? s.corDe(v, i) : s.cor}"></i>` : ''}</b>`;
    }).join('') + (o.valor && o.series[0].v[i] ? `<u style="bottom:${e.pos(o.series[0].v[i])}%">${o.valor(o.series[0].v[i])}</u>` : ''));
  }
  function linhas(o) {
    const e = escala(o.series.flatMap((s) => s.v.filter((v) => v !== null)), o.inteiro), n = o.rot.length, x = (i) => (i + 0.5) / n * 100;
    const traco = o.series.slice().reverse().map((s) => `<polyline fill="none" stroke="${s.cor}" ${s.fraca ? 'style="stroke-width:1.5"' : ''} ${s.t ? 'stroke-dasharray="6 5"' : ''} points="${s.v.map((v, i) => (v === null ? '' : `${x(i)},${100 - e.pos(v)}`)).filter(Boolean).join(' ')}"/>`).join('');
    const fim = o.series.filter((s) => !s.fraca).map((s) => { let i = n - 1; while (i >= 0 && s.v[i] === null) i--; return i < 0 ? '' : `<span class="ponto" style="left:${x(i)}%;bottom:${e.pos(s.v[i])}%;background:${s.cor}"></span>`; }).join('');
    return (o.leg ? legenda(o.leg) : '') + quadro(o, e, () => '', `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${traco}</svg>${fim}`, 'linhas');
  }
  // barras deitadas: nome, barra e um número; a parte do todo aparece na dica
  function barras(l, { fmt = N, nome = 'contratos', cor = 'var(--g1)' } = {}) {
    const total = l.reduce((s, x) => s + x[1], 0), max = Math.max(...l.map((x) => x[1]), 1);
    return l.length ? `<div class="deit">${l.map(([rot, v]) => `<div class="li"><span>${esc(rot)}</span><span class="tr" ${dica(rot, [[cor, nome, fmt(v)], [cor, 'de tudo', Math.round(v / total * 100) + '%']])}><i style="width:${v / max * 100}%;background:${cor}"></i></span><span class="n d">${fmt(v)}</span></div>`).join('')}</div>` : '<p class="dim">Nada neste período.</p>';
  }
  const emNumeros = (o, cab) => `<details class="num2"><summary>Ver os números</summary><div class="rola"><table class="tab"><thead><tr><th>${cab}</th>${o.series.map((s) => `<th class="d">${esc(s.nome)}</th>`).join('')}</tr></thead><tbody>${o.tit.map((titulo, i) => `<tr><td>${esc(titulo)}</td>${o.series.map((s) => `<td class="d n">${s.v[i] === null ? '' : o.fmt(s.v[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

  // a dica dos gráficos: no mouse, no toque e no teclado
  function mostrarDica(alvo, x, y) {
    const d = document.querySelector('#dica');
    if (!d) return;
    if (!alvo) { d.innerHTML = ''; return; }
    const { t: titulo, l } = JSON.parse(alvo.dataset.dica), b = document.createElement('b');
    b.textContent = titulo;
    d.replaceChildren(b);
    for (const [cor, nome, v] of l) {
      const p = document.createElement('p'), i = document.createElement('i'), n = document.createElement('b'), s = document.createElement('span');
      i.style.background = cor; n.textContent = v; s.textContent = nome; p.append(i, n, s); d.append(p);
    }
    d.style.left = Math.max(8, Math.min(x + 14, window.innerWidth - d.offsetWidth - 8)) + 'px';
    d.style.top = Math.max(8, y - d.offsetHeight - 12) + 'px';
  }
  for (const q of ['pointermove', 'pointerdown']) document.addEventListener(q, (ev) => mostrarDica(ev.target.closest && ev.target.closest('[data-dica]'), ev.clientX, ev.clientY));
  document.addEventListener('focusin', (ev) => { const e = ev.target.closest('[data-dica]'); if (e && e.matches(':focus-visible')) { const r = e.getBoundingClientRect(); mostrarDica(e, r.left + r.width / 2, r.top + 20); } });
  // coluna que se pode clicar também responde ao Enter e ao espaço
  document.addEventListener('keydown', (ev) => {
    const e = (ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('.slot[role=button]');
    if (e) { ev.preventDefault(); e.click(); }
  });

  return { M3, N, R0, mil, colunas, linhas, barras, emNumeros };
})();
