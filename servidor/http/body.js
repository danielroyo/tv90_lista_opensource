'use strict';

class HttpError extends Error {
  constructor(status, message, extra = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.extra = extra;
  }
}

function readRawBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const declaredLen = Number(req.headers && req.headers['content-length']);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      req.resume();
      return reject(new HttpError(413, `Payload excede o limite de ${maxBytes} bytes`));
    }

    const chunks = [];
    let total = 0;
    let failed = false;

    req.on('data', (chunk) => {
      if (failed) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        failed = true;
        chunks.length = 0;
        req.resume();
        reject(new HttpError(413, `Payload excede o limite de ${maxBytes} bytes`));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (failed) return;
      resolve(Buffer.concat(chunks, total).toString('utf8'));
    });

    req.on('error', (err) => {
      if (failed) return;
      failed = true;
      reject(new HttpError(400, err.message || 'Erro ao ler corpo da requisição'));
    });
  });
}

async function parseJsonBody(req, { maxBytes = 64 * 1024, allowEmpty = true } = {}) {
  const ct = String((req.headers && req.headers['content-type']) || '').trim().toLowerCase();
  const raw = await readRawBody(req, maxBytes);
  const trimmed = raw.trim();

  if (!trimmed) {
    if (allowEmpty) return {};
    throw new HttpError(400, 'JSON inválido');
  }

  if (ct && !ct.includes('application/json') && !ct.includes('+json')) {
    throw new HttpError(415, 'Content-Type deve ser application/json');
  }

  try {
    const parsed = JSON.parse(trimmed);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    throw new HttpError(400, 'JSON inválido');
  }
}

module.exports = {
  HttpError,
  readRawBody,
  parseJsonBody
};
