'use strict';
// TV90 — servidor do site + "ponte" TV <-> celular (controle remoto).
//
// O index.html do projeto já tem o lado da TV pronto (modo "sala"): ele pede um
// código em POST /ponte/create, abre um WebSocket em /ponte/ws?t=&k= e executa
// os comandos que chegam ({cmds:[[cmd,arg]]}), devolvendo o estado ({st:...}).
// Este servidor implementa essa ponte e serve o site (a pasta acima desta), incluindo
// a página do controle (/cast/controle.html), a página para digitar o código (/qr)
// e o redirecionamento /cast/ -> modo TV.
//
// Uso:  cd servidor && npm install && npm start   ->   http://<ip-do-computador>:8090
// Variáveis: PORT (8090), SITE_DIR (pasta do site), DATA_FILE (onde guardar as TVs pareadas).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const { createFontesManager, createFileSnapshot, preserveCorruptFile } = require('./fontes');

const PORT = +process.env.PORT || 8090;
const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(__dirname, '..'));
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'salas.json');
const LIST_FILE = process.env.LIST_FILE || path.join(path.dirname(DATA_FILE), 'tv90_lista.json');
const CONFIG_FILE = process.env.CONFIG_FILE || path.join(path.dirname(DATA_FILE), 'config.json');
const ROOM_TTL = 7 * 24 * 3600 * 1000; // sala sem uso some depois de 7 dias

const DEFAULT_CONFIG = {
  comerciais: {
    historicoNaoRepetir: 10,
    entreProgramas: {
      ativo: true,
      chancePercent: 70,
      minComerciais: 1,
      maxComerciais: 3,
      maxDuracaoBlocoSeg: 120,
      incluirVinhetaNoRandom: true
    },
    meioPrograma: {
      duracaoMinimaProgramaMin: 25,
      intervaloMinutosMin: 12,
      intervaloMinutosMax: 18,
      margemSegurancaMin: 3,
      minComerciais: 2,
      maxComerciais: 4,
      maxDuracaoBlocoSeg: 150,
      usarVinhetaSaida: true,
      usarVinhetaVolta: true
    }
  },
  geral: {
    osdMostrarTituloAoTrocarCanal: true
  }
};

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeConfig(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const c = (src.comerciais && typeof src.comerciais === 'object') ? src.comerciais : {};
  const ep = (c.entreProgramas && typeof c.entreProgramas === 'object') ? c.entreProgramas : {};
  const mp = (c.meioPrograma && typeof c.meioPrograma === 'object') ? c.meioPrograma : {};
  const g = (src.geral && typeof src.geral === 'object') ? src.geral : {};

  const epMin = clampInt(ep.minComerciais, 1, 20, DEFAULT_CONFIG.comerciais.entreProgramas.minComerciais);
  const epMax = Math.max(epMin, clampInt(ep.maxComerciais, 1, 20, DEFAULT_CONFIG.comerciais.entreProgramas.maxComerciais));

  const mpIntMin = clampInt(mp.intervaloMinutosMin, 1, 180, DEFAULT_CONFIG.comerciais.meioPrograma.intervaloMinutosMin);
  const mpIntMax = Math.max(mpIntMin, clampInt(mp.intervaloMinutosMax, 1, 180, DEFAULT_CONFIG.comerciais.meioPrograma.intervaloMinutosMax));
  const mpMin = clampInt(mp.minComerciais, 1, 20, DEFAULT_CONFIG.comerciais.meioPrograma.minComerciais);
  const mpMax = Math.max(mpMin, clampInt(mp.maxComerciais, 1, 20, DEFAULT_CONFIG.comerciais.meioPrograma.maxComerciais));

  return {
    comerciais: {
      historicoNaoRepetir: clampInt(c.historicoNaoRepetir, 0, 100, DEFAULT_CONFIG.comerciais.historicoNaoRepetir),
      entreProgramas: {
        ativo: ep.ativo !== undefined ? !!ep.ativo : DEFAULT_CONFIG.comerciais.entreProgramas.ativo,
        chancePercent: clampInt(ep.chancePercent, 0, 100, DEFAULT_CONFIG.comerciais.entreProgramas.chancePercent),
        minComerciais: epMin,
        maxComerciais: epMax,
        maxDuracaoBlocoSeg: clampInt(ep.maxDuracaoBlocoSeg, 15, 900, DEFAULT_CONFIG.comerciais.entreProgramas.maxDuracaoBlocoSeg),
        incluirVinhetaNoRandom: ep.incluirVinhetaNoRandom !== undefined ? !!ep.incluirVinhetaNoRandom : DEFAULT_CONFIG.comerciais.entreProgramas.incluirVinhetaNoRandom
      },
      meioPrograma: {
        duracaoMinimaProgramaMin: clampInt(mp.duracaoMinimaProgramaMin, 1, 300, DEFAULT_CONFIG.comerciais.meioPrograma.duracaoMinimaProgramaMin),
        intervaloMinutosMin: mpIntMin,
        intervaloMinutosMax: mpIntMax,
        margemSegurancaMin: clampInt(mp.margemSegurancaMin, 0, 60, DEFAULT_CONFIG.comerciais.meioPrograma.margemSegurancaMin),
        minComerciais: mpMin,
        maxComerciais: mpMax,
        maxDuracaoBlocoSeg: clampInt(mp.maxDuracaoBlocoSeg, 15, 900, DEFAULT_CONFIG.comerciais.meioPrograma.maxDuracaoBlocoSeg),
        usarVinhetaSaida: mp.usarVinhetaSaida !== undefined ? !!mp.usarVinhetaSaida : DEFAULT_CONFIG.comerciais.meioPrograma.usarVinhetaSaida,
        usarVinhetaVolta: mp.usarVinhetaVolta !== undefined ? !!mp.usarVinhetaVolta : DEFAULT_CONFIG.comerciais.meioPrograma.usarVinhetaVolta
      }
    },
    geral: {
      osdMostrarTituloAoTrocarCanal: g.osdMostrarTituloAoTrocarCanal !== undefined ? !!g.osdMostrarTituloAoTrocarCanal : DEFAULT_CONFIG.geral.osdMostrarTituloAoTrocarCanal
    }
  };
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      return sanitizeConfig(parsed);
    }
  } catch (e) {
    log('Erro lendo config.json, usando padrão:', e.message);
  }
  return sanitizeConfig(DEFAULT_CONFIG);
}

function saveConfig(cfg) {
  const clean = sanitizeConfig(cfg);
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    const tmp = CONFIG_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmp, CONFIG_FILE);
  } catch (e) {
    log('Erro salvando config.json:', e.message);
    throw e;
  }
  return clean;
}

let appConfig = loadConfig();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.tsv': 'text/tab-separated-values; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

const log = (...a) => console.log(new Date().toISOString(), ...a);

function videoDupKey(id, canal, dia, horarios) {
  const hrs = Array.isArray(horarios) && horarios.length
    ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
    : 'MANHA,NOITE,TARDE';
  return `${String(id || '').trim()}|${String(canal || 'SBT').trim().toUpperCase()}|${String(dia || 'TODOS').trim().toUpperCase()}|${hrs}`;
}

