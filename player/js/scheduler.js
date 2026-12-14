function normShowKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function isSpecialProgramShow(v) {
  const k = normShowKey(v && v.show_name);
  return k === 'encerramento' || k === 'plantao';
}

function currentPeriodCode(at) {
  const date = at instanceof Date ? at : new Date(at == null ? Date.now() : at);
  const h = date.getHours();
  if (h >= 0 && h < 5) return 'MADRUGADA';
  if (h >= 5 && h < 12) return 'MANHA';
  if (h >= 12 && h < 18) return 'TARDE';
  return 'NOITE';
}

function isFinalMadrugadaWindow(at) {
  const date = at instanceof Date ? at : new Date(at == null ? Date.now() : at);
  return date.getHours() === 4 && date.getMinutes() >= 30;
}

function videoEligible(v, mode, referenceTime) {
  if (!v || typeof v !== 'object') return false;
  if (window.TV90 && typeof window.TV90.isDeadVideo === 'function' && window.TV90.isDeadVideo(v)) return false;
  if (isSpecialProgramShow(v)) return false;
  if (v.c90) return true;
  if (mode === 'PADRAO') return true;
  if (mode === 'KIDS') return v.kids === true;
  if (mode === 'MUSICA') return v.musica === true;
  if (mode === 'AOVIVO') {
    const day = currentDayCode(referenceTime);
    const period = currentPeriodCode(referenceTime);
    const rawDay = (typeof v.dia === 'string' ? v.dia : '').trim().toUpperCase();
    if (!rawDay || ['UNKNOWN', 'N/A', 'NULL', 'UNDEFINED', 'DESCONHECIDO'].includes(rawDay)) return false;

    const weekdays = ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];
    const mondayToSaturday = weekdays.concat('SAB');
    let dayOk = false;
    if (rawDay === 'TODOS') dayOk = true;
    else if (rawDay === 'SEMANA' || rawDay === 'SEG_A_SEX') dayOk = weekdays.includes(day);
    else if (rawDay === 'SEG_A_SAB') dayOk = mondayToSaturday.includes(day);
    else {
      const dayTokens = rawDay.split(/[|,]/).map((part) => part.trim()).filter(Boolean);
      dayOk = dayTokens.includes(day);
    }
    if (!dayOk) return false;

    const rawPeriods = Array.isArray(v.horarios) ? v.horarios :
      (typeof v.horarios === 'string' ? v.horarios.split(/[|,]/) : []);
    const validPeriods = rawPeriods.map((part) => String(part || '').trim().toUpperCase())
      .filter((part) => part === 'MANHA' || part === 'TARDE' || part === 'NOITE' || part === 'MADRUGADA');
    if (period === 'MADRUGADA') {
      return validPeriods.includes('MADRUGADA');
    }
    return validPeriods.length ? validPeriods.includes(period) : true;
  }
  return true;
}

