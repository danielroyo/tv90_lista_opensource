'use strict';

const crypto = require('crypto');
const { HttpError } = require('../http/body');
const { DEFAULT_HORARIOS, VALID_HORARIOS, formatDuration, videoDupKey, normText } = require('../config/constants');

const ptCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

const REDOS_PATTERNS = [
  /(\+|\*|\{\d+,?\d*\})\s*\)\s*(\+|\*|\{\d+,?\d*\})/,
  /\(\s*[^)]*\|[^)]*\)\s*(\+|\*|\{\d+,?\d*\})/,
  /\([^)]*(?:\+|\*|\{\d+,?\d*\})[^)]*\)\s*(?:\+|\*|\{\d+,?\d*\})/,
  /(?:\.\*|\.\+).*?(?:\.\*|\.\+).*?(?:\.\*|\.\+)/
];

function isUnsafeRegex(pattern) {
  if (pattern.length > 200) return true;
  if (REDOS_PATTERNS.some(rx => rx.test(pattern))) return true;
  const braces = pattern.match(/\{\d+(?:,\d*)?\}/g);
  if (braces) {
    for (const b of braces) {
      const nums = b.slice(1, -1).split(',').filter(Boolean).map(Number);
      if (nums.some(n => n > 50)) return true;
    }
  }
  // Detecta quantificador em grupo que contém quantificador interno ou alternância (inclusive aninhados)
  const stack = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '[') { inClass = true; continue; }
    if (ch === ']' && inClass) { inClass = false; continue; }
    if (inClass) continue;
    if (ch === '(') {
      stack.push({ hasQuant: false, hasAlt: false });
    } else if (ch === '|') {
      if (stack.length) stack[stack.length - 1].hasAlt = true;
    } else if (ch === '+' || ch === '*' || ch === '{') {
      if (stack.length) stack[stack.length - 1].hasQuant = true;
    } else if (ch === ')' && stack.length) {
      const grp = stack.pop();
      let j = i + 1;
      while (j < pattern.length && /\s/.test(pattern[j])) j++;
      const next = pattern[j];
      const hasOuterQuant = next === '+' || next === '*' || next === '{';
      if (hasOuterQuant && (grp.hasQuant || grp.hasAlt)) return true;
      if (stack.length && (grp.hasQuant || hasOuterQuant)) {
        stack[stack.length - 1].hasQuant = true;
      }
    }
  }
  return false;
}

function normalizeRegexPattern(raw) {
  return String(raw || '').replace(/\\[DSWB]|[^\\]+|\\/g, (tok) => {
    if (tok === '\\D' || tok === '\\S' || tok === '\\W' || tok === '\\B') return tok;
    return normText(tok);
  });
}

function compileSearchServer(query, isRegex) {
  const raw = String(query || '').trim();
  if (!raw) return { match: () => true, error: null };

  if (isRegex) {
    const normalizedPattern = normalizeRegexPattern(raw);
    if (isUnsafeRegex(normalizedPattern)) {
      return { match: () => false, error: 'Regex muito complexo (risco de travamento)' };
    }
    try {
      const rx = new RegExp(normalizedPattern, 'i');
      return { match: (hayNorm) => rx.test(hayNorm), error: null };
    } catch (err) {
      return { match: () => false, error: err.message || 'Regex inválido' };
    }
  }

  const pos = [];
  const neg = [];
  const tokens = raw.match(/-?"[^"]+"|\S+/g) || [];
  for (let tok of tokens) {
    const isNeg = tok.startsWith('-') && tok.length > 1;
    if (isNeg) tok = tok.slice(1);
    if (tok.startsWith('"') && tok.endsWith('"') && tok.length >= 2) tok = tok.slice(1, -1);
    const clean = normText(tok);
    if (!clean) continue;
    if (isNeg) neg.push(clean);
    else pos.push(clean);
  }

  return {
    match: (hayNorm) => pos.every(t => hayNorm.includes(t)) && neg.every(t => !hayNorm.includes(t)),
    error: null
  };
}

function matchPillFilter(entries, testFn) {
  if (!entries || !entries.length) return true;
  const pos = entries.filter(e => !e.neg);
  const neg = entries.filter(e => e.neg);
  if (pos.length && !pos.some(e => testFn(e.val))) return false;
  if (neg.length && neg.some(e => testFn(e.val))) return false;
  return true;
}

function durationMatches(sec, spec) {
  const [minStr, maxStr] = String(spec || '').split(':');
  const minSec = minStr !== '' && minStr !== undefined ? Number(minStr) * 60 : 0;
  const maxSec = maxStr !== '' && maxStr !== undefined ? Number(maxStr) * 60 : Infinity;
  const s = Number(sec) || 0;
  return s >= minSec && s <= maxSec;
}