function addVideosToLista(items) {
  const chByName = new Map((listaData.channels || []).map(c => [c.canal, c]));
  const keysByCh = new Map();
  for (const ch of (listaData.channels || [])) {
    keysByCh.set(ch.canal, new Set((ch.videos || []).map(v => videoDupKey(v.id, ch.canal, v.dia, v.horarios))));
  }

  const added = [];
  const skipped = [];

  for (const it of items) {
    const vid = String(it.id || '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    const canal = String(it.canal || 'SBT').trim() || 'SBT';
    const numero = CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null;
    let targetCh = chByName.get(canal);
    if (!targetCh) {
      targetCh = { canal, numero, videos: [] };
      listaData.channels.push(targetCh);
      chByName.set(canal, targetCh);
      keysByCh.set(canal, new Set());
    }
    const dur = Number(it.duration) || 0;
    const dia = String(it.dia || 'TODOS').trim() || 'TODOS';
    const horarios = Array.isArray(it.horarios) && it.horarios.length ? it.horarios.map(String) : ['MANHA', 'TARDE', 'NOITE'];
    const dupKey = videoDupKey(vid, canal, dia, horarios);
    const keySet = keysByCh.get(canal);
    if (keySet.has(dupKey)) {
      skipped.push({ id: vid, canal, title: it.title || vid });
      continue;
    }
    const videoObj = {
      id: vid,
      title: String(it.title || vid),
      duration: dur,
      duration_string: formatDuration(dur) || it.duration_string || '',
      upload_date: String(it.upload_date || ''),
      upload_date_iso: String(it.upload_date_iso || ''),
      channel: String(it.channel || ''),
      channel_id: String(it.channel_id || ''),
      url: String(it.url || `https://www.youtube.com/watch?v=${vid}`),
      dia,
      horarios,
      kids: !!it.kids,
      musica: !!it.musica,
      playlist: it.playlist === 'yes' ? 'yes' : 'no',
      show_name: String(it.show_name || '').trim(),
      tipo: normTipo(it.tipo) || normTipo((listaData.showTypes || {})[String(it.show_name || '').trim()]),
      tv90_channel: canal,
      tv90_channel_number: targetCh.numero ?? null
    };
    if (it.sourceId) videoObj.sourceId = String(it.sourceId).trim();
    targetCh.videos.push(videoObj);
    keySet.add(dupKey);
    added.push({ id: vid, canal, title: videoObj.title });
  }
  if (added.length) salvarLista();
  return { added, skipped };
}

const fontesMgr = createFontesManager({
  dataDir: path.dirname(LIST_FILE),
  getListaData: () => listaData,
  addVideosToLista,
  runYtDlp,
  runYtDlpMeta,
  formatDuration,
  log
});

// ---------------------------------------------------------------- salas
// sala = { t, k, code, ip, criada, uso, st, tv: ws|null, cels: Set<ws> }
const salas = new Map();   // t -> sala
const codigos = new Map(); // code -> t

const rnd = (n) => crypto.randomBytes(n).toString('hex');

function novoCodigo() {
  for (let i = 0; i < 200; i++) {
    const c = String(crypto.randomInt(1000, 10000));
    if (!codigos.has(c)) return c;
  }
  return String(crypto.randomInt(100000, 1000000));
}

function apaga(s) {
  salas.delete(s.t);
  if (codigos.get(s.code) === s.t) codigos.delete(s.code);
  for (const c of s.cels) { try { c.close(4410, 'sala encerrada'); } catch (e) {} }
  if (s.tv) { try { s.tv.close(4410, 'sala encerrada'); } catch (e) {} }
}

let salvarT = null;
function salvar() {
  clearTimeout(salvarT);
  salvarT = setTimeout(() => {
    const out = [...salas.values()].map(s => ({ t: s.t, k: s.k, code: s.code, ip: s.ip, criada: s.criada, uso: s.uso }));
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(out));
      fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
    } catch (e) { log('erro ao salvar salas:', e.message); }
  }, 500);
}

function carregar() {
  if (!fs.existsSync(DATA_FILE)) return;
  try {
    const arr = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const agora = Date.now();
    for (const o of arr) {
      if (!o.t || !o.k || !o.code || agora - (o.uso || 0) > ROOM_TTL || codigos.has(o.code)) continue;
      salas.set(o.t, { ...o, st: null, tv: null, cels: new Set() });
      codigos.set(o.code, o.t);
    }
    log(`salas carregadas: ${salas.size}`);
  } catch (e) {
    preserveCorruptFile(DATA_FILE, e, log);
  }
}

// ---------------------------------------------------------------- catalogo / lista
const CANAIS_PADRAO = [
  { canal: 'CULTURA', numero: 2 },
  { canal: 'SBT', numero: 4 },
  { canal: 'GLOBO', numero: 5 },
  { canal: 'RECORD', numero: 7 },
  { canal: 'MANCHETE', numero: 9 },
  { canal: 'BAND', numero: 13 },
  { canal: 'MTV', numero: 32 },
  { canal: 'Comercial', numero: null },
  { canal: 'UNKNOWN', numero: null },
];
const CANAL_NUM_MAP = new Map(CANAIS_PADRAO.map(c => [c.canal, c.numero]));
const TIPOS_MIDIA = new Set(['desenho', 'serie', 'filme', 'novela', 'jornal', 'variedades', 'musical', 'esporte', 'comercial', 'vinheta']);
const normTipo = (val) => {
  const t = String(val || '').trim().toLowerCase();
  return TIPOS_MIDIA.has(t) ? t : '';
};

let listaData = { channels: [], source: 'TV90 List Manager', total_videos: 0, unique_video_ids: 0 };
let listaJsBuf = Buffer.alloc(0);
let listaJsGzipBuf = Buffer.alloc(0);
let listaEtag = '"0"';

function acceptsGzip(req) {
  return /\bgzip\b/i.test(String((req && req.headers && req.headers['accept-encoding']) || ''));
}

function formatDuration(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  if (!n) return '';
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = n % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function rebuildListaCache() {
  if (!listaData.showTypes || typeof listaData.showTypes !== 'object') listaData.showTypes = {};
  if (Array.isArray(listaData.channels)) {
    for (const ch of listaData.channels) {
      if (ch && ch.ativo === undefined) ch.ativo = true;
    }
    listaData.channels.sort((a, b) => {
      const na = a && a.numero !== null && a.numero !== undefined && a.numero !== '' ? Number(a.numero) : 999999;
      const nb = b && b.numero !== null && b.numero !== undefined && b.numero !== '' ? Number(b.numero) : 999999;
      if (na !== nb) return na - nb;
      return String((a && a.canal) || '').localeCompare(String((b && b.canal) || ''));
    });
  }
  let total = 0;
  const uniq = new Set();
  for (const ch of (listaData.channels || [])) {
    const vs = Array.isArray(ch.videos) ? ch.videos : [];
    total += vs.length;
    for (const v of vs) if (v && v.id) uniq.add(v.id);
  }
  listaData.total_videos = total;
  listaData.unique_video_ids = uniq.size;
  const js = '/* Generated by TV90 List Manager */\n(function (root) {\n  "use strict";\n  var data = '
    + JSON.stringify(listaData)
    + ';\n  root.TV90_LIBRARY_JSON = data;\n  if (typeof module !== "undefined" && module.exports) module.exports = data;\n})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));\n';
  listaJsBuf = Buffer.from(js, 'utf8');
  listaJsGzipBuf = zlib.gzipSync(listaJsBuf);
  listaEtag = `"${crypto.createHash('md5').update(listaJsBuf).digest('hex').slice(0, 16)}"`;
}

function salvarLista(silent = false) {
  rebuildListaCache();
  try {
    fs.mkdirSync(path.dirname(LIST_FILE), { recursive: true });
    fs.writeFileSync(LIST_FILE + '.tmp', JSON.stringify(listaData));
    fs.renameSync(LIST_FILE + '.tmp', LIST_FILE);
  } catch (e) {
    log('erro ao salvar lista:', e.message);
    if (!silent) {
      const err = new Error(`Falha ao gravar lista em disco: ${e.message}`);
      err.isDiskError = true;
      throw err;
    }
  }
}

function carregarLista() {
  if (fs.existsSync(LIST_FILE)) {
    try {
      listaData = JSON.parse(fs.readFileSync(LIST_FILE, 'utf8'));
      rebuildListaCache();
      log(`lista carregada de ${LIST_FILE}: ${listaData.total_videos} vídeos`);
      return;
    } catch (e) {
      log('erro ao ler LIST_FILE, preservando arquivo e tentando seed:', e.message);
      preserveCorruptFile(LIST_FILE, e, log);
    }
  }
  const seedFile = path.join(SITE_DIR, 'tv90_lista_completa.json');
  try {
    listaData = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
    salvarLista(true);
    log(`lista inicializada do seed: ${listaData.total_videos} vídeos`);
  } catch (e) {
    log('aviso: seed de lista não encontrado:', e.message);
    rebuildListaCache();
  }
}

function gerarTsv(lista) {
  const cols = ['id', 'title', 'duration', 'duration_string', 'upload_date', 'upload_date_iso',
    'channel', 'channel_id', 'tv90_channel', 'url', 'dia', 'horarios', 'kids', 'musica', 'playlist', 'show_name', 'tipo'];
  const escTsv = (val) => String(val === undefined || val === null ? '' : val).replace(/[\t\r\n]+/g, ' ');
  const lines = [cols.join('\t')];
  for (const ch of (lista.channels || [])) {
    const chLabel = ch.numero !== null && ch.numero !== undefined ? `${ch.canal}|${ch.numero}` : ch.canal;
    for (const v of (ch.videos || [])) {
      const row = [
        v.id || '', v.title || '', v.duration ?? '', v.duration_string || '',
        v.upload_date || '', v.upload_date_iso || '', v.channel || '', v.channel_id || '',
        chLabel, v.url || (v.id ? `https://www.youtube.com/watch?v=${v.id}` : ''),
        v.dia || 'TODOS', JSON.stringify(Array.isArray(v.horarios) ? v.horarios : ['MANHA', 'TARDE', 'NOITE']),
        v.kids ? 'true' : 'false', v.musica ? 'true' : 'false',
        v.playlist || '', v.show_name || '', v.tipo || ''
      ].map(escTsv);
      lines.push(row.join('\t'));
    }
  }
  return lines.join('\n') + '\n';
}

function parseImportUrls(input) {
  const rawList = Array.isArray(input) ? input : String(input || '').split(/[\r\n\s,]+/);
  const seen = new Set();
  const out = [];
  for (const raw of rawList) {
    const s = String(raw || '').trim();
    if (!s) continue;
    let u = s;
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) u = `https://www.youtube.com/watch?v=${s}`;
    else if (!/^https?:\/\//i.test(s)) continue;
    if (!seen.has(u)) { seen.add(u); out.push(u); }
  }
  return out;
}

function extractYouTubeVideoId(raw) {
  const s = String(raw || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (/youtu\.be$/i.test(u.hostname)) {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(seg)) return seg;
    }
  } catch (e) {}
  return '';
}

