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
const clonar = (v) => JSON.parse(JSON.stringify(v));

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

// ---------- Residencial — Arquitetura (casa nova / reforma grande): MODELO ARQ 2025 do Monday ----------
// A conversa é a mesma dos Interiores + um grupo "Terreno e construção"; o checklist ganha os blocos do terreno e do programa
// antes dos blocos de Interiores (no Monday eram iguais, só faltavam 2 itens que vieram da versão de Interiores).
const ARQUITETURA = (() => {
  const conv = clonar(INTERIORES.conversa);
  const iPrazo = conv.findIndex((q) => q.id === 'g-projeto');
  conv.splice(iPrazo, 0,
    { id: 'g-terreno', tipo: 'grupo', titulo: 'Terreno e construção' },
    { id: 'terreno-situacao', tipo: 'texto', titulo: 'O terreno já é de vocês? Têm a matrícula, a planta do loteamento e o levantamento topográfico?', novo: true },
    { id: 'condominio-regras', tipo: 'texto', titulo: 'É em condomínio? Quais as regras de construção (recuos, altura, aprovação do projeto)?', novo: true },
    { id: 'vizinhanca', tipo: 'texto', titulo: 'O que tem em volta (vista boa, vizinho próximo, barulho, sol da tarde)? O que querem ver e o que querem esconder?', novo: true },
    { id: 'futuro', tipo: 'texto', titulo: 'Pensam em ampliar, ter filhos, receber os pais morando junto ou envelhecer na casa (quarto térreo, elevador)?', novo: true },
    { id: 'sustentabilidade', tipo: 'texto', titulo: 'Interesse em energia solar, reúso de água da chuva, aquecimento solar ou outras soluções sustentáveis?', novo: true },
    { id: 'sistema-construtivo', tipo: 'texto', titulo: 'Têm preferência de sistema construtivo (alvenaria, steel frame, madeira, pré-moldado)?', novo: true }
  );
  return {
    id: 'residencial-arquitetura',
    nome: 'Residencial — Arquitetura',
    descricao: 'Para casa nova ou reforma grande: a conversa dos Interiores + terreno e construção, e o checklist com o terreno, o programa da casa e todos os ambientes.',
    versao: 1,
    conversa: conv,
    secoes: [
      {
        id: 'terreno', titulo: 'Terreno',
        colunas: [],
        linhas: linhas('terreno', [
          'Tamanho do terreno', 'Tipologia do terreno', 'Posição do norte', N('Desnível / topografia'), N('Recuos e taxa de ocupação (legislação / condomínio)'),
          N('Sondagem do solo'), N('Acesso de veículos e pedestres'), N('Redes disponíveis (água, esgoto, gás, energia)')
        ])
      },
      {
        id: 'programa', titulo: 'Programa da casa',
        colunas: [],
        linhas: linhas('programa', [
          'Imagina ter quantos andares?', 'Garagem para quantos carros?', 'Quantos quartos ou suítes?', 'Banheiros? Comente um pouco', 'Closets ou armários?',
          'Sala íntima ou home office', 'Quantas e quais salas?', 'Lavanderia, lavabo?', 'Área gourmet?', 'Cozinha?', 'Piscina', 'Spa', 'Salão de jogos?',
          'Áreas externas e quintal', 'Fachada da casa', 'Materiais e acabamentos', 'Paisagismo', N('Quarto de hóspedes'), N('Dependência de serviço'),
          N('Academia'), N('Depósito / garagem para bicicletas e brinquedos'), N('Elevador ou previsão para elevador')
        ])
      }
    ].concat(clonar(INTERIORES.secoes))
  };
})();

