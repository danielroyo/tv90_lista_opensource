'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startTestServer } = require('./helpers/testServer');

test('UID estável protege bulk edit/delete contra deslocamento de índice', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  // Adiciona mais 2 vídeos no SBT
  await ctx.request('/api/lista/commit', {
    method: 'POST',
    body: {
      items: [
        { id: 'SbtVideo002', title: 'Chapolin Ep 2', canal: 'SBT', duration: 1200 },
        { id: 'SbtVideo003', title: 'Show do Milhão', canal: 'SBT', duration: 2400 }
      ]
    }
  });

  const before = await ctx.request('/api/lista');
  const sbtItems = before.data.items.filter(x => x.canal === 'SBT');
  assert.equal(sbtItems.length, 3);
  const firstItem = sbtItems[0];
  const thirdItem = sbtItems[2];
  assert.match(thirdItem.key, /^v_[0-9a-f]{12}$/);

  // Remove o primeiro item (desloca todos os índices do array ch.videos no servidor!)
  const delRes = await ctx.request('/api/lista/bulk', {
    method: 'DELETE',
    body: { keys: [firstItem.key] }
  });
  assert.equal(delRes.data.deleted, 1);

  // Edita o terceiro item usando a key capturada ANTES da remoção do primeiro
  const patchRes = await ctx.request('/api/lista/bulk', {
    method: 'PATCH',
    body: { keys: [thirdItem.key], patch: { show_name: 'Show do Milhão Especial' } }
  });
  assert.equal(patchRes.data.updated, 1);

  const after = await ctx.request('/api/lista');
  const target = after.data.items.find(x => x.id === 'SbtVideo003');
  const untouched = after.data.items.find(x => x.id === 'SbtVideo002');
  assert.equal(target.show_name, 'Show do Milhão Especial');
  assert.equal(untouched.show_name, '');
});

test('Mover vídeos entre canais preserva mesmo ID em horários distintos e evita descarte silencioso', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  // Mesmo vídeo agendado em dois dias/turnos diferentes no SBT
  const addRes = await ctx.request('/api/lista/commit', {
    method: 'POST',
    body: {
      items: [
        { id: 'SameIdVid01', title: 'Vinheta SBT', canal: 'SBT', dia: 'SEG', horarios: ['MANHA'] },
        { id: 'SameIdVid01', title: 'Vinheta SBT', canal: 'SBT', dia: 'SAB', horarios: ['NOITE'] }
      ]
    }
  });
  assert.equal(addRes.data.added.length, 2);

  const list1 = await ctx.request('/api/lista');
  const keysToMove = list1.data.items.filter(x => x.id === 'SameIdVid01').map(x => x.key);
  assert.equal(keysToMove.length, 2);

  // Move ambos para CULTURA: nenhum dos dois pode sumir!
  const moveRes = await ctx.request('/api/lista/bulk', {
    method: 'PATCH',
    body: { keys: keysToMove, patch: { canal: 'CULTURA' } }
  });
  assert.equal(moveRes.status, 200);
  assert.equal(moveRes.data.moved, 2);

  const list2 = await ctx.request('/api/lista');
  const inCultura = list2.data.items.filter(x => x.id === 'SameIdVid01' && x.canal === 'CULTURA');
  assert.equal(inCultura.length, 2);

  // Se tentarmos mover outro item idêntico já existente no destino, não pode apagar da origem
  await ctx.request('/api/lista/commit', {
    method: 'POST',
    body: {
      items: [{ id: 'SameIdVid01', title: 'Vinheta SBT', canal: 'SBT', dia: 'SEG', horarios: ['MANHA'] }]
    }
  });
  const list3 = await ctx.request('/api/lista');
  const dupInSbt = list3.data.items.find(x => x.id === 'SameIdVid01' && x.canal === 'SBT');

  const moveCollision = await ctx.request('/api/lista/bulk', {
    method: 'PATCH',
    body: { keys: [dupInSbt.key], patch: { canal: 'CULTURA' } }
  });
  assert.equal(moveCollision.data.skippedDuplicates, 1);

  const list4 = await ctx.request('/api/lista');
  assert.ok(list4.data.items.find(x => x.id === 'SameIdVid01' && x.canal === 'SBT'));
});

