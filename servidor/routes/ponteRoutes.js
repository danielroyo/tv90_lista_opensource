'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');
const { getClientIp, createRateLimiter } = require('../http/security');

function registerPonteRoutes(router, { salasRepo, log, rateLimitMax = 15, rateLimitWindowMs = 60000 }) {
  const codeLimiter = createRateLimiter({ windowMs: rateLimitWindowMs, max: rateLimitMax });
  const createLimiter = createRateLimiter({ windowMs: rateLimitWindowMs, max: rateLimitMax });

  router.add('GET', '/ponte/code', ({ req, res, url }) => {
    const ip = getClientIp(req);
    const check = codeLimiter.check(ip);
    if (!check.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, erro: 'Muitas tentativas de código, aguarde um minuto' },
        req,
        { 'Retry-After': String(check.retryAfterSec) }
      );
    }

    const t = salasRepo.getTokenByCode(url.searchParams.get('c') || '');
    return t
      ? sendJson(res, 200, { t }, req)
      : sendJson(res, 404, { erro: 'código não encontrado' }, req);
  });

  router.add('GET', '/ponte/sala', ({ req, res, url }) => {
    const s = salasRepo.getByToken(url.searchParams.get('t') || '');
    return s
      ? sendJson(res, 200, { ok: 1, tv: !!s.tv, code: s.code }, req)
      : sendJson(res, 404, { erro: 'sala não encontrada' }, req);
  });

  router.add('POST', '/ponte/create', async ({ req, res }) => {
    const ip = getClientIp(req);
    const check = createLimiter.check(ip);
    if (!check.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, erro: 'Muitas criações de sala, aguarde um minuto' },
        req,
        { 'Retry-After': String(check.retryAfterSec) }
      );
    }
    await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const s = salasRepo.criaOuReaproveitaSala(ip);
    log(`sala ${s.code} (${s.t.slice(0, 6)}…) para ${ip}`);
    return sendJson(res, 200, { t: s.t, k: s.k, code: s.code }, req);
  });

  router.add('POST', '/ponte/join', async ({ req, res }) => {
    const d = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const s = salasRepo.getByToken(d.t || '');
    if (!s) return sendJson(res, 404, { erro: 'sala não encontrada' }, req);
    s.uso = Date.now();
    return sendJson(res, 200, { ok: 1, code: s.code }, req);
  });
}

module.exports = { registerPonteRoutes };
