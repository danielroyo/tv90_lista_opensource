'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function normText(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function readJsonSafe(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {}
  return fallback;
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(file + '.tmp', file);
}

function createFontesManager({ dataDir, getListaData, addVideosToLista, runYtDlp, formatDuration, log }) {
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
  });
  fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
  if (!Array.isArray(fontesData.globalRules)) fontesData.globalRules = [];
  let reviewData = readJsonSafe(REVIEW_FILE, { items: [] });
  let ignoredData = readJsonSafe(IGNORED_FILE, { items: [] });
  let deadData = readJsonSafe(DEAD_FILE, { checkedAt: null, deadIds: [] });

  const saveFontes = () => { try { writeJsonAtomic(FONTES_FILE, fontesData); } catch (e) { log('erro salvar fontes:', e.message); } };
  const saveReview = () => { try { writeJsonAtomic(REVIEW_FILE, reviewData); } catch (e) { log('erro salvar review:', e.message); } };
  const saveIgnored = () => { try { writeJsonAtomic(IGNORED_FILE, ignoredData); } catch (e) { log('erro salvar ignorados:', e.message); } };
  const saveDead = () => { try { writeJsonAtomic(DEAD_FILE, deadData); } catch (e) { log('erro salvar dead:', e.message); } };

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

  async function syncSources(sourceId) {
    if (syncStatus.running) return false;
    const targets = sourceId
      ? (fontesData.sources || []).filter(s => s.id === sourceId)
      : (fontesData.sources || []).filter(s => s.enabled !== false);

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
      if (!sourceId) {
        fontesData.autoSync = normalizeAutoSync(fontesData.autoSync);
        fontesData.autoSync.lastRun = finIso;
      }
      fontesData.lastSyncLog = { at: finIso, sourceId: sourceId || null, items: logItems };
      saveFontes();
      saveReview();
      syncStatus.running = false;
      syncStatus.currentSource = '';
      syncStatus.finishedAt = finIso;
      log(`sync concluído: +${syncStatus.added} em revisão, ${syncStatus.skipped} conhecidos, ${syncStatus.skippedDuration} curtos`);
    })();

    return true;
  }

  // Scheduler automático por dias da semana + horário exato (checa a cada 1 min)
  setInterval(() => {
    const cfg = normalizeAutoSync(fontesData.autoSync);
    if (!cfg.enabled || syncStatus.running || !cfg.days.length) return;
    const now = new Date();
    if (!cfg.days.includes(now.getDay())) return;
    const [hh, mm] = String(cfg.time || '03:00').split(':').map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const targetMin = (Number.isFinite(hh) ? hh : 3) * 60 + (Number.isFinite(mm) ? mm : 0);
    if (nowMin < targetMin) return;
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (cfg.lastScheduledDate === ymd) return;
    fontesData.autoSync = { ...cfg, lastScheduledDate: ymd };
    saveFontes();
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
    let changed = nextDead.length !== prevDead.length;
    if (changed) {
      deadData.deadIds = nextDead;
    }
    if (!nextDead.length && !deadStatus.running && deadData.checkedAt) {
      deadData.checkedAt = null;
      changed = true;
    }
    if (!deadStatus.running) {
      deadStatus.deadIds = nextDead;
      deadStatus.deadCount = nextDead.length;
      if (!nextDead.length) deadStatus.checkedAt = null;
    }
    if (changed) saveDead();
    return nextDead;
  }

  async function startDeadCheck() {
    if (deadStatus.running) return false;
    const lista = getListaData();
    const idSet = new Set();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) if (v && v.id) idSet.add(v.id);
    }
    const ids = [...idSet];
    const deadFound = [];
    deadStatus = {
      running: true,
      checked: 0,
      total: ids.length,
      deadCount: 0,
      deadIds: [],
      checkedAt: null
    };

    (async () => {
      let cursor = 0;
      const concurrency = 12;
      async function worker() {
        while (cursor < ids.length) {
          const idx = cursor++;
          const vid = ids[idx];
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 6000);
          try {
            const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&format=json`;
            const r = await fetch(url, { signal: ctrl.signal });
            if (r.status === 401 || r.status === 403 || r.status === 404) {
              deadFound.push(vid);
              deadStatus.deadCount = deadFound.length;
            }
          } catch (e) {
            // Ignora erro transitório de rede para não dar falso positivo
          } finally {
            clearTimeout(t);
          }
          deadStatus.checked++;
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
      const nowIso = new Date().toISOString();
      deadData = { checkedAt: nowIso, deadIds: deadFound };
      saveDead();
      deadStatus = {
        running: false,
        checked: ids.length,
        total: ids.length,
        deadCount: deadFound.length,
        deadIds: deadFound,
        checkedAt: nowIso
      };
      log(`checagem de links concluída: ${deadFound.length} indisponíveis de ${ids.length}`);
    })();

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
        rules: Array.isArray(d.rules) ? d.rules : []
      };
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
      const started = await syncSources(d.sourceId || null);
      return json(res, started ? 202 : 200, { ok: true, started, syncStatus });
    }
    if (p.startsWith('/api/fontes/')) {
      const id = decodeURIComponent(p.slice('/api/fontes/'.length));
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
    if (p === '/api/review/approve' && req.method === 'POST') {
      const corpo = await lerCorpo(req, 4 * 1024 * 1024);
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
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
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
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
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
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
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
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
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

module.exports = { createFontesManager };