// ---------- conversa base dos projetos que NÃO são casa (corporativo, comercial, saúde) ----------
// Os modelos do Monday repetiam as perguntas da casa ("o que quer sentir quando chegar em casa", pets, plantas, cofre...).
// Aqui elas foram trocadas por perguntas do negócio; as de sensação, cores e orçamento continuam.
function conversaNegocio({ grupoUso, perguntasUso, sobreMarca }) {
  return [
    { id: 'g-empresa', tipo: 'grupo', titulo: 'A empresa' },
    { id: 'moradores', tipo: 'moradores', titulo: 'Quem são os sócios / responsáveis? Nome, data de nascimento e profissão', dica: 'Alimenta as datas comemorativas.' },
    { id: 'rotina', tipo: 'texto', titulo: 'Me conta como é a rotina de vocês hoje (horário, picos de movimento, como o trabalho acontece)' },
    { id: 'publico', tipo: 'texto', titulo: 'Quem é o público (clientes, pacientes, visitantes)? Como querem que ele se sinta?', novo: true },
    { id: 'marca', tipo: 'texto', titulo: sobreMarca, novo: true },
    { id: 'equipe', tipo: 'texto', titulo: 'Quantas pessoas trabalham hoje e quantas devem trabalhar daqui a 2 ou 3 anos?', novo: true },
    { id: 'g-uso', tipo: 'grupo', titulo: grupoUso },
    ...perguntasUso,
    { id: 'g-sensacoes', tipo: 'grupo', titulo: 'Sensações e referências' },
    { id: 'sentir', tipo: 'texto', titulo: 'O que vocês (e o público) devem sentir ao chegar?' },
    { id: 'nao-gosta', tipo: 'texto', titulo: 'O que não gostam no espaço de hoje?' },
    { id: 'imprescindivel', tipo: 'texto', titulo: 'O que não pode faltar de maneira alguma neste projeto?' },
    { id: 'lugar-querido', tipo: 'texto', titulo: 'Existe algum lugar (de outra empresa, viagem, loja) que serve de referência? Por quê?' },
    { id: 'referencias', tipo: 'texto', titulo: 'Têm referências (links, Pinterest, fotos)?', novo: true },
    { id: 'g-ja-tem', tipo: 'grupo', titulo: 'O que já têm' },
    { id: 'levar', tipo: 'levar', titulo: 'Será levado algo que já têm (móveis, equipamentos)? Decida item por item.' },
    { id: 'memoria-afetiva', tipo: 'texto', titulo: 'Há objetos com história (quadros, prêmios, peças da marca) que queiram expor? Onde?' },
    { id: 'cofre', tipo: 'texto', titulo: 'Há documentos ou bens que precisam ser guardados em cofre ou sala trancada?' },
    { id: 'g-estilo', tipo: 'grupo', titulo: 'Estilo, cores e materiais' },
    { id: 'cores-gosta', tipo: 'texto', titulo: 'Quais cores e materiais fazem vocês se sentirem bem?' },
    { id: 'cores-nao-gosta', tipo: 'texto', titulo: 'Quais materiais, cores ou acabamentos não gostam?' },
    { id: 'iluminacao', tipo: 'texto', titulo: 'Qual tipo de iluminação preferem?' },
    { id: 'plantas', tipo: 'texto', titulo: 'Querem plantas no espaço? Quem vai cuidar?' },
    { id: 'saude', tipo: 'texto', titulo: 'Alguém (equipe ou público) tem alergia ou precisa de acessibilidade especial?' },
    { id: 'g-projeto', tipo: 'grupo', titulo: 'Orçamento, prazo e escopo' },
    { id: 'orcamento', tipo: 'texto', titulo: 'Qual o orçamento para esta obra?' },
    { id: 'prazo', tipo: 'texto', titulo: 'Qual o prazo (inauguração, fim do aluguel atual)? Dá para funcionar durante a obra?', novo: true },
    { id: 'decisores', tipo: 'texto', titulo: 'Quem decide e aprova (sócios, diretoria, franqueadora)?', novo: true },
    { id: 'imovel', tipo: 'texto', titulo: 'O imóvel é próprio ou alugado? O que o contrato ou o prédio/shopping permite mudar?', novo: true },
    { id: 'aprovacoes', tipo: 'texto', titulo: 'Que aprovações serão necessárias (prefeitura, bombeiros, vigilância, condomínio)? Já existe AVCB/alvará?', novo: true },
    { id: 'escopo', tipo: 'texto', titulo: 'Escopo contratado: só projeto, com acompanhamento de obra, com compra e instalação do mobiliário?', novo: true }
  ];
}

