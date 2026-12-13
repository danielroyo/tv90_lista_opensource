'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');

const BASE_URL = process.env.SMOKE_URL || 'http://127.0.0.1:8090';

async function checkJson(pathname, validate) {
  const r = await fetch(`${BASE_URL}${pathname}`, { headers: { Accept: 'application/json' } });
  assert.equal(r.status, 200, `Esperado 200 em ${pathname}, recebeu ${r.status}`);
  const j = await r.json();
  validate(j);
  console.log(`✔ GET ${pathname} -> 200 OK`);
}

async function checkHtml(pathname, regex) {
  const r = await fetch(`${BASE_URL}${pathname}`);
  assert.equal(r.status, 200, `Esperado 200 em ${pathname}, recebeu ${r.status}`);
  const t = await r.text();
  assert.match(t, regex, `Conteúdo inesperado em ${pathname}`);
  console.log(`✔ GET ${pathname} -> 200 OK (${t.length} chars)`);
}

async function main() {
  console.log(`Iniciando Smoke Test em ${BASE_URL} ...`);

  await checkJson('/healthz', (j) => {
    assert.equal(j.ok, true);
    assert.ok(j.channels >= 1, 'Deve ter pelo menos 1 canal');
  });

  await checkHtml('/', /\/cast\/tv-extra\.js\?v=/);
  await checkHtml('/lista', /<!DOCTYPE html>/i);
  await checkHtml('/qr', /<!DOCTYPE html>/i);

  const libRes = await fetch(`${BASE_URL}/tv90_lista_completa.js`);
  assert.equal(libRes.status, 200);
  const libText = await libRes.text();
  const sandbox = { window: {} };
  vm.runInNewContext(libText, sandbox);
  assert.ok(sandbox.window.TV90_LIBRARY_JSON && Array.isArray(sandbox.window.TV90_LIBRARY_JSON.channels));
  console.log(`✔ GET /tv90_lista_completa.js -> 200 OK (${sandbox.window.TV90_LIBRARY_JSON.total_videos} vídeos na grade)`);

  await checkJson('/api/config', (j) => assert.equal(j.ok, true));
  await checkJson('/api/canais', (j) => assert.ok(j.ok && Array.isArray(j.channels)));
  await checkJson('/api/lista', (j) => assert.ok(Array.isArray(j.items) && j.items.every(it => typeof it.key === 'string' && it.key.length > 0)));
  await checkJson('/api/fontes', (j) => assert.ok(Array.isArray(j.sources)));
  await checkJson('/api/review', (j) => assert.ok(Array.isArray(j.pending) && Array.isArray(j.ignored)));

  console.log('Smoke Test concluído com 100% de sucesso!');
}

main().catch((err) => {
  console.error('FALHA NO SMOKE TEST:', err);
  process.exit(1);
});
