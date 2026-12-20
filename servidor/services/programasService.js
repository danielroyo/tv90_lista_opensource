'use strict';

const { HttpError } = require('../http/body');
const { TIPOS_MIDIA, normText, normTipo } = require('../config/constants');
const {
  makeProgramKey,
  makeProgramId,
  normalizeDia,
  normalizeHorarios,
  sanitizePrograma,
  toPublicPrograma
} = require('../repositories/programasRepo');

const NON_EPISODE_RE = /(^|[^a-z0-9])(comercial|comerciais|propaganda|chamada|chamadas|vinheta|vinhetas|intervalo|encerramento|abertura|plantao|teaser|promo)([^a-z0-9]|$)/;

const EMISSORA_PATTERNS = [
  { emissora: 'GLOBO', re: /(^|[^a-z0-9])(rede\s+globo|tv\s+globo|globo)([^a-z0-9]|$)/ },
  { emissora: 'SBT', re: /(^|[^a-z0-9])(sbt|tvs)([^a-z0-9]|$)/ },
  { emissora: 'BAND', re: /(^|[^a-z0-9])(bandeirantes|tv\s+band|band)([^a-z0-9]|$)/ },
  { emissora: 'RECORD', re: /(^|[^a-z0-9])(rede\s+record|tv\s+record|record)([^a-z0-9]|$)/ },
  { emissora: 'MANCHETE', re: /(^|[^a-z0-9])(rede\s+manchete|tv\s+manchete|manchete)([^a-z0-9]|$)/ },
  { emissora: 'CULTURA', re: /(^|[^a-z0-9])(tv\s+cultura|cultura)([^a-z0-9]|$)/ },
  { emissora: 'MTV', re: /(^|[^a-z0-9])(mtv\s+brasil|mtv)([^a-z0-9]|$)/ }
];

function escRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectEmissoraInText(textNorm) {
  for (const item of EMISSORA_PATTERNS) {
    if (item.re.test(textNorm)) return item.emissora;
  }
  return '';
}

