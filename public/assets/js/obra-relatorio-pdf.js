// obra-relatorio-pdf.js -- a FOLHA do relatório de visita de obra (estilo técnico, sóbrio: diário de obra / laudo).
// Usada no celular (página /obra-pdf: imprimir ou "Salvar como PDF") e no app (printToPDF do Electron).
// Este MESMO arquivo existe em duas pastas (pasta-cliente/public/assets/js e skp-to-360-ia/lib): o teste confere que são idênticos.
//
//   ObraRelatorioPdf.montar({ nomeProjeto, nomeEscritorio, cliente: { nome, endereco }, logo, relatorio, fotos })
//     relatorio: { numero, data, hora, clima, enviado, enviadoEm, corrigidoEm, blocos: [{ id, tipo:'texto', texto } | { id, tipo:'foto' }] }
//     fotos: { [fotoId]: endereço da imagem }   (data:image/... no app; https://... ou /caminho no celular)
//   -> { css, corpo, html, fotos: quantas entraram }
// Nada é obrigatório: seção vazia NÃO aparece (sem caixas em branco); um relatório só de fotos sai só com o registro fotográfico.
(function (raiz) {
  'use strict';
  const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dataBR = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
  const dataHoraBR = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try { return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  };
  const CLIMA = { sol: 'Ensolarado', nublado: 'Nublado', chuva: 'Chuvoso' };
  const numero3 = (n) => String(n || 0).padStart(3, '0');
  // só endereços de imagem que não executam nada
  const srcSeguro = (s) => (typeof s === 'string' && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https?:\/\/[^\s"'<>]+$/.test(s) || /^\/[^\s"'<>]*$/.test(s)) ? s : null);

  const CSS = `
@page{ size:A4; margin:12mm 12mm 16mm; }
*{ box-sizing:border-box; }
body{ margin:0; font-family:Arial,Helvetica,sans-serif; color:#1b1f24; font-size:10pt; line-height:1.4; background:#fff; }
.rel{ width:100%; border-collapse:collapse; }
.rel > thead td{ padding:0 0 4mm; }
.cab{ display:flex; align-items:center; justify-content:space-between; gap:8mm; border-bottom:1.4pt solid #1b1f24; padding-bottom:2.5mm; }
.cab-esq{ display:flex; align-items:center; gap:4mm; min-width:0; }
.cab .logo{ max-height:12mm; max-width:38mm; display:block; }
.cab .escr{ font-size:8.5pt; color:#4a525c; text-transform:uppercase; letter-spacing:.06em; }
.cab-dir{ text-align:right; }
.cab .tit{ font-size:12.5pt; font-weight:700; letter-spacing:.03em; text-transform:uppercase; }
.cab .num{ font-size:10pt; color:#4a525c; }
.ident{ width:100%; border-collapse:collapse; margin:0 0 5mm; font-size:9pt; }
.ident th, .ident td{ border:.6pt solid #8b939d; padding:1.6mm 2.2mm; text-align:left; vertical-align:top; }
.ident th{ width:24mm; background:#eef0f2; font-weight:700; color:#2b3138; text-transform:uppercase; font-size:7.5pt; letter-spacing:.05em; }
.secao{ margin:0 0 5mm; }
.secao h2{ font-size:9.5pt; text-transform:uppercase; letter-spacing:.06em; margin:0 0 2.5mm; padding:1.4mm 2.2mm; background:#eef0f2; border-left:1.6mm solid #4a525c; }
.reg{ margin:0 0 4mm; break-inside:auto; }
.reg-n{ font-size:8pt; font-weight:700; color:#4a525c; text-transform:uppercase; letter-spacing:.06em; margin:0 0 1mm; }
.reg-texto{ margin:0 0 2.5mm; white-space:pre-wrap; overflow-wrap:anywhere; }
.fotos{ display:grid; grid-template-columns:1fr 1fr; gap:3mm; }
.foto{ break-inside:avoid; page-break-inside:avoid; border:.6pt solid #8b939d; }
.foto .img{ height:62mm; background:#f2f3f5; display:flex; align-items:center; justify-content:center; overflow:hidden; }
.foto img{ max-width:100%; max-height:100%; display:block; }
.foto .leg{ font-size:7.5pt; color:#2b3138; padding:1mm 2mm; border-top:.6pt solid #8b939d; overflow-wrap:anywhere; }
.foto.sem .img{ color:#8b939d; font-size:8pt; }
.assin{ display:flex; gap:12mm; margin-top:12mm; break-inside:avoid; page-break-inside:avoid; }
.assin div{ flex:1; border-top:.6pt solid #1b1f24; padding-top:1.5mm; text-align:center; font-size:8pt; color:#4a525c; }
.vazio{ color:#6b737d; font-style:italic; }
`;

  // Uma NOTA = um bloco de texto + as fotos logo depois dele (até o próximo texto).
  function notasDe(blocos) {
    const notas = [];
    for (const b of blocos || []) {
      if (b.tipo === 'texto') notas.push({ texto: String(b.texto || ''), fotos: [] });
      else { if (!notas.length) notas.push({ texto: '', fotos: [] }); notas[notas.length - 1].fotos.push(b); }
    }
    return notas.filter((n) => n.texto.trim() || n.fotos.length);
  }

  function montar(op) {
    op = op || {};
    const r = op.relatorio || {};
    const fotos = op.fotos || {};
    const cliente = op.cliente || {};
    const logo = srcSeguro(op.logo);
    let nFoto = 0; let entraram = 0;
    const notas = notasDe(r.blocos);
    const temTexto = notas.some((n) => n.texto.trim());
    const regs = notas.map((n, i) => {
      const fotosHtml = n.fotos.map((b) => {
        nFoto++;
        const src = srcSeguro(fotos[b.id]);
        if (src) entraram++;
        const leg = `Foto ${String(nFoto).padStart(2, '0')}${temTexto && notas.length > 1 ? ` — registro ${i + 1}` : ''}${b.legenda ? `<br>${esc(b.legenda)}` : ''}`;
        return src ? `<div class="foto"><div class="img"><img src="${esc(src)}" alt=""></div><div class="leg">${leg}</div></div>`
          : `<div class="foto sem"><div class="img">foto não disponível</div><div class="leg">${leg}</div></div>`;
      }).join('');
      const tituloReg = temTexto && notas.length > 1 ? `<div class="reg-n">Registro ${i + 1}</div>` : '';
      return `<div class="reg">${tituloReg}${n.texto.trim() ? `<p class="reg-texto">${esc(n.texto.replace(/\s+$/, ''))}</p>` : ''}${fotosHtml ? `<div class="fotos">${fotosHtml}</div>` : ''}</div>`;
    }).join('');

    const linhas = [];
    const linha = (rotulo, valor) => { if (valor) linhas.push(`<tr><th>${rotulo}</th><td>${esc(valor)}</td></tr>`); };
    linha('Projeto', op.nomeProjeto);
    linha('Data', [dataBR(r.data), r.hora].filter(Boolean).join(' · '));
    linha('Tempo', CLIMA[r.clima] || '');
    if (r.enviado) linha('Situação', `Enviado em ${dataHoraBR(r.enviadoEm)}${r.corrigidoEm ? ` · corrigido em ${dataHoraBR(r.corrigidoEm)}` : ''}`);

    const tituloSecao = temTexto ? 'Registros da visita' : 'Registro fotográfico';
    const corpo = `<table class="rel"><thead><tr><td>
      <div class="cab">
        <div class="cab-esq">${logo ? `<img class="logo" src="${esc(logo)}" alt="">` : ''}${op.nomeEscritorio ? `<div class="escr">${esc(op.nomeEscritorio)}</div>` : ''}</div>
        <div class="cab-dir"><div class="tit">Relatório de visita de obra</div><div class="num">Nº ${numero3(r.numero)} · ${esc(dataBR(r.data))}</div></div>
      </div></td></tr></thead><tbody><tr><td>
      ${(typeof module !== 'undefined' && module.exports ? (() => { try { return require('../renderer/ficha-cliente'); } catch (e) { return require('./ficha-cliente'); } })() : raiz.FichaCliente).html(cliente)}
      ${linhas.length ? `<table class="ident">${linhas.join('')}</table>` : ''}
      ${regs ? `<div class="secao"><h2>${tituloSecao}</h2>${regs}</div>` : '<p class="vazio">Relatório sem anotações nem fotos.</p>'}
      <div class="assin"><div>Responsável técnico</div><div>Ciente</div></div>
    </td></tr></tbody></table>`;
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório ${numero3(r.numero)} — ${esc(op.nomeProjeto || '')}</title><style>${CSS}</style></head><body>${corpo}</body></html>`;
    return { css: CSS, corpo, html, fotos: entraram };
  }

  // Vários relatórios num arquivo só (relatório semanal): cada um começa numa folha, do mais antigo ao mais novo.
  function montarVarios(ops) {
    const partes = ops.slice().sort((a, b) => (a.relatorio.numero || 0) - (b.relatorio.numero || 0)).map(montar);
    const corpo = partes.map((m, i) => (i ? `<div style="break-before:page;page-break-before:always">${m.corpo}</div>` : m.corpo)).join('');
    const nome = (ops[0] && ops[0].nomeProjeto) || '';
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatórios de obra — ${esc(nome)}</title><style>${CSS}</style></head><body>${corpo}</body></html>`;
    return { css: CSS, corpo, html, fotos: partes.reduce((s, m) => s + m.fotos, 0) };
  }
  function nomeDeVarios(nomeProjeto, relatorios) {
    const datas = relatorios.map((r) => r.data).filter(Boolean).sort();
    return `${nomeProjeto || 'Projeto'} - Relatórios de obra - ${dataBR(datas[0]).replace(/\//g, '-')} a ${dataBR(datas[datas.length - 1]).replace(/\//g, '-')}`
      .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function nomeDoArquivo(nomeProjeto, relatorio) {
    return `${nomeProjeto || 'Projeto'} - Relatório de obra ${numero3(relatorio && relatorio.numero)} - ${String((relatorio && relatorio.data) || '')}`
      .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function rodape(nomeProjeto, relatorio) {
    return `<div style="font-size:7.5px;color:#666;width:100%;padding:0 12mm;font-family:Arial,sans-serif"><div style="display:flex;justify-content:space-between"><span>${esc(nomeProjeto || '')} — ${relatorio ? `Relatório de visita de obra nº ${numero3(relatorio.numero)}` : 'Relatórios de visita de obra'}</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div></div>`;
  }

  const api = { montar, montarVarios, nomeDeVarios, nomeDoArquivo, rodape, notasDe, srcSeguro, CLIMA };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.ObraRelatorioPdf = api;
})(typeof window !== 'undefined' ? window : this);
