'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');

function registerFontesRoutes(router, { fontesService }) {
  router.add('GET', '/api/fontes', ({ req, res }) => {
    return sendJson(res, 200, fontesService.getOverview(), req);
  });

  router.add('POST', '/api/fontes', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await fontesService.createSource(body);
    return sendJson(res, 200, result, req);
  });

  router.add('PATCH', '/api/fontes/config', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await fontesService.updateConfig(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/fontes/sync', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const { started, syncStatus } = await fontesService.triggerSync(body);
    return sendJson(res, started ? 202 : 200, { ok: true, started, syncStatus }, req);
  });

  router.add('POST', '/api/fontes/refresh-meta', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const resMeta = await fontesService.triggerRefreshMeta(body);
    if (resMeta.single) {
      return sendJson(res, 200, { ok: true, source: resMeta.source }, req);
    }
    return sendJson(res, resMeta.started ? 202 : 200, { ok: true, started: resMeta.started }, req);
  });

  router.add('PATCH', '/api/fontes/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await fontesService.bulkPatch(body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/fontes/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await fontesService.bulkDelete(body);
    return sendJson(res, 200, result, req);
  });

  router.add('PATCH', '/api/fontes/:id', async ({ req, res, params }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await fontesService.updateSource(params.id, body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/fontes/:id', async ({ req, res, params }) => {
    const result = await fontesService.deleteSource(params.id);
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerFontesRoutes };
