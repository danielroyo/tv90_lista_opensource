'use strict';

const CACHE_NAME = 'tv90-shell-v3';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/player/style.css',
  '/player/js/qrcode.js',
  '/player/js/core.js',
  '/player/js/scheduler.js',
  '/player/js/playback.js',
  '/player/js/broadcast.js',
  '/player/js/guia.js',
  '/player/js/ui.js',
  '/player/js/effects.js',
  '/player/js/integrations.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Origens externas (YouTube, fontes, etc.) sempre direto na rede
  if (url.origin !== self.location.origin) return;

  // Dados dinâmicos sempre network-only
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ponte/') ||
    url.pathname === '/tv90_lista_completa.js' ||
    url.pathname === '/healthz'
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Mídias imutáveis: cache-first com fallback para rede
  if (url.pathname.startsWith('/player/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => new Response('', { status: 503 }));
      })
    );
    return;
  }

  // Casca principal (HTML): network-first com fallback para cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && !res.redirected && !url.search) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        return (await caches.match(req))
          || (await caches.match(req, { ignoreSearch: true }))
          || (req.mode === 'navigate' ? await caches.match('/index.html') : undefined)
          || new Response('Offline', { status: 503 });
      })
  );
});
