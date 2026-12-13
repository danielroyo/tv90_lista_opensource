'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');

function registerSearchRoutes(router, { searchService }) {
  router.add('POST', '/api/search', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const result = await searchService.searchYouTube(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/search/check-embed', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SEARCH });
    const result = await searchService.checkEmbedBatch(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/search/playlist-counts', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SEARCH });
    const result = await searchService.fetchPlaylistCounts(body);
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerSearchRoutes };
