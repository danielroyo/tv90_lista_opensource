'use strict';

const { sendJson } = require('../http/response');

function registerHealthRoutes(router, { listaRepo }) {
  router.add('GET', '/healthz', ({ req, res }) => {
    const data = listaRepo.getData();
    return sendJson(res, 200, {
      ok: true,
      uptime: Math.floor(process.uptime()),
      channels: Array.isArray(data.channels) ? data.channels.length : 0,
      videos: Number(data.total_videos) || 0
    }, req);
  });
}

module.exports = { registerHealthRoutes };
