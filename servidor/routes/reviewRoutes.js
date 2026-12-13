'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');

function registerReviewRoutes(router, { reviewService }) {
  router.add('GET', '/api/review', ({ req, res }) => {
    return sendJson(res, 200, reviewService.getQueues(), req);
  });

  router.add('POST', '/api/review/import', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.importToReview(body);
    return sendJson(res, 200, result, req);
  });

  router.add('PATCH', '/api/review/bulk', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.bulkPatch(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/review/approve', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.approve(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/review/ignore', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.ignore(body);
    return sendJson(res, 200, result, req);
  });

  router.add('POST', '/api/review/restore', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.restore(body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/review/ignored', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.deleteIgnored(body);
    return sendJson(res, 200, result, req);
  });

  router.add('DELETE', '/api/review/pending', async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.IMPORT_FILE });
    const result = await reviewService.deletePending(body);
    return sendJson(res, 200, result, req);
  });
}

module.exports = { registerReviewRoutes };
