// ESPAÇO NA NUVEM POR CONTA (dez/2026). O limite (GB) vem do servidor de licença: Basic 5 / Pro 20 / Black 50, ajustável por licença.
// O USO é a soma dos arquivos de TODOS os projetos da conta (galeria, plantas, memorial, orçamentos, obra/acompanhamento/fotos do celular,
// prints de reuniões, marca d'água/ícone) + o ícone/logo da conta. Os tamanhos vêm do índice do armazenamento (lib/storage.js), então
// nenhum dado antigo precisa ser convertido.
//
// A TRAVA só existe com a variável TRAVA_ESPACO=1 no servidor: sem ela o espaço é só medido e mostrado (1ª entrega, pra conferir o uso
// real antes de bloquear alguém). Com ela: em 100% os envios NOVOS são recusados (nada é apagado). Limite desconhecido = nunca bloqueia.
const galeria = require('./galeria');

const GB = 1024 * 1024 * 1024;
const TIPOS = ['fotos', 'plantas', 'memorial', 'orcamentos', 'obra', 'reunioes', 'marca', 'projetos'];
const AVISO_PCT = 80;
const ALERTA_PCT = 95;

class ErroEspaco extends Error {
  constructor(mensagem) { super(mensagem); this.status = 403; this.espacoCheio = true; }
}

const travaLigada = () => process.env.TRAVA_ESPACO === '1';

// Uso da conta, por tipo. Um arquivo citado em dois lugares conta uma vez só.
// `extras.projetos`: fotos dos projetos (RENDERIA 3.0), que não são de nenhuma galeria.
function usoDaConta(estado, conta, tamanhoDe, extras = {}) {
  const porTipo = {};
  TIPOS.forEach((t) => { porTipo[t] = 0; });
  const vistas = new Set();
  const somar = (tipo, chave) => { if (!chave || vistas.has(chave)) return; vistas.add(chave); porTipo[tipo] += tamanhoDe(chave) || 0; };
  (estado.galerias || []).filter((g) => g && g.licencaUsuario === conta).forEach((g) => {
    const chaves = galeria.chavesDaGaleriaPorTipo(g);
    TIPOS.forEach((t) => (chaves[t] || []).forEach((k) => somar(t, k)));
  });
  const perfil = galeria.perfilDaLicenca(estado, conta);
  somar('marca', perfil.icone.r2Key);
  somar('marca', perfil.marca.r2Key);
  (extras.projetos || []).forEach((k) => somar('projetos', k));
  const bytes = TIPOS.reduce((s, t) => s + porTipo[t], 0);
  return { bytes, porTipo, arquivos: vistas.size };
}

// Quanto pesa cada projeto da conta (o maior primeiro). O ícone e o logo da conta não são de projeto nenhum.
function pesoPorProjeto(estado, conta, tamanhoDe) {
  return (estado.galerias || []).filter((g) => g && g.licencaUsuario === conta).map((g) => {
    const chaves = galeria.chavesDaGaleriaPorTipo(g);
    const vistas = new Set();
    TIPOS.forEach((t) => (chaves[t] || []).forEach((k) => { if (k) vistas.add(k); }));
    let bytes = 0;
    vistas.forEach((k) => { bytes += tamanhoDe(k) || 0; });
    return { projetoId: g.projetoId, nome: g.nomeProjeto || '', bytes };
  }).sort((a, b) => b.bytes - a.bytes);
}

const limiteEmBytes = (limiteGB) => (typeof limiteGB === 'number' && limiteGB >= 0 ? Math.round(limiteGB * GB) : null);

// Resumo pra mostrar (app, dashboard, painel): { usadoBytes, limiteGB, limiteBytes, pct, nivel: 'ok'|'aviso'|'alerta'|'cheio', trava, medido }
function resumo(estado, conta, limiteGB, tamanhoDe, situacao, extras) {
  const u = usoDaConta(estado, conta, tamanhoDe, extras);
  const limiteBytes = limiteEmBytes(limiteGB);
  const pct = limiteBytes === null ? null : (limiteBytes === 0 ? (u.bytes > 0 ? 100 : 0) : Math.round((u.bytes / limiteBytes) * 1000) / 10);
  const nivel = pct === null ? 'ok' : (pct >= 100 ? 'cheio' : (pct >= ALERTA_PCT ? 'alerta' : (pct >= AVISO_PCT ? 'aviso' : 'ok')));
  return {
    usadoBytes: u.bytes, porTipo: u.porTipo, arquivos: u.arquivos,
    limiteGB: typeof limiteGB === 'number' ? limiteGB : null, limiteBytes, pct, nivel,
    trava: travaLigada(), medido: !situacao || situacao.medido !== false
  };
}

// Lança ErroEspaco se a trava está ligada e o envio novo (bytesNovos) passaria do limite. Limite desconhecido ou medição ainda não feita
// = deixa passar (nunca bloquear por não saber).
function conferirEnvio(estado, conta, limiteGB, bytesNovos, tamanhoDe, situacao, { doEngenheiro = false, extras } = {}) {
  if (!travaLigada()) return;
  const limiteBytes = limiteEmBytes(limiteGB);
  if (limiteBytes === null || !conta) return;
  if (situacao && situacao.medido === false) return;
  const usado = usoDaConta(estado, conta, tamanhoDe, extras).bytes;
  if (usado + (bytesNovos || 0) <= limiteBytes) return;
  throw new ErroEspaco(doEngenheiro
    ? 'O espaço na nuvem do escritório está cheio. Avise o escritório: nada do que já foi enviado se perdeu.'
    : `O espaço na nuvem da sua conta está cheio (${formatarGB(limiteGB)}). Exclua arquivos que não usa mais ou fale com a RENDERIA pelo WhatsApp (11) 98380-0042 para aumentar.`);
}

function formatarGB(gb) { return String(Math.round(gb * 100) / 100).replace('.', ',') + ' GB'; }

module.exports = { usoDaConta, pesoPorProjeto, resumo, conferirEnvio, travaLigada, ErroEspaco, GB, TIPOS, AVISO_PCT, ALERTA_PCT };