function pickEncerramentoVideo(chIdx) {
  const ch = CHANNELS[chIdx];
  if (!ch || !Array.isArray(ch.videos)) return null;
  const pool = ch.videos.filter(v => {
    if (!v || !v.id) return false;
    if (window.TV90 && typeof window.TV90.isDeadVideo === 'function' && window.TV90.isDeadVideo(v)) return false;
    return normShowKey(v.show_name) === 'encerramento';
  });
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

function hasMadrugadaProgramming(chIdx, referenceTime) {
  const ch = CHANNELS[chIdx];
  if (!ch || !Array.isArray(ch.videos)) return false;
  const ref = referenceTime instanceof Date ? referenceTime : new Date(referenceTime == null ? Date.now() : referenceTime);
  const madTime = new Date(ref.getTime());
  madTime.setHours(2, 0, 0, 0);
  return ch.videos.some(v => videoEligible(v, 'AOVIVO', madTime));
}

function eligibleVideosOf(chIdx, referenceTime) {
  const ch = CHANNELS[chIdx];
  if (!ch || !ch.videos) return [];
  return ch.videos.filter(v => videoEligible(v, currentMode, referenceTime));
}

const VISTOS_KEY = 'tv90_vistos';
let _vistos = null;

function vistosLer() {
  if (_vistos) return _vistos;
  try {
    const d = JSON.parse(localStorage.getItem(VISTOS_KEY) || '{}');
    _vistos = (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
  } catch (e) {
    _vistos = {};
  }
  return _vistos;
}

function vistoMarca(chIdx, id) {
  const ch = CHANNELS[chIdx];
  if (!ch || !id || ch.hidden) return;
  const d = vistosLer(),
    k = String(ch.number);
  const l = (Array.isArray(d[k]) ? d[k] : []).filter((x) => x !== id);
  l.push(id);
  d[k] = l.slice(-300);
  try {
    localStorage.setItem(VISTOS_KEY, JSON.stringify(d));
  } catch (e) {}
}
// When true, the selection unit is the program (show_name), not the individual video.
// This prevents a program with hundreds of episodes from receiving hundreds of times
// the selection probability of a program with only a few videos.
const forcerandomness = true;

function showNameOf(video) {
  // show_name is the program's canonical identifier. Do not use shown_name:
  // that field is display-only and must not create or merge selection groups.
  const raw = video && video.show_name;
  return (typeof raw === 'string') ? raw.trim().replace(/\s+/g, ' ') : '';
}

function showGroupKey(video, fallbackKey) {
  const name = showNameOf(video);
  if (name) return 'show:' + name.normalize('NFC').toLowerCase();
  // Without show_name, each video becomes its own group; do not infer the program
  // from the title, playlist, source channel, or shown_name.
  const id = video && video.id;
  return 'video:' + String(id || fallbackKey || 'unknown');
}

function groupShowEntries(entries) {
  const byShow = new Map();
  for (const entry of entries) {
    if (!byShow.has(entry.key)) {
      byShow.set(entry.key, {
        key: entry.key,
        showName: entry.showName || '',
        entries: []
      });
    }
    byShow.get(entry.key).entries.push(entry);
  }
  return Array.from(byShow.values());
}

function channelShowCandidates(chIdx, exclIdx, referenceTime) {
  const ch = CHANNELS[chIdx];
  if (!ch || !Array.isArray(ch.videos)) return {
    eligible: [],
    groups: []
  };
  const eligible = [];
  for (let idx = 0; idx < ch.videos.length; idx++) {
    const video = ch.videos[idx];
    // Deleted/private placeholders have no meaningful duration. Keeping one in
    // the live schedule can freeze catch-up for the entire channel.
    if (!video || isKnownUnavailableBroadcastVideo(video) || !videoEligible(video, currentMode, referenceTime)) continue;
    const showName = showNameOf(video);
    eligible.push({
      v: video,
      idx,
      showName,
      key: showGroupKey(video, chIdx + ':' + idx)
    });
  }
  if (!eligible.length) return {
    eligible,
    groups: []
  };

  let available = eligible.filter((entry) => {
    if (entry.idx === exclIdx) return false;
    try {
      return !brokenVideos.has(chIdx + ':' + entry.idx);
    } catch (e) {
      return true;
    }
  });
  if (!available.length) available = eligible.filter((entry) => entry.idx !== exclIdx);
  if (!available.length) available = eligible;
  return {
    eligible,
    groups: groupShowEntries(available)
  };
}

function pickVideoFromShowGroup(chIdx, group, eligibleCount) {
  if (!group || !group.entries || !group.entries.length) return undefined;
  let candidates = group.entries;
  const ch = CHANNELS[chIdx];
  const d = vistosLer();
  const rec = Array.isArray(d[String(ch && ch.number)]) ? d[String(ch.number)] : [];
  const fora = Math.min(300, Math.floor(eligibleCount * 2 / 3));

  if (fora > 0 && rec.length) {
    const recentes = new Set(rec.slice(-fora));
    const novos = candidates.filter((entry) => !recentes.has(entry.v.id));
    if (novos.length) {
      candidates = novos;
    } else {
      // If every episode in this program was watched recently, prioritize the
      // least recently watched episodes without changing the program's selection probability.
      let oldestPosition = Infinity;
      let oldest = [];
      for (const entry of candidates) {
        const position = rec.lastIndexOf(entry.v.id);
        if (position < oldestPosition) {
          oldestPosition = position;
          oldest = [entry];
        } else if (position === oldestPosition) {
          oldest.push(entry);
        }
      }
      if (oldest.length) candidates = oldest;
    }
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  if (chosen && chosen.v) vistoMarca(chIdx, chosen.v.id);
  return chosen && chosen.v;
}

function sorteiaDoCanal(chIdx, exclIdx, options) {
  const ch = CHANNELS[chIdx];
  options = options || {};
  const result = channelShowCandidates(chIdx, exclIdx, options.referenceTime);
  if (!ch || !result.eligible.length || !result.groups.length) return undefined;

  let groups = result.groups;
  if (options.preferShowKey) {
    const preferred = groups.filter((group) => group.key === options.preferShowKey);
    if (preferred.length) groups = preferred;
  }
  if (options.excludeShowKey) {
    const alternatives = groups.filter((group) => group.key !== options.excludeShowKey);
    if (alternatives.length) groups = alternatives;
  }

  let selectedGroup;
  if (forcerandomness) {
    // Every show_name has exactly the same weight, regardless of
    // how many videos belong to the group.
    selectedGroup = groups[Math.floor(Math.random() * groups.length)];
  } else {
    const flat = groups.reduce((all, group) => all.concat(group.entries), []);
    const selected = flat[Math.floor(Math.random() * flat.length)];
    selectedGroup = {
      entries: [selected]
    };
  }
  return pickVideoFromShowGroup(chIdx, selectedGroup, result.eligible.length);
}

// At the end of any episode, there is a 30% chance of continuing with the same
// show_name and a 70% chance of choosing another program. Both paths
// select the group first, never an individual video, preserving equal weight
// for every program regardless of its episode count.
const SAME_SHOW_CONTINUE_CHANCE = 0.30;

function sorteiaAposFim(chIdx, exclIdx, referenceTime) {
  const ch = CHANNELS[chIdx];
  const current = ch && ch.videos && ch.videos[exclIdx];
  if (!ch || !current) return sorteiaDoCanal(chIdx, exclIdx);

  const currentKey = showGroupKey(current, chIdx + ':' + exclIdx);
  const result = channelShowCandidates(chIdx, exclIdx, referenceTime);
  if (!result.groups.length) return undefined;

  // channelShowCandidates already excludes the episode that just ended. Therefore, if
  // the group is still present, another eligible episode exists for the same show_name.
  const sameShow = result.groups.some((group) => group.key === currentKey && group.entries.length > 0);
  const otherShows = result.groups.some((group) => group.key !== currentKey);

  if (sameShow && otherShows) {
    if (Math.random() < SAME_SHOW_CONTINUE_CHANCE) {
      return sorteiaDoCanal(chIdx, exclIdx, {
        preferShowKey: currentKey,
        referenceTime
      });
    }
    return sorteiaDoCanal(chIdx, exclIdx, {
      excludeShowKey: currentKey,
      referenceTime
    });
  }

  // If only episodes from the current program remain, continue with it; if no more
  // episodes remain, choose another program. This prevents the player from running out of videos.
  if (sameShow) return sorteiaDoCanal(chIdx, exclIdx, {
    preferShowKey: currentKey,
    referenceTime
  });
  if (otherShows) return sorteiaDoCanal(chIdx, exclIdx, {
    excludeShowKey: currentKey,
    referenceTime
  });
  return sorteiaDoCanal(chIdx, exclIdx);
}

const poolRecent = [];
const musicHist = [];

function musicHistRecord() {
  if (!isPoolMode() || onEsc()) return;
  const st = channelState[currentChannel];
  if (!st || st.videoIndex < 0) return;
  const top = musicHist[musicHist.length - 1];
  if (top && top.chIdx === currentChannel && top.vIdx === st.videoIndex) return;
  musicHist.push({
    chIdx: currentChannel,
    vIdx: st.videoIndex
  });
  if (musicHist.length > 50) musicHist.shift();
}

function pickRandomKidsVideo(opts) {
  opts = opts || {};
  const mode = opts.mode || (isPoolMode() ? currentMode : 'KIDS');
  const exclCh = (typeof opts.excludeChannel === 'number') ? opts.excludeChannel : -1;
  const exclV = (typeof opts.excludeVideoIdx === 'number') ? opts.excludeVideoIdx : -1;
  let candidates = [];

  for (let chIdx = 0; chIdx < CHANNELS.length; chIdx++) {
    const ch = CHANNELS[chIdx];
    if (!ch.videos || ch.hidden) continue;
    for (let vIdx = 0; vIdx < ch.videos.length; vIdx++) {
      const v = ch.videos[vIdx];
      if (!v || !poolMatch(v, mode)) continue;
      if (chIdx === exclCh && vIdx === exclV) continue;
      if (brokenVideos && brokenVideos.has(chIdx + ':' + vIdx)) continue;
      candidates.push({
        chIdx,
        vIdx,
        id: v.id,
        v,
        key: chIdx + ':' + showGroupKey(v, chIdx + ':' + vIdx)
      });
    }
  }

  if (!candidates.length) {
    for (let chIdx = 0; chIdx < CHANNELS.length; chIdx++) {
      const ch = CHANNELS[chIdx];
      if (!ch.videos || ch.hidden) continue;
      for (let vIdx = 0; vIdx < ch.videos.length; vIdx++) {
        const v = ch.videos[vIdx];
        if (!v || !poolMatch(v, mode)) continue;
        candidates.push({
          chIdx,
          vIdx,
          id: v.id,
          v,
          key: chIdx + ':' + showGroupKey(v, chIdx + ':' + vIdx)
        });
      }
    }
  }
  if (!candidates.length) return null;

  let groups = groupShowEntries(candidates);

  // In pooled playback (videos mixed across channels), keep the same
  // continuation rule: 30% for another episode of the current show and 70%
  // for any other show. Every group retains equal weight.
  if (opts.continueShowKey) {
    const sameShow = groups.filter((group) => group.key === opts.continueShowKey);
    const otherShows = groups.filter((group) => group.key !== opts.continueShowKey);
    const continueChance = (typeof opts.sameShowChance === 'number') ?
      Math.max(0, Math.min(1, opts.sameShowChance)) :
      SAME_SHOW_CONTINUE_CHANCE;
    if (sameShow.length && otherShows.length) {
      groups = Math.random() < continueChance ? sameShow : otherShows;
    } else if (sameShow.length) {
      groups = sameShow;
    } else {
      groups = otherShows;
    }
  }

  let pick;
  if (forcerandomness) {
    const group = groups[Math.floor(Math.random() * groups.length)];
    let withinGroup = group.entries;
    const fresh = withinGroup.filter((entry) => !poolRecent.includes(entry.id));
    if (fresh.length) withinGroup = fresh;
    pick = withinGroup[Math.floor(Math.random() * withinGroup.length)];
  } else {
    const fresh = candidates.filter((entry) => !poolRecent.includes(entry.id));
    const pool = fresh.length ? fresh : candidates;
    pick = pool[Math.floor(Math.random() * pool.length)];
  }

  poolRecent.push(pick.id);
  const keep = Math.min(30, Math.floor(candidates.length / 2) + 1);
  while (poolRecent.length > keep) poolRecent.shift();
  return {
    chIdx: pick.chIdx,
    vIdx: pick.vIdx,
    id: pick.id
  };
}

// Commercials are preserved in a separate collection: they are not channels,
// receive no number or position in CHANNELS, and do not participate in channel
// navigation. When enabled, random commercials play between 10 and 15 minutes.
// A small built-in supplement keeps these three curated ads available even
// when an older tv90_lista_completa.js bundle is loaded instead of the JSON.
// The same entries are also kept in tv90_lista_completa.json.
const TV90_EXTRA_COMMERCIALS = [
  {
    id: 'HYycrFNThp0',
    title: 'Comercial antigo Brahma Chopp - João Gilberto - 1991',
    duration: 60,
    duration_string: '1:00',
    upload_date: '20100810',
    upload_date_iso: '2010-08-10',
    channel: 'alxqueiroz',
    channel_id: 'UCUokvTkXZ-VG5FUVd7Uc21w',
    url: 'https://www.youtube.com/watch?v=HYycrFNThp0',
    playlist: 'no',
    show_name: 'Comerciais',
    tv90_channel: 'Comercial',
    tv90_channel_number: null
  },
  {
    id: 'GPyhVTaQSR8',
    title: 'Comercial antigo ESSO - 80 anos de Brasil - 1992',
    duration: 30,
    duration_string: '30',
    upload_date: '20100820',
    upload_date_iso: '2010-08-20',
    channel: 'alxqueiroz',
    channel_id: 'UCUokvTkXZ-VG5FUVd7Uc21w',
    url: 'https://www.youtube.com/watch?v=GPyhVTaQSR8',
    playlist: 'no',
    show_name: 'Comerciais',
    tv90_channel: 'Comercial',
    tv90_channel_number: null
  },
  {
    id: 'E0hDQZxpiqI',
    title: 'Comercial antigo Minerva 3 com Marília Gabriela - 1992',
    duration: 30,
    duration_string: '30',
    upload_date: '20100811',
    upload_date_iso: '2010-08-11',
    channel: 'alxqueiroz',
    channel_id: 'UCUokvTkXZ-VG5FUVd7Uc21w',
    url: 'https://www.youtube.com/watch?v=E0hDQZxpiqI',
    playlist: 'no',
    show_name: 'Comerciais',
    tv90_channel: 'Comercial',
    tv90_channel_number: null
  }
];

const TV90_COMMERCIAL_VIDEOS = (() => {
  const source = window.TV90_LIBRARY_JSON && window.TV90_LIBRARY_JSON.channels;
  const fora = new Set(Array.isArray(window.TV90_REMOVIDOS) ? window.TV90_REMOVIDOS : []);
  const list = [];
  const seen = new Set();
  if (Array.isArray(source)) {
    for (const entry of source) {
      if (!entry || !Array.isArray(entry.videos)) continue;
      const chName = String(entry.canal || '').trim().toUpperCase();
      for (const video of entry.videos) {
        if (!video || !video.id || fora.has(video.id)) continue;
        const vch = String(video.tv90_channel || '').trim().toUpperCase();
        if ((chName === 'COMERCIAL' || vch === 'COMERCIAL') && vch === 'COMERCIAL' && !seen.has(video.id)) {
          list.push({ ...video });
          seen.add(video.id);
        }
      }
    }
  }
  for (const video of TV90_EXTRA_COMMERCIALS) {
    if (!video || !video.id || fora.has(video.id) || seen.has(video.id)) continue;
    list.push({ ...video });
    seen.add(video.id);
  }
  return list;
})();
window.TV90_COMMERCIAL_VIDEOS = TV90_COMMERCIAL_VIDEOS;

const CHANNELS = (() => {
  const source = window.TV90_LIBRARY_JSON && window.TV90_LIBRARY_JSON.channels;
  if (!Array.isArray(source)) return [];
  const unknownNames = new Set(['UNKNOWN', 'UNKNOWN CHANNEL', 'UNKNWON', 'DESCONHECIDO', 'DESCONHECIDA', 'N/A', 'NULL', 'UNDEFINED']);

  // Pools globais por tipo para canais com agregadorTipo (ex.: VHS -> filme, etc.)
  const videosByTipo = new Map();
  const seenByTipo = new Map();
  for (const ch of source) {
    if (!ch || !Array.isArray(ch.videos)) continue;
    for (const v of ch.videos) {
      if (!v || !v.id) continue;
      const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
      if (!tp || tp === 'comercial' || tp === 'vinheta') continue;
      if (!videosByTipo.has(tp)) {
        videosByTipo.set(tp, []);
        seenByTipo.set(tp, new Set());
      }
      const seen = seenByTipo.get(tp);
      if (seen.has(v.id)) continue;
      seen.add(v.id);
      videosByTipo.get(tp).push({ ...v });
    }
  }

  return source
    .filter((channel) => {
      if (channel && channel.ativo === false) return false;
      const name = String(channel && channel.canal || '').trim().toUpperCase();
      return name && name !== 'COMERCIAL' && !unknownNames.has(name);
    })
    .map((channel) => {
      const name = String(channel.canal || '').trim().toUpperCase();
      const agrTipo = String(channel.agregadorTipo || '').trim().toLowerCase();
      const ownVideos = Array.isArray(channel.videos)
        ? channel.videos
            .filter((video) => {
              if (!video) return false;
              const vch = String(video.tv90_channel || '').trim().toUpperCase();
              return !!vch && vch === name && !unknownNames.has(vch);
            })
            .map((video) => ({ ...video }))
        : [];

      if (agrTipo) {
        const ownBreakVideos = ownVideos.filter((v) => {
          const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
          return tp === 'vinheta' || tp === 'comercial';
        });
        const merged = [];
        const seen = new Set();
        for (const v of ownVideos) {
          const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
          if (tp === 'vinheta' || tp === 'comercial' || seen.has(v.id)) continue;
          seen.add(v.id);
          merged.push(v);
        }
        const pool = videosByTipo.get(agrTipo) || [];
        for (const m of pool) {
          if (seen.has(m.id)) continue;
          seen.add(m.id);
          merged.push({ ...m });
        }
        return {
          name: channel.canal,
          number: channel.numero,
          agregadorTipo: agrTipo,
          ownBreakVideos,
          videos: merged
        };
      }

      return {
        name: channel.canal,
        number: channel.numero,
        agregadorTipo: '',
        videos: ownVideos
      };
    })
    .filter((channel) => channel.videos.length > 0)
    .sort((a, b) => {
      const na = a.number !== null && a.number !== undefined && a.number !== '' ? Number(a.number) : 999999;
      const nb = b.number !== null && b.number !== undefined && b.number !== '' ? Number(b.number) : 999999;
      return na - nb;
    });
})();
(function() {
  const R = window.TV90_REMOVIDOS;
  if (!R || !R.length) return;
  const fora = new Set(R);
  CHANNELS.forEach((ch) => {
    if (ch.videos) ch.videos = ch.videos.filter((v) => !fora.has(v.id));
  });
})();

const CH_REAL = CHANNELS.length;
const C90_IDX = CHANNELS.length;
let c90Ret = 0;
CHANNELS.push({
  name: 'CANAL 90',
  number: 90,
  hidden: true,
  videos: []
});

function c90Ids() {
  const fora = new Set(window.TV90_REMOVIDOS || []);
  return (Array.isArray(window.TV90_C90) ? window.TV90_C90 : []).filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id) && !fora.has(id));
}

function c90Shuffle() {
  const a = c90Ids();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  CHANNELS[C90_IDX].videos = a.map((id) => ({
    id,
    dia: 'TODOS',
    horarios: ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'],
    kids: false,
    c90: true
  }));
}

function onC90() {
  return currentChannel === C90_IDX;
}

const EGG_NUM = 1406,
  EGG_ID = 'NmqjUwX2I6U';
const EGG_IDX = CHANNELS.length;
let eggRet = 0;
CHANNELS.push({
  name: '1406',
  number: EGG_NUM,
  hidden: true,
  egg: true,
  videos: [{
    id: EGG_ID,
    dia: 'TODOS',
    horarios: ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'],
    kids: false,
    c90: true
  }]
});

function onEgg() {
  return currentChannel === EGG_IDX;
}

function onEsc() {
  return onC90() || onEgg();
}
const eggPrefixo = (b) => b.length >= 2 && b.length < 4 && String(EGG_NUM).indexOf(b) === 0;

function tuneToEgg() {
  if (onEgg()) {
    showChannelOsd(2500);
    return;
  }
  for (const k of Array.from(brokenVideos))
    if (k.indexOf(EGG_IDX + ':') === 0) brokenVideos.delete(k);
  const st = channelState[EGG_IDX];
  st.videoIndex = 0;
  st.startOffset = 0;
  st.startWallTime = Date.now();
  st.isCorujaoVideo = false;
  changeChannel(1, EGG_IDX);
}

const RANDOM_START_MIN = 5;
const RANDOM_START_MAX = 120;

function randomStartTime(id) {
  if (typeof currentMode !== 'undefined' && currentMode === 'MUSICA') return 1;
  const d = id && window.TV90_CURTOS ? +window.TV90_CURTOS[id] : 0;
  if (d > 0) {
    if (d < 180) return 0;
    const max = Math.min(RANDOM_START_MAX, d / 2);
    return RANDOM_START_MIN + Math.random() * Math.max(0, max - RANDOM_START_MIN);
  }
  return RANDOM_START_MIN + Math.random() * (RANDOM_START_MAX - RANDOM_START_MIN);
}
