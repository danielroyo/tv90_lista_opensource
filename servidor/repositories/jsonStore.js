'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

function preserveCorruptFile(filePath, err, logFn) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      const dest = `${filePath}.corrupt.${Date.now()}`;
      fs.copyFileSync(filePath, dest);
      if (typeof logFn === 'function') {
        logFn(`arquivo corrompido preservado em ${dest}: ${(err && err.message) || err}`);
      }
    }
  } catch (copyErr) {
    if (typeof logFn === 'function') {
      logFn('erro ao preservar arquivo corrompido:', copyErr.message);
    }
  }
}

function readJsonSafeSync(filePath, fallback, logFn) {
  if (!filePath || !fs.existsSync(filePath)) {
    return typeof fallback === 'function' ? fallback() : structuredClone(fallback);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    preserveCorruptFile(filePath, e, logFn);
    return typeof fallback === 'function' ? fallback() : structuredClone(fallback);
  }
}

async function createFileSnapshot(filePath, tag, logFn, maxBackups = 20) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const backupDir = path.join(path.dirname(filePath), 'backups');
    await fsp.mkdir(backupDir, { recursive: true });
    const base = path.basename(filePath);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTag = String(tag || 'backup').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dest = path.join(backupDir, `${base}.${stamp}.${safeTag}.bak`);
    await fsp.copyFile(filePath, dest);

    const allFiles = await fsp.readdir(backupDir);
    const matches = allFiles
      .filter(f => f.startsWith(`${base}.`) && f.endsWith('.bak'))
      .sort();
    while (matches.length > maxBackups) {
      const oldest = matches.shift();
      try { await fsp.unlink(path.join(backupDir, oldest)); } catch (e) {}
    }
    return dest;
  } catch (e) {
    if (typeof logFn === 'function') logFn('aviso ao criar snapshot:', e.message);
    return null;
  }
}

async function renameWithRetry(tmpPath, targetPath, retries = 4) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await fsp.rename(tmpPath, targetPath);
      return;
    } catch (err) {
      const retryable = err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES');
      if (!retryable || attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 25 * (attempt + 1)));
    }
  }
}

function createJsonStore({ log }) {
  const queues = new Map(); // filePath -> Promise
  let tmpSeq = 0;

  function writeAtomic(filePath, data, { label = path.basename(filePath), pretty = true, silent = false } = {}) {
    const payload = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    const prev = queues.get(filePath) || Promise.resolve();

    const task = prev.catch(() => {}).then(async () => {
      const tmp = `${filePath}.tmp.${process.pid}.${++tmpSeq}`;
      try {
        await fsp.mkdir(path.dirname(filePath), { recursive: true });
        const fh = await fsp.open(tmp, 'w');
        try {
          await fh.writeFile(payload, 'utf8');
          await fh.sync();
        } finally {
          await fh.close();
        }
        await renameWithRetry(tmp, filePath);
      } catch (e) {
        try { await fsp.unlink(tmp); } catch (cleanupErr) {}
        if (typeof log === 'function') log(`erro ao salvar ${label}:`, e.message);
        if (!silent) {
          const diskErr = new Error(`Falha ao gravar ${label} em disco: ${e.message}`);
          diskErr.isDiskError = true;
          throw diskErr;
        }
      }
    });

    queues.set(filePath, task.catch(() => {}));
    return task;
  }

  async function flushAll() {
    const pending = [...queues.values()];
    if (pending.length) {
      await Promise.allSettled(pending);
    }
  }

  return {
    readJsonSafeSync: (file, fallback) => readJsonSafeSync(file, fallback, log),
    preserveCorruptFile: (file, err) => preserveCorruptFile(file, err, log),
    createSnapshot: (file, tag) => createFileSnapshot(file, tag, log),
    writeAtomic,
    flushAll
  };
}

module.exports = {
  createJsonStore,
  readJsonSafeSync,
  preserveCorruptFile,
  createFileSnapshot
};
