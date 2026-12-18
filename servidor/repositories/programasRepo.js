'use strict';

const crypto = require('crypto');
const { TIPOS_MIDIA, VALID_HORARIOS, normText, normTipo } = require('../config/constants');

function makeProgramKey(emissora, nome) {
  return `${normText(emissora)}|${normText(nome)}`;
}

function makeProgramId(emissora, nome) {
  const hash = crypto.createHash('sha1').update(makeProgramKey(emissora, nome)).digest('hex').slice(0, 12);
  return `p_${hash}`;
}

function normalizeDia(dia) {
  const raw = String(dia || '').trim().toUpperCase();
  if (!raw) return 'UNKNOWN';
  if (raw === 'SEMANA') return 'SEG_A_SEX';
  return raw;
}

function normalizeHorarios(horarios) {
  const arr = Array.isArray(horarios)
    ? horarios
    : (typeof horarios === 'string' ? horarios.split(/[|,]/) : []);
  const out = [];
  for (const h of arr) {
    const u = String(h || '').trim().toUpperCase();
    if (VALID_HORARIOS.includes(u) && !out.includes(u)) out.push(u);
  }
  return out;
}

function sanitizePrograma(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const nome = String(raw.nome || '').trim().replace(/\s+/g, ' ');
  const emissora = String(raw.emissora || '').trim().toUpperCase();
  if (!nome || !emissora) return null;
  const tipoRaw = normTipo(raw.tipo);
  const tipo = TIPOS_MIDIA.has(tipoRaw) ? tipoRaw : '';
  return {
    nome,
    emissora,
    tipo,
    dia: normalizeDia(raw.dia),
    horarios: normalizeHorarios(raw.horarios),
    kids: !!raw.kids,
    musica: !!raw.musica
  };
}

function toPublicPrograma(p) {
  return {
    id: makeProgramId(p.emissora, p.nome),
    nome: p.nome,
    emissora: p.emissora,
    tipo: p.tipo,
    dia: p.dia,
    horarios: [...p.horarios],
    kids: !!p.kids,
    musica: !!p.musica
  };
}

function createProgramasRepo({ programasFile, store }) {
  let items = [];
  let dirtyNormalized = false;

  function loadInitial() {
    const raw = store.readJsonSafeSync(programasFile, []);
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : []);
    const seen = new Set();
    const clean = [];
    for (const entry of list) {
      const p = sanitizePrograma(entry);
      if (!p) continue;
      if (entry && entry.dia === 'SEMANA') dirtyNormalized = true;
      const key = makeProgramKey(p.emissora, p.nome);
      if (seen.has(key)) continue;
      seen.add(key);
      clean.push(p);
    }
    items = clean;
  }

  loadInitial();

  function getAll() {
    return items;
  }

  function findById(id) {
    const target = String(id || '').trim();
    if (!target) return null;
    return items.find(p => makeProgramId(p.emissora, p.nome) === target) || null;
  }

  function findByKey(emissora, nome) {
    const key = makeProgramKey(emissora, nome);
    return items.find(p => makeProgramKey(p.emissora, p.nome) === key) || null;
  }

  async function save(nextItems, { silent = false } = {}) {
    if (Array.isArray(nextItems)) {
      const seen = new Set();
      const clean = [];
      for (const entry of nextItems) {
        const p = sanitizePrograma(entry);
        if (!p) continue;
        const key = makeProgramKey(p.emissora, p.nome);
        if (seen.has(key)) continue;
        seen.add(key);
        clean.push(p);
      }
      items = clean;
    }
    await store.writeAtomic(programasFile, items, { label: 'programas.json', pretty: true, silent });
    dirtyNormalized = false;
    return items;
  }

  return {
    getAll,
    findById,
    findByKey,
    save,
    toPublicPrograma,
    makeProgramId,
    makeProgramKey,
    sanitizePrograma,
    normalizeDia,
    normalizeHorarios,
    hasPendingNormalization: () => dirtyNormalized
  };
}

module.exports = {
  createProgramasRepo,
  makeProgramKey,
  makeProgramId,
  normalizeDia,
  normalizeHorarios,
  sanitizePrograma,
  toPublicPrograma
};
