'use strict';

const path = require('path');

function normalizeAutoSync(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const days = Array.isArray(cfg.days)
    ? [...new Set(cfg.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
    : [0, 1, 2, 3, 4, 5, 6];
  const time = /^\d{2}:\d{2}$/.test(String(cfg.time || '')) ? String(cfg.time) : '03:00';
  return {
    enabled: !!cfg.enabled,
    days,
    time,
    lastRun: cfg.lastRun || null,
    lastScheduledDate: cfg.lastScheduledDate || null
  };
}

function createFontesRepo({ dataDir, store }) {
  const FONTES_FILE = path.join(dataDir, 'fontes.json');
  const REVIEW_FILE = path.join(dataDir, 'review.json');
  const IGNORED_FILE = path.join(dataDir, 'ignorados.json');
  const DEAD_FILE = path.join(dataDir, 'dead_links.json');

  let fontesData = store.readJsonSafeSync(FONTES_FILE, () => ({
    autoSync: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null, lastScheduledDate: null },
    globalRules: [],
    lastSyncLog: null,
    sources: []
  }));
  fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
  if (!Array.isArray(fontesData.globalRules)) fontesData.globalRules = [];
  if (!Array.isArray(fontesData.sources)) fontesData.sources = [];

  let reviewData = store.readJsonSafeSync(REVIEW_FILE, () => ({ items: [] }));
  if (!Array.isArray(reviewData.items)) reviewData.items = [];

  let ignoredData = store.readJsonSafeSync(IGNORED_FILE, () => ({ items: [] }));
  if (!Array.isArray(ignoredData.items)) ignoredData.items = [];

  let deadData = store.readJsonSafeSync(DEAD_FILE, () => ({
    checkedAt: null,
    deadIds: [],
    reasons: {},
    strikes: {}
  }));
  if (!Array.isArray(deadData.deadIds)) deadData.deadIds = [];
  if (!deadData.reasons || typeof deadData.reasons !== 'object') deadData.reasons = {};
  if (!deadData.strikes || typeof deadData.strikes !== 'object') deadData.strikes = {};

  return {
    files: { FONTES_FILE, REVIEW_FILE, IGNORED_FILE, DEAD_FILE },
    normalizeAutoSync,

    getFontes: () => fontesData,
    setFontes: (next) => {
      fontesData = next;
      fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
      if (!Array.isArray(fontesData.globalRules)) fontesData.globalRules = [];
      if (!Array.isArray(fontesData.sources)) fontesData.sources = [];
    },
    saveFontes: ({ silent = false } = {}) => store.writeAtomic(FONTES_FILE, fontesData, { label: 'fontes', pretty: true, silent }),
    snapshotFontes: (tag) => store.createSnapshot(FONTES_FILE, tag),

    getReview: () => reviewData,
    setReview: (next) => {
      reviewData = next && Array.isArray(next.items) ? next : { items: [] };
    },
    saveReview: ({ silent = false } = {}) => store.writeAtomic(REVIEW_FILE, reviewData, { label: 'review', pretty: true, silent }),
    snapshotReview: (tag) => store.createSnapshot(REVIEW_FILE, tag),

    getIgnored: () => ignoredData,
    setIgnored: (next) => {
      ignoredData = next && Array.isArray(next.items) ? next : { items: [] };
    },
    saveIgnored: ({ silent = false } = {}) => store.writeAtomic(IGNORED_FILE, ignoredData, { label: 'ignorados', pretty: true, silent }),
    snapshotIgnored: (tag) => store.createSnapshot(IGNORED_FILE, tag),

    getDead: () => deadData,
    setDead: (next) => {
      deadData = {
        checkedAt: next.checkedAt || null,
        deadIds: Array.isArray(next.deadIds) ? next.deadIds : [],
        reasons: (next.reasons && typeof next.reasons === 'object') ? next.reasons : {},
        strikes: (next.strikes && typeof next.strikes === 'object') ? next.strikes : {}
      };
    },
    saveDead: ({ silent = false } = {}) => store.writeAtomic(DEAD_FILE, deadData, { label: 'dead', pretty: true, silent })
  };
}

module.exports = { createFontesRepo, normalizeAutoSync };
