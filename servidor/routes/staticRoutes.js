'use strict';

const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { MIME } = require('../config/constants');
const {
  negotiateEncoding,
  compressBuffer,
  sendJson,
  sendNotFound,
  sendStaticFile
} = require('../http/response');

function resolveSafeStaticPath(baseDir, relPathname) {
  const raw = String(relPathname || '');
  if (raw.includes('\\') || raw.includes('\0')) return null;
  const cleanRel = raw.replace(/^\/+/, '');
  if (!cleanRel) return null;
  if (cleanRel.split('/').some(seg => !seg || seg.startsWith('.'))) return null;
  const resolved = path.resolve(baseDir, cleanRel);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function registerStaticRoutes(router, { siteDir, listaRepo }) {
  let indexCache = { mtimeMs: 0, etag: '', raw: null, gzip: null, br: null };

  async function serveIndexHtml({ req, res }) {
    const file = path.join(siteDir, 'index.html');
    let st;
    try {
      st = await fsp.stat(file);
    } catch (e) {
      return sendNotFound(res);
    }
    if (st.mtimeMs !== indexCache.mtimeMs || !indexCache.raw) {
      const html = await fsp.readFile(file, 'utf8');
      const vStamp = Math.floor(st.mtimeMs / 1000);
      const tag = `<script src="/tv/tv-extra.js?v=${vStamp}"></script>\n`;
      const i = html.lastIndexOf('</body>');
      const injected = i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html + tag;
      const raw = Buffer.from(injected, 'utf8');
      const etag = `"idx-${crypto.createHash('md5').update(raw).digest('hex').slice(0, 16)}"`;
      indexCache = { mtimeMs: st.mtimeMs, etag, raw, gzip: null, br: null };
    }

    const headers = {
      'Content-Type': MIME['.html'],
      'ETag': indexCache.etag,
      'Cache-Control': 'no-cache',
      'Vary': 'Accept-Encoding'
    };

    if (req.headers['if-none-match'] === indexCache.etag) {
      res.writeHead(304, headers);
      return res.end();
    }

    const enc = negotiateEncoding(req);
    let body = indexCache.raw;
    if (enc === 'br') {
      if (!indexCache.br) indexCache.br = compressBuffer(indexCache.raw, 'br');
      body = indexCache.br;
      headers['Content-Encoding'] = 'br';
    } else if (enc === 'gzip') {
      if (!indexCache.gzip) indexCache.gzip = compressBuffer(indexCache.raw, 'gzip');
      body = indexCache.gzip;
      headers['Content-Encoding'] = 'gzip';
    }

    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    return res.end(req.method === 'HEAD' ? undefined : body);
  }

  router.add('GET', '/tv90_lista_completa.js', ({ req, res }) => {
    const enc = negotiateEncoding(req);
    const bundle = listaRepo.getLibraryBundle(enc);
    const headers = {
      'Content-Type': MIME['.js'],
      'ETag': bundle.etag,
      'Cache-Control': 'no-cache',
      'Vary': 'Accept-Encoding'
    };
    if (bundle.encoding) headers['Content-Encoding'] = bundle.encoding;
    if (req.headers['if-none-match'] === bundle.etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    headers['Content-Length'] = bundle.buffer.length;
    res.writeHead(200, headers);
    return res.end(req.method === 'HEAD' ? undefined : bundle.buffer);
  });

  router.add('GET', '/', serveIndexHtml);
  router.add('GET', '/index.html', serveIndexHtml);

  router.add('GET', '/manifest.json', ({ req, res }) =>
    sendStaticFile(res, req, path.join(siteDir, 'manifest.json'), {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'no-cache'
    })
  );
  router.add('GET', '/sw.js', ({ req, res }) =>
    sendStaticFile(res, req, path.join(siteDir, 'sw.js'), {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/'
    })
  );

  const serveListaIndex = ({ req, res }) => sendStaticFile(res, req, path.join(siteDir, 'lista', 'index.html'));
  router.add('GET', '/lista', serveListaIndex);
  router.add('GET', '/lista/', serveListaIndex);

  const redirectTv = ({ res }) => {
    res.writeHead(302, { Location: '/?sala&tv=1', 'Cache-Control': 'no-store' });
    return res.end();
  };
  router.add('GET', '/tv', redirectTv);
  router.add('GET', '/tv/', redirectTv);
  router.add('GET', '/tv/index.html', redirectTv);

  router.add('GET', '/tv/controle.html', ({ req, res }) => sendStaticFile(res, req, path.join(siteDir, 'remote', 'controle.html')));
  router.add('GET', '/tv/tv-extra.js', ({ req, res }) => sendStaticFile(res, req, path.join(siteDir, 'remote', 'tv-extra.js')));
  router.add('*', '/stats.php', ({ res }) => { res.writeHead(204); return res.end(); });

  const serveQr = ({ req, res }) => sendStaticFile(res, req, path.join(siteDir, 'remote', 'qr.html'));
  router.add('GET', '/qr', serveQr);
  router.add('GET', '/qr/', serveQr);

  const redirectControle = ({ res }) => {
    res.writeHead(302, { Location: '/qr' });
    return res.end();
  };
  router.add('GET', '/controle', redirectControle);
  router.add('GET', '/controle/', redirectControle);

  router.setFallback(({ req, res, pathname }) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendNotFound(res);
    }
    if (/^\/(servidor|node_modules|data|previsao)(\/|$)/i.test(pathname)) {
      return sendNotFound(res);
    }
    if (/^\/(tv90_lista_completa\.json|tv90_lista_v2\.tsv|dockerfile|docker-compose\.yml)$/i.test(pathname)) {
      return sendNotFound(res);
    }
    const targetFile = resolveSafeStaticPath(siteDir, pathname);
    if (!targetFile || /\.(py|md)$/i.test(targetFile)) {
      return sendNotFound(res);
    }
    const extraHeaders = /^\/player\/assets\//i.test(pathname)
      ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
      : undefined;
    return sendStaticFile(res, req, targetFile, extraHeaders);
  });
}

module.exports = { registerStaticRoutes, resolveSafeStaticPath };