async function fetchYouTubeOEmbed(vid) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'pt-BR,pt;q=0.9' }
    });
    if (!r.ok) return null;
    const j = await r.json();
    return {
      title: String(j.title || '').trim(),
      channel: String(j.author_name || '').trim()
    };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function fetchYouTubeFast(vid) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&hl=pt-BR`, {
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
    clearTimeout(t);
  }
}

function runYtDlp(url, maxItems = 0) {
  return new Promise((resolve, reject) => {
    const args = [
      '--flat-playlist', '--dump-json', '--no-warnings', '--ignore-errors',
      '--extractor-args', 'youtube:lang=pt',
      '--add-header', 'Accept-Language:pt-BR,pt;q=0.9'
    ];
    if (maxItems > 0) args.push('--playlist-end', String(maxItems));
    args.push('--', url);
    const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (e) {}
      reject(new Error('timeout yt-dlp (120s)'));
    }, 120000);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const entries = [];
      for (const line of stdout.split(/\r?\n/)) {
        const t = line.trim();
        if (!t) continue;
        try { entries.push(JSON.parse(t)); } catch (e) {}
      }
      if (!entries.length && code !== 0) {
        return reject(new Error((stderr || `yt-dlp saiu com código ${code}`).trim().slice(0, 200)));
      }
      resolve(entries);
    });
  });
}

function runYtDlpMeta(url) {
  return new Promise((resolve, reject) => {
    const args = [
      '--flat-playlist', '--playlist-items', '1', '--dump-single-json', '--no-warnings', '--ignore-errors',
      '--extractor-args', 'youtube:lang=pt',
      '--add-header', 'Accept-Language:pt-BR,pt;q=0.9',
      '--', url
    ];
    const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (e) {}
      reject(new Error('timeout yt-dlp meta (30s)'));
    }, 30000);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const raw = stdout.trim();
      if (!raw) return reject(new Error((stderr || `yt-dlp meta saiu com código ${code}`).trim().slice(0, 200)));
      try {
        const j = JSON.parse(raw);
        const sourceType = /[?&]list=/i.test(url) ? 'playlist' : (/\/show\b/i.test(url) ? 'show' : 'canal');
        let playlistTitle = String(j.title || j.playlist_title || '').trim();
        if (sourceType === 'canal' && j.channel) playlistTitle = String(j.channel).trim();
        if (playlistTitle.toLowerCase() === 'show') playlistTitle = '';
        const rawCount = Number(j.playlist_count || j.n_entries || 0);
        const playlistCount = (sourceType === 'playlist' && rawCount > 0) ? rawCount : null;
        resolve({
          playlistTitle,
          playlistCount,
          sourceType
        });
      } catch (e) {
        reject(new Error('JSON inválido do yt-dlp meta'));
      }
    });
  });
}

function criaSala(ip) {
  // Uma TV que recarrega a página pede uma sala nova. Se o mesmo aparelho (IP)
  // já tem uma sala sem TV conectada, devolve a mesma: o código não muda e os
  // celulares pareados continuam funcionando.
  let reaproveita = null;
  for (const s of salas.values()) {
    if (s.ip === ip && !s.tv && (!reaproveita || s.uso > reaproveita.uso)) reaproveita = s;
  }
  if (reaproveita) {
    reaproveita.uso = Date.now();
    salvar();
    return reaproveita;
  }
  const s = { t: rnd(12), k: rnd(12), code: novoCodigo(), ip, criada: Date.now(), uso: Date.now(), st: null, tv: null, cels: new Set() };
  salas.set(s.t, s);
  codigos.set(s.code, s.t);
  salvar();
  return s;
}

setInterval(() => {
  const agora = Date.now();
  for (const s of salas.values()) {
    if (!s.tv && s.cels.size === 0 && agora - s.uso > ROOM_TTL) apaga(s);
  }
  salvar();
}, 3600 * 1000).unref();

const envia = (ws, obj) => {
  if (ws && ws.readyState === 1) { try { ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch (e) {} }
};
const paraCels = (s, obj) => { const j = JSON.stringify(obj); for (const c of s.cels) envia(c, j); };
const contaParaTv = (s, extra) => envia(s.tv, Object.assign({ n: s.cels.size }, extra || {}));

// ---------------------------------------------------------------- HTTP
function ipDe(req) {
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

function json(res, code, obj, req) {
  const b = Buffer.from(JSON.stringify(obj), 'utf8');
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (req && b.length > 16384 && acceptsGzip(req)) {
    const gz = zlib.gzipSync(b);
    h['Content-Encoding'] = 'gzip';
    h['Vary'] = 'Accept-Encoding';
    h['Content-Length'] = gz.length;
    res.writeHead(code, h);
    return res.end(gz);
  }
  h['Content-Length'] = b.length;
  res.writeHead(code, h);
  res.end(b);
}

function lerCorpo(req, max = 64 * 1024) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (d) => { b += d; if (b.length > max) { req.destroy(); resolve(null); } });
    req.on('end', () => resolve(b));
    req.on('error', () => resolve(null));
  });
}

function arquivo(res, req, file, extraHeaders) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return naoAchou(res);
    const tipo = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const h = Object.assign({ 'Content-Type': tipo, 'ETag': etag, 'Cache-Control': 'no-cache' }, extraHeaders || {});
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    h['Content-Length'] = st.size;
    res.writeHead(200, h);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function naoAchou(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 - não encontrado');
}

// index.html do repositório + o script extra do modo TV (QR na tela, estado estendido)
let indexCache = { mtime: 0, buf: null };
function index(res, req) {
  const file = path.join(SITE_DIR, 'index.html');
  fs.stat(file, (err, st) => {
    if (err) return naoAchou(res);
    if (st.mtimeMs !== indexCache.mtime) {
      const html = fs.readFileSync(file, 'utf8');
      const tag = '<script src="/cast/tv-extra.js?v=' + Math.floor(Date.now() / 1000) + '"></script>\n';
      const i = html.lastIndexOf('</body>');
      indexCache = { mtime: st.mtimeMs, buf: Buffer.from(i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html + tag) };
    }
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', 'Content-Length': indexCache.buf.length });
    res.end(req.method === 'HEAD' ? undefined : indexCache.buf);
  });
}

function seguro(base, rel) {
  const p = path.resolve(base, '.' + path.sep + rel);
  if (p !== base && !p.startsWith(base + path.sep)) return null;
  if (rel.split('/').some(seg => seg.startsWith('.'))) return null; // .git, .env...
  return p;
}

async function rota(req, res) {
  const u = new URL(req.url, 'http://x');
  let p;
  try { p = decodeURIComponent(u.pathname); } catch (e) { return naoAchou(res); }

  // ---- API da lista / gerenciador
  if (p === '/tv90_lista_completa.js') {
    const useGz = acceptsGzip(req);
    const bodyBuf = useGz ? listaJsGzipBuf : listaJsBuf;
    const h = { 'Content-Type': MIME['.js'], 'ETag': listaEtag, 'Cache-Control': 'no-cache', 'Vary': 'Accept-Encoding' };
    if (useGz) h['Content-Encoding'] = 'gzip';
    if (req.headers['if-none-match'] === listaEtag) { res.writeHead(304, h); return res.end(); }
    h['Content-Length'] = bodyBuf.length;
    res.writeHead(200, h);
    return res.end(req.method === 'HEAD' ? undefined : bodyBuf);
  }
  if (p === '/lista' || p === '/lista/') return arquivo(res, req, path.join(SITE_DIR, 'lista', 'index.html'));
  if (p.startsWith('/api/fontes') || p.startsWith('/api/review') || p.startsWith('/api/search') || p === '/api/lista/dead-check' || p === '/api/lista/dead-report') {
    return fontesMgr.handleApi(req, res, p, u, { json, lerCorpo });
  }
  if (p === '/api/config') {
    if (req.method === 'GET') {
      return json(res, 200, { ok: true, config: appConfig }, req);
    }
    if (req.method === 'PATCH' || req.method === 'PUT') {
      const corpo = await lerCorpo(req, 64 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}'); } catch (e) { return json(res, 400, { ok: false, error: 'JSON inválido' }, req); }
      const merged = {
        comerciais: {
          ...appConfig.comerciais,
          ...(d.comerciais || {}),
          entreProgramas: { ...appConfig.comerciais.entreProgramas, ...((d.comerciais && d.comerciais.entreProgramas) || {}) },
          meioPrograma: { ...appConfig.comerciais.meioPrograma, ...((d.comerciais && d.comerciais.meioPrograma) || {}) }
        },
        geral: {
          ...appConfig.geral,
          ...(d.geral || {})
        }
      };
      try {
        appConfig = saveConfig(merged);
        return json(res, 200, { ok: true, config: appConfig }, req);
      } catch (e) {
        return json(res, 500, { ok: false, error: 'Erro ao salvar configuração' }, req);
      }
    }
  }
  if (p === '/api/canais' || p.startsWith('/api/canais/')) {
    if (p === '/api/canais' && req.method === 'GET') {
      const channels = (listaData.channels || []).map(ch => ({
        canal: ch.canal,
        numero: ch.numero ?? null,
        ativo: ch.ativo !== false,
        agregadorTipo: String(ch.agregadorTipo || '').trim().toLowerCase(),
        count: Array.isArray(ch.videos) ? ch.videos.length : 0
      }));
      return json(res, 200, { ok: true, channels }, req);
    }
    if (p === '/api/canais' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 64 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const nome = String(d.canal || '').trim();
      if (!nome) return json(res, 400, { ok: false, erro: 'Nome do canal é obrigatório' });
      if ((listaData.channels || []).some(c => c.canal.toLowerCase() === nome.toLowerCase())) {
        return json(res, 409, { ok: false, erro: 'Já existe um canal com esse nome' });
      }
      const num = (d.numero === '' || d.numero === null || d.numero === undefined) ? null : Number(d.numero);
      if (num !== null && !Number.isFinite(num)) return json(res, 400, { ok: false, erro: 'Número inválido' });
      const agregadorTipo = String(d.agregadorTipo || '').trim().toLowerCase();
      const ch = { canal: nome, numero: num, ativo: d.ativo !== false, agregadorTipo, videos: [] };
      listaData.channels.push(ch);
      salvarLista();
      return json(res, 200, { ok: true, channel: { canal: ch.canal, numero: ch.numero, ativo: ch.ativo, agregadorTipo: ch.agregadorTipo, count: 0 } });
    }
    if (p.startsWith('/api/canais/')) {
      const targetName = p.slice('/api/canais/'.length);
      const idx = (listaData.channels || []).findIndex(c => c.canal === targetName);
      if (idx < 0) return json(res, 404, { ok: false, erro: 'Canal não encontrado' });
      const ch = listaData.channels[idx];
      if (req.method === 'PATCH') {
        const corpo = await lerCorpo(req, 64 * 1024);
        let d = {};
        try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
        if (d.canal !== undefined) {
          const novoNome = String(d.canal || '').trim();
          if (!novoNome) return json(res, 400, { ok: false, erro: 'Nome do canal não pode ser vazio' });
          if (novoNome !== ch.canal && listaData.channels.some((c, i) => i !== idx && c.canal.toLowerCase() === novoNome.toLowerCase())) {
            return json(res, 409, { ok: false, erro: 'Já existe um canal com esse nome' });
          }
          ch.canal = novoNome;
          for (const v of (ch.videos || [])) if (v) v.tv90_channel = novoNome;
        }
        if (d.numero !== undefined) {
          const num = (d.numero === '' || d.numero === null) ? null : Number(d.numero);
          if (num !== null && !Number.isFinite(num)) return json(res, 400, { ok: false, erro: 'Número inválido' });
          ch.numero = num;
          for (const v of (ch.videos || [])) if (v) v.tv90_channel_number = num;
        }
        if (d.ativo !== undefined) ch.ativo = !!d.ativo;
        if (d.agregadorTipo !== undefined) {
          ch.agregadorTipo = String(d.agregadorTipo || '').trim().toLowerCase();
          delete ch.agregadorFilmes;
        }
        salvarLista();
        return json(res, 200, { ok: true, channel: { canal: ch.canal, numero: ch.numero ?? null, ativo: ch.ativo !== false, agregadorTipo: String(ch.agregadorTipo || ''), count: (ch.videos || []).length } });
      }
      if (req.method === 'DELETE') {
        const force = u.searchParams.get('force') === '1';
        const vs = Array.isArray(ch.videos) ? ch.videos : [];
        if (vs.length > 0 && !force) {
          return json(res, 400, { ok: false, erro: `Canal possui ${vs.length} vídeo(s). Mova-os ou use force=1.` });
        }
        if (vs.length > 0 && force && ch.canal !== 'UNKNOWN') {
          let unk = listaData.channels.find(c => c.canal === 'UNKNOWN');
          if (!unk) { unk = { canal: 'UNKNOWN', numero: null, ativo: true, videos: [] }; listaData.channels.push(unk); }
          const seen = new Set((unk.videos || []).map(v => v.id));
          for (const v of vs) {
            if (!v || seen.has(v.id)) continue;
            v.tv90_channel = 'UNKNOWN';
            v.tv90_channel_number = null;
            unk.videos.push(v);
            seen.add(v.id);
          }
        }
        const delIdx = listaData.channels.indexOf(ch);
        if (delIdx >= 0) listaData.channels.splice(delIdx, 1);
        createFileSnapshot(LIST_FILE, force ? 'delete-canal-force' : 'delete-canal', log);
        salvarLista();
        fontesMgr.pruneDeadIds();
        return json(res, 200, { ok: true });
      }
    }
    return json(res, 404, { ok: false, erro: 'rota de canal não encontrada' });
  }
  if (p.startsWith('/api/lista')) {
    if (p === '/api/lista' && req.method === 'GET') {
      const items = [];
      const showTypes = (listaData.showTypes && typeof listaData.showTypes === 'object') ? listaData.showTypes : {};
      const chMap = new Map();
      for (const c of CANAIS_PADRAO) chMap.set(c.canal, { canal: c.canal, numero: c.numero, ativo: true, count: 0 });
      for (const ch of (listaData.channels || [])) {
        const vs = Array.isArray(ch.videos) ? ch.videos : [];
        chMap.set(ch.canal, {
          canal: ch.canal,
          numero: ch.numero ?? null,
          ativo: ch.ativo !== false,
          count: (chMap.has(ch.canal) ? chMap.get(ch.canal).count : 0) + vs.length
        });
        for (let idx = 0; idx < vs.length; idx++) {
          const v = vs[idx];
          if (!v || !v.id) continue;
          const showName = v.show_name || '';
          const manualTipo = normTipo(v.tipo);
          const inheritedTipo = normTipo(showTypes[showName]);
          items.push({
            key: `${ch.canal}::${v.id}::${idx}`,
            id: v.id,
            canal: ch.canal,
            numero: ch.numero ?? null,
            title: v.title || '',
            duration: Number(v.duration) || 0,
            duration_string: formatDuration(v.duration) || v.duration_string || '',
            upload_date_iso: v.upload_date_iso || '',
            channel: v.channel || '',
            channel_id: v.channel_id || '',
            url: v.url || `https://www.youtube.com/watch?v=${v.id}`,
            dia: v.dia || 'TODOS',
            horarios: Array.isArray(v.horarios) ? v.horarios : ['MANHA', 'TARDE', 'NOITE'],
            kids: !!v.kids,
            musica: !!v.musica,
            show_name: showName,
            tipo: manualTipo,
            effectiveTipo: manualTipo || inheritedTipo,
            tipoInherited: !manualTipo && !!inheritedTipo,
            playlist: v.playlist || '',
            sourceId: v.sourceId || ''
          });
        }
      }
      return json(res, 200, {
        total: listaData.total_videos,
        unique: listaData.unique_video_ids,
        showTypes,
        channels: [...chMap.values()],
        items
      }, req);
    }
    if (p === '/api/lista/show-types' && req.method === 'PATCH') {
      const corpo = await lerCorpo(req, 512 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      if (!listaData.showTypes || typeof listaData.showTypes !== 'object') listaData.showTypes = {};
      const updates = new Map();
      if (d.map && typeof d.map === 'object') {
        for (const [k, val] of Object.entries(d.map)) {
          const sn = String(k || '').trim();
          if (!sn) continue;
          const nt = normTipo(val);
          if (nt) listaData.showTypes[sn] = nt;
          else delete listaData.showTypes[sn];
          updates.set(sn, nt);
        }
      } else if (d.show_name !== undefined) {
        const sn = String(d.show_name || '').trim();
        if (!sn) return json(res, 400, { ok: false, erro: 'Nome do programa é obrigatório' });
        const nt = normTipo(d.tipo);
        if (nt) listaData.showTypes[sn] = nt;
        else delete listaData.showTypes[sn];
        updates.set(sn, nt);
      }
      if (updates.size) {
        for (const ch of (listaData.channels || [])) {
          for (const v of (ch.videos || [])) {
            if (!v) continue;
            const sn = String(v.show_name || '').trim();
            if (!updates.has(sn)) continue;
            const nt = updates.get(sn);
            if (nt) v.tipo = nt;
            else delete v.tipo;
          }
        }
      }
      salvarLista();
      return json(res, 200, { ok: true, showTypes: listaData.showTypes });
    }
    if (p === '/api/lista/export' && req.method === 'GET') {
      const fmt = String(u.searchParams.get('fmt') || 'json').toLowerCase();
      if (fmt === 'tsv') {
        const buf = Buffer.from(gerarTsv(listaData), 'utf8');
        res.writeHead(200, {
          'Content-Type': MIME['.tsv'],
          'Content-Disposition': 'attachment; filename="tv90_lista_completa.tsv"',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length
        });
        return res.end(buf);
      }
      if (fmt === 'fontes') {
        const buf = Buffer.from(JSON.stringify(fontesMgr.getSnapshot().fontes, null, 2), 'utf8');
        res.writeHead(200, {
          'Content-Type': MIME['.json'],
          'Content-Disposition': 'attachment; filename="tv90_fontes.json"',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length
        });
        return res.end(buf);
      }
      if (fmt === 'backup') {
        const snap = fontesMgr.getSnapshot();
        const backupObj = {
          type: 'tv90-backup',
          version: 1,
          exportedAt: new Date().toISOString(),
          lista: listaData,
          fontes: snap.fontes,
          review: snap.review,
          ignored: snap.ignored
        };
        const buf = Buffer.from(JSON.stringify(backupObj, null, 2), 'utf8');
        res.writeHead(200, {
          'Content-Type': MIME['.json'],
          'Content-Disposition': 'attachment; filename="tv90_backup_completo.json"',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length
        });
        return res.end(buf);
      }
      const buf = Buffer.from(JSON.stringify(listaData, null, 2), 'utf8');
      res.writeHead(200, {
        'Content-Type': MIME['.json'],
        'Content-Disposition': 'attachment; filename="tv90_lista_completa.json"',
        'Cache-Control': 'no-store',
        'Content-Length': buf.length
      });
      return res.end(buf);
    }
    if (p === '/api/lista/import-file' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const fmt = String(d.format || 'json').toLowerCase();
      const validMode = (m) => (m === 'replace' || m === 'update' ? m : 'merge');
      const mode = validMode(d.mode);
      const content = String(d.content || '');
      const parts = d.parts && typeof d.parts === 'object' ? d.parts : { lista: true, fontes: true, review: true, ignored: true };
      const partModes = d.partModes && typeof d.partModes === 'object' ? d.partModes : {};
      const modeFor = (k) => (partModes[k] ? validMode(partModes[k]) : mode);
      if (!content.trim()) return json(res, 400, { ok: false, erro: 'Arquivo vazio' });

      const applyListaChannels = (importedChannels, listMode = mode) => {
        if (listMode === 'replace') {
          createFileSnapshot(LIST_FILE, 'replace-lista', log);
          listaData.channels = importedChannels.map(c => ({
            canal: String(c.canal || 'UNKNOWN'),
            numero: c.numero ?? (CANAL_NUM_MAP.has(c.canal) ? CANAL_NUM_MAP.get(c.canal) : null),
            videos: Array.isArray(c.videos) ? c.videos : []
          }));
          salvarLista();
          return { added: listaData.total_videos, updated: 0, skipped: 0, total: listaData.total_videos };
        }
        const chByName = new Map((listaData.channels || []).map(c => [c.canal, c]));
        const mapByCh = new Map();
        for (const ch of (listaData.channels || [])) {
          const m = new Map();
          for (const v of (ch.videos || [])) {
            if (v && v.id) m.set(videoDupKey(v.id, ch.canal, v.dia, v.horarios), v);
          }
          mapByCh.set(ch.canal, m);
        }
        let added = 0, updated = 0, skipped = 0;
        for (const c of importedChannels) {
          const canal = String(c.canal || 'UNKNOWN');
          const numero = c.numero ?? (CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null);
          let target = chByName.get(canal);
          if (!target) {
            target = { canal, numero, videos: [] };
            listaData.channels.push(target);
            chByName.set(canal, target);
            mapByCh.set(canal, new Map());
          }
          const keyMap = mapByCh.get(canal);
          for (const v of (Array.isArray(c.videos) ? c.videos : [])) {
            if (!v || !v.id) continue;
            const k = videoDupKey(v.id, canal, v.dia, v.horarios);
            const existing = keyMap.get(k);
            if (existing) {
              if (listMode === 'update') {
                Object.assign(existing, v, { tv90_channel: canal, tv90_channel_number: target.numero ?? null });
                updated++;
              } else {
                skipped++;
              }
              continue;
            }
            const cleanV = { ...v, tv90_channel: canal, tv90_channel_number: target.numero ?? null };
            target.videos.push(cleanV);
            keyMap.set(k, cleanV);
            added++;
          }
        }
        if (added || updated) salvarLista();
        return { added, updated, skipped, total: listaData.total_videos };
      };

      if (fmt === 'tsv') {
        try {
          const parseDurSec = (raw) => {
            const s = String(raw || '').trim();
            if (!s) return 0;
            if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)) || 0;
            const parts = s.split(':').map(Number);
            if (parts.some(n => isNaN(n) || n < 0)) return 0;
            if (parts.length === 2) return parts[0] * 60 + parts[1];
            if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
            return 0;
          };
          const mapSortToTipo = (raw) => {
            const t = String(raw || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
            if (!t) return '';
            if (t.includes('DESENHO') || t.includes('ANIMACAO')) return 'desenho';
            if (t.includes('SERIE') || t.includes('SITCOM')) return 'serie';
            if (t.includes('FILME') || t.includes('CINEMA')) return 'filme';
            if (t.includes('NOVELA')) return 'novela';
            if (t.includes('JORNAL') || t.includes('NOTICIA') || t.includes('TELEJORNAL')) return 'jornal';
            if (t.includes('AUDITORIO') || t.includes('VARIEDADE') || t.includes('TALK') || t.includes('ENTREVISTA') || t.includes('HUMOR') || t.includes('GAME')) return 'variedades';
            if (t.includes('MUSIC') || t.includes('CLIPE') || t.includes('SHOW')) return 'musical';
            if (t.includes('ESPORT') || t.includes('FUTEBOL')) return 'esporte';
            if (t.includes('COMERCIAL') || t.includes('PROPAGANDA') || t.includes('INTERVALO')) return 'comercial';
            if (t.includes('VINHETA') || t.includes('CHAMADA')) return 'vinheta';
            return '';
          };
          const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);
          if (lines.length < 2) throw new Error('TSV sem linhas de dados');
          const header = lines[0].split('\t').map(h => h.trim());
          const idxOf = (name) => header.indexOf(name);
          if (idxOf('id') < 0) throw new Error('Coluna "id" não encontrada no TSV');
          const chMap = new Map();
          const legacyCanalMap = { 'TV Globo': 'GLOBO', 'TV Cultura': 'CULTURA', 'TV Record': 'RECORD', 'TV Manchete': 'MANCHETE', 'TV Bandeirantes': 'BAND' };
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split('\t');
            const get = (colName) => { const idx = idxOf(colName); return idx >= 0 && idx < cols.length ? cols[idx].trim() : ''; };
            const vid = get('id');
            if (!vid) continue;
            const rawCh = get('tv90_channel');
            const chParts = rawCh ? rawCh.split('|') : [];
            const rawName = (chParts[0] || '').trim();
            const canal = legacyCanalMap[rawName] || rawName || 'UNKNOWN';
            const numRaw = chParts.length > 1 ? chParts[1].trim() : get('tv90_channel_number');
            const numero = numRaw !== '' && !isNaN(Number(numRaw)) ? Number(numRaw) : (CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null);
            let hrs = ['MANHA', 'TARDE', 'NOITE'];
            const hrsRaw = get('horarios') || get('schedule');
            if (hrsRaw) {
              try {
                const arr = JSON.parse(hrsRaw);
                if (Array.isArray(arr) && arr.length) hrs = arr.map(s => String(s).trim().toUpperCase()).filter(Boolean);
              } catch (e) {
                const tokens = hrsRaw.split(/[,|;\s]+/).map(s => s.trim().toUpperCase()).filter(s => ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'].includes(s));
                if (tokens.length) hrs = [...new Set(tokens)];
              }
            }
            const durRaw = get('duration');
            const dur = parseDurSec(durRaw);
            const durStr = formatDuration(dur) || get('duration_string') || (durRaw && durRaw.includes(':') ? durRaw : '');
            const rawUd = get('upload_date');
            let ud = rawUd;
            let udIso = get('upload_date_iso');
            if (!udIso && /^\d{4}-\d{2}-\d{2}$/.test(rawUd)) {
              udIso = rawUd;
              ud = rawUd.replace(/-/g, '');
            }
            const tipo = get('tipo').toLowerCase() || mapSortToTipo(get('sort_of_program'));
            const vObj = {
              id: vid, title: get('title') || vid, duration: dur,
              duration_string: durStr,
              upload_date: ud, upload_date_iso: udIso,
              channel: get('channel') || get('channel_name'), channel_id: get('channel_id'),
              url: get('url') || `https://www.youtube.com/watch?v=${vid}`,
              dia: get('dia') || get('day') || 'TODOS', horarios: hrs,
              kids: get('kids').toLowerCase() === 'true',
              musica: get('musica').toLowerCase() === 'true',
              playlist: get('playlist') || 'no', show_name: get('show_name'),
              tv90_channel: canal, tv90_channel_number: numero
            };
            if (tipo) vObj.tipo = tipo;
            if (!chMap.has(canal)) chMap.set(canal, { canal, numero, videos: [] });
            chMap.get(canal).videos.push(vObj);
          }
          const resLista = applyListaChannels([...chMap.values()]);
          return json(res, 200, { ok: true, detected: 'lista', ...resLista });
        } catch (err) {
          return json(res, 400, { ok: false, erro: err.message || 'Erro ao ler TSV' });
        }
      }

      let parsed;
      try { parsed = JSON.parse(content); } catch (err) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }

      if (parsed && parsed.type === 'tv90-backup') {
        const summary = {};
        if (parts.lista !== false && parsed.lista && Array.isArray(parsed.lista.channels)) {
          summary.lista = applyListaChannels(parsed.lista.channels, modeFor('lista'));
        }
        if (parts.fontes !== false && parsed.fontes) {
          summary.fontes = fontesMgr.importFontes(parsed.fontes, modeFor('fontes'));
        }
        const ri = fontesMgr.importReviewAndIgnored({
          review: parts.review !== false ? parsed.review : null,
          ignored: parts.ignored !== false ? parsed.ignored : null
        }, { review: modeFor('review'), ignored: modeFor('ignored') });
        summary.reviewAdded = ri.reviewAdded;
        summary.ignoredAdded = ri.ignoredAdded;
        return json(res, 200, { ok: true, detected: 'backup', summary });
      }

      if (parsed && Array.isArray(parsed.sources)) {
        const summary = fontesMgr.importFontes(parsed, mode);
        return json(res, 200, { ok: true, detected: 'fontes', summary });
      }

      if (parsed && Array.isArray(parsed.channels)) {
        const resLista = applyListaChannels(parsed.channels);
        return json(res, 200, { ok: true, detected: 'lista', ...resLista });
      }

      return json(res, 400, { ok: false, erro: 'Formato JSON não reconhecido' });
    }
    if (p === '/api/lista/probe' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const urls = parseImportUrls(d.urls);
      if (!urls.length) return json(res, 400, { ok: false, erro: 'Nenhuma URL ou ID válido informado' });

      const existingMap = new Map();
      for (const ch of (listaData.channels || [])) {
        for (const v of (ch.videos || [])) {
          if (!v || !v.id) continue;
          if (!existingMap.has(v.id)) existingMap.set(v.id, new Set());
          existingMap.get(v.id).add(ch.canal);
        }
      }

      const entries = [];
      const errors = [];
      const seenProbe = new Set();

      const probeSingle = async (url) => {
        const singleVid = !/[?&]list=/.test(url) ? extractYouTubeVideoId(url) : '';
        if (singleVid) {
          const fast = await fetchYouTubeFast(singleVid);
          if (fast && !seenProbe.has(singleVid)) {
            seenProbe.add(singleVid);
            entries.push({
              ...fast,
              url: `https://www.youtube.com/watch?v=${singleVid}`,
              playlist: 'no',
              existingChannels: existingMap.has(singleVid) ? [...existingMap.get(singleVid)] : []
            });
            return;
          }
        }
        try {
          const list = await runYtDlp(url);
          if (!list.length) { errors.push({ url, erro: 'Nenhum vídeo encontrado' }); return; }
          const isPlaylist = list.length > 1 || /[?&]list=/.test(url);
          for (const e of list) {
            const vid = String(e.id || '').trim();
            if (!/^[A-Za-z0-9_-]{11}$/.test(vid) || seenProbe.has(vid)) continue;
            seenProbe.add(vid);
            const ud = String(e.upload_date || '');
            const udIso = /^\d{8}$/.test(ud) ? `${ud.slice(0, 4)}-${ud.slice(4, 6)}-${ud.slice(6, 8)}` : '';
            const dur = Number(e.duration) || 0;
            let plId = String(e.playlist_id || '').trim();
            if (!plId && isPlaylist) {
              try { plId = new URL(url).searchParams.get('list') || ''; } catch (err) {}
            }
            entries.push({
              id: vid,
              title: String(e.title || vid),
              duration: dur,
              duration_string: formatDuration(dur) || e.duration_string || '',
              upload_date: ud,
              upload_date_iso: udIso,
              channel: String(e.channel || e.uploader || ''),
              channel_id: String(e.channel_id || ''),
              url: `https://www.youtube.com/watch?v=${vid}`,
              playlist: isPlaylist ? 'yes' : 'no',
              sourceId: (isPlaylist && plId) ? `pl_${plId}` : '',
              existingChannels: existingMap.has(vid) ? [...existingMap.get(vid)] : []
            });
          }
        } catch (err) {
          const vid = extractYouTubeVideoId(url);
          if (vid && existingInTarget.has(vid)) {
            skipped.push({ id: vid, title: vid, motivo: 'já existe no canal' });
          } else {
            const oembed = vid ? await fetchYouTubeOEmbed(vid) : null;
            if (vid && oembed) {
              const item = {
                id: vid,
                title: oembed.title || vid,
                duration: 0,
                duration_string: '',
                upload_date: '',
                upload_date_iso: '',
                channel: oembed.channel || '',
                channel_id: '',
                url: `https://www.youtube.com/watch?v=${vid}`,
                dia,
                horarios,
                kids,
                musica,
                playlist: 'no',
                show_name: showName,
                tv90_channel: canal,
                tv90_channel_number: numero
              };
              targetCh.videos.push(item);
              existingInTarget.add(vid);
              added.push({
                id: vid,
                title: item.title,
                existedElsewhere: existingGlobal.has(vid),
                manualFallback: true,
                fallbackReason: String((err && err.message) || 'yt-dlp falhou').slice(0, 160)
              });
              existingGlobal.add(vid);
            } else {
              errors.push({ url, erro: (err && err.message) || 'falha no yt-dlp' });
            }
          }
        }
      };

      const concurrency = 6;
      let cursor = 0;
      await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
        while (cursor < urls.length) {
          const idx = cursor++;
          await probeSingle(urls[idx]);
        }
      }));
      return json(res, 200, { ok: true, entries, errors });
    }
    if (p === '/api/lista/commit' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 4 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) return json(res, 400, { ok: false, erro: 'Nenhum vídeo selecionado para adicionar' });
      const { added, skipped } = addVideosToLista(items);
      return json(res, 200, { ok: true, added, skipped });
    }
    if (p === '/api/lista/import' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const urls = parseImportUrls(d.urls);
      if (!urls.length) return json(res, 400, { ok: false, erro: 'Nenhuma URL ou ID válido informado' });
      const canal = String(d.canal || 'SBT').trim() || 'SBT';
      const dia = String(d.dia || 'TODOS').trim() || 'TODOS';
      const horarios = Array.isArray(d.horarios) && d.horarios.length ? d.horarios.map(String) : ['MANHA', 'TARDE', 'NOITE'];
      const kids = !!d.kids;
      const musica = !!d.musica;
      const showName = String(d.show_name || '').trim();
      const numero = CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null;

      let targetCh = (listaData.channels || []).find(c => c.canal === canal);
      if (!targetCh) {
        targetCh = { canal, numero, videos: [] };
        listaData.channels.push(targetCh);
      }
      const existingInTarget = new Set((targetCh.videos || []).map(v => v.id));
      const existingGlobal = new Set();
      for (const ch of listaData.channels) for (const v of (ch.videos || [])) if (v && v.id) existingGlobal.add(v.id);

      const added = [];
      const skipped = [];
      const errors = [];

      for (const url of urls) {
        try {
          const entries = await runYtDlp(url);
          if (!entries.length) { errors.push({ url, erro: 'Nenhum vídeo encontrado' }); continue; }
          const isPlaylist = entries.length > 1 || /[?&]list=/.test(url);
          for (const e of entries) {
            const vid = String(e.id || '').trim();
            if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
            if (existingInTarget.has(vid)) {
              skipped.push({ id: vid, title: e.title || vid, motivo: 'já existe no canal' });
              continue;
            }
            const ud = String(e.upload_date || '');
            const udIso = /^\d{8}$/.test(ud) ? `${ud.slice(0, 4)}-${ud.slice(4, 6)}-${ud.slice(6, 8)}` : '';
            const dur = Number(e.duration) || 0;
            const item = {
              id: vid,
              title: String(e.title || vid),
              duration: dur,
              duration_string: e.duration_string || formatDuration(dur),
              upload_date: ud,
              upload_date_iso: udIso,
              channel: String(e.channel || e.uploader || ''),
              channel_id: String(e.channel_id || ''),
              url: `https://www.youtube.com/watch?v=${vid}`,
              dia,
              horarios,
              kids,
              musica,
              playlist: isPlaylist ? 'yes' : 'no',
              show_name: showName,
              tv90_channel: canal,
              tv90_channel_number: numero
            };
            targetCh.videos.push(item);
            existingInTarget.add(vid);
            added.push({ id: vid, title: item.title, existedElsewhere: existingGlobal.has(vid) });
            existingGlobal.add(vid);
          }
        } catch (err) {
          const vid = extractYouTubeVideoId(url);
          if (vid && existingInTarget.has(vid)) {
            skipped.push({ id: vid, title: vid, motivo: 'já existe no canal' });
          } else {
            const oembed = vid ? await fetchYouTubeOEmbed(vid) : null;
            if (vid && oembed) {
              const item = {
                id: vid,
                title: oembed.title || vid,
                duration: 0,
                duration_string: '',
                upload_date: '',
                upload_date_iso: '',
                channel: oembed.channel || '',
                channel_id: '',
                url: `https://www.youtube.com/watch?v=${vid}`,
                dia,
                horarios,
                kids,
                musica,
                playlist: 'no',
                show_name: showName,
                tv90_channel: canal,
                tv90_channel_number: numero
              };
              targetCh.videos.push(item);
              existingInTarget.add(vid);
              added.push({
                id: vid,
                title: item.title,
                existedElsewhere: existingGlobal.has(vid),
                manualFallback: true,
                fallbackReason: String((err && err.message) || 'yt-dlp falhou').slice(0, 160)
              });
              existingGlobal.add(vid);
            } else {
              errors.push({ url, erro: (err && err.message) || 'falha no yt-dlp' });
            }
          }
        }
      }
      if (added.length) salvarLista();
      return json(res, 200, { ok: true, added, skipped, errors });
    }
    if (p === '/api/lista/bulk' && req.method === 'PATCH') {
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const keys = new Set(Array.isArray(d.keys) ? d.keys.map(String) : []);
      const patch = d.patch && typeof d.patch === 'object' ? d.patch : {};
      if (!keys.size) return json(res, 400, { ok: false, erro: 'Nenhum item selecionado' });

      const newCanal = patch.canal !== undefined ? String(patch.canal).trim() : undefined;
      let targetCh = null;
      let targetIds = null;
      if (newCanal) {
        const num = CANAL_NUM_MAP.has(newCanal) ? CANAL_NUM_MAP.get(newCanal) : null;
        targetCh = listaData.channels.find(c => c.canal === newCanal);
        if (!targetCh) {
          targetCh = { canal: newCanal, numero: num, videos: [] };
          listaData.channels.push(targetCh);
        }
        targetIds = new Set(targetCh.videos.map(v => v.id));
      }

      let updated = 0;
      for (const ch of listaData.channels) {
        if (!Array.isArray(ch.videos)) continue;
        const keep = [];
        for (let idx = 0; idx < ch.videos.length; idx++) {
          const v = ch.videos[idx];
          const kIdx = `${ch.canal}::${v.id}::${idx}`;
          const kLegacy = `${ch.canal}::${v.id}`;
          if (!keys.has(kIdx) && !keys.has(kLegacy)) { keep.push(v); continue; }
          if (patch.dia !== undefined) v.dia = String(patch.dia);
          if (patch.horariosDelta && typeof patch.horariosDelta === 'object') {
            const set = new Set(Array.isArray(v.horarios) ? v.horarios : []);
            for (const h of (patch.horariosDelta.add || [])) set.add(String(h));
            for (const h of (patch.horariosDelta.remove || [])) set.delete(String(h));
            if (set.size > 0) v.horarios = [...set];
          } else if (patch.horarios !== undefined && Array.isArray(patch.horarios) && patch.horarios.length) {
            v.horarios = patch.horarios.map(String);
          }
          if (patch.kids !== undefined) v.kids = !!patch.kids;
          if (patch.musica !== undefined) v.musica = !!patch.musica;
          if (patch.show_name !== undefined) v.show_name = String(patch.show_name).trim();
          if (patch.tipo !== undefined) {
            const nt = normTipo(patch.tipo);
            if (nt) v.tipo = nt;
            else delete v.tipo;
          }
          if (newCanal && newCanal !== ch.canal) {
            v.tv90_channel = newCanal;
            v.tv90_channel_number = targetCh.numero ?? null;
            if (!targetIds.has(v.id)) {
              targetCh.videos.push(v);
              targetIds.add(v.id);
            }
          } else {
            keep.push(v);
          }
          updated++;
        }
        ch.videos = keep;
      }
      if (updated) salvarLista();
      return json(res, 200, { ok: true, updated });
    }
    if (p === '/api/lista/bulk' && req.method === 'DELETE') {
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const keys = new Set(Array.isArray(d.keys) ? d.keys.map(String) : []);
      if (!keys.size) return json(res, 400, { ok: false, erro: 'Nenhum item selecionado' });
      let deleted = 0;
      for (const ch of listaData.channels) {
        if (!Array.isArray(ch.videos)) continue;
        const before = ch.videos.length;
        ch.videos = ch.videos.filter((v, idx) => !keys.has(`${ch.canal}::${v.id}::${idx}`) && !keys.has(`${ch.canal}::${v.id}`));
        deleted += before - ch.videos.length;
      }
      if (deleted) {
        createFileSnapshot(LIST_FILE, 'bulk-delete', log);
        salvarLista();
        fontesMgr.pruneDeadIds();
      }
      return json(res, 200, { ok: true, deleted });
    }
    return json(res, 404, { ok: false, erro: 'rota não encontrada' });
  }

  // ---- API da ponte
  if (p.startsWith('/ponte/')) {
    if (p === '/ponte/code' && req.method === 'GET') {
      const t = codigos.get(String(u.searchParams.get('c') || '').replace(/\D/g, ''));
      return t ? json(res, 200, { t }) : json(res, 404, { erro: 'código não encontrado' });
    }
    if (p === '/ponte/sala' && req.method === 'GET') {
      const s = salas.get(String(u.searchParams.get('t') || ''));
      return s ? json(res, 200, { ok: 1, tv: !!s.tv, code: s.code }) : json(res, 404, { erro: 'sala não encontrada' });
    }
    if (req.method !== 'POST') return json(res, 405, { erro: 'método' });
    const corpo = await lerCorpo(req);
    let d = {};
    try { d = JSON.parse(corpo || '{}') || {}; } catch (e) {}
    if (p === '/ponte/create') {
      const s = criaSala(ipDe(req));
      log(`sala ${s.code} (${s.t.slice(0, 6)}…) para ${ipDe(req)}`);
      return json(res, 200, { t: s.t, k: s.k, code: s.code });
    }
    if (p === '/ponte/join') {
      const s = salas.get(String(d.t || ''));
      if (!s) return json(res, 404, { erro: 'sala não encontrada' });
      s.uso = Date.now();
      return json(res, 200, { ok: 1, code: s.code });
    }
    return json(res, 404, { erro: 'rota' });
  }

  // ---- modo TV e controle remoto (unificados em remote/)
  if (p === '/cast' || p === '/cast/' || p === '/cast/index.html') {
    res.writeHead(302, { Location: '/?sala&tv=1', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (p === '/cast/controle.html') return arquivo(res, req, path.join(SITE_DIR, 'remote', 'controle.html'));
  if (p === '/cast/tv-extra.js') return arquivo(res, req, path.join(SITE_DIR, 'remote', 'tv-extra.js'));
  // sem relay de long-poll: a ponte WebSocket faz tudo (o index.html trata o 404)
  if (p === '/cast/relay.php') return json(res, 404, { erro: 'use a ponte' });
  if (p === '/cast/versao.json') return json(res, 200, { v: 0 });
  if (p === '/stats.php') { res.writeHead(204); return res.end(); }
  if (p === '/qr' || p === '/qr/') return arquivo(res, req, path.join(SITE_DIR, 'remote', 'qr.html'));
  if (p === '/controle' || p === '/controle/') { res.writeHead(302, { Location: '/qr' }); return res.end(); }

  if (p === '/' || p === '/index.html') return index(res, req);

  // o resto é arquivo estático do site (sem expor scripts, o servidor nem dotfiles)
  const f = seguro(SITE_DIR, p);
  if (!f || /\.(py|md)$/i.test(f) || /^\/(servidor|node_modules)(\/|$)/.test(p)) return naoAchou(res);
  return arquivo(res, req, f);
}

const server = http.createServer((req, res) => {
  rota(req, res).catch((e) => {
    log('erro:', e);
    try { json(res, 500, { ok: false, erro: (e && e.isDiskError) ? e.message : 'interno' }); } catch (x) {}
  });
});

// ---------------------------------------------------------------- WebSocket
// /ponte/ws?t=&k=  -> TV.     Recebe {n}, {cmds:[[cmd,arg]]}, 'pong'. Envia {st}, 'ping'.
// /ponte/cel?t=    -> celular. Recebe {tv:bool, st, code}. Envia {c:cmd, a:arg}.
const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

server.on('upgrade', (req, sock, head) => {
  const u = new URL(req.url, 'http://x');
  const s = salas.get(String(u.searchParams.get('t') || ''));
  const recusa = (code, msg) => {
    sock.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    sock.destroy();
  };
  if (u.pathname === '/ponte/ws') {
    if (!s || u.searchParams.get('k') !== s.k) return recusa(404, 'Not Found');
    return wss.handleUpgrade(req, sock, head, (ws) => conectaTv(s, ws, req));
  }
  if (u.pathname === '/ponte/cel') {
    if (!s) return recusa(404, 'Not Found');
    return wss.handleUpgrade(req, sock, head, (ws) => conectaCel(s, ws, req));
  }
  recusa(404, 'Not Found');
});

function vivo(ws) {
  ws.vivo = true;
  ws.on('pong', () => { ws.vivo = true; });
}
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.vivo) { ws.terminate(); continue; }
    ws.vivo = false;
    try { ws.ping(); } catch (e) {}
  }
}, 30000).unref();

