'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const WebSocket = require('ws');
const { startTestServer } = require('./helpers/testServer');

test('Estáticos principais e geração de /tv90_lista_completa.js com ETag e 304', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const home = await ctx.request('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /\/tv\/tv-extra\.js\?v=/);
  assert.doesNotMatch(home.text, /["'\s(]\/cast\//);

  const tvRedirect = await ctx.request('/tv');
  assert.equal(tvRedirect.status, 302);
  assert.equal(tvRedirect.headers.get('location'), '/?sala&tv=1');

  const manifestRes = await ctx.request('/manifest.json');
  assert.equal(manifestRes.status, 200);
  const manifestJson = JSON.parse(manifestRes.text);
  assert.equal(manifestJson.name, 'TV 90');

  const swRes = await ctx.request('/sw.js');
  assert.equal(swRes.status, 200);
  assert.equal(swRes.headers.get('service-worker-allowed'), '/');

  const listaHtml = await ctx.request('/lista');
  assert.equal(listaHtml.status, 200);
  assert.match(listaHtml.text, /<!DOCTYPE html>/i);

  const libRes = await ctx.request('/tv90_lista_completa.js');
  assert.equal(libRes.status, 200);
  const etag = libRes.headers.get('etag');
  assert.ok(etag);

  const sandbox = { window: {} };
  vm.runInNewContext(libRes.text, sandbox);
  assert.ok(sandbox.window.TV90_LIBRARY_JSON);
  assert.equal(sandbox.window.TV90_LIBRARY_JSON.total_videos, 2);

  const cachedRes = await ctx.request('/tv90_lista_completa.js', {
    headers: { 'If-None-Match': etag }
  });
  assert.equal(cachedRes.status, 304);

  // Proteção contra exposição de servidor e dotfiles
  const dotRes = await ctx.request('/.env');
  assert.equal(dotRes.status, 404);
  const srvRes = await ctx.request('/servidor/server.js');
  assert.equal(srvRes.status, 404);
});

test('/api/config GET e PATCH sanitizando e persistindo limites', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const g = await ctx.request('/api/config');
  assert.equal(g.status, 200);
  assert.equal(g.data.ok, true);
  assert.equal(g.data.config.comerciais.entreProgramas.chancePercent, 70);

  const p = await ctx.request('/api/config', {
    method: 'PATCH',
    body: {
      comerciais: {
        historicoNaoRepetir: 25,
        entreProgramas: { chancePercent: 150, minComerciais: 4, maxComerciais: 2 }
      },
      geral: { osdMostrarTituloAoTrocarCanal: false }
    }
  });
  assert.equal(p.status, 200);
  assert.equal(p.data.config.comerciais.historicoNaoRepetir, 25);
  assert.equal(p.data.config.comerciais.entreProgramas.chancePercent, 100);
  assert.equal(p.data.config.comerciais.entreProgramas.minComerciais, 4);
  assert.equal(p.data.config.comerciais.entreProgramas.maxComerciais, 4);
  assert.equal(p.data.config.geral.osdMostrarTituloAoTrocarCanal, false);
});

test('/api/canais CRUD completo (listar, criar, editar, excluir)', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const list1 = await ctx.request('/api/canais');
  assert.equal(list1.status, 200);
  assert.equal(list1.data.channels.length, 3);

  const created = await ctx.request('/api/canais', {
    method: 'POST',
    body: { canal: 'MANCHETE', numero: 9, ativo: true, agregadorTipo: 'novela' }
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.channel.canal, 'MANCHETE');
  assert.equal(created.data.channel.agregadorTipo, 'novela');

  const dup = await ctx.request('/api/canais', {
    method: 'POST',
    body: { canal: 'manchete', numero: 9 }
  });
  assert.equal(dup.status, 409);

  const patched = await ctx.request('/api/canais/MANCHETE', {
    method: 'PATCH',
    body: { canal: 'REDE MANCHETE', numero: 90, ativo: false }
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.channel.canal, 'REDE MANCHETE');
  assert.equal(patched.data.channel.numero, 90);
  assert.equal(patched.data.channel.ativo, false);

  // Excluir canal com vídeos sem force falha com 400
  const delFail = await ctx.request('/api/canais/SBT', { method: 'DELETE' });
  assert.equal(delFail.status, 400);

  // Excluir com force=1 move para UNKNOWN
  const delOk = await ctx.request('/api/canais/SBT?force=1', { method: 'DELETE' });
  assert.equal(delOk.status, 200);

  const afterLista = await ctx.request('/api/lista');
  const moved = afterLista.data.items.find(it => it.id === 'vidSbtChav1');
  assert.ok(moved);
  assert.equal(moved.canal, 'UNKNOWN');
});

test('/api/lista consulta, commit, show-types, bulk PATCH/DELETE e export/import', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const res1 = await ctx.request('/api/lista');
  assert.equal(res1.status, 200);
  assert.equal(res1.data.total, 2);
  const sbtItem = res1.data.items.find(x => x.id === 'vidSbtChav1');
  assert.equal(sbtItem.effectiveTipo, 'serie');
  assert.equal(sbtItem.tipoInherited, true);

  // Commit novo vídeo
  const commitRes = await ctx.request('/api/lista/commit', {
    method: 'POST',
    body: {
      items: [
        {
          id: 'AbCdEfGh123',
          title: 'Hermes e Renato',
          canal: 'MTV',
          duration: 300,
          dia: 'SEX',
          horarios: ['NOITE', 'MADRUGADA'],
          kids: false,
          musica: true,
          show_name: 'Hermes e Renato',
          tipo: 'variedades'
        }
      ]
    }
  });
  assert.equal(commitRes.status, 200);
  assert.equal(commitRes.data.added.length, 1);

  // Bulk PATCH usando a key retornada por GET /api/lista
  const res2 = await ctx.request('/api/lista');
  const mtvItem = res2.data.items.find(x => x.id === 'AbCdEfGh123');
  assert.ok(mtvItem);

  const bulkPatch = await ctx.request('/api/lista/bulk', {
    method: 'PATCH',
    body: {
      keys: [mtvItem.key],
      patch: { dia: 'SAB|DOM', horariosDelta: { add: ['TARDE'], remove: ['NOITE'] } }
    }
  });
  assert.equal(bulkPatch.status, 200);
  assert.equal(bulkPatch.data.updated, 1);

  // Show types PATCH
  const stPatch = await ctx.request('/api/lista/show-types', {
    method: 'PATCH',
    body: { map: { 'Hermes e Renato': 'serie' } }
  });
  assert.equal(stPatch.status, 200);
  assert.equal(stPatch.data.showTypes['Hermes e Renato'], 'serie');

  // Export TSV + Backup
  const tsvExp = await ctx.request('/api/lista/export?fmt=tsv');
  assert.equal(tsvExp.status, 200);
  assert.match(tsvExp.text, /AbCdEfGh123/);

  const bkpExp = await ctx.request('/api/lista/export?fmt=backup');
  assert.equal(bkpExp.status, 200);
  assert.equal(bkpExp.data.type, 'tv90-backup');

  // Bulk DELETE
  const res3 = await ctx.request('/api/lista');
  const toDel = res3.data.items.find(x => x.id === 'AbCdEfGh123');
  const bulkDel = await ctx.request('/api/lista/bulk', {
    method: 'DELETE',
    body: { keys: [toDel.key] }
  });
  assert.equal(bulkDel.status, 200);
  assert.equal(bulkDel.data.deleted, 1);

  // Import TSV de volta (merge)
  const impTsv = await ctx.request('/api/lista/import-file', {
    method: 'POST',
    body: { format: 'tsv', mode: 'merge', content: tsvExp.text }
  });
  assert.equal(impTsv.status, 200);
  assert.equal(impTsv.data.added, 1);
});

test('/api/fontes, /api/review e /api/search fluxos principais', async (t) => {
  const ctx = await startTestServer({
    deps: {
      runYtDlp: async (url) => {
        if (url.includes('search_query=')) {
          return [
            { id: 'SrchVid0001', title: 'Comercial Anos 90', url: 'https://www.youtube.com/watch?v=SrchVid0001', duration: 30, channel: 'Arquivo TV' }
          ];
        }
        return [
          { id: 'SyncVid0001', title: 'Chaves Episódio Perdido', duration: 1200, upload_date: '19950203', channel: 'SBT Arquivo' }
        ];
      },
      runYtDlpMeta: async () => ({ playlistTitle: 'Playlist SBT', playlistCount: 12, sourceType: 'playlist' })
    }
  });
  t.after(() => ctx.close());

  // Criar fonte
  const fPost = await ctx.request('/api/fontes', {
    method: 'POST',
    body: {
      name: 'Canal SBT',
      url: 'https://www.youtube.com/playlist?list=PL12345',
      canal: 'SBT',
      rules: [{ keyword: 'chaves', canal: 'SBT', show_name: 'Chaves', kids: true }]
    }
  });
  assert.equal(fPost.status, 200);
  const srcId = fPost.data.source.id;
  assert.equal(fPost.data.source.playlistCount, 12);

  // Importar item na revisão, editar em lote, ignorar, restaurar e aprovar
  const revImp = await ctx.request('/api/review/import', {
    method: 'POST',
    body: {
      sourceName: 'Lote Teste',
      items: [
        { id: 'RevVid00001', title: 'TV Colosso 1993', canal: 'GLOBO', duration: 900 }
      ]
    }
  });
  assert.equal(revImp.status, 200);
  assert.equal(revImp.data.added, 1);

  const revBulk = await ctx.request('/api/review/bulk', {
    method: 'PATCH',
    body: { ids: ['RevVid00001'], patch: { show_name: 'TV Colosso', kids: true } }
  });
  assert.equal(revBulk.status, 200);
  assert.equal(revBulk.data.updated, 1);

  const revIgn = await ctx.request('/api/review/ignore', {
    method: 'POST',
    body: { ids: ['RevVid00001'] }
  });
  assert.equal(revIgn.status, 200);
  assert.equal(revIgn.data.moved, 1);

  const revRest = await ctx.request('/api/review/restore', {
    method: 'POST',
    body: { ids: ['RevVid00001'] }
  });
  assert.equal(revRest.status, 200);
  assert.equal(revRest.data.restored, 1);

  const revGet = await ctx.request('/api/review');
  assert.equal(revGet.data.pending.length, 1);

  const revApp = await ctx.request('/api/review/approve', {
    method: 'POST',
    body: { items: revGet.data.pending }
  });
  assert.equal(revApp.status, 200);
  assert.equal(revApp.data.added, 1);

  // Busca YouTube cruzando status local
  const searchRes = await ctx.request('/api/search', {
    method: 'POST',
    body: { query: 'comercial 90', type: 'video', limit: 10 }
  });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.items.length, 1);
  assert.equal(searchRes.data.items[0].id, 'SrchVid0001');

  // Excluir fonte
  const fDel = await ctx.request(`/api/fontes/${srcId}`, { method: 'DELETE' });
  assert.equal(fDel.status, 200);
});

