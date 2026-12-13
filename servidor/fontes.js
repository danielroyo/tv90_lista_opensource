'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function normText(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function videoDupKey(id, canal, dia, horarios) {
  const hrs = Array.isArray(horarios) && horarios.length
    ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
    : 'MANHA,NOITE,TARDE';
  return `${String(id || '').trim()}|${String(canal || 'UNKNOWN').trim().toUpperCase()}|${String(dia || 'TODOS').trim().toUpperCase()}|${hrs}`;
}

function preserveCorruptFile(file, err, logFn) {
  try {
    if (file && fs.existsSync(file)) {
      const dest = `${file}.corrupt.${Date.now()}`;
      fs.copyFileSync(file, dest);
      if (typeof logFn === 'function') {
        logFn(`arquivo corrompido preservado em ${dest}: ${(err && err.message) || err}`);
      }
    }
  } catch (copyErr) {
    if (typeof logFn === 'function') logFn('erro ao preservar arquivo corrompido:', copyErr.message);
  }
}

function createFileSnapshot(filePath, tag, logFn) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const backupDir = path.join(path.dirname(filePath), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const base = path.basename(filePath);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTag = String(tag || 'backup').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dest = path.join(backupDir, `${base}.${stamp}.${safeTag}.bak`);
    fs.copyFileSync(filePath, dest);
    const files = fs.readdirSync(backupDir)
      .filter(f => f.startsWith(`${base}.`) && f.endsWith('.bak'))
      .sort();
    while (files.length > 20) {
      const oldest = files.shift();
      try { fs.unlinkSync(path.join(backupDir, oldest)); } catch (e) {}
    }
    return dest;
  } catch (e) {
    if (typeof logFn === 'function') logFn('aviso ao criar snapshot:', e.message);
    return null;
  }
}

function readJsonSafe(file, fallback, logFn) {
  if (!file || !fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    preserveCorruptFile(file, e, logFn);
    return fallback;
  }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(file + '.tmp', file);
}

