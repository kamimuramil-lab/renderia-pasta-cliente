// renderer/dialogo-app.js
// Janela de confirmação/aviso do PRÓPRIO RENDERIA (dez/2026), no lugar das caixas nativas do Windows (confirm/alert):
// segue o tema e as paletas, tem o mesmo visual das outras janelas do app e não trava o teclado (as caixas nativas do
// Electron no Windows às vezes deixavam os campos sem receber letras; ver foco-dialogos.js).
//   await confirmar('Excluir X?\n\nDetalhes...')  -> true (botão de confirmar) | false (Cancelar, Esc, clique fora)
//   avisar('Não consegui salvar: ...')           -> mostra e devolve uma promessa que resolve ao fechar
//   await perguntar('Novo nome?', 'atual')      -> o texto digitado (OK/Enter) ou null (Cancelar, Esc, clique fora)
// O MESMO arquivo é usado no site da Pasta do Cliente (pasta-cliente/public/assets/js/dialogo-app.js): mude os dois juntos.
// O 1º parágrafo vira o título; o resto, o texto. O botão de confirmar usa o verbo da pergunta ("Excluir", "Trocar"...).
// Ações que apagam/desligam aparecem em vermelho e o foco começa no Cancelar (Enter sozinho nunca apaga nada).
(function (raiz) {
  'use strict';
  const VERBOS = ['Excluir', 'Apagar', 'Descartar', 'Remover', 'Desativar', 'Desligar', 'Limpar', 'Tirar', 'Trocar', 'Juntar', 'Marcar', 'Criar', 'Voltar', 'Fechar', 'Sair', 'Recomeçar'];
  const PERIGOSOS = ['Excluir', 'Apagar', 'Descartar', 'Remover', 'Desativar', 'Desligar', 'Limpar', 'Tirar'];

  function separar(mensagem) {
    const texto = String(mensagem == null ? '' : mensagem).trim();
    const i = texto.indexOf('\n\n');
    return i < 0 ? { titulo: texto, corpo: '' } : { titulo: texto.slice(0, i).trim(), corpo: texto.slice(i + 2).trim() };
  }
  // "Excluir a nota X?" -> "Excluir"; "Isso apaga toda a conversa... Continuar?" -> "Continuar"; senão "OK"
  function rotuloDoBotao(titulo) {
    const primeira = (String(titulo).match(/^[A-Za-zÀ-ú]+/) || [''])[0];
    const verbo = primeira.charAt(0).toUpperCase() + primeira.slice(1).toLowerCase();
    if (VERBOS.includes(verbo)) return verbo;
    if (/continuar\?\s*$/i.test(titulo)) return 'Continuar';
    if (/mesmo assim\?\s*$/i.test(titulo)) return 'Sim, continuar';
    return 'OK';
  }
  function ehPerigoso(titulo) {
    const primeira = (String(titulo).match(/^[A-Za-zÀ-ú]+/) || [''])[0];
    return PERIGOSOS.includes(primeira.charAt(0).toUpperCase() + primeira.slice(1).toLowerCase())
      || /apaga|excluir|não dá para desfazer|não pode ser desfeito/i.test(titulo);
  }

  let fila = Promise.resolve();
  function abrir(tipo, mensagem, opcoes) {
    opcoes = opcoes || {};
    const doc = raiz.document;
    const vez = fila.then(() => new Promise((resolver) => {
      const { titulo, corpo } = separar(mensagem);
      const perigo = opcoes.perigo != null ? !!opcoes.perigo : (tipo === 'confirmar' && ehPerigoso(mensagem));
      const focoAntes = doc.activeElement;
      const fundo = doc.createElement('div');
      fundo.className = 'dlg-app-fundo';
      fundo.innerHTML = '<div class="dlg-app" role="' + (tipo === 'confirmar' ? 'alertdialog' : 'dialog') + '" aria-modal="true">' +
        '<div class="dlg-app-titulo"></div><div class="dlg-app-corpo"></div><div class="dlg-app-botoes"></div></div>';
      const caixa = fundo.firstChild;
      caixa.querySelector('.dlg-app-titulo').textContent = opcoes.titulo || titulo;
      const elCorpo = caixa.querySelector('.dlg-app-corpo');
      const textoCorpo = opcoes.titulo ? [titulo, corpo].filter(Boolean).join('\n\n') : corpo;
      if (textoCorpo) elCorpo.textContent = textoCorpo; else elCorpo.remove();
      const botoes = caixa.querySelector('.dlg-app-botoes');
      const btn = (texto, classe) => { const b = doc.createElement('button'); b.type = 'button'; b.className = 'btn ' + classe; b.textContent = texto; botoes.appendChild(b); return b; };
      // "perguntar": campo de texto; devolve o texto (OK/Enter) ou null (Cancelar/Esc/clique fora)
      let campo = null;
      if (tipo === 'perguntar') {
        campo = doc.createElement(opcoes && opcoes.linhas ? 'textarea' : 'input');
        if (opcoes && opcoes.linhas) { campo.rows = 5; campo.style.resize = 'vertical'; }
        if (campo.tagName !== 'TEXTAREA') campo.type = opcoes.tipo || 'text'; campo.className = 'dlg-app-campo'; campo.value = opcoes.valor == null ? '' : String(opcoes.valor);
        if (opcoes.maxLength) campo.maxLength = opcoes.maxLength;
        caixa.insertBefore(campo, botoes);
      }
      const comCancelar = tipo === 'confirmar' || tipo === 'perguntar';
      const bNao = comCancelar ? btn(opcoes.nao || 'Cancelar', 'btn-outline') : null;
      const bSim = btn(opcoes.sim || (tipo === 'confirmar' ? rotuloDoBotao(titulo) : 'OK'), perigo ? 'dlg-app-perigo' : 'btn-accent');
      const cancelar = () => fechar(tipo === 'confirmar' ? false : (tipo === 'perguntar' ? null : undefined));
      let fechado = false;
      const fechar = (valor) => {
        if (fechado) return; fechado = true;
        raiz.removeEventListener('keydown', teclas, true);
        fundo.remove();
        try { if (focoAntes && focoAntes.isConnected && typeof focoAntes.focus === 'function') focoAntes.focus({ preventScroll: true }); } catch (e) { /* ignora */ }
        resolver(valor);
      };
      // Esc = Cancelar; Enter = o botão com foco. Enquanto a janela está aberta NENHUMA tecla chega ao resto do app
      // (escuta na captura da janela, antes de qualquer outro atalho: Delete, Esc de um editor por baixo etc.).
      function teclas(e) {
        if (campo && e.target === campo && !['Escape', 'Enter', 'Tab'].includes(e.key)) return; // digitando no campo
        e.stopImmediatePropagation();
        if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
        else if (e.key === 'Enter') { if (campo && campo.tagName === 'TEXTAREA' && e.target === campo) return; e.preventDefault(); const alvo = doc.activeElement && botoes.contains(doc.activeElement) ? doc.activeElement : bSim; alvo.click(); }
        else if (e.key === 'Tab') { const lista = [...(campo ? [campo] : []), ...botoes.querySelectorAll('button')]; const i = lista.indexOf(doc.activeElement); e.preventDefault(); lista[(i + (e.shiftKey ? -1 : 1) + lista.length) % lista.length].focus(); }
      }
      bSim.addEventListener('click', () => fechar(tipo === 'confirmar' ? true : (tipo === 'perguntar' ? campo.value : undefined)));
      if (bNao) bNao.addEventListener('click', cancelar);
      fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) cancelar(); });
      raiz.addEventListener('keydown', teclas, true);
      doc.body.appendChild(fundo);
      if (campo) { campo.focus(); if (campo.tagName === 'TEXTAREA') campo.setSelectionRange(campo.value.length, campo.value.length); else campo.select(); } else (perigo && bNao ? bNao : bSim).focus();
    }));
    fila = vez.catch(() => {});
    return vez;
  }

  const Dialogo = {
    confirmar: (mensagem, opcoes) => abrir('confirmar', mensagem, opcoes),
    avisar: (mensagem, opcoes) => abrir('avisar', mensagem, opcoes),
    perguntar: (mensagem, valor, opcoes) => abrir('perguntar', mensagem, Object.assign({}, opcoes, { valor })),
    rotuloDoBotao, ehPerigoso, separar
  };
  raiz.Dialogo = Dialogo;
  raiz.confirmar = Dialogo.confirmar;
  raiz.avisar = Dialogo.avisar;
  raiz.perguntar = Dialogo.perguntar;
  if (typeof module !== 'undefined' && module.exports) module.exports = Dialogo;
})(typeof window !== 'undefined' ? window : globalThis);
