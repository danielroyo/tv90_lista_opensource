'use strict';

const { BODY_LIMITS } = require('../config/constants');
const { parseJsonBody } = require('../http/body');
const { sendJson } = require('../http/response');

function registerConfigRoutes(router, { configRepo }) {
  router.add('GET', '/api/config', ({ req, res }) => {
    return sendJson(res, 200, { ok: true, config: configRepo.get() }, req);
  });

  const handleUpdate = async ({ req, res }) => {
    const body = await parseJsonBody(req, { maxBytes: BODY_LIMITS.SMALL });
    const config = await configRepo.patch(body);
    return sendJson(res, 200, { ok: true, config }, req);
  };

  router.add('PATCH', '/api/config', handleUpdate);
  router.add('PUT', '/api/config', handleUpdate);
}

module.exports = { registerConfigRoutes };
