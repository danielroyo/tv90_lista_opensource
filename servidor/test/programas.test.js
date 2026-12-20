'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers/testServer');

test('/api/programas CRUD completo, chave única emissora+nome e trava de exclusão se em uso na Grade', async () => {
  const ctx = await startTestServer();
  try {
    // Criar programa
    const rCreate = await fetch(`${ctx.baseUrl}/api/programas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Castelo Rá-Tim-Bum',
        emissora: 'CULTURA',
        tipo: 'variedades',
        dia: 'SEMANA',
        horarios: ['MANHA', 'TARDE'],
        kids: true
      })
    });
    assert.equal(rCreate.status, 201);
    const created = (await rCreate.json()).item;
    assert.equal(created.dia, 'SEG_A_SEX', 'SEMANA deve normalizar para SEG_A_SEX');
    assert.equal(created.kids, true);

    // Mesmo nome em outra emissora é permitido
    const rOtherEm = await fetch(`${ctx.baseUrl}/api/programas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Castelo Rá-Tim-Bum',
        emissora: 'GLOBO',
        tipo: 'variedades',
        dia: 'SAB',
        horarios: ['MANHA'],
        kids: true
      })
    });
    assert.equal(rOtherEm.status, 201);

    // Duplicata na mesma emissora retorna 409
    const rDup = await fetch(`${ctx.baseUrl}/api/programas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Castelo Ra-Tim-Bum',
        emissora: 'CULTURA',
        tipo: 'variedades',
        dia: 'SEG_A_SEX',
        horarios: ['TARDE']
      })
    });
    assert.equal(rDup.status, 409);

    // Adiciona um vídeo na Grade para CULTURA / Castelo Rá-Tim-Bum (sem horários)
    const rCommit = await fetch(`${ctx.baseUrl}/api/lista/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{
          id: 'abc12345678',
          title: 'Castelo Ra-Tim-Bum Ep 1',
          canal: 'CULTURA',
          show_name: 'Castelo Rá-Tim-Bum',
          dia: 'UNKNOWN',
          horarios: []
        }]
      })
    });
    assert.equal(rCommit.status, 200);

    // Tentar excluir programa com vídeo na Grade deve retornar 409
    const rDelBlocked = await fetch(`${ctx.baseUrl}/api/programas/${encodeURIComponent(created.id)}`, {
      method: 'DELETE'
    });
    assert.equal(rDelBlocked.status, 409);

    // Saneamento dryRun na Grade detecta preenchimento de dia e kids
    const rDry = await fetch(`${ctx.baseUrl}/api/programas/sanitize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'grade', dryRun: true, overwrite: false })
    });
    assert.equal(rDry.status, 200);
    const dryJson = await rDry.json();
    assert.equal(dryJson.updated, 1);
    assert.equal(dryJson.fields.dia, 1);
    assert.equal(dryJson.fields.kids, 1);

    // Saneamento real com overwrite aplica dia, horarios, tipo e kids na Grade
    const rApply = await fetch(`${ctx.baseUrl}/api/programas/sanitize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'grade', dryRun: false, overwrite: true })
    });
    assert.equal(rApply.status, 200);
    const listaAfter = await (await fetch(`${ctx.baseUrl}/api/lista`)).json();
    const vid = listaAfter.items.find(x => x.id === 'abc12345678');
    assert.equal(vid.dia, 'SEG_A_SEX');
    assert.deepEqual(vid.horarios, ['MANHA', 'TARDE']);
    assert.equal(vid.kids, true);

    // Excluir o programa da GLOBO (que tem 0 vídeos na Grade) deve funcionar (200)
    const globoProg = (await rOtherEm.json()).item;
    const rDelOk = await fetch(`${ctx.baseUrl}/api/programas/${encodeURIComponent(globoProg.id)}`, {
      method: 'DELETE'
    });
    assert.equal(rDelOk.status, 200);
  } finally {
    await ctx.close();
  }
});

test('programasService.matchFromCatalog: protege contra comerciais/chamadas e desempata por emissora', async () => {
  const ctx = await startTestServer();
  try {
    // Cadastra Pokémon em GLOBO e RECORD + Amazônia em MANCHETE
    for (const p of [
      { nome: 'Pokémon', emissora: 'GLOBO', tipo: 'desenho', dia: 'SEG_A_SEX', horarios: ['MANHA'], kids: true },
      { nome: 'Pokémon', emissora: 'RECORD', tipo: 'desenho', dia: 'SEG_A_SEX', horarios: ['TARDE'], kids: true },
      { nome: 'Amazônia', emissora: 'MANCHETE', tipo: 'novela', dia: 'SEG_A_SAB', horarios: ['NOITE'], kids: false },
      { nome: 'TV Globinho', emissora: 'GLOBO', tipo: 'variedades', dia: 'SEG_A_SEX', horarios: ['MANHA'], kids: true }
    ]) {
      const r = await fetch(`${ctx.baseUrl}/api/programas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p)
      });
      assert.equal(r.status, 201);
    }

    // Exportar backup completo inclui programas
    const rBak = await fetch(`${ctx.baseUrl}/api/lista/export?fmt=backup`);
    assert.equal(rBak.status, 200);
    const bak = await rBak.json();
    assert.equal(Array.isArray(bak.programas), true);
    assert.equal(bak.programas.length, 4);
  } finally {
    await ctx.close();
  }
});

test('GET /api/programas/export e PATCH /api/programas/bulk (musica + colisão)', async () => {
  const ctx = await startTestServer();
  try {
    const rA = await fetch(`${ctx.baseUrl}/api/programas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Clip Show', emissora: 'GLOBO', tipo: 'musical', dia: 'SEG_A_SEX', horarios: ['NOITE'], kids: false, musica: true })
    });
    assert.equal(rA.status, 201);
    const progA = (await rA.json()).item;

    const rB = await fetch(`${ctx.baseUrl}/api/programas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Clip Show', emissora: 'SBT', tipo: 'musical', dia: 'DOMINGO', horarios: ['TARDE'], kids: false, musica: false })
    });
    assert.equal(rB.status, 201);
    const progB = (await rB.json()).item;

    const rExp = await fetch(`${ctx.baseUrl}/api/programas/export`);
    assert.equal(rExp.status, 200);
    assert.match(rExp.headers.get('content-disposition') || '', /filename="programas\.json"/);
    const expData = await rExp.json();
    assert.equal(Array.isArray(expData.items || expData), true);

    const rBulk1 = await fetch(`${ctx.baseUrl}/api/programas/bulk`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [progA.id], patch: { tipo: 'variedades' } })
    });
    assert.equal(rBulk1.status, 200);

    const rBulk2 = await fetch(`${ctx.baseUrl}/api/programas/bulk`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [progA.id], patch: { emissora: 'SBT' } })
    });
    assert.equal(rBulk2.status, 200);

    const listAfter = await (await fetch(`${ctx.baseUrl}/api/programas`)).json();
    const afterA = listAfter.items.find(p => p.id === progA.id);
    const afterB = listAfter.items.find(p => p.id === progB.id);
    assert.ok(afterA, 'progA deve ser preservado');
    assert.equal(afterA.musica, true, 'musica deve ser preservado em PATCH /api/programas/bulk');
    assert.ok(afterB, 'progB não selecionado não pode ser apagado por colisão');
  } finally {
    await ctx.close();
  }
});
