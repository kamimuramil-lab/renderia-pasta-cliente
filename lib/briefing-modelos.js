// lib/briefing-modelos.js
// MODELOS DE BRIEFING (dez/2026). Cada modelo tem duas partes, como no Monday do Rodrigo:
//   1) CONVERSA: perguntas abertas (tipo 'texto'), a lista de moradores (tipo 'moradores') e o que será levado (tipo 'levar').
//   2) CHECKLIST DE ESPAÇOS E EQUIPAMENTOS: blocos (secoes) com uma linha por item e uma coluna por ambiente. Bloco sem colunas = só observação.
// `novo: true` marca o que foi ACRESCENTADO na revisão do modelo original (a tela mostra "sugestão" e o arquiteto corta o que não quiser).
// O projeto guarda uma CÓPIA da estrutura quando o briefing é criado (mexer no modelo depois não bagunça briefings já preenchidos).
// Os ids são estáveis (as respostas são guardadas por id): NÃO renomear ids de um modelo já em uso.

const slug = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

function linhas(prefixo, nomes) {
  const usados = new Set();
  return nomes.map((n) => {
    const novo = typeof n === 'object';
    const nome = novo ? n.nome : n;
    let id = `${prefixo}-${slug(nome)}`; let k = 2;
    while (usados.has(id)) id = `${prefixo}-${slug(nome)}-${k++}`;
    usados.add(id);
    return novo ? { id, nome, novo: true } : { id, nome };
  });
}
const colunas = (prefixo, nomes) => nomes.map((nome) => ({ id: `${prefixo}-${slug(nome)}`, nome }));
const N = (nome) => ({ nome }); // linha sugerida na revisão

