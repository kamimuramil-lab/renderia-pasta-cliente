// O contrato de um projeto: o texto preenchido sozinho, os passos até "assinado" e o pedido para o programa criar tudo.
// O texto é uma lista de parágrafos com lacunas ({{nome}}, {{valor}}...). O modelo é do escritório (Ajustes); corrigir um
// contrato muda só ele.
'use strict';

window.FinanceiroContrato = (t) => {
  const { K, $, esc, R, D, lerValor, emTexto, janela, confirmar, erroNaJanela, fecharJanela, fazer, avisar, desenhar } = t;

  // Modelo de partida, sem dados de ninguém: cada escritório cola o seu texto em Ajustes.
  const PADRAO = [
    '**CONTRATO DE PRESTAÇÃO DE SERVIÇOS**',
    '**Referência:** Projeto de {{tipo}}, {{proj}}, em {{obra}}.',
    '**Contratante:** {{nome}}, {{doc}}, domiciliado(a) em {{end}}.',
    '**Contratado:** (escreva aqui os dados do seu escritório, em Ajustes).',
    '**01. Objeto.** Elaboração do projeto de {{tipo}} para o imóvel em {{obra}}, nas etapas descritas abaixo.',
    '**02. Etapas.** (liste aqui as etapas e o que é entregue em cada uma, em Ajustes).',
    '**03. Prazos.** (escreva aqui o prazo de cada etapa). Os prazos contam a partir da assinatura, do primeiro pagamento e do recebimento dos documentos, e param enquanto o escritório espera resposta ou aprovação do contratante.',
    '**04. Alterações.** Estão incluídas (quantas) rodadas de alteração por etapa. Mudanças em etapa já aprovada, ou além desse número, são orçadas à parte.',
    '**05. Honorários.** O valor do projeto será de {{valor}}, em {{parcelas}}:',
    '{{lista}}',
    '**06. O que não está incluído.** (escreva aqui: taxas, projetos de outros profissionais, execução da obra, compras, visitas além do combinado).',
    '**07. Responsabilidades do contratante.** Fornecer documentos e informações corretos, responder às dúvidas, aprovar cada etapa por escrito e contratar profissionais habilitados para a obra.',
    '**08. Direitos autorais.** O projeto pertence ao seu autor e serve somente para o imóvel indicado neste contrato. A divulgação de imagens do projeto pelo escritório depende do que for combinado aqui: (escreva).',
    '**09. Dados pessoais.** Os dados do contratante são usados somente para executar este contrato e cumprir obrigações legais.',
    '**10. Encerramento antecipado.** (escreva aqui o prazo de aviso e como ficam as etapas já feitas e os valores pagos).',
    '**11. Foro.** (foro escolhido).',
    '(Cidade), {{data}}.',
    'Assinaturas: ______________________________'
  ];
  const LACUNAS = { tipo: 'tipo de projeto', proj: 'código do projeto', obra: 'endereço da obra', nome: 'nome do cliente', doc: 'CPF e RG', end: 'endereço do cliente', email: 'e-mail do cliente', fone: 'telefone do cliente', valor: 'valor', parcelas: 'número de parcelas', lista: 'lista das parcelas', data: 'data de hoje' };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const porExtenso = (dia) => (dia ? `${Number(dia.slice(8, 10))} de ${MESES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}` : '');

  // PARTES POR SERVIÇO: no modelo, o que fica entre {{se Interiores}} e {{fim}} só entra no contrato cujo tipo fala em
  // Interiores ("Arquitetura + Interiores" também). Dá para juntar: {{se Arquitetura ou Interiores}}. Sem acento e sem
  // diferença de maiúscula.
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const SE_RE = /^\{\{se (.+)\}\}$/i, FIM_RE = /^\{\{fim\}\}$/i;
  const valeParaO = (cond, tipo) => cond.split(/\s+ou\s+|,/i).map((x) => semAcento(x.trim())).filter(Boolean).some((x) => semAcento(tipo).includes(x));
  // devolve cada parágrafo com `entra` (vale para este tipo) e `ctl` (é a marca de começo ou fim de uma parte).
  // Uma parte pode ficar dentro de outra (ex.: {{se Gold ou Premium}} dentro de {{se Arquitetura}}): entra se todas valem.
  function partes(texto, tipo) {
    const pilha = [];
    return texto.map((p) => {
      const se = SE_RE.exec(p.trim()), fora = pilha.every(Boolean);
      if (se) { const v = valeParaO(se[1], tipo); pilha.push(v); return { p, ctl: true, entra: fora && v }; }
      if (FIM_RE.test(p.trim())) { const r = { p, ctl: true, entra: fora }; pilha.pop(); return r; }
      return { p, ctl: false, entra: fora };
    });
  }
  const resolvido = (texto, tipo) => partes(texto, tipo).filter((x) => x.entra && !x.ctl).map((x) => x.p);

  const modelo = () => t.E().dados.modeloContrato || PADRAO;
  const textoDe = (c) => c.texto || modelo();
  const passos = (c) => ({ gerado: '', enviado: '', assinado: '', projeto: '', antigo: '', ...(c.passos || {}) });

  // quem assina é quem marcou "Cliente em contrato" (pode ser um casal); sem isso, a primeira pessoa da ficha
  const contratantes = (f) => {
    const l = f ? f.pessoas : [];
    const c = l.filter((p) => p.papel === 'Cliente em contrato');
    return c.length ? c : l.slice(0, 1);
  };
  const documentos = (p) => [p.cnpj ? `CNPJ ${p.cnpj}` : '', p.cpf ? (p.cnpj ? `representada por CPF ${p.cpf}` : `CPF ${p.cpf}`) : '', p.rg ? `RG ${p.rg}` : ''].filter(Boolean).join(', ');
  const juntar = (l) => (l.length > 1 ? l.slice(0, -1).join('; ') + ' e ' + l[l.length - 1] : l[0] || '');
  function preenchimento(c, gente) {
    const p = gente[0] || {};
    const endereco = p.end ? p.end + (p.cep ? ', CEP ' + p.cep : '') : '';
    return {
      tipo: c.tipo, proj: c.proj, obra: p.obra || '', nome: juntar(gente.map((x) => x.nome).filter(Boolean)), doc: juntar(gente.map(documentos).filter(Boolean)), end: endereco,
      email: p.email || '', fone: p.fone || '', data: porExtenso(t.E().hoje),
      valor: R(c.valor), parcelas: c.parcelas.length === 1 ? '1 parcela' : `${c.parcelas.length} parcelas`,
      lista: c.parcelas.map((x, i) => `${i + 1}ª: ${R(x.valor)} em ${D(x.venc)}`).join('\n')
    };
  }

  // ---------------------------------------------------------------- a folha
  const LACUNA_RE = /\{\{(\w+)\}\}/g;
  const marca = (k, d) => `<mark data-k="${k}" contenteditable="false">${d ? (d[k] ? esc(d[k]).replace(/\n/g, '<br>') : '…') : esc(LACUNAS[k])}</mark>`;
  const miolo = (par, d) => esc(par).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(LACUNA_RE, (_, k) => (Object.prototype.hasOwnProperty.call(LACUNAS, k) ? marca(k, d) : esc(`(${k})`)));
  // Marcação do modelo, uma linha por parágrafo: "# Título", "## Seção", "---" (página nova) e linhas "| a | b |" (tabela;
  // linhas seguidas viram uma tabela só). `d` = dados do contrato (d.tipo escolhe as partes por serviço).
  function folha(texto, d, editar) {
    const tipo = d ? d.tipo : '';
    if (editar) {
      // corrigindo: cada linha como está (dá para mexer em tudo); a parte de outro serviço fica guardada e fechada
      const l = partes(texto, tipo), html = [];
      for (let i = 0; i < l.length; i++) {
        if (l[i].ctl && SE_RE.test(l[i].p.trim()) && !l[i].entra) {
          const bloco = [l[i].p];
          let nivel = 1;
          while (i + 1 < l.length && nivel > 0) {
            const x = l[++i].p.trim();
            if (SE_RE.test(x)) nivel++; else if (FIM_RE.test(x)) nivel--;
            bloco.push(l[i].p);
          }
          html.push(`<div class="parte-fora" data-bloco="${esc(encodeURIComponent(JSON.stringify(bloco)))}" contenteditable="false">${esc(SE_RE.exec(bloco[0].trim())[1])}: não entra neste contrato</div>`);
          continue;
        }
        if (l[i].ctl) { html.push(`<p class="parte-marca" data-ctl="${esc(l[i].p.trim())}" contenteditable="false">${esc(SE_RE.test(l[i].p.trim()) ? 'Só para ' + SE_RE.exec(l[i].p.trim())[1] + ':' : 'fim da parte')}</p>`); continue; }
        if (l[i].p === '{{lista}}') { html.push(`<p data-lista>${marca('lista', d)}</p>`); continue; }
        html.push(`<p contenteditable="true" spellcheck="false">${miolo(l[i].p, d)}</p>`);
      }
      return html.join('');
    }
    const l = resolvido(texto, tipo), html = [];
    for (let i = 0; i < l.length; i++) {
      const par = l[i];
      if (par === '{{lista}}') { html.push(`<p data-lista>${marca('lista', d)}</p>`); continue; }
      if (par.trim() === '---') { html.push('<div class="pagina-nova"></div>'); continue; }
      const titulo = /^(#{1,2})\s+(.+)$/.exec(par);
      if (titulo) { html.push(titulo[1].length === 1 ? `<h2 class="ct-titulo">${miolo(titulo[2], d)}</h2>` : `<h3 class="ct-secao">${miolo(titulo[2], d)}</h3>`); continue; }
      if (par.trim().startsWith('|')) {
        const linhas = [];
        while (i < l.length && l[i].trim().startsWith('|')) linhas.push(l[i++].trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim()));
        i--;
        html.push(`<table class="ct-tabela"><tbody>${linhas.map((cel) => `<tr>${cel.map((x) => `<td>${miolo(x, d)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        continue;
      }
      html.push(`<p${html.length ? '' : ' class="meio"'}>${miolo(par, d)}</p>`);
    }
    return html.join('');
  }
  // da tela de volta para o texto com lacunas: só texto e negrito, nada colado de fora entra como código
  function lerFolha(el) {
    const ler = (n) => [...n.childNodes].map((x) => {
      if (x.nodeType === 3) return x.data.replace(/\*\*|\{\{|\}\}/g, '');
      if (x.nodeName === 'MARK' && x.dataset.k) return `{{${x.dataset.k}}}`;
      if (x.nodeName === 'MARK') return '';
      if (x.nodeName === 'BR') return ' ';
      if (/^(B|STRONG)$/.test(x.nodeName) && x.textContent.trim()) return `**${ler(x).replace(/\*\*/g, '')}**`;
      return ler(x);
    }).join('');
    return [...el.children].flatMap((p) => {
      if (p.dataset.bloco) { try { return JSON.parse(decodeURIComponent(p.dataset.bloco)); } catch (e) { return []; } }
      if (p.dataset.ctl) return [p.dataset.ctl];
      return [p.hasAttribute('data-lista') ? '{{lista}}' : ler(p).replace(/\s+/g, ' ').trim()];
    }).filter(Boolean);
  }
  const lacunasDe = (texto) => new Set(texto.flatMap((p) => [...p.matchAll(LACUNA_RE)].map((m) => m[1])));
  const faltando = (texto, d) => [...lacunasDe(resolvido(texto, d.tipo))].filter((k) => !d[k]).map((k) => LACUNAS[k]);

  // ---------------------------------------------------------------- os passos
  const PASSOS = [['ficha', 'Ficha do cliente'], ['gerado', 'Contrato'], ['enviado', 'No DocuSign'], ['assinado', 'Assinado'], ['projeto', 'Projeto criado']];
  function passosHtml(c, f) {
    const p = passos(c), tem = !!(f && f.pessoas.length);
    if (p.antigo && !p.gerado && !p.assinado) return `<div class="caixa passos-fim"><span class="dim men">Contrato de antes do RENDERIA: sem os passos.</span><button class="peq" data-ac="ctAntigoNao" data-v="${esc(c.id)}">Mostrar os passos</button></div>`;
    const feito = { ficha: tem || !!p.gerado || !!p.assinado, gerado: !!p.gerado || !!p.assinado, enviado: !!p.enviado || !!p.assinado, assinado: !!p.assinado, projeto: !!p.projeto };
    const agora = PASSOS.find(([k]) => !feito[k]);
    if (!agora) return `<div class="caixa passos-fim"><span><span class="selo ok">assinado ${D(p.assinado)}</span> <span class="dim men">Projeto criado em ${D(p.projeto)}${c.projeto && c.projeto.nome ? ': ' + esc(c.projeto.nome) : ''}</span></span></div>`;
    const b = (ac, rotulo, cls = 'pri') => `<button class="peq ${cls}" data-ac="${ac}" data-v="${esc(c.id)}">${rotulo}</button>`;
    const acoes = {
      ficha: f ? (f.aberta ? b('ppFichaCopiar', 'Copiar o link') : b('ppFichaAbrir', 'Reabrir o link')) : b('ppFichaAbrir', 'Gerar o link'),
      gerado: b('ctConferir', 'Conferir e gerar'),
      enviado: b('ctEnviado', 'Já enviei'),
      assinado: b('ctAssinar', 'Assinou: anexar o PDF'),
      projeto: t.noPrograma ? b('ctCriar', 'Criar tudo') : '<span class="dim men">no programa do computador</span>'
    };
    // a ficha pode não vir (dados já conhecidos): dá para ir direto conferir o contrato
    const semFicha = agora[0] === 'ficha' ? b('ctConferir', 'Sem ficha: preencher', '') : '';
    const antigo = !p.gerado && !p.assinado ? `<div class="passos-nota"><button class="lk men" data-ac="ctAntigo" data-v="${esc(c.id)}">Este contrato é de antes do RENDERIA: não precisa dos passos</button></div>` : '';
    return `<div class="passos">${PASSOS.map(([k, nome]) => `<div class="passo ${feito[k] ? 'feito' : k === agora[0] ? 'agora' : ''}"><b>${nome}</b>${feito[k] ? `<span class="dim men">${p[k] ? D(p[k]) : 'feito'}</span>${(k === 'enviado' || k === 'assinado') && !p.projeto && !(k === 'enviado' && p.assinado) ? `<button class="lk men" data-ac="ctDesfazer" data-v="${esc(c.id)}|${k}">desfazer</button>` : ''}` : k === agora[0] ? acoes[k] + semFicha : '<span class="dim men">depois</span>'}</div>`).join('')}</div>${antigo}`;
  }

  // na lista: o que falta num contrato novo até o projeto nascer ('' = já passou dessa fase)
  function esperando(c, f) {
    const p = passos(c);
    if (!c.passos || p.antigo || p.projeto) return '';
    if (p.assinado) return 'Criar o projeto';
    if (p.enviado) return 'Esperando assinar';
    if (p.gerado) return 'Enviar no DocuSign';
    return f && f.pessoas.length ? 'Fazer o contrato' : 'Esperando a ficha';
  }

  function caixa(c, f) {
    const p = passos(c), d = preenchimento(c, contratantes(f));
    const pdfAssinado = c.assinado ? `<button class="peq" data-ac="ctVerAssinado" data-v="${esc(c.id)}">Abrir o assinado</button>` : '';
    const minuta = p.assinado ? '' : `<button class="peq" data-ac="ctMinuta" data-v="${esc(c.id)}" title="PDF só para o cliente ler antes de assinar">Compartilhar minuta</button>`;
    const botoes = p.antigo && !p.gerado ? pdfAssinado : `${pdfAssinado}${minuta}<button class="peq" data-ac="ctConferir" data-v="${esc(c.id)}">${p.assinado ? 'Ver inteiro' : 'Conferir e corrigir'}</button>${p.gerado ? `<button class="peq" data-ac="ctPdf" data-v="${esc(c.id)}">PDF</button>` : ''}`;
    if (p.antigo && !p.gerado && !c.assinado) return '';
    return `<div class="caixa"><div class="cab"><h2>Contrato</h2><div class="lin">${botoes}</div></div>${f && f.pessoas.length ? `<div class="papel contrato">${folha(textoDe(c), d)}</div>` : '<p class="dim">Aparece aqui, já preenchido, quando a ficha do cliente chegar.</p>'}</div>`;
  }

  // ---------------------------------------------------------------- conferir e corrigir
  const campo = (rotulo, nome, valor, extra = '', tudo) => `<div${tudo ? ' class="tudo"' : ''}><label>${rotulo}</label><input name="${nome}" value="${esc(valor || '')}" ${extra} autocomplete="off"></div>`;
  function conferir(id) {
    const c = t.contrato(id);
    if (!c) return;
    const f = t.PP().ficha(id);
    if (!t.PP().pronto()) return avisar('Ainda estou carregando os dados do cliente. Tente de novo em um instante.', true);
    const p = passos(c), gente = contratantes(f);
    if (p.assinado) return janela('Contrato assinado', `<p class="dim">Assinado em ${D(p.assinado)}: o texto não muda mais aqui.</p><div class="papel contrato alto">${folha(textoDe(c), preenchimento(c, gente))}</div>`, '', null, { larga: true });
    const g = { papel: 'Cliente em contrato', nome: c.cliente, cpf: '', rg: '', cnpj: '', nasc: '', fone: '', email: '', end: '', cep: '', obra: '', alim: '', ...(gente[0] || {}) };
    let texto = textoDe(c);
    let parc = c.parcelas.map((x) => ({ id: x.id, venc: x.venc, valor: x.valor, fixa: !!x.pagoEm }));
    const atual = () => ({ ...c, proj: g.proj, tipo: g.tipoC, valor: g.valorC, parcelas: parc });
    g.proj = c.proj; g.tipoC = c.tipo; g.valorC = c.valor;
    const pessoasDoContrato = () => [g, ...gente.slice(1)];
    const linhas = () => parc.map((x, i) => `<div class="linhap"><b class="n">${i + 1}/${parc.length}</b><input type="date" data-p="venc" data-i="${i}" value="${esc(x.venc)}"${x.fixa ? ' disabled' : ''} aria-label="Vencimento ${i + 1}"><input data-p="valor" data-i="${i}" value="${emTexto(x.valor)}" inputmode="decimal"${x.fixa ? ' disabled title="Já recebida: não muda"' : ''} aria-label="Valor ${i + 1}"></div>`).join('');
    janela('Conferir e corrigir o contrato', `<div class="confere"><div>
        <p class="dim men">O que você mudar aqui já aparece em amarelo no contrato.</p>
        <div class="campos">${campo('Nome completo', 'nome', g.nome, 'maxlength="120"', true)}${campo('CPF', 'cpf', g.cpf, 'maxlength="14" data-mascara="cpf"')}${campo('RG', 'rg', g.rg, 'maxlength="25"')}${campo('CNPJ, se for empresa', 'cnpj', g.cnpj, 'maxlength="18" data-mascara="cnpj"')}${campo('CEP', 'cep', g.cep, 'maxlength="9" data-mascara="cep"')}${campo('Endereço do cliente', 'end', g.end, 'maxlength="200"', true)}${campo('Endereço da obra', 'obra', g.obra, 'maxlength="200"', true)}${campo('Código do projeto', 'proj', g.proj, 'maxlength="80"')}${t.campoTipo('tipoC', g.tipoC)}${campo('Valor do contrato (R$)', 'valorC', emTexto(g.valorC), 'inputmode="decimal"')}<div><label>Nº de parcelas</label><div class="lin" style="flex-wrap:nowrap"><input name="n" type="number" min="1" max="120" value="${parc.length}" aria-label="Número de parcelas"><button type="button" class="peq" id="ctDividir">Dividir</button></div></div></div>
        ${gente.length > 1 ? `<p class="dim men">Assina também: ${gente.slice(1).map((x) => esc(x.nome)).join(', ')} (corrija no cadastro, abaixo na tela).</p>` : ''}
        <div id="ctLinhas">${linhas()}</div><p id="ctSoma" class="erro"></p></div>
      <div><div class="cab"><span class="dim men">Clique numa frase para corrigir o texto. Vale só para este contrato.</span><button type="button" class="peq" id="ctModelo">Voltar ao texto do modelo</button></div><div class="papel contrato alto" id="ctFolha">${folha(texto, preenchimento(atual(), pessoasDoContrato()), true)}</div></div></div>`,
      p.gerado ? 'Salvar e gerar o PDF de novo' : 'Está certo, gerar o PDF', async () => salvar(c, gente, g, parc, lerFolha($('#ctFolha')), pessoasDoContrato()), { larga: true });

    const form = $('#janela form');
    // Enter num campo não gera o contrato sem querer; no texto, só se cola texto puro
    form.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.preventDefault(); });
    $('#ctFolha').addEventListener('paste', (ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); });
    const pintar = () => {
      const d = preenchimento(atual(), pessoasDoContrato());
      document.querySelectorAll('#ctFolha mark[data-k]').forEach((m) => { m.innerHTML = d[m.dataset.k] ? esc(d[m.dataset.k]).replace(/\n/g, '<br>') : '…'; });
      const s = K.soma(parc);
      $('#ctSoma').textContent = s === g.valorC ? '' : `As parcelas somam ${R(s)} e o contrato é ${R(g.valorC)}.`;
    };
    form.addEventListener('input', (ev) => {
      const e = ev.target;
      if (e.dataset.p) {
        const x = parc[Number(e.dataset.i)];
        if (e.dataset.p === 'valor') x.valor = lerValor(e.value) || 0; else if (e.value) x.venc = e.value;
      } else if (e.name === 'valorC') g.valorC = lerValor(e.value) || 0;
      else if (e.name === 'tipoC') {
        // mudou o serviço: a folha mostra as partes do tipo novo, sem perder o que já foi corrigido nela
        g.tipoC = e.value.trim();
        texto = lerFolha($('#ctFolha'));
        $('#ctFolha').innerHTML = folha(texto, preenchimento(atual(), pessoasDoContrato()), true);
      }
      else if (e.name && e.name !== 'n') g[e.name] = e.value.trim();
      else return;
      pintar();
    });
    $('#ctDividir').onclick = () => {
      const n = Math.round(Number(form.elements.n.value)), fixas = parc.filter((x) => x.fixa), antigas = parc.filter((x) => !x.fixa), resto = g.valorC - K.soma(fixas);
      const abertas = n - fixas.length;
      if (!(n >= 1 && n <= 120) || abertas < 1 || resto < abertas) return erroNaJanela(fixas.length ? `Já há ${fixas.length} parcela(s) recebida(s): diga um número maior.` : 'Confira o valor e o número de parcelas.');
      const primeira = (antigas[0] || parc[parc.length - 1]).venc;
      parc = [...fixas, ...K.parcelar(resto, abertas, primeira).map((x, i) => ({ id: antigas[i] ? antigas[i].id : '', venc: x.venc, valor: x.valor, fixa: false }))];
      $('#ctLinhas').innerHTML = linhas();
      erroNaJanela('');
      pintar();
    };
    $('#ctModelo').onclick = () => { texto = modelo(); $('#ctFolha').innerHTML = folha(texto, preenchimento(atual(), pessoasDoContrato()), true); };
    pintar();
  }

  // cada parte é salva à parte; se uma falhar, o que já foi salvo vale e é só salvar de novo
  async function salvar(c, gente, g, parc, texto, pessoas) {
    const doModelo = lacunasDe(modelo()), noTexto = lacunasDe(texto);
    const sumiu = [...doModelo].filter((k) => !noTexto.has(k)).map((k) => LACUNAS[k] || k);
    if (sumiu.length) return erroNaJanela(`Saiu do texto: ${sumiu.join(', ')}. Use "Voltar ao texto do modelo" para trazer de volta.`);
    const d = preenchimento({ ...c, proj: g.proj, tipo: g.tipoC, valor: g.valorC, parcelas: parc }, pessoas);
    const vazio = faltando(texto, d);
    if (vazio.length) return erroNaJanela(`Falta preencher: ${vazio.join(', ')}.`);
    if (K.soma(parc) !== g.valorC) return erroNaJanela('As parcelas não somam o valor do contrato.');
    if (t.E().dados.contratos.some((x) => x.id !== c.id && x.proj === g.proj)) return erroNaJanela(`Já existe um contrato "${g.proj}".`);

    const antes = gente[0];
    const pessoa = {};
    for (const k of ['papel', 'nome', 'nasc', 'fone', 'email', 'end', 'cep', 'obra', 'alim', 'rg', 'cpf', 'cnpj']) pessoa[k] = String(g[k] || '').trim();
    if (!antes || Object.keys(pessoa).some((k) => pessoa[k] !== String(antes[k] || ''))) {
      if (!(await t.PP().corrigirFicha(c.id, antes ? antes.id : '', pessoa))) return erroNaJanela('Não consegui salvar o cadastro do cliente.');
    }
    if (g.proj !== c.proj || g.tipoC !== c.tipo || (antes && c.cliente === antes.nome && pessoa.nome !== antes.nome)) {
      if (!(await fazer('contrato.mudar', { contrato: c.id, proj: g.proj, tipo: g.tipoC, ...(antes && c.cliente === antes.nome ? { cliente: pessoa.nome } : {}) }))) return erroNaJanela('Não consegui salvar o contrato.');
    }
    const mudouParcela = g.valorC !== c.valor || JSON.stringify(parc.map((x) => [x.id, x.venc, x.valor])) !== JSON.stringify(c.parcelas.map((x) => [x.id, x.venc, x.valor]));
    if (mudouParcela && !(await fazer('contrato.parcelas', { contrato: c.id, valor: g.valorC, parcelas: parc.filter((x) => !x.fixa).map((x) => ({ id: x.id, venc: x.venc, valor: x.valor })) }))) return erroNaJanela('Não consegui salvar as parcelas.');
    const reenviar = !!passos(c).enviado;
    const igual = JSON.stringify(texto) === JSON.stringify(modelo());
    if (!(await fazer('contrato.texto', { contrato: c.id, texto: igual ? null : texto }, reenviar ? 'Corrigido. Envie o PDF novo no DocuSign e cancele o antigo lá.' : 'PDF pronto. Envie no DocuSign e marque aqui.'))) return erroNaJanela('Não consegui gerar o contrato.');
    return true;
  }

  // ---------------------------------------------------------------- PDF (a folha inteira, na tela de impressão do Financeiro)
  function pdf(id) {
    const c = t.contrato(id), f = t.PP().ficha(id);
    if (!c) return;
    const d = preenchimento(c, contratantes(f)), vazio = faltando(textoDe(c), d);
    if (vazio.length) return avisar(`Falta preencher: ${vazio.join(', ')}. Abra "Conferir e corrigir".`, true);
    t.abrirFolha('Contrato ' + c.proj, `<div class="papel contrato inteiro">${folha(textoDe(c), d)}</div>`);
  }

  // A minuta é só para o cliente ler: não muda os passos, e o que ainda falta preencher sai como linha em branco.
  function minuta(id) {
    const c = t.contrato(id);
    if (!c) return;
    if (!t.PP().pronto()) return avisar('Ainda estou carregando os dados do cliente. Tente de novo em um instante.', true);
    const d = preenchimento(c, contratantes(t.PP().ficha(id)));
    if (!d.nome) d.nome = c.cliente;
    const vazio = faltando(textoDe(c), d);
    for (const k of Object.keys(LACUNAS)) if (!d[k]) d[k] = '____________';
    t.abrirFolha('Minuta ' + c.proj, `${vazio.length ? `<p class="dim men nao-imprime" style="text-align:center;margin-bottom:8px">Ainda em branco nesta minuta: ${esc(vazio.join(', '))}.</p>` : ''}<div class="papel contrato inteiro minuta"><span class="marca-minuta" aria-hidden="true">MINUTA</span><p class="aviso-minuta">Minuta para leitura. Ainda não é o contrato para assinar.</p>${folha(textoDe(c), d)}</div>`);
  }

  // ---------------------------------------------------------------- o modelo do escritório (Ajustes)
  function ajustesHtml() {
    return `<div class="caixa"><div class="cab"><h2>Modelo do contrato</h2><button class="peq" data-ac="ctEditarModelo">Editar</button></div><p class="dim men">${t.E().dados.modeloContrato ? 'O texto do seu escritório. O RENDERIA preenche sozinho o que está em amarelo.' : 'Ainda é o modelo de exemplo: complete o que está entre parênteses ou cole o texto do seu contrato. Antes de usar com um cliente, peça para um advogado conferir.'}</p></div>`;
  }
  // No modelo o texto é digitado corrido: uma linha por parágrafo, **negrito** e as lacunas entre chaves.
  function editarModelo() {
    janela('Modelo do contrato', `<p class="dim men">Uma linha por parágrafo. Para negrito, ponha entre ** **. Onde o RENDERIA deve preencher, escreva:</p>
      <p class="men">${Object.keys(LACUNAS).map((k) => `<button type="button" class="peq" data-lac="${k}" title="Inserir onde está o cursor">{{${k}}}</button> <span class="dim">${esc(LACUNAS[k])}</span>`).join(' &nbsp; ')}</p>
      <p class="dim men">Para arrumar a folha: <b># Título</b>, <b>## Seção</b>, <b>---</b> sozinho começa outra página, e linhas como <b>| Cliente | {{nome}} |</b> viram tabela. Para uma parte que só entra em um serviço, ponha <b>{{se Interiores}}</b> numa linha, o texto, e <b>{{fim}}</b> noutra (vale "{{se Arquitetura ou Interiores}}"). Vale também o pacote, como <b>{{se Gold ou Premium}}</b>, e uma parte pode ficar dentro de outra. Os serviços e o pacote são os marcados no contrato.</p>
      <textarea name="texto" rows="18" spellcheck="true" aria-label="Texto do modelo">${esc(modelo().join('\n'))}</textarea>
      <p class="dim men">Vale para os contratos que ainda não tiveram o texto corrigido à mão e ainda não foram assinados.</p>`, 'Salvar modelo', async (f) => {
      const texto = f.texto.value.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!texto.length) return erroNaJanela('O modelo está vazio.');
      const estranhas = [...lacunasDe(texto)].filter((k) => !LACUNAS[k] && k !== 'fim');
      if (estranhas.length) return erroNaJanela(`Não conheço: ${estranhas.map((k) => `{{${k}}}`).join(', ')}.`);
      if (texto.some((l) => l.includes('{{lista}}') && l !== '{{lista}}' && !l.startsWith('|'))) return erroNaJanela('{{lista}} precisa estar sozinha na linha (ou numa linha de tabela).');
      let abertas = 0;
      for (const l of texto) {
        if (SE_RE.test(l)) abertas++; else if (FIM_RE.test(l)) { if (!abertas) return erroNaJanela('Há um {{fim}} sem o {{se ...}} antes.'); abertas--; }
      }
      if (abertas) return erroNaJanela(abertas === 1 ? 'Falta o {{fim}} de uma parte.' : `Faltam ${abertas} {{fim}}.`);
      return !!(await fazer('contrato.modelo', { texto }, 'Modelo salvo.'));
    }, { larga: true });
    const area = $('#janela textarea');
    $('#janela .jan').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-lac]');
      if (!b) return;
      area.setRangeText(`{{${b.dataset.lac}}}`, area.selectionStart, area.selectionEnd, 'end');
      area.focus();
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    area.focus();
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
  }

  // ---------------------------------------------------------------- assinado
  function assinar(id) {
    const c = t.contrato(id);
    if (!c) return;
    janela('Contrato assinado', `<p>Anexe o PDF assinado que o DocuSign mandou.</p><div class="campos"><div class="tudo"><label>PDF assinado (até 10 MB)</label><input name="arq" type="file" accept=".pdf,application/pdf"></div></div>`, 'Guardar', async (f) => {
      const arq = f.arq.files[0];
      if (!arq) return erroNaJanela('Escolha o PDF assinado.');
      if (!/\.pdf$/i.test(arq.name)) return erroNaJanela('O arquivo precisa ser um PDF.');
      const anexo = await t.L().enviarDaJanela(f.arq);
      if (!anexo) return false;
      return !!(await fazer('contrato.assinado', { contrato: id, anexo }, t.noPrograma ? 'Guardado. Agora dá para criar o projeto.' : 'Guardado. O projeto é criado no programa do computador.'));
    });
  }

  const acoes = {
    ctConferir: (id) => conferir(id),
    ctPdf: (id) => pdf(id),
    ctMinuta: (id) => minuta(id),
    ctEnviado: (id) => fazer('contrato.passo', { contrato: id, passo: 'enviado' }, 'Anotado. Quando o DocuSign avisar que assinou, anexe o PDF aqui.'),
    ctAssinar: (id) => assinar(id),
    ctDesfazer: (v) => {
      const [id, qual] = v.split('|');
      if (qual === 'enviado') return fazer('contrato.passo', { contrato: id, passo: 'enviado', feito: false }, 'Desfeito.');
      return confirmar('Desfazer "assinado"', 'O PDF assinado que você anexou é apagado. Dá para anexar de novo.', 'Desfazer', async () => !!(await fazer('contrato.assinado', { contrato: id }, 'Desfeito.')));
    },
    ctVerAssinado: (id) => { const c = t.contrato(id); if (c && c.assinado && t.E().urls && t.E().urls[c.assinado.k]) t.abrirLink(t.E().urls[c.assinado.k]); else avisar('Não consegui abrir o PDF agora. Atualize a tela.', true); },
    ctAntigo: (id) => fazer('contrato.passo', { contrato: id, passo: 'antigo' }, 'Pronto: sem os passos neste contrato.'),
    ctAntigoNao: (id) => fazer('contrato.passo', { contrato: id, passo: 'antigo', feito: false }),
    ctCriar: (id) => t.pedirCriacao(id),
    ctEditarModelo: () => editarModelo()
  };

  return { passosHtml, esperando, caixa, ajustesHtml, acoes };
};