test('Renomear canal propaga em cascata (lista, fontes, rules, review, ignorados) e excluir respeita move vs delete', async (t) => {
  const ctx = await startTestServer({
    initialFontes: {
      autoSync: { enabled: false, days: [0], time: '03:00' },
      globalRules: [{ keyword: 'chaves', canal: 'SBT', show_name: 'Chaves' }],
      sources: [
        {
          id: 'src_test1',
          name: 'Fonte SBT',
          url: 'https://www.youtube.com/playlist?list=PL_SBT',
          canal: 'SBT',
          rules: [{ keyword: 'chapolin', canal: 'SBT', show_name: 'Chapolin' }]
        }
      ]
    },
    initialReview: {
      items: [{ id: 'RevSbt00001', title: 'Pendente SBT', canal: 'SBT', horarios: ['NOITE'] }]
    },
    initialIgnored: {
      items: [{ id: 'IgnSbt00001', title: 'Ignorado SBT', canal: 'SBT', horarios: ['MANHA'] }]
    }
  });
  t.after(() => ctx.close());

  // 1. Renomear SBT -> SBT ANOS 90
  const ren = await ctx.request('/api/canais/SBT', {
    method: 'PATCH',
    body: { canal: 'SBT ANOS 90' }
  });
  assert.equal(ren.status, 200);
  assert.equal(ren.data.cascaded.fontes, 3); // src.canal + src.rules + globalRules
  assert.equal(ren.data.cascaded.review, 1);
  assert.equal(ren.data.cascaded.ignored, 1);

  const fontesAfter = await ctx.request('/api/fontes');
  assert.equal(fontesAfter.data.sources[0].canal, 'SBT ANOS 90');
  assert.equal(fontesAfter.data.sources[0].rules[0].canal, 'SBT ANOS 90');
  assert.equal(fontesAfter.data.globalRules[0].canal, 'SBT ANOS 90');

  const revAfter = await ctx.request('/api/review');
  assert.equal(revAfter.data.pending[0].canal, 'SBT ANOS 90');
  assert.equal(revAfter.data.ignored[0].canal, 'SBT ANOS 90');

  // 2. Excluir canal com videosAction=move
  const delMove = await ctx.request(`/api/canais/${encodeURIComponent('SBT ANOS 90')}?videosAction=move`, {
    method: 'DELETE'
  });
  assert.equal(delMove.status, 200);
  assert.equal(delMove.data.movedVideos, 1);

  const listaAfterMove = await ctx.request('/api/lista');
  const chavInUnk = listaAfterMove.data.items.find(x => x.id === 'vidSbtChav1');
  assert.equal(chavInUnk.canal, 'UNKNOWN');

  // Fontes e revisão órfãs também caem para UNKNOWN
  const fontesAfterMove = await ctx.request('/api/fontes');
  assert.equal(fontesAfterMove.data.sources[0].canal, 'UNKNOWN');

  // 3. Excluir CULTURA com videosAction=delete (apaga canal e vídeos + gera backup)
  const delPurge = await ctx.request('/api/canais/CULTURA?videosAction=delete', {
    method: 'DELETE'
  });
  assert.equal(delPurge.status, 200);
  assert.equal(delPurge.data.deletedVideos, 1);

  const listaAfterPurge = await ctx.request('/api/lista');
  assert.equal(listaAfterPurge.data.items.find(x => x.id === 'vidCultura1'), undefined);

  const backupsDir = path.join(ctx.dataDir, 'backups');
  const baks = fs.readdirSync(backupsDir);
  assert.ok(baks.some(f => f.includes('delete-canal-move')));
  assert.ok(baks.some(f => f.includes('delete-canal-purge')));
});

