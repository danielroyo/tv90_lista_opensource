'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GUIA_PATH = path.resolve(__dirname, '..', '..', 'player', 'js', 'guia.js');

function loadGuiaSandbox() {
  const code = fs.readFileSync(GUIA_PATH, 'utf8');
  const sandbox = {
    window: {},
    document: {
      addEventListener() {},
      removeEventListener() {},
      createElement() {
        return {
          setAttribute() {},
          addEventListener() {},
          querySelector() { return null; },
          querySelectorAll() { return []; },
          classList: { add() {}, remove() {}, toggle() {} },
          innerHTML: ''
        };
      },
      body: { appendChild() {} }
    },
    Date,
    Math,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    setInterval,
    clearInterval,
    encodeURIComponent
  };
  vm.runInNewContext(code, sandbox, { filename: 'guia.js' });
  return sandbox.window.TV90.guia;
}

const sampleChannels = [
  {
    name: 'GLOBO',
    number: 4,
    videos: [
      { id: 'v1', title: 'Programa A', show_name: 'Show A', duration: 1800, dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] },
      { id: 'v2', title: 'Programa B', show_name: 'Show B', duration: 1800, dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] },
      { id: 'v3', title: 'Programa C', show_name: 'Show C', duration: 1800, dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] },
      { id: 'v4', title: 'Programa D', show_name: 'Show D', duration: 2400, dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] },
      { id: 'v5', title: 'Programa E', show_name: 'Show E', duration: 1500, dia: 'TODOS', horarios: ['MANHA', 'TARDE', 'NOITE'] },
      { id: 'enc1', title: 'Encerramento Globo', show_name: 'Encerramento', duration: 120, dia: 'TODOS', horarios: ['MADRUGADA'] }
    ]
  }
];

const sampleComms = [
  { id: 'c1', duration: 30 },
  { id: 'c2', duration: 45 },
  { id: 'c3', duration: 30 }
];

function makeOpts(overrides = {}) {
  return {
    channels: sampleChannels,
    commercials: sampleComms,
    meioEnabled: false,
    config: {
      comerciais: {
        entreProgramas: { ativo: true, chancePercent: 100, minComerciais: 2, maxComerciais: 2, maxDuracaoBlocoSeg: 120 },
        meioPrograma: { duracaoMinimaProgramaMin: 20, intervaloMinutosMin: 8, intervaloMinutosMax: 10, margemSegurancaMin: 5, minComerciais: 2, maxComerciais: 2, maxDuracaoBlocoSeg: 120 }
      }
    },
    videoEligible: (v, _mode, refDate) => {
      const show = String(v.show_name || '').toLowerCase();
      if (show === 'encerramento' || show === 'plantao') return false;
      const h = refDate.getHours();
      const period = h < 5 ? 'MADRUGADA' : h < 12 ? 'MANHA' : h < 18 ? 'TARDE' : 'NOITE';
      return Array.isArray(v.horarios) && v.horarios.includes(period);
    },
    ...overrides
  };
}

test('guia.js: grade determinística reproduz mesma ordem na mesma data e muda em outra data', () => {
  const guia = loadGuiaSandbox();
  const d1 = new Date('2026-12-19T10:00:00');
  const d2 = new Date('2026-12-20T10:00:00');

  const s1a = guia.buildChannelDaySchedule(0, d1, makeOpts());
  const s1b = guia.buildChannelDaySchedule(0, d1, makeOpts());
  const s2 = guia.buildChannelDaySchedule(0, d2, makeOpts());

  assert.deepEqual(
    s1a.items.map((i) => ({ s: i.startSec, e: i.endSec, id: i.videoId })),
    s1b.items.map((i) => ({ s: i.startSec, e: i.endSec, id: i.videoId }))
  );
  const manha1 = s1a.items.filter((i) => i.period === 'MANHA').map((i) => i.videoId).join(',');
  const manha2 = s2.items.filter((i) => i.period === 'MANHA').map((i) => i.videoId).join(',');
  assert.notEqual(manha1, manha2);
});

