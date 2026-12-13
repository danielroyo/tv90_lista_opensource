'use strict';

const { DEFAULT_CONFIG, sanitizeConfig } = require('../config/constants');

function createConfigRepo({ configFile, store }) {
  let appConfig = sanitizeConfig(store.readJsonSafeSync(configFile, DEFAULT_CONFIG));

  function get() {
    return appConfig;
  }

  async function save(raw, { silent = false } = {}) {
    const clean = sanitizeConfig(raw);
    await store.writeAtomic(configFile, clean, { label: 'config.json', pretty: true, silent });
    appConfig = clean;
    return appConfig;
  }

  async function patch(partial) {
    const d = (partial && typeof partial === 'object') ? partial : {};
    const merged = {
      comerciais: {
        ...appConfig.comerciais,
        ...(d.comerciais || {}),
        entreProgramas: {
          ...appConfig.comerciais.entreProgramas,
          ...((d.comerciais && d.comerciais.entreProgramas) || {})
        },
        meioPrograma: {
          ...appConfig.comerciais.meioPrograma,
          ...((d.comerciais && d.comerciais.meioPrograma) || {})
        }
      },
      geral: {
        ...appConfig.geral,
        ...(d.geral || {})
      }
    };
    return save(merged);
  }

  return { get, save, patch };
}

module.exports = { createConfigRepo };
