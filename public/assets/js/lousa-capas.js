// Capas e roteiro da apresentação do Projeto criativo (lousa). Mesmo estilo do PDF das imagens (imagens-pdf.js): capa do projeto com uma foto
// em preto e branco de um lado, e uma capa por ambiente (a foto de capa em tela cheia ou, sem ela, só o nome em tipografia).
// As capas são DESENHADAS no canvas da lousa: zoom, riscos e print valem nelas, e o texto sai nítido em qualquer tamanho.
(function (raiz) {
  'use strict';

  const LARGURA = 1500, ALTURA = 1000; // medidas do desenho (a lousa amplia o que precisar)
  const dois = (n) => String(n).padStart(2, '0');
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataPorExtenso = (d) => `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;

  // ---------- roteiro (puro, testável) ----------
  // Ordem: capa do projeto, plantas, e cada ambiente com a sua capa seguida das imagens (360° entra como página que gira). `grupo` é o título na coluna de miniaturas.
  function montarRoteiro({ nomeProjeto, escritorio, logoUrl, plantas, ambientes, nomeDaFoto, quando }) {
    const nome = nomeDaFoto || ((f) => f.nomeExibicao);
    const comFotos = (ambientes || []).map((a) => ({ ...a, fotos: a.fotos || [] })).filter((a) => a.fotos.length);
    const daPlanta = (plantas || []).map((p) => ({ chave: 'planta_' + p.id, rotulo: 'Planta - ' + (p.nome || 'baixa'), tipo: 'imagem', url: p.url, grupo: 'Plantas' }));
    const temAmbienteDeVerdade = comFotos.some((a) => a.id);
    const itens = [];
    const totalImagens = comFotos.reduce((s, a) => s + a.fotos.length, 0);
    if (totalImagens) {
      const todas = comFotos.flatMap((a) => a.fotos);
      const primeira = todas.find((f) => f.tipo !== '360') || todas[0];
      itens.push({
        chave: 'capa_projeto', rotulo: 'Capa do projeto', tipo: 'capa', grupo: 'Início',
        capa: {
          modelo: 'projeto', titulo: String(nomeProjeto || '').trim(), escritorio: String(escritorio || '').trim(),
          rodape: [dataPorExtenso(quando || new Date()), temAmbienteDeVerdade ? plural(comFotos.length, 'ambiente', 'ambientes') : '', plural(totalImagens, 'imagem', 'imagens')].filter(Boolean).join(' · ')
        },
        imagem: { chave: 'foto_' + primeira.id, url: primeira.url },
        logo: logoUrl ? { chave: 'logo', url: logoUrl } : null
      });
    }
    itens.push(...daPlanta);
    comFotos.forEach((a, i) => {
      // sem nenhum ambiente criado, as imagens soltas entram direto (uma capa "Outras fotos" não diria nada)
      if (temAmbienteDeVerdade) {
        itens.push({
          chave: 'capa_' + (a.id || 'soltas'), rotulo: 'Capa - ' + a.nome, tipo: 'capa', grupo: a.nome,
          capa: { modelo: 'ambiente', titulo: a.nome, rotulo: 'Ambiente ' + dois(i + 1), rodape: plural(a.fotos.length, 'imagem', 'imagens') },
          imagem: a.moodUrl ? { chave: 'mood_' + a.id, url: a.moodUrl } : null,
          logo: null
        });
      }
      a.fotos.forEach((f) => itens.push({ chave: 'foto_' + f.id, rotulo: a.nome + ' - ' + nome(f), tipo: f.tipo === '360' ? '360' : 'imagem', url: f.url, grupo: temAmbienteDeVerdade ? a.nome : 'Imagens' }));
    });
    return itens;
  }

  // Quebra o texto em linhas que cabem na largura (`medir(texto)` devolve a largura). Palavra maior que a linha fica sozinha.
  function quebrarLinhas(medir, texto, largura) {
    const linhas = []; let atual = '';
    String(texto || '').split(/\s+/).filter(Boolean).forEach((p) => {
      const junto = atual ? atual + ' ' + p : p;
      if (atual && medir(junto) > largura) { linhas.push(atual); atual = p; } else atual = junto;
    });
    if (atual) linhas.push(atual);
    return linhas;
  }
  // Maior letra em que o título cabe em até `maxLinhas` linhas dentro da largura. -> { tamanho, linhas }
  function ajustarTitulo(medirCom, texto, largura, maior, menor, maxLinhas) {
    for (let t = maior; ; t -= 4) {
      const medir = medirCom(t);
      const linhas = quebrarLinhas(medir, texto, largura);
      if (t - 4 < menor || (linhas.length <= maxLinhas && linhas.every((l) => medir(l) <= largura))) return { tamanho: t, linhas: linhas.slice(0, maxLinhas) };
    }
  }

  // ---------- desenho (só no navegador) ----------
  const FONTE = "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  function letra(ctx, peso, tamanho, espaco) { ctx.font = `${peso} ${tamanho}px ${FONTE}`; if ('letterSpacing' in ctx) ctx.letterSpacing = (espaco || 0) + 'px'; }
  // `limite` encolhe a linha que ainda passar da largura (nome com uma palavra enorme).
  function texto(ctx, t, x, y, cor, limite) { ctx.fillStyle = cor; if (limite) ctx.fillText(t, x, y, limite); else ctx.fillText(t, x, y); }
  function cobrindo(ctx, img, x, y, w, h) {
    const f = Math.max(w / img.w, h / img.h), sw = w / f, sh = h / f;
    ctx.drawImage(img.bmp, (img.w - sw) / 2, (img.h - sh) / 2, sw, sh, x, y, w, h);
  }
  function fio(ctx, x, y, w) { ctx.fillStyle = '#c9ad6e'; ctx.fillRect(x, y, w, 2); }
  function titulo(ctx, t, largura, maior, menor, peso, espacoPorTamanho) {
    return ajustarTitulo((tam) => { letra(ctx, peso, tam, tam * espacoPorTamanho); return (s) => ctx.measureText(s).width; }, t, largura, maior, menor, 3);
  }

  function pintarProjeto(ctx, c, foto, logo) {
    ctx.fillStyle = '#1b1c1e'; ctx.fillRect(0, 0, LARGURA, ALTURA);
    const larguraFoto = foto ? 690 : 0;
    if (foto) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, larguraFoto, ALTURA); ctx.clip();
      cobrindo(ctx, foto, 0, 0, larguraFoto, ALTURA);
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, larguraFoto, ALTURA); // preto e branco (sem `filter`, que o Safari não tem)
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, larguraFoto, ALTURA);
      const g = ctx.createLinearGradient(larguraFoto * 0.7, 0, larguraFoto, 0); g.addColorStop(0, 'rgba(27,28,30,0)'); g.addColorStop(1, 'rgba(27,28,30,.55)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, larguraFoto, ALTURA); ctx.restore();
    }
    const meio = larguraFoto + (LARGURA - larguraFoto) / 2, largura = 680;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const t = titulo(ctx, c.titulo, largura, 92, 44, 800, 0);
    const altoLogo = logo ? Math.min(190, logo.h * Math.min(520 / logo.w, 190 / logo.h)) : 0;
    const altoBloco = (logo ? altoLogo + 70 : 0) + 120 + t.linhas.length * t.tamanho * 1.08 + 70;
    let y = Math.max(60, (900 - altoBloco) / 2 + 20);
    if (logo) { const w = logo.w * (altoLogo / logo.h); ctx.drawImage(logo.bmp, meio - w / 2, y, w, altoLogo); y += altoLogo + 70; }
    letra(ctx, 300, 28, 13); texto(ctx, 'APRESENTAÇÃO', meio, y + 28, '#cdb67a');
    fio(ctx, meio - 75, y + 62, 150); y += 120;
    letra(ctx, 800, t.tamanho, 0);
    t.linhas.forEach((l) => { y += t.tamanho * 1.08; texto(ctx, l, meio, y - t.tamanho * 0.2, '#ffffff', largura); });
    letra(ctx, 400, 19, 2.5); texto(ctx, c.rodape.toUpperCase(), meio, y + 62, '#9a9a9a', largura);
    if (c.escritorio) {
      ctx.fillStyle = '#3d3f43'; ctx.fillRect(meio - largura / 2, 902, largura, 1);
      letra(ctx, 400, 20, 0.6); texto(ctx, 'Projeto por: ' + c.escritorio, meio, 944, '#c9c9c9', largura);
    }
  }

  function pintarAmbiente(ctx, c, foto) {
    const espaco = 0.08;
    if (foto) {
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, LARGURA, ALTURA);
      cobrindo(ctx, foto, 0, 0, LARGURA, ALTURA);
      const g = ctx.createLinearGradient(0, ALTURA, 0, 0); g.addColorStop(0, 'rgba(0,0,0,.76)'); g.addColorStop(0.38, 'rgba(0,0,0,.36)'); g.addColorStop(0.68, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, LARGURA, ALTURA);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const t = titulo(ctx, c.titulo.toUpperCase(), 1300, 84, 40, 300, espaco);
      const passo = t.tamanho * 1.14, ultima = 810, primeira = ultima - (t.linhas.length - 1) * passo;
      letra(ctx, 400, 24, 8); texto(ctx, c.rotulo.toUpperCase(), 100, primeira - t.tamanho - 14, 'rgba(255,255,255,.84)');
      letra(ctx, 300, t.tamanho, t.tamanho * espaco);
      t.linhas.forEach((l, i) => texto(ctx, l, 100, primeira + i * passo, '#ffffff', 1300));
      fio(ctx, 100, ultima + 40, 130);
      letra(ctx, 400, 24, 2.4); texto(ctx, c.rodape, 100, ultima + 92, 'rgba(255,255,255,.82)');
      return;
    }
    ctx.fillStyle = '#efe9dd'; ctx.fillRect(0, 0, LARGURA, ALTURA);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const t = titulo(ctx, c.titulo.toUpperCase(), 1250, 92, 40, 300, espaco);
    const passo = t.tamanho * 1.14, altoBloco = 90 + t.linhas.length * passo + 120;
    let y = (ALTURA - altoBloco) / 2;
    letra(ctx, 400, 24, 8); texto(ctx, c.rotulo.toUpperCase(), LARGURA / 2, y + 24, '#8f7a45'); y += 90;
    letra(ctx, 300, t.tamanho, t.tamanho * espaco);
    t.linhas.forEach((l) => { y += passo; texto(ctx, l, LARGURA / 2, y - t.tamanho * 0.2, '#232323', 1250); });
    fio(ctx, LARGURA / 2 - 65, y + 34, 130);
    letra(ctx, 400, 24, 2.4); texto(ctx, c.rodape, LARGURA / 2, y + 90, '#7b7567');
  }

  // A capa é escura: logo escuro vira branco (como no PDF). Só mexe no que o navegador deixa ler.
  function logoClaro(logo) {
    const c = document.createElement('canvas'); const f = Math.min(1, 900 / Math.max(logo.w, logo.h));
    c.width = Math.max(1, Math.round(logo.w * f)); c.height = Math.max(1, Math.round(logo.h * f));
    const ctx = c.getContext('2d'); ctx.drawImage(logo.bmp, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let soma = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { soma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
    if (!(n > 0 && soma / n > 200)) { ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    return { bmp: c, w: c.width, h: c.height };
  }

  // Monta a "fonte" de uma capa. `carregar(ref)` traz uma imagem ({ bmp, w, h, protegida }); se falhar, a capa sai sem ela.
  async function fonteDaCapa(item, carregar) {
    const tentar = async (ref) => { if (!ref) return null; try { return await carregar(ref); } catch (e) { return null; } };
    const [foto, bruto] = await Promise.all([tentar(item.imagem), tentar(item.logo)]);
    let logo = null;
    if (bruto && !bruto.protegida) { try { logo = logoClaro(bruto); } catch (e) { logo = null; } }
    try { if (document.fonts) await Promise.all([300, 400, 800].map((p) => document.fonts.load(`${p} 40px Inter`))); } catch (e) { /* usa a fonte do sistema */ }
    return {
      tipo: 'capa', w: LARGURA, h: ALTURA, incompleta: !!(item.imagem && !foto),
      pintar: (ctx, w, h) => { ctx.save(); ctx.scale(w / LARGURA, h / ALTURA); if (item.capa.modelo === 'projeto') pintarProjeto(ctx, item.capa, foto, logo); else pintarAmbiente(ctx, item.capa, foto); ctx.restore(); }
    };
  }

  const api = { montarRoteiro, quebrarLinhas, ajustarTitulo, fonteDaCapa };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  raiz.LousaCapas = api;
})(typeof window !== 'undefined' ? window : globalThis);
