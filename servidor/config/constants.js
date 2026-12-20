'use strict';

const crypto = require('crypto');

const ROOM_TTL = 7 * 24 * 3600 * 1000; // 7 dias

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

const CANAIS_PADRAO = [
  { canal: 'CULTURA', numero: 2 },
  { canal: 'SBT', numero: 4 },
  { canal: 'GLOBO', numero: 5 },
  { canal: 'RECORD', numero: 7 },
  { canal: 'MANCHETE', numero: 9 },
  { canal: 'BAND', numero: 13 },
  { canal: 'MTV', numero: 32 },
  { canal: 'Comercial', numero: null },
  { canal: 'UNKNOWN', numero: null }
];

const CANAL_NUM_MAP = new Map(CANAIS_PADRAO.map(c => [c.canal, c.numero]));

const TIPOS_MIDIA = new Set([
  'desenho', 'serie', 'filme', 'novela', 'jornal',
  'variedades', 'musical', 'esporte', 'comercial', 'vinheta'
]);

const VALID_HORARIOS = ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'];
const DEFAULT_HORARIOS = ['MANHA', 'TARDE', 'NOITE'];

const REMOTE_CMDS = new Set([
  'power', 'play', 'playpause', 'back', 'menu', 'ok',
  'up', 'down', 'left', 'right',
  'chup', 'chdown', 'next', 'prev',
  'volup', 'voldown', 'mute', 'digit',
  'modes', 'funcoes', 'especial', 'guia', 'vhs', 'rew', 'ff', 'stop',
  'info', 'clock', 'shortcut',
  'numpad', 'how', 'shortcuts', 'achievements', 'credits', 'tvfs', 'fs'
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.json', '.css', '.svg', '.tsv', '.txt', '.webmanifest']);

const BODY_LIMITS = {
  SMALL: 64 * 1024,
  SEARCH: 128 * 1024,
  MEDIUM: 512 * 1024,
  BULK: 2 * 1024 * 1024,
  COMMIT: 4 * 1024 * 1024,
  IMPORT_FILE: 30 * 1024 * 1024
};

const DEAD_LINK_MAX_STRIKES = 3;

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeConfig(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const c = (src.comerciais && typeof src.comerciais === 'object') ? src.comerciais : {};
  const ep = (c.entreProgramas && typeof c.entreProgramas === 'object') ? c.entreProgramas : {};
  const mp = (c.meioPrograma && typeof src.comerciais === 'object' && typeof c.meioPrograma === 'object') ? c.meioPrograma : {};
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

function normTipo(val) {
  const t = String(val || '').trim().toLowerCase();
  return TIPOS_MIDIA.has(t) ? t : '';
}

function normText(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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

function isValidYouTubeId(vid) {
  return /^[A-Za-z0-9_-]{11}$/.test(String(vid || '').trim());
}

function isAllowedYouTubeUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch (e) {
    return false;
  }
}

function videoDupKey(id, canal, dia, horarios) {
  const hrs = Array.isArray(horarios) && horarios.length
    ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
    : 'MANHA,NOITE,TARDE';
  const ch = String(canal || '').trim().toUpperCase() || 'UNKNOWN';
  const d = String(dia || '').trim().toUpperCase() || 'TODOS';
  return `${String(id || '').trim()}|${ch}|${d}|${hrs}`;
}

function generateVideoUid() {
  return 'v_' + crypto.randomBytes(6).toString('hex');
}

module.exports = {
  ROOM_TTL,
  DEFAULT_CONFIG,
  CANAIS_PADRAO,
  CANAL_NUM_MAP,
  TIPOS_MIDIA,
  VALID_HORARIOS,
  DEFAULT_HORARIOS,
  REMOTE_CMDS,
  MIME,
  COMPRESSIBLE_EXTS,
  BODY_LIMITS,
  DEAD_LINK_MAX_STRIKES,
  clampInt,
  sanitizeConfig,
  normTipo,
  normText,
  formatDuration,
  isValidYouTubeId,
  isAllowedYouTubeUrl,
  videoDupKey,
  generateVideoUid
};
