// MODELO BÁSICO de tarefas, igual para todo escritório que ainda não tem o seu: etapas comuns de um projeto, sem nome de cliente,
// de pessoa, de fornecedor ou de programa de ninguém. Só entra quando o admin escolhe (tela do modelo, vazia); depois é do
// escritório, que muda como quiser. O formato é o mesmo do arquivo importado (modelo.js, `gerarModelos`).
// A primeira etapa precisa se chamar "ATIVIDADES INICIAIS": é por esse nome que Arquitetura + Interiores juntam o começo.
'use strict';
(function (raiz) {
  const at = (nome, ...itens) => ({ nome, checklist: itens.map((t) => ({ t })) });
  const et = (bloco, dias, nome, ...atividades) => ({ bloco, dias, nome, atividades });

  const inicio = (bloco) => et(bloco, 5, '01.00 - ATIVIDADES INICIAIS',
    at('Assinar contrato', 'Conferir os dados do cliente e o endereço da obra', 'Enviar o contrato para assinatura', 'Guardar o contrato assinado', 'Confirmar a primeira parcela'),
    at('Solicitar documentações do cliente', 'Planta existente ou levantamento, se houver', 'Regras do condomínio ou do prédio', 'Matrícula e IPTU, quando houver aprovação na prefeitura'),
    at('Organizar o projeto', 'Criar a pasta do projeto', 'Criar a Pasta do Cliente e enviar o link', 'Combinar com o cliente o canal de conversa'),
    at('Briefing', 'Marcar a reunião de briefing', 'Preencher o briefing', 'Registrar o orçamento previsto para a obra', 'Enviar o resumo para o cliente confirmar'));

  const levantamento = (bloco, nome) => et(bloco, 5, nome,
    at('Visita e medição', 'Medir todos os ambientes e os pés-direitos', 'Marcar portas, janelas, pilares e vigas', 'Marcar pontos de água, esgoto, gás, elétrica e ar-condicionado', 'Fotografar todos os ambientes'),
    at('Desenhar o existente', 'Planta do existente', 'Modelo 3D do existente', 'Conferir as medidas com as fotos'));

  const arquitetura = [
    levantamento('arq', '02.00 - LEVANTAMENTO'),
    et('arq', 20, '03.00 - ESTUDO PRELIMINAR',
      at('Análise do terreno', 'Topografia e acessos', 'Sol, ventos e vistas', 'Recuos, altura e ocupação permitidos'),
      at('Programa e setores', 'Lista de ambientes com áreas', 'Ligação entre os ambientes'),
      at('Planta e volume', 'Plantas de todos os pavimentos', 'Modelo 3D do volume', 'Conferir as áreas com o permitido'),
      at('Apresentar o estudo', 'Preparar as imagens e as plantas', 'Marcar a reunião', 'Registrar o que o cliente pediu')),
    et('arq', 7, '03.01 - ALTERAÇÕES DO ESTUDO', at('Revisão do estudo', 'Fazer as mudanças combinadas', 'Enviar de novo e registrar a aprovação')),
    et('arq', 20, '04.00 - ANTEPROJETO',
      at('Desenvolver o projeto', 'Fachadas e materiais externos', 'Cortes e níveis', 'Escada, cobertura e reservatórios'),
      at('Imagens', 'Escolher as vistas', 'Gerar as imagens', 'Conferir materiais e proporções com o modelo'),
      at('Apresentar o anteprojeto', 'Publicar na Pasta do Cliente', 'Marcar a reunião', 'Registrar a aprovação')),
    et('arq', 7, '04.01 - ALTERAÇÕES DO ANTEPROJETO', at('Revisão do anteprojeto', 'Fazer as mudanças combinadas', 'Enviar de novo e registrar a aprovação')),
    et('arq', 15, '05.00 - PROJETO LEGAL',
      at('Desenhos para aprovação', 'Implantação, plantas, cortes e fachadas', 'Quadro de áreas', 'Carimbo no padrão exigido'),
      at('Documentos', 'Emitir a responsabilidade técnica', 'Juntar os documentos do proprietário', 'Conferir a lista da prefeitura e do condomínio'),
      at('Protocolar', 'Dar entrada', 'Acompanhar e responder às exigências', 'Guardar o projeto aprovado')),
    et('arq', 30, '06.00 - PROJETO EXECUTIVO',
      at('Plantas técnicas', 'Planta de construção com cotas', 'Planta de pisos e níveis', 'Planta de cobertura'),
      at('Pontos', 'Elétrica e iluminação', 'Água, esgoto e gás', 'Ar-condicionado'),
      at('Detalhes', 'Escadas e guarda-corpos', 'Esquadrias', 'Áreas molhadas'),
      at('Conferir com os outros projetos', 'Estrutura', 'Instalações', 'Resolver os conflitos encontrados')),
    et('arq', 5, '07.00 - ENTREGA',
      at('Conferência final', 'Conferir cotas, textos e carimbos', 'Conferir a lista de pranchas'),
      at('Entregar', 'Publicar os arquivos na Pasta do Cliente', 'Reunião de entrega com o cliente e a obra', 'Combinar o acompanhamento da obra'))
  ];

  const interiores = [
    levantamento('int', '02.00 - MEDIÇÃO'),
    et('int', 14, '03.00 - CONCEITO',
      at('Layout', 'Uma ou duas opções de layout', 'Conferir circulação e abertura de portas', 'Conferir as medidas dos móveis que ficam'),
      at('Estilo', 'Referências', 'Cores e materiais principais'),
      at('Apresentar o conceito', 'Preparar as plantas e as referências', 'Marcar a reunião', 'Registrar o que o cliente pediu')),
    et('int', 7, '03.01 - ALTERAÇÕES DO CONCEITO', at('Revisão do conceito', 'Fazer as mudanças combinadas', 'Enviar de novo e registrar a aprovação')),
    et('int', 28, '04.00 - PROJETO DE INTERIORES',
      at('Áreas sociais', 'Marcenaria', 'Revestimentos', 'Iluminação', 'Mobiliário e decoração'),
      at('Cozinha e lavanderia', 'Lista e medidas dos eletrodomésticos', 'Marcenaria e bancadas', 'Pontos de água, gás e elétrica'),
      at('Quartos', 'Armários', 'Cabeceira e iluminação', 'Tomadas e interruptores'),
      at('Banheiros', 'Bancadas, louças e metais', 'Revestimentos', 'Box, espelhos e iluminação'),
      at('Imagens', 'Escolher as vistas de cada ambiente', 'Gerar as imagens', 'Conferir materiais e proporções com o modelo'),
      at('Apresentar o projeto', 'Publicar na Pasta do Cliente', 'Marcar a reunião', 'Registrar a aprovação')),
    et('int', 7, '04.01 - ALTERAÇÕES DO PROJETO', at('Revisão do projeto', 'Fazer as mudanças combinadas', 'Enviar de novo e registrar a aprovação')),
    et('int', 14, '05.00 - ITENS E ORÇAMENTOS',
      at('Memorial', 'Lista de revestimentos, louças e metais', 'Lista de luminárias', 'Lista de mobiliário e decoração'),
      at('Orçamentos', 'Pedir ao menos três orçamentos dos itens principais', 'Montar a comparação', 'Registrar o que o cliente escolheu')),
    et('int', 30, '06.00 - EXECUTIVO DE INTERIORES',
      at('Demolição e construção', 'Planta de demolir', 'Planta de construir com cotas'),
      at('Pontos', 'Elétrica e interruptores', 'Hidráulica e gás', 'Ar-condicionado'),
      at('Forro e iluminação', 'Planta de forro com alturas', 'Luminárias e circuitos'),
      at('Revestimentos e pedras', 'Paginação de pisos e paredes', 'Detalhe das bancadas'),
      at('Marcenaria', 'Vistas com medidas', 'Acabamentos e ferragens')),
    et('int', 5, '07.00 - ENTREGA DE INTERIORES',
      at('Conferência final', 'Conferir cotas, textos e carimbos', 'Conferir a lista de pranchas'),
      at('Entregar', 'Publicar os arquivos na Pasta do Cliente', 'Reunião de entrega com o cliente e a obra', 'Combinar o acompanhamento da obra'))
  ];

  const outros = () => ({
    reuniao: [
      { nome: 'Reunião com o cliente', itens: ['Confirmar data, horário e local', 'Preparar o material', 'Escrever a ata e enviar'] },
      { nome: 'Visita a fornecedores', itens: ['Combinar o roteiro', 'Levar as plantas e as amostras', 'Registrar o que foi escolhido'] },
      { nome: 'Visita à obra', itens: ['Fotografar', 'Anotar as pendências e quem resolve', 'Enviar o relatório'] }],
    acomp: [
      { nome: 'Follow-up com o cliente', itens: ['Contar em que etapa o projeto está', 'Cobrar o que falta receber do cliente'] },
      { nome: 'Dúvidas da obra', itens: ['Responder e registrar', 'Atualizar o desenho, se mudar'] }],
    cx: [{ nome: 'Depois da entrega', itens: ['Pedir uma avaliação', 'Pedir autorização para fotografar', 'Publicar o projeto'] }]
  });

  const copia = (x) => JSON.parse(JSON.stringify(x));
  const ModeloBasico = () => copia({
    combinado: { etapas: [inicio('arq'), ...arquitetura, ...interiores], outros: outros() },
    interiores: { etapas: [inicio('int'), ...interiores], outros: outros() }
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = ModeloBasico; else raiz.ModeloBasico = ModeloBasico;
})(typeof window !== 'undefined' ? window : globalThis);
