'use strict';

function getClientIp(req) {
  return String((req && req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
}

function verifySameOrigin(req) {
  const origin = req && req.headers && req.headers.origin;
  if (origin === undefined) return true;
  if (!origin || origin === 'null') return false;
  const host = String((req.headers && req.headers.host) || '').trim().toLowerCase();
  if (!host) return false;
  try {
    const u = new URL(origin);
    return u.host.toLowerCase() === host;
  } catch (e) {
    return false;
  }
}

function createRateLimiter({ windowMs = 60000, max = 15 } = {}) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < 256) return;
    for (const [k, b] of buckets.entries()) {
      if (now >= b.resetAt) buckets.delete(k);
    }
  }

  function check(key) {
    const now = Date.now();
    prune(now);
    const k = String(key || 'anon');
    let b = buckets.get(k);
    if (!b || now >= b.resetAt) {
      b = { count: 0, resetAt: now + windowMs };
      buckets.set(k, b);
    }
    b.count++;
    const allowed = b.count <= max;
    const retryAfterSec = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
    return {
      allowed,
      remaining: Math.max(0, max - b.count),
      retryAfterSec
    };
  }

  return { check };
}

module.exports = {
  getClientIp,
  verifySameOrigin,
  createRateLimiter
};
