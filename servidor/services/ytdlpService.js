'use strict';

const readline = require('readline');
const { spawn } = require('child_process');
const { HttpError } = require('../http/body');
const { formatDuration, isValidYouTubeId, isAllowedYouTubeUrl } = require('../config/constants');

function extractYouTubeVideoId(raw) {
  const s = String(raw || '').trim();
  if (isValidYouTubeId(s)) return s;
  try {
    const u = new URL(s);
    if (!isAllowedYouTubeUrl(s)) return '';
    const v = u.searchParams.get('v');
    if (v && isValidYouTubeId(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (/youtu\.be$/i.test(u.hostname)) {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (isValidYouTubeId(seg)) return seg;
    }
  } catch (e) {}
  return '';
}

function parseImportUrls(input) {
  const rawList = Array.isArray(input) ? input : String(input || '').split(/[\r\n\s,]+/);
  const seen = new Set();
  const out = [];
  for (const raw of rawList) {
    const s = String(raw || '').trim();
    if (!s) continue;
    let u = s;
    if (isValidYouTubeId(s)) {
      u = `https://www.youtube.com/watch?v=${s}`;
    } else if (/^https?:\/\//i.test(s)) {
      if (!isAllowedYouTubeUrl(s)) {
        throw new HttpError(400, `Domínio não permitido (apenas YouTube): ${s}`);
      }
    } else {
      continue;
    }
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

function createYtdlpService({ deps = {} } = {}) {
  const fetchImpl = deps.fetchFn || globalThis.fetch;
  const maxConcurrent = Math.max(1, Number(deps.maxConcurrent) || 4);
  let activeYtDlp = 0;
  const ytDlpQueue = [];

  async function withYtDlpSlot(fn) {
    if (activeYtDlp >= maxConcurrent) {
      await new Promise((resolve) => ytDlpQueue.push(resolve));
    }
    activeYtDlp++;
    try {
      return await fn();
    } finally {
      activeYtDlp--;
      const next = ytDlpQueue.shift();
      if (next) next();
    }
  }

  function assertAllowedUrl(url) {
    if (!isAllowedYouTubeUrl(url)) {
      throw new HttpError(400, 'URL inválida ou domínio fora da allowlist do YouTube');
    }
  }

  async function fetchYouTubeOEmbedStatus(vid, timeoutMs = 6000) {
    if (!isValidYouTubeId(vid)) return { status: 'OFFLINE', meta: null };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`;
      const r = await fetchImpl(oembedUrl, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'pt-BR,pt;q=0.9' }
      });
      if (r.ok) {
        let meta = null;
        try {
          const j = await r.json();
          meta = {
            title: String((j && j.title) || '').trim(),
            channel: String((j && j.author_name) || '').trim()
          };
        } catch (e) {}
        return { status: 'OK', meta };
      }
      if (r.status === 404) return { status: 'OFFLINE', meta: null };
      if (r.status === 401 || r.status === 403) return { status: 'EMBED_BLOCKED', meta: null };
      return { status: 'TRANSIENT', meta: null };
    } catch (e) {
      return { status: 'TRANSIENT', meta: null };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchYouTubeOEmbed(vid) {
    const res = await fetchYouTubeOEmbedStatus(vid, 6000);
    return res.status === 'OK' ? res.meta : null;
  }

  async function fetchYouTubeFast(vid) {
    if (!isValidYouTubeId(vid)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetchImpl(`https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&hl=pt-BR`, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Language': 'pt-BR,pt;q=0.9'
        }
      });
      if (!r.ok) return null;
      const html = await r.text();
      const m = html.match(/var ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
      if (!m) return null;
      const j = JSON.parse(m[1]);
      const vd = j && j.videoDetails;
      if (!vd || !vd.title) return null;
      const mf = j && j.microformat && j.microformat.playerMicroformatRenderer;
      const rawDate = String((mf && (mf.publishDate || mf.uploadDate)) || '');
      const dateIso = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : '';
      const dur = Number(vd.lengthSeconds) || 0;
      return {
        id: vid,
        title: String(vd.title || vid),
        duration: dur,
        duration_string: formatDuration(dur),
        upload_date: dateIso.replace(/-/g, ''),
        upload_date_iso: dateIso,
        channel: String(vd.author || ''),
        channel_id: String(vd.channelId || '')
      };
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function runYtDlp(url, maxItems = 0) {
    assertAllowedUrl(url);
    if (typeof deps.runYtDlp === 'function') {
      return deps.runYtDlp(url, maxItems);
    }
    const hardCap = maxItems > 0 ? maxItems : 5000;
    return withYtDlpSlot(() => new Promise((resolve, reject) => {
      const args = [
        '--flat-playlist', '--dump-json', '--no-warnings', '--ignore-errors',
        '--extractor-args', 'youtube:lang=pt',
        '--add-header', 'Accept-Language:pt-BR,pt;q=0.9'
      ];
      if (maxItems > 0) args.push('--playlist-end', String(maxItems));
      args.push('--', url);

      const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const entries = [];
      let stderr = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { child.kill('SIGKILL'); } catch (e) {}
        reject(new Error('timeout yt-dlp (120s)'));
      }, 120000);

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', (line) => {
        const t = line.trim();
        if (!t) return;
        try {
          entries.push(JSON.parse(t));
          if (entries.length >= hardCap) {
            rl.close();
            try { child.kill('SIGTERM'); } catch (e) {}
          }
        } catch (e) {}
      });

      child.stderr.on('data', (d) => {
        if (stderr.length < 2048) stderr += d.toString('utf8');
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        rl.close();
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        rl.close();
        if (settled) return;
        settled = true;
        if (!entries.length && code !== 0) {
          return reject(new Error((stderr || `yt-dlp saiu com código ${code}`).trim().slice(0, 200)));
        }
        resolve(entries);
      });
    }));
  }

  async function runYtDlpMeta(url) {
    assertAllowedUrl(url);
    if (typeof deps.runYtDlpMeta === 'function') {
      return deps.runYtDlpMeta(url);
    }
    return withYtDlpSlot(() => new Promise((resolve, reject) => {
      const args = [
        '--flat-playlist', '--playlist-items', '1', '--dump-single-json', '--no-warnings', '--ignore-errors',
        '--extractor-args', 'youtube:lang=pt',
        '--add-header', 'Accept-Language:pt-BR,pt;q=0.9',
        '--', url
      ];
      const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const outChunks = [];
      let totalBytes = 0;
      let stderr = '';
      const MAX_META_BYTES = 2 * 1024 * 1024;

      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch (e) {}
        reject(new Error('timeout yt-dlp meta (30s)'));
      }, 30000);

      child.stdout.on('data', (d) => {
        if (totalBytes < MAX_META_BYTES) {
          outChunks.push(d);
          totalBytes += d.length;
        }
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 2048) stderr += d.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const raw = Buffer.concat(outChunks, totalBytes).toString('utf8').trim();
        if (!raw) {
          return reject(new Error((stderr || `yt-dlp meta saiu com código ${code}`).trim().slice(0, 200)));
        }
        try {
          const j = JSON.parse(raw);
          const sourceType = /[?&]list=/i.test(url) ? 'playlist' : (/\/show\b/i.test(url) ? 'show' : 'canal');
          let playlistTitle = String(j.title || j.playlist_title || '').trim();
          if (sourceType === 'canal' && j.channel) playlistTitle = String(j.channel).trim();
          if (playlistTitle.toLowerCase() === 'show') playlistTitle = '';
          const rawCount = Number(j.playlist_count || j.n_entries || 0);
          const playlistCount = (sourceType === 'playlist' && rawCount > 0) ? rawCount : null;
          resolve({ playlistTitle, playlistCount, sourceType });
        } catch (e) {
          reject(new Error('JSON inválido do yt-dlp meta'));
        }
      });
    }));
  }

  return {
    assertAllowedUrl,
    extractYouTubeVideoId,
    parseImportUrls,
    fetchYouTubeOEmbed,
    fetchYouTubeOEmbedStatus,
    fetchYouTubeFast,
    runYtDlp,
    runYtDlpMeta,
    fetchImpl
  };
}

module.exports = {
  createYtdlpService,
  extractYouTubeVideoId,
  parseImportUrls
};
