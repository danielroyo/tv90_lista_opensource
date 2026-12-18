'use strict';

const { HttpError } = require('../http/body');
const { videoDupKey } = require('../config/constants');

function createCanaisService({ listaRepo, fontesRepo, deadLinksService, programasService }) {
  function listChannels() {
    const listaData = listaRepo.getData();
    return (listaData.channels || []).map(ch => ({
      canal: ch.canal,
      numero: ch.numero ?? null,
      ativo: ch.ativo !== false,
      agregadorTipo: String(ch.agregadorTipo || '').trim().toLowerCase(),
      count: Array.isArray(ch.videos) ? ch.videos.length : 0
    }));
  }

  async function propagateChannelReferences(oldName, newName) {
    const oldLower = String(oldName || '').trim().toLowerCase();
    if (!oldLower || oldName === newName) return { fontes: 0, review: 0, ignored: 0 };

    let fontesChanged = 0;
    const fontesData = fontesRepo.getFontes();
    for (const src of (fontesData.sources || [])) {
      if (!src) continue;
      if (String(src.canal || '').trim().toLowerCase() === oldLower) {
        src.canal = newName;
        fontesChanged++;
      }
      if (Array.isArray(src.rules)) {
        for (const r of src.rules) {
          if (r && String(r.canal || '').trim().toLowerCase() === oldLower) {
            r.canal = newName;
            fontesChanged++;
          }
        }
      }
    }
    for (const r of (fontesData.globalRules || [])) {
      if (r && String(r.canal || '').trim().toLowerCase() === oldLower) {
        r.canal = newName;
        fontesChanged++;
      }
    }

    let reviewChanged = 0;
    const reviewData = fontesRepo.getReview();
    for (const it of (reviewData.items || [])) {
      if (it && String(it.canal || '').trim().toLowerCase() === oldLower) {
        it.canal = newName;
        reviewChanged++;
      }
    }

    let ignoredChanged = 0;
    const ignoredData = fontesRepo.getIgnored();
    for (const it of (ignoredData.items || [])) {
      if (it && String(it.canal || '').trim().toLowerCase() === oldLower) {
        it.canal = newName;
        ignoredChanged++;
      }
    }

    let programasChanged = 0;
    if (programasService && typeof programasService.renameChannel === 'function') {
      programasChanged = await programasService.renameChannel(oldName, newName);
    }

    const saves = [];
    if (fontesChanged) saves.push(fontesRepo.saveFontes());
    if (reviewChanged) saves.push(fontesRepo.saveReview());
    if (ignoredChanged) saves.push(fontesRepo.saveIgnored());
    if (saves.length) await Promise.all(saves);

    return { fontes: fontesChanged, review: reviewChanged, ignored: ignoredChanged, programas: programasChanged };
  }

  async function createChannel(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const nome = String(d.canal || '').trim();
    if (!nome) throw new HttpError(400, 'Nome do canal é obrigatório');

    const listaData = listaRepo.getData();
    if ((listaData.channels || []).some(c => c.canal.toLowerCase() === nome.toLowerCase())) {
      throw new HttpError(409, 'Já existe um canal com esse nome');
    }

    const num = (d.numero === '' || d.numero === null || d.numero === undefined) ? null : Number(d.numero);
    if (num !== null && !Number.isFinite(num)) {
      throw new HttpError(400, 'Número inválido');
    }

    const agregadorTipo = String(d.agregadorTipo || '').trim().toLowerCase();
    const ch = {
      canal: nome,
      numero: num,
      ativo: d.ativo !== false,
      agregadorTipo,
      videos: []
    };

    listaData.channels.push(ch);
    await listaRepo.save();

    return {
      canal: ch.canal,
      numero: ch.numero,
      ativo: ch.ativo,
      agregadorTipo: ch.agregadorTipo,
      count: 0
    };
  }

  async function updateChannel(targetName, payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const listaData = listaRepo.getData();
    const idx = (listaData.channels || []).findIndex(c => c.canal === targetName);
    if (idx < 0) throw new HttpError(404, 'Canal não encontrado');

    const ch = listaData.channels[idx];
    const oldName = ch.canal;
    let renamedTo = null;

    if (d.canal !== undefined) {
      const novoNome = String(d.canal || '').trim();
      if (!novoNome) throw new HttpError(400, 'Nome do canal não pode ser vazio');
      if (
        novoNome.toLowerCase() !== oldName.toLowerCase()
        && listaData.channels.some((c, i) => i !== idx && c.canal.toLowerCase() === novoNome.toLowerCase())
      ) {
        throw new HttpError(409, 'Já existe um canal com esse nome');
      }
      if (novoNome !== oldName) {
        ch.canal = novoNome;
        for (const v of (ch.videos || [])) {
          if (v) v.tv90_channel = novoNome;
        }
        renamedTo = novoNome;
      }
    }

    if (d.numero !== undefined) {
      const num = (d.numero === '' || d.numero === null) ? null : Number(d.numero);
      if (num !== null && !Number.isFinite(num)) throw new HttpError(400, 'Número inválido');
      ch.numero = num;
      for (const v of (ch.videos || [])) {
        if (v) v.tv90_channel_number = num;
      }
    }

    if (d.ativo !== undefined) ch.ativo = !!d.ativo;

    if (d.agregadorTipo !== undefined) {
      ch.agregadorTipo = String(d.agregadorTipo || '').trim().toLowerCase();
      delete ch.agregadorFilmes;
    }

    await listaRepo.save();
    const cascaded = renamedTo
      ? await propagateChannelReferences(oldName, renamedTo)
      : { fontes: 0, review: 0, ignored: 0 };

    return {
      channel: {
        canal: ch.canal,
        numero: ch.numero ?? null,
        ativo: ch.ativo !== false,
        agregadorTipo: String(ch.agregadorTipo || ''),
        count: (ch.videos || []).length
      },
      cascaded
    };
  }

  async function deleteChannel(targetName, { force = false, videosAction = '' } = {}) {
    const listaData = listaRepo.getData();
    const idx = (listaData.channels || []).findIndex(c => c.canal === targetName);
    if (idx < 0) throw new HttpError(404, 'Canal não encontrado');

    const ch = listaData.channels[idx];
    const vs = Array.isArray(ch.videos) ? ch.videos : [];
    const normalizedAction = String(videosAction || '').trim().toLowerCase() || (force ? 'move' : '');

    if (vs.length > 0 && normalizedAction !== 'move' && normalizedAction !== 'delete') {
      throw new HttpError(
        400,
        `Canal possui ${vs.length} vídeo(s). Escolha mover para UNKNOWN ou excluir os vídeos.`,
        { count: vs.length }
      );
    }

    if (vs.length > 0 && ch.canal === 'UNKNOWN' && normalizedAction === 'move') {
      throw new HttpError(400, 'O canal UNKNOWN já é o destino padrão; para limpá-lo, escolha excluir os vídeos.');
    }

    const snapTag = vs.length === 0
      ? 'delete-canal'
      : (normalizedAction === 'delete' ? 'delete-canal-purge' : 'delete-canal-move');
    await listaRepo.snapshot(snapTag);

    let movedVideos = 0;
    let deletedVideos = 0;

    if (vs.length > 0 && normalizedAction === 'move') {
      let unk = listaData.channels.find(c => c.canal === 'UNKNOWN');
      if (!unk) {
        unk = { canal: 'UNKNOWN', numero: null, ativo: true, agregadorTipo: '', videos: [] };
        listaData.channels.push(unk);
      }
      const seenKeys = new Set(
        (unk.videos || []).filter(Boolean).map(v => videoDupKey(v.id, 'UNKNOWN', v.dia, v.horarios))
      );
      for (const v of vs) {
        if (!v || !v.id) continue;
        const dk = videoDupKey(v.id, 'UNKNOWN', v.dia, v.horarios);
        if (seenKeys.has(dk)) continue;
        v.tv90_channel = 'UNKNOWN';
        v.tv90_channel_number = null;
        unk.videos.push(v);
        seenKeys.add(dk);
        movedVideos++;
      }
    } else if (vs.length > 0 && normalizedAction === 'delete') {
      deletedVideos = vs.length;
    }

    const delIdx = listaData.channels.indexOf(ch);
    if (delIdx >= 0) listaData.channels.splice(delIdx, 1);

    await listaRepo.save();
    if (ch.canal !== 'UNKNOWN') {
      await propagateChannelReferences(ch.canal, 'UNKNOWN');
    }
    deadLinksService.pruneDeadIds();

    return { ok: true, movedVideos, deletedVideos };
  }

  return {
    listChannels,
    createChannel,
    updateChannel,
    deleteChannel
  };
}

module.exports = { createCanaisService };