const INFRA_NEGOCIO = (prefixo) => linhas(prefixo, [
  'Automação', 'Tipo de piso das áreas de trabalho', 'Tipo de piso das áreas de público', 'Ar-condicionado', 'Monitoramento', 'Fechaduras', 'Interfones',
  'Tipo de aquecimento', N('Rede e Wi-Fi (pontos, cobertura, rack)'), N('Tomadas e pontos elétricos especiais'), N('Acústica / privacidade de conversa'),
  N('Acessibilidade (NBR 9050: rampa, banheiro PCD, circulação)'), N('Combate a incêndio (extintores, sinalização, saídas)'), N('Gerador / nobreak geral')
]);

// ---------- Corporativo (escritório) ----------
const CORPORATIVO = {
  id: 'corporativo',
  nome: 'Corporativo — Escritório',
  descricao: 'Escritórios: a conversa sobre a empresa e a equipe, e o checklist de Recepção, Área de trabalho, Recreação/Alimentação, Higiene e Infraestrutura.',
  versao: 1,
  conversa: conversaNegocio({
    sobreMarca: 'Como é a identidade da empresa (logo, cores, valores)? O espaço deve reforçar a marca?',
    grupoUso: 'Como o trabalho acontece',
    perguntasUso: [
      { id: 'modelo-trabalho', tipo: 'texto', titulo: 'Trabalham presencial, híbrido ou com estações compartilhadas? Quantas pessoas ao mesmo tempo no pico?', novo: true },
      { id: 'setores', tipo: 'texto', titulo: 'Quais setores existem e quem precisa ficar perto de quem?', novo: true },
      { id: 'reunioes', tipo: 'texto', titulo: 'Quantas reuniões por dia? De quantas pessoas? Precisam de videochamada / sala fechada?', novo: true },
      { id: 'clientes-visitam', tipo: 'texto', titulo: 'Recebem clientes no escritório? Onde e com que frequência?', novo: true },
      { id: 'concentracao', tipo: 'texto', titulo: 'Precisam de cabines de concentração ou ligação (phone booth)?', novo: true },
      { id: 'hobby', tipo: 'texto', titulo: 'A equipe tem algum hábito ou ritual (happy hour, almoço junto, jogos)?' }
    ]
  }),
  secoes: [
    {
      id: 'recepcao', titulo: 'Recepção',
      colunas: [],
      linhas: linhas('recepcao', [
        'Recepcionista (quantas?)', 'Desktop', 'Notebook', 'Nobreak', 'Impressora', 'Gaveta para pasta suspensa', 'Armário e/ou gaveta com chave', 'Smart TV (tamanho?)',
        'TV + eletrônicos (tamanho?)', 'Poltronas e/ou sofá', 'Filtro ou água mineral? Modelo', 'Bebedouro', 'Frigobar (tamanho?)', 'Adega (tamanho?)', 'Cafeteira (modelo?)',
        'Cartão ponto', 'Porta guarda-chuva', 'Capacho', N('Controle de acesso / catraca'), N('Logo da empresa na parede'), N('Guarda-volumes de visitantes')
      ])
    },
    {
      id: 'trabalho', titulo: 'Área de trabalho',
      colunas: colunas('trabalho', ['Admin.', 'Financeiro', 'Contábil', 'Diretoria', 'Auditório']),
      linhas: linhas('trabalho', [
        'Estações de trabalho (quantas?)', 'Atendimento de clientes (quantas cadeiras?)', 'Desktop', 'Notebook', 'Nobreak', 'Impressora', 'Móvel / sala do servidor',
        'Gaveta para pasta suspensa', 'Armário e/ou gaveta com chave', 'Cofre (modelo?)', 'Smart TV (tamanho?)', 'Projetor', 'Frigobar (tamanho?)', 'Adega (tamanho?)',
        N('Mesa de reunião (quantos lugares?)'), N('Equipamento de videoconferência'), N('Quadro branco / painel'), N('Monitores por pessoa (quantos?)'),
        N('Mesa com regulagem de altura'), N('Lockers individuais')
      ])
    },
    {
      id: 'recreacao', titulo: 'Recreação / Alimentação',
      colunas: colunas('recreacao', ['Copa', 'Lazer']),
      linhas: linhas('recreacao', [
        'Bancada para lanches (quantos lugares?)', 'Mesa (quantos lugares?)', 'Refrigerador (tamanho?)', 'Frigobar (tamanho?)', 'Cervejeira (tamanho?)', 'Adega (tamanho?)',
        'Cuba', 'Churrasqueira (carvão / gás / elétrica)', 'Forno elétrico (modelo?)', 'Micro-ondas (tamanho?)', 'Fogão de piso (quantas bocas?)',
        'Cooktop (quantas bocas? comum / indução)', 'Coifa', 'Lava-louças (tamanho?)', 'Triturador', 'Filtro ou água mineral? Modelo', 'Bebedouro', 'Cafeteira (modelo?)',
        'Smart TV (tamanho?)', 'Sofá / poltrona / pufe / banco', 'Guarda-volumes', 'Jogos (quais?)', N('Armários para marmitas / lancheiras')
      ])
    },
    {
      id: 'higiene', titulo: 'Higiene e Organização',
      colunas: colunas('higiene', ['Sanitários', 'Depósitos', 'Clientes ou funcionários']),
      linhas: linhas('higiene', [
        'Box até o teto', 'Ducha simples', 'Ducha com desviador', 'Monocomando', 'Misturador', 'Nicho na alvenaria', 'Ralo linear no box', 'Ralo square oculto', 'Ralo comum',
        'Exaustor (Ventokit)', 'Armazenagem de produtos de limpeza', 'Armazenagem de materiais de escritório', 'Armazenagem de documentos antigos',
        'Ducha higiênica inteligente? Previsão?', N('Sanitário PCD'), N('Vestiário para funcionários'), N('Fraldário')
      ])
    },
    {
      id: 'infraestrutura', titulo: 'Infraestrutura',
      colunas: [],
      linhas: INFRA_NEGOCIO('infra').concat(linhas('infra2', ['Tomada para carro elétrico? Previsão?']))
    }
  ]
};

