// Confere o que foi digitado nos formulários que o CLIENTE preenche (pedido de orçamento e ficha para o contrato).
// O MESMO arquivo vale na página e no servidor: o que a página aceita é o que o servidor aceita.
(function (raiz) {
  'use strict';
  const soNum = (t) => String(t || '').replace(/\D/g, '');
  const DDD = '11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' ');
  function cpfOk(t) {
    const n = soNum(t);
    if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
    const d = (k) => { let s = 0; for (let i = 0; i < k; i++) s += Number(n[i]) * (k + 1 - i); return s * 10 % 11 % 10; };
    return d(9) === Number(n[9]) && d(10) === Number(n[10]);
  }
  // o CNPJ novo (desde julho de 2026) pode ter letras nas 12 primeiras posições
  function cnpjOk(t) {
    const n = String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (!/^[0-9A-Z]{12}\d{2}$/.test(n) || /^(.)\1+$/.test(n)) return false;
    const d = (k) => { let s = 0, p = 2; for (let i = k - 1; i >= 0; i--) { s += (n.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return d(12) === Number(n[12]) && d(13) === Number(n[13]);
  }
  const ERROS_EMAIL = { 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.com.br': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com', 'yahoo.con': 'yahoo.com' };
  const dataOk = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t + 'T12:00:00Z')) && new Date(t + 'T12:00:00Z').toISOString().slice(0, 10) === t;

  // cada regra devolve '' (certo) ou a frase que aparece embaixo do campo
  const REGRAS = {
    email(v) {
      const e = String(v).trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) || e.includes('..')) return 'Confira o e-mail. Exemplo: nome@gmail.com';
      const certo = Object.prototype.hasOwnProperty.call(ERROS_EMAIL, e.split('@')[1]) ? ERROS_EMAIL[e.split('@')[1]] : '';
      return certo ? `Confira o e-mail. Não seria ${e.split('@')[0]}@${certo}?` : '';
    },
    fone(v) {
      let n = soNum(v);
      if (/[a-z]/i.test(v)) return 'O telefone só tem números.';
      if (/^\s*\+(?!55)/.test(v)) return n.length >= 8 && n.length <= 15 ? '' : 'Confira o telefone com o código do país.';
      if (/^\s*\+55/.test(v)) n = n.slice(2);
      if (n.length < 10) return 'Faltam números. Escreva o DDD e o telefone.';
      if (n.length > 11) return 'Tem números a mais. Escreva só o DDD e o telefone.';
      if (!DDD.includes(n.slice(0, 2))) return `O DDD ${n.slice(0, 2)} não existe.`;
      if (/^(\d)\1+$/.test(n.slice(2))) return 'Confira o telefone.';
      if (n.length === 11 && n[2] !== '9') return 'Celular com 9 números começa com 9.';
      if (n.length === 10 && !/[2-5]/.test(n[2])) return 'Falta um número no celular.';
      return '';
    },
    cpf: (v) => (cpfOk(v) ? '' : 'Este CPF não existe. Confira os números.'),
    cnpj: (v) => (cnpjOk(v) ? '' : 'Este CNPJ não existe. Confira os números.'),
    cep: (v) => (soNum(v).length === 8 ? '' : 'O CEP tem 8 números.'),
    rg: (v) => (/\d/.test(v) && String(v).replace(/[^0-9a-z]/gi, '').length >= 5 ? '' : 'Confira o RG.'),
    nome: (v) => (/\d/.test(v) || String(v).trim().length < 3 ? 'Escreva o nome.' : ''),
    inteiro: (v) => (String(v).trim().split(/\s+/).length < 2 ? 'Escreva o nome completo.' : ''),
    nasc: (v, hoje) => (!dataOk(v) || v < '1900-01-01' || v > hoje ? 'Confira a data.' : ''),
    m2: (v) => (Number(String(v).replace(',', '.')) > 0 && Number(String(v).replace(',', '.')) < 100000 ? '' : 'Confira a metragem.')
  };

  // Os campos das duas fichas, na ordem em que aparecem. `ob` = obrigatório; `v` = regras; `max` = tamanho.
  const PEDIDO = [
    { n: 'nome', t: 'Nome completo', ob: 1, v: 'nome inteiro', max: 120, auto: 'name' },
    { n: 'email', t: 'E-mail', ob: 1, v: 'email', max: 120, modo: 'email', auto: 'email' },
    { n: 'fone', t: 'Telefone com DDD', ob: 1, v: 'fone', max: 25, modo: 'tel', auto: 'tel', mascara: 'fone' },
    { n: 'niver', t: 'Aniversário', tipo: 'date', v: 'nasc', max: 10 },
    { n: 'prof', t: 'Profissão', max: 80 },
    { n: 'tipo', t: 'Tipo de serviço', ob: 1, lista: 'tipos', max: 60 },
    { n: 'como', t: 'Como nos conheceu?', ob: 1, lista: 'como', max: 60 },
    { n: 'end', t: 'Endereço da obra', ob: 1, max: 200 },
    { n: 'm2', t: 'Tamanho em m²', v: 'm2', max: 8, modo: 'decimal', dica: 'Pode ser aproximado.' },
    { n: 'invest', t: 'Quanto pretende investir?', ob: 1, max: 80, dica: 'Considere projeto, gestão e execução.' },
    { n: 'quer', t: 'Como podemos ajudar?', ob: 1, texto: 1, max: 2000 },
    { n: 'porque', t: 'Por que acredita que somos a escolha certa?', texto: 1, max: 2000 }
  ];
  // O que o escritório escolheu mostrar no pedido (Propostas > Ajustar o formulário): { campo: 'nao' | 'sim' | 'ob' }. O que não
  // estiver escolhido vale como na lista acima. O nome é sempre obrigatório.
  const ARQUIVOS = { n: 'arquivos', t: 'Fotos, plantas ou referências' };
  const situacaoDoCampo = (c, escolha) => (c.n === 'nome' ? 'ob' : (escolha && ['nao', 'sim', 'ob'].includes(escolha[c.n]) ? escolha[c.n] : c.ob ? 'ob' : 'sim'));
  const camposDoPedido = (escolha) => PEDIDO.map((c) => ({ ...c, ob: situacaoDoCampo(c, escolha) === 'ob' ? 1 : 0, fora: situacaoDoCampo(c, escolha) === 'nao' }));
  const PAPEIS = ['Cliente em contrato', 'Cônjuge', 'Filho(a)'];
  // para filho(a) só o nome e o nascimento são obrigatórios
  const FICHA = [
    { n: 'papel', t: 'Este cadastro é de', ob: 1, lista: 'papeis', max: 30, sempre: 1 },
    { n: 'nome', t: 'Nome completo', ob: 1, v: 'nome inteiro', max: 120, auto: 'name', sempre: 1 },
    { n: 'rg', t: 'RG', ob: 1, v: 'rg', max: 25 },
    { n: 'cpf', t: 'CPF', ob: 1, v: 'cpf', max: 14, modo: 'numeric', mascara: 'cpf' },
    { n: 'cnpj', t: 'CNPJ, se for empresa', v: 'cnpj', max: 18, mascara: 'cnpj' },
    { n: 'nasc', t: 'Data de nascimento', ob: 1, tipo: 'date', v: 'nasc', max: 10, sempre: 1 },
    { n: 'fone', t: 'Telefone com DDD', ob: 1, v: 'fone', max: 25, modo: 'tel', auto: 'tel', mascara: 'fone' },
    { n: 'email', t: 'E-mail', v: 'email', max: 120, modo: 'email', auto: 'email' },
    { n: 'end', t: 'Endereço residencial, com complemento', ob: 1, max: 200 },
    { n: 'cep', t: 'CEP', v: 'cep', max: 9, modo: 'numeric', mascara: 'cep' },
    { n: 'obra', t: 'Endereço da obra, com complemento', ob: 1, max: 200 },
    { n: 'alim', t: 'Alguma restrição alimentar?', max: 200 }
  ];

  // confere UM campo; `listas` = as opções que valem para os campos de escolha
  function conferirCampo(c, valor, { hoje, listas = {}, filho = false } = {}) {
    const v = String(valor === undefined || valor === null ? '' : valor).trim();
    if (!v) return c.ob && !(filho && !c.sempre) ? (c.lista ? 'Escolha uma opção.' : 'Preencha este campo.') : '';
    if (v.length > c.max) return 'Texto grande demais.';
    if (c.lista && !(listas[c.lista] || []).includes(v)) return 'Escolha uma opção.';
    for (const r of (c.v || '').split(' ').filter(Boolean)) { const erro = REGRAS[r](v, hoje); if (erro) return erro; }
    return '';
  }
  // confere o formulário inteiro -> { campo: frase } só com o que está errado
  function conferir(campos, dados, opcoes = {}) {
    const erros = {}, filho = dados && dados.papel === 'Filho(a)';
    for (const c of campos) { const e = conferirCampo(c, dados && dados[c.n], { ...opcoes, filho }); if (e) erros[c.n] = e; }
    return erros;
  }

  const api = { REGRAS, PEDIDO, ARQUIVOS, situacaoDoCampo, camposDoPedido, FICHA, PAPEIS, conferir, conferirCampo, cpfOk, cnpjOk, soNum };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.Conferir = api;
})(typeof window === 'object' ? window : this);