function dayMatches(videoDia, filterDia) {
  const d = String(videoDia || 'TODOS').toUpperCase();
  const f = String(filterDia || '').toUpperCase();
  if (f === 'TODOS' || f === 'SEMANA' || f === 'SEG_A_SEX' || f === 'SEG_A_SAB') return d === f;
  if (f === 'SAB|DOM') return d === 'SAB|DOM' || d === 'DOM|SAB';
  if (d === 'TODOS') return true;
  if ((d === 'SEMANA' || d === 'SEG_A_SEX') && ['SEG', 'TER', 'QUA', 'QUI', 'SEX'].includes(f)) return true;
  if (d === 'SEG_A_SAB' && ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].includes(f)) return true;
  return d.split(/[|,]/).map(s => s.trim()).includes(f);
}

function flagMatches(item, flag) {
  if (flag === 'kids') return !!item.kids;
  if (flag === 'musica') return !!item.musica;
  if (flag === 'no-kids') return !item.kids;
  if (flag === 'no-musica') return !item.musica;
  return true;
}

function parseQueryFilters(searchParams) {
  const mode = searchParams.get('mode') === 'ignored' ? 'ignored' : 'pending';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.max(1, Math.min(500, parseInt(searchParams.get('pageSize') || '100', 10) || 100));
  const q = String(searchParams.get('q') || '').trim();
  const regex = searchParams.get('regex') === '1' || searchParams.get('regex') === 'true';
  const alertOnly = searchParams.get('alertOnly') === '1' || searchParams.get('alertOnly') === 'true';
  const sort = String(searchParams.get('sort') || '').trim();
  const dir = searchParams.get('dir') === 'desc' ? 'desc' : 'asc';

  const filters = {
    durations: [],
    programas: [],
    tipos: [],
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    sources: []
  };

  const rawJson = searchParams.get('filters');
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object') {
        for (const k of Object.keys(filters)) {
          if (Array.isArray(parsed[k])) {
            filters[k] = parsed[k]
              .filter(e => e && e.val !== undefined && e.val !== null && String(e.val) !== '')
              .map(e => ({ val: String(e.val), neg: !!e.neg }));
          }
        }
      }
    } catch (e) {}
  }

  // Também aceita parâmetros simples (?canal=SBT&source=Fonte+1)
  const scalarMap = [
    ['canal', 'canais'],
    ['dia', 'dias'],
    ['horario', 'horarios'],
    ['flag', 'flags'],
    ['tipo', 'tipos'],
    ['programa', 'programas'],
    ['source', 'sources'],
    ['dur', 'durations']
  ];
  for (const [param, key] of scalarMap) {
    for (const val of searchParams.getAll(param)) {
      const v = String(val || '').trim();
      if (!v) continue;
      const neg = v.startsWith('!');
      filters[key].push({ val: neg ? v.slice(1) : v, neg });
    }
  }

  return { mode, page, pageSize, q, regex, alertOnly, sort, dir, filters };
}