function createProgramasService({ programasRepo, listaRepo, fontesRepo }) {
  let compiledCache = null;

  function invalidateIndex() {
    compiledCache = null;
  }

  function getIndex() {
    if (compiledCache) return compiledCache;
    const all = programasRepo.getAll();
    const byKey = new Map();
    const byName = new Map();
    const titleMatchers = [];

    for (const p of all) {
      const k = makeProgramKey(p.emissora, p.nome);
      const nk = normText(p.nome);
      byKey.set(k, p);
      if (!byName.has(nk)) byName.set(nk, []);
      byName.get(nk).push(p);

      if (nk.length >= 4) {
        const isShortSingleWord = !nk.includes(' ') && nk.length <= 10;
        titleMatchers.push({
          p,
          nk,
          len: nk.length,
          isShortSingleWord,
          re: new RegExp(`(^|[^a-z0-9])${escRegex(nk)}([^a-z0-9]|$)`)
        });
      }
    }

    titleMatchers.sort((a, b) => b.len - a.len);
    compiledCache = { byKey, byName, titleMatchers };
    return compiledCache;
  }

  function countVideosForProgram(emissora, nome) {
    const eNorm = normText(emissora);
    const nNorm = normText(nome);
    let count = 0;
    const lista = listaRepo.getData();
    for (const ch of (lista.channels || [])) {
      if (normText(ch.canal) !== eNorm) continue;
      for (const v of (ch.videos || [])) {
        if (v && normText(v.show_name) === nNorm) count++;
      }
    }
    return count;
  }

  function buildGradeCountMap() {
    const counts = new Map();
    const lista = listaRepo.getData();
    for (const ch of (lista.channels || [])) {
      const eNorm = normText(ch.canal);
      for (const v of (ch.videos || [])) {
        if (!v || !v.show_name) continue;
        const k = `${eNorm}|${normText(v.show_name)}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return counts;
  }

  function list() {
    const counts = buildGradeCountMap();
    return programasRepo.getAll().map(p => ({
      ...toPublicPrograma(p),
      gradeCount: counts.get(makeProgramKey(p.emissora, p.nome)) || 0
    }));
  }

  async function create(payload) {
    const clean = sanitizePrograma(payload);
    if (!clean) throw new HttpError(400, 'Nome e emissora são obrigatórios');
    if (programasRepo.findByKey(clean.emissora, clean.nome)) {
      throw new HttpError(409, 'Já existe um programa com esse nome nesta emissora');
    }
    const next = [...programasRepo.getAll(), clean];
    await programasRepo.save(next);
    invalidateIndex();
    return {
      ...toPublicPrograma(clean),
      gradeCount: countVideosForProgram(clean.emissora, clean.nome)
    };
  }

  async function update(id, payload) {
    const all = programasRepo.getAll();
    const idx = all.findIndex(p => makeProgramId(p.emissora, p.nome) === String(id || '').trim());
    if (idx < 0) throw new HttpError(404, 'Programa não encontrado');

    const prev = all[idx];
    const d = (payload && typeof payload === 'object') ? payload : {};
    const merged = sanitizePrograma({
      nome: d.nome !== undefined ? d.nome : prev.nome,
      emissora: d.emissora !== undefined ? d.emissora : prev.emissora,
      tipo: d.tipo !== undefined ? d.tipo : prev.tipo,
      dia: d.dia !== undefined ? d.dia : prev.dia,
      horarios: d.horarios !== undefined ? d.horarios : prev.horarios,
      kids: d.kids !== undefined ? !!d.kids : prev.kids,
      musica: d.musica !== undefined ? !!d.musica : prev.musica
    });
    if (!merged) throw new HttpError(400, 'Dados inválidos para o programa');

    const newKey = makeProgramKey(merged.emissora, merged.nome);
    const conflictIdx = all.findIndex((p, i) => i !== idx && makeProgramKey(p.emissora, p.nome) === newKey);
    if (conflictIdx >= 0) {
      throw new HttpError(409, 'Já existe um programa com esse nome nesta emissora');
    }

    const next = [...all];
    next[idx] = merged;
    await programasRepo.save(next);
    invalidateIndex();

    let syncedGrade = null;
    if (d.syncGrade) {
      syncedGrade = await sanitizeGrade({
        dryRun: false,
        overwrite: !!d.syncOverwrite,
        id: makeProgramId(merged.emissora, merged.nome)
      });
    }

    return {
      item: {
        ...toPublicPrograma(merged),
        gradeCount: countVideosForProgram(merged.emissora, merged.nome)
      },
      syncedGrade
    };
  }

  async function remove(id) {
    const all = programasRepo.getAll();
    const idx = all.findIndex(p => makeProgramId(p.emissora, p.nome) === String(id || '').trim());
    if (idx < 0) throw new HttpError(404, 'Programa não encontrado');

    const target = all[idx];
    const gradeCount = countVideosForProgram(target.emissora, target.nome);
    if (gradeCount > 0) {
      throw new HttpError(
        409,
        `Não é possível excluir "${target.nome}" (${target.emissora}) enquanto houver ${gradeCount} vídeo(s) na Grade. Exclua ou mova os vídeos na Grade primeiro.`
      );
    }

    const next = all.filter((_, i) => i !== idx);
    await programasRepo.save(next);
    invalidateIndex();
    return { ok: true, deleted: toPublicPrograma(target) };
  }

  async function bulkUpdate(payload) {
    const d = (payload && typeof payload === 'object') ? payload : {};
    const ids = Array.isArray(d.ids) ? new Set(d.ids.map(String)) : new Set();
    const patch = (d.patch && typeof d.patch === 'object') ? d.patch : {};
    if (!ids.size) throw new HttpError(400, 'Nenhum programa selecionado');

    const all = programasRepo.getAll();
    const next = [];
    const seenKeys = new Set();
    let updated = 0;

    for (const p of all) {
      const pid = makeProgramId(p.emissora, p.nome);
      if (!ids.has(pid)) {
        seenKeys.add(makeProgramKey(p.emissora, p.nome));
      }
    }

    for (const p of all) {
      const pid = makeProgramId(p.emissora, p.nome);
      if (!ids.has(pid)) {
        next.push(p);
        continue;
      }
      const merged = sanitizePrograma({
        nome: p.nome,
        emissora: patch.emissora !== undefined ? patch.emissora : p.emissora,
        tipo: patch.tipo !== undefined ? patch.tipo : p.tipo,
        dia: patch.dia !== undefined ? patch.dia : p.dia,
        horarios: patch.horarios !== undefined ? patch.horarios : p.horarios,
        kids: patch.kids !== undefined ? !!patch.kids : p.kids,
        musica: patch.musica !== undefined ? !!patch.musica : !!p.musica
      }) || p;

      const k = makeProgramKey(merged.emissora, merged.nome);
      if (seenKeys.has(k)) {
        next.push(p);
        seenKeys.add(makeProgramKey(p.emissora, p.nome));
        continue;
      }
      seenKeys.add(k);
      next.push(merged);
      updated++;
    }

    await programasRepo.save(next);
    invalidateIndex();
    return { ok: true, updated };
  }

  async function bulkRemove(payload) {
    const d = (payload && typeof payload === 'object') ? payload : {};
    const ids = Array.isArray(d.ids) ? new Set(d.ids.map(String)) : new Set();
    if (!ids.size) throw new HttpError(400, 'Nenhum programa selecionado');

    const counts = buildGradeCountMap();
    const all = programasRepo.getAll();
    const blocked = [];
    const kept = [];
    let removed = 0;

    for (const p of all) {
      const pid = makeProgramId(p.emissora, p.nome);
      if (!ids.has(pid)) {
        kept.push(p);
        continue;
      }
      const c = counts.get(makeProgramKey(p.emissora, p.nome)) || 0;
      if (c > 0) {
        blocked.push({ nome: p.nome, emissora: p.emissora, gradeCount: c });
        kept.push(p);
      } else {
        removed++;
      }
    }

    if (removed === 0 && blocked.length > 0) {
      throw new HttpError(
        409,
        `Nenhum programa excluído: ${blocked.length} selecionado(s) ainda possuem vídeos na Grade.`
      );
    }

    if (removed > 0) {
      await programasRepo.save(kept);
      invalidateIndex();
    }
    return { ok: true, removed, blocked };
  }

  function matchFromCatalog(title, hints = {}) {
    const { byKey, byName, titleMatchers } = getIndex();
    const rawCanal = String(hints.canal || '').trim().toUpperCase();
    const validHintCanal = (rawCanal && rawCanal !== 'UNKNOWN' && rawCanal !== 'COMERCIAL') ? rawCanal : '';
    const showName = String(hints.showName || '').trim();

    // 1. Exact show_name match
    if (showName) {
      const snNorm = normText(showName);
      if (validHintCanal) {
        const exact = byKey.get(`${normText(validHintCanal)}|${snNorm}`);
        if (exact) return exact;
      }
      const candidates = byName.get(snNorm);
      if (candidates && candidates.length === 1) return candidates[0];
      if (candidates && candidates.length > 1) {
        const tNorm = normText(title || '');
        const detected = detectEmissoraInText(tNorm);
        if (detected) {
          const hit = candidates.find(c => c.emissora === detected);
          if (hit) return hit;
        }
      }
    }

    // 2. Title match with anti-false-positive guards
    const tNorm = normText(title || '');
    if (!tNorm) return null;
    if (NON_EPISODE_RE.test(tNorm)) return null;

    const detectedCanal = detectEmissoraInText(tNorm);
    const preferredCanal = detectedCanal || validHintCanal;

    let fallbackMatch = null;
    for (const m of titleMatchers) {
      if (!m.re.test(tNorm)) continue;
      if (m.isShortSingleWord) {
        if (preferredCanal && m.p.emissora === preferredCanal) return m.p;
        continue;
      }
      if (preferredCanal && m.p.emissora === preferredCanal) return m.p;
      if (!fallbackMatch) fallbackMatch = m.p;
    }

    // If there are multiple emissoras for the fallback program name, prefer the detected/hint channel
    if (fallbackMatch && preferredCanal) {
      const sameName = byName.get(normText(fallbackMatch.nome)) || [];
      const exactEmissora = sameName.find(c => c.emissora === preferredCanal);
      if (exactEmissora) return exactEmissora;
    }
    return fallbackMatch;
  }

  async function sanitizeGrade({ dryRun = true, overwrite = false, id = '' } = {}) {
    const listaData = listaRepo.getData();
    if (!listaData.showTypes || typeof listaData.showTypes !== 'object') listaData.showTypes = {};

    const singleTarget = id ? programasRepo.findById(id) : null;
    if (id && !singleTarget) throw new HttpError(404, 'Programa não encontrado');

    const { byKey, byName } = getIndex();
    let totalScanned = 0;
    let matched = 0;
    let updated = 0;
    const fields = { dia: 0, horarios: 0, tipo: 0, kids: 0 };
    const samples = [];

    for (const ch of (listaData.channels || [])) {
      const chNorm = normText(ch.canal);
      for (const v of (ch.videos || [])) {
        if (!v || !v.show_name) continue;
        totalScanned++;

        const snNorm = normText(v.show_name);
        let prog = null;
        if (singleTarget) {
          if (chNorm === normText(singleTarget.emissora) && snNorm === normText(singleTarget.nome)) {
            prog = singleTarget;
          }
        } else {
          prog = byKey.get(`${chNorm}|${snNorm}`) || null;
          if (!prog && chNorm === 'unknown') {
            const listByName = byName.get(snNorm);
            if (listByName && listByName.length === 1) prog = listByName[0];
          }
        }

        if (!prog) continue;
        matched++;

        const changes = [];
        const curDia = normalizeDia(v.dia);
        if (prog.dia && prog.dia !== 'UNKNOWN' && (overwrite ? curDia !== prog.dia : curDia === 'UNKNOWN')) {
          changes.push(`dia: ${curDia} → ${prog.dia}`);
          if (!dryRun) v.dia = prog.dia;
          fields.dia++;
        }

        const curHor = normalizeHorarios(v.horarios);
        if (prog.horarios.length > 0 && (overwrite ? JSON.stringify(curHor) !== JSON.stringify(prog.horarios) : curHor.length === 0)) {
          changes.push(`horarios: [${curHor.join(',')}] → [${prog.horarios.join(',')}]`);
          if (!dryRun) v.horarios = [...prog.horarios];
          fields.horarios++;
        }

        const curTipo = normTipo(v.tipo);
        if (prog.tipo && TIPOS_MIDIA.has(prog.tipo) && (overwrite ? curTipo !== prog.tipo : !curTipo)) {
          changes.push(`tipo: ${curTipo || '—'} → ${prog.tipo}`);
          if (!dryRun) {
            v.tipo = prog.tipo;
            if (!listaData.showTypes[v.show_name] || overwrite) {
              listaData.showTypes[v.show_name] = prog.tipo;
            }
          }
          fields.tipo++;
        }

        const curKids = !!v.kids;
        if (overwrite ? curKids !== !!prog.kids : (!curKids && !!prog.kids)) {
          changes.push(`kids: ${curKids} → ${!!prog.kids}`);
          if (!dryRun) v.kids = !!prog.kids;
          fields.kids++;
        }

        if (changes.length) {
          updated++;
          if (samples.length < 15) {
            samples.push({
              canal: ch.canal,
              show_name: v.show_name,
              title: String(v.title || v.shown_name || v.id).slice(0, 65),
              changes
            });
          }
        }
      }
    }

    if (!dryRun && updated > 0) {
      await listaRepo.save(true);
    }

    return { ok: true, dryRun: !!dryRun, target: 'grade', totalScanned, matched, updated, fields, samples };
  }

  async function sanitizeReview({ dryRun = true, overwrite = false } = {}) {
    const reviewData = fontesRepo.getReview();
    const items = reviewData.items || [];
    let totalScanned = 0;
    let matched = 0;
    let updated = 0;
    const fields = { canal: 0, show_name: 0, dia: 0, horarios: 0, tipo: 0, kids: 0 };
    const samples = [];

    for (const it of items) {
      if (!it) continue;
      totalScanned++;
      const prog = matchFromCatalog(it.title || it.shown_name || '', {
        canal: it.canal,
        showName: it.show_name
      });
      if (!prog) continue;
      matched++;

      const changes = [];
      const curCanal = String(it.canal || '').trim().toUpperCase();
      if (prog.emissora && (overwrite ? curCanal !== prog.emissora : (!curCanal || curCanal === 'UNKNOWN'))) {
        changes.push(`canal: ${curCanal || '—'} → ${prog.emissora}`);
        if (!dryRun) it.canal = prog.emissora;
        fields.canal++;
      }

      const curShow = String(it.show_name || '').trim();
      if (prog.nome && (overwrite ? curShow !== prog.nome : !curShow)) {
        changes.push(`programa: ${curShow || '—'} → ${prog.nome}`);
        if (!dryRun) it.show_name = prog.nome;
        fields.show_name++;
      }

      const curDia = normalizeDia(it.dia);
      if (prog.dia && prog.dia !== 'UNKNOWN' && (overwrite ? curDia !== prog.dia : curDia === 'UNKNOWN')) {
        changes.push(`dia: ${curDia} → ${prog.dia}`);
        if (!dryRun) it.dia = prog.dia;
        fields.dia++;
      }

      const curHor = normalizeHorarios(it.horarios);
      if (prog.horarios.length > 0 && (overwrite ? JSON.stringify(curHor) !== JSON.stringify(prog.horarios) : curHor.length === 0)) {
        changes.push(`horarios: [${curHor.join(',')}] → [${prog.horarios.join(',')}]`);
        if (!dryRun) it.horarios = [...prog.horarios];
        fields.horarios++;
      }

      const curTipo = normTipo(it.tipo);
      if (prog.tipo && TIPOS_MIDIA.has(prog.tipo) && (overwrite ? curTipo !== prog.tipo : !curTipo)) {
        changes.push(`tipo: ${curTipo || '—'} → ${prog.tipo}`);
        if (!dryRun) it.tipo = prog.tipo;
        fields.tipo++;
      }

      const curKids = !!it.kids;
      if (overwrite ? curKids !== !!prog.kids : (!curKids && !!prog.kids)) {
        changes.push(`kids: ${curKids} → ${!!prog.kids}`);
        if (!dryRun) it.kids = !!prog.kids;
        fields.kids++;
      }

      if (changes.length) {
        updated++;
        if (samples.length < 15) {
          samples.push({
            canal: it.canal || prog.emissora,
            show_name: it.show_name || prog.nome,
            title: String(it.title || it.id).slice(0, 65),
            changes
          });
        }
      }
    }

    if (!dryRun && updated > 0) {
      await fontesRepo.saveReview();
    }

    return { ok: true, dryRun: !!dryRun, target: 'review', totalScanned, matched, updated, fields, samples };
  }

  async function renameChannel(oldName, newName) {
    const oldNorm = normText(oldName);
    const nextUpper = String(newName || '').trim().toUpperCase();
    if (!oldNorm || !nextUpper || normText(nextUpper) === oldNorm) return 0;

    let changed = 0;
    const all = programasRepo.getAll();
    const next = all.map(p => {
      if (normText(p.emissora) === oldNorm) {
        changed++;
        return { ...p, emissora: nextUpper };
      }
      return p;
    });
    if (changed > 0) {
      await programasRepo.save(next);
      invalidateIndex();
    }
    return changed;
  }

  return {
    list,
    create,
    update,
    remove,
    bulkUpdate,
    bulkRemove,
    matchFromCatalog,
    sanitizeGrade,
    sanitizeReview,
    renameChannel,
    exportRaw: () => programasRepo.getAll(),
    replaceAll: async (arr) => {
      await programasRepo.save(arr);
      invalidateIndex();
    }
  };
}

module.exports = { createProgramasService };
