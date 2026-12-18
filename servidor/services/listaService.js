'use strict';

const { HttpError } = require('../http/body');
const {
  CANAIS_PADRAO,
  CANAL_NUM_MAP,
  DEFAULT_HORARIOS,
  VALID_HORARIOS,
  normTipo,
  formatDuration,
  isValidYouTubeId,
  videoDupKey,
  generateVideoUid
} = require('../config/constants');
const { extractYouTubeVideoId, parseImportUrls } = require('./ytdlpService');

function gerarTsv(lista) {
  const cols = [
    'id', 'title', 'duration', 'duration_string', 'upload_date', 'upload_date_iso',
    'channel', 'channel_id', 'tv90_channel', 'url', 'dia', 'horarios',
    'kids', 'musica', 'playlist', 'show_name', 'tipo'
  ];
  const escTsv = (val) => String(val === undefined || val === null ? '' : val).replace(/[\t\r\n]+/g, ' ');
  const lines = [cols.join('\t')];
  for (const ch of (lista.channels || [])) {
    const chLabel = ch.numero !== null && ch.numero !== undefined ? `${ch.canal}|${ch.numero}` : ch.canal;
    for (const v of (ch.videos || [])) {
      const row = [
        v.id || '', v.title || '', v.duration ?? '', v.duration_string || '',
        v.upload_date || '', v.upload_date_iso || '', v.channel || '', v.channel_id || '',
        chLabel, v.url || (v.id ? `https://www.youtube.com/watch?v=${v.id}` : ''),
        v.dia || 'TODOS', JSON.stringify(Array.isArray(v.horarios) ? v.horarios : DEFAULT_HORARIOS),
        v.kids ? 'true' : 'false', v.musica ? 'true' : 'false',
        v.playlist || '', v.show_name || '', v.tipo || ''
      ].map(escTsv);
      lines.push(row.join('\t'));
    }
  }
  return lines.join('\n') + '\n';
}