test('Ponte do Controle Remoto HTTP + WebSocket (TV <-> Celular)', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const createRes = await ctx.request('/ponte/create', { method: 'POST', body: {} });
  assert.equal(createRes.status, 200);
  const { t: token, k: secret, code } = createRes.data;
  assert.ok(token && secret && code);

  const codeRes = await ctx.request(`/ponte/code?c=${code}`);
  assert.equal(codeRes.status, 200);
  assert.equal(codeRes.data.t, token);

  const joinRes = await ctx.request('/ponte/join', { method: 'POST', body: { t: token } });
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.data.code, code);

  const tvWs = new WebSocket(`${ctx.wsBaseUrl}/ponte/ws?t=${token}&k=${secret}`);
  await new Promise((resolve, reject) => { tvWs.once('open', resolve); tvWs.once('error', reject); });

  const celWs = new WebSocket(`${ctx.wsBaseUrl}/ponte/cel?t=${token}`);
  const celInitMsg = await new Promise((resolve, reject) => {
    celWs.once('message', (d) => resolve(JSON.parse(String(d))));
    celWs.once('error', reject);
  });
  assert.equal(celInitMsg.tv, true);
  assert.equal(celInitMsg.code, code);

  // Celular envia comando para TV
  const tvCmdPromise = new Promise((resolve) => {
    const onMsg = (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.cmds && msg.cmds[0] && msg.cmds[0][0] === 'chup') {
        tvWs.off('message', onMsg);
        resolve(msg);
      }
    };
    tvWs.on('message', onMsg);
  });
  celWs.send(JSON.stringify({ c: 'chup' }));
  const tvCmd = await tvCmdPromise;
  assert.deepEqual(tvCmd.cmds, [['chup']]);

  // Todos os novos comandos do /controle devem passar pela allowlist REMOTE_CMDS
  const novosCmds = ['up', 'down', 'left', 'right', 'funcoes', 'especial', 'guia', 'vhs', 'rew', 'ff', 'stop', 'playpause'];
  const recebidos = new Set();
  const todosPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout esperando comandos: ${novosCmds.filter((c) => !recebidos.has(c)).join(', ')}`)), 3000);
    const onMsg = (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.cmds) {
        for (const [cmd] of msg.cmds) {
          if (novosCmds.includes(cmd)) recebidos.add(cmd);
        }
        if (recebidos.size === novosCmds.length) {
          clearTimeout(timer);
          tvWs.off('message', onMsg);
          resolve();
        }
      }
    };
    tvWs.on('message', onMsg);
  });
  for (const c of novosCmds) celWs.send(JSON.stringify({ c }));
  await todosPromise;
  assert.equal(recebidos.size, novosCmds.length);

  // TV envia estado para Celular
  const celStPromise = new Promise((resolve) => {
    const onMsg = (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.st) {
        celWs.off('message', onMsg);
        resolve(msg.st);
      }
    };
    celWs.on('message', onMsg);
  });
  tvWs.send(JSON.stringify({ st: { ch: 'SBT', num: 4 } }));
  const celSt = await celStPromise;
  assert.deepEqual(celSt, { ch: 'SBT', num: 4 });

  tvWs.close();
  celWs.close();
});
