'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { MIME, COMPRESSIBLE_EXTS } = require('../config/constants');

const staticCompressionCache = new Map();
const MAX_STATIC_CACHE_ENTRIES = 24;

function negotiateEncoding(req) {
  const ae = String((req && req.headers && req.headers['accept-encoding']) || '');
  if (/\bbr\b/i.test(ae)) return 'br';
  if (/\bgzip\b/i.test(ae)) return 'gzip';
  return null;
}

function compressBuffer(buf, encoding) {
  if (encoding === 'br') {
    return zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
    });
  }
  if (encoding === 'gzip') {
    return zlib.gzipSync(buf);
  }
  return buf;
}

function sendJson(res, status, obj, req, extraHeaders) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders || {});

  const enc = (req && raw.length > 16384) ? negotiateEncoding(req) : null;
  const body = enc ? compressBuffer(raw, enc) : raw;
  if (enc) {
    headers['Content-Encoding'] = enc;
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(req && req.method === 'HEAD' ? undefined : body);
}

function sendDownload(res, req, { filename, contentType, buffer }) {
  const raw = Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer || ''), 'utf8');
  const headers = {
    'Content-Type': contentType || MIME['.json'],
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store'
  };
  const enc = (req && raw.length > 16384) ? negotiateEncoding(req) : null;
  const body = enc ? compressBuffer(raw, enc) : raw;
  if (enc) {
    headers['Content-Encoding'] = enc;
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req && req.method === 'HEAD' ? undefined : body);
}

function sendNotFound(res) {
  const body = Buffer.from('404 - não encontrado', 'utf8');
  res.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length
  });
  res.end(body);
}

async function sendStaticFile(res, req, filePath, extraHeaders) {
  let st;
  try {
    st = await fsp.stat(filePath);
  } catch (e) {
    return sendNotFound(res);
  }
  if (!st.isFile()) return sendNotFound(res);

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = Object.assign({
    'Content-Type': contentType,
    'ETag': etag,
    'Cache-Control': 'no-cache'
  }, extraHeaders || {});

  const compressible = COMPRESSIBLE_EXTS.has(ext) && st.size >= 1024 && st.size <= 5 * 1024 * 1024;
  if (compressible) headers['Vary'] = 'Accept-Encoding';

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }

  const enc = compressible ? negotiateEncoding(req) : null;
  if (enc) {
    let cached = staticCompressionCache.get(filePath);
    if (!cached || cached.mtimeMs !== st.mtimeMs || cached.size !== st.size) {
      if (staticCompressionCache.size >= MAX_STATIC_CACHE_ENTRIES) {
        const oldestKey = staticCompressionCache.keys().next().value;
        staticCompressionCache.delete(oldestKey);
      }
      cached = { mtimeMs: st.mtimeMs, size: st.size, br: null, gzip: null };
      staticCompressionCache.set(filePath, cached);
    }
    if (!cached[enc]) {
      const raw = await fsp.readFile(filePath);
      cached[enc] = compressBuffer(raw, enc);
    }
    const body = cached[enc];
    headers['Content-Encoding'] = enc;
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    return res.end(req.method === 'HEAD' ? undefined : body);
  }

  headers['Content-Length'] = st.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendNotFound(res);
    } else {
      res.destroy();
    }
  });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

module.exports = {
  negotiateEncoding,
  compressBuffer,
  sendJson,
  sendDownload,
  sendNotFound,
  sendStaticFile
};
