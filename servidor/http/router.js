'use strict';

const { HttpError } = require('./body');
const { sendJson, sendNotFound } = require('./response');
const { verifySameOrigin } = require('./security');

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function compilePattern(pattern) {
  const paramNames = [];
  const regexSrc = '^' + pattern.split('/').map((seg) => {
    if (seg.startsWith(':')) {
      paramNames.push(seg.slice(1));
      return '([^/]+)';
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/') + '$';
  return { regex: new RegExp(regexSrc), paramNames };
}

function createRouter({ log }) {
  const exactRoutes = new Map(); // "METHOD /path" -> handler
  const exactPaths = new Map();  // "/path" -> Set<METHOD>
  const paramRoutes = [];        // [{ method, regex, paramNames, handler }]
  let fallbackHandler = null;

  function add(method, pattern, handler) {
    const m = String(method).toUpperCase();
    if (pattern.includes('/:')) {
      const { regex, paramNames } = compilePattern(pattern);
      paramRoutes.push({ method: m, pattern, regex, paramNames, handler });
    } else {
      exactRoutes.set(`${m} ${pattern}`, handler);
      if (!exactPaths.has(pattern)) exactPaths.set(pattern, new Set());
      exactPaths.get(pattern).add(m);
    }
  }

  function setFallback(handler) {
    fallbackHandler = handler;
  }

  async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (e) {
      return sendNotFound(res);
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch (e) {
      return sendNotFound(res);
    }

    const method = String(req.method || 'GET').toUpperCase();
    const lookupMethod = method === 'HEAD' ? 'GET' : method;

    const isProtectedPrefix = pathname.startsWith('/api/') || pathname.startsWith('/ponte/');
    if (isProtectedPrefix && MUTATING_METHODS.has(method) && !verifySameOrigin(req)) {
      return sendJson(res, 403, { ok: false, erro: 'Origem não autorizada', error: 'Origem não autorizada' }, req);
    }

    try {
      const exact = exactRoutes.get(`${lookupMethod} ${pathname}`) || exactRoutes.get(`* ${pathname}`);
      if (exact) {
        return await exact({ req, res, url, pathname, params: {} });
      }

      if (exactPaths.has(pathname) && isProtectedPrefix) {
        if (pathname.startsWith('/ponte/')) {
          return sendJson(res, 405, { erro: 'método' }, req);
        }
        return sendJson(res, 405, { ok: false, erro: 'Método não permitido', error: 'Método não permitido' }, req);
      }

      let matchedPathOtherMethod = false;
      for (const r of paramRoutes) {
        const m = pathname.match(r.regex);
        if (!m) continue;
        if (r.method !== '*' && r.method !== lookupMethod) {
          matchedPathOtherMethod = true;
          continue;
        }
        const params = {};
        for (let i = 0; i < r.paramNames.length; i++) {
          params[r.paramNames[i]] = m[i + 1];
        }
        return await r.handler({ req, res, url, pathname, params });
      }

      if (matchedPathOtherMethod && isProtectedPrefix) {
        if (pathname.startsWith('/ponte/')) {
          return sendJson(res, 405, { erro: 'método' }, req);
        }
        return sendJson(res, 405, { ok: false, erro: 'Método não permitido', error: 'Método não permitido' }, req);
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { ok: false, erro: 'rota não encontrada', error: 'rota não encontrada' }, req);
      }
      if (pathname.startsWith('/ponte/')) {
        return sendJson(res, 404, { erro: 'rota' }, req);
      }

      if (fallbackHandler) {
        return await fallbackHandler({ req, res, url, pathname, params: {} });
      }
      return sendNotFound(res);
    } catch (err) {
      if (err instanceof HttpError) {
        const payload = Object.assign({ ok: false, erro: err.message, error: err.message }, err.extra || {});
        return sendJson(res, err.status, payload, req);
      }
      log('erro não tratado na rota:', pathname, err);
      const msg = (err && err.isDiskError) ? err.message : 'interno';
      if (!res.headersSent) {
        return sendJson(res, 500, { ok: false, erro: msg, error: msg }, req);
      }
    }
  }

  return { add, setFallback, handle };
}

module.exports = { createRouter };
