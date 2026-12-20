'use strict';

const { HttpError } = require('../http/body');
const { isValidYouTubeId, DEAD_LINK_MAX_STRIKES } = require('../config/constants');

function createDeadLinksService({ listaRepo, fontesRepo, ytdlpService, log }) {
  const initialDead = fontesRepo.getDead();

  let deadStatus = {
    running: false,
    checked: 0,
    total: 0,
    deadCount: (initialDead.deadIds || []).length,
    deadIds: initialDead.deadIds || [],
    reasons: initialDead.reasons || {},
    checkedAt: initialDead.checkedAt || null
  };

  let deadCancelRequested = false;
  const deadActiveControllers = new Set();

  function syncStatusFromData() {
    const deadData = fontesRepo.getDead();
    if (!deadStatus.running) {
      deadStatus.deadIds = deadData.deadIds;
      deadStatus.reasons = deadData.reasons;
      deadStatus.deadCount = deadData.deadIds.length;
      deadStatus.checkedAt = deadData.checkedAt;
    }
  }

  function pruneDeadIds() {
    const lista = listaRepo.getData();
    const present = new Set();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) {
        if (v && v.id) present.add(v.id);
      }
    }

    const deadData = fontesRepo.getDead();
    const prevDead = Array.isArray(deadData.deadIds) ? deadData.deadIds : [];
    const nextDead = prevDead.filter(id => present.has(id));

    const prevReasons = deadData.reasons || {};
    const nextReasons = {};
    for (const id of nextDead) {
      if (prevReasons[id]) nextReasons[id] = prevReasons[id];
    }

    const prevStrikes = deadData.strikes || {};
    const nextStrikes = {};
    for (const [id, info] of Object.entries(prevStrikes)) {
      if (present.has(id) && !nextReasons[id]) nextStrikes[id] = info;
    }

    let changed = nextDead.length !== prevDead.length
      || Object.keys(prevReasons).length !== Object.keys(nextReasons).length
      || Object.keys(prevStrikes).length !== Object.keys(nextStrikes).length;

    if (changed) {
      deadData.deadIds = nextDead;
      deadData.reasons = nextReasons;
      deadData.strikes = nextStrikes;
    }

    if (!nextDead.length && !deadStatus.running && deadData.checkedAt) {
      deadData.checkedAt = null;
      changed = true;
    }

    syncStatusFromData();
    if (changed) {
      fontesRepo.saveDead({ silent: true });
    }
    return nextDead;
  }

  async function startDeadCheck() {
    if (deadStatus.running) return false;
    deadCancelRequested = false;
    deadActiveControllers.clear();

    const lista = listaRepo.getData();
    const idSet = new Set();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) {
        if (v && v.id) idSet.add(v.id);
      }
    }
    const ids = [...idSet];
    const deadFound = [];
    const deadFoundSet = new Set();
    const okIds = new Set();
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
          const vid = ids[cursor++];
          const ctrl = new AbortController();
          deadActiveControllers.add(ctrl);
          const timer = setTimeout(() => ctrl.abort(), 6000);
          try {
            const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&format=json`;
            const r = await ytdlpService.fetchImpl(url, { signal: ctrl.signal });
            if (r.status === 401 || r.status === 403 || r.status === 404) {
              deadFound.push(vid);
              deadFoundSet.add(vid);
              deadReasons[vid] = r.status === 404 ? 'OFFLINE' : 'EMBED_BLOCKED';
              deadStatus.deadCount = deadFound.length;
            } else if (r.ok) {
              okIds.add(vid);
            }
          } catch (e) {
            // Erro transitório de rede ou cancelamento: ignora para evitar falso positivo
          } finally {
            clearTimeout(timer);
            deadActiveControllers.delete(ctrl);
          }
          deadStatus.checked++;
        }
      }

      await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
      const nowIso = new Date().toISOString();
      const currentDead = fontesRepo.getDead() || {};
      const mergedDeadSet = new Set();
      const mergedReasons = {};
      const currentReasons = currentDead.reasons || {};

      for (const vid of (currentDead.deadIds || [])) {
        if (!okIds.has(vid)) {
          mergedDeadSet.add(vid);
          if (currentReasons[vid]) mergedReasons[vid] = currentReasons[vid];
        }
      }
      for (const vid of deadFound) {
        mergedDeadSet.add(vid);
        if (deadReasons[vid]) mergedReasons[vid] = deadReasons[vid];
      }
      const mergedStrikes = { ...(currentDead.strikes || {}) };
      for (const vid of okIds) delete mergedStrikes[vid];
      for (const vid of deadFoundSet) delete mergedStrikes[vid];

      const mergedDeadIds = [...mergedDeadSet];
      fontesRepo.setDead({
        checkedAt: nowIso,
        deadIds: mergedDeadIds,
        reasons: mergedReasons,
        strikes: mergedStrikes
      });
      await fontesRepo.saveDead({ silent: true });

      const wasCancelled = deadCancelRequested;
      deadCancelRequested = false;
      deadStatus = {
        running: false,
        cancelled: wasCancelled,
        checked: deadStatus.checked,
        total: ids.length,
        deadCount: mergedDeadIds.length,
        deadIds: mergedDeadIds,
        reasons: mergedReasons,
        checkedAt: nowIso
      };
      log(`checagem de links ${wasCancelled ? 'interrompida' : 'concluída'}: ${deadFound.length} novos erros (${mergedDeadIds.length} total) de ${deadStatus.checked}/${ids.length}`);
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

  async function reportDeadVideo({ id, reason }) {
    const vid = String(id || '').trim();
    if (!isValidYouTubeId(vid)) {
      throw new HttpError(400, 'ID inválido');
    }

    const deadData = fontesRepo.getDead();
    if (deadData.deadIds.includes(vid)) {
      return {
        ok: true,
        id: vid,
        dead: true,
        quarantined: false,
        reason: deadData.reasons[vid] || 'OFFLINE'
      };
    }

    const rawReason = String(reason || '').trim();
    const hasHardPlayerCode = /\b(100|101|150|153)\b|embed|offline/i.test(rawReason);
    const isTransientHint = /(timeout|travado|duration=0)/i.test(rawReason) && !hasHardPlayerCode;
    const inferredFlag = /(101|150|153|embed)/i.test(rawReason) ? 'EMBED_BLOCKED' : 'OFFLINE';

    // Verifica via oEmbed se o vídeo realmente caiu (404) ou bloqueou embed (401/403)
    const probe = await ytdlpService.fetchYouTubeOEmbedStatus(vid, 5000);
    if (probe.status === 'OFFLINE' || probe.status === 'EMBED_BLOCKED') {
      if (!deadData.deadIds.includes(vid)) deadData.deadIds.push(vid);
      deadData.reasons[vid] = probe.status;
      delete deadData.strikes[vid];
      if (!deadData.checkedAt) deadData.checkedAt = new Date().toISOString();
      await fontesRepo.saveDead();
      syncStatusFromData();
      return {
        ok: true,
        id: vid,
        dead: true,
        quarantined: false,
        reason: probe.status
      };
    }

    // Timeout transitório de rede isolado não penaliza nem bane o vídeo
    if (isTransientHint) {
      return {
        ok: true,
        id: vid,
        dead: false,
        quarantined: false,
        ignoredTransient: true,
        reason: null
      };
    }

    // Quarentena inteligente: exige N falhas reais antes de promover a deadIds
    const prev = deadData.strikes[vid] || { count: 0 };
    const nextCount = (Number(prev.count) || 0) + 1;
    const nowIso = new Date().toISOString();

    if (nextCount >= DEAD_LINK_MAX_STRIKES) {
      if (!deadData.deadIds.includes(vid)) deadData.deadIds.push(vid);
      deadData.reasons[vid] = inferredFlag;
      delete deadData.strikes[vid];
      if (!deadData.checkedAt) deadData.checkedAt = nowIso;
      await fontesRepo.saveDead();
      syncStatusFromData();
      return {
        ok: true,
        id: vid,
        dead: true,
        quarantined: false,
        strikes: nextCount,
        reason: inferredFlag
      };
    }

    deadData.strikes[vid] = {
      count: nextCount,
      reason: inferredFlag,
      updatedAt: nowIso
    };
    await fontesRepo.saveDead();
    return {
      ok: true,
      id: vid,
      dead: false,
      quarantined: true,
      strikes: nextCount,
      maxStrikes: DEAD_LINK_MAX_STRIKES,
      reason: inferredFlag
    };
  }

  function getStatus() {
    if (!deadStatus.running) pruneDeadIds();
    return deadStatus;
  }

  return {
    getStatus,
    pruneDeadIds,
    startDeadCheck,
    cancelDeadCheck,
    reportDeadVideo
  };
}

module.exports = { createDeadLinksService };
