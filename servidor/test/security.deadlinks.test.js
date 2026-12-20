'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const WebSocket = require('ws');
const { startTestServer } = require('./helpers/testServer');

test('Proteção SSRF bloqueia URLs fora da allowlist do YouTube em fontes, probe e import', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const fRes = await ctx.request('/api/fontes', {
    method: 'POST',
    body: { name: 'SSRF Local', url: 'http://127.0.0.1:8080/admin' }
  });
  assert.equal(fRes.status, 400);

  const pRes = await ctx.request('/api/lista/probe', {
    method: 'POST',
    body: { urls: ['http://169.254.169.254/latest/meta-data'] }
  });
  assert.equal(pRes.status, 400);

  const iRes = await ctx.request('/api/lista/import', {
    method: 'POST',
    body: { urls: ['https://evil.example.com/watch?v=12345678901'] }
  });
  assert.equal(iRes.status, 400);
});

test('Limites HTTP: 413 Payload Too Large, 415 Content-Type inválido e 403 Cross-Origin', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  // Payload > 64KB em /api/config -> 413
  const huge = JSON.stringify({ lixo: 'x'.repeat(80 * 1024) });
  const res413 = await fetch(`${ctx.baseUrl}/api/config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: huge
  });
  assert.equal(res413.status, 413);

  // Content-Type form/text em mutação JSON -> 415
  const res415 = await fetch(`${ctx.baseUrl}/api/config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'text/plain' },
    body: '{"geral":{"osdMostrarTituloAoTrocarCanal":true}}'
  });
  assert.equal(res415.status, 415);

  // Origin externo em mutação HTTP -> 403
  const res403 = await ctx.request('/api/canais', {
    method: 'POST',
    headers: { Origin: 'https://malicious.site' },
    body: { canal: 'INVASOR', numero: 66 }
  });
  assert.equal(res403.status, 403);

  // Origin igual ao Host -> 200
  const host = new URL(ctx.baseUrl).host;
  const resOk = await ctx.request('/api/canais', {
    method: 'POST',
    headers: { Origin: `http://${host}` },
    body: { canal: 'CANAL LOCAL', numero: 21 }
  });
  assert.equal(resOk.status, 200);

  // WebSocket com Origin externo -> recusado com 403
  const room = await ctx.request('/ponte/create', { method: 'POST', body: {} });
  const badWs = new WebSocket(`${ctx.wsBaseUrl}/ponte/cel?t=${room.data.t}`, {
    headers: { Origin: 'https://malicious.site' }
  });
  const wsErrCode = await new Promise((resolve) => {
    badWs.on('unexpected-response', (_req, res) => resolve(res.statusCode));
    badWs.on('error', () => resolve('ERR'));
  });
  assert.equal(wsErrCode, 403);
});

test('Rate limit em GET /ponte/code bloqueia brute-force com 429', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  let got429 = false;
  for (let i = 0; i < 20; i++) {
    const r = await ctx.request(`/ponte/code?c=${1000 + i}`);
    if (r.status === 429) {
      got429 = true;
      assert.ok(r.headers.get('retry-after'));
      break;
    }
  }
  assert.equal(got429, true);
});

test('Quarentena inteligente de dead_links: ignora timeout, exige 3 falhas reais e bane 404 imediato', async (t) => {
  let oembedMode = 'OK'; // 'OK' | '404' | '403' | 'NET_ERR'
  const ctx = await startTestServer({
    deps: {
      fetchFn: async () => {
        if (oembedMode === '404') return { ok: false, status: 404 };
        if (oembedMode === '403') return { ok: false, status: 403 };
        if (oembedMode === 'NET_ERR') throw new Error('ETIMEDOUT');
        return { ok: true, status: 200, json: async () => ({ title: 'Vivo', author_name: 'TV' }) };
      }
    }
  });
  t.after(() => ctx.close());

  // 1. Timeout isolado do player com oEmbed OK -> ignorado sem strike
  oembedMode = 'OK';
  const rTimeout = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidSbtChav1', reason: 'timeout aguardando player' }
  });
  assert.equal(rTimeout.status, 200);
  assert.equal(rTimeout.data.ignoredTransient, true);
  assert.equal(rTimeout.data.dead, false);

  // 2. Erro real do player (errorCode 150) mas oEmbed retorna 200 (ex: bloqueio regional/idade):
  // precisa de 3 strikes para entrar em deadIds!
  const s1 = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidSbtChav1', reason: 'YouTube errorCode 150' }
  });
  assert.equal(s1.data.quarantined, true);
  assert.equal(s1.data.strikes, 1);
  assert.equal(s1.data.dead, false);

  const s2 = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidSbtChav1', reason: 'YouTube errorCode 150' }
  });
  assert.equal(s2.data.quarantined, true);
  assert.equal(s2.data.strikes, 2);
  assert.equal(s2.data.dead, false);

  let check = await ctx.request('/api/lista/dead-check');
  assert.equal(check.data.deadIds.includes('vidSbtChav1'), false);

  const s3 = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidSbtChav1', reason: 'YouTube errorCode 150' }
  });
  assert.equal(s3.data.dead, true);
  assert.equal(s3.data.reason, 'EMBED_BLOCKED');

  check = await ctx.request('/api/lista/dead-check');
  assert.equal(check.data.deadIds.includes('vidSbtChav1'), true);

  // 3. oEmbed 404 confirma vídeo removido imediatamente na 1ª falha
  oembedMode = '404';
  const instantDead = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidCultura1', reason: 'errorCode 100' }
  });
  assert.equal(instantDead.data.dead, true);
  assert.equal(instantDead.data.reason, 'OFFLINE');
});

