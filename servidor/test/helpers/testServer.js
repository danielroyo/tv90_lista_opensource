'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../../server');

const SAMPLE_LISTA = {
  source: 'TV90 Test Seed',
  showTypes: {
    'Chaves': 'serie',
    'Castelo Rá-Tim-Bum': 'desenho'
  },
  channels: [
    {
      canal: 'CULTURA',
      numero: 2,
      ativo: true,
      agregadorTipo: '',
      videos: [
        {
          id: 'vidCultura1',
          title: 'Castelo Rá-Tim-Bum Ep 1',
          duration: 1500,
          duration_string: '25:00',
          upload_date: '19940509',
          upload_date_iso: '1994-05-09',
          channel: 'TV Cultura Oficial',
          channel_id: 'UC_cultura',
          url: 'https://www.youtube.com/watch?v=vidCultura1',
          dia: 'TODOS',
          horarios: ['MANHA', 'TARDE'],
          kids: true,
          musica: false,
          playlist: 'no',
          show_name: 'Castelo Rá-Tim-Bum',
          tipo: 'desenho',
          tv90_channel: 'CULTURA',
          tv90_channel_number: 2
        }
      ]
    },
    {
      canal: 'SBT',
      numero: 4,
      ativo: true,
      agregadorTipo: '',
      videos: [
        {
          id: 'vidSbtChav1',
          title: 'Chaves - Acapulco',
          duration: 1320,
          duration_string: '22:00',
          upload_date: '19900101',
          upload_date_iso: '1990-01-01',
          channel: 'SBT Retrô',
          channel_id: 'UC_sbt',
          url: 'https://www.youtube.com/watch?v=vidSbtChav1',
          dia: 'TODOS',
          horarios: ['MANHA', 'TARDE', 'NOITE'],
          kids: true,
          musica: false,
          playlist: 'no',
          show_name: 'Chaves',
          tipo: '',
          tv90_channel: 'SBT',
          tv90_channel_number: 4
        }
      ]
    },
    {
      canal: 'VHS',
      numero: 99,
      ativo: true,
      agregadorTipo: 'filme',
      videos: []
    }
  ]
};

async function startTestServer(options = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tv90-test-'));
  const listaSeed = options.initialLista !== undefined
    ? options.initialLista
    : structuredClone(SAMPLE_LISTA);

  if (listaSeed !== null) {
    fs.writeFileSync(path.join(dataDir, 'tv90_lista.json'), JSON.stringify(listaSeed, null, 2), 'utf8');
  }
  if (options.initialConfig) {
    fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify(options.initialConfig, null, 2), 'utf8');
  }
  if (options.initialFontes) {
    fs.writeFileSync(path.join(dataDir, 'fontes.json'), JSON.stringify(options.initialFontes, null, 2), 'utf8');
  }
  if (options.initialReview) {
    fs.writeFileSync(path.join(dataDir, 'review.json'), JSON.stringify(options.initialReview, null, 2), 'utf8');
  }
  if (options.initialIgnored) {
    fs.writeFileSync(path.join(dataDir, 'ignorados.json'), JSON.stringify(options.initialIgnored, null, 2), 'utf8');
  }
  if (options.initialDead) {
    fs.writeFileSync(path.join(dataDir, 'dead_links.json'), JSON.stringify(options.initialDead, null, 2), 'utf8');
  }

  const defaultDeps = {
    runYtDlp: async () => [],
    runYtDlpMeta: async () => ({ playlistTitle: 'Mock Playlist', playlistCount: 5, sourceType: 'playlist' }),
    fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ title: 'Mock Title', author_name: 'Mock Author' }), text: async () => '' }),
    ...(options.deps || {})
  };

  const app = createApp({
    port: 0,
    dataDir,
    siteDir: options.siteDir,
    silent: options.silent !== false,
    deps: defaultDeps
  });

  const addr = await app.start(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}`;

  async function request(urlPath, init = {}) {
    const headers = { ...(init.headers || {}) };
    let body = init.body;
    if (body !== undefined && typeof body === 'object' && !Buffer.isBuffer(body)) {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      body = JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: init.method || 'GET',
      headers,
      body,
      redirect: init.redirect || 'manual'
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {}
    return { status: res.status, headers: res.headers, text, data };
  }

  async function close() {
    await app.close();
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
    } catch (e) {}
  }

  return { app, dataDir, baseUrl, wsBaseUrl, request, close };
}

module.exports = { startTestServer, SAMPLE_LISTA };
