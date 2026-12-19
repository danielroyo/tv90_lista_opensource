'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { startTestServer } = require('./helpers/testServer');

const ROOT = path.resolve(__dirname, '..', '..');

test('player/: integridade de index.html, módulos player/js/*, assets e ausência de legado', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // Nenhum legado removido deve permanecer
  assert.ok(!/tv90DownloadStandaloneSite/.test(html), 'index.html não deve conter tv90DownloadStandaloneSite');
  assert.ok(!/document\.write\s*\(/.test(html), 'index.html não deve usar document.write');
  assert.ok(!/id="modalBeer"/.test(html), 'index.html não deve conter #modalBeer');
  assert.ok(!/id="modalAchievements"/.test(html), 'index.html não deve conter #modalAchievements');
  assert.ok(!/id="achToast"/.test(html), 'index.html não deve conter #achToast');

  // Todos os assets/scripts/styles referenciados em index.html devem existir
  const refs = [...html.matchAll(/(?:src|href)="\.\/(player\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 10, 'esperado >= 10 referências ./player/ em index.html');
  for (const rel of refs) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `arquivo referenciado ausente: ${rel}`);
  }

  // Todos os módulos JS em player/js/ devem ter sintaxe válida e assets existentes
  const jsDir = path.join(ROOT, 'player', 'js');
  const jsFiles = fs.readdirSync(jsDir).filter(f => f.endsWith('.js'));
  assert.ok(jsFiles.length >= 8, 'esperado >= 8 módulos em player/js/');
  for (const f of jsFiles) {
    const code = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.doesNotThrow(() => new vm.Script(code, { filename: f }), `erro de sintaxe em player/js/${f}`);
    const assetRefs = [...code.matchAll(/['"]\.\/(player\/assets\/[^'"?]+)/g)].map(m => m[1]);
    for (const rel of assetRefs) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `asset ausente em ${f}: ${rel}`);
    }
  }
});

test('player/: /player/assets/* servido com Cache-Control immutable e ETag', async () => {
  const ctx = await startTestServer();
  try {
    const r = await fetch(`${ctx.baseUrl}/player/assets/tv-frame-canguru_v2.webp`);
    assert.equal(r.status, 200);
    assert.match(String(r.headers.get('cache-control') || ''), /immutable/i);
    assert.ok(r.headers.get('etag'), 'esperado ETag em /player/assets/*');
  } finally {
    await ctx.close();
  }
});

test('player/js/scheduler.js + effects.js: MADRUGADA, Encerramento, Plantão dinâmico e dead_links', () => {
  const deadIds = new Set(['dead1234567']);
  const sandbox = {
    window: {
      TV90: {
        deadIds,
        isDeadVideo: (v) => !!(v && deadIds.has(typeof v === 'string' ? v : v.id))
      }
    },
    document: {
      documentElement: { classList: { toggle() {} } },
      hidden: false,
      addEventListener() {}
    },
    localStorage: { getItem: () => null, setItem() {} },
    console,
    setTimeout,
    clearTimeout,
    currentMode: 'AOVIVO',
    DAY_CODES: ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'],
    CHANNELS: [
      {
        name: 'GLOBO',
        number: 4,
        videos: [
          { id: 'vidManha001', show_name: 'TV Colosso', dia: 'TODOS', horarios: ['MANHA'] },
          { id: 'vidMadru001', show_name: 'Corujão', dia: 'TODOS', horarios: ['MADRUGADA'] },
          { id: 'dead1234567', show_name: 'Corujão', dia: 'TODOS', horarios: ['MADRUGADA'] },
          { id: 'encGlobo001', show_name: 'Encerramento', dia: 'TODOS', horarios: ['MADRUGADA'], start: 19 },
          { id: 'plaGlobo001', show_name: 'Plantão', dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] }
        ]
      },
      {
        name: 'CULTURA',
        number: 2,
        videos: [
          { id: 'vidCult0001', show_name: 'Castelo Rá-Tim-Bum', dia: 'TODOS', horarios: ['TARDE'] },
          { id: 'encCult0001', show_name: 'Encerramento', dia: 'TODOS', horarios: ['MADRUGADA'], start: 27 }
        ]
      }
    ]
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    function currentDayCode(at) {
      const d = at instanceof Date ? at : new Date(at == null ? Date.now() : at);
      return ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'][d.getDay()];
    }
  `, sandbox);
  const mockChannelsJson = JSON.stringify(sandbox.CHANNELS);
  delete sandbox.CHANNELS;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'player', 'js', 'scheduler.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'player', 'js', 'effects.js'), 'utf8'), sandbox);
  vm.runInContext(`CHANNELS.length = 0; CHANNELS.push(...JSON.parse(${JSON.stringify(mockChannelsJson)}));`, sandbox);
  const vmChannels = vm.runInContext('CHANNELS', sandbox);

  // Períodos do dia
  assert.equal(sandbox.currentPeriodCode(new Date(2026, 5, 10, 0, 0)), 'MADRUGADA');
  assert.equal(sandbox.currentPeriodCode(new Date(2026, 5, 10, 4, 59)), 'MADRUGADA');
  assert.equal(sandbox.currentPeriodCode(new Date(2026, 5, 10, 5, 0)), 'MANHA');
  assert.equal(sandbox.currentPeriodCode(new Date(2026, 5, 10, 14, 0)), 'TARDE');
  assert.equal(sandbox.currentPeriodCode(new Date(2026, 5, 10, 21, 0)), 'NOITE');

  // Janela final da madrugada (04:30-04:59)
  assert.equal(sandbox.isFinalMadrugadaWindow(new Date(2026, 5, 10, 4, 29)), false);
  assert.equal(sandbox.isFinalMadrugadaWindow(new Date(2026, 5, 10, 4, 30)), true);
  assert.equal(sandbox.isFinalMadrugadaWindow(new Date(2026, 5, 10, 4, 59)), true);

  // Elegibilidade MADRUGADA + exclusão de dead_links, Encerramento e Plantão
  const madru2h = new Date(2026, 5, 10, 2, 0).getTime();
  const manha9h = new Date(2026, 5, 10, 9, 0).getTime();
  const globo = vmChannels[0].videos;
  assert.equal(sandbox.videoEligible(globo[0], 'AOVIVO', manha9h), true);
  assert.equal(sandbox.videoEligible(globo[0], 'AOVIVO', madru2h), false);
  assert.equal(sandbox.videoEligible(globo[1], 'AOVIVO', madru2h), true);
  assert.equal(sandbox.videoEligible(globo[1], 'AOVIVO', manha9h), false);
  assert.equal(sandbox.videoEligible(globo[2], 'AOVIVO', madru2h), false, 'dead_link deve ser ignorado');
  assert.equal(sandbox.videoEligible(globo[3], 'AOVIVO', madru2h), false, 'Encerramento não entra no sorteio normal');
  assert.equal(sandbox.videoEligible(globo[4], 'AOVIVO', manha9h), false, 'Plantão não entra no sorteio normal');

  // hasMadrugadaProgramming, pickEncerramentoVideo e pickPlantaoVideo
  assert.equal(vm.runInContext(`hasMadrugadaProgramming(0, ${madru2h})`, sandbox), true);
  assert.equal(vm.runInContext(`hasMadrugadaProgramming(1, ${madru2h})`, sandbox), false);
  assert.equal(sandbox.pickEncerramentoVideo(0).id, 'encGlobo001');
  assert.equal(sandbox.pickEncerramentoVideo(1).id, 'encCult0001');
  assert.equal(sandbox.pickPlantaoVideo(vmChannels[0]).id, 'plaGlobo001');
  assert.equal(sandbox.pickPlantaoVideo(vmChannels[1]), null);
});