// ---------- Comercial (loja) ----------
const COMERCIAL = {
  id: 'comercial',
  nome: 'Comercial — Loja',
  descricao: 'Lojas (atacado e varejo): a conversa sobre o negócio, a marca e o cliente, e o checklist de Caixa, Loja/Atendimento, Estoque, Higiene, Área da equipe, Estar/Espera e Infraestrutura.',
  versao: 1,
  conversa: conversaNegocio({
    sobreMarca: 'Como é a marca (logo, cores, posicionamento)? Já existe padrão de outras lojas ou da franqueadora?',
    grupoUso: 'Como a loja funciona',
    perguntasUso: [
      { id: 'produtos', tipo: 'texto', titulo: 'O que vendem? Quantos produtos ficam expostos e como são (tamanho, peso, cabide, prateleira, refrigerado)?', novo: true },
      { id: 'jornada', tipo: 'texto', titulo: 'Como o cliente compra: entra sozinho, é atendido, prova, retira encomenda, compra online e retira?', novo: true },
      { id: 'vitrine', tipo: 'texto', titulo: 'Como querem a vitrine e a fachada? Há regras do shopping / prédio para letreiro e vitrine?', novo: true },
      { id: 'reposicao', tipo: 'texto', titulo: 'Como chega a mercadoria e de quanto em quanto tempo há reposição?', novo: true },
      { id: 'seguranca', tipo: 'texto', titulo: 'Quais cuidados de segurança (antifurto, câmeras, cofre, porta de enrolar)?', novo: true },
      { id: 'hobby', tipo: 'texto', titulo: 'Há eventos na loja (lançamentos, cursos, degustação)?' }
    ]
  }),
  secoes: [
    {
      id: 'caixa', titulo: 'Caixa',
      colunas: colunas('caixa', ['Atacado', 'Varejo']),
      linhas: linhas('caixa', [
        'Número de funcionários', 'Altura das bancadas', 'Desktop', 'Notebook', 'Nobreak', 'Impressora', 'Máquina de cartão (quantas?)', 'Impressora de cupom fiscal (quantas?)',
        'Leitor de código de barras (quantos?)', 'Gaveta de dinheiro com chave', 'Gaveta com pasta suspensa', 'Banquetas de espera (quantas?)',
        N('Área de embrulho / embalagem'), N('Balcão de retirada de pedidos online')
      ])
    },
    {
      id: 'loja', titulo: 'Loja / Atendimento',
      colunas: colunas('loja', ['Atacado', 'Varejo']),
      linhas: linhas('loja', [
        'Número de funcionários', 'Provadores (quantos?)', 'Espera junto do provador', 'Vitrine: quantidade de manequins?', 'Carrinhos de compras (quantos?)',
        'Cestos de compras (quantos?)', 'Espelhos fora do provador', 'Smart TV (tamanho?)', 'Alvarás (quantos?)', 'Porta guarda-chuva', 'Capacho',
        'Tomada para carro elétrico? Previsão?', N('Iluminação de destaque nos produtos'), N('Expositores e araras (quantos metros lineares?)'),
        N('Letreiro / fachada iluminada'), N('Antifurto na saída')
      ])
    },
    {
      id: 'estoque', titulo: 'Estoque',
      colunas: [],
      linhas: linhas('estoque', [
        'Escada para acesso aos produtos', 'Armazenagem de produtos de limpeza', 'Guarda-volumes', N('Estantes (quantos metros lineares? carga?)'),
        N('Área de recebimento / conferência'), N('Câmara fria ou refrigerador de estoque')
      ])
    },
    {
      id: 'higiene', titulo: 'Higiene',
      colunas: [],
      linhas: linhas('higiene', [
        'Monocomando', 'Misturador', 'Ralo linear no box', 'Ralo square oculto', 'Ralo comum', 'Exaustor (Ventokit)', 'Ducha higiênica inteligente? Previsão?',
        N('Sanitário PCD'), N('Sanitário para clientes')
      ])
    },
    {
      id: 'area-equipe', titulo: 'Área da equipe',
      colunas: [],
      linhas: linhas('equipe', [
        'Bancada para lanches (quantos lugares?)', 'Mesa (quantos lugares?)', 'Frigobar (modelo?)', 'Cuba', 'Micro-ondas (tamanho?)', 'Filtro ou água mineral? Modelo',
        'Bebedouro', 'Cafeteira (modelo?)', 'Cartão ponto', N('Lockers para funcionários'), N('Vestiário')
      ])
    },
    {
      id: 'estar', titulo: 'Estar / Espera',
      colunas: [],
      linhas: linhas('estar', [
        'Espaço kids', 'Sofá e/ou poltronas', 'Smart TV (tamanho?)', 'Filtro ou água mineral? Modelo', 'Bebedouro', 'Frigobar (tamanho?)', 'Adega (tamanho?)',
        'Cervejeira (tamanho?)', 'Cafeteira (modelo?)', 'Jogos'
      ])
    },
    { id: 'infraestrutura', titulo: 'Infraestrutura', colunas: [], linhas: INFRA_NEGOCIO('infra') }
  ]
};

