// Tela de envio de fotos pelo celular (/enviar-fotos). Duas portas, a mesma tela:
//   ?l=<link do projeto>                  quem recebeu o link (sem senha; só envia fotos daquele projeto)
//   ?c=<link do dashboard>&p=<projetoId>  quem está logado no dashboard
// Cada foto é reduzida NO APARELHO assim que é escolhida (uma por vez, pra não estourar a memória), e sobe uma a uma. A chave de
// cada foto vem do conteúdo do arquivo original: se a rede cair e a pessoa mandar de novo, o servidor não duplica.
(function () {
  const LADO_MAXIMO = 2560; // maior lado da foto enviada: ainda dá pra aproximar um detalhe da obra
  const QUALIDADE = 0.82;
  const TENTATIVAS = 3;

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const LINK_ENVIO = params.get('l');
  const LINK_DASH = params.get('c');
  const PROJETO = params.get('p');
  const BASE = LINK_ENVIO ? `/api/envio/${encodeURIComponent(LINK_ENVIO)}`
    : (LINK_DASH && PROJETO ? `/api/dashboard/${encodeURIComponent(LINK_DASH)}/projetos/${encodeURIComponent(PROJETO)}/envio` : null);

  const novaChave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const nFotos = (n) => `${n} ${n === 1 ? 'foto' : 'fotos'}`;
  const dataBR = (iso) => String(iso || '').split('-').reverse().join('/');
  const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const mostrar = (id, sim) => $(id).classList.toggle('escondido', !sim);
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  let fotos = []; // { chave, nome, blob, miniatura, estado: '' | 'enviada' | 'falhou', motivo }
  let envio = null; // o registro já criado no servidor (null = ainda não)
  let chaveDoRegistro = novaChave();
  let preparando = 0;
  let enviando = false;
  let limiteFotos = 100;

  function tokenDoDashboard() {
    try { return localStorage.getItem(`renderia_dash_token_${LINK_DASH}`) || ''; } catch (e) { return ''; }
  }

  async function chamar(caminho, opcoes = {}) {
    const headers = Object.assign({}, opcoes.headers);
    if (!LINK_ENVIO) headers['x-dashboard-token'] = tokenDoDashboard();
    let resp;
    try { resp = await fetch(BASE + caminho, Object.assign({}, opcoes, { headers })); }
    catch (e) { const erro = new Error('Sem conexão. Confira o sinal e tente de novo.'); erro.semRede = true; throw erro; }
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) { const erro = new Error(json.erro || 'O servidor não respondeu direito. Tente de novo.'); erro.status = resp.status; throw erro; }
    return json;
  }
  const comJson = (metodo, corpo) => ({ method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) });

  function falhaGeral(mensagem, { entrar, recarregar } = {}) {
    $('textoErroGeral').textContent = mensagem;
    mostrar('erroGeral', true); mostrar('formulario', false); mostrar('telaPronto', false); mostrar('caixaHistorico', false);
    if (entrar) { $('linkEntrar').href = `/dashboard?c=${encodeURIComponent(LINK_DASH)}`; mostrar('linkEntrar', true); }
    mostrar('btnRecarregar', !!recarregar);
  }

  // ---------- preparar as fotos ----------
  async function chaveDoConteudo(arquivo) {
    try {
      const resumo = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
      return Array.from(new Uint8Array(resumo).slice(0, 20), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return novaChave(); } // sem crypto.subtle (página sem https): só não reconhece a repetida depois de recarregar
  }
  function abrirImagem(arquivo) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => resolve({ img, soltar: () => URL.revokeObjectURL(url) });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('este aparelho não conseguiu abrir o formato dessa foto')); };
      img.src = url;
    });
  }
  function desenhar(img, lado) {
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(img.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tela.width, tela.height); // JPEG não tem transparência
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, tela.width, tela.height); // o navegador já aplica a orientação da câmera
    return tela;
  }
  const paraJpeg = (tela, qualidade) => new Promise((resolve, reject) => tela.toBlob((b) => { tela.width = tela.height = 1; if (b) resolve(b); else reject(new Error('o aparelho ficou sem memória para preparar a foto')); }, 'image/jpeg', qualidade));

  async function preparar(arquivo) {
    const chave = await chaveDoConteudo(arquivo);
    if (fotos.some((f) => f.chave === chave)) return null; // escolhida duas vezes
    const { img, soltar } = await abrirImagem(arquivo);
    try {
      const blob = await paraJpeg(desenhar(img, LADO_MAXIMO), QUALIDADE);
      const mini = await paraJpeg(desenhar(img, 240), 0.7);
      const nome = String(arquivo.name || 'foto').replace(/\.[^.]*$/, '') + '.jpg';
      return { chave, nome, blob, miniatura: URL.createObjectURL(mini), estado: '', motivo: '' };
    } finally { soltar(); }
  }

  let fila = Promise.resolve();
  function acrescentar(lista) {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length) return;
    preparando += arquivos.length;
    $('avisoFotos').textContent = ''; mostrar('avisoFotos', false);
    const falhas = [];
    atualizar();
    fila = fila.then(async () => {
      let sobraram = 0;
      for (const arquivo of arquivos) {
        try {
          if (fotos.length >= limiteFotos) sobraram++;
          else { const f = await preparar(arquivo); if (f) { fotos.push(f); desenharLista(); } }
        } catch (e) { falhas.push(`${arquivo.name || 'foto'}: ${e.message}`); }
        preparando--;
        atualizar();
      }
      const avisos = [];
      if (falhas.length) avisos.push(`Não entraram: ${falhas.slice(0, 3).join('; ')}${falhas.length > 3 ? ` e mais ${falhas.length - 3}` : ''}.`);
      if (sobraram) avisos.push(`Cada registro aceita até ${limiteFotos} fotos: ${sobraram} ficaram de fora. Mande-as em outro registro.`);
      $('avisoFotos').textContent = avisos.join(' '); mostrar('avisoFotos', !!avisos.length);
    });
  }

  function desenharLista() {
    const ul = $('listaFotos');
    ul.textContent = '';
    fotos.forEach((f, i) => {
      const li = document.createElement('li');
      if (f.estado) li.className = f.estado;
      const img = document.createElement('img');
      img.src = f.miniatura; img.alt = f.nome;
      li.appendChild(img);
      if (f.estado) {
        const selo = document.createElement('span');
        selo.className = 'selo'; selo.textContent = f.estado === 'enviada' ? '✓ enviada' : 'faltou';
        li.appendChild(selo);
      }
      if (!enviando && f.estado !== 'enviada') {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = '✕'; b.setAttribute('aria-label', `Tirar a foto ${i + 1}`);
        b.addEventListener('click', () => { URL.revokeObjectURL(f.miniatura); fotos = fotos.filter((x) => x !== f); desenharLista(); atualizar(); });
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
  }

  function dizer(texto, erro) { $('textoEstado').textContent = texto; $('textoEstado').classList.toggle('erro', !!erro); }

  function atualizar() {
    const faltam = fotos.filter((f) => f.estado !== 'enviada').length;
    const b = $('btnEnviar');
    b.disabled = enviando || preparando > 0 || (!faltam && !(envio && envio.nFotos));
    if (preparando > 0) b.textContent = `Preparando ${nFotos(preparando)}…`;
    else if (enviando) b.textContent = 'Enviando…';
    else if (envio && !faltam) b.textContent = 'Concluir o envio';
    else if (envio) b.textContent = fotos.some((f) => f.estado === 'falhou') ? `Tentar de novo (${nFotos(faltam)})` : `Enviar ${nFotos(faltam)}`;
    else b.textContent = faltam ? `Enviar ${nFotos(faltam)}` : 'Escolha as fotos';
    ['campoNome', 'campoData', 'campoPavimento', 'campoObs'].forEach((id) => { $(id).disabled = enviando || !!envio; });
    document.querySelectorAll('.botoes-fotos label').forEach((l) => l.classList.toggle('travado', enviando));
    mostrar('btnDesistir', !!envio && !enviando);
  }

  // ---------- enviar ----------
  async function comNovasTentativas(fazer) {
    for (let i = 1; ; i++) {
      try { return await fazer(); } catch (e) {
        const vale = e.semRede || e.status === 429 || e.status >= 500;
        if (!vale || i >= TENTATIVAS) throw e;
        await esperar(e.status === 429 ? 20000 : 1500 * i);
      }
    }
  }

  let travaDeTela = null;
  async function manterTelaLigada(sim) {
    try {
      if (sim && navigator.wakeLock) travaDeTela = await navigator.wakeLock.request('screen');
      else if (!sim && travaDeTela) { await travaDeTela.release(); travaDeTela = null; }
    } catch (e) { /* nem todo aparelho deixa */ }
  }

  async function enviar() {
    if (enviando || preparando) return;
    const titulo = $('campoNome').value.trim();
    if (!envio && !titulo) { dizer('Dê um nome ao registro (ex.: Visita de obra).', true); $('campoNome').focus(); return; }
    if (!envio && !$('campoData').value) { dizer('Informe a data do registro.', true); $('campoData').focus(); return; }
    enviando = true;
    fotos.forEach((f) => { if (f.estado === 'falhou') f.estado = ''; });
    desenharLista(); atualizar(); manterTelaLigada(true);
    mostrar('progresso', true);
    try {
      if (!envio) {
        dizer('Abrindo o registro…');
        envio = (await comNovasTentativas(() => chamar('/registros', comJson('POST', {
          chave: chaveDoRegistro, titulo, data: $('campoData').value, pavimento: $('campoPavimento').value.trim(), observacao: $('campoObs').value.trim()
        })))).envio;
        atualizar();
      }
      const pendentes = fotos.filter((f) => f.estado !== 'enviada');
      let feitas = 0;
      for (const f of pendentes) {
        dizer(`Enviando foto ${feitas + 1} de ${pendentes.length}. Deixe esta página aberta.`);
        $('progressoBarra').style.width = `${Math.round((feitas / pendentes.length) * 100)}%`;
        try {
          const r = await comNovasTentativas(() => {
            const form = new FormData();
            form.append('chave', f.chave); form.append('nome', f.nome);
            form.append('arquivo', f.blob, f.nome);
            return chamar(`/registros/${envio.id}/fotos`, { method: 'POST', body: form });
          });
          envio = r.envio; f.estado = 'enviada';
        } catch (e) {
          f.estado = 'falhou'; f.motivo = e.message;
          if (e.semRede || e.status === 401 || e.status === 403 || e.status === 404 || e.status === 409) throw e; // não adianta insistir nas próximas
        }
        feitas++;
        desenharLista();
      }
      const faltaram = fotos.filter((f) => f.estado !== 'enviada');
      if (faltaram.length) throw new Error(`${nFotos(faltaram.length)} não ${faltaram.length === 1 ? 'foi' : 'foram'}: ${faltaram[0].motivo}`);
      $('progressoBarra').style.width = '100%';
      dizer('Concluindo…');
      const fim = (await comNovasTentativas(() => chamar(`/registros/${envio.id}/concluir`, comJson('POST')))).envio;
      enviando = false;
      $('textoPronto').textContent = `"${fim.titulo}" (${dataBR(fim.data)}): ${nFotos(fim.nFotos)}.`;
      limparFormulario();
      mostrar('formulario', false); mostrar('telaPronto', true);
      window.scrollTo(0, 0);
    } catch (e) {
      enviando = false;
      if (e.status === 401 && !LINK_ENVIO) dizer('Sua entrada no dashboard caiu. Abra o dashboard, entre com a senha e volte: as fotos que já chegaram não serão duplicadas.', true);
      else dizer(`Parou: ${e.message} As fotos marcadas com ✓ já chegaram.`, true);
      desenharLista(); atualizar();
    } finally {
      manterTelaLigada(false);
      carregarHistorico();
    }
  }

  function limparFormulario() {
    fotos.forEach((f) => URL.revokeObjectURL(f.miniatura));
    fotos = []; envio = null; chaveDoRegistro = novaChave();
    $('campoNome').value = 'Visita de obra'; $('campoData').value = hojeLocal(); $('campoPavimento').value = ''; $('campoObs').value = '';
    $('progressoBarra').style.width = '0'; mostrar('progresso', false);
    mostrar('avisoFotos', false);
    dizer(''); desenharLista(); atualizar();
  }

  // ---------- histórico ----------
  function situacao(e) {
    if (e.estado === 'baixado') return `Recebido pelo escritório${e.computador ? ` (${e.computador})` : ''}`;
    return e.estado === 'pronto' ? 'Esperando um computador do escritório' : 'Envio não concluído';
  }
  function desenharHistorico(lista) {
    const ul = $('listaHistorico');
    ul.textContent = '';
    lista.forEach((e) => {
      const li = document.createElement('li');
      const nome = document.createElement('strong'); nome.textContent = `${e.titulo} · ${dataBR(e.data)}`;
      const info = document.createElement('span'); info.textContent = `${nFotos(e.nFotos)} · ${situacao(e)}`;
      li.append(nome, info);
      if (e.estado === 'enviando' && !(envio && envio.id === e.id)) {
        const acoes = document.createElement('div'); acoes.className = 'acoes';
        const continuar = document.createElement('button'); continuar.type = 'button'; continuar.className = 'botao'; continuar.textContent = 'Continuar este envio';
        continuar.addEventListener('click', () => {
          if (enviando) return;
          limparFormulario();
          envio = e;
          $('campoNome').value = e.titulo; $('campoData').value = e.data; $('campoPavimento').value = e.pavimento; $('campoObs').value = e.observacao;
          dizer(`${nFotos(e.nFotos)} deste registro já ${e.nFotos === 1 ? 'chegou' : 'chegaram'}. Escolha as que faltam, ou conclua assim mesmo.`);
          mostrar('telaPronto', false); mostrar('formulario', true);
          atualizar(); desenharHistorico(lista); window.scrollTo(0, 0);
        });
        acoes.appendChild(continuar);
        li.appendChild(acoes);
      }
      ul.appendChild(li);
    });
    mostrar('caixaHistorico', lista.length > 0);
  }
  async function carregarHistorico() {
    try { desenharHistorico((await chamar('')).envios.slice(0, 10)); } catch (e) { /* o histórico é só informativo */ }
  }

  async function desistir() {
    if (!envio || enviando) return;
    if (!await confirmar('Descartar este envio?\n\nAs fotos dele que já chegaram à nuvem serão apagadas. As fotos do seu aparelho não mudam.')) return;
    try {
      await chamar(`/registros/${envio.id}`, { method: 'DELETE' });
      limparFormulario();
      carregarHistorico();
    } catch (e) { dizer(e.message, true); }
  }

  async function iniciar() {
    if (!BASE) return falhaGeral('Link incompleto. Confira se você copiou o endereço inteiro.');
    if (LINK_DASH && !LINK_ENVIO) {
      // vindo da Pasta do Cliente (pela janela das fotos): o voltar leva de volta àquele projeto
      const volta = /^[A-Za-z0-9_-]{6,200}$/.test(params.get('volta') || '') ? params.get('volta') : null;
      $('linkVoltar').href = volta ? `/?g=${encodeURIComponent(volta)}&e=1` : `/dashboard?c=${encodeURIComponent(LINK_DASH)}`;
      if (volta) $('linkVoltar').textContent = '‹ Projeto';
      mostrar('linkVoltar', true);
      if (!tokenDoDashboard()) { $('nomeProjeto').textContent = 'Enviar fotos'; return falhaGeral('Entre no dashboard com a senha mestra para enviar fotos.', { entrar: true }); }
    }
    try {
      const r = await chamar('');
      mostrar('erroGeral', false);
      $('nomeProjeto').textContent = r.nomeProjeto;
      const voltarAgora = $('linkVoltar'); // a barra do menu pode ter tirado este botão do lugar
      if (r.nomeProjeto && voltarAgora && voltarAgora.textContent === '‹ Projeto') voltarAgora.textContent = '‹ ' + r.nomeProjeto;
      $('nomeEscritorio').textContent = r.nomeEscritorio || '';
      limiteFotos = (r.limites && r.limites.fotosPorEnvio) || limiteFotos;
      limparFormulario();
      mostrar('formulario', true);
      desenharHistorico(r.envios.slice(0, 10));
    } catch (e) {
      $('nomeProjeto').textContent = 'Enviar fotos';
      falhaGeral(e.message, { entrar: e.status === 401 && !LINK_ENVIO, recarregar: !!(e.semRede || e.status >= 500) });
    }
  }

  $('entradaGaleria').addEventListener('change', (e) => { acrescentar(e.target.files); e.target.value = ''; });
  $('entradaCamera').addEventListener('change', (e) => { acrescentar(e.target.files); e.target.value = ''; });
  $('btnEnviar').addEventListener('click', enviar);
  $('btnDesistir').addEventListener('click', desistir);
  $('btnOutro').addEventListener('click', () => { mostrar('telaPronto', false); mostrar('formulario', true); window.scrollTo(0, 0); });
  $('btnRecarregar').addEventListener('click', iniciar);
  window.addEventListener('beforeunload', (e) => {
    if (enviando || preparando || fotos.some((f) => f.estado !== 'enviada')) { e.preventDefault(); e.returnValue = ''; }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && enviando) manterTelaLigada(true); });

  iniciar();
})();
