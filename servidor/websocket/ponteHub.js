'use strict';

const { WebSocketServer } = require('ws');
const { REMOTE_CMDS } = require('../config/constants');
const { getClientIp, verifySameOrigin } = require('../http/security');

function envia(ws, obj) {
  if (ws && ws.readyState === 1) {
    try {
      ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
    } catch (e) {}
  }
}

function paraCels(s, obj) {
  const j = JSON.stringify(obj);
  for (const c of s.cels) envia(c, j);
}

function contaParaTv(s, extra) {
  envia(s.tv, Object.assign({ n: s.cels.size }, extra || {}));
}

function attachPonteWebSocket({ server, salasRepo, log }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  function markAlive(ws) {
    ws.vivo = true;
    ws.on('pong', () => { ws.vivo = true; });
  }

  const pingInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.vivo) {
        ws.terminate();
        continue;
      }
      ws.vivo = false;
      try { ws.ping(); } catch (e) {}
    }
  }, 30000);
  if (pingInterval.unref) pingInterval.unref();

  function conectaTv(s, ws, req) {
    markAlive(ws);
    if (s.tv && s.tv !== ws) {
      try { s.tv.close(4000, 'outra TV assumiu'); } catch (e) {}
    }
    s.tv = ws;
    s.uso = Date.now();
    log(`TV conectada na sala ${s.code} (${getClientIp(req)}) · celulares: ${s.cels.size}`);
    contaParaTv(s, s.cels.size ? { cmds: [['hello']] } : null);
    paraCels(s, { tv: true });

    ws.on('message', (raw) => {
      const m = String(raw);
      if (m === 'ping') return envia(ws, 'pong');
      let j;
      try { j = JSON.parse(m); } catch (e) { return; }
      if (j && j.st && typeof j.st === 'object') {
        s.st = j.st;
        paraCels(s, { st: j.st });
      }
    });

    ws.on('close', () => {
      if (s.tv !== ws) return;
      s.tv = null;
      s.uso = Date.now();
      salasRepo.scheduleSave();
      log(`TV saiu da sala ${s.code}`);
      paraCels(s, { tv: false });
    });

    ws.on('error', () => {});
  }

  function conectaCel(s, ws, req) {
    markAlive(ws);
    s.cels.add(ws);
    s.uso = Date.now();
    log(`celular conectado na sala ${s.code} (${getClientIp(req)}) · total: ${s.cels.size}`);
    envia(ws, { tv: !!s.tv, code: s.code, st: s.st });
    contaParaTv(s, { cmds: [['hello']] });

    let janela = Date.now();
    let qtd = 0;

    ws.on('message', (raw) => {
      const m = String(raw);
      if (m === 'ping') return envia(ws, 'pong');
      let j;
      try { j = JSON.parse(m); } catch (e) { return; }
      if (!j || !REMOTE_CMDS.has(j.c)) return;

      if (Date.now() - janela > 1000) {
        janela = Date.now();
        qtd = 0;
      }
      if (++qtd > 30) return;

      const arg = j.a === undefined || j.a === null ? undefined : String(j.a).slice(0, 32);
      s.uso = Date.now();
      if (!s.tv) return envia(ws, { tv: false });
      envia(s.tv, { n: s.cels.size, cmds: [arg === undefined ? [j.c] : [j.c, arg]] });
    });

    ws.on('close', () => {
      s.cels.delete(ws);
      log(`celular saiu da sala ${s.code} · restam: ${s.cels.size}`);
      contaParaTv(s);
    });

    ws.on('error', () => {});
  }

  server.on('upgrade', (req, sock, head) => {
    const recusa = (code, msg) => {
      sock.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      sock.destroy();
    };

    if (!verifySameOrigin(req)) {
      return recusa(403, 'Forbidden');
    }

    let u;
    try {
      u = new URL(req.url, 'http://localhost');
    } catch (e) {
      return recusa(400, 'Bad Request');
    }

    const s = salasRepo.getByToken(u.searchParams.get('t') || '');
    if (u.pathname === '/ponte/ws') {
      if (!s || u.searchParams.get('k') !== s.k) return recusa(404, 'Not Found');
      return wss.handleUpgrade(req, sock, head, (ws) => conectaTv(s, ws, req));
    }
    if (u.pathname === '/ponte/cel') {
      if (!s) return recusa(404, 'Not Found');
      return wss.handleUpgrade(req, sock, head, (ws) => conectaCel(s, ws, req));
    }
    return recusa(404, 'Not Found');
  });

  async function close() {
    clearInterval(pingInterval);
    for (const ws of wss.clients) {
      try { ws.terminate(); } catch (e) {}
    }
    await new Promise((resolve) => wss.close(() => resolve()));
  }

  return { wss, close };
}

module.exports = { attachPonteWebSocket };