// ---------- Saúde — Clínica e consultório ----------
// No Monday "Clínica vascular" e "Consultório" eram o MESMO documento: viraram um modelo só.
// As "Orientações gerais" do Monday viraram o bloco "Normas e orientações (conferir)": cada uma é um item que se marca e anota.
const SAUDE = {
  id: 'saude-clinica',
  nome: 'Saúde — Clínica e consultório',
  descricao: 'Clínicas e consultórios: a conversa sobre a especialidade e o atendimento, o checklist de Recepção, Consultórios, Copa, Higiene, DML/Abrigo e Infraestrutura, e as normas para conferir (vigilância sanitária).',
  versao: 1,
  conversa: conversaNegocio({
    sobreMarca: 'Como é a identidade da clínica (logo, cores)? Que imagem querem passar (acolhimento, tecnologia, sofisticação)?',
    grupoUso: 'Atendimento e procedimentos',
    perguntasUso: [
      { id: 'especialidade', tipo: 'texto', titulo: 'Qual a especialidade e quais procedimentos serão feitos no local?', novo: true },
      { id: 'profissionais', tipo: 'texto', titulo: 'Quantos profissionais atendem ao mesmo tempo? Há rodízio de salas?', novo: true },
      { id: 'atendimentos', tipo: 'texto', titulo: 'Quantos pacientes por dia e quanto dura cada atendimento? Vêm com acompanhante?', novo: true },
      { id: 'esterilizacao', tipo: 'texto', titulo: 'Usam material NÃO descartável (precisa de esterilização / expurgo)?', novo: true },
      { id: 'anestesia', tipo: 'texto', titulo: 'Há anestesia ou medicamentos controlados? Precisam de oxigênio na sala?', novo: true },
      { id: 'pagamento', tipo: 'texto', titulo: 'Onde negociam valores e recebem pagamentos (precisa de sala com privacidade)?', novo: true },
      { id: 'hobby', tipo: 'texto', titulo: 'O profissional tem preferência de posição na sala (lado de atender, destro/canhoto, ouvido melhor)?', novo: true }
    ]
  }),
  secoes: [
    {
      id: 'recepcao', titulo: 'Recepção',
      colunas: [],
      linhas: linhas('recepcao', [
        'Recepcionista (quantas?)', 'Lugares (quantos?)', 'Desktop', 'Notebook', 'Nobreak', 'Impressora', 'Gaveta para pasta suspensa', 'Armário e/ou gaveta com chave',
        'Smart TV (tamanho?)', 'TV + eletrônicos (tamanho?)', 'Poltronas e/ou sofá', 'Filtro ou água mineral? Modelo', 'Bebedouro', 'Frigobar (tamanho?)', 'Adega (tamanho?)',
        'Cafeteira (modelo?)', 'Cartão ponto', 'Porta guarda-chuva', 'Extintor de incêndio (ver legislação local)', 'Possibilidade de eventos?',
        N('Assento para obesos / cadeira de rodas na espera'), N('Balcão rebaixado (acessível)')
      ])
    },
    {
      id: 'consultorio', titulo: 'Consultório',
      colunas: colunas('consultorio', ['Sala 01', 'Sala 02', 'Sala 03', 'Sala admin.']),
      linhas: linhas('consultorio', [
        'Mesa de atendimento / birô', 'Duas cadeiras: paciente e acompanhante', 'Desktop ou notebook?', 'Impressora', 'Iluminação Tc > 4.000 K', 'Adega ou frigobar (tamanho?)',
        'Móvel / espaço para receiver, servidor', 'Móvel / oxigênio', 'Armário e/ou gaveta com chave para remédios', 'Cofre (modelo?)', 'Smart TV (tamanho?)',
        'Maca / cadeira automatizada (tamanho?)', 'Maca tubular comum', 'Maca sob medida (gavetas? rolo de papel?)', 'Ultrassom portátil (tamanho?)', 'Laser (tamanho?)',
        'Resfriador (tamanho?)', 'Outros equipamentos (tamanho?)', 'Pia com bancada', 'Provador ou WC', 'Bloco de receituário',
        'Algum utensílio que precise de esterilização?', 'Local com chave para medicamentos sujeitos a controle especial',
        N('Mesa auxiliar com rodízios ao lado da maca'), N('Tomadas dos dois lados da maca'), N('Lixeiras com pedal: comum e hospitalar'), N('Biombo / cortina de privacidade')
      ])
    },
    {
      id: 'recreacao', titulo: 'Recreação / Alimentação',
      colunas: colunas('recreacao', ['Copa', 'Lazer']),
      linhas: linhas('recreacao', [
        'Bancada para lanches (quantos lugares?)', 'Mesa (quantos lugares?)', 'Refrigerador (tamanho?)', 'Frigobar (tamanho?)', 'Cervejeira (tamanho?)', 'Adega (tamanho?)',
        'Cuba', 'Churrasqueira (carvão / gás / elétrica)', 'Forno elétrico (modelo?)', 'Micro-ondas (tamanho?)', 'Fogão de piso (quantas bocas?)',
        'Cooktop (quantas bocas? comum / indução)', 'Coifa', 'Lava-louças (tamanho?)', 'Triturador', 'Filtro ou água mineral? Modelo', 'Bebedouro', 'Cafeteira (modelo?)',
        'Smart TV (tamanho?)', 'Sofá / poltrona / pufe / banco', 'Guarda-volumes', 'Jogos (quais?)'
      ])
    },
    {
      id: 'higiene', titulo: 'Higiene e Organização',
      colunas: colunas('higiene', ['Recepção', 'WC Sala 01', 'WC Sala 02']),
      linhas: linhas('higiene', [
        'Box até o teto', 'Ducha simples', 'Ducha com desviador', 'Monocomando', 'Misturador', 'Nicho na alvenaria', 'Ralo linear no box', 'Ralo square oculto', 'Ralo comum',
        'Exaustor (Ventokit)', 'Armazenagem de produtos de limpeza', 'Armazenagem de materiais de escritório', 'Armazenagem de documentos antigos',
        N('Sanitário PCD'), N('Torneira de acionamento sem as mãos')
      ])
    },
    {
      id: 'dml', titulo: 'DML e Abrigo de resíduos',
      colunas: colunas('dml', ['Interno', 'Externo']),
      linhas: linhas('dml', [
        'Tanque (tamanho?)', 'Ralo comum', 'Quantidade de abrigos de resíduos', 'Necessita de ralo?', 'Revestimento impermeável?',
        N('Recolhimento do lixo hospitalar já existe no prédio?')
      ])
    },
    { id: 'infraestrutura', titulo: 'Infraestrutura', colunas: [], linhas: INFRA_NEGOCIO('infra') },
    {
      id: 'normas', titulo: 'Normas e orientações (conferir)',
      colunas: [],
      linhas: linhas('normas', [
        'Ligar para a vigilância sanitária antes de projetar (pré-aprovação do layout? dispensa DML com ducha higiênica? WC por consultório?)',
        'Material não descartável exige sala de esterilização (perguntar: clínica de varizes costuma não ter)',
        'Espaço administrativo para negociar valores e pagamentos com privacidade (opcional)',
        'DML: área mínima de 2 m², lados mínimos de 1 m e 2 m, paredes e piso laváveis',
        'Expurgo: mín. 4,8 m² e parede mín. 2,20 m; pia com bancada, lavatório de mãos e cone de despejo',
        'Esterilização: mín. 4,8 m² e parede mín. 2,20 m; lavatório de mãos e autoclave',
        'Mesa/suporte lateral à maca para medicamentos e seringas (de preferência com rodízios)',
        'Consultório com pelo menos 10 m² e lado mínimo de 2,20 m',
        'Iluminação da maca: mín. 4.000 K e 500 lux, deslocada para o lado (sem sombra na área de procedimento)',
        'Duas lixeiras com pedal (comum e hospitalar); ver o recolhimento do lixo hospitalar (imóvel de rua pode exigir abrigo externo)',
        'Espaço para o paciente se trocar (lavabo ou provador)',
        'Tomadas dos dois lados da maca e em pontos estratégicos para o ultrassom',
        'Material de anestesia e medicamentos controlados em armário com chave',
        'Maca com revestimento impermeável, com circulação ao redor (não encostar na parede)',
        'Armário com espaço para o oxigênio (intercorrências)',
        'Posição do profissional: o ouvido direito costuma ser o melhor para conversar',
        'Lista de materiais do CFM: sistemas.cfm.org.br/normas/visualizar/resolucoes/BR/2016/2153',
        N('Acessibilidade NBR 9050 (rampa, sanitário PCD, circulação de cadeira de rodas)'),
        N('RDC 50 da Anvisa (ambientes de saúde) e AVCB dos bombeiros')
      ])
    }
  ]
};

const MODELOS = [INTERIORES, ARQUITETURA, CORPORATIVO, COMERCIAL, SAUDE];

const contar = (m) => ({ perguntas: m.conversa.filter((c) => c.tipo !== 'grupo').length, itens: m.secoes.reduce((n, s) => n + s.linhas.length, 0) });

function listar() {
  return MODELOS.map((m) => ({ id: m.id, nome: m.nome, descricao: m.descricao, versao: m.versao, ...contar(m) }));
}
function obter(id) {
  const m = MODELOS.find((x) => x.id === id);
  return m ? clonar(m) : null;
}

module.exports = { listar, obter, slug };
