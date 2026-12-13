'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson, sendDownload } = require('../http/response');

function registerListaRoutes(router, { listaService, deadLinksService }) {
  router.add('GET', '/api/lista', ({ req, res }) => {
    return sendJson(res, 200, listaService.getCatalog(), req);
  });

  router.add('PATCH', '/api/lista/show-types', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.MEDIUM });
    const result = await listaService.updateShowTypes(body);
    return sendJson(res, 200, result, req);
  });

  router.add('GET', '/api/lista/export', ({ req, res, url }) => {
    const fmt = url.searchParams.get('fmt') || 'json';
    const exp = listaService.exportData(fmt);
    return sendDownload(res, req, exp);
  });

  router.add('POST', '/api/lista/import-file', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await listaService.importFile(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/lista/probe', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.BULK });
    const result = await listaService.probeUrls(body.urls);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/lista/commit', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.COMMIT });
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) {
      return sendJson(res, 400, { ok: false, erro: 'Nenhum vídeo selecionado para adicionar' }, req);
    }
    const { added, skipped } = await listaService.addVideosToLista(items);
    return sendJson(res, 200, { ok: true, added, skipped }, req);
  });

  router.add('POST', '/api/lista/import', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.BULK });
    const result = await listaService.importUrlsDirect(body);
    return sendJson(res, 200, result, req);
  });

  router.add('PATCH', '/api/lista/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.BULK });
    const result = await listaService.bulkUpdate(body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/lista/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.BULK });
    const result = await listaService.bulkDelete(body);
    return sendJson(res, 200, result, req);
  });

  router.add('GET', '/api/lista/dead-check', ({ req, res }) => {
    return sendJson(res, 200, deadLinksService.getStatus(), req);
  });

  router.add('POST', '/api/lista/dead-check', async ({ req, res }) => {
    const started = await deadLinksService.startDeadCheck();
    return sendJson(res, started ? 202 : 200, { ok: true, started, status: deadLinksService.getStatus() }, req);
  });

  router.add('DELETE', '/api/lista/dead-check', ({ req, res }) => {
    const cancelling = deadLinksService.cancelDeadCheck();
    return sendJson(res, 200, { ok: true, cancelling, status: deadLinksService.getStatus() }, req);
  });

  router.add('POST', '/api/lista/dead-report', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const result = await deadLinksService.reportDeadVideo(body);
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerListaRoutes };
