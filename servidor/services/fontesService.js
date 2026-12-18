'use strict';

const crypto = require('crypto');
const { HttpError } = require('../http/body');
const {
  DEFAULT_HORARIOS,
  normText,
  formatDuration,
  isValidYouTubeId,
  isAllowedYouTubeUrl
} = require('../config/constants');

function createFontesService({ listaRepo, fontesRepo, ytdlpService, programasService, log }) {
  let metaRefreshing = false;

  let syncStatus = {
    running: false,
    done: 0,
    total: 0,
    currentSource: '',
    added: 0,
    skipped: 0,
    skippedDuration: 0,
    errors: [],
    finishedAt: null
  };

  function collectKnownIds() {
    const known = new Set();
    const lista = listaRepo.getData();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) if (v && v.id) known.add(v.id);
    }
    for (const r of (fontesRepo.getReview().items || [])) if (r && r.id) known.add(r.id);
    for (const ig of (fontesRepo.getIgnored().items || [])) if (ig && ig.id) known.add(ig.id);
    return known;
  }

  function applyKeywordRules(title, src) {
    const fontesData = fontesRepo.getFontes();
    const res = {
      canal: src.canal || 'SBT',
      dia: src.dia || 'TODOS',
      horarios: Array.isArray(src.horarios) && src.horarios.length ? [...src.horarios] : [...DEFAULT_HORARIOS],
      kids: !!src.kids,
      musica: !!src.musica,
      show_name: src.show_name || ''
    };
    const tNorm = normText(title);
    const matchList = [...(src.rules || []), ...(fontesData.globalRules || [])];
    let matchedRule = false;
    for (const rule of matchList) {
      if (!rule || !rule.keyword) continue;
      if (tNorm.includes(normText(rule.keyword))) {
        if (rule.canal) res.canal = rule.canal;
        if (rule.show_name) res.show_name = rule.show_name;
        if (typeof rule.kids === 'boolean') res.kids = rule.kids;
        if (typeof rule.musica === 'boolean') res.musica = rule.musica;
        matchedRule = true;
        break;
      }
    }
    // Fallback inteligente pelo catálogo programas.json (apenas onde não há regra explícita)
    if (programasService && typeof programasService.matchFromCatalog === 'function') {
      const cat = programasService.matchFromCatalog(title, {
        canal: res.canal,
        showName: res.show_name
      });
      if (cat) {
        if ((!res.canal || res.canal === 'UNKNOWN') && cat.emissora) res.canal = cat.emissora;
        if (!res.show_name && cat.nome) res.show_name = cat.nome;
        if (!matchedRule) {
          if (cat.dia && cat.dia !== 'UNKNOWN' && (!src.dia || src.dia === 'TODOS' || src.dia === 'UNKNOWN')) {
            res.dia = cat.dia;
          }
          if (Array.isArray(cat.horarios) && cat.horarios.length && (!Array.isArray(src.horarios) || !src.horarios.length)) {
            res.horarios = [...cat.horarios];
          }
          if (cat.tipo) res.tipo = cat.tipo;
          if (cat.kids && !src.kids) res.kids = true;
        }
      }
    }
    return res;
  }

  async function refreshSourceMeta(src) {
    if (!src || !src.url) return false;
    const meta = await ytdlpService.runYtDlpMeta(src.url);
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
      await fontesRepo.saveFontes({ silent: true });
    })().catch((err) => {
      log('erro refreshMetaBatch:', (err && err.message) || err);
    }).finally(() => {
      metaRefreshing = false;
    });
    return true;
  }

  async function syncSources(sourceIdsOrId) {
    if (syncStatus.running) return false;
    const fontesData = fontesRepo.getFontes();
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
      const reviewData = fontesRepo.getReview();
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
          const entries = await ytdlpService.runYtDlp(src.url, limit);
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
            const vid = String((e && e.id) || '').trim();
            if (!isValidYouTubeId(vid)) continue;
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
        fontesData.autoSync = fontesRepo.normalizeAutoSync(fontesData.autoSync);
        fontesData.autoSync.lastRun = finIso;
      }
      fontesData.lastSyncLog = {
        at: finIso,
        sourceId: Array.isArray(sourceIdsOrId) ? null : (sourceIdsOrId || null),
        items: logItems
      };
      await Promise.all([
        fontesRepo.saveFontes({ silent: true }),
        fontesRepo.saveReview({ silent: true })
      ]);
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

  const schedulerInterval = setInterval(() => {
    const fontesData = fontesRepo.getFontes();
    const now = new Date();
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    if (fontesData.lastMetaRefreshDate !== ymd && !metaRefreshing && (fontesData.sources || []).length) {
      const cutoff = Date.now() - 24 * 3600 * 1000;
      const stale = (fontesData.sources || []).filter(s => !s.metaUpdatedAt || Date.parse(s.metaUpdatedAt) < cutoff);
      fontesData.lastMetaRefreshDate = ymd;
      fontesRepo.saveFontes({ silent: true });
      if (stale.length) refreshMetaBatch(stale);
    }

    const cfg = fontesRepo.normalizeAutoSync(fontesData.autoSync);
    if (!cfg.enabled || syncStatus.running || !cfg.days.length) return;
    if (!cfg.days.includes(now.getDay())) return;
    const [hh, mm] = String(cfg.time || '03:00').split(':').map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const targetMin = (Number.isFinite(hh) ? hh : 3) * 60 + (Number.isFinite(mm) ? mm : 0);
    if (nowMin < targetMin) return;
    if (cfg.lastScheduledDate === ymd) return;
    fontesData.autoSync = { ...cfg, lastScheduledDate: ymd };
    fontesRepo.saveFontes({ silent: true });
    log(`iniciando auto-sync agendado (${ymd} ${cfg.time})`);
    syncSources();
  }, 60 * 1000);
  if (schedulerInterval.unref) schedulerInterval.unref();

  function dispose() {
    clearInterval(schedulerInterval);
  }

  function getOverview() {
    const fontesData = fontesRepo.getFontes();
    const pendingItems = fontesRepo.getReview().items || [];
    const ignoredItems = fontesRepo.getIgnored().items || [];
    const bySource = {};
    const inc = (key, field) => {
      if (!key) return;
      if (!bySource[key]) bySource[key] = { pending: 0, ignored: 0 };
      bySource[key][field]++;
    };
    for (const it of pendingItems) {
      if (it) inc(it.sourceId || it.sourceName, 'pending');
    }
    for (const it of ignoredItems) {
      if (it) inc(it.sourceId || it.sourceName, 'ignored');
    }

    return {
      autoSync: fontesRepo.normalizeAutoSync(fontesData.autoSync),
      globalRules: fontesData.globalRules || [],
      lastSyncLog: fontesData.lastSyncLog || null,
      sources: fontesData.sources || [],
      syncStatus,
      reviewCounts: {
        pendingTotal: pendingItems.length,
        ignoredTotal: ignoredItems.length,
        bySource
      }
    };
  }

  async function createSource(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const url = String(d.url || '').trim();
    if (!isAllowedYouTubeUrl(url)) {
      throw new HttpError(400, 'URL inválida (apenas domínios do YouTube são permitidos)');
    }
    const src = {
      id: 'src_' + crypto.randomBytes(5).toString('hex'),
      name: String(d.name || url).trim(),
      url,
      canal: String(d.canal || 'SBT').trim(),
      dia: String(d.dia || 'TODOS').trim(),
      horarios: Array.isArray(d.horarios) && d.horarios.length ? d.horarios.map(String) : [...DEFAULT_HORARIOS],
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
    const fontesData = fontesRepo.getFontes();
    fontesData.sources.push(src);
    await fontesRepo.saveFontes();
    return { ok: true, source: src };
  }

  async function updateConfig(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const fontesData = fontesRepo.getFontes();
    const curAuto = fontesRepo.normalizeAutoSync(fontesData.autoSync);
    if (d.enabled !== undefined) curAuto.enabled = !!d.enabled;
    if (Array.isArray(d.days)) {
      curAuto.days = [...new Set(d.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
    }
    if (d.time !== undefined && /^\d{2}:\d{2}$/.test(String(d.time))) curAuto.time = String(d.time);
    fontesData.autoSync = curAuto;
    if (Array.isArray(d.globalRules)) fontesData.globalRules = d.globalRules;
    await fontesRepo.saveFontes();
    return { ok: true, autoSync: fontesData.autoSync, globalRules: fontesData.globalRules || [] };
  }

  async function triggerSync(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const target = Array.isArray(d.sourceIds) && d.sourceIds.length ? d.sourceIds : (d.sourceId || null);
    const started = await syncSources(target);
    return { started, syncStatus };
  }

  async function triggerRefreshMeta(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = Array.isArray(d.ids) && d.ids.length ? d.ids.map(String) : null;
    const fontesData = fontesRepo.getFontes();
    if (ids && ids.length === 1) {
      const src = (fontesData.sources || []).find(s => s.id === ids[0]);
      if (!src) throw new HttpError(404, 'Fonte não encontrada');
      await refreshSourceMeta(src);
      await fontesRepo.saveFontes();
      return { single: true, source: src };
    }
    const targets = ids
      ? (fontesData.sources || []).filter(s => ids.includes(s.id))
      : [...(fontesData.sources || [])];
    const started = refreshMetaBatch(targets);
    return { single: false, started };
  }

  async function bulkPatch(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');
    const fontesData = fontesRepo.getFontes();
    let updated = 0;
    for (const s of (fontesData.sources || [])) {
      if (!ids.has(s.id)) continue;
      if (d.enabled !== undefined) s.enabled = !!d.enabled;
      updated++;
    }
    if (updated) await fontesRepo.saveFontes();
    return { ok: true, updated };
  }

  async function bulkDelete(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');
    const fontesData = fontesRepo.getFontes();
    const before = (fontesData.sources || []).length;
    const next = (fontesData.sources || []).filter(s => !ids.has(s.id));
    const deleted = before - next.length;
    if (deleted) {
      await fontesRepo.snapshotFontes('bulk-delete-fontes');
      fontesData.sources = next;
      await fontesRepo.saveFontes();
    }
    return { ok: true, deleted };
  }

  async function updateSource(id, payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const fontesData = fontesRepo.getFontes();
    const idx = (fontesData.sources || []).findIndex(s => s.id === id);
    if (idx < 0) throw new HttpError(404, 'Fonte não encontrada');
    const cur = fontesData.sources[idx];

    if (d.url !== undefined) {
      const cleanUrl = String(d.url).trim();
      if (!isAllowedYouTubeUrl(cleanUrl)) {
        throw new HttpError(400, 'URL inválida (apenas domínios do YouTube são permitidos)');
      }
      cur.url = cleanUrl;
    }
    for (const k of ['name', 'canal', 'dia', 'show_name']) {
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
    await fontesRepo.saveFontes();
    return { ok: true, source: cur };
  }

  async function deleteSource(id) {
    const fontesData = fontesRepo.getFontes();
    const idx = (fontesData.sources || []).findIndex(s => s.id === id);
    if (idx < 0) throw new HttpError(404, 'Fonte não encontrada');
    fontesData.sources.splice(idx, 1);
    await fontesRepo.saveFontes();
    return { ok: true };
  }

  async function importFontes(data, mode) {
    const rawIncoming = Array.isArray(data) ? data : (Array.isArray(data && data.sources) ? data.sources : []);
    const incoming = rawIncoming.filter(s => s && s.url && isAllowedYouTubeUrl(s.url));
    const fontesData = fontesRepo.getFontes();

    if (mode === 'replace') {
      await fontesRepo.snapshotFontes('replace-fontes');
      fontesRepo.setFontes({
        autoSync: fontesRepo.normalizeAutoSync((data && data.autoSync) || fontesData.autoSync),
        globalRules: Array.isArray(data && data.globalRules) ? data.globalRules : (fontesData.globalRules || []),
        lastSyncLog: fontesData.lastSyncLog || null,
        sources: incoming
      });
      await fontesRepo.saveFontes();
      return { added: incoming.length, skipped: rawIncoming.length - incoming.length, total: incoming.length };
    }

    if (Array.isArray(data && data.globalRules) && data.globalRules.length) {
      if (mode === 'update') {
        fontesData.globalRules = data.globalRules;
      } else if (!fontesData.globalRules.length) {
        fontesData.globalRules = data.globalRules;
      }
    }

    const urlMap = new Map((fontesData.sources || []).map(s => [s.url, s]));
    let added = 0;
    let updated = 0;
    let skipped = rawIncoming.length - incoming.length;

    for (const s of incoming) {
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

    if (added || updated || (data && data.globalRules)) await fontesRepo.saveFontes();
    return { added, updated, skipped, total: fontesData.sources.length };
  }

  return {
    getOverview,
    createSource,
    updateConfig,
    triggerSync,
    triggerRefreshMeta,
    bulkPatch,
    bulkDelete,
    updateSource,
    deleteSource,
    importFontes,
    dispose
  };
}

module.exports = { createFontesService };