function parseDurSec(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)) || 0;
  const parts = s.split(':').map(Number);
  if (parts.some(n => isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function mapSortToTipo(raw) {
  const t = String(raw || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!t) return '';
  if (t.includes('DESENHO') || t.includes('ANIMACAO')) return 'desenho';
  if (t.includes('SERIE') || t.includes('SITCOM')) return 'serie';
  if (t.includes('FILME') || t.includes('CINEMA')) return 'filme';
  if (t.includes('NOVELA')) return 'novela';
  if (t.includes('JORNAL') || t.includes('NOTICIA') || t.includes('TELEJORNAL')) return 'jornal';
  if (t.includes('AUDITORIO') || t.includes('VARIEDADE') || t.includes('TALK') || t.includes('ENTREVISTA') || t.includes('HUMOR') || t.includes('GAME')) return 'variedades';
  if (t.includes('MUSIC') || t.includes('CLIPE') || t.includes('SHOW')) return 'musical';
  if (t.includes('ESPORT') || t.includes('FUTEBOL')) return 'esporte';
  if (t.includes('COMERCIAL') || t.includes('PROPAGANDA') || t.includes('INTERVALO')) return 'comercial';
  if (t.includes('VINHETA') || t.includes('CHAMADA')) return 'vinheta';
  return '';
}

function parseTsvChannels(content) {
  const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new HttpError(400, 'TSV sem linhas de dados');
  const header = lines[0].split('\t').map(h => h.trim());
  const idxOf = (name) => header.indexOf(name);
  if (idxOf('id') < 0) throw new HttpError(400, 'Coluna "id" não encontrada no TSV');

  const chMap = new Map();
  const legacyCanalMap = {
    'TV Globo': 'GLOBO',
    'TV Cultura': 'CULTURA',
    'TV Record': 'RECORD',
    'TV Manchete': 'MANCHETE',
    'TV Bandeirantes': 'BAND'
  };

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t');
    const get = (colName) => {
      const idx = idxOf(colName);
      return idx >= 0 && idx < cols.length ? cols[idx].trim() : '';
    };
    const vid = get('id');
    if (!vid) continue;
    const rawCh = get('tv90_channel');
    const chParts = rawCh ? rawCh.split('|') : [];
    const rawName = (chParts[0] || '').trim();
    const canal = legacyCanalMap[rawName] || rawName || 'UNKNOWN';
    const numRaw = chParts.length > 1 ? chParts[1].trim() : get('tv90_channel_number');
    const numero = numRaw !== '' && !isNaN(Number(numRaw))
      ? Number(numRaw)
      : (CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null);

    let hrs = [...DEFAULT_HORARIOS];
    const hrsRaw = get('horarios') || get('schedule');
    if (hrsRaw) {
      try {
        const arr = JSON.parse(hrsRaw);
        if (Array.isArray(arr) && arr.length) {
          hrs = arr.map(s => String(s).trim().toUpperCase()).filter(Boolean);
        }
      } catch (e) {
        const tokens = hrsRaw.split(/[,|;\s]+/).map(s => s.trim().toUpperCase()).filter(s => VALID_HORARIOS.includes(s));
        if (tokens.length) hrs = [...new Set(tokens)];
      }
    }

    const durRaw = get('duration');
    const dur = parseDurSec(durRaw);
    const durStr = formatDuration(dur) || get('duration_string') || (durRaw && durRaw.includes(':') ? durRaw : '');
    const rawUd = get('upload_date');
    let ud = rawUd;
    let udIso = get('upload_date_iso');
    if (!udIso && /^\d{4}-\d{2}-\d{2}$/.test(rawUd)) {
      udIso = rawUd;
      ud = rawUd.replace(/-/g, '');
    }
    const tipo = normTipo(get('tipo')) || mapSortToTipo(get('sort_of_program'));
    const vObj = {
      uid: generateVideoUid(),
      id: vid,
      title: get('title') || vid,
      duration: dur,
      duration_string: durStr,
      upload_date: ud,
      upload_date_iso: udIso,
      channel: get('channel') || get('channel_name'),
      channel_id: get('channel_id'),
      url: get('url') || `https://www.youtube.com/watch?v=${vid}`,
      dia: get('dia') || get('day') || 'TODOS',
      horarios: hrs,
      kids: get('kids').toLowerCase() === 'true',
      musica: get('musica').toLowerCase() === 'true',
      playlist: get('playlist') || 'no',
      show_name: get('show_name'),
      tv90_channel: canal,
      tv90_channel_number: numero
    };
    if (tipo) vObj.tipo = tipo;
    if (!chMap.has(canal)) chMap.set(canal, { canal, numero, ativo: true, agregadorTipo: '', videos: [] });
    chMap.get(canal).videos.push(vObj);
  }

  return [...chMap.values()];
}

function createListaService({
  listaRepo,
  configRepo,
  fontesRepo,
  ytdlpService,
  deadLinksService,
  fontesService,
  reviewService,
  programasService
}) {
  function getCatalog() {
    const listaData = listaRepo.getData();
    const items = [];
    const showTypes = (listaData.showTypes && typeof listaData.showTypes === 'object') ? listaData.showTypes : {};
    const chMap = new Map();

    for (const c of CANAIS_PADRAO) {
      chMap.set(c.canal, { canal: c.canal, numero: c.numero, ativo: true, agregadorTipo: '', count: 0 });
    }

    for (const ch of (listaData.channels || [])) {
      const vs = Array.isArray(ch.videos) ? ch.videos : [];
      chMap.set(ch.canal, {
        canal: ch.canal,
        numero: ch.numero ?? null,
        ativo: ch.ativo !== false,
        agregadorTipo: String(ch.agregadorTipo || '').trim().toLowerCase(),
        count: (chMap.has(ch.canal) ? chMap.get(ch.canal).count : 0) + vs.length
      });

      for (let idx = 0; idx < vs.length; idx++) {
        const v = vs[idx];
        if (!v || !v.id) continue;
        if (!v.uid) v.uid = generateVideoUid();
        const showName = v.show_name || '';
        const manualTipo = normTipo(v.tipo);
        const inheritedTipo = normTipo(showTypes[showName]);
        items.push({
          key: v.uid,
          uid: v.uid,
          id: v.id,
          canal: ch.canal,
          numero: ch.numero ?? null,
          title: v.title || '',
          duration: Number(v.duration) || 0,
          duration_string: formatDuration(v.duration) || v.duration_string || '',
          upload_date_iso: v.upload_date_iso || '',
          channel: v.channel || '',
          channel_id: v.channel_id || '',
          url: v.url || `https://www.youtube.com/watch?v=${v.id}`,
          dia: v.dia || 'TODOS',
          horarios: Array.isArray(v.horarios) ? v.horarios : [...DEFAULT_HORARIOS],
          kids: !!v.kids,
          musica: !!v.musica,
          show_name: showName,
          tipo: manualTipo,
          effectiveTipo: manualTipo || inheritedTipo,
          tipoInherited: !manualTipo && !!inheritedTipo,
          playlist: v.playlist || '',
          sourceId: v.sourceId || ''
        });
      }
    }

    return {
      total: listaData.total_videos,
      unique: listaData.unique_video_ids,
      showTypes,
      channels: [...chMap.values()],
      items
    };
  }

  async function addVideosToLista(items) {
    const listaData = listaRepo.getData();
    const chByName = new Map((listaData.channels || []).map(c => [c.canal, c]));
    const keysByCh = new Map();
    for (const ch of (listaData.channels || [])) {
      keysByCh.set(ch.canal, new Set((ch.videos || []).map(v => videoDupKey(v.id, ch.canal, v.dia, v.horarios))));
    }

    const added = [];
    const skipped = [];

    for (const it of items) {
      if (!it) continue;
      const vid = String(it.id || '').trim();
      if (!isValidYouTubeId(vid)) continue;
      const canal = String(it.canal || 'SBT').trim() || 'SBT';
      const numero = CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null;
      let targetCh = chByName.get(canal);
      if (!targetCh) {
        targetCh = { canal, numero, ativo: true, agregadorTipo: '', videos: [] };
        listaData.channels.push(targetCh);
        chByName.set(canal, targetCh);
        keysByCh.set(canal, new Set());
      }
      const dur = Number(it.duration) || 0;
      const dia = String(it.dia || 'TODOS').trim() || 'TODOS';
      const horarios = Array.isArray(it.horarios) && it.horarios.length ? it.horarios.map(String) : [...DEFAULT_HORARIOS];
      const dupKey = videoDupKey(vid, canal, dia, horarios);
      const keySet = keysByCh.get(canal);
      if (keySet.has(dupKey)) {
        skipped.push({ id: vid, canal, title: it.title || vid });
        continue;
      }
      const showName = String(it.show_name || '').trim();
      const videoObj = {
        uid: generateVideoUid(),
        id: vid,
        title: String(it.title || vid),
        duration: dur,
        duration_string: formatDuration(dur) || it.duration_string || '',
        upload_date: String(it.upload_date || ''),
        upload_date_iso: String(it.upload_date_iso || ''),
        channel: String(it.channel || ''),
        channel_id: String(it.channel_id || ''),
        url: String(it.url || `https://www.youtube.com/watch?v=${vid}`),
        dia,
        horarios,
        kids: !!it.kids,
        musica: !!it.musica,
        playlist: it.playlist === 'yes' ? 'yes' : 'no',
        show_name: showName,
        tipo: normTipo(it.tipo) || normTipo((listaData.showTypes || {})[showName]),
        tv90_channel: canal,
        tv90_channel_number: targetCh.numero ?? null
      };
      if (it.sourceId) videoObj.sourceId = String(it.sourceId).trim();
      targetCh.videos.push(videoObj);
      keySet.add(dupKey);
      added.push({ uid: videoObj.uid, id: vid, canal, title: videoObj.title });
    }

    if (added.length) await listaRepo.save();
    return { added, skipped };
  }

  async function updateShowTypes(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const listaData = listaRepo.getData();
    if (!listaData.showTypes || typeof listaData.showTypes !== 'object') listaData.showTypes = {};

    const updates = new Map();
    if (d.map && typeof d.map === 'object') {
      for (const [k, val] of Object.entries(d.map)) {
        const sn = String(k || '').trim();
        if (!sn) continue;
        const nt = normTipo(val);
        if (nt) listaData.showTypes[sn] = nt;
        else delete listaData.showTypes[sn];
        updates.set(sn, nt);
      }
    } else if (d.show_name !== undefined) {
      const sn = String(d.show_name || '').trim();
      if (!sn) throw new HttpError(400, 'Nome do programa é obrigatório');
      const nt = normTipo(d.tipo);
      if (nt) listaData.showTypes[sn] = nt;
      else delete listaData.showTypes[sn];
      updates.set(sn, nt);
    }

    if (updates.size) {
      for (const ch of (listaData.channels || [])) {
        for (const v of (ch.videos || [])) {
          if (!v) continue;
          const sn = String(v.show_name || '').trim();
          if (!updates.has(sn)) continue;
          const nt = updates.get(sn);
          if (nt) v.tipo = nt;
          else delete v.tipo;
        }
      }
    }

    await listaRepo.save();
    return { ok: true, showTypes: listaData.showTypes };
  }

  function exportData(fmtRaw) {
    const fmt = String(fmtRaw || 'json').toLowerCase();
    const listaData = listaRepo.getData();

    if (fmt === 'tsv') {
      return {
        filename: 'tv90_lista_completa.tsv',
        contentType: 'text/tab-separated-values; charset=utf-8',
        buffer: Buffer.from(gerarTsv(listaData), 'utf8')
      };
    }
    if (fmt === 'fontes') {
      return {
        filename: 'tv90_fontes.json',
        contentType: 'application/json; charset=utf-8',
        buffer: Buffer.from(JSON.stringify(fontesRepo.getFontes(), null, 2), 'utf8')
      };
    }
    if (fmt === 'backup') {
      const backupObj = {
        type: 'tv90-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        config: configRepo.get(),
        lista: listaData,
        fontes: fontesRepo.getFontes(),
        review: fontesRepo.getReview(),
        ignored: fontesRepo.getIgnored(),
        programas: programasService ? programasService.exportRaw() : []
      };
      return {
        filename: 'tv90_backup_completo.json',
        contentType: 'application/json; charset=utf-8',
        buffer: Buffer.from(JSON.stringify(backupObj, null, 2), 'utf8')
      };
    }
    return {
      filename: 'tv90_lista_completa.json',
      contentType: 'application/json; charset=utf-8',
      buffer: Buffer.from(JSON.stringify(listaData, null, 2), 'utf8')
    };
  }

  async function applyListaChannels(importedChannels, listMode, importedMeta = null) {
    const listaData = listaRepo.getData();
    const incomingShowTypes = (importedMeta && importedMeta.showTypes && typeof importedMeta.showTypes === 'object')
      ? importedMeta.showTypes
      : null;

    if (listMode === 'replace') {
      await listaRepo.snapshot('replace-lista');
      listaData.channels = importedChannels.map((c) => {
        const canal = String(c.canal || 'UNKNOWN');
        const numero = c.numero !== undefined ? c.numero : (CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null);
        return {
          canal,
          numero,
          ativo: c.ativo !== false,
          agregadorTipo: String(c.agregadorTipo || '').trim().toLowerCase(),
          videos: Array.isArray(c.videos) ? c.videos.map(v => ({
            ...v,
            uid: (v && typeof v.uid === 'string' && v.uid) ? v.uid : generateVideoUid(),
            tv90_channel: canal,
            tv90_channel_number: numero ?? null
          })) : []
        };
      });
      if (incomingShowTypes) {
        listaData.showTypes = { ...incomingShowTypes };
      }
      await listaRepo.save();
      deadLinksService.pruneDeadIds();
      return {
        added: listaData.total_videos,
        updated: 0,
        skipped: 0,
        total: listaData.total_videos
      };
    }

    if (incomingShowTypes) {
      if (!listaData.showTypes || typeof listaData.showTypes !== 'object') listaData.showTypes = {};
      for (const [sn, tp] of Object.entries(incomingShowTypes)) {
        const cleanTp = normTipo(tp);
        if (!cleanTp) continue;
        if (listMode === 'update' || !listaData.showTypes[sn]) {
          listaData.showTypes[sn] = cleanTp;
        }
      }
    }

    const chByName = new Map((listaData.channels || []).map(c => [c.canal, c]));
    const mapByCh = new Map();
    for (const ch of (listaData.channels || [])) {
      const m = new Map();
      for (const v of (ch.videos || [])) {
        if (v && v.id) m.set(videoDupKey(v.id, ch.canal, v.dia, v.horarios), v);
      }
      mapByCh.set(ch.canal, m);
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;
    let channelMetaChanged = false;

    for (const c of importedChannels) {
      if (!c) continue;
      const canal = String(c.canal || 'UNKNOWN');
      const numero = c.numero !== undefined ? c.numero : (CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null);
      let target = chByName.get(canal);
      if (!target) {
        target = {
          canal,
          numero,
          ativo: c.ativo !== false,
          agregadorTipo: String(c.agregadorTipo || '').trim().toLowerCase(),
          videos: []
        };
        listaData.channels.push(target);
        chByName.set(canal, target);
        mapByCh.set(canal, new Map());
        channelMetaChanged = true;
      } else if (listMode === 'update') {
        if (c.ativo !== undefined) { target.ativo = !!c.ativo; channelMetaChanged = true; }
        if (c.agregadorTipo !== undefined) {
          target.agregadorTipo = String(c.agregadorTipo || '').trim().toLowerCase();
          channelMetaChanged = true;
        }
      }

      const keyMap = mapByCh.get(canal);
      for (const v of (Array.isArray(c.videos) ? c.videos : [])) {
        if (!v || !v.id) continue;
        const k = videoDupKey(v.id, canal, v.dia, v.horarios);
        const existing = keyMap.get(k);
        if (existing) {
          if (listMode === 'update') {
            const preservedUid = existing.uid || generateVideoUid();
            Object.assign(existing, v, {
              uid: preservedUid,
              tv90_channel: canal,
              tv90_channel_number: target.numero ?? null
            });
            updated++;
          } else {
            skipped++;
          }
          continue;
        }
        const cleanV = {
          ...v,
          uid: (typeof v.uid === 'string' && v.uid) ? v.uid : generateVideoUid(),
          tv90_channel: canal,
          tv90_channel_number: target.numero ?? null
        };
        target.videos.push(cleanV);
        keyMap.set(k, cleanV);
        added++;
      }
    }

    if (added || updated || channelMetaChanged || incomingShowTypes) {
      await listaRepo.save();
    }
    return { added, updated, skipped, total: listaData.total_videos };
  }

  async function importFile(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const fmt = String(d.format || 'json').toLowerCase();
    const validMode = (m) => (m === 'replace' || m === 'update' ? m : 'merge');
    const mode = validMode(d.mode);
    const content = String(d.content || '');
    const parts = d.parts && typeof d.parts === 'object'
      ? d.parts
      : { lista: true, fontes: true, review: true, ignored: true, config: true };
    const partModes = d.partModes && typeof d.partModes === 'object' ? d.partModes : {};
    const modeFor = (k) => (partModes[k] ? validMode(partModes[k]) : mode);

    if (!content.trim()) throw new HttpError(400, 'Arquivo vazio');

    if (fmt === 'tsv') {
      const channels = parseTsvChannels(content);
      const resLista = await applyListaChannels(channels, mode);
      return { ok: true, detected: 'lista', ...resLista };
    }

    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch (e) {
      throw new HttpError(400, 'JSON inválido');
    }

    if (parsed && parsed.type === 'tv90-backup') {
      const summary = {};
      if (parts.config !== false && parsed.config && typeof parsed.config === 'object') {
        await configRepo.save(parsed.config);
        summary.configRestored = true;
      }
      if (parts.lista !== false && parsed.lista && Array.isArray(parsed.lista.channels)) {
        summary.lista = await applyListaChannels(parsed.lista.channels, modeFor('lista'), parsed.lista);
      }
      if (parts.fontes !== false && parsed.fontes) {
        summary.fontes = await fontesService.importFontes(parsed.fontes, modeFor('fontes'));
      }
      const ri = await reviewService.importReviewAndIgnored({
        review: parts.review !== false ? parsed.review : null,
        ignored: parts.ignored !== false ? parsed.ignored : null
      }, { review: modeFor('review'), ignored: modeFor('ignored') });
      summary.reviewAdded = ri.reviewAdded;
      summary.ignoredAdded = ri.ignoredAdded;
      if (parts.programas !== false && Array.isArray(parsed.programas) && programasService) {
        await programasService.replaceAll(parsed.programas);
        summary.programasRestored = parsed.programas.length;
      }
      return { ok: true, detected: 'backup', summary };
    }

    if (parsed && Array.isArray(parsed.sources)) {
      const summary = await fontesService.importFontes(parsed, mode);
      return { ok: true, detected: 'fontes', summary };
    }

    if (parsed && Array.isArray(parsed.channels)) {
      const resLista = await applyListaChannels(parsed.channels, mode, parsed);
      return { ok: true, detected: 'lista', ...resLista };
    }

    throw new HttpError(400, 'Formato JSON não reconhecido');
  }

  async function probeUrls(urlsInput) {
    const urls = parseImportUrls(urlsInput);
    if (!urls.length) throw new HttpError(400, 'Nenhuma URL ou ID válido informado');

    const listaData = listaRepo.getData();
    const existingMap = new Map();
    for (const ch of (listaData.channels || [])) {
      for (const v of (ch.videos || [])) {
        if (!v || !v.id) continue;
        if (!existingMap.has(v.id)) existingMap.set(v.id, new Set());
        existingMap.get(v.id).add(ch.canal);
      }
    }

    const entries = [];
    const errors = [];
    const seenProbe = new Set();

    const probeSingle = async (url) => {
      const singleVid = !/[?&]list=/.test(url) ? extractYouTubeVideoId(url) : '';
      if (singleVid) {
        const fast = await ytdlpService.fetchYouTubeFast(singleVid);
        if (fast && !seenProbe.has(singleVid)) {
          seenProbe.add(singleVid);
          entries.push({
            ...fast,
            url: `https://www.youtube.com/watch?v=${singleVid}`,
            playlist: 'no',
            existingChannels: existingMap.has(singleVid) ? [...existingMap.get(singleVid)] : []
          });
          return;
        }
      }

      try {
        const list = await ytdlpService.runYtDlp(url);
        if (!list.length) {
          errors.push({ url, erro: 'Nenhum vídeo encontrado' });
          return;
        }
        const isPlaylist = list.length > 1 || /[?&]list=/.test(url);
        for (const e of list) {
          const vid = String((e && e.id) || '').trim();
          if (!isValidYouTubeId(vid) || seenProbe.has(vid)) continue;
          seenProbe.add(vid);
          const ud = String(e.upload_date || '');
          const udIso = /^\d{8}$/.test(ud) ? `${ud.slice(0, 4)}-${ud.slice(4, 6)}-${ud.slice(6, 8)}` : '';
          const dur = Number(e.duration) || 0;
          let plId = String(e.playlist_id || '').trim();
          if (!plId && isPlaylist) {
            try { plId = new URL(url).searchParams.get('list') || ''; } catch (err) {}
          }
          entries.push({
            id: vid,
            title: String(e.title || vid),
            duration: dur,
            duration_string: formatDuration(dur) || e.duration_string || '',
            upload_date: ud,
            upload_date_iso: udIso,
            channel: String(e.channel || e.uploader || ''),
            channel_id: String(e.channel_id || ''),
            url: `https://www.youtube.com/watch?v=${vid}`,
            playlist: isPlaylist ? 'yes' : 'no',
            sourceId: (isPlaylist && plId) ? `pl_${plId}` : '',
            existingChannels: existingMap.has(vid) ? [...existingMap.get(vid)] : []
          });
        }
      } catch (err) {
        const vid = extractYouTubeVideoId(url);
        const oembed = (vid && !seenProbe.has(vid)) ? await ytdlpService.fetchYouTubeOEmbed(vid) : null;
        if (vid && oembed && !seenProbe.has(vid)) {
          seenProbe.add(vid);
          entries.push({
            id: vid,
            title: oembed.title || vid,
            duration: 0,
            duration_string: '',
            upload_date: '',
            upload_date_iso: '',
            channel: oembed.channel || '',
            channel_id: '',
            url: `https://www.youtube.com/watch?v=${vid}`,
            playlist: 'no',
            manualFallback: true,
            fallbackReason: String((err && err.message) || 'yt-dlp falhou').slice(0, 160),
            existingChannels: existingMap.has(vid) ? [...existingMap.get(vid)] : []
          });
        } else {
          errors.push({ url, erro: (err && err.message) || 'falha no yt-dlp' });
        }
      }
    };

    const concurrency = 6;
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
      while (cursor < urls.length) {
        const idx = cursor++;
        await probeSingle(urls[idx]);
      }
    }));

    if (programasService && typeof programasService.matchFromCatalog === 'function') {
      for (const entry of entries) {
        const match = programasService.matchFromCatalog(entry.title || '');
        if (match) {
          entry.catalogMatch = {
            nome: match.nome,
            emissora: match.emissora,
            tipo: match.tipo,
            dia: match.dia,
            horarios: [...match.horarios],
            kids: !!match.kids
          };
        }
      }
    }

    return { ok: true, entries, errors };
  }

  async function importUrlsDirect(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const urls = parseImportUrls(d.urls);
    if (!urls.length) throw new HttpError(400, 'Nenhuma URL ou ID válido informado');

    const canal = String(d.canal || 'SBT').trim() || 'SBT';
    const dia = String(d.dia || 'TODOS').trim() || 'TODOS';
    const horarios = Array.isArray(d.horarios) && d.horarios.length ? d.horarios.map(String) : [...DEFAULT_HORARIOS];
    const kids = !!d.kids;
    const musica = !!d.musica;
    const showName = String(d.show_name || '').trim();
    const numero = CANAL_NUM_MAP.has(canal) ? CANAL_NUM_MAP.get(canal) : null;

    const listaData = listaRepo.getData();
    let targetCh = (listaData.channels || []).find(c => c.canal === canal);
    if (!targetCh) {
      targetCh = { canal, numero, ativo: true, agregadorTipo: '', videos: [] };
      listaData.channels.push(targetCh);
    }

    const existingKeysInTarget = new Set(
      (targetCh.videos || []).map(v => videoDupKey(v.id, canal, v.dia, v.horarios))
    );
    const existingGlobal = new Set();
    for (const ch of listaData.channels) {
      for (const v of (ch.videos || [])) if (v && v.id) existingGlobal.add(v.id);
    }

    const added = [];
    const skipped = [];
    const errors = [];

    for (const url of urls) {
      try {
        const entries = await ytdlpService.runYtDlp(url);
        if (!entries.length) {
          errors.push({ url, erro: 'Nenhum vídeo encontrado' });
          continue;
        }
        const isPlaylist = entries.length > 1 || /[?&]list=/.test(url);
        for (const e of entries) {
          const vid = String((e && e.id) || '').trim();
          if (!isValidYouTubeId(vid)) continue;
          const dk = videoDupKey(vid, canal, dia, horarios);
          if (existingKeysInTarget.has(dk)) {
            skipped.push({ id: vid, title: e.title || vid, motivo: 'já existe no canal' });
            continue;
          }
          const ud = String(e.upload_date || '');
          const udIso = /^\d{8}$/.test(ud) ? `${ud.slice(0, 4)}-${ud.slice(4, 6)}-${ud.slice(6, 8)}` : '';
          const dur = Number(e.duration) || 0;
          const item = {
            uid: generateVideoUid(),
            id: vid,
            title: String(e.title || vid),
            duration: dur,
            duration_string: e.duration_string || formatDuration(dur),
            upload_date: ud,
            upload_date_iso: udIso,
            channel: String(e.channel || e.uploader || ''),
            channel_id: String(e.channel_id || ''),
            url: `https://www.youtube.com/watch?v=${vid}`,
            dia,
            horarios,
            kids,
            musica,
            playlist: isPlaylist ? 'yes' : 'no',
            show_name: showName,
            tv90_channel: canal,
            tv90_channel_number: targetCh.numero ?? null
          };
          targetCh.videos.push(item);
          existingKeysInTarget.add(dk);
          added.push({ uid: item.uid, id: vid, title: item.title, existedElsewhere: existingGlobal.has(vid) });
          existingGlobal.add(vid);
        }
      } catch (err) {
        const vid = extractYouTubeVideoId(url);
        const dk = vid ? videoDupKey(vid, canal, dia, horarios) : '';
        if (vid && existingKeysInTarget.has(dk)) {
          skipped.push({ id: vid, title: vid, motivo: 'já existe no canal' });
        } else {
          const oembed = vid ? await ytdlpService.fetchYouTubeOEmbed(vid) : null;
          if (vid && oembed) {
            const item = {
              uid: generateVideoUid(),
              id: vid,
              title: oembed.title || vid,
              duration: 0,
              duration_string: '',
              upload_date: '',
              upload_date_iso: '',
              channel: oembed.channel || '',
              channel_id: '',
              url: `https://www.youtube.com/watch?v=${vid}`,
              dia,
              horarios,
              kids,
              musica,
              playlist: 'no',
              show_name: showName,
              tv90_channel: canal,
              tv90_channel_number: targetCh.numero ?? null
            };
            targetCh.videos.push(item);
            existingKeysInTarget.add(dk);
            added.push({
              uid: item.uid,
              id: vid,
              title: item.title,
              existedElsewhere: existingGlobal.has(vid),
              manualFallback: true,
              fallbackReason: String((err && err.message) || 'yt-dlp falhou').slice(0, 160)
            });
            existingGlobal.add(vid);
          } else {
            errors.push({ url, erro: (err && err.message) || 'falha no yt-dlp' });
          }
        }
      }
    }

    if (added.length) await listaRepo.save();
    return { ok: true, added, skipped, errors };
  }

  function matchesSelectionKey(keySet, chCanal, v, idx) {
    if (!v) return false;
    if (v.uid && keySet.has(v.uid)) return true;
    if (keySet.has(`${chCanal}::${v.id}::${idx}`)) return true;
    if (keySet.has(`${chCanal}::${v.id}`)) return true;
    return false;
  }

  async function bulkUpdate(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const keys = new Set(Array.isArray(d.keys) ? d.keys.map(String) : []);
    const patch = d.patch && typeof d.patch === 'object' ? d.patch : {};
    if (!keys.size) throw new HttpError(400, 'Nenhum item selecionado');

    const listaData = listaRepo.getData();
    const newCanal = patch.canal !== undefined ? String(patch.canal).trim() : undefined;
    let targetCh = null;
    let targetDupKeys = null;

    if (newCanal) {
      const num = CANAL_NUM_MAP.has(newCanal) ? CANAL_NUM_MAP.get(newCanal) : null;
      targetCh = listaData.channels.find(c => c.canal === newCanal);
      if (!targetCh) {
        targetCh = { canal: newCanal, numero: num, ativo: true, agregadorTipo: '', videos: [] };
        listaData.channels.push(targetCh);
      }
      targetDupKeys = new Set(
        (targetCh.videos || []).filter(Boolean).map(v => videoDupKey(v.id, newCanal, v.dia, v.horarios))
      );
    }

    let updated = 0;
    let moved = 0;
    let skippedDuplicates = 0;

    // Captura os canais originais antes de adicionar itens movidos ao targetCh
    const channelsSnapshot = [...(listaData.channels || [])];
    const movedIntoTarget = [];

    for (const ch of channelsSnapshot) {
      if (!Array.isArray(ch.videos)) continue;
      const keep = [];
      for (let idx = 0; idx < ch.videos.length; idx++) {
        const v = ch.videos[idx];
        if (!matchesSelectionKey(keys, ch.canal, v, idx)) {
          keep.push(v);
          continue;
        }

        const nextDia = patch.dia !== undefined ? String(patch.dia) : (v.dia || 'TODOS');
        let nextHorarios = Array.isArray(v.horarios) ? [...v.horarios] : [...DEFAULT_HORARIOS];
        if (patch.horariosDelta && typeof patch.horariosDelta === 'object') {
          const set = new Set(nextHorarios);
          for (const h of (patch.horariosDelta.add || [])) set.add(String(h));
          for (const h of (patch.horariosDelta.remove || [])) set.delete(String(h));
          if (set.size > 0) nextHorarios = [...set];
        } else if (patch.horarios !== undefined && Array.isArray(patch.horarios) && patch.horarios.length) {
          nextHorarios = patch.horarios.map(String);
        }

        if (newCanal && newCanal !== ch.canal) {
          const destKey = videoDupKey(v.id, newCanal, nextDia, nextHorarios);
          if (targetDupKeys.has(destKey)) {
            // Não descarta silenciosamente se colisão exata já existir no canal destino
            keep.push(v);
            skippedDuplicates++;
            continue;
          }
          v.dia = nextDia;
          v.horarios = nextHorarios;
          if (patch.kids !== undefined) v.kids = !!patch.kids;
          if (patch.musica !== undefined) v.musica = !!patch.musica;
          if (patch.show_name !== undefined) v.show_name = String(patch.show_name).trim();
          if (patch.tipo !== undefined) {
            const nt = normTipo(patch.tipo);
            if (nt) v.tipo = nt;
            else delete v.tipo;
          }
          v.tv90_channel = newCanal;
          v.tv90_channel_number = targetCh.numero ?? null;
          targetDupKeys.add(destKey);
          movedIntoTarget.push(v);
          moved++;
          updated++;
        } else {
          v.dia = nextDia;
          v.horarios = nextHorarios;
          if (patch.kids !== undefined) v.kids = !!patch.kids;
          if (patch.musica !== undefined) v.musica = !!patch.musica;
          if (patch.show_name !== undefined) v.show_name = String(patch.show_name).trim();
          if (patch.tipo !== undefined) {
            const nt = normTipo(patch.tipo);
            if (nt) v.tipo = nt;
            else delete v.tipo;
          }
          keep.push(v);
          updated++;
        }
      }
      ch.videos = keep;
    }

    if (targetCh && movedIntoTarget.length) {
      targetCh.videos.push(...movedIntoTarget);
    }

    if (updated) await listaRepo.save();
    return { ok: true, updated, moved, skippedDuplicates };
  }

  async function bulkDelete(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const keys = new Set(Array.isArray(d.keys) ? d.keys.map(String) : []);
    if (!keys.size) throw new HttpError(400, 'Nenhum item selecionado');

    const listaData = listaRepo.getData();
    let matchesCount = 0;
    for (const ch of (listaData.channels || [])) {
      if (!Array.isArray(ch.videos)) continue;
      for (let idx = 0; idx < ch.videos.length; idx++) {
        if (matchesSelectionKey(keys, ch.canal, ch.videos[idx], idx)) matchesCount++;
      }
    }

    if (!matchesCount) return { ok: true, deleted: 0 };

    await listaRepo.snapshot('bulk-delete');

    let deleted = 0;
    for (const ch of (listaData.channels || [])) {
      if (!Array.isArray(ch.videos)) continue;
      const before = ch.videos.length;
      ch.videos = ch.videos.filter((v, idx) => !matchesSelectionKey(keys, ch.canal, v, idx));
      deleted += before - ch.videos.length;
    }

    if (deleted) {
      await listaRepo.save();
      deadLinksService.pruneDeadIds();
    }
    return { ok: true, deleted };
  }

  return {
    getCatalog,
    addVideosToLista,
    updateShowTypes,
    exportData,
    importFile,
    probeUrls,
    importUrlsDirect,
    bulkUpdate,
    bulkDelete
  };
}

module.exports = { createListaService };
