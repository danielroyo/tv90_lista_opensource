'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');

function registerCanaisRoutes(router, { canaisService }) {
  router.add('GET', '/api/canais', ({ req, res }) => {
    return sendJson(res, 200, { ok: true, channels: canaisService.listChannels() }, req);
  });

  router.add('POST', '/api/canais', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const channel = await canaisService.createChannel(body);
    return sendJson(res, 200, { ok: true, channel }, req);
  });

  router.add('PATCH', '/api/canais/:nome', async ({ req, res, params }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const result = await canaisService.updateChannel(params.nome, body);
    return sendJson(res, 200, { ok: true, channel: result.channel, cascaded: result.cascaded }, req);
  });

  router.add('DELETE', '/api/canais/:nome', async ({ req, res, url, params }) => {
    const force = url.searchParams.get('force') === '1';
    const videosAction = url.searchParams.get('videosAction') || '';
    const result = await canaisService.deleteChannel(params.nome, { force, videosAction });
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerCanaisRoutes };
