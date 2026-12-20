'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody, HttpError } = require('../http/body');
const { sendJson, sendDownload } = require('../http/response');

function registerProgramasRoutes(router, { programasService }) {
  router.add('GET', '/api/programas', ({ req, res }) => {
    return sendJson(res, 200, { items: programasService.list() }, req);
  });

  router.add('GET', '/api/programas/export', ({ req, res }) => {
    const body = JSON.stringify(programasService.exportRaw(), null, 2);
    return sendDownload(res, req, {
      filename: 'programas.json',
      contentType: 'application/json; charset=utf-8',
      buffer: body
    });
  });

  router.add('POST', '/api/programas', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const created = await programasService.create(body);
    return sendJson(res, 201, { ok: true, item: created }, req);
  });

  router.add('POST', '/api/programas/sanitize', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const target = String(body && body.target || 'grade').toLowerCase();
    const opts = {
      dryRun: body && body.dryRun !== undefined ? !!body.dryRun : true,
      overwrite: !!(body && body.overwrite),
      id: body && body.id ? String(body.id) : ''
    };
    if (target === 'grade') {
      const result = await programasService.sanitizeGrade(opts);
      return sendJson(res, 200, result, req);
    }
    if (target === 'review') {
      const result = await programasService.sanitizeReview(opts);
      return sendJson(res, 200, result, req);
    }
    throw new HttpError(400, 'Target inválido (use "grade" ou "review")');
  });

  router.add('PATCH', '/api/programas/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await programasService.bulkUpdate(body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/programas/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await programasService.bulkRemove(body);
    return sendJson(res, 200, result, req);
  });

  router.add('PATCH', '/api/programas/:id', async ({ req, res, params }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await programasService.update(params.id, body);
    return sendJson(res, 200, { ok: true, ...result }, req);
  });

  router.add('DELETE', '/api/programas/:id', async ({ req, res, params }) => {
    const result = await programasService.remove(params.id);
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerProgramasRoutes };
