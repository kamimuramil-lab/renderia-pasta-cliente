// A página que o CLIENTE abre: /pedido/<link> (pedido de orçamento) e /ficha/<link> (dados para o contrato).
// Só envia: não mostra nada do que já foi mandado. As regras de cada campo são de conferir.js (as mesmas do servidor).
(function () {
  'use strict';
  const C = window.Conferir;
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pagina = document.getElementById('pagina');
  const partes = window.location.pathname.split('/').filter(Boolean);
  const tipo = partes[0] === 'ficha' ? 'ficha' : 'pedido';
  const rota = `/api/publico/${tipo}/${encodeURIComponent(partes[1] || '')}`;
  let CAMPOS = tipo === 'ficha' ? C.FICHA : C.PEDIDO, arquivos = 'sim'; // no pedido, o escritório escolhe os campos (abrir())
  const MAX_ARQUIVOS = tipo === 'ficha' ? 3 : 5;
  const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  let logoClaro = false; // logo claro e transparente some no papel branco: ganha uma faixa escura
  let capa = null, listas = {}, enviando = false, mexeu = false;
  let jaTemos = new Set(); // 2º cadastro: o que o cliente já respondeu no 1º (só os nomes dos campos; o valor fica no servidor)
  const NOMES = { nome: 'nome', fone: 'telefone', email: 'e-mail', obra: 'endereço da obra', nasc: 'data de nascimento' };

  const folha = (dentro) => `<div class="folha">${capa && capa.logo ? `<div class="logo${logoClaro ? ' claro' : ''}"><img src="${esc(capa.logo)}" alt="${esc(capa.escritorio || '')}"></div>` : ''}${capa && capa.escritorio ? `<div class="escritorio">${esc(capa.escritorio)}</div>` : ''}${dentro}</div>`;
  const recado = (titulo, texto, botao) => { pagina.innerHTML = folha(`<h1>${esc(titulo)}</h1><p>${esc(texto)}</p>${botao || ''}`); window.scrollTo(0, 0); };

  function campo(c, valor) {
    const id = 'f-' + c.n;
    const comum = `id="${id}" name="${c.n}"${c.ob ? ' aria-required="true"' : ''}`;
    const extra = `${c.mascara ? ` data-mascara="${c.mascara}"` : ''}${c.auto ? ` autocomplete="${c.auto}"` : ''}${c.modo ? ` inputmode="${c.modo}"` : ''}`;
    const v = esc(valor || '');
    const controle = c.lista
      ? `<select ${comum}><option value="">escolher</option>${(listas[c.lista] || []).map((o) => `<option${o === valor ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : c.texto ? `<textarea ${comum} rows="4" maxlength="${c.max}">${v}</textarea>`
        : `<input ${comum} type="${c.tipo || 'text'}" value="${v}" maxlength="${c.tipo ? '' : c.max}"${extra}>`;
    return `<div class="campo" data-campo="${c.n}"><label for="${id}">${esc(c.t)}${c.ob ? '' : ' <span class="opc">(se quiser)</span>'}</label>${controle}${c.dica ? `<div class="dica">${esc(c.dica)}</div>` : ''}<div class="erro" id="e-${c.n}" hidden></div></div>`;
  }

  function formulario(iniciais = {}, aviso = '') {
    mexeu = false;
    const ficha = tipo === 'ficha';
    const titulo = ficha ? 'Ficha para o contrato' : 'Vamos começar o seu projeto?';
    const texto = ficha
      ? 'Precisamos destes dados para preparar o contrato. Eles ficam guardados com o escritório e não aparecem em nenhum link.'
      : capa.texto;
    const rotuloArquivo = ficha ? 'Foto do documento' : 'Fotos, plantas ou referências';
    const dicaArquivo = ficha ? 'RG e CPF, ou CNH. Empresa: cartão do CNPJ. Foto ou PDF, até 3 arquivos.' : 'Fotos ou PDF, até 5 arquivos de 10 MB.';
    pagina.innerHTML = folha(`<h1>${titulo}</h1>${texto ? `<p>${esc(texto)}</p>` : ''}${aviso ? `<p class="aviso" role="status">${esc(aviso)}</p>` : ''}
      <form novalidate>${CAMPOS.map((c) => campo(c, iniciais[c.n])).join('')}
        <div class="campo" data-campo="arquivos"${arquivos === 'nao' ? ' hidden' : ''}><label for="f-arq">${rotuloArquivo}${arquivos === 'ob' ? '' : ' <span class="opc">(se quiser)</span>'}</label><input id="f-arq" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple><div class="dica">${dicaArquivo}</div><div class="arquivos" id="lista-arq"></div><div class="erro" id="e-arquivos" hidden></div></div>
        ${ficha ? '<p class="aviso" id="ja-temos" role="status" hidden></p>' : ''}
        <div class="pote" aria-hidden="true"><label>Não preencha</label><input name="site" tabindex="-1" autocomplete="off"></div>
        <div class="erro" id="e-geral" role="alert" hidden></div>
        <div class="botoes">${ficha ? '<button type="submit" name="mais" value="1">Enviar e cadastrar outra pessoa</button><button type="submit" class="pri">Enviar</button>' : '<button type="submit" class="pri">Solicitar proposta</button>'}</div>
      </form>`);
    pintarObrigatorios();
  }

  const valorDe = (n) => { const el = pagina.querySelector(`[name="${n}"]`); return el ? el.value : ''; };
  const ehFilho = () => tipo === 'ficha' && valorDe('papel') === 'Filho(a)';
  const escondido = (c) => tipo === 'ficha' && jaTemos.has(c.n) && valorDe('papel') === C.PAPEIS[0];
  // para filho(a) só nome e nascimento são obrigatórios: os outros passam a "se quiser"
  function pintarObrigatorios() {
    if (tipo !== 'ficha') return;
    for (const c of CAMPOS) { const caixa = pagina.querySelector(`[data-campo="${c.n}"]`); if (caixa) caixa.hidden = escondido(c); }
    const ja = pagina.querySelector('#ja-temos'), quais = CAMPOS.filter(escondido).map((c) => NOMES[c.n] || c.t);
    if (ja) {
      ja.hidden = !quais.length;
      ja.textContent = quais.length ? `Do seu primeiro cadastro já temos: ${quais.length > 1 ? quais.slice(0, -1).join(', ') + ' e ' + quais[quais.length - 1] : quais[0]}. Preencha só o que falta.` : '';
      if (quais.length) pagina.querySelector('[data-campo="papel"]').after(ja);
    }
    const filho = ehFilho();
    for (const c of CAMPOS) {
      if (!c.ob || c.sempre) continue;
      const rotulo = pagina.querySelector(`[data-campo="${c.n}"] label`);
      rotulo.innerHTML = `${esc(c.t)}${filho ? ' <span class="opc">(se quiser)</span>' : ''}`;
      if (filho) mostrarErro(c.n, '');
    }
  }
  function mostrarErro(nome, frase) {
    const caixa = pagina.querySelector('#e-' + nome);
    if (!caixa) return;
    caixa.textContent = frase;
    caixa.hidden = !frase;
    const el = pagina.querySelector(`[name="${nome}"]`);
    if (el) { if (frase) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'e-' + nome); } else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); } }
  }
  const conferirUm = (c) => {
    const el = pagina.querySelector(`[name="${c.n}"]`);
    // data escrita pela metade: o campo devolve vazio, mas não está vazio
    const frase = el.validity && el.validity.badInput ? 'Confira a data.' : C.conferirCampo(c, el.value, { hoje: hoje(), listas, filho: ehFilho() });
    mostrarErro(c.n, frase);
    return !frase;
  };

  // foto grande do celular é reduzida antes de enviar
  async function reduzir(f) {
    if (!/^image\//.test(f.type) || f.size < 1.5 * 1024 * 1024 || !window.createImageBitmap) return f;
    try {
      const img = await window.createImageBitmap(f, { imageOrientation: 'from-image' });
      const escala = Math.min(1, 2400 / Math.max(img.width, img.height));
      const tela = document.createElement('canvas');
      tela.width = Math.round(img.width * escala);
      tela.height = Math.round(img.height * escala);
      const ctx = tela.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, tela.width, tela.height);
      ctx.drawImage(img, 0, 0, tela.width, tela.height);
      const b = await new Promise((r) => tela.toBlob(r, 'image/jpeg', 0.88));
      img.close();
      return b && b.size < f.size ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
    } catch (e) { return f; }
  }

  async function enviar(form, outraPessoa) {
    const erroGeral = form.querySelector('#e-geral');
    erroGeral.hidden = true;
    const ruins = CAMPOS.filter((c) => !escondido(c) && !conferirUm(c));
    const escolhidos = [...form.querySelector('#f-arq').files];
    const faltaArquivo = arquivos === 'ob' && !escolhidos.length;
    mostrarErro('arquivos', faltaArquivo ? 'Envie pelo menos um arquivo.' : escolhidos.length > MAX_ARQUIVOS ? `São no máximo ${MAX_ARQUIVOS} arquivos.` : '');
    if (ruins.length) { const el = form.querySelector(`[name="${ruins[0].n}"]`); el.focus(); el.scrollIntoView({ block: 'center' }); return; }
    if (faltaArquivo || escolhidos.length > MAX_ARQUIVOS) { form.querySelector('#f-arq').focus(); return; }
    const botoes = [...form.querySelectorAll('button')];
    botoes.forEach((b) => { b.disabled = true; });
    const corpo = new FormData();
    for (const c of CAMPOS) corpo.append(c.n, valorDe(c.n).trim());
    corpo.append('site', valorDe('site'));
    for (const f of escolhidos) { const r = await reduzir(f); corpo.append('arquivos', r, r.name); }
    let resposta = null, j = {};
    try {
      resposta = await fetch(rota, { method: 'POST', body: corpo, cache: 'no-store' });
      j = await resposta.json();
    } catch (e) { /* sem rede ou sem corpo */ }
    botoes.forEach((b) => { b.disabled = false; });
    if (!resposta || !resposta.ok) {
      // o servidor não tinha o que pensávamos (outra pessoa já entrou como cliente em contrato): mostra tudo de novo
      if (j.erros && Object.keys(j.erros).some((n) => jaTemos.has(n))) { jaTemos = new Set(); pintarObrigatorios(); }
      if (j.erros) for (const [n, frase] of Object.entries(j.erros)) mostrarErro(n, frase);
      erroGeral.textContent = j.erro || 'Sem conexão: nada foi enviado. O que você escreveu continua aqui; tente de novo.';
      erroGeral.hidden = false;
      return;
    }
    mexeu = false;
    if (valorDe('papel') === C.PAPEIS[0]) jaTemos = new Set(); // vale só para o primeiro cliente em contrato
    if (outraPessoa) {
      // o que costuma ser igual para a família já vem escrito
      const manter = { obra: valorDe('obra'), end: valorDe('end'), cep: valorDe('cep') };
      const nome = valorDe('nome');
      formulario(manter, `${nome} foi enviado(a). Agora preencha a próxima pessoa.`);
      window.scrollTo(0, 0);
      return;
    }
    if (tipo === 'ficha') recado('Recebido, obrigado!', 'O escritório vai preparar o contrato e enviar para a sua assinatura.');
    else recado('Muito obrigado!', 'Recebemos o seu pedido. Em breve entraremos em contato.');
  }

  pagina.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (enviando) return;
    enviando = true;
    try { await enviar(ev.target, !!(ev.submitter && ev.submitter.value)); } finally { enviando = false; }
  });
  pagina.addEventListener('input', (ev) => {
    mexeu = true;
    const el = ev.target, c = CAMPOS.find((x) => x.n === el.name);
    if (!c) return;
    if (el.hasAttribute('aria-invalid')) conferirUm(c); // corrigindo: o aviso some assim que ficar certo
  });
  pagina.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.id === 'f-arq') {
      const nomes = [...el.files].map((f) => f.name);
      pagina.querySelector('#lista-arq').textContent = nomes.join(', ');
      mostrarErro('arquivos', nomes.length > MAX_ARQUIVOS ? `São no máximo ${MAX_ARQUIVOS} arquivos.` : '');
      return;
    }
    if (el.name === 'papel') pintarObrigatorios();
    const c = CAMPOS.find((x) => x.n === el.name);
    if (c && String(el.value).trim()) conferirUm(c);
  });
  window.addEventListener('beforeunload', (ev) => { if (mexeu) { ev.preventDefault(); ev.returnValue = ''; } });

  // o logo é claro e sem fundo? (média da luz só dos pontos que aparecem). Qualquer falha = deixa como está
  function verLogo(url) {
    return new Promise((pronto) => {
      const img = new Image(), fim = (v) => { clearTimeout(limite); pronto(v); }, limite = setTimeout(() => pronto(false), 4000);
      img.onerror = () => fim(false);
      img.onload = () => {
        try {
          const f = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight)), t = document.createElement('canvas');
          t.width = Math.max(1, Math.round(img.naturalWidth * f)); t.height = Math.max(1, Math.round(img.naturalHeight * f));
          const g = t.getContext('2d'); g.drawImage(img, 0, 0, t.width, t.height);
          const p = g.getImageData(0, 0, t.width, t.height).data;
          let luz = 0, cheio = 0, vazio = 0;
          for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 40) { vazio++; continue; } luz += p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114; cheio++; }
          fim(cheio > 0 && vazio > (cheio + vazio) * 0.05 && luz / cheio > 170);
        } catch (e) { fim(false); }
      };
      img.src = url;
    });
  }

  async function abrir() {
    let r = null, j = {};
    try { r = await fetch(rota, { cache: 'no-store' }); j = await r.json(); } catch (e) { /* abaixo */ }
    if (!r || !r.ok) {
      recado('Não consegui abrir', (j && j.erro) || 'Confira a conexão e tente de novo.', '<div class="botoes"><button type="button" class="pri" id="denovo">Tentar de novo</button></div>');
      document.getElementById('denovo').addEventListener('click', () => window.location.reload());
      return;
    }
    capa = j;
    listas = tipo === 'ficha' ? { papeis: capa.papeis } : { tipos: capa.tipos, como: capa.como };
    jaTemos = new Set(Array.isArray(capa.jaTemos) ? capa.jaTemos : []);
    if (tipo === 'pedido') { CAMPOS = C.camposDoPedido(capa.campos).filter((c) => !c.fora); arquivos = C.situacaoDoCampo(C.ARQUIVOS, capa.campos); }
    if (capa.logo) logoClaro = await verLogo(capa.logo);
    if (capa.escritorio) document.title = capa.escritorio;
    formulario({}, tipo === 'ficha' && capa.enviados ? 'Já recebemos um cadastro por este link. Preencha aqui só quem ainda falta.' : '');
  }
  abrir();
})();
