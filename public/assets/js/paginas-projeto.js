// Abrir DIRETO as páginas de um projeto (Fotos, Acompanhamento, Obra, Notas) a partir do dashboard ou da Pasta do Cliente em
// modo escritório, sem janela no meio. As opções do link (copiar, enviar, trocar, desativar) ficam no menu da própria página
// (menu-pagina.js). De onde a pessoa veio vai pelo sessionStorage, NUNCA pelo endereço: o link sem senha continua puro, e
// quem o copia da barra do navegador não leva junto o endereço do dashboard.
(function (raiz) {
  'use strict';
  const ROTAS = { acomp: 'link-acompanhamento', obra: 'link-obra' };
  const VOLTA_OK = /^[A-Za-z0-9_-]{6,200}$/;
  const ATALHOS = [
    { tipo: 'fotos', ico: 'camera', nome: 'Fotos' },
    { tipo: 'acomp', ico: 'clipboard-list', nome: 'Reuniões e Visitas' },
    { tipo: 'obra', ico: 'hard-hat', nome: 'Obra' },
    { tipo: 'notas', ico: 'notebook-pen', nome: 'Notas' }
  ];
  const q = encodeURIComponent;
  const ler = (armazem, chave) => { try { return raiz[armazem].getItem(chave); } catch (e) { return null; } };

  const chaveOrigem = (linkDaPagina) => 'renderia_origem_' + linkDaPagina;
  function guardarOrigem(url, origem) {
    const l = new URL(url, raiz.location.origin).searchParams.get('l');
    if (l) { try { raiz.sessionStorage.setItem(chaveOrigem(l), JSON.stringify(origem)); } catch (e) { /* só fica sem o "voltar" */ } }
  }

  // Sem sessão do dashboard: vai para o login dele, que volta a abrir o que foi pedido.
  function irParaLogin(tipo, conta, projetoId, volta) {
    raiz.location.href = `/dashboard?c=${q(conta)}&abrir=${tipo}&p=${q(projetoId)}${volta ? '&volta=' + q(volta) : ''}`;
  }

  async function abrir({ tipo, conta, projetoId, volta, substituir }) {
    const v = VOLTA_OK.test(volta || '') ? volta : null;
    const ir = (url) => { if (substituir) raiz.location.replace(url); else raiz.location.href = url; };
    const fim = v ? '&volta=' + q(v) : '';
    if (tipo === 'notas') { ir(`/notas?c=${q(conta)}&p=${q(projetoId)}${fim}`); return; }
    if (tipo === 'fotos') { ir(`/enviar-fotos?c=${q(conta)}&p=${q(projetoId)}${fim}`); return; }
    const token = ler('localStorage', 'renderia_dash_token_' + conta);
    if (!token) { irParaLogin(tipo, conta, projetoId, v); return; }
    const caminho = `/api/dashboard/${q(conta)}/projetos/${q(projetoId)}/${ROTAS[tipo]}`;
    const chamar = async (metodo) => {
      const r = await raiz.fetch(caminho, { method: metodo, headers: { 'x-dashboard-token': token, 'Content-Type': 'application/json' }, body: metodo === 'POST' ? '{}' : undefined });
      const json = await r.json().catch(() => ({}));
      if (r.status === 401) { irParaLogin(tipo, conta, projetoId, v); return null; }
      if (!r.ok) throw new Error(json.erro || 'Não consegui abrir agora. Tente de novo.');
      return json;
    };
    let r = await chamar('GET');
    if (r && !r.link) r = await chamar('POST'); // primeira vez: o link nasce aqui
    if (!r || !r.link) return;
    guardarOrigem(r.link, { c: conta, p: projetoId, volta: v });
    ir(r.link);
  }

  // Botões menores embaixo dos cartões do projeto: só no modo escritório (aberto pelo dashboard).
  function colocarAtalhos(depoisDe, galeria) {
    const doc = raiz.document;
    // um por lugar (tela do projeto e galeria): redesenhar uma não tira os botões da outra
    const antigo = depoisDe && depoisDe.nextElementSibling;
    if (antigo && antigo.classList.contains('atalhos-escritorio')) antigo.remove();
    const conta = ler('localStorage', 'renderia_dash_conta');
    if (!depoisDe || !galeria || !galeria.modoEscritorio || !galeria.projetoId || !conta) return;
    const volta = new URLSearchParams(raiz.location.search).get('g');
    const caixa = doc.createElement('nav');
    caixa.className = 'atalhos-escritorio'; caixa.setAttribute('aria-label', 'Páginas do escritório');
    const temObservacoes = !!(raiz.ObservacoesPdf && raiz.ObservacoesPdf.fotosComObservacoes(galeria).length);
    const botoes = temObservacoes ? [...ATALHOS, { tipo: 'pdf-obs', ico: 'message-circle', nome: 'PDF das observações' }] : ATALHOS;
    caixa.innerHTML = botoes.map((a) => `<button type="button" data-atalho="${a.tipo}">${raiz.icone ? raiz.icone(a.ico) : ''}<span>${a.nome}</span></button>`).join('');
    caixa.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-atalho]');
      if (!b) return;
      if (b.dataset.atalho === 'pdf-obs') {
        raiz.ObservacoesPdf.abrir({ galeria, nomeProjeto: galeria.nomeProjeto, nomeEscritorio: galeria.nomeEscritorio, avisarVazio: () => raiz.avisar('Nenhuma observação\n\nO cliente ainda não comentou nenhuma imagem.') });
        return;
      }
      b.disabled = true;
      try { await abrir({ tipo: b.dataset.atalho, conta, projetoId: galeria.projetoId, volta }); }
      catch (err) { if (raiz.avisar) raiz.avisar(err.message); }
      finally { b.disabled = false; }
    });
    depoisDe.insertAdjacentElement('afterend', caixa);
  }

  raiz.PaginasDoProjeto = { abrir, colocarAtalhos, guardarOrigem, chaveOrigem, ATALHOS };
})(window);