function conectaTv(s, ws, req) {
  vivo(ws);
  if (s.tv && s.tv !== ws) { try { s.tv.close(4000, 'outra TV assumiu'); } catch (e) {} }
  s.tv = ws;
  s.uso = Date.now();
  log(`TV conectada na sala ${s.code} (${ipDe(req)}) · celulares: ${s.cels.size}`);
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
    salvar();
    log(`TV saiu da sala ${s.code}`);
    paraCels(s, { tv: false });
  });
  ws.on('error', () => {});
}

const CMDS = new Set(['power', 'play', 'back', 'menu', 'ok', 'chup', 'chdown', 'next', 'prev', 'volup', 'voldown',
  'mute', 'digit', 'modes', 'info', 'clock', 'shortcut', 'numpad', 'how', 'shortcuts', 'achievements', 'credits', 'tvfs', 'fs']);

function conectaCel(s, ws, req) {
  vivo(ws);
  s.cels.add(ws);
  s.uso = Date.now();
  log(`celular conectado na sala ${s.code} (${ipDe(req)}) · total: ${s.cels.size}`);
  envia(ws, { tv: !!s.tv, code: s.code, st: s.st });
  contaParaTv(s, { cmds: [['hello']] });

  let janela = Date.now(), qtd = 0;
  ws.on('message', (raw) => {
    const m = String(raw);
    if (m === 'ping') return envia(ws, 'pong');
    let j;
    try { j = JSON.parse(m); } catch (e) { return; }
    if (!j || !CMDS.has(j.c)) return;
    // limite simples: 30 comandos por segundo por celular
    if (Date.now() - janela > 1000) { janela = Date.now(); qtd = 0; }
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

carregar();
carregarLista();
server.listen(PORT, () => log(`TV90 no ar na porta ${PORT} · site: ${SITE_DIR}`));
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    clearTimeout(salvarT);
    const out = [...salas.values()].map(s => ({ t: s.t, k: s.k, code: s.code, ip: s.ip, criada: s.criada, uso: s.uso }));
    try { fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true }); fs.writeFileSync(DATA_FILE, JSON.stringify(out)); } catch (e) {}
    process.exit(0);
  });
}