function createReviewService({ listaRepo, fontesRepo, addVideosToLista }) {
  function getQueues() {
    return {
      pending: fontesRepo.getReview().items || [],
      ignored: fontesRepo.getIgnored().items || []
    };
  }

  function filterAndSortItems(searchParams) {
    const opts = parseQueryFilters(searchParams);
    const pendingAll = fontesRepo.getReview().items || [];
    const ignoredAll = fontesRepo.getIgnored().items || [];
    const list = opts.mode === 'ignored' ? ignoredAll : pendingAll;

    const compiled = compileSearchServer(opts.q, opts.regex);
    let alertCount = 0;
    for (const it of list) {
      if (it && Array.isArray(it.existingSchedule) && it.existingSchedule.length > 0) alertCount++;
    }

    const rf = opts.filters;
    const filtered = list.filter((it) => {
      if (!it) return false;
      if (opts.q) {
        const hayNorm = normText(`${it.title || ''} ${it.channel || ''} ${it.sourceName || ''} ${it.id || ''} ${it.show_name || ''} ${it.tipo || ''}`);
        if (!compiled.match(hayNorm)) return false;
      }
      if (!matchPillFilter(rf.durations, sp => durationMatches(it.duration, sp))) return false;
      if (!matchPillFilter(rf.programas, p => String(it.show_name || '').trim() === p)) return false;
      if (!matchPillFilter(rf.tipos, tp => tp === '__none__' ? !it.tipo : (it.tipo || '') === tp)) return false;
      if (!matchPillFilter(rf.canais, v => it.canal === v)) return false;
      if (!matchPillFilter(rf.dias, fd => dayMatches(it.dia, fd))) return false;
      if (!matchPillFilter(rf.horarios, h => (it.horarios || []).includes(h))) return false;
      if (!matchPillFilter(rf.flags, fl => flagMatches(it, fl))) return false;
      if (!matchPillFilter(rf.sources, s => (it.sourceName || '') === s)) return false;
      if (opts.alertOnly) {
        if (!Array.isArray(it.existingSchedule) || it.existingSchedule.length === 0) return false;
      }
      return true;
    });

    if (opts.sort) {
      const mult = opts.dir === 'desc' ? -1 : 1;
      const key = opts.sort;
      filtered.sort((a, b) => {
        if (key === 'duration') return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mult;
        const va = String(key === 'source' ? (a.sourceName || a.channel || '') : (a[key] || ''));
        const vb = String(key === 'source' ? (b.sourceName || b.channel || '') : (b[key] || ''));
        return ptCollator.compare(va, vb) * mult;
      });
    }

    return { opts, pendingAll, ignoredAll, alertCount, searchError: compiled.error, filtered };
  }

  function queryQueue(searchParams) {
    const { opts, pendingAll, ignoredAll, alertCount, searchError, filtered } = filterAndSortItems(searchParams);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / opts.pageSize));
    const page = Math.min(opts.page, totalPages);
    const start = (page - 1) * opts.pageSize;
    const items = filtered.slice(start, start + opts.pageSize);

    const srcSet = new Set();
    const progSet = new Set();
    for (const it of pendingAll) {
      if (it && it.sourceName) srcSet.add(it.sourceName);
      if (it && it.show_name) progSet.add(String(it.show_name).trim());
    }
    for (const it of ignoredAll) {
      if (it && it.sourceName) srcSet.add(it.sourceName);
      if (it && it.show_name) progSet.add(String(it.show_name).trim());
    }

    return {
      ok: true,
      mode: opts.mode,
      page,
      pageSize: opts.pageSize,
      total,
      totalPages,
      searchError,
      counts: {
        pending: pendingAll.length,
        ignored: ignoredAll.length,
        alerts: alertCount
      },
      facets: {
        sources: [...srcSet].sort((a, b) => ptCollator.compare(a, b)),
        programas: [...progSet].filter(Boolean).sort((a, b) => ptCollator.compare(a, b))
      },
      items
    };
  }

  function queryQueueIds(searchParams) {
    const { opts, filtered } = filterAndSortItems(searchParams);
    return {
      ok: true,
      mode: opts.mode,
      total: filtered.length,
      ids: filtered.map(it => it.id)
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
      if (typeof patch.show_name === 'string') {
        const trimmedShow = patch.show_name.trim();
        if (trimmedShow || patch.allowEmptyShowName) it.show_name = trimmedShow;
      }
      if (patch.tipo === '__none__' || (patch.allowEmptyTipo && patch.tipo === '')) {
        it.tipo = '';
      } else if (typeof patch.tipo === 'string' && patch.tipo.trim()) {
        it.tipo = patch.tipo.trim().toLowerCase();
      }
      if (Array.isArray(patch.horarios)) {
        const cleanHrs = VALID_HORARIOS.filter(h => patch.horarios.includes(h));
        if (cleanHrs.length) it.horarios = cleanHrs;
      } else if (patch.horariosChanges && typeof patch.horariosChanges === 'object') {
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
    const reviewData = fontesRepo.getReview();
    const ignoredData = fontesRepo.getIgnored();

    let items = Array.isArray(d.items) ? d.items : [];
    if (!items.length && Array.isArray(d.ids) && d.ids.length) {
      const idSet = new Set(d.ids.map(String));
      const overrides = (d.overrides && typeof d.overrides === 'object') ? d.overrides : {};
      const byId = new Map();
      for (const it of (reviewData.items || [])) if (it && it.id) byId.set(it.id, it);
      for (const it of (ignoredData.items || [])) if (it && it.id && !byId.has(it.id)) byId.set(it.id, it);
      items = [];
      for (const id of idSet) {
        const base = byId.get(id);
        if (!base) continue;
        const ov = overrides[id];
        items.push(ov && typeof ov === 'object' ? { ...base, ...ov, id } : base);
      }
    }

    if (!items.length) throw new HttpError(400, 'Nenhum item selecionado');

    const resAdd = await addVideosToLista(items);
    const idsDone = new Set(items.map(x => String((x && x.id) || '').trim()).filter(Boolean));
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
    queryQueue,
    queryQueueIds,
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

module.exports = { createReviewService, compileSearchServer, isUnsafeRegex };
