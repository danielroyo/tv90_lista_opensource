'use strict';

const fs = require('fs');
const crypto = require('crypto');
const { ROOM_TTL } = require('../config/constants');

const rnd = (n) => crypto.randomBytes(n).toString('hex');

function createSalasRepo({ dataFile, store, log }) {
  const salas = new Map();   // t -> sala
  const codigos = new Map(); // code -> t
  let saveTimer = null;

  function serializeSalas() {
    return [...salas.values()].map(s => ({
      t: s.t,
      k: s.k,
      code: s.code,
      ip: s.ip,
      criada: s.criada,
      uso: s.uso
    }));
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      store.writeAtomic(dataFile, serializeSalas(), { label: 'salas', pretty: false, silent: true });
    }, 500);
    if (saveTimer.unref) saveTimer.unref();
  }

  async function flush() {
    clearTimeout(saveTimer);
    saveTimer = null;
    await store.writeAtomic(dataFile, serializeSalas(), { label: 'salas', pretty: false, silent: true });
  }

  function loadInitial() {
    if (!fs.existsSync(dataFile)) return;
    const arr = store.readJsonSafeSync(dataFile, () => []);
    if (!Array.isArray(arr)) return;
    const agora = Date.now();
    for (const o of arr) {
      if (!o || !o.t || !o.k || !o.code || agora - (o.uso || 0) > ROOM_TTL || codigos.has(o.code)) continue;
      salas.set(o.t, { ...o, st: null, tv: null, cels: new Set() });
      codigos.set(o.code, o.t);
    }
    log(`salas carregadas: ${salas.size}`);
  }

  const MAX_SALAS = 200;

  function novoCodigo() {
    for (let i = 0; i < 200; i++) {
      const c = String(crypto.randomInt(1000, 10000));
      if (!codigos.has(c)) return c;
    }
    for (let i = 0; i < 500; i++) {
      const c = String(crypto.randomInt(100000, 1000000));
      if (!codigos.has(c)) return c;
    }
    return String(Date.now()).slice(-8);
  }

  function apagaSala(s) {
    salas.delete(s.t);
    if (codigos.get(s.code) === s.t) codigos.delete(s.code);
    for (const c of s.cels) { try { c.close(4410, 'sala encerrada'); } catch (e) {} }
    if (s.tv) { try { s.tv.close(4410, 'sala encerrada'); } catch (e) {} }
  }

  function criaOuReaproveitaSala(ip) {
    if (salas.size >= MAX_SALAS) {
      let oldestIdle = null;
      let oldestAny = null;
      for (const existing of salas.values()) {
        if (!oldestAny || existing.uso < oldestAny.uso) oldestAny = existing;
        if (!existing.tv && (!oldestIdle || existing.uso < oldestIdle.uso)) oldestIdle = existing;
      }
      const victim = oldestIdle || oldestAny;
      if (victim) apagaSala(victim);
    }
    const s = {
      t: rnd(12),
      k: rnd(12),
      code: novoCodigo(),
      ip,
      criada: Date.now(),
      uso: Date.now(),
      st: null,
      tv: null,
      cels: new Set()
    };
    salas.set(s.t, s);
    codigos.set(s.code, s.t);
    scheduleSave();
    return s;
  }

  const pruneInterval = setInterval(() => {
    const agora = Date.now();
    let changed = false;
    for (const s of salas.values()) {
      if (!s.tv && s.cels.size === 0 && agora - s.uso > ROOM_TTL) {
        apagaSala(s);
        changed = true;
      }
    }
    if (changed) scheduleSave();
  }, 3600 * 1000);
  if (pruneInterval.unref) pruneInterval.unref();

  function dispose() {
    clearTimeout(saveTimer);
    clearInterval(pruneInterval);
  }

  loadInitial();

  return {
    getByToken: (t) => salas.get(String(t || '')),
    getTokenByCode: (code) => codigos.get(String(code || '').replace(/\D/g, '')),
    criaOuReaproveitaSala,
    apagaSala,
    scheduleSave,
    flush,
    dispose
  };
}

module.exports = { createSalasRepo };