function createFontesManager({ dataDir, getListaData, addVideosToLista, runYtDlp, runYtDlpMeta, formatDuration, log }) {
  const FONTES_FILE = path.join(dataDir, 'fontes.json');
  const REVIEW_FILE = path.join(dataDir, 'review.json');
  const IGNORED_FILE = path.join(dataDir, 'ignorados.json');
  const DEAD_FILE = path.join(dataDir, 'dead_links.json');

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

  let fontesData = readJsonSafe(FONTES_FILE, {
    autoSync: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null, lastScheduledDate: null },
    globalRules: [],
    lastSyncLog: null,
    sources: []
  }, log);
  fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
  if (!Array.isArray(fontesData.globalRules)) fontesData.globalRules = [];
  let reviewData = readJsonSafe(REVIEW_FILE, { items: [] }, log);
  let ignoredData = readJsonSafe(IGNORED_FILE, { items: [] }, log);
  let deadData = readJsonSafe(DEAD_FILE, { checkedAt: null, deadIds: [], reasons: {} }, log);
  if (!deadData.reasons || typeof deadData.reasons !== 'object') deadData.reasons = {};

  function saveOrThrow(label, file, data, silent = false) {
    try {
      writeJsonAtomic(file, data);
    } catch (e) {
      log(`erro salvar ${label}:`, e.message);
      if (!silent) {
        const err = new Error(`Falha ao gravar ${label} em disco: ${e.message}`);
        err.isDiskError = true;
        throw err;
      }
    }
  }
  const saveFontes = (silent = false) => saveOrThrow('fontes', FONTES_FILE, fontesData, silent);
  const saveReview = (silent = false) => saveOrThrow('review', REVIEW_FILE, reviewData, silent);
  const saveIgnored = (silent = false) => saveOrThrow('ignorados', IGNORED_FILE, ignoredData, silent);
  const saveDead = (silent = false) => saveOrThrow('dead', DEAD_FILE, deadData, silent);

  let syncStatus = {
    running: false,
    done: 0,
    total: 0,
    currentSource: '',
    added: 0,
    skipped: 0,
    errors: [],
    finishedAt: null
  };

  let deadStatus = {
    running: false,
    checked: 0,
    total: 0,
    deadCount: (deadData.deadIds || []).length,
    deadIds: deadData.deadIds || [],
    reasons: deadData.reasons || {},
    checkedAt: deadData.checkedAt || null
  };

  function collectKnownIds() {
    const known = new Set();
    const lista = getListaData();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) if (v && v.id) known.add(v.id);
    }
    for (const r of (reviewData.items || [])) if (r && r.id) known.add(r.id);
    for (const ig of (ignoredData.items || [])) if (ig && ig.id) known.add(ig.id);
    return known;
  }

  function applyKeywordRules(title, src) {
    const res = {
      canal: src.canal || 'SBT',
      dia: src.dia || 'TODOS',
      horarios: Array.isArray(src.horarios) && src.horarios.length ? [...src.horarios] : ['MANHA', 'TARDE', 'NOITE'],
      kids: !!src.kids,
      musica: !!src.musica,
      show_name: src.show_name || ''
    };
    const tNorm = normText(title);
    const matchList = [...(src.rules || []), ...(fontesData.globalRules || [])];
    for (const rule of matchList) {
      if (!rule || !rule.keyword) continue;
      if (tNorm.includes(normText(rule.keyword))) {
        if (rule.canal) res.canal = rule.canal;
        if (rule.show_name) res.show_name = rule.show_name;
        if (typeof rule.kids === 'boolean') res.kids = rule.kids;
        if (typeof rule.musica === 'boolean') res.musica = rule.musica;
        break;
      }
    }
    return res;
  }

  let metaRefreshing = false;
  async function refreshSourceMeta(src) {
    if (!src || !src.url || typeof runYtDlpMeta !== 'function') return false;
    const meta = await runYtDlpMeta(src.url);
    if (meta) {
      src.sourceType = meta.sourceType || src.sourceType || '';
      src.playlistTitle = meta.playlistTitle || '';
      src.playlistCount = (Number.isFinite(meta.playlistCount) && meta.playlistCount > 0) ? meta.playlistCount : null;
    }
    src.metaUpdatedAt = new Date().toISOString();
    return true;
  }

  function refreshMetaBatch(targets) {
    if (metaRefreshing || !targets.length) return false;
    metaRefreshing = true;
    (async () => {
      let cursor = 0;
      const concurrency = 3;
      async function worker() {
        while (cursor < targets.length) {
          const src = targets[cursor++];
          try { await refreshSourceMeta(src); } catch (e) {}
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
      saveFontes(true);
    })().catch((err) => {
      log('erro refreshMetaBatch:', (err && err.message) || err);
    }).finally(() => {
      metaRefreshing = false;
    });
    return true;
  }

  async function syncSources(sourceIdsOrId) {
    if (syncStatus.running) return false;
    let targets;
    if (Array.isArray(sourceIdsOrId) && sourceIdsOrId.length) {
      const idSet = new Set(sourceIdsOrId.map(String));
      targets = (fontesData.sources || []).filter(s => idSet.has(s.id));
    } else if (sourceIdsOrId) {
      targets = (fontesData.sources || []).filter(s => s.id === sourceIdsOrId);
    } else {
      targets = (fontesData.sources || []).filter(s => s.enabled !== false);
    }

    syncStatus = {
      running: true,
      done: 0,
      total: targets.length,
      currentSource: '',
      added: 0,
      skipped: 0,
      skippedDuration: 0,
      errors: [],
      finishedAt: null
    };

    (async () => {
      const known = collectKnownIds();
      const logItems = [];
      for (const src of targets) {
        syncStatus.currentSource = src.name || src.url;
        const limit = src.syncedOnce
          ? (src.nextLimit !== undefined ? Math.max(0, Number(src.nextLimit) || 0) : 50)
          : Math.max(0, Number(src.firstLimit) || 0);
        const minDur = Math.max(0, Number(src.minDuration) || 0);
        const maxDur = Math.max(0, Number(src.maxDuration) || 0);
        const itemLog = {
          sourceId: src.id,
          sourceName: src.name || src.url,
          status: 'ok',
          fetched: 0,
          added: 0,
          skippedKnown: 0,
          skippedDuration: 0,
          filteredSamples: [],
          error: null
        };
        try {
          const entries = await runYtDlp(src.url, limit);
          itemLog.fetched = entries.length;
          if (entries.length > 0) {
            const isPl = /[?&]list=/i.test(src.url);
            const firstTitle = String(entries[0].playlist_title || '').trim();
            if (firstTitle && firstTitle.toLowerCase() !== 'show') src.playlistTitle = firstTitle;
            if (isPl) {
              const rawCnt = Number(entries[0].playlist_count) || (limit === 0 ? entries.length : 0);
              if (rawCnt > 0) src.playlistCount = rawCnt;
            }
            src.metaUpdatedAt = new Date().toISOString();
          }
          for (const e of entries) {
            const vid = String(e.id || '').trim();
            if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
            if (known.has(vid)) {
              syncStatus.skipped++;
              itemLog.skippedKnown++;
              continue;
            }
            const ud = String(e.upload_date || '');
            const udIso = /^\d{8}$/.test(ud) ? `${ud.slice(0, 4)}-${ud.slice(4, 6)}-${ud.slice(6, 8)}` : '';
            const dur = Number(e.duration) || 0;
            const title = String(e.title || vid);
            if (dur > 0 && ((minDur > 0 && dur < minDur) || (maxDur > 0 && dur > maxDur))) {
              itemLog.skippedDuration++;
              syncStatus.skippedDuration++;
              if (itemLog.filteredSamples.length < 15) {
                itemLog.filteredSamples.push({ id: vid, title, duration_string: formatDuration(dur) });
              }
              continue;
            }
            known.add(vid);
            const meta = applyKeywordRules(title, src);
            reviewData.items.unshift({
              id: vid,
              title,
              duration: dur,
              duration_string: formatDuration(dur) || e.duration_string || '',
              upload_date: ud,
              upload_date_iso: udIso,
              channel: String(e.channel || e.uploader || ''),
              channel_id: String(e.channel_id || ''),
              url: `https://www.youtube.com/watch?v=${vid}`,
              sourceId: src.id,
              sourceName: src.name || src.url,
              discoveredAt: new Date().toISOString(),
              ...meta
            });
            itemLog.added++;
            syncStatus.added++;
          }
          src.syncedOnce = true;
          src.lastSync = new Date().toISOString();
          src.lastAdded = itemLog.added;
          src.lastSkippedDur = itemLog.skippedDuration;
          src.lastError = null;
        } catch (err) {
          const msg = err.message || 'falha yt-dlp';
          itemLog.status = 'err';
          itemLog.error = msg;
          src.lastError = msg;
          syncStatus.errors.push({ source: src.name || src.url, erro: msg });
        }
        logItems.push(itemLog);
        syncStatus.done++;
      }
      const finIso = new Date().toISOString();
      if (!sourceIdsOrId) {
        fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
        fontesData.autoSync.lastRun = finIso;
      }
      fontesData.lastSyncLog = { at: finIso, sourceId: Array.isArray(sourceIdsOrId) ? null : (sourceIdsOrId || null), items: logItems };
      saveFontes(true);
      saveReview(true);
      syncStatus.running = false;
      syncStatus.currentSource = '';
      syncStatus.finishedAt = finIso;
      log(`sync concluído: +${syncStatus.added} em revisão, ${syncStatus.skipped} conhecidos, ${syncStatus.skippedDuration} curtos`);
    })().catch((err) => {
      log('erro fatal syncSources:', (err && err.message) || err);
      syncStatus.running = false;
      syncStatus.currentSource = '';
      syncStatus.finishedAt = new Date().toISOString();
    });

    return true;
  }

  // Scheduler automático por dias da semana + horário exato (checa a cada 1 min)
  setInterval(() => {
    const now = new Date();
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Refresh diário leve de metadados das playlists (sem baixar vídeos para revisão)
    if (fontesData.lastMetaRefreshDate !== ymd && !metaRefreshing && (fontesData.sources || []).length) {
      const cutoff = Date.now() - 24 * 3600 * 1000;
      const stale = (fontesData.sources || []).filter(s => !s.metaUpdatedAt || Date.parse(s.metaUpdatedAt) < cutoff);
      fontesData.lastMetaRefreshDate = ymd;
      saveFontes(true);
      if (stale.length) refreshMetaBatch(stale);
    }

    const cfg = normalizeAutoSync(fontesData.autoSync);
    if (!cfg.enabled || syncStatus.running || !cfg.days.length) return;
    if (!cfg.days.includes(now.getDay())) return;
    const [hh, mm] = String(cfg.time || '03:00').split(':').map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const targetMin = (Number.isFinite(hh) ? hh : 3) * 60 + (Number.isFinite(mm) ? mm : 0);
    if (nowMin < targetMin) return;
    if (cfg.lastScheduledDate === ymd) return;
    fontesData.autoSync = { ...cfg, lastScheduledDate: ymd };
    saveFontes(true);
    log(`iniciando auto-sync agendado (${ymd} ${cfg.time})`);
    syncSources();
  }, 60 * 1000).unref();

  function pruneDeadIds() {
    const lista = getListaData();
    const present = new Set();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) if (v && v.id) present.add(v.id);
    }
    const prevDead = Array.isArray(deadData.deadIds) ? deadData.deadIds : [];
    const nextDead = prevDead.filter(id => present.has(id));
    const prevReasons = deadData.reasons && typeof deadData.reasons === 'object' ? deadData.reasons : {};
    const nextReasons = {};
    for (const id of nextDead) {
      if (prevReasons[id]) nextReasons[id] = prevReasons[id];
    }
    let changed = nextDead.length !== prevDead.length || Object.keys(prevReasons).length !== Object.keys(nextReasons).length;
    if (changed) {
      deadData.deadIds = nextDead;
      deadData.reasons = nextReasons;
    }
    if (!nextDead.length && !deadStatus.running && deadData.checkedAt) {
      deadData.checkedAt = null;
      changed = true;
    }
    if (!deadStatus.running) {
      deadStatus.deadIds = nextDead;
      deadStatus.reasons = nextReasons;
      deadStatus.deadCount = nextDead.length;
      if (!nextDead.length) deadStatus.checkedAt = null;
    }
    if (changed) saveDead(true);
    return nextDead;
  }

  let deadCancelRequested = false;
  let deadActiveControllers = new Set();

  async function startDeadCheck() {
    if (deadStatus.running) return false;
    deadCancelRequested = false;
    deadActiveControllers.clear();
    const lista = getListaData();
    const idSet = new Set();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) if (v && v.id) idSet.add(v.id);
    }
    const ids = [...idSet];
    const deadFound = [];
    const deadReasons = {};
    deadStatus = {
      running: true,
      checked: 0,
      total: ids.length,
      deadCount: 0,
      deadIds: [],
      reasons: {},
      checkedAt: null
    };

    (async () => {
      let cursor = 0;
      const concurrency = 12;
      async function worker() {
        while (cursor < ids.length && !deadCancelRequested) {
          const idx = cursor++;
          const vid = ids[idx];
          const ctrl = new AbortController();
          deadActiveControllers.add(ctrl);
          const t = setTimeout(() => ctrl.abort(), 6000);
          try {
            const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&format=json`;
            const r = await fetch(url, { signal: ctrl.signal });
            if (r.status === 401 || r.status === 403 || r.status === 404) {
              deadFound.push(vid);
              deadReasons[vid] = r.status === 404 ? 'OFFLINE' : 'EMBED_BLOCKED';
              deadStatus.deadCount = deadFound.length;
            }
          } catch (e) {
            // Ignora erro transitório de rede ou cancelamento para não dar falso positivo
          } finally {
            clearTimeout(t);
            deadActiveControllers.delete(ctrl);
          }
          deadStatus.checked++;
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
      const nowIso = new Date().toISOString();
      deadData = { checkedAt: nowIso, deadIds: deadFound, reasons: deadReasons };
      saveDead(true);
      const wasCancelled = deadCancelRequested;
      deadCancelRequested = false;
      deadStatus = {
        running: false,
        cancelled: wasCancelled,
        checked: deadStatus.checked,
        total: ids.length,
        deadCount: deadFound.length,
        deadIds: deadFound,
        reasons: deadReasons,
        checkedAt: nowIso
      };
      log(`checagem de links ${wasCancelled ? 'interrompida' : 'concluída'}: ${deadFound.length} erros de ${deadStatus.checked}/${ids.length}`);
    })().catch((err) => {
      log('erro fatal startDeadCheck:', (err && err.message) || err);
      deadCancelRequested = false;
      deadStatus.running = false;
    });

    return true;
  }

  function cancelDeadCheck() {
    if (!deadStatus.running) return false;
    deadCancelRequested = true;
    for (const ctrl of deadActiveControllers) {
      try { ctrl.abort(); } catch (e) {}
    }
    return true;
  }

  async function handleApi(req, res, p, u, { json, lerCorpo }) {
    // ---- Dead links check
    if (p === '/api/lista/dead-check') {
      if (req.method === 'GET') {
        if (!deadStatus.running) pruneDeadIds();
        return json(res, 200, deadStatus);
      }
      if (req.method === 'POST') {
        const started = await startDeadCheck();
        return json(res, started ? 202 : 200, { ok: true, started, status: deadStatus });
      }
      if (req.method === 'DELETE') {
        const cancelling = cancelDeadCheck();
        return json(res, 200, { ok: true, cancelling, status: deadStatus });
      }
    }
    if (p === '/api/lista/dead-report' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 64 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const vid = String(d.id || '').trim();
      if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return json(res, 400, { ok: false, erro: 'ID inválido' });
      const rawReason = String(d.reason || d.code || '');
      const flag = /(101|150|153|embed)/i.test(rawReason) ? 'EMBED_BLOCKED' : 'OFFLINE';
      if (!Array.isArray(deadData.deadIds)) deadData.deadIds = [];
      if (!deadData.reasons || typeof deadData.reasons !== 'object') deadData.reasons = {};
      if (!deadData.deadIds.includes(vid)) deadData.deadIds.push(vid);
      deadData.reasons[vid] = flag;
      if (!deadData.checkedAt) deadData.checkedAt = new Date().toISOString();
      saveDead();
      if (!deadStatus.running) {
        deadStatus.deadIds = deadData.deadIds;
        deadStatus.reasons = deadData.reasons;
        deadStatus.deadCount = deadData.deadIds.length;
        deadStatus.checkedAt = deadData.checkedAt;
      }
      return json(res, 200, { ok: true, id: vid, reason: flag });
    }

    // ---- Fontes
    if (p === '/api/fontes' && req.method === 'GET') {
      return json(res, 200, {
        autoSync: normalizeAutoSync(fontesData.autoSync),
        globalRules: fontesData.globalRules || [],
        lastSyncLog: fontesData.lastSyncLog || null,
        sources: fontesData.sources || [],
        syncStatus
      });
    }
    if (p === '/api/fontes' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 512 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const url = String(d.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return json(res, 400, { ok: false, erro: 'URL inválida' });
      const src = {
        id: 'src_' + crypto.randomBytes(5).toString('hex'),
        name: String(d.name || url).trim(),
        url,
        canal: String(d.canal || 'SBT').trim(),
        dia: String(d.dia || 'TODOS').trim(),
        horarios: Array.isArray(d.horarios) && d.horarios.length ? d.horarios.map(String) : ['MANHA', 'TARDE', 'NOITE'],
        show_name: String(d.show_name || '').trim(),
        kids: !!d.kids,
        musica: !!d.musica,
        firstLimit: Math.max(0, Number(d.firstLimit) || 0),
        nextLimit: d.nextLimit !== undefined ? Math.max(0, Number(d.nextLimit) || 0) : 50,
        minDuration: Math.max(0, Number(d.minDuration) || 0),
        maxDuration: Math.max(0, Number(d.maxDuration) || 0),
        enabled: d.enabled !== false,
        syncedOnce: false,
        lastSync: null,
        lastAdded: 0,
        playlistTitle: '',
        playlistCount: null,
        metaUpdatedAt: null,
        rules: Array.isArray(d.rules) ? d.rules : []
      };
      await refreshSourceMeta(src).catch(() => {});
      fontesData.sources.push(src);
      saveFontes();
      return json(res, 200, { ok: true, source: src });
    }
    if (p === '/api/fontes/config' && req.method === 'PATCH') {
      const corpo = await lerCorpo(req, 512 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const curAuto = normalizeAutoSync(fontesData.autoSync);
      if (d.enabled !== undefined) curAuto.enabled = !!d.enabled;
      if (Array.isArray(d.days)) curAuto.days = [...new Set(d.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
      if (d.time !== undefined && /^\d{2}:\d{2}$/.test(String(d.time))) curAuto.time = String(d.time);
      fontesData.autoSync = curAuto;
      if (Array.isArray(d.globalRules)) fontesData.globalRules = d.globalRules;
      saveFontes();
      return json(res, 200, { ok: true, autoSync: fontesData.autoSync, globalRules: fontesData.globalRules || [] });
    }
    if (p === '/api/fontes/sync' && req.method === 'POST') {
      const corpo = await lerCorpo(req);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) {}
      const target = Array.isArray(d.sourceIds) && d.sourceIds.length ? d.sourceIds : (d.sourceId || null);
      const started = await syncSources(target);
      return json(res, started ? 202 : 200, { ok: true, started, syncStatus });
    }
    if (p === '/api/fontes/refresh-meta' && req.method === 'POST') {
      const corpo = await lerCorpo(req);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) {}
      const ids = Array.isArray(d.ids) && d.ids.length ? d.ids.map(String) : null;
      if (ids && ids.length === 1) {
        const src = (fontesData.sources || []).find(s => s.id === ids[0]);
        if (!src) return json(res, 404, { ok: false, erro: 'Fonte não encontrada' });
        await refreshSourceMeta(src);
        saveFontes();
        return json(res, 200, { ok: true, source: src });
      }
      const targets = ids
        ? (fontesData.sources || []).filter(s => ids.includes(s.id))
        : [...(fontesData.sources || [])];
      const started = refreshMetaBatch(targets);
      return json(res, started ? 202 : 200, { ok: true, started });
    }
    if (p === '/api/fontes/bulk' && req.method === 'PATCH') {
      const corpo = await lerCorpo(req, 512 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      let updated = 0;
      for (const s of (fontesData.sources || [])) {
        if (!ids.has(s.id)) continue;
        if (d.enabled !== undefined) s.enabled = !!d.enabled;
        updated++;
      }
      if (updated) saveFontes();
      return json(res, 200, { ok: true, updated });
    }
    if (p === '/api/fontes/bulk' && req.method === 'DELETE') {
      const corpo = await lerCorpo(req, 512 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const before = (fontesData.sources || []).length;
      const next = (fontesData.sources || []).filter(s => !ids.has(s.id));
      const deleted = before - next.length;
      if (deleted) {
        createFileSnapshot(FONTES_FILE, 'bulk-delete-fontes', log);
        fontesData.sources = next;
        saveFontes();
      }
      return json(res, 200, { ok: true, deleted });
    }
    if (p.startsWith('/api/fontes/')) {
      const id = p.slice('/api/fontes/'.length);
      const idx = (fontesData.sources || []).findIndex(s => s.id === id);
      if (idx < 0) return json(res, 404, { ok: false, erro: 'Fonte não encontrada' });
      if (req.method === 'PATCH') {
        const corpo = await lerCorpo(req, 512 * 1024);
        let d = {};
        try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
        const cur = fontesData.sources[idx];
        for (const k of ['name', 'url', 'canal', 'dia', 'show_name']) {
          if (d[k] !== undefined) cur[k] = String(d[k]).trim();
        }
        if (Array.isArray(d.horarios) && d.horarios.length) cur.horarios = d.horarios.map(String);
        if (d.kids !== undefined) cur.kids = !!d.kids;
        if (d.musica !== undefined) cur.musica = !!d.musica;
        if (d.enabled !== undefined) cur.enabled = !!d.enabled;
        if (d.firstLimit !== undefined) cur.firstLimit = Math.max(0, Number(d.firstLimit) || 0);
        if (d.nextLimit !== undefined) cur.nextLimit = Math.max(0, Number(d.nextLimit) || 0);
        if (d.minDuration !== undefined) cur.minDuration = Math.max(0, Number(d.minDuration) || 0);
        if (d.maxDuration !== undefined) cur.maxDuration = Math.max(0, Number(d.maxDuration) || 0);
        if (Array.isArray(d.rules)) cur.rules = d.rules;
        saveFontes();
        return json(res, 200, { ok: true, source: cur });
      }
      if (req.method === 'DELETE') {
        fontesData.sources.splice(idx, 1);
        saveFontes();
        return json(res, 200, { ok: true });
      }
    }

    // ---- Revisão & Ignorados
    if (p === '/api/review' && req.method === 'GET') {
      return json(res, 200, {
        pending: reviewData.items || [],
        ignored: ignoredData.items || []
      });
    }
    if (p === '/api/review/import' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) return json(res, 400, { ok: false, erro: 'Nenhum item enviado para revisão' });
      const includeOtherSchedule = !!d.includeOtherSchedule;
      const sourceName = String(d.sourceName || '').trim() || `Importação · ${new Date().toLocaleDateString('pt-BR')}`;
      const sourceId = 'import_' + crypto.randomBytes(4).toString('hex');

      const exactGradeKeys = new Set();
      const gradeById = new Map();
      const lista = getListaData();
      for (const ch of (lista.channels || [])) {
        for (const v of (ch.videos || [])) {
          if (!v || !v.id) continue;
          exactGradeKeys.add(videoDupKey(v.id, ch.canal, v.dia, v.horarios));
          const hrsLabel = (Array.isArray(v.horarios) && v.horarios.length ? v.horarios : ['MANHA', 'TARDE', 'NOITE']).join(',');
          const desc = `${ch.canal} (${v.dia || 'TODOS'} · ${hrsLabel})`;
          if (!gradeById.has(v.id)) gradeById.set(v.id, []);
          gradeById.get(v.id).push(desc);
        }
      }
      const queueIds = new Set();
      for (const r of (reviewData.items || [])) if (r && r.id) queueIds.add(r.id);
      for (const ig of (ignoredData.items || [])) if (ig && ig.id) queueIds.add(ig.id);

      const nowIso = new Date().toISOString();
      const toAdd = [];
      let skipped = 0;
      let flagged = 0;
      for (const raw of items) {
        const vid = String((raw && raw.id) || '').trim();
        if (!vid || queueIds.has(vid)) {
          skipped++;
          continue;
        }
        const canal = String(raw.canal || raw.tv90_channel || 'UNKNOWN').trim() || 'UNKNOWN';
        const dia = String(raw.dia || 'TODOS').trim() || 'TODOS';
        const hrs = Array.isArray(raw.horarios) && raw.horarios.length
          ? raw.horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean)
          : ['MANHA', 'TARDE', 'NOITE'];
        if (exactGradeKeys.has(videoDupKey(vid, canal, dia, hrs))) {
          skipped++;
          continue;
        }
        const existingSched = gradeById.get(vid);
        if (existingSched && !includeOtherSchedule) {
          skipped++;
          continue;
        }
        queueIds.add(vid);
        const dur = Number(raw.duration) || 0;
        const entry = {
          id: vid,
          title: String(raw.title || vid),
          duration: dur,
          duration_string: String(raw.duration_string || (dur > 0 ? formatDuration(dur) : '')),
          upload_date: String(raw.upload_date || ''),
          upload_date_iso: String(raw.upload_date_iso || ''),
          channel: String(raw.channel || ''),
          channel_id: String(raw.channel_id || ''),
          url: String(raw.url || `https://www.youtube.com/watch?v=${vid}`),
          canal,
          dia,
          horarios: hrs,
          kids: !!raw.kids,
          musica: !!raw.musica,
          playlist: String(raw.playlist || 'no'),
          show_name: String(raw.show_name || '').trim(),
          sourceId,
          sourceName,
          addedAt: nowIso
        };
        if (raw.tipo) entry.tipo = String(raw.tipo).trim().toLowerCase();
        if (existingSched && existingSched.length) {
          entry.existingSchedule = existingSched;
          flagged++;
        }
        toAdd.push(entry);
      }
      if (toAdd.length) {
        reviewData.items = toAdd.concat(reviewData.items || []);
        saveReview();
      }
      return json(res, 200, { ok: true, added: toAdd.length, skipped, flagged, sourceName });
    }
    if (p === '/api/review/bulk' && req.method === 'PATCH') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      const patch = d.patch && typeof d.patch === 'object' ? d.patch : {};
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const validHrs = ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'];
      let updated = 0;
      for (const it of (reviewData.items || [])) {
        if (!it || !ids.has(it.id)) continue;
        if (typeof patch.canal === 'string' && patch.canal.trim()) it.canal = patch.canal.trim();
        if (typeof patch.dia === 'string' && patch.dia.trim()) it.dia = patch.dia.trim();
        if (typeof patch.show_name === 'string' && patch.show_name.trim()) it.show_name = patch.show_name.trim();
        if (patch.tipo === '__none__') it.tipo = '';
        else if (typeof patch.tipo === 'string' && patch.tipo.trim()) it.tipo = patch.tipo.trim().toLowerCase();
        if (patch.horariosChanges && typeof patch.horariosChanges === 'object') {
          const curSet = new Set(Array.isArray(it.horarios) && it.horarios.length ? it.horarios : ['MANHA', 'TARDE', 'NOITE']);
          for (const h of validHrs) {
            const act = patch.horariosChanges[h];
            if (act === 'add') curSet.add(h);
            else if (act === 'remove') curSet.delete(h);
          }
          it.horarios = validHrs.filter(h => curSet.has(h));
        }
        if (typeof patch.kids === 'boolean') it.kids = patch.kids;
        if (typeof patch.musica === 'boolean') it.musica = patch.musica;
        updated++;
      }
      if (updated) saveReview();
      return json(res, 200, { ok: true, updated });
    }
    if (p === '/api/review/approve' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) return json(res, 400, { ok: false, erro: 'Nenhum item selecionado' });
      const resAdd = addVideosToLista(items);
      const idsDone = new Set(items.map(x => String(x.id || '').trim()));
      reviewData.items = (reviewData.items || []).filter(x => !idsDone.has(x.id));
      ignoredData.items = (ignoredData.items || []).filter(x => !idsDone.has(x.id));
      saveReview();
      saveIgnored();
      return json(res, 200, { ok: true, added: resAdd.added.length, skipped: resAdd.skipped.length });
    }
    if (p === '/api/review/ignore' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const existingIg = new Set((ignoredData.items || []).map(x => x.id));
      const keep = [];
      let moved = 0;
      const nowIso = new Date().toISOString();
      for (const it of (reviewData.items || [])) {
        if (ids.has(it.id)) {
          if (!existingIg.has(it.id)) {
            ignoredData.items.unshift({ ...it, ignoredAt: nowIso });
            existingIg.add(it.id);
          }
          moved++;
        } else {
          keep.push(it);
        }
      }
      reviewData.items = keep;
      saveReview();
      saveIgnored();
      return json(res, 200, { ok: true, moved });
    }
    if (p === '/api/review/restore' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const existingRev = new Set((reviewData.items || []).map(x => x.id));
      const keep = [];
      let restored = 0;
      for (const it of (ignoredData.items || [])) {
        if (ids.has(it.id)) {
          if (!existingRev.has(it.id)) {
            const copy = { ...it };
            delete copy.ignoredAt;
            reviewData.items.unshift(copy);
            existingRev.add(it.id);
          }
          restored++;
        } else {
          keep.push(it);
        }
      }
      ignoredData.items = keep;
      saveReview();
      saveIgnored();
      return json(res, 200, { ok: true, restored });
    }
    if (p === '/api/review/ignored' && req.method === 'DELETE') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const before = (ignoredData.items || []).length;
      ignoredData.items = (ignoredData.items || []).filter(x => !ids.has(x.id));
      const deleted = before - ignoredData.items.length;
      if (deleted) saveIgnored();
      return json(res, 200, { ok: true, deleted });
    }
    if (p === '/api/review/pending' && req.method === 'DELETE') {
      const corpo = await lerCorpo(req, 30 * 1024 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
      if (!ids.size) return json(res, 400, { ok: false, erro: 'Nenhum ID informado' });
      const before = (reviewData.items || []).length;
      reviewData.items = (reviewData.items || []).filter(x => !ids.has(x.id));
      const deleted = before - reviewData.items.length;
      if (deleted) saveReview();
      return json(res, 200, { ok: true, deleted });
    }

    if (p === '/api/search' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 64 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const query = String(d.query || '').trim();
      if (!query) return json(res, 400, { ok: false, erro: 'Informe um termo de busca' });
      const rawType = String(d.type || 'video').trim().toLowerCase();
      const type = ['video', 'playlist', 'video_playlist', 'channel', 'all'].includes(rawType) ? rawType : 'video';
      const limit = Math.max(1, Math.min(150, Number(d.limit) || 50));

      const spMap = {
        video: 'EgIQAQ%3D%3D',
        playlist: 'EgIQAw%3D%3D',
        channel: 'EgIQAg%3D%3D'
      };
      let searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      if (spMap[type]) searchUrl += `&sp=${spMap[type]}`;

      const fetchLimit = type === 'video_playlist' ? Math.min(180, Math.ceil(limit * 1.3)) : limit;
      let rawEntries = [];
      try {
        rawEntries = await runYtDlp(searchUrl, fetchLimit);
      } catch (err) {
        return json(res, 502, { ok: false, erro: (err && err.message) || 'Falha na busca via yt-dlp' });
      }

      // Constrói mapas de itens já conhecidos na base local
      const gradeIds = new Set();
      const lista = getListaData();
      for (const ch of (lista.channels || [])) {
        for (const v of (ch.videos || [])) {
          if (v && v.id) gradeIds.add(String(v.id));
        }
      }
      const revIds = new Set((reviewData.items || []).map(x => String(x.id || '')).filter(Boolean));
      const ignIds = new Set((ignoredData.items || []).map(x => String(x.id || '')).filter(Boolean));

      const normFonteKey = (uStr) => {
        const s = String(uStr || '').trim();
        if (!s) return '';
        const listM = s.match(/[?&]list=([A-Za-z0-9_-]+)/i);
        if (listM) return 'list:' + listM[1];
        const chM = s.match(/youtube\.com\/(channel\/[^/?#]+|@[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)/i);
        if (chM) return 'ch:' + chM[1].toLowerCase().replace(/\/+$/, '');
        return s.toLowerCase().replace(/\/+$/, '');
      };
      const fonteKeys = new Set();
      for (const src of (fontesData.sources || [])) {
        const k = normFonteKey(src && src.url);
        if (k) fonteKeys.add(k);
      }

      const fmtCompactNum = (n) => {
        const num = Number(n) || 0;
        if (num <= 0) return '';
        if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
        if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
        return String(num);
      };

      const seen = new Set();
      const items = [];
      for (const e of rawEntries) {
        if (!e || typeof e !== 'object') continue;
        const rawUrl = String(e.url || e.webpage_url || '').trim();
        const id = String(e.id || '').trim();
        if (!id && !rawUrl) continue;

        let itemType = 'video';
        if (/[?&]list=/i.test(rawUrl) || e.ie_key === 'YoutubeTab' && /[?&]list=/i.test(rawUrl) || (type === 'playlist' && !/watch\?v=/i.test(rawUrl))) {
          itemType = 'playlist';
        } else if (/youtube\.com\/(channel\/|@|c\/|user\/)/i.test(rawUrl) || (type === 'channel' && !/watch\?v=/i.test(rawUrl) && !/[?&]list=/i.test(rawUrl))) {
          itemType = 'channel';
        } else if (e._type === 'playlist' && !/watch\?v=/i.test(rawUrl)) {
          itemType = 'playlist';
        }

        if (type === 'video_playlist') {
          if (itemType !== 'video' && itemType !== 'playlist') continue;
        } else if (type !== 'all' && itemType !== type) {
          continue;
        }

        let canonicalUrl = rawUrl;
        if (itemType === 'video') {
          canonicalUrl = id ? `https://www.youtube.com/watch?v=${id}` : rawUrl;
        } else if (itemType === 'playlist') {
          if (!/^https?:\/\//i.test(canonicalUrl) && id) canonicalUrl = `https://www.youtube.com/playlist?list=${id}`;
        } else if (itemType === 'channel') {
          if (!/^https?:\/\//i.test(canonicalUrl) && id) {
            canonicalUrl = id.startsWith('@') ? `https://www.youtube.com/${id}` : `https://www.youtube.com/channel/${id}`;
          }
        }

        const dedupKey = itemType + ':' + (id || canonicalUrl);
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const dur = itemType === 'video' ? (Number(e.duration) || 0) : 0;
        const durStr = itemType === 'video' ? String(e.duration_string || (dur > 0 ? formatDuration(dur) : '')) : '';
        const followerCount = itemType === 'channel' ? (Number(e.channel_follower_count || e.follower_count || 0) || 0) : 0;

        let localStatus = 'novo';
        if (itemType === 'video') {
          if (gradeIds.has(id)) localStatus = 'grade';
          else if (revIds.has(id)) localStatus = 'revisao';
          else if (ignIds.has(id)) localStatus = 'ignorado';
        } else {
          const fk = normFonteKey(canonicalUrl) || (itemType === 'playlist' && id ? 'list:' + id : '');
          if (fk && fonteKeys.has(fk)) localStatus = 'fonte';
        }

        items.push({
          id: id || canonicalUrl,
          type: itemType,
          title: String(e.title || e.channel || e.uploader || id || canonicalUrl).trim(),
          url: canonicalUrl,
          duration: dur,
          duration_string: durStr,
          playlist_count: 0,
          follower_count: followerCount,
          channel: String(e.channel || e.uploader || (itemType === 'channel' ? (e.title || '') : '')).trim(),
          channel_url: String(e.channel_url || e.uploader_url || '').trim(),
          view_count: Number(e.view_count) || 0,
          is_live: !!(e.is_live || e.live_status === 'is_live'),
          localStatus
        });
        if (items.length >= limit) break;
      }

      return json(res, 200, { ok: true, query, type, limit, count: items.length, items });
    }

    if (p === '/api/search/check-embed' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 128 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map(x => String(x || '').trim()).filter(Boolean))].slice(0, 150);
      if (!ids.length) return json(res, 200, { ok: true, results: {} });

      const results = {};
      let idx = 0;
      const concurrency = 10;
      async function worker() {
        while (idx < ids.length) {
          const vid = ids[idx++];
          try {
            const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&format=json`;
            const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
            if (r.ok) results[vid] = 'OK';
            else if (r.status === 404) results[vid] = 'OFFLINE';
            else if (r.status === 401 || r.status === 403) results[vid] = 'EMBED_BLOCKED';
            else results[vid] = 'OK';
          } catch (e) {
            results[vid] = 'OK';
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, () => worker()));
      return json(res, 200, { ok: true, results });
    }

    if (p === '/api/search/playlist-counts' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 128 * 1024);
      let d = {};
      try { d = JSON.parse(corpo || '{}') || {}; } catch (e) { return json(res, 400, { ok: false, erro: 'JSON inválido' }); }
      const playlists = (Array.isArray(d.playlists) ? d.playlists : [])
        .filter(x => x && x.id && x.url)
        .slice(0, 60);
      if (!playlists.length) return json(res, 200, { ok: true, counts: {} });

      const counts = {};
      let idx = 0;
      const concurrency = 4;
      async function worker() {
        while (idx < playlists.length) {
          const pl = playlists[idx++];
          try {
            const meta = await runYtDlpMeta(pl.url);
            if (meta && meta.playlistCount > 0) counts[pl.id] = meta.playlistCount;
          } catch (e) {}
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, playlists.length) }, () => worker()));
      return json(res, 200, { ok: true, counts });
    }

    return json(res, 404, { ok: false, erro: 'rota não encontrada' });
  }

  function getSnapshot() {
    return {
      fontes: fontesData,
      review: reviewData,
      ignored: ignoredData
    };
  }

  function importFontes(data, mode) {
    const incoming = Array.isArray(data) ? data : (Array.isArray(data && data.sources) ? data.sources : []);
    if (mode === 'replace') {
      createFileSnapshot(FONTES_FILE, 'replace-fontes', log);
      fontesData = {
        autoSync: normalizeAutoSync((data && data.autoSync) || fontesData.autoSync),
        globalRules: Array.isArray(data && data.globalRules) ? data.globalRules : (fontesData.globalRules || []),
        lastSyncLog: fontesData.lastSyncLog || null,
        sources: incoming
      };
      saveFontes();
      return { added: incoming.length, skipped: 0, total: incoming.length };
    }
    const urlMap = new Map((fontesData.sources || []).map(s => [s.url, s]));
    let added = 0, updated = 0, skipped = 0;
    for (const s of incoming) {
      if (!s || !s.url) continue;
      const existing = urlMap.get(s.url);
      if (existing) {
        if (mode === 'update') {
          Object.assign(existing, s, { id: existing.id });
          updated++;
        } else {
          skipped++;
        }
        continue;
      }
      const created = { ...s, id: s.id || ('src_' + crypto.randomBytes(5).toString('hex')) };
      fontesData.sources.push(created);
      urlMap.set(s.url, created);
      added++;
    }
    if (added || updated) saveFontes();
    return { added, updated, skipped, total: fontesData.sources.length };
  }

  function importReviewAndIgnored({ review, ignored }, mode) {
    const revMode = typeof mode === 'object' && mode ? mode.review : mode;
    const igMode = typeof mode === 'object' && mode ? mode.ignored : mode;
    let reviewAdded = 0, ignoredAdded = 0;
    if (review && Array.isArray(review.items)) {
      if (revMode === 'replace') {
        createFileSnapshot(REVIEW_FILE, 'replace-review', log);
        reviewData = { items: review.items };
        reviewAdded = review.items.length;
      } else {
        const seen = new Map((reviewData.items || []).map(x => [x.id, x]));
        for (const it of review.items) {
          if (!it || !it.id) continue;
          const existing = seen.get(it.id);
          if (existing) {
            if (revMode === 'update') Object.assign(existing, it);
            continue;
          }
          reviewData.items.push(it);
          seen.set(it.id, it);
          reviewAdded++;
        }
      }
      saveReview();
    }
    if (ignored && Array.isArray(ignored.items)) {
      if (igMode === 'replace') {
        createFileSnapshot(IGNORED_FILE, 'replace-ignored', log);
        ignoredData = { items: ignored.items };
        ignoredAdded = ignored.items.length;
      } else {
        const seen = new Map((ignoredData.items || []).map(x => [x.id, x]));
        for (const it of ignored.items) {
          if (!it || !it.id) continue;
          const existing = seen.get(it.id);
          if (existing) {
            if (igMode === 'update') Object.assign(existing, it);
            continue;
          }
          ignoredData.items.push(it);
          seen.set(it.id, it);
          ignoredAdded++;
        }
      }
      saveIgnored();
    }
    return { reviewAdded, ignoredAdded };
  }

  return { handleApi, getSnapshot, importFontes, importReviewAndIgnored, pruneDeadIds };
}

module.exports = { createFontesManager, createFileSnapshot, preserveCorruptFile };