test('/healthz e compressão Brotli/Gzip nos endpoints estáticos e catálogo', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const hz = await ctx.request('/healthz');
  assert.equal(hz.status, 200);
  assert.equal(hz.data.ok, true);
  assert.equal(hz.data.channels, 3);
  assert.equal(hz.data.videos, 2);

  // Verifica entrega Brotli crua via http/fetch sem auto-decompress ou checando header
  const http = require('http');
  const url = new URL('/tv90_lista_completa.js', ctx.baseUrl);
  const brRes = await new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { 'Accept-Encoding': 'br, gzip' } }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        encoding: res.headers['content-encoding'],
        buf: Buffer.concat(chunks)
      }));
    });
    req.on('error', reject);
  });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.encoding, 'br');
  const decompressed = zlib.brotliDecompressSync(brRes.buf).toString('utf8');
  assert.match(decompressed, /TV90_LIBRARY_JSON/);
});

test('Lote 1: path traversal %5c, arquivos sensíveis, ReDoS aninhado e rate-limit /ponte/create', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const http = require('http');
  const rawGet = (rawPath) => new Promise((resolve, reject) => {
    const u = new URL(ctx.baseUrl);
    const req = http.request({ hostname: u.hostname, port: u.port, path: rawPath, method: 'GET' }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });

  assert.equal(await rawGet('/servidor%5cserver.js'), 404);
  assert.equal(await rawGet('/%5cdata%5csalas.json'), 404);
  assert.equal(await rawGet('/tv90_lista_completa.json'), 404);
  assert.equal(await rawGet('/Dockerfile'), 404);
  assert.equal(await rawGet('/docker-compose.yml'), 404);
  assert.equal(await rawGet('/Previsao/room-bg.webp'), 404);

  const rRedos = await ctx.request(`/api/review?paginated=1&q=${encodeURIComponent('((a+))+')}&regex=1`);
  assert.equal(rRedos.status, 200);
  assert.ok(rRedos.data.searchError, 'Deve rejeitar regex com quantificador aninhado');

  const c1 = await ctx.request('/ponte/create', { method: 'POST', body: {} });
  const c2 = await ctx.request('/ponte/create', { method: 'POST', body: {} });
  assert.equal(c1.status, 200);
  assert.equal(c2.status, 200);
  assert.notEqual(c1.data.k, c2.data.k, 'Não deve reaproveitar sala/segredo k por IP');
  let got429 = false;
  for (let i = 0; i < 20; i++) {
    const cr = await ctx.request('/ponte/create', { method: 'POST', body: {} });
    if (cr.status === 429) {
      got429 = true;
      assert.ok(cr.headers.get('retry-after'));
      break;
    }
  }
  assert.equal(got429, true, 'POST /ponte/create deve retornar 429 ao exceder rate-limit');
});

test('Lote 1: cancelar dead-check preserva deadIds anteriores', async (t) => {
  const ctx = await startTestServer({
    deps: {
      fetchFn: async (url) => {
        if (String(url).includes('vidCultura1')) {
          return { ok: false, status: 404 };
        }
        await new Promise(r => setTimeout(r, 80));
        return { ok: true, status: 200 };
      }
    }
  });
  t.after(() => ctx.close());

  const rep = await ctx.request('/api/lista/dead-report', {
    method: 'POST',
    body: { id: 'vidCultura1', reason: 'errorCode 100' }
  });
  assert.equal(rep.data.dead, true);

  const start = await ctx.request('/api/lista/dead-check', { method: 'POST', body: {} });
  assert.equal(start.status, 202);
  const cancel = await ctx.request('/api/lista/dead-check', { method: 'DELETE' });
  assert.equal(cancel.status, 200);

  await new Promise(r => setTimeout(r, 150));
  const after = await ctx.request('/api/lista/dead-check');
  assert.equal(after.data.deadIds.includes('vidCultura1'), true, 'deadId prévio deve ser preservado após cancelamento');
});