test('/api/lista/probe fallback via oEmbed não lança ReferenceError nem muta a grade', async (t) => {
  const ctx = await startTestServer({
    deps: {
      runYtDlp: async () => { throw new Error('yt-dlp indisponível temporariamente'); },
      fetchFn: async (url) => {
        if (url.includes('/oembed?')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ title: 'Fallback OEmbed Video', author_name: 'Canal Retrô' })
          };
        }
        // fetchYouTubeFast falha para forçar caminho do yt-dlp -> catch -> oEmbed
        return { ok: false, status: 500, text: async () => '' };
      }
    }
  });
  t.after(() => ctx.close());

  const before = await ctx.request('/api/lista');
  const countBefore = before.data.total;

  const probe = await ctx.request('/api/lista/probe', {
    method: 'POST',
    body: { urls: ['https://www.youtube.com/watch?v=ProbeVid123'] }
  });
  assert.equal(probe.status, 200);
  assert.equal(probe.data.entries.length, 1);
  assert.equal(probe.data.entries[0].id, 'ProbeVid123');
  assert.equal(probe.data.entries[0].manualFallback, true);
  assert.equal(probe.data.entries[0].title, 'Fallback OEmbed Video');

  const after = await ctx.request('/api/lista');
  assert.equal(after.data.total, countBefore);
});

test('Backup completo e replace preservam ativo, agregadorTipo, showTypes, config e globalRules', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  await ctx.request('/api/config', {
    method: 'PATCH',
    body: { comerciais: { historicoNaoRepetir: 42 } }
  });
  await ctx.request('/api/canais/CULTURA', {
    method: 'PATCH',
    body: { ativo: false }
  });
  await ctx.request('/api/fontes/config', {
    method: 'PATCH',
    body: { globalRules: [{ keyword: 'filme', canal: 'VHS', show_name: 'Cinema 90' }] }
  });

  const bkp = await ctx.request('/api/lista/export?fmt=backup');
  assert.equal(bkp.status, 200);

  // Altera tudo antes de restaurar
  await ctx.request('/api/config', { method: 'PATCH', body: { comerciais: { historicoNaoRepetir: 5 } } });
  await ctx.request('/api/canais/VHS', { method: 'DELETE' });
  await ctx.request('/api/lista/show-types', { method: 'PATCH', body: { map: { 'Chaves': '' } } });

  // Restaura backup em modo replace
  const restore = await ctx.request('/api/lista/import-file', {
    method: 'POST',
    body: { format: 'json', mode: 'replace', content: bkp.text }
  });
  assert.equal(restore.status, 200);
  assert.equal(restore.data.detected, 'backup');

  const chs = await ctx.request('/api/canais');
  const vhs = chs.data.channels.find(c => c.canal === 'VHS');
  const cultura = chs.data.channels.find(c => c.canal === 'CULTURA');
  assert.ok(vhs);
  assert.equal(vhs.agregadorTipo, 'filme');
  assert.equal(cultura.ativo, false);

  const lista = await ctx.request('/api/lista');
  assert.equal(lista.data.showTypes['Chaves'], 'serie');

  const cfg = await ctx.request('/api/config');
  assert.equal(cfg.data.config.comerciais.historicoNaoRepetir, 42);

  const fnt = await ctx.request('/api/fontes');
  assert.equal(fnt.data.globalRules.length, 1);
});

test('Arquivo corrompido é preservado como .corrupt e escritas concorrentes não deixam .tmp', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  // Dispara 12 gravações paralelas na lista
  const writes = Array.from({ length: 12 }, (_, i) => {
    const id = `ConcVid${String(i).padStart(4, '0')}`;
    return ctx.request('/api/lista/commit', {
      method: 'POST',
      body: { items: [{ id, title: `Concorrente ${i}`, canal: 'SBT' }] }
    });
  });
  const results = await Promise.all(writes);
  assert.ok(results.every(r => r.status === 200));

  const files = fs.readdirSync(ctx.dataDir);
  assert.equal(files.filter(f => f.includes('.tmp')).length, 0);
  const parsedDisk = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'tv90_lista.json'), 'utf8'));
  assert.equal(parsedDisk.total_videos, 14);

  // Testa preservação real de arquivo JSON corrompido no boot
  const os = require('os');
  const { createApp } = require('../server');
  const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tv90-corrupt-'));
  try {
    fs.writeFileSync(path.join(badDir, 'config.json'), '{ json quebrado !!!', 'utf8');
    const app2 = createApp({ port: 0, dataDir: badDir, silent: true });
    await app2.close();
    const badFiles = fs.readdirSync(badDir);
    assert.ok(badFiles.some(f => f.startsWith('config.json.corrupt.')));
  } finally {
    fs.rmSync(badDir, { recursive: true, force: true });
  }
});