const INTERIORES = {
  id: 'residencial-interiores',
  nome: 'Residencial — Interiores',
  descricao: 'Perguntas da conversa, lista de moradores, o que será levado e o checklist de espaços e equipamentos (Dormir, Higiene, Armários, Serviços, Estar e Jantar, Cozinhar, Infraestrutura).',
  versao: 1,
  conversa: [
    { id: 'g-familia', tipo: 'grupo', titulo: 'Família e rotina' },
    { id: 'moradores', tipo: 'moradores', titulo: 'Quem mora na casa? Nome, data de nascimento e profissão de cada um', dica: 'Alimenta as datas comemorativas.' },
    { id: 'rotina', tipo: 'texto', titulo: 'Como é a rotina de vocês hoje?' },
    { id: 'fim-de-semana', tipo: 'texto', titulo: 'O que mais gostam de fazer nos finais de semana?' },
    { id: 'receber', tipo: 'texto', titulo: 'Gostam de receber amigos em casa? Para quê? Quantas pessoas, em média?' },
    { id: 'cozinhar', tipo: 'texto', titulo: 'Gostam de cozinhar?' },
    { id: 'bebidas', tipo: 'texto', titulo: 'Gostam de bebidas? Quais?' },
    { id: 'trabalho-em-casa', tipo: 'texto', titulo: 'Alguém trabalha em casa? Quantos dias e com qual estrutura?' },
    { id: 'hobby', tipo: 'texto', titulo: 'Tem algum hobby ou hábito inusitado?' },
    { id: 'g-sensacoes', tipo: 'grupo', titulo: 'Sensações e referências' },
    { id: 'sentir', tipo: 'texto', titulo: 'O que querem sentir quando chegam em casa?' },
    { id: 'nao-gosta', tipo: 'texto', titulo: 'O que não gostam na casa de hoje?' },
    { id: 'imprescindivel', tipo: 'texto', titulo: 'O que não pode faltar de maneira alguma neste projeto?' },
    { id: 'lugar-querido', tipo: 'texto', titulo: 'Existe algum lugar que faz bem lembrar? Por quê?' },
    { id: 'g-ja-tem', tipo: 'grupo', titulo: 'O que já têm' },
    { id: 'levar', tipo: 'levar', titulo: 'Será levado algo que já têm? Decida item por item.' },
    { id: 'memoria-afetiva', tipo: 'texto', titulo: 'Colecionam objetos ou têm algo com memória afetiva que queiram usar?' },
    { id: 'local-especial', tipo: 'texto', titulo: 'Querem um local especial para esses objetos? Onde?' },
    { id: 'cofre', tipo: 'texto', titulo: 'Têm bens que precisam ser guardados em cofre? Onde?' },
    { id: 'g-estilo', tipo: 'grupo', titulo: 'Estilo, cores e materiais' },
    { id: 'cores-gosta', tipo: 'texto', titulo: 'Quais cores e materiais fazem vocês se sentirem bem?' },
    { id: 'cores-nao-gosta', tipo: 'texto', titulo: 'Quais materiais, cores ou acabamentos não gostam?' },
    { id: 'iluminacao', tipo: 'texto', titulo: 'Qual tipo de iluminação preferem?' },
    { id: 'referencias', tipo: 'texto', titulo: 'Têm referências (links, Pinterest, fotos de casas que gostaram)?', novo: true },
    { id: 'g-cuidados', tipo: 'grupo', titulo: 'Pets, saúde e plantas' },
    { id: 'pets', tipo: 'texto', titulo: 'Têm animal de estimação? Nome, porte e o que é preciso considerar.' },
    { id: 'saude', tipo: 'texto', titulo: 'Alguém é alérgico ou tem algum problema de saúde ou de locomoção que exija cuidado especial (acessibilidade)?' },
    { id: 'plantas', tipo: 'texto', titulo: 'Gostam de plantas, flores e temperos naturais em casa? Quanta manutenção aceitam?' },
    { id: 'altura', tipo: 'texto', titulo: 'Qual a altura de quem mais usa a cozinha e as bancadas?', novo: true },
    { id: 'limpeza', tipo: 'texto', titulo: 'Como é a rotina de limpeza e arrumação (diarista, robô, quem organiza)?', novo: true },
    { id: 'g-projeto', tipo: 'grupo', titulo: 'Orçamento, prazo e escopo' },
    { id: 'orcamento', tipo: 'texto', titulo: 'Qual o orçamento para esta obra?' },
    { id: 'prioridades', tipo: 'texto', titulo: 'Quais ambientes são prioridade e onde aceitam economizar?', novo: true },
    { id: 'prazo', tipo: 'texto', titulo: 'Qual o prazo desejado (mudança, entrega, data importante)?', novo: true },
    { id: 'decisores', tipo: 'texto', titulo: 'Quem decide e aprova (o casal, outro familiar, alguém de fora)?', novo: true },
    { id: 'escopo', tipo: 'texto', titulo: 'Escopo contratado: só projeto, com acompanhamento de obra, com compra e instalação do mobiliário?', novo: true },
    { id: 'obra', tipo: 'texto', titulo: 'Já têm quem execute a obra? Há regras do condomínio (horário, elevador de serviço)?', novo: true },
    { id: 'estrutura', tipo: 'texto', titulo: 'O que aceitam ou não mudar na estrutura (paredes, janelas, piso)?', novo: true }
  ],
  secoes: [
    {
      id: 'dormir', titulo: 'Dormir / Estudo',
      colunas: colunas('dormir', ['Casal', 'Dorm. 1', 'Dorm. 2', 'Dorm. 3', 'Home office']),
      linhas: linhas('dormir', [
        'Cama solteiro 88 x 188 cm', 'Cama solteiro king 98 x 198 cm', 'Cama solteiro + auxiliar', 'Cama viúvo 128 x 188 cm', 'Cama casal 138 x 188 cm',
        'Cama queen 158 x 188 cm', 'Cama king 203 x 193 cm', 'Cama baú (box com armazenagem)', 'Berço', 'Recamier na frente da cama',
        'Bancada de maquiagem / estudos', 'Mesa de cabeceira', 'Impressora ou outros acessórios', 'Poltrona auxiliar / amamentar', 'TV + eletrônicos (tamanho?)',
        'Cortinas ou persianas', 'Frigobar', 'Iluminação de leitura', 'Preferência de iluminação', 'Preferência para o piso', 'Cabeceira ou outros acessórios'
      ])
    },
    {
      id: 'higiene', titulo: 'Higiene',
      colunas: colunas('higiene', ['WC Casal', 'WC Dorm. 1', 'WC Dorm. 2', 'WC Dorm. 3', 'Lavabo']),
      linhas: linhas('higiene', [
        'Banheira', 'Chuveiro duplo', 'Coluna de banho', 'Ducha simples', 'Ducha com desviador', 'Box até o teto', 'Nicho na alvenaria', 'Cromoterapia',
        'Ralo linear no box', 'Ralo square oculto', 'Ralo comum', 'Cuba dupla', 'Monocomando ou misturador?', 'Água quente e fria?', 'Espaço para maquiagem',
        'Altura das bancadas', 'Ducha higiênica', 'Ducha higiênica inteligente? Previsão?', 'Exaustor (Ventokit)', 'Toalheiro elétrico', 'Cor preferencial dos metais',
        'Cor preferencial dos revestimentos', 'Preferência de iluminação'
      ])
    },
    {
      id: 'armarios', titulo: 'Armários',
      colunas: colunas('armarios', ['Casal', 'Dorm. 1', 'Dorm. 2', 'Dorm. 3', 'Home office']),
      linhas: linhas('armarios', [
        'Armário com portas', 'Armário sem portas (walk-in)', 'Espaço para maquiagem', 'Sapateira', 'Pufe / assento', 'Roupas dobradas ou penduradas?',
        'Malas (tamanho?)', 'Objetos especiais ou diferentes?', 'Mochilas, chapéus ou bolsas', 'Cofre ou esconderijos', 'Joias, relógios, óculos ou acessórios'
      ])
    },
    {
      id: 'servicos', titulo: 'Serviços',
      colunas: colunas('servicos', ['Lavanderia', 'Depósito']),
      linhas: linhas('servicos', [
        'Freezer', 'Lava e seca', 'Lavadora (tamanho?)', 'Secadora (tamanho?)', 'Sapateira (tamanho?)', 'Tábua de passar (retrátil ou parede?)', 'Aquecedor de passagem?',
        'Tipo do tanque', 'Altura das bancadas ou prateleiras', 'Varal?'
      ])
    },
    {
      id: 'bloco-estar-jantar', titulo: 'Estar e Jantar',
      colunas: colunas('estar', ['Jantar', 'Living', 'Home', 'Varanda']),
      linhas: linhas('estar', [
        'Mesa (quantos lugares?)', 'Sistema de home theater', 'Soundbar + subwoofer', 'Som embutido no gesso', 'Projetor e tela', 'Smart TV (tamanho?)', 'Videogame (qual?)',
        'Sofá (quantos lugares?)', 'Sofá retrátil, motorizado?', 'Frigobar, adega ou cervejeira (tamanho?)', 'Cristaleira', 'Lareira (qual tipo?)',
        'Preferência de tons e texturas', 'Preferência de iluminação'
      ])
    },
    {
      id: 'bloco-cozinhar-receber', titulo: 'Cozinhar / Receber',
      colunas: colunas('cozinhar', ['Cozinha', 'Varanda', 'Área de festas']),
      linhas: linhas('cozinhar', [
        'Bancada para lanches (lugares?)', 'Tipo de refrigerador (tamanho?)', 'Tipo de forno (tamanho?)', 'Tipo de micro-ondas (tamanho?)', 'Tipo de cooktop / fogão (tamanho?)',
        'Tipo de coifa (tamanho?)', 'Purificador ou água mineral?', 'Triturador?', 'Lava-louças (tamanho?)', 'Tipo de cuba (tamanho?)', 'Tipo de churrasqueira (tamanho?)',
        'Adega, frigobar ou cervejeira (tamanho?)', 'Tipo de cafeteira (tamanho?)', 'Gosta de torre quente?', 'Mesas (tamanho?)', 'Eletros expostos (torradeira...)?',
        'Altura das bancadas', 'Tipo de lixeira (tamanho?)', 'Escorredores ou acessórios?', 'Preferência de cores ou texturas', 'Preferência de iluminação'
      ])
    },
    {
      id: 'infraestrutura', titulo: 'Infraestrutura',
      colunas: [],
      linhas: linhas('infra', [
        'Automação', 'Tipo de piso dos quartos', 'Tipo de piso das salas', 'Ar-condicionado', 'Monitoramento', 'Fechaduras', 'Interfones', 'Tipo de aquecimento',
        'Tomada para carro elétrico? Previsão?', N('Rede e Wi-Fi (pontos, cobertura)'), N('Tomadas especiais e pontos de TV')
      ])
    }
  ]
};

const MODELOS = [INTERIORES];

const contar = (m) => ({ perguntas: m.conversa.filter((c) => c.tipo !== 'grupo').length, itens: m.secoes.reduce((n, s) => n + s.linhas.length, 0) });
const clonar = (v) => JSON.parse(JSON.stringify(v));

function listar() {
  return MODELOS.map((m) => ({ id: m.id, nome: m.nome, descricao: m.descricao, versao: m.versao, ...contar(m) }));
}
function obter(id) {
  const m = MODELOS.find((x) => x.id === id);
  return m ? clonar(m) : null;
}

module.exports = { listar, obter, slug };
