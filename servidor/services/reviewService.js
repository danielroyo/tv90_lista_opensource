'use strict';

const crypto = require('crypto');
const { HttpError } = require('../http/body');
const { DEFAULT_HORARIOS, VALID_HORARIOS, formatDuration, videoDupKey } = require('../config/constants');

function createReviewService({ listaRepo, fontesRepo, addVideosToLista }) {
  function getQueues() {
    return {
      pending: fontesRepo.getReview().items || [],
      ignored: fontesRepo.getIgnored().items || []
    };
  }

  async function importToReview(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const items = Array.isArray(d.items) ? d.items : [];
    if (!items.length) throw new HttpError(400, 'Nenhum item enviado para revisão');

    const includeOtherSchedule = !!d.includeOtherSchedule;
    const sourceName = String(d.sourceName || '').trim() || `Importação · ${new Date().toLocaleDateString('pt-BR')}`;
    const sourceId = 'import_' + crypto.randomBytes(4).toString('hex');

    const exactGradeKeys = new Set();
    const gradeById = new Map();
    const lista = listaRepo.getData();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) {
        if (!v || !v.id) continue;
        exactGradeKeys.add(videoDupKey(v.id, ch.canal, v.dia, v.horarios));
        const hrsLabel = (Array.isArray(v.horarios) && v.horarios.length ? v.horarios : DEFAULT_HORARIOS).join(',');
        const desc = `${ch.canal} (${v.dia || 'TODOS'} · ${hrsLabel})`;
        if (!gradeById.has(v.id)) gradeById.set(v.id, []);
        gradeById.get(v.id).push(desc);
      }
    }

    const reviewData = fontesRepo.getReview();
    const ignoredData = fontesRepo.getIgnored();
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
        : [...DEFAULT_HORARIOS];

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
      await fontesRepo.saveReview();
    }
    return { ok: true, added: toAdd.length, skipped, flagged, sourceName };
  }

  async function bulkPatch(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    const patch = d.patch && typeof d.patch === 'object' ? d.patch : {};
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');

    const reviewData = fontesRepo.getReview();
    let updated = 0;
    for (const it of (reviewData.items || [])) {
      if (!it || !ids.has(it.id)) continue;
      if (typeof patch.canal === 'string' && patch.canal.trim()) it.canal = patch.canal.trim();
      if (typeof patch.dia === 'string' && patch.dia.trim()) it.dia = patch.dia.trim();
      if (typeof patch.show_name === 'string' && patch.show_name.trim()) it.show_name = patch.show_name.trim();
      if (patch.tipo === '__none__') it.tipo = '';
      else if (typeof patch.tipo === 'string' && patch.tipo.trim()) it.tipo = patch.tipo.trim().toLowerCase();
      if (patch.horariosChanges && typeof patch.horariosChanges === 'object') {
        const curSet = new Set(Array.isArray(it.horarios) && it.horarios.length ? it.horarios : DEFAULT_HORARIOS);
        for (const h of VALID_HORARIOS) {
          const act = patch.horariosChanges[h];
          if (act === 'add') curSet.add(h);
          else if (act === 'remove') curSet.delete(h);
        }
        it.horarios = VALID_HORARIOS.filter(h => curSet.has(h));
      }
      if (typeof patch.kids === 'boolean') it.kids = patch.kids;
      if (typeof patch.musica === 'boolean') it.musica = patch.musica;
      updated++;
    }
    if (updated) await fontesRepo.saveReview();
    return { ok: true, updated };
  }

  async function approve(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const items = Array.isArray(d.items) ? d.items : [];
    if (!items.length) throw new HttpError(400, 'Nenhum item selecionado');

    const resAdd = await addVideosToLista(items);
    const idsDone = new Set(items.map(x => String((x && x.id) || '').trim()).filter(Boolean));
    const reviewData = fontesRepo.getReview();
    const ignoredData = fontesRepo.getIgnored();
    reviewData.items = (reviewData.items || []).filter(x => !idsDone.has(x.id));
    ignoredData.items = (ignoredData.items || []).filter(x => !idsDone.has(x.id));
    await Promise.all([fontesRepo.saveReview(), fontesRepo.saveIgnored()]);
    return { ok: true, added: resAdd.added.length, skipped: resAdd.skipped.length };
  }

  async function ignore(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');

    const reviewData = fontesRepo.getReview();
    const ignoredData = fontesRepo.getIgnored();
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
    await Promise.all([fontesRepo.saveReview(), fontesRepo.saveIgnored()]);
    return { ok: true, moved };
  }

  async function restore(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');

    const reviewData = fontesRepo.getReview();
    const ignoredData = fontesRepo.getIgnored();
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
    await Promise.all([fontesRepo.saveReview(), fontesRepo.saveIgnored()]);
    return { ok: true, restored };
  }

  async function deleteIgnored(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');

    const ignoredData = fontesRepo.getIgnored();
    const before = (ignoredData.items || []).length;
    ignoredData.items = (ignoredData.items || []).filter(x => !ids.has(x.id));
    const deleted = before - ignoredData.items.length;
    if (deleted) await fontesRepo.saveIgnored();
    return { ok: true, deleted };
  }

  async function deletePending(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = new Set(Array.isArray(d.ids) ? d.ids.map(String) : []);
    if (!ids.size) throw new HttpError(400, 'Nenhum ID informado');

    const reviewData = fontesRepo.getReview();
    const before = (reviewData.items || []).length;
    reviewData.items = (reviewData.items || []).filter(x => !ids.has(x.id));
    const deleted = before - reviewData.items.length;
    if (deleted) await fontesRepo.saveReview();
    return { ok: true, deleted };
  }

  async function importReviewAndIgnored({ review, ignored }, mode) {
    const revMode = typeof mode === 'object' && mode ? mode.review : mode;
    const igMode = typeof mode === 'object' && mode ? mode.ignored : mode;
    let reviewAdded = 0;
    let ignoredAdded = 0;

    if (review && Array.isArray(review.items)) {
      if (revMode === 'replace') {
        await fontesRepo.snapshotReview('replace-review');
        fontesRepo.setReview({ items: review.items });
        reviewAdded = review.items.length;
      } else {
        const reviewData = fontesRepo.getReview();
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
      await fontesRepo.saveReview();
    }

    if (ignored && Array.isArray(ignored.items)) {
      if (igMode === 'replace') {
        await fontesRepo.snapshotIgnored('replace-ignored');
        fontesRepo.setIgnored({ items: ignored.items });
        ignoredAdded = ignored.items.length;
      } else {
        const ignoredData = fontesRepo.getIgnored();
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
      await fontesRepo.saveIgnored();
    }

    return { reviewAdded, ignoredAdded };
  }

  return {
    getQueues,
    importToReview,
    bulkPatch,
    approve,
    ignore,
    restore,
    deleteIgnored,
    deletePending,
    importReviewAndIgnored
  };
}

module.exports = { createReviewService };
