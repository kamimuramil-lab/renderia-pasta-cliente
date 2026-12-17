// APOIO aos testes (não é um teste: rodado sozinho não faz nada). Um Google Agenda de mentira: login, agendas e eventos em memória.
const http = require('http');

async function subirGoogle() {
  const agendas = [{ id: 'principal@exemplo.com', summary: 'Minha agenda', primary: true }, { id: 'time@exemplo.com', summary: 'Agenda do time' }];
  const eventos = new Map(); // agenda -> Map(id -> evento)
  agendas.forEach((a) => eventos.set(a.id, new Map()));
  const estado = { revogado: false, foraDoAr: false, semAgenda: false, email: 'escritorio@exemplo.com', revogados: [], pedidos: [], apagadoSemMarca: false };
  let n = 0;
  const carimbar = (ev) => Object.assign(ev, { updated: new Date().toISOString(), htmlLink: 'https://calendar.google.com/calendar/event?eid=' + ev.id });
  const limparNulos = (o) => { for (const k of ['start', 'end']) if (o[k]) for (const c of Object.keys(o[k])) if (o[k][c] === null) delete o[k][c]; return o; };
  // o Google devolve a hora com o fuso escrito (-03:00 em São Paulo)
  const comFuso = (o) => { for (const k of ['start', 'end']) if (o[k] && o[k].dateTime && !/[Z+]|-\d\d:\d\d$/.test(o[k].dateTime)) o[k].dateTime += '-03:00'; return o; };

  const servidor = http.createServer((req, res) => {
    let bruto = ''; req.on('data', (c) => { bruto += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x'), m = req.method;
      estado.pedidos.push(m + ' ' + url.pathname);
      const json = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
      if (estado.foraDoAr) return json(500, {});
      if (url.pathname === '/auth') { res.writeHead(302, { Location: url.searchParams.get('redirect_uri') + '?' + new URLSearchParams({ state: url.searchParams.get('state'), code: 'codigo-bom' }) }); return res.end(); }
      if (url.pathname === '/revoke') { estado.revogados.push(new URLSearchParams(bruto).get('token')); return json(200, {}); }
      if (url.pathname === '/token') {
        const p = new URLSearchParams(bruto);
        if (p.get('grant_type') === 'refresh_token') {
          if (estado.revogado || p.get('refresh_token') !== 'REFRESH-DO-GOOGLE-SIGILO') return json(400, { error: 'invalid_grant' });
          return json(200, { access_token: 'acesso-de-teste', expires_in: 3600 });
        }
        if (p.get('code') !== 'codigo-bom') return json(400, { error: 'invalid_grant' });
        const id = ['x', Buffer.from(JSON.stringify({ email: estado.email })).toString('base64url'), 'y'].join('.');
        return json(200, { access_token: 'acesso-de-teste', refresh_token: 'REFRESH-DO-GOOGLE-SIGILO', id_token: id, scope: estado.semAgenda ? 'openid email' : 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly' });
      }
      if (req.headers.authorization !== 'Bearer acesso-de-teste' || estado.revogado) return json(401, {});
      if (url.pathname === '/calendar/v3/users/me/calendarList') return json(200, { items: agendas });
      const c = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(url.pathname);
      const lista = c && eventos.get(decodeURIComponent(c[1]));
      if (!lista) return json(404, {});
      const corpo = bruto ? JSON.parse(bruto) : {};
      if (!c[2] && m === 'POST') { const ev = carimbar(comFuso(limparNulos({ id: 'ev' + (++n), status: 'confirmed', ...corpo }))); lista.set(ev.id, ev); return json(200, ev); }
      if (!c[2] && m === 'GET') {
        const q = url.searchParams, marca = q.get('privateExtendedProperty');
        let items = [...lista.values()];
        if (q.get('showDeleted') !== 'true') items = items.filter((e) => e.status !== 'cancelled');
        if (marca) { const [k, v] = marca.split('='); items = items.filter((e) => ((e.extendedProperties || {}).private || {})[k] === v); }
        if (q.get('updatedMin')) items = items.filter((e) => e.updated >= q.get('updatedMin'));
        return json(200, { items });
      }
      const ev = lista.get(decodeURIComponent(c[2] || ''));
      if (!ev) return json(404, {});
      if (m === 'GET') return json(200, ev);
      if (ev.status === 'cancelled') return json(410, {});
      if (m === 'DELETE') { ev.status = 'cancelled'; carimbar(ev); if (estado.apagadoSemMarca) delete ev.extendedProperties; res.writeHead(204); return res.end(); }
      if (m === 'PATCH') {
        for (const [k, v] of Object.entries(corpo)) ev[k] = v;
        return json(200, carimbar(comFuso(limparNulos(ev))));
      }
      return json(405, {});
    });
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${servidor.address().port}`, estado, eventos,
    lista: (cal = 'time@exemplo.com') => [...eventos.get(cal).values()].filter((e) => e.status !== 'cancelled'),
    // o que uma pessoa faria direto no Google Agenda
    criar(ev, cal = 'time@exemplo.com') { const novo = carimbar({ id: 'ev' + (++n), status: 'confirmed', ...ev }); eventos.get(cal).set(novo.id, novo); return novo; },
    editar(id, campos, cal = 'time@exemplo.com') { return carimbar(Object.assign(eventos.get(cal).get(id), campos)); },
    apagar(id, cal = 'time@exemplo.com') { const ev = eventos.get(cal).get(id); ev.status = 'cancelled'; carimbar(ev); if (estado.apagadoSemMarca) delete ev.extendedProperties; },
    fechar() { servidor.close(); servidor.closeAllConnections && servidor.closeAllConnections(); }
  };
}

module.exports = { subirGoogle };
