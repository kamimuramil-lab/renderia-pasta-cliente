// Post do Instagram pedido pelo celular. /post?c=<link do dashboard>&p=<projetoId> (sessão do dashboard).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const LINK = params.get('c');
  const PROJETO = params.get('p');
  const BASE = `/api/dashboard/${encodeURIComponent(LINK)}/projetos/${encodeURIComponent(PROJETO)}/post`;
  const NOMES_PROVEDOR = { google: 'Nano Banana (Google)', magnific: 'Magnific' };
  const ESTADOS = { esperando: 'Esperando um computador', fazendo: 'Fazendo', pronto: 'Pronto', erro: 'Não deu certo' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const novaChave = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const ui = { dados: null, formato: 'carrossel', quantidade: 3, proporcao: '4:5', semCusto: true, ritmo: null, fotos: [], chave: novaChave(), retrato: '', enviando: false, arquivos: new Map(), timer: null, aba: null };

  function erroGeral(texto, entrar) {
    $('tela').classList.add('escondido');
    $('erroGeral').classList.remove('escondido');
    $('textoErroGeral').textContent = texto;
    $('linkEntrar').classList.toggle('escondido', !entrar);
    $('linkEntrar').href = `/dashboard?c=${encodeURIComponent(LINK)}&abrir=post&p=${encodeURIComponent(PROJETO)}`;
  }
  async function chamar(metodo, caminho, corpo) {
    let token = ''; try { token = localStorage.getItem('renderia_dash_token_' + LINK) || ''; } catch (e) { /* sem armazenamento */ }
    const r = await fetch(BASE + (caminho || ''), { method: metodo, headers: { 'Content-Type': 'application/json', 'x-dashboard-token': token }, body: corpo ? JSON.stringify(corpo) : undefined });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(json.erro || 'Não consegui falar com o servidor.'); e.status = r.status; throw e; }
    return json;
  }

  async function enviarArquivo(caminho, forma) {
    let token = ''; try { token = localStorage.getItem('renderia_dash_token_' + LINK) || ''; } catch (e) { /* sem armazenamento */ }
    const r = await fetch(BASE + caminho, { method: 'POST', headers: { 'x-dashboard-token': token }, body: forma });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(json.erro || 'Não consegui enviar a capa.');
    return json;
  }

  const chips = (id, opcoes, atual, aoEscolher) => {
    $(id).innerHTML = opcoes.map(([v, nome]) => `<button type="button" class="pp-chip${v === atual ? ' on' : ''}" data-v="${v}" aria-pressed="${v === atual}">${nome}</button>`).join('');
    $(id).onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { aoEscolher(opcoes.find((o) => String(o[0]) === b.dataset.v)[0]); desenharFormulario(); } };
  };
  const maximo = () => (ui.formato === 'foto' ? 1 : ui.formato === 'video' ? 6 : ui.quantidade);
  const ehVideo = () => ui.formato === 'video';
  // um take por foto; a duração é uma previsão (a I.A. pode devolver alguns décimos a mais)
  const takes = () => ui.fotos.map(() => ({ semCusto: ui.semCusto }));
  const provedoresAgora = () => Object.keys(ehVideo() ? ui.dados.video || {} : ui.dados.provedores);

  function modelos() { const p = ehVideo() ? null : ui.dados.provedores[$('selProvedor').value]; return p ? p.modelos : []; }
  // Refazer usa o MESMO gerador do post, não o que estiver marcado em "Novo post". Post antigo, sem essa informação:
  // Magnific se houver (créditos já comprados), nunca o Google sem necessidade.
  function geradorParaRefazer(doPost) {
    const tem = (p) => !!(ui.dados.provedores[p] && ui.dados.provedores[p].modelos.length);
    const provedor = [doPost, 'magnific', 'google'].find((p) => p && tem(p));
    if (!provedor) return { provedor: null, modelo: null, trocou: false };
    const lista = ui.dados.provedores[provedor].modelos;
    const escolhido = $('selProvedor').value === provedor ? lista.find((x) => x.id === $('selModelo').value) : null;
    return { provedor, modelo: escolhido || lista[0], trocou: !!doPost && doPost !== provedor };
  }
  function desenharPreco() {
    if (ehVideo()) {
      const n = ui.fotos.length, brl = (ui.dados.video || {})[$('selProvedor').value];
      $('preco').textContent = !provedoresAgora().length ? 'Nenhum computador no ar agora sabe fazer vídeo. Abra a versão mais nova do RENDERIA num computador que tenha este projeto.'
        : (ui.semCusto ? 'O vídeo é sem custo. Só o plano e a legenda usam alguns centavos do Google.'
          : (!n ? 'Marque as fotos para ver o preço.' : (typeof brl === 'number' ? `Custo previsto: até R$ ${(brl * n).toFixed(2).replace('.', ',')} no Google (${n} vídeo(s) de 5 segundos), mais alguns centavos do plano e da legenda.` : `Gasta créditos da Magnific (${n} vídeo(s) de 5 segundos), mais alguns centavos do Google no plano e na legenda.`)));
      return;
    }
    const m = modelos().find((x) => x.id === $('selModelo').value);
    const n = maximo();
    // com menos fotos que imagens, a I.A. completa com closes: dizer quantos antes de pagar
    const closes = ui.fotos.length ? n - ui.fotos.length : 0;
    const mistura = closes > 0 ? ` Serão ${ui.fotos.length} foto(s) sua(s) e ${closes} close(s) criado(s) pela I.A.` : '';
    $('preco').textContent = !m ? '' : ($('selProvedor').value === 'magnific'
      ? 'Gasta créditos da Magnific, mais um pequeno custo do Google no plano e na legenda.'
      : (m.brl === null ? 'Gasta créditos do Google.' : `Custo previsto: até R$ ${(m.brl * n).toFixed(2).replace('.', ',')} (${n} imagem(ns); foto que já está no formato não gasta).`)) + mistura;
  }
  function desenharFormulario() {
    chips('chipsFormato', [['foto', 'Foto única'], ['carrossel', 'Carrossel'], ['video', 'Vídeo']], ui.formato, (v) => { ui.formato = v; });
    $('blocoQuantidade').classList.toggle('escondido', ui.formato !== 'carrossel');
    [['blocoProporcao', !ehVideo()], ['blocoModo', ehVideo()], ['blocoDuracao', ehVideo()], ['blocoCapa', !ehVideo()], ['blocoModelo', !ehVideo()], ['blocoProvedor', !ehVideo() || !ui.semCusto]].forEach(([id, ver]) => $(id).classList.toggle('escondido', !ver));
    chips('chipsQuantidade', [2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, String(n)]), ui.quantidade, (v) => { ui.quantidade = v; });
    chips('chipsProporcao', [['4:5', 'Retrato 4:5'], ['1:1', 'Quadrado'], ['3:4', '3:4']], ui.proporcao, (v) => { ui.proporcao = v; });
    ui.fotos = ui.fotos.filter((id) => ui.dados.fotos.some((f) => f.id === id)).slice(0, maximo());
    $('contagem').textContent = ui.fotos.length;
    [...$('fotos').querySelectorAll('[data-foto]')].forEach((b) => {
      const n = ui.fotos.indexOf(b.dataset.foto);
      b.classList.toggle('on', n >= 0);
      b.setAttribute('aria-pressed', n >= 0);
      b.querySelector('b').textContent = n >= 0 ? n + 1 : '';
      b.querySelector('b').classList.toggle('escondido', n < 0);
    });
    if (ehVideo()) desenharVideo();
    const provedores = provedoresAgora();
    const atualP = provedores.includes($('selProvedor').value) ? $('selProvedor').value : provedores[0];
    $('selProvedor').innerHTML = provedores.length ? provedores.map((p) => `<option value="${p}">${ehVideo() && p === 'google' ? 'Google' : NOMES_PROVEDOR[p] || p}</option>`).join('') : '<option value="">Abra o RENDERIA num computador</option>';
    if (atualP) $('selProvedor').value = atualP;
    const atualM = $('selModelo').value;
    $('selModelo').innerHTML = modelos().map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('');
    if (modelos().some((m) => m.id === atualM)) $('selModelo').value = atualM;
    desenharPreco();
    $('btnPedir').disabled = ui.enviando || !ui.fotos.length || !provedores.length;
    $('btnPedir').textContent = ui.enviando ? 'Enviando o pedido…' : (ehVideo() ? 'Pedir vídeo' : 'Pedir post');
    mostrarAndamento();
  }
  function desenharVideo() {
    const V = window.VideoPost, lista = takes(), n = lista.length, logo = $('chkLogo').checked;
    chips('chipsModo', [[true, 'Sem custo'], [false, 'Com I.A. (pago)']], ui.semCusto, (v) => { ui.semCusto = v; });
    $('textoModo').textContent = ui.semCusto ? 'A câmera passeia dentro de cada foto. Nada é inventado.' : 'A I.A. mexe na luz, no vento e na câmera. Pode inventar algum detalhe: confira antes de postar.';
    const sugerido = V.ritmoSugerido(n ? lista : [{ semCusto: true }]), atual = ui.ritmo || sugerido;
    const dura = (r) => Math.round(V.segundosDoVideo(lista, r, logo));
    $('chipsRitmo').classList.toggle('escondido', !n || !ui.semCusto);
    if (n && ui.semCusto) chips('chipsRitmo', Object.entries(V.RITMOS).map(([v, r]) => [v, `${r.nome} · ${dura(v)} s`]), atual, (v) => { ui.ritmo = v; });
    $('textoRitmo').textContent = !n ? 'Marque até 6 fotos para ver a duração.'
      : (ui.semCusto ? `Sugerido para ${n} foto(s): ${V.RITMOS[sugerido].nome}.` : `Cerca de ${dura(atual)} segundos. Cada trecho de I.A. toca inteiro, sem acelerar.`);
  }
  function mostrarAndamento() {
    const meu = ui.dados.pedidos.find((p) => p.id === ui.meuPedido);
    const aberto = ui.dados.pedidos.find((p) => p.estado === 'fazendo' || p.estado === 'esperando');
    const p = aberto || meu;
    $('andando').classList.toggle('escondido', !p);
    if (!p) return;
    $('textoAndando').textContent = p.estado === 'fazendo' ? p.andamento || 'Gerando…'
      : (p.estado === 'esperando' ? 'Pedido enviado. Esperando o computador pegar (até 1 minuto)…' : (p.estado === 'pronto' ? 'Seu post está pronto.' : 'O pedido não deu certo.'));
    $('andando').querySelector('.pp-roda').classList.toggle('escondido', !aberto);
  }
  function mostrarAba(aba) {
    ui.aba = aba;
    $('abaProntos').classList.toggle('escondido', aba !== 'prontos');
    $('abaNovo').classList.toggle('escondido', aba !== 'novo');
    document.querySelectorAll('[data-aba]').forEach((b) => { b.classList.toggle('on', b.dataset.aba === aba); b.setAttribute('aria-pressed', b.dataset.aba === aba); });
  }
  const verPedido = () => { mostrarAba('prontos'); const c = $('pedidos').querySelector('[data-id]'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  function desenharFotos() {
    $('fotos').innerHTML = ui.dados.fotos.length
      ? ui.dados.fotos.map((f) => `<button type="button" class="pp-foto" data-foto="${esc(f.id)}" aria-label="${esc(f.nome || 'Foto')}"><img src="${esc(f.url)}" alt="" loading="lazy" crossorigin="anonymous"><b class="escondido"></b></button>`).join('')
      : '<p class="dica">Ainda não há fotos na Pasta do Cliente deste projeto. Envie pelo RENDERIA no computador.</p>';
  }

  const doPostPronto = (p) => ({
    id: p.id, estado: 'pronto', criadoEm: p.criadoEm, naNuvem: true, postadoEm: p.postadoEm || '', andamento: '', erro: '', edicaoWeb: p.edicaoWeb || 0,
    imagens: p.itens, provedor: p.provedor || null,
    resultado: { legenda: p.legenda, hashtags: p.hashtags, custoBRL: p.custoBRL, avisos: [] }
  });
  const cartoes = () => ui.dados.pedidos.concat((ui.dados.posts || []).map(doPostPronto)).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));

  function cartaoDoPedido(p) {
    const quando = new Date(p.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const r = p.resultado;
    const texto = r ? [r.legenda, (r.hashtags || []).join(' ')].filter(Boolean).join('\n\n') : '';
    const refazer = p.tipo === 'refazer';
    const nomeDoEstado = refazer ? (p.estado === 'erro' ? `Não refez a imagem ${p.numero}` : `Refazendo a imagem ${p.numero}`) : (ESTADOS[p.estado] || p.estado);
    if (ui.editando === p.id) return cartaoEditando(p);
    return `<article class="caixa pp-pedido" data-id="${esc(p.id)}"${p.naNuvem ? ' data-nuvem="1"' : ''}>
      <h2>${p.estado === 'fazendo' || p.estado === 'esperando' ? '<span class="pp-roda" aria-hidden="true"></span> ' : ''}${nomeDoEstado} <small>${quando}</small></h2>
      ${p.postadoEm ? `<p class="pp-postado">Postado em ${new Date(p.postadoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</p>` : ''}
      ${p.estado === 'fazendo' ? `<p class="pp-aviso">${esc(p.andamento)} (${esc(p.computador)})</p>` : ''}
      ${p.estado === 'esperando' ? `<p class="pp-aviso">${esc(p.andamento || 'Será feito assim que um computador com o RENDERIA aberto pegar o pedido (até 1 minuto).')}</p>` : ''}
      ${p.estado === 'erro' ? `<p class="pp-erro">${esc(p.erro)}</p>` : ''}
      ${p.imagens.length ? `<div class="pp-imagens">${p.imagens.map((i, n) => `<figure${i === completo(p) ? ' class="pp-completo"' : ''}>${i.tipo === 'video' ? `<video src="${esc(i.url)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(i.url)}" alt="Imagem ${n + 1} do post" crossorigin="anonymous">`}${i.frase ? `<figcaption>${esc(i.frase)}</figcaption>` : ''}<div class="pp-por-foto">${i.frase && i !== completo(p) ? `<button type="button" data-acao="copiar-frase" data-n="${n}">Copiar frase</button>` : ''}${p.naNuvem && i.capa && i.capa.baseUrl ? `<button type="button" data-acao="capa" data-n="${n}">Editar capa</button>` : ''}${p.naNuvem && i.refazivel ? `<button type="button" data-acao="refazer" data-n="${n}">Refazer imagem</button>` : ''}</div></figure>`).join('')}</div>` : ''}
      ${r ? `<textarea class="pp-legenda" aria-label="Legenda" readonly>${esc(texto)}</textarea>
        ${(r.avisos || []).map((a) => `<p class="pp-aviso">${esc(a)}</p>`).join('')}
        ${r.custoBRL ? `<p class="pp-aviso">Custo deste post no Google: R$ ${r.custoBRL.toFixed(2).replace('.', ',')}</p>` : ''}` : ''}
      <div class="pp-acoes">
        ${r ? `<button type="button" class="botao botao-principal" data-acao="compartilhar">${completo(p) ? 'Compartilhar vídeo' : p.imagens.some((i) => i.tipo === 'video') ? 'Compartilhar vídeos' : 'Compartilhar imagens'}</button><button type="button" class="botao" data-acao="copiar">Copiar legenda</button>` : ''}
        ${p.naNuvem ? '<button type="button" class="botao" data-acao="editar">Editar textos</button>' : ''}
        ${p.naNuvem ? `<button type="button" class="botao pp-marcar" data-acao="postado">${p.postadoEm ? 'Desfazer "postado"' : 'Marcar como postado'}</button>` : ''}
        ${p.estado === 'erro' && !refazer ? '<button type="button" class="botao botao-principal" data-acao="repetir">Tentar de novo</button>' : ''}
        <button type="button" class="botao" data-acao="excluir">${p.estado === 'esperando' || p.estado === 'fazendo' ? 'Cancelar pedido' : 'Excluir'}</button>
      </div>
    </article>`;
  }
  // O mesmo cartão com os textos abertos para escrever.
  function cartaoEditando(p) {
    const r = p.resultado;
    return `<article class="caixa pp-pedido pp-editando" data-id="${esc(p.id)}" data-nuvem="1">
      <h2>Editando os textos</h2>
      <div class="pp-imagens">${p.imagens.map((i, n) => `<figure>${i.tipo === 'video' ? `<video src="${esc(i.url)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(i.url)}" alt="Imagem ${n + 1} do post" crossorigin="anonymous">`}<label>Frase ${n + 1}<input type="text" class="pp-edit-frase" maxlength="200" value="${esc(i.frase)}"></label></figure>`).join('')}</div>
      <label>Legenda<textarea class="pp-edit-legenda" rows="9" maxlength="2200">${esc(r.legenda)}</textarea></label>
      <label>Hashtags (até 5)<input type="text" class="pp-edit-hashtags" value="${esc((r.hashtags || []).join(' '))}"></label>
      <div class="pp-acoes"><button type="button" class="botao botao-principal" data-acao="salvar-textos">Salvar</button><button type="button" class="botao" data-acao="cancelar-textos">Cancelar</button></div>
    </article>`;
  }
  // Vídeo juntado: é ele que se posta (os trechos soltos ficam só para ver).
  const completo = (p) => p.imagens.find((i) => i.tipo === 'video' && i.frase === 'Vídeo completo');
  const paraPostar = (p) => (completo(p) ? [completo(p)] : p.imagens);
  const redesenharCartoes = () => { $('pedidos').innerHTML = cartoes().map(cartaoDoPedido).join(''); };

  // As imagens são baixadas assim que o post aparece: o "Compartilhar" do celular só aceita se for na hora do toque.
  function prepararArquivos(p) {
    if (p.estado !== 'pronto' || ui.arquivos.has(p.id)) return;
    ui.arquivos.set(p.id, null);
    Promise.all(paraPostar(p).map(async (i, n) => {
      const r = await fetch(i.url, { cache: 'no-store' });
      if (!r.ok) throw new Error('falhou');
      const video = i.tipo === 'video';
      return new File([await r.blob()], `post-${n + 1}.${video ? 'mp4' : 'jpg'}`, { type: video ? 'video/mp4' : 'image/jpeg' });
    })).then((a) => ui.arquivos.set(p.id, a)).catch(() => ui.arquivos.delete(p.id));
  }

  async function atualizar(forcar) {
    try {
      const dados = await chamar('GET');
      ui.dados = dados;
      $('erroGeral').classList.add('escondido');
      $('tela').classList.remove('escondido');
      $('nomeProjeto').textContent = dados.nomeProjeto;
      const aptos = dados.computadores.comEsteProjeto;
      $('computador').textContent = aptos.length ? `Computador no ar: ${aptos.join(', ')}`
        : (dados.computadores.online ? 'Há computador no ar, mas sem a pasta deste projeto.' : 'Nenhum computador com o RENDERIA aberto agora. O pedido fica esperando.');
      $('computador').classList.toggle('ok', !!aptos.length);
      // só redesenha o que mudou (os endereços temporários mudam a cada pergunta e não contam)
      const versoes = JSON.stringify(dados.posts || [], (k, v) => (k === 'url' ? undefined : v));
      if (versoes !== ui.versoes) { ui.versoes = versoes; (dados.posts || []).forEach((p) => ui.arquivos.delete(p.id)); }
      const retrato = JSON.stringify([cartoes().map((p) => [p.id, p.estado, p.andamento, p.erro, p.imagens.length, p.imagens.map((i) => i.nome), p.resultado && p.resultado.legenda, p.postadoEm, p.edicaoWeb]), dados.fotos.map((f) => f.id)]);
      // com os textos abertos para escrever, a tela não é redesenhada por baixo de quem está digitando
      if (!ui.editando && (forcar || retrato !== ui.retrato)) {
        const fotosMudaram = !ui.retrato || JSON.stringify(JSON.parse(ui.retrato)[1]) !== JSON.stringify(dados.fotos.map((f) => f.id));
        ui.retrato = retrato;
        $('pedidos').innerHTML = cartoes().map(cartaoDoPedido).join('');
        $('semPosts').classList.toggle('escondido', !!cartoes().length);
        if (fotosMudaram) desenharFotos();
      }
      // os arquivos baixam só dos mais novos (os outros, quando a pessoa tocar em compartilhar)
      cartoes().slice(0, 3).forEach(prepararArquivos);
      if (!ui.aba) mostrarAba(cartoes().length ? 'prontos' : 'novo');
      desenharFormulario();
      if (ui.irPara) {
        const alvo = [...$('pedidos').querySelectorAll('[data-id]')].find((c) => c.dataset.id === ui.irPara);
        ui.irPara = null;
        if (alvo) { mostrarAba('prontos'); prepararArquivos(cartoes().find((p) => p.id === alvo.dataset.id)); alvo.scrollIntoView({ block: 'start' }); }
      }
    } catch (e) {
      if (e.status === 401) erroGeral('Entre no dashboard para pedir um post.', true);
      else if (!ui.dados || e.status === 403) erroGeral(e.message);
    } finally {
      clearTimeout(ui.timer);
      const emAberto = ui.dados && ui.dados.pedidos.some((p) => p.estado === 'esperando' || p.estado === 'fazendo');
      ui.timer = setTimeout(() => { if (!document.hidden) atualizar(); }, emAberto ? 8000 : 30000);
    }
  }

  $('fotos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-foto]');
    if (!b) return;
    const i = ui.fotos.indexOf(b.dataset.foto);
    if (i >= 0) ui.fotos.splice(i, 1);
    else if (maximo() === 1) ui.fotos = [b.dataset.foto];
    else if (ui.fotos.length < maximo()) ui.fotos.push(b.dataset.foto);
    else window.avisar(ehVideo() ? 'O vídeo leva no máximo 6 fotos. Desmarque uma.' : `Este post leva no máximo ${maximo()} fotos. Desmarque uma ou aumente a quantidade.`);
    desenharFormulario();
  });
  $('btnVerPedido').addEventListener('click', verPedido);
  document.querySelector('.pp-abas').addEventListener('click', (e) => { const b = e.target.closest('[data-aba]'); if (b) mostrarAba(b.dataset.aba); });
  $('selProvedor').addEventListener('change', desenharFormulario);
  $('selModelo').addEventListener('change', desenharPreco);
  $('chkLogo').addEventListener('change', desenharFormulario);
  $('btnPedir').addEventListener('click', async () => {
    const aviso = $('preco').textContent;
    if (!(await window.confirmar(`Pedir este ${ehVideo() ? 'vídeo' : 'post'}?\n\n${aviso}`, { sim: 'Pedir' }))) return;
    ui.enviando = true; desenharFormulario();
    try {
      const novo = await chamar('POST', '', {
        chave: ui.chave, fotoIds: ui.fotos, formato: ui.formato, quantidade: maximo(), proporcao: ui.proporcao,
        capa: $('chkCapa').checked, provedor: $('selProvedor').value, modelo: $('selModelo').value, observacoes: $('observacoes').value,
        ...(ehVideo() ? { semCusto: ui.semCusto, ritmo: ui.semCusto ? ui.ritmo || window.VideoPost.ritmoSugerido(takes()) : null, logo: $('chkLogo').checked } : {})
      });
      ui.meuPedido = novo.id;
      ui.chave = novaChave(); ui.fotos = []; ui.ritmo = null; $('observacoes').value = '';
      await atualizar(true);
    } catch (e) { window.avisar(e.message); }
    finally { ui.enviando = false; if (ui.dados) desenharFormulario(); }
  });
  // Imagem maior: clique (ou dois cliques) abre em tela cheia; as setas passam as imagens do mesmo post; Esc ou clique fecha.
  function ampliar(img) {
    const todas = [...img.closest('.pp-imagens').querySelectorAll('img')].map((i) => ({ url: i.src, nome: i.alt }));
    let n = [...img.closest('.pp-imagens').querySelectorAll('img')].indexOf(img);
    const fundo = document.createElement('div');
    fundo.className = 'pp-zoom';
    fundo.setAttribute('role', 'dialog');
    fundo.setAttribute('aria-modal', 'true');
    fundo.innerHTML = '<img crossorigin="anonymous" alt=""><button type="button" class="pp-zoom-fechar">✕ Fechar</button><button type="button" class="pp-zoom-ant" aria-label="Imagem anterior">‹</button><button type="button" class="pp-zoom-prox" aria-label="Próxima imagem">›</button><span class="pp-zoom-n"></span>';
    const grande = fundo.querySelector('img');
    const mostrar = () => {
      grande.src = todas[n].url;
      grande.alt = todas[n].nome;
      fundo.querySelector('.pp-zoom-n').textContent = todas.length > 1 ? `${n + 1} de ${todas.length}` : '';
    };
    const passar = (d) => { n = (n + d + todas.length) % todas.length; mostrar(); };
    const teclas = (ev) => {
      if (ev.key === 'Escape') fechar();
      else if (ev.key === 'ArrowLeft') passar(-1);
      else if (ev.key === 'ArrowRight') passar(1);
    };
    const fechar = () => { fundo.remove(); document.removeEventListener('keydown', teclas); document.body.style.overflow = ''; };
    const abriu = Date.now();
    fundo.addEventListener('click', (ev) => {
      if (ev.target.closest('.pp-zoom-ant')) passar(-1);
      else if (ev.target.closest('.pp-zoom-prox')) passar(1);
      else if (Date.now() - abriu > 400) fechar(); // o segundo clique de um clique duplo não fecha
    });
    if (todas.length < 2) fundo.querySelectorAll('.pp-zoom-ant, .pp-zoom-prox').forEach((x) => x.remove());
    document.addEventListener('keydown', teclas);
    document.body.style.overflow = 'hidden';
    document.body.appendChild(fundo);
    mostrar();
    fundo.querySelector('.pp-zoom-fechar').focus();
  }
  // Setas para passar as imagens de lado (além de arrastar). Só aparecem quando há imagem escondida daquele lado.
  function porSetas(faixa) {
    if (faixa.parentElement.classList.contains('pp-faixa')) return;
    const caixa = document.createElement('div');
    caixa.className = 'pp-faixa';
    faixa.replaceWith(caixa);
    const seta = (lado, nome, sinal) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pp-seta pp-seta-' + lado;
      b.setAttribute('aria-label', nome);
      b.textContent = sinal;
      b.hidden = true;
      b.addEventListener('click', () => {
        const figura = faixa.querySelector('figure');
        const passo = figura ? figura.getBoundingClientRect().width + 8 : faixa.clientWidth;
        faixa.scrollBy({ left: lado === 'ant' ? -passo : passo, behavior: 'smooth' });
      });
      return b;
    };
    const antes = seta('ant', 'Imagens anteriores', '‹');
    const depois = seta('prox', 'Próximas imagens', '›');
    caixa.append(faixa, antes, depois);
    const acertar = () => {
      antes.hidden = faixa.scrollLeft < 4;
      depois.hidden = faixa.scrollLeft + faixa.clientWidth > faixa.scrollWidth - 4;
      const imagem = faixa.querySelector('img, video');
      if (imagem && imagem.offsetHeight) antes.style.top = depois.style.top = (faixa.offsetTop + imagem.offsetHeight / 2) + 'px';
    };
    faixa.addEventListener('scroll', acertar, { passive: true });
    faixa.addEventListener('load', acertar, true); // cada imagem que termina de baixar
    if (window.ResizeObserver) new ResizeObserver(acertar).observe(faixa); // aba que aparece, janela que muda
    acertar();
  }
  new MutationObserver(() => $('pedidos').querySelectorAll('.pp-imagens').forEach(porSetas)).observe($('pedidos'), { childList: true, subtree: true });

  $('pedidos').addEventListener('click', async (e) => {
    const foto = e.target.closest('.pp-imagens img');
    if (foto) { ampliar(foto); return; }
    const b = e.target.closest('[data-acao]');
    if (!b) return;
    const cartao = b.closest('[data-id]');
    const id = cartao.dataset.id;
    const acao = b.dataset.acao;
    try {
      if (acao === 'copiar') {
        await navigator.clipboard.writeText(cartao.querySelector('.pp-legenda').value);
        b.textContent = 'Copiada';
      } else if (acao === 'editar') {
        ui.editando = id;
        redesenharCartoes();
        $('pedidos').querySelector('.pp-editando').scrollIntoView({ block: 'start' });
      } else if (acao === 'cancelar-textos') {
        ui.editando = null;
        await atualizar(true);
      } else if (acao === 'salvar-textos') {
        b.disabled = true;
        try {
          await chamar('PUT', `/pronto/${encodeURIComponent(id)}/textos`, {
            legenda: cartao.querySelector('.pp-edit-legenda').value, hashtags: cartao.querySelector('.pp-edit-hashtags').value,
            frases: [...cartao.querySelectorAll('.pp-edit-frase')].map((c) => c.value)
          });
        } finally { b.disabled = false; }
        ui.editando = null;
        await atualizar(true);
      } else if (acao === 'capa') {
        const item = cartoes().find((p) => p.id === id).imagens[Number(b.dataset.n)];
        await window.editarCapa({
          item,
          salvar: async (imagem, capa) => {
            const forma = new FormData();
            forma.append('capa', JSON.stringify(capa));
            forma.append('arquivo', imagem, 'capa.jpg');
            await enviarArquivo(`/pronto/${encodeURIComponent(id)}/capa`, forma);
            ui.arquivos.delete(id);
            await atualizar(true);
          }
        });
      } else if (acao === 'copiar-frase') {
        await navigator.clipboard.writeText(cartoes().find((p) => p.id === id).imagens[Number(b.dataset.n)].frase);
        b.textContent = 'Frase copiada';
      } else if (acao === 'refazer') {
        const pronto = cartoes().find((p) => p.id === id);
        const item = pronto.imagens[Number(b.dataset.n)];
        const { provedor, modelo: m, trocou } = geradorParaRefazer(pronto.provedor);
        if (!m) { window.avisar('Nenhum computador com o RENDERIA aberto agora para refazer.'); return; }
        const custo = provedor === 'magnific' ? 'Gasta créditos da Magnific.' : (m.brl === null ? 'Gasta créditos do Google.' : `Custa até R$ ${m.brl.toFixed(2).replace('.', ',')} no Google.`);
        const aviso = trocou ? `Este post foi feito com ${pronto.provedor === 'magnific' ? 'a Magnific' : 'o Google'}, que nenhum computador aberto tem agora. ` : '';
        if (!(await window.confirmar(`Refazer a imagem ${Number(b.dataset.n) + 1}?\n\n${aviso}Com ${m.nome} (${provedor === 'magnific' ? 'Magnific' : 'Google'}). ${custo} A imagem atual é substituída.`, { sim: 'Refazer' }))) return;
        await chamar('POST', `/pronto/${encodeURIComponent(id)}/refazer`, { nome: item.nome, provedor, modelo: m.id });
        await atualizar(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (acao === 'compartilhar') {
        const arquivos = ui.arquivos.get(id);
        if (!arquivos) { prepararArquivos(cartoes().find((p) => p.id === id)); window.avisar('Os arquivos ainda estão baixando. Toque de novo em alguns segundos.'); return; }
        if (navigator.canShare && navigator.canShare({ files: arquivos })) await navigator.share({ files: arquivos });
        else arquivos.forEach((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); URL.revokeObjectURL(a.href); });
      } else if (acao === 'postado') {
        await chamar('PUT', `/pronto/${encodeURIComponent(id)}/postado`, { postado: !cartoes().find((p) => p.id === id).postadoEm });
        await atualizar(true);
      } else if (acao === 'repetir') {
        await chamar('POST', `/${encodeURIComponent(id)}/repetir`, {});
        await atualizar(true);
      } else if (acao === 'excluir') {
        if (cartao.dataset.nuvem) {
          if (!(await window.confirmar('Excluir este post?\n\nEle sai da nuvem. Continua guardado no computador.', { sim: 'Excluir', perigo: true }))) return;
          await chamar('DELETE', `/pronto/${encodeURIComponent(id)}`);
          ui.arquivos.delete(id);
          await atualizar(true);
          return;
        }
        if (!(await window.confirmar('Excluir este pedido?\n\nAs imagens saem da nuvem. O post continua guardado no computador que o fez.', { sim: 'Excluir', perigo: true }))) return;
        await chamar('DELETE', `/${encodeURIComponent(id)}`);
        ui.arquivos.delete(id);
        await atualizar(true);
      }
    } catch (err) { if (err.name !== 'AbortError') window.avisar(err.message); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(); });

  $('linkVoltar').href = `/dashboard?c=${encodeURIComponent(LINK)}`;
  const volta = params.get('volta');
  if (volta && /^[A-Za-z0-9_-]{6,200}$/.test(volta)) { $('linkVoltar').href = `/?g=${volta}&e=1`; $('linkVoltar').textContent = '‹ Projeto'; }
  ui.irPara = params.get('post');
  if (params.get('novo')) mostrarAba('novo');
  if (ui.irPara || params.get('novo')) { $('linkVoltar').href = `/posts?c=${encodeURIComponent(LINK)}`; $('linkVoltar').textContent = '‹ Posts'; }
  if (!LINK || !PROJETO) erroGeral('Abra esta página pelo dashboard.'); else atualizar();
})();
