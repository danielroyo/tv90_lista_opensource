'use strict';

const http = require('http');
const path = require('path');

const { createRouter } = require('./http/router');
const { createJsonStore } = require('./repositories/jsonStore');
const { createConfigRepo } = require('./repositories/configRepo');
const { createListaRepo } = require('./repositories/listaRepo');
const { createFontesRepo } = require('./repositories/fontesRepo');
const { createSalasRepo } = require('./repositories/salasRepo');
const { createProgramasRepo } = require('./repositories/programasRepo');

const { createYtdlpService } = require('./services/ytdlpService');
const { createDeadLinksService } = require('./services/deadLinksService');
const { createCanaisService } = require('./services/canaisService');
const { createFontesService } = require('./services/fontesService');
const { createReviewService } = require('./services/reviewService');
const { createSearchService } = require('./services/searchService');
const { createListaService } = require('./services/listaService');
const { createProgramasService } = require('./services/programasService');

const { registerHealthRoutes } = require('./routes/healthRoutes');
const { registerConfigRoutes } = require('./routes/configRoutes');
const { registerCanaisRoutes } = require('./routes/canaisRoutes');
const { registerListaRoutes } = require('./routes/listaRoutes');
const { registerFontesRoutes } = require('./routes/fontesRoutes');
const { registerReviewRoutes } = require('./routes/reviewRoutes');
const { registerSearchRoutes } = require('./routes/searchRoutes');
const { registerPonteRoutes } = require('./routes/ponteRoutes');
const { registerProgramasRoutes } = require('./routes/programasRoutes');
const { registerStaticRoutes } = require('./routes/staticRoutes');
const { attachPonteWebSocket } = require('./websocket/ponteHub');

function createApp(opts = {}) {
  const port = opts.port !== undefined ? +opts.port : (+process.env.PORT || 8090);
  const siteDir = path.resolve(opts.siteDir || process.env.SITE_DIR || path.join(__dirname, '..'));
  const baseDataDir = opts.dataDir ? path.resolve(opts.dataDir) : null;

  const dataFile = opts.dataFile || (baseDataDir ? path.join(baseDataDir, 'salas.json') : (process.env.DATA_FILE || path.join(__dirname, 'data', 'salas.json')));
  const listFile = opts.listFile || (baseDataDir ? path.join(baseDataDir, 'tv90_lista.json') : (process.env.LIST_FILE || path.join(path.dirname(dataFile), 'tv90_lista.json')));
  const configFile = opts.configFile || (baseDataDir ? path.join(baseDataDir, 'config.json') : (process.env.CONFIG_FILE || path.join(path.dirname(dataFile), 'config.json')));
  const dataDir = path.dirname(listFile);

  const log = opts.silent
    ? (() => {})
    : ((...a) => console.log(new Date().toISOString(), ...a));

  const store = createJsonStore({ log });
  const configRepo = createConfigRepo({ configFile, store });
  const listaRepo = createListaRepo({ listFile, siteDir, store, log });
  const fontesRepo = createFontesRepo({ dataDir, store });
  const salasRepo = createSalasRepo({ dataFile, store, log });
  const programasFile = opts.programasFile || path.join(dataDir, 'programas.json');
  const programasRepo = createProgramasRepo({ programasFile, store });

  const ytdlpService = createYtdlpService({ deps: opts.deps || {} });
  const deadLinksService = createDeadLinksService({ listaRepo, fontesRepo, ytdlpService, log });
  const programasService = createProgramasService({ programasRepo, listaRepo, fontesRepo });
  const canaisService = createCanaisService({ listaRepo, fontesRepo, deadLinksService, programasService });
  const fontesService = createFontesService({ listaRepo, fontesRepo, ytdlpService, programasService, log });

  let listaService = null;
  const reviewService = createReviewService({
    listaRepo,
    fontesRepo,
    addVideosToLista: (items) => listaService.addVideosToLista(items)
  });
  const searchService = createSearchService({ listaRepo, fontesRepo, ytdlpService });
  listaService = createListaService({
    listaRepo,
    configRepo,
    fontesRepo,
    ytdlpService,
    deadLinksService,
    fontesService,
    reviewService,
    programasService
  });

  const router = createRouter({ log });
  registerHealthRoutes(router, { listaRepo });
  registerConfigRoutes(router, { configRepo });
  registerCanaisRoutes(router, { canaisService });
  registerProgramasRoutes(router, { programasService });
  registerListaRoutes(router, { listaService, deadLinksService });
  registerFontesRoutes(router, { fontesService });
  registerReviewRoutes(router, { reviewService });
  registerSearchRoutes(router, { searchService });
  registerPonteRoutes(router, {
    salasRepo,
    log,
    rateLimitMax: opts.ponteRateLimitMax || 15,
    rateLimitWindowMs: opts.ponteRateLimitWindowMs || 60000
  });
  registerStaticRoutes(router, { siteDir, listaRepo });

  const server = http.createServer((req, res) => {
    Promise.resolve(router.handle(req, res)).catch((err) => {
      log('erro HTTP não tratado:', (err && err.message) || err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, erro: 'erro interno' }));
      } else {
        res.destroy();
      }
    });
  });

  const ponteHub = attachPonteWebSocket({ server, salasRepo, log });

  async function shutdown() {
    fontesService.dispose();
    salasRepo.dispose();
    await ponteHub.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await salasRepo.flush();
    await store.flushAll();
  }

  return {
    server,
    wss: ponteHub.wss,
    repos: { configRepo, listaRepo, fontesRepo, salasRepo, store },
    start(listenPort = port, host) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(listenPort, host, () => {
          server.removeListener('error', reject);
          const addr = server.address();
          log(`TV90 no ar na porta ${addr && addr.port ? addr.port : listenPort} · site: ${siteDir}`);
          resolve(addr);
        });
      });
    },
    close: shutdown,
    shutdown
  };
}

if (require.main === module) {
  const app = createApp();
  app.start();
  let shuttingDown = false;
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      if (shuttingDown) return;
      shuttingDown = true;
      app.shutdown().finally(() => process.exit(0));
    });
  }
}

module.exports = { createApp };
