// TRAZER DE OUTRO PROJETO (lib/trazer.js), com o servidor de verdade: executivo e memorial vão para o outro projeto da mesma conta,
// com as fotos copiadas, a planta apontando para os itens de lá; a origem não muda; repetir não duplica; a conta B não leva nada.
const assert = require('assert');
const { montarMundo } = require('./utilitarios_mundo');
const ok = (m) => console.log('OK -', m);

(async () => {
  const m = await montarMundo();
  try {
    const { api, deve, estado, arquivo, ids: { A, B } } = m;
    const app = 'tokA', P = '/api/app/galeria/pA2';
    const g = (id) => estado().galerias.find((x) => x.projetoId === id);
    // pA já tem memorial (do cenário); ponho nele dois documentos do executivo e um número na planta
    for (const [grupo, titulo, rev] of [['Planta de Forro', 'Forro', 2], ['Categoria só de lá', 'Paisagismo', 0]]) {
      await deve('POST', '/api/app/galeria/pA/documentos', { app, corpo: { secao: 'executivo', grupo, titulo, revisao: rev, pavimento: 'Térreo', url: `https://exemplo.com/${rev}.pdf`, urlDwg: 'https://exemplo.com/x.dwg' } });
    }
    await deve('PUT', '/api/app/galeria/pA/hub', { app, corpo: { gruposExecutivo: ['Planta de Forro', 'Categoria só de lá'] } });
    await deve('PUT', `/api/app/galeria/pA/memorial/plantas/${A.memPlantaId}/marcas`, { app, corpo: { marcas: [{ itemId: A.memItemId, x: 0.25, y: 0.5 }] } });
    await deve('POST', '/api/app/galeria', { app, corpo: { projetoId: 'pA2', nomeProjeto: 'CASA A (apresentação)', clienteUsuario: 'cli', clienteSenha: 'senha-cli-2' } });

    const lista = (await deve('GET', P + '/trazer', { app })).projetos;
    assert.strictEqual(lista.length, 1);
    assert.strictEqual(lista[0].projetoId, 'pA');
    assert.ok(lista[0].executivo >= 2 && lista[0].memorial === 2 && lista[0].plantas === 1, JSON.stringify(lista));
    ok('a lista mostra só projetos da conta que têm o que trazer, com as quantidades');

    const origemAntes = JSON.stringify(g('pA'));
    const r = await deve('POST', P + '/trazer', { app, corpo: { origem: 'pA', executivo: true, memorial: true } });
    assert.deepStrictEqual([r.documentos, r.itens, r.plantas, r.semImagem, r.renumerados], [lista[0].executivo, 2, 1, 0, 0]);
    assert.strictEqual(JSON.stringify(g('pA')), origemAntes);
    ok('trouxe tudo e o projeto de origem ficou exatamente igual');

    const d = g('pA2'), o = g('pA');
    const forro = d.hub.documentos.find((x) => x.titulo === 'Forro');
    assert.deepStrictEqual([forro.revisao, forro.pavimento, forro.status, forro.urlDwg], [2, 'Térreo', 'ATUAL', 'https://exemplo.com/x.dwg']);
    assert.ok(!o.hub.documentos.some((x) => x.id === forro.id));
    assert.ok(d.hub.gruposExecutivo.includes('Categoria só de lá'));
    const itemLa = o.memorial.itens.find((i) => i.id === A.memItemId), item = d.memorial.itens.find((i) => i.item === 'Torneira');
    assert.ok(item.id !== itemLa.id && item.numero === itemLa.numero && item.valor === itemLa.valor && item.fotosExtras.length === 1);
    assert.deepStrictEqual(d.memorial.setores, o.memorial.setores);
    const planta = d.memorial.plantas['Metais do A'][0];
    assert.deepStrictEqual([planta.nome, planta.marcas[0].itemId, planta.marcas[0].x], ['Planta A', item.id, 0.25]);
    ok('revisão, DWG, categorias, setores, números e a planta chegaram certos');

    const chaves = [item.fotoR2Key, item.fotosExtras[0].r2Key, planta.r2Key];
    chaves.forEach((k) => assert.ok(k.startsWith('pA2/'), k));
    const abre = async () => { const x = await deve('GET', P + '/memorial', { app }); const i = x.itens.find((y) => y.id === item.id); for (const u of [i.fotoUrl, i.fotosExtras[0].url, x.plantas['Metais do A'][0].url].filter(Boolean)) { const a = await fetch(new URL(u, m.BASE)); assert.strictEqual(a.status, 200, u); } return x; };
    await abre();
    const de2 = await deve('POST', P + '/trazer', { app, corpo: { origem: 'pA', executivo: true, memorial: true } });
    assert.deepStrictEqual([de2.documentos, de2.itens, de2.plantas], [0, 0, 0]);
    assert.strictEqual(g('pA2').memorial.itens.length, 2);
    ok('repetir não duplica nada');

    await deve('DELETE', `${P}/memorial/itens/${item.id}`, { app });
    const de3 = await deve('POST', P + '/trazer', { app, corpo: { origem: 'pA', memorial: true } });
    assert.deepStrictEqual([de3.documentos, de3.itens, de3.plantas], [0, 1, 0]);
    ok('o que foi apagado aqui pode ser trazido de novo');

    // número ocupado: o item que chega ganha o próximo
    await deve('POST', '/api/app/galeria', { app, corpo: { projetoId: 'pA3', nomeProjeto: 'CASA A 3', clienteUsuario: 'cli', clienteSenha: 'senha-cli-3' } });
    await deve('POST', '/api/app/galeria/pA3/memorial/setores', { app, corpo: { nome: 'Metais do A' } });
    await deve('POST', '/api/app/galeria/pA3/memorial/itens', { app, corpo: { setor: 'Metais do A', item: 'Já estava aqui', numero: 1 } });
    const com = await deve('POST', '/api/app/galeria/pA3/trazer', { app, corpo: { origem: 'pA', memorial: true } });
    assert.ok(com.renumerados >= 1);
    const vivos = g('pA3').memorial.itens.filter((i) => i.status !== 'ANTIGA' && i.setor === 'Metais do A').map((i) => i.numero);
    assert.strictEqual(new Set(vivos).size, vivos.length);
    ok('número repetido no mesmo setor vira o próximo livre');

    // excluir a pasta de origem não pode levar as fotos do destino
    await deve('DELETE', '/api/app/galeria/pA', { app, corpo: { confirmacao: 'CASA A' } });
    const novo = (await deve('GET', P + '/memorial', { app })).itens.find((i) => i.item === 'Torneira');
    assert.strictEqual((await fetch(new URL(novo.fotoUrl, m.BASE))).status, 200);
    ok('excluir o projeto de origem não apaga a foto do que foi trazido');

    // o cliente não recebe o controle interno
    const link = g('pA2').linkToken;
    const tk = (await deve('POST', `/api/cliente/${link}/login`, { corpo: { usuario: 'cli', senha: 'senha-cli-2' } })).token;
    const visto = await api('GET', `/api/cliente/${link}/galeria`, { cliente: tk });
    assert.ok(visto.status === 200 && !visto.texto.includes('trazidos') && visto.texto.includes('Torneira'), visto.status + ' ' + visto.texto.slice(0, 200));
    ok('o cliente vê o memorial trazido e nada do controle interno');

    // conta B: nem levar da A, nem pôr na A
    const r1 = await api('POST', '/api/app/galeria/pB/trazer', { app: 'tokB', corpo: { origem: 'pA2', executivo: true, memorial: true } });
    const r2 = await api('POST', P + '/trazer', { app: 'tokB', corpo: { origem: 'pB', executivo: true } });
    assert.ok(r1.status >= 400 && r2.status >= 400 && !r1.texto.includes('Torneira'));
    for (const corpo of [{}, { origem: 'pA2' }, { origem: 'pA2', executivo: true }, { origem: 'naoexiste', executivo: true }]) assert.strictEqual((await api('POST', P + '/trazer', { app, corpo })).status, 400);
    ok('outra conta não leva nem põe nada; pedido sem sentido é recusado');
    console.log('\nTUDO CERTO');
  } finally { await m.fechar(); }
})().then(() => process.exit(0)).catch((e) => { console.error('FALHOU', e); process.exit(1); });
