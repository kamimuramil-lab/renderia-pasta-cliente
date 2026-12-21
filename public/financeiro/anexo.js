// Notinhas e comprovantes: a tela do Financeiro e o pedido de reembolso (em Minhas tarefas) usam ESTE arquivo.
// Foto grande é reduzida aqui antes de subir (foto de celular passa fácil de 5 MB); PDF vai como está.
(function () {
  'use strict';
  const LADO = 2000, LIMITE = 10 * 1024 * 1024;

  function reduzir(arquivo) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(arquivo), img = new Image();
      const pronto = (r) => { URL.revokeObjectURL(url); resolve(r); };
      img.onload = () => {
        const escala = Math.min(1, LADO / Math.max(img.width, img.height));
        if (escala === 1 && arquivo.size <= 1.5 * 1024 * 1024) return pronto(arquivo);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        return c.toBlob((b) => pronto(b || arquivo), 'image/jpeg', 0.85);
      };
      img.onerror = () => pronto(arquivo);
      img.src = url;
    });
  }

  // rota = o endereço de envio. Devolve a chave do arquivo guardado, ou lança erro com a mensagem para a pessoa.
  // cabecalhos: só fora do programa (dentro dele quem põe a sessão é o programa).
  async function enviar(rota, arquivo, cabecalhos) {
    if (!arquivo) throw new Error('Escolha a foto ou o PDF.');
    const ehPdf = arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name);
    if (!ehPdf && !/^image\//.test(arquivo.type)) throw new Error('Envie uma foto (JPG, PNG ou WebP) ou um PDF.');
    const blob = ehPdf ? arquivo : await reduzir(arquivo);
    if (blob.size > LIMITE) throw new Error('O arquivo passa de 10 MB.');
    const corpo = new FormData();
    corpo.append('arquivo', blob, ehPdf ? 'anexo.pdf' : 'anexo.jpg');
    let r;
    try { r = await fetch(rota, { method: 'POST', body: corpo, headers: cabecalhos || {}, cache: 'no-store' }); } catch (e) { throw new Error('Sem conexão: o arquivo não foi enviado.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui enviar o arquivo.');
    return j.k;
  }

  window.rkAnexo = { enviar };
}());