test('guia.js: entreProgramas e meioPrograma alteram cálculo de horários e segmentos mantendo item contínuo', () => {
  const guia = loadGuiaSandbox();
  const d = new Date('2026-12-19T10:00:00');

  const semEp = guia.buildChannelDaySchedule(0, d, makeOpts({
    meioEnabled: false,
    config: { comerciais: { entreProgramas: { ativo: false }, meioPrograma: {} } }
  }));
  const comEp = guia.buildChannelDaySchedule(0, d, makeOpts({ meioEnabled: false }));

  const firstManhaSem = semEp.items.filter((i) => i.period === 'MANHA');
  const firstManhaCom = comEp.items.filter((i) => i.period === 'MANHA');
  assert.equal(firstManhaSem[1].startSec, firstManhaSem[0].endSec);
  assert.ok(firstManhaCom[1].startSec > firstManhaCom[0].endSec, 'entreProgramas deve criar intervalo entre programas');

  const comMeio = guia.buildChannelDaySchedule(0, d, makeOpts({ meioEnabled: true }));
  const manhaMeio = comMeio.items.filter((i) => i.period === 'MANHA');
  assert.ok(manhaMeio[0].segments.some((s) => s.type === 'break'), 'meioPrograma ligado deve gerar segmentos break internos');
  assert.ok(manhaMeio[0].durationSec > firstManhaCom[0].durationSec, 'duração total do item deve incluir breaks internos');

  const nowOnBreakOrProg = guia.getNowPlaying(0, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 5, 0, 30).getTime(), makeOpts({ meioEnabled: true }));
  assert.ok(nowOnBreakOrProg);
  assert.equal(nowOnBreakOrProg.isCommercialBreak, false);
  assert.equal(nowOnBreakOrProg.offsetSec, 30);
});

test('guia.js: MADRUGADA sem programação agenda Encerramento seguido de FORA DO AR até 05:00', () => {
  const guia = loadGuiaSandbox();
  const d = new Date('2026-12-19T01:00:00');
  const sched = guia.buildChannelDaySchedule(0, d, makeOpts());
  const mad = sched.items.filter((i) => i.period === 'MADRUGADA');
  assert.equal(mad.length, 2);
  assert.equal(mad[0].isEncerramento, true);
  assert.equal(mad[0].startSec, 0);
  assert.equal(mad[1].isOffAir, true);
  assert.equal(mad[1].endSec, 5 * 3600);
});

test('guia.js: oculta vinheta, comercial e chamada da grade visual', () => {
  const guia = loadGuiaSandbox();
  const d = new Date('2026-12-19T10:00:00');
  const channelsWithNoise = [{
    name: 'GLOBO',
    number: 5,
    videos: [
      { id: 'v1', title: 'Desenho', show_name: 'Caverna', tipo: 'desenho', duration: 1800, dia: 'TODOS', horarios: ['MANHA'] },
      { id: 'ch1', title: 'Chamada Novela', show_name: '', tipo: 'chamada', duration: 60, dia: 'TODOS', horarios: ['MANHA'] },
      { id: 'vn1', title: 'Vinheta Globo', show_name: 'Vinheta', tipo: 'vinheta', duration: 30, dia: 'TODOS', horarios: ['MANHA'] },
      { id: 'cm1', title: 'Comercial Refrigerante', show_name: 'Comercial', tipo: 'comercial', duration: 30, dia: 'TODOS', horarios: ['MANHA'] },
      { id: 'cm2', title: 'Intervalo - TV Record (21/12/1998)', show_name: 'Comerciais', tipo: '', duration: 211, dia: 'TODOS', horarios: ['MANHA'] }
    ]
  }];
  const sched = guia.buildChannelDaySchedule(0, d, makeOpts({ channels: channelsWithNoise }));
  const manhaIds = sched.items.filter((i) => i.period === 'MANHA').map((i) => i.videoId);
  assert.ok(manhaIds.includes('v1'));
  assert.ok(!manhaIds.includes('ch1'));
  assert.ok(!manhaIds.includes('vn1'));
  assert.ok(!manhaIds.includes('cm1'));
  assert.ok(!manhaIds.includes('cm2'));
});

test('guia.js: sorteio por programa nunca coloca 3 episódios seguidos do mesmo programa quando há outros', () => {
  const guia = loadGuiaSandbox();
  const d = new Date('2026-12-19T14:00:00');
  const videos = [];
  for (let i = 1; i <= 15; i++) {
    videos.push({ id: `b${i}`, title: `Bobby ${i}`, show_name: 'Bobby', tipo: 'desenho', duration: 1200, dia: 'TODOS', horarios: ['TARDE'] });
  }
  for (let i = 1; i <= 2; i++) {
    videos.push({ id: `j${i}`, title: `SPTV ${i}`, show_name: 'SPTV', tipo: 'jornal', duration: 1200, dia: 'TODOS', horarios: ['TARDE'] });
    videos.push({ id: `e${i}`, title: `Escolinha ${i}`, show_name: 'Escolinha', tipo: 'variedades', duration: 1200, dia: 'TODOS', horarios: ['TARDE'] });
  }
  const sched = guia.buildChannelDaySchedule(0, d, makeOpts({
    channels: [{ name: 'GLOBO', number: 5, videos }]
  }));
  const tarde = sched.items.filter((i) => i.period === 'TARDE');
  assert.ok(tarde.length >= 6);
  let run = 1;
  for (let i = 1; i < tarde.length; i++) {
    if (tarde[i].showName === tarde[i - 1].showName) {
      run++;
      assert.ok(run <= 2, `Programa "${tarde[i].showName}" apareceu ${run}x seguidas`);
    } else {
      run = 1;
    }
  }
});
