'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers/testServer');

test('Paginação, filtros (sem acento + Regex + pills), facets e /api/review/ids', async (t) => {
  const pendingSeed = [
    {
      id: 'RevItem0001',
      title: 'Castelo Rá-Tim-Bum Episódio 1',
      duration: 1500,
      canal: 'CULTURA',
      dia: 'SEG',
      horarios: ['MANHA', 'TARDE'],
      kids: true,
      musica: false,
      show_name: 'Castelo Rá-Tim-Bum',
      tipo: 'desenho',
      sourceId: 'src_c1',
      sourceName: 'Fonte Cultura',
      existingSchedule: ['CULTURA (TODOS · MANHA)']
    },
    {
      id: 'RevItem0002',
      title: 'Chaves em Acapulco',
      duration: 1320,
      canal: 'SBT',
      dia: 'TODOS',
      horarios: ['TARDE', 'NOITE'],
      kids: true,
      musica: false,
      show_name: 'Chaves',
      tipo: 'serie',
      sourceId: 'src_s1',
      sourceName: 'Fonte SBT'
    },
    {
      id: 'RevItem0003',
      title: 'Jornal Nacional Edição Histórica',
      duration: 2100,
      canal: 'GLOBO',
      dia: 'SEG_A_SAB',
      horarios: ['NOITE'],
      kids: false,
      musica: false,
      show_name: 'Jornal Nacional',
      tipo: 'jornal',
      sourceId: 'src_g1',
      sourceName: 'Fonte Globo'
    }
  ];

  const ignoredSeed = [
    {
      id: 'IgnItem0001',
      title: 'Propaganda Avulsa',
      duration: 30,
      canal: 'SBT',
      dia: 'TODOS',
      horarios: ['MANHA'],
      sourceId: 'src_s1',
      sourceName: 'Fonte SBT'
    }
  ];

  const ctx = await startTestServer({
    initialReview: { items: pendingSeed },
    initialIgnored: { items: ignoredSeed }
  });
  t.after(() => ctx.close());

  // 1. Sem ?page continua retrocompatível ({ pending, ignored })
  const legacy = await ctx.request('/api/review');
  assert.equal(legacy.status, 200);
  assert.equal(legacy.data.pending.length, 3);
  assert.equal(legacy.data.ignored.length, 1);

  // 2. Paginado: página 1 com pageSize=2 ordenado por duration desc
  const p1 = await ctx.request('/api/review?mode=pending&page=1&pageSize=2&sort=duration&dir=desc');
  assert.equal(p1.status, 200);
  assert.equal(p1.data.total, 3);
  assert.equal(p1.data.totalPages, 2);
  assert.equal(p1.data.items.length, 2);
  assert.equal(p1.data.items[0].id, 'RevItem0003');
  assert.equal(p1.data.counts.pending, 3);
  assert.equal(p1.data.counts.ignored, 1);
  assert.equal(p1.data.counts.alerts, 1);
  assert.deepEqual(p1.data.facets.sources, ['Fonte Cultura', 'Fonte Globo', 'Fonte SBT']);

  // 3. Busca ignorando acentos no modo texto livre e no modo Regex
  const noAccentTxt = await ctx.request('/api/review?page=1&q=' + encodeURIComponent('castelo ra-tim-bum'));
  assert.equal(noAccentTxt.data.total, 1);
  assert.equal(noAccentTxt.data.items[0].id, 'RevItem0001');

  const noAccentRx = await ctx.request('/api/review?page=1&regex=1&q=' + encodeURIComponent('edicao\\s+historica'));
  assert.equal(noAccentRx.data.total, 1);
  assert.equal(noAccentRx.data.items[0].id, 'RevItem0003');

  // 4. Bloqueio anti-ReDoS no modo Regex
  const redos = await ctx.request('/api/review?page=1&regex=1&q=' + encodeURIComponent('(a+)+$'));
  assert.equal(redos.status, 200);
  assert.equal(redos.data.total, 0);
  assert.ok(redos.data.searchError);

  // 5. Filtro de pills (incluir + excluir) + alertOnly + /api/review/ids
  const filtersParam = encodeURIComponent(JSON.stringify({
    canais: [{ val: 'GLOBO', neg: true }],
    flags: [{ val: 'kids', neg: false }]
  }));
  const idsRes = await ctx.request(`/api/review/ids?mode=pending&filters=${filtersParam}`);
  assert.equal(idsRes.status, 200);
  assert.deepEqual(idsRes.data.ids.sort(), ['RevItem0001', 'RevItem0002']);

  // 6. Auto-save inline via PATCH /api/review/bulk (com allowEmptyShowName + horarios diretos)
  const patchRes = await ctx.request('/api/review/bulk', {
    method: 'PATCH',
    body: {
      ids: ['RevItem0002'],
      patch: { show_name: '', allowEmptyShowName: true, horarios: ['MADRUGADA'], tipo: 'variedades' }
    }
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.data.updated, 1);

  // 7. Aprovar diretamente por ids + overrides (cross-page)
  const appRes = await ctx.request('/api/review/approve', {
    method: 'POST',
    body: {
      ids: ['RevItem0002'],
      overrides: { RevItem0002: { show_name: 'Chaves Clássico' } }
    }
  });
  assert.equal(appRes.status, 200);
  assert.equal(appRes.data.added, 1);

  const listaAfter = await ctx.request('/api/lista');
  const addedChaves = listaAfter.data.items.find(x => x.id === 'RevItem0002');
  assert.ok(addedChaves);
  assert.equal(addedChaves.show_name, 'Chaves Clássico');
  assert.deepEqual(addedChaves.horarios, ['MADRUGADA']);

  // 8. /api/fontes devolve reviewCounts leves por fonte
  const fontesRes = await ctx.request('/api/fontes');
  assert.equal(fontesRes.status, 200);
  assert.equal(fontesRes.data.reviewCounts.pendingTotal, 2);
  assert.equal(fontesRes.data.reviewCounts.ignoredTotal, 1);
  assert.equal(fontesRes.data.reviewCounts.bySource.src_s1.ignored, 1);
});
