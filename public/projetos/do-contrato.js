// O "Criar tudo" do contrato (quem chama é o programa, numa janela escondida): começa as tarefas do projeto pelo modelo do
// escritório, pelo mesmo caminho do botão "Começar as tarefas", já com o responsável e quem faz cada etapa do contrato.
'use strict';

const faseSimples = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')[0];

window.rkCriarDoContrato = async ({ id, nome, arq, int, inicio, responsavel, porFase } = {}) => {
  try {
    await carregarBasico();
    if (!ADMIN) return { ok: false, erro: 'Só um admin cria as tarefas.' };
    // já começadas (aqui ou em outro computador): não mexe
    try { await api('GET', '/api/app/projetos/' + id); return { ok: true, jaExistia: true }; }
    catch (e) {
      if (e.status !== 404 || (e.dados || {}).semRecurso) throw e;
      if ((e.dados || {}).naLixeira) return { ok: false, erro: 'As tarefas deste projeto estão excluídas: restaure pela tela das tarefas.' };
    }
    const qual = doContratado(arq, int);
    if (!qual) return { ok: false, erro: 'Escolha o modelo de tarefas.' };
    let doc = await lerModelo(qual.id);
    if (!doc && MODELOS) { await gerarModelos(); doc = await lerModelo(qual.id); }
    if (!doc) return { ok: false, erro: 'Falta o modelo de tarefas do escritório (Templates, aba "Projetos (tarefas)").' };
    const ativos = USUARIOS.filter((u) => u.ativo), existe = (x) => ativos.some((u) => u.id === x);
    const dono = existe(responsavel) ? responsavel : EU;
    const fases = (Array.isArray(porFase) ? porFase : []).filter((f) => existe(f.pessoa) && faseSimples(f.nome));
    const doModeloJa = escolhidosNoModelo(doc);
    const pessoas = ativos.filter((u) => u.admin || u.id === EU || u.id === dono || doModeloJa.includes(u.id) || fases.some((f) => f.pessoa === u.id)).map((u) => u.id);
    const p = projetoDoModelo(doc, { nome, inicio, uteis: true, pessoas, arquiteto: dono });
    let ligadas = 0;
    for (const e of p.etapas) {
      const f = fases.find((x) => faseSimples(x.nome) === faseSimples(e.nome));
      if (f) { e.resps = [f.pessoa]; ligadas++; }
    }
    await api('POST', '/api/app/projetos', { id, ...Sincronia.paraCriar(p, registrarNumero), responsavel: dono });
    return { ok: true, etapas: p.etapas.length, tarefas: p.tarefas.length, ligadas };
  } catch (e) { return { ok: false, erro: e.message }; }
};
