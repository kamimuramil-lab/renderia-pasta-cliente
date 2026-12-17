// Assinatura vencida (dez/2026): (1) o que vai no "Baixar tudo"; (2) a exclusão, no dia 90, do que a conta guarda aqui.
// A exclusão SÓ acontece com EXCLUSAO_VENCIDOS=1 no servidor; sem a variável apenas registra quem seria apagado.
// Nunca apaga por dúvida: precisa de resposta EXPLÍCITA do servidor de licença (conta encontrada e fase "excluir").
const galeria = require('./galeria');

// Senhas, sessões e links de acesso nunca saem no backup.
const SEGREDOS = /senha|token|sessao|sessoes|hash|^(obraLink|acompanhamentoLink|envioObraLink)$/i;
function semSegredos(valor) {
  if (Array.isArray(valor)) return valor.map(semSegredos);
  if (!valor || typeof valor !== 'object') return valor;
  const saida = {};
  for (const k of Object.keys(valor)) if (!SEGREDOS.test(k)) saida[k] = semSegredos(valor[k]);
  return saida;
}

const daConta = (estado, conta) => (estado.galerias || []).filter((g) => g.licencaUsuario === conta);

function listarProjetos(estado, conta) {
  return daConta(estado, conta).map((g) => ({ projetoId: g.projetoId, nomeProjeto: g.nomeProjeto }));
}

// -> { projetoId, nomeProjeto, dados (sem segredos), arquivos: [{ chave, tipo }] }
function backupDoProjeto(estado, conta, projetoId) {
  const g = daConta(estado, conta).find((x) => x.projetoId === projetoId);
  if (!g) throw new Error('Projeto não encontrado nesta conta.');
  const arquivos = [];
  const vistos = new Set();
  Object.entries(galeria.chavesDaGaleriaPorTipo(g)).forEach(([tipo, lista]) => lista.forEach((chave) => {
    if (!vistos.has(chave)) { vistos.add(chave); arquivos.push({ chave, tipo }); }
  }));
  return { projetoId: g.projetoId, nomeProjeto: g.nomeProjeto, dados: semSegredos(g), arquivos };
}

const POR_CONTA = ['perfis', 'modelosBriefing', 'catalogosDash', 'dashboards', 'excluidas'];
function contasComDados(estado) {
  const contas = new Set((estado.galerias || []).map((g) => g.licencaUsuario));
  POR_CONTA.forEach((k) => Object.keys(estado[k] || {}).forEach((c) => contas.add(c)));
  contas.delete(undefined); contas.delete(null); contas.delete('');
  return [...contas];
}

// Arquivos da conta que não são de um projeto (ícone e logo do escritório).
function chavesDoPerfil(estado, conta) {
  const p = (estado.perfis || {})[conta] || {};
  return [p.icone && p.icone.r2Key, p.marca && p.marca.r2Key, p.marcaDagua && p.marcaDagua.r2Key].filter((k) => typeof k === 'string' && k);
}

// Apaga tudo de UMA conta. Se algum arquivo falhar, o cadastro daquele projeto fica (a próxima rodada tenta de novo).
async function apagarConta({ caminho, conta, excluirArquivo, aoApagarProjeto = () => {} }) {
  const resumo = { conta, projetos: 0, arquivos: 0, falhas: 0 };
  for (const { projetoId } of listarProjetos(galeria.lerEstado(caminho), conta)) {
    const { chaves } = galeria.chavesDoProjeto(caminho, projetoId, conta);
    let falhou = 0;
    for (const chave of chaves) { try { await excluirArquivo(chave); resumo.arquivos++; } catch (e) { falhou++; } }
    if (falhou) { resumo.falhas += falhou; continue; }
    galeria.removerGaleria(caminho, projetoId, conta);
    aoApagarProjeto(projetoId);
    resumo.projetos++;
  }
  if (resumo.falhas) return resumo;
  for (const chave of chavesDoPerfil(galeria.lerEstado(caminho), conta)) { try { await excluirArquivo(chave); resumo.arquivos++; } catch (e) { resumo.falhas++; } }
  if (resumo.falhas) return resumo;
  const estado = galeria.lerEstado(caminho);
  POR_CONTA.forEach((k) => { if (estado[k]) delete estado[k][conta]; });
  galeria.salvarEstado(caminho, estado);
  return resumo;
}

// `consultar(conta)` = resposta crua do servidor de licença (ou lança). -> [{ conta, apagada | simulada, ... }]
async function varrerVencidos({ caminho, consultar, excluirArquivo, ligada, antesDeApagar = async () => {}, aoApagarProjeto, registrar = () => {} }) {
  const feitos = [];
  for (const conta of contasComDados(galeria.lerEstado(caminho))) {
    let r;
    try { r = await consultar(conta); } catch (e) { continue; }
    if (!r || r.encontrada !== true || r.fase !== 'excluir') continue;
    if (!ligada) {
      registrar(`Conta "${conta}" passou do prazo e SERIA apagada (EXCLUSAO_VENCIDOS desligada): ${listarProjetos(galeria.lerEstado(caminho), conta).length} projeto(s).`);
      feitos.push({ conta, simulada: true });
      continue;
    }
    try { await antesDeApagar(conta); } catch (e) { registrar(`Conta "${conta}": backup antes de apagar falhou (${e.message}); nada apagado.`); continue; }
    const resumo = await apagarConta({ caminho, conta, excluirArquivo, aoApagarProjeto: (p) => aoApagarProjeto && aoApagarProjeto(conta, p) });
    registrar(`Conta "${conta}" vencida: ${resumo.projetos} projeto(s) e ${resumo.arquivos} arquivo(s) apagados, ${resumo.falhas} falha(s).`);
    feitos.push({ conta, apagada: !resumo.falhas, ...resumo });
  }
  return feitos;
}

module.exports = { semSegredos, listarProjetos, backupDoProjeto, contasComDados, apagarConta, varrerVencidos };
