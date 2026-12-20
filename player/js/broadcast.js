// ===== SESSÃO ESPECIAL & CONTROLES VCR (REW / FF) =====
let _especialState = null;
let _especialProgramsCache = [];
let _especialAllChannels = false;
const ESPECIAL_TIPO_LABELS = {
  desenho: 'Desenho',
  serie: 'Série',
  filme: 'Filme',
  novela: 'Novela',
  variedades: 'Variedades',
  jornal: 'Jornal',
  esporte: 'Esporte',
  musica: 'Música',
  infantil: 'Infantil',
  humor: 'Humor',
  documentario: 'Documentário'
};

function showEspecialOsd(msg) {
  if (typeof showFilterOsd === 'function') {
    showFilterOsd(msg);
  }
}

function getCurrentPlayingVideo() {
  if (_especialState && _especialState.videos && _especialState.videos.length) {
    return _especialState.videos[_especialState.index] || null;
  }
  const ch = CHANNELS[currentChannel];
  const st = channelState[currentChannel];
  if (ch && st && Array.isArray(ch.videos) && st.videoIndex >= 0) {
    return ch.videos[st.videoIndex] || null;
  }
  return null;
}

function getCurrentShowName() {
  const v = getCurrentPlayingVideo();
  return v ? String(v.show_name || '').trim() : '';
}

function getEspecialTipoLabels(chIdx) {
  const ch = CHANNELS[chIdx];
  if (!ch || !Array.isArray(ch.videos)) return [];
  const isKids = typeof currentMode !== 'undefined' && currentMode === 'KIDS';
  const counts = new Map();
  for (const v of ch.videos) {
    if (!v || !v.id) continue;
    const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
    if (!tp || tp === 'comercial' || tp === 'vinheta') continue;
    if (isKids && typeof videoEligible === 'function' && !videoEligible(v, 'KIDS')) continue;
    counts.set(tp, (counts.get(tp) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([tipo, count]) => ({ tipo, label: ESPECIAL_TIPO_LABELS[tipo] || (tipo.charAt(0).toUpperCase() + tipo.slice(1)), count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function getAllEspecialPrograms(allChannels) {
  const isKids = typeof currentMode !== 'undefined' && currentMode === 'KIDS';
  const map = new Map();
  const listCh = allChannels ? CHANNELS : (CHANNELS[currentChannel] ? [CHANNELS[currentChannel]] : []);
  for (const ch of listCh) {
    if (!ch || ch.hidden || !Array.isArray(ch.videos)) continue;
    for (const v of ch.videos) {
      if (!v || !v.id) continue;
      const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
      if (tp === 'comercial' || tp === 'vinheta') continue;
      if (isKids && typeof videoEligible === 'function' && !videoEligible(v, 'KIDS')) continue;
      const name = String(v.show_name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { key, name, videos: [], seen: new Set() });
      const entry = map.get(key);
      if (entry.seen.has(v.id)) continue;
      entry.seen.add(v.id);
      entry.videos.push(v);
    }
  }
  _especialProgramsCache = Array.from(map.values())
    .map(e => ({ key: e.key, name: e.name, videos: e.videos, count: e.videos.length }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return _especialProgramsCache;
}

function startEspecialShow() {
  const showName = getCurrentShowName();
  if (!showName) return;
  const ch = CHANNELS[currentChannel];
  if (!ch || !Array.isArray(ch.videos)) return;
  const isKids = typeof currentMode !== 'undefined' && currentMode === 'KIDS';
  const targetKey = showName.toLowerCase();
  const curVid = getCurrentPlayingVideo();
  const videos = [];
  const seen = new Set();
  for (const v of ch.videos) {
    if (!v || !v.id || seen.has(v.id)) continue;
    const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
    if (tp === 'comercial' || tp === 'vinheta') continue;
    if (isKids && typeof videoEligible === 'function' && !videoEligible(v, 'KIDS')) continue;
    if (String(v.show_name || '').trim().toLowerCase() !== targetKey) continue;
    seen.add(v.id);
    videos.push(v);
  }
  if (!videos.length) return;
  const curIdx = curVid ? videos.findIndex(v => v.id === curVid.id) : -1;
  const label = showName.toUpperCase();
  _especialState = {
    kind: 'show',
    label,
    chIdx: currentChannel,
    videos,
    index: curIdx >= 0 ? curIdx : 0,
    keepOffset: curIdx >= 0
  };
  showEspecialOsd('► ESPECIAL: ' + label);
  if (curIdx < 0) loadCurrentChannel();
  if (typeof window.syncTopNavActive === 'function') window.syncTopNavActive();
}

function startEspecialTipo(tipo) {
  const tpTarget = String(tipo || '').trim().toLowerCase();
  const ch = CHANNELS[currentChannel];
  if (!tpTarget || !ch || !Array.isArray(ch.videos)) return;
  const isKids = typeof currentMode !== 'undefined' && currentMode === 'KIDS';
  const curVid = getCurrentPlayingVideo();
  const videos = [];
  const seen = new Set();
  for (const v of ch.videos) {
    if (!v || !v.id || seen.has(v.id)) continue;
    const tp = String(v.tipo || v.effectiveTipo || '').trim().toLowerCase();
    if (tp !== tpTarget) continue;
    if (isKids && typeof videoEligible === 'function' && !videoEligible(v, 'KIDS')) continue;
    seen.add(v.id);
    videos.push(v);
  }
  if (!videos.length) return;
  // Embaralha a lista para variar a ordem
  for (let i = videos.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [videos[i], videos[j]] = [videos[j], videos[i]];
  }
  const curIdx = curVid ? videos.findIndex(v => v.id === curVid.id) : -1;
  const tipoLbl = (ESPECIAL_TIPO_LABELS[tpTarget] || tpTarget).toUpperCase();
  const label = ch.name + ' · ' + tipoLbl;
  _especialState = {
    kind: 'tipo',
    label,
    chIdx: currentChannel,
    videos,
    index: curIdx >= 0 ? curIdx : 0,
    keepOffset: curIdx >= 0
  };
  showEspecialOsd('► ESPECIAL: ' + label);
  if (curIdx < 0) loadCurrentChannel();
  if (typeof window.syncTopNavActive === 'function') window.syncTopNavActive();
}

function startEspecialMaratona(progIdx) {
  const prog = _especialProgramsCache[progIdx];
  if (!prog || !prog.videos || !prog.videos.length) return;
  const curVid = getCurrentPlayingVideo();
  const videos = prog.videos.slice();
  const curIdx = curVid ? videos.findIndex(v => v.id === curVid.id) : -1;
  const label = prog.name.toUpperCase();
  _especialState = {
    kind: 'maratona',
    label,
    chIdx: currentChannel,
    videos,
    index: curIdx >= 0 ? curIdx : 0,
    keepOffset: curIdx >= 0
  };
  showEspecialOsd('► ESPECIAL: ' + label);
  if (curIdx < 0) {
    if (_commercialBreak) finishCommercialBreak(false);
    loadCurrentChannel();
  }
}

function stopEspecial(silent, reloadChannel) {
  if (!_especialState) return;
  _especialState = null;
  if (!silent) showEspecialOsd('■ TV AO VIVO');
  if (typeof scheduleNextCommercial === 'function') scheduleNextCommercial(true);
  if (reloadChannel && powered) loadCurrentChannel();
  if (typeof window.syncTopNavActive === 'function') window.syncTopNavActive();
}

function vcrRewind() {
  if (!powered) return;
  try {
    if (typeof sendYTCommand === 'function') sendYTCommand('seekTo', [0, true]);
  } catch (e) {}
  if (typeof lastReportedCurrentTime !== 'undefined') {
    lastReportedCurrentTime = 0;
    lastReportedCurrentTimeAt = Date.now();
  }
  if (!_especialState) {
    const st = channelState[currentChannel];
    if (st) {
      st.startOffset = 0;
      st.startWallTime = Date.now();
    }
    if (typeof scheduleNextCommercial === 'function') scheduleNextCommercial(true);
  }
  showEspecialOsd('◄◄ REW 00:00');
}

function vcrFastForward() {
  if (!powered) return;
  if (!_especialState && typeof scheduleNextCommercial === 'function') {
    scheduleNextCommercial(true);
  }
  showEspecialOsd('►► NEXT');
  goToNextVideoInChannel(true, { skipBetweenBreak: true });
}

function tryTriggerCommercialBreak() {
  commercialBreakTimer = null;
  if (!commercials_enabled || !powered) return;
  if (_commercialBreak) return;
  if (!canPlayCommercialNow() || !videoStartedPlaying) {
    commercialBreakTimer = setTimeout(tryTriggerCommercialBreak, 5000);
    return;
  }

  const mp = (TV90_APP_CONFIG && TV90_APP_CONFIG.comerciais && TV90_APP_CONFIG.comerciais.meioPrograma) || TV90_DEFAULT_APP_CONFIG.comerciais.meioPrograma;
  const ch = CHANNELS[currentChannel];
  const st = channelState[currentChannel];
  const curVid = ch && st && ch.videos ? ch.videos[st.videoIndex] : null;
  const durSec = curVid ? Number(curVid.duration) || 0 : 0;
  const minDurSec = Math.max(60, (Number(mp.duracaoMinimaProgramaMin) || 25) * 60);
  const marginSec = Math.max(0, (Number(mp.margemSegurancaMin) || 3) * 60);

  const now = Date.now();
  const hasFreshReport = typeof lastReportedCurrentTime === 'number' &&
    lastReportedCurrentTime >= 0 &&
    typeof lastReportedCurrentTimeAt === 'number' &&
    now - lastReportedCurrentTimeAt < 10000;
  const resumePos = hasFreshReport ? lastReportedCurrentTime : Math.max(0, currentVideoTimeOf(currentChannel));

  // Só interrompe programas grandes e respeita margem final sem corte
  if (durSec > 0 && (durSec < minDurSec || (durSec - resumePos) <= marginSec)) {
    scheduleNextCommercial(true);
    return;
  }

  const { queue, maxBlockSec } = buildBreakQueue(currentChannel, 'meio_programa');
  if (!queue.length) {
    scheduleNextCommercial(true);
    return;
  }

  _commercialBreak = {
    type: 'meio_programa',
    chIdx: currentChannel,
    queue,
    queueIndex: 0,
    video: queue[0].video,
    resumePos,
    maxBlockSec,
    startedAt: now
  };
  nextCommercialAt = 0;
  console.log('[Canal 90] Intervalo no meio do programa:', queue.length, 'itens');
  loadCurrentChannel();
}

function scheduleNextCommercial(forceReset) {
  clearCommercialBreakTimer();
  if (!commercials_enabled || !powered || !TV90_COMMERCIAL_VIDEOS.length) {
    nextCommercialAt = 0;
    return;
  }
  const now = Date.now();
  if (forceReset || !nextCommercialAt || nextCommercialAt <= now) {
    nextCommercialAt = now + nextCommercialDelayMs();
  }
  const delayMs = Math.max(1000, nextCommercialAt - now);
  commercialBreakTimer = setTimeout(tryTriggerCommercialBreak, delayMs);
}

function commercialsSet(value) {
  const nextValue = !!value;
  if (nextValue === commercials_enabled) return;
  commercials_enabled = nextValue;
  writeBroadcastToggle(COMMERCIALS_ENABLED_KEY, commercials_enabled);
  if (window.TV90 && TV90.guia && typeof TV90.guia.refresh === 'function') TV90.guia.refresh();
  if (commercials_enabled) {
    scheduleNextCommercial(true);
  } else {
    clearCommercialBreakTimer();
    nextCommercialAt = 0;
    if (_commercialBreak) {
      const wasActive = _commercialBreak.chIdx === currentChannel;
      finishCommercialBreak(false);
      if (powered && wasActive) loadCurrentChannel();
    }
  }
}

function moreRealisticBroadcastSet(value) {
  const nextValue = !!value;
  if (nextValue === more_realistic_broadcast) return;

  const now = Date.now();
  const keepCurrentChannel = !!powered &&
    Number.isInteger(currentChannel) &&
    currentChannel >= 0 &&
    currentChannel < channelState.length &&
    channelState[currentChannel] &&
    channelState[currentChannel].videoIndex >= 0;
  const activeState = keepCurrentChannel ? channelState[currentChannel] : null;
  let activePosition = 0;
  if (activeState) {
    const reportIsFresh = typeof lastReportedCurrentTime === 'number' &&
      lastReportedCurrentTime >= 0 &&
      typeof lastReportedCurrentTimeAt === 'number' &&
      now - lastReportedCurrentTimeAt < 10000;
    activePosition = reportIsFresh ?
      lastReportedCurrentTime :
      Math.max(0, currentVideoTimeOf(currentChannel));
  }

  more_realistic_broadcast = nextValue;
  writeBroadcastToggle(MORE_REALISTIC_BROADCAST_KEY, more_realistic_broadcast);
  broadcastTimelineEpoch = more_realistic_broadcast && powered ? now : 0;
  initialBroadcastRandomStartConsumed = !!powered;

  for (let i = 0; i < channelState.length; i++) {
    const state = channelState[i];
    if (i === currentChannel && activeState) {
      state.startOffset = activePosition;
      state.startWallTime = now;
      state.broadcastWaiting = false;
      state.broadcastUnavailable = false;
      state.durationVideoId = null;
      state.knownDuration = 0;
      continue;
    }
    state.videoIndex = -1;
    state.startOffset = 0;
    state.startWallTime = 0;
    state.broadcastWaiting = false;
    state.broadcastUnavailable = false;
    state.durationVideoId = null;
    state.knownDuration = 0;
  }

  if (typeof preKill === 'function') preKill();
}

function randomInitialBroadcastPositionSet(value) {
  random_initial_broadcast_position = !!value;
  writeBroadcastToggle(RANDOM_INITIAL_BROADCAST_POSITION_KEY, random_initial_broadcast_position);
}

function isRealisticBroadcastChannel(chIdx) {
  return !!more_realistic_broadcast && !isPoolMode() && Number.isInteger(chIdx) && chIdx >= 0 && chIdx < CH_REAL &&
    !!CHANNELS[chIdx] && !CHANNELS[chIdx].hidden;
}

function parseBroadcastDurationString(value) {
  const raw = String(value || '').trim();
  if (!/^\d{1,3}(?::\d{1,2}){1,2}$/.test(raw)) return 0;
  const parts = raw.split(':').map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part) || part < 0)) return 0;
  let seconds = 0;
  if (parts.length === 2) seconds = parts[0] * 60 + parts[1];
  else if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  return seconds > 0 ? seconds : 0;
}

function isKnownUnavailableBroadcastVideo(video) {
  const title = String(video && video.title || '').trim();
  return /^\[(?:deleted|private) video\]$/i.test(title);
}

function broadcastVideoDuration(video, state) {
  if (!video) return 0;
  // Prefer the duration reported by YouTube for this exact video. The source
  // catalogue can contain rounded or stale durations, which otherwise shift
  // every subsequent programme boundary.
  if (state && state.durationVideoId === video.id) {
    const cached = Number(state.knownDuration);
    if (Number.isFinite(cached) && cached > 0) return cached;
  }
  const direct = Number(video.duration);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const fromString = parseBroadcastDurationString(video.duration_string);
  if (fromString > 0) return fromString;
  const indexed = video.id && window.TV90_CURTOS ? Number(window.TV90_CURTOS[video.id]) : 0;
  return Number.isFinite(indexed) && indexed > 0 ? indexed : 0;
}

function initialBroadcastStartOffset(video, isHidden, allowInitialRandom) {
  if (isHidden) return 0;

  if (more_realistic_broadcast) {
    if (allowInitialRandom !== false && random_initial_broadcast_position && !initialBroadcastRandomStartConsumed) {
      initialBroadcastRandomStartConsumed = true;
      const duration = broadcastVideoDuration(video, null);
      if (duration > 0) {
        const endBuffer = Math.min(5, duration * 0.05);
        return Math.random() * Math.max(0, duration - endBuffer);
      }
    }

    // In realistic broadcast mode, every scheduled video starts at its actual broadcast start.
    return 0;
  }

  return randomStartTime(video && video.id);
}

function nextBroadcastEligibleAt(chIdx, afterMs) {
  if (currentMode !== 'AOVIVO') return 0;
  const base = new Date(afterMs);
  base.setHours(0, 0, 0, 0);
  const boundaries = [0, 5, 12, 18];
  for (let day = 0; day <= 8; day++) {
    for (const hour of boundaries) {
      const candidate = new Date(base);
      candidate.setDate(base.getDate() + day);
      candidate.setHours(hour, 0, 0, 0);
      const at = candidate.getTime();
      if (at <= afterMs + 500) continue;
      if (eligibleVideosOf(chIdx, candidate).length) return at;
    }
  }
  return 0;
}

function initializeRealisticBroadcastChannel(chIdx, now, allowInitialRandom) {
  const ch = CHANNELS[chIdx],
    state = channelState[chIdx];
  if (!ch || !state || !Array.isArray(ch.videos)) return false;
  if (state.videoIndex >= 0 && state.videoIndex < ch.videos.length) return true;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  // A channel that had no eligible programme must be re-evaluated later.
  // Leaving broadcastUnavailable latched forever prevents recovery when its
  // next day/period arrives while the viewer is watching another station.
  if (state.broadcastUnavailable) {
    if (!eligibleVideosOf(chIdx, new Date(nowMs)).length) return false;
    state.broadcastUnavailable = false;
  }
  if (state.broadcastWaiting) {
    const waitingUntil = state.startWallTime || 0;
    if (waitingUntil > nowMs) return false;
    const resumedVideo = sorteiaDoCanal(chIdx, -1, {
      referenceTime: new Date(waitingUntil)
    });
    if (!resumedVideo) return false;
    state.videoIndex = ch.videos.indexOf(resumedVideo);
    state.startOffset = 0;
    state.startWallTime = waitingUntil;
    state.broadcastWaiting = false;
    state.broadcastUnavailable = false;
    state.durationVideoId = null;
    state.knownDuration = 0;
    return state.videoIndex >= 0;
  }
  const startAt = broadcastTimelineEpoch || nowMs;
  let firstVideo = sorteiaDoCanal(chIdx, -1, {
    referenceTime: new Date(startAt)
  });
  if (!firstVideo) {
    const nextEligibleAt = nextBroadcastEligibleAt(chIdx, startAt);
    if (!nextEligibleAt) {
      state.broadcastUnavailable = true;
      return false;
    }
    state.videoIndex = -1;
    state.startOffset = 0;
    state.startWallTime = nextEligibleAt;
    state.broadcastWaiting = true;
    if (nextEligibleAt > nowMs) return false;
    firstVideo = sorteiaDoCanal(chIdx, -1, {
      referenceTime: new Date(nextEligibleAt)
    });
    if (!firstVideo) return false;
    state.startWallTime = nextEligibleAt;
  } else {
    state.startWallTime = startAt;
    state.startOffset = initialBroadcastStartOffset(firstVideo, ch.hidden, allowInitialRandom);
  }
  state.videoIndex = ch.videos.indexOf(firstVideo);
  state.broadcastWaiting = false;
  state.broadcastUnavailable = false;
  return state.videoIndex >= 0;
}

function advanceRealisticBroadcastChannel(chIdx, now, reason) {
  if (!isRealisticBroadcastChannel(chIdx)) return false;
  const ch = CHANNELS[chIdx],
    state = channelState[chIdx];
  if (!ch || !state || state.videoIndex < 0 || state.videoIndex >= ch.videos.length || !state.startWallTime) return false;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  const previousVideoIndexForCatchup = state.videoIndex;
  const initialVideo = ch.videos[previousVideoIndexForCatchup];
  const initialVideoId = initialVideo && (typeof initialVideo === 'string' ? initialVideo : initialVideo.id) || '';
  const initialPosition = currentVideoTimeOf(chIdx, nowMs);
  const timelineAnchor = state.lastCheckpointAt || state.startWallTime;
  const elapsedSinceCheckpoint = Math.max(0, (nowMs - timelineAnchor) / 1000);
  const awaySeconds = Math.max(0, Number(state.lastAwaySeconds) || 0);
  let transitions = 0;
  const maxTransitions = 20000;
  while (transitions < maxTransitions) {
    const current = ch.videos[state.videoIndex];
    const duration = broadcastVideoDuration(current, state);
    if (!(duration > 0)) {
      if (isKnownUnavailableBroadcastVideo(current)) {
        const previousIndex = state.videoIndex;
        const skippedAt = state.startWallTime + Math.max(0, state.startOffset) * 1000;
        const nextVideo = sorteiaAposFim(chIdx, previousIndex, new Date(skippedAt));
        if (!nextVideo) {
          const nextEligibleAt = nextBroadcastEligibleAt(chIdx, skippedAt);
          state.videoIndex = -1;
          state.startOffset = 0;
          state.startWallTime = nextEligibleAt || skippedAt;
          state.broadcastWaiting = !!nextEligibleAt;
          state.broadcastUnavailable = !nextEligibleAt;
          break;
        }
        const nextIndex = ch.videos.indexOf(nextVideo);
        if (nextIndex < 0) break;
        state.videoIndex = nextIndex;
        state.startOffset = 0;
        state.startWallTime = skippedAt;
        state.durationVideoId = null;
        state.knownDuration = 0;
        transitions++;
        continue;
      }
      // Unknown duration on a real, playable video is not guessed. The debug
      // panel exposes this condition; a duration_string/cache can still resolve it.
      break;
    }
    const position = state.startOffset + (nowMs - state.startWallTime) / 1000;
    if (position < duration) break;
    const endedAt = state.startWallTime + Math.max(0, duration - state.startOffset) * 1000;
    const previousIndex = state.videoIndex;
    const nextVideo = sorteiaAposFim(chIdx, previousIndex, new Date(endedAt));
    if (!nextVideo) {
      const nextEligibleAt = nextBroadcastEligibleAt(chIdx, endedAt);
      state.videoIndex = -1;
      state.startOffset = 0;
      state.startWallTime = nextEligibleAt || endedAt;
      state.broadcastWaiting = !!nextEligibleAt;
      state.broadcastUnavailable = !nextEligibleAt;
      break;
    }
    const nextIndex = ch.videos.indexOf(nextVideo);
    if (nextIndex < 0) break;
    if (nextIndex === previousIndex) {
      const cycleMs = duration * 1000;
      const repeatedCycles = cycleMs > 0 ? Math.floor(Math.max(0, nowMs - endedAt) / cycleMs) : 0;
      state.videoIndex = nextIndex;
      state.startOffset = 0;
      state.startWallTime = endedAt + repeatedCycles * cycleMs;
      state.durationVideoId = null;
      state.knownDuration = 0;
      transitions += repeatedCycles + 1;
      break;
    }
    state.videoIndex = nextIndex;
    state.startOffset = 0;
    state.startWallTime = endedAt;
    state.durationVideoId = null;
    state.knownDuration = 0;
    transitions++;
  }
  state.lastCatchupAt = nowMs;
  state.lastCatchupElapsedSeconds = elapsedSinceCheckpoint;
  state.lastCatchupAwaySeconds = awaySeconds;
  state.lastCatchupTransitions = transitions;
  state.lastCatchupFromVideoId = initialVideoId;
  const finalVideo = state.videoIndex >= 0 && state.videoIndex < ch.videos.length ? ch.videos[state.videoIndex] : null;
  state.lastCatchupToVideoId = finalVideo && (typeof finalVideo === 'string' ? finalVideo : finalVideo.id) || '';
  state.lastCatchupStartPosition = initialPosition;
  state.lastCatchupEndPosition = finalVideo ? currentVideoTimeOf(chIdx, nowMs) : 0;
  state.lastCatchupReason = reason || 'resume';
  if (transitions >= maxTransitions) {
    console.warn('[TV 90] Realistic broadcast catch-up reached its safety limit for', ch.name);
  }
  return transitions > 0;
}

function prepareRealisticBroadcastChannel(chIdx, now, allowInitialRandom, reason) {
  if (!isRealisticBroadcastChannel(chIdx)) return false;
  if (!initializeRealisticBroadcastChannel(chIdx, now, allowInitialRandom)) return false;
  advanceRealisticBroadcastChannel(chIdx, now, reason || 'prepare-channel');
  const state = channelState[chIdx];
  return !!(state && state.videoIndex >= 0 && state.videoIndex < CHANNELS[chIdx].videos.length);
}

const channelState = CHANNELS.map(() => ({
  videoIndex: -1,
  startOffset: 0,
  startWallTime: 0,
  broadcastWaiting: false,
  broadcastUnavailable: false,
  durationVideoId: null,
  knownDuration: 0,
  lastCheckpointAt: 0,
  lastCheckpointPosition: 0,
  lastCheckpointSource: '',
  lastLeftAt: 0,
  lastAwaySeconds: 0,
  lastAwayMs: 0,
  lastReturnedAt: 0,
  lastCatchupAt: 0,
  lastCatchupElapsedSeconds: 0,
  lastCatchupAwaySeconds: 0,
  lastCatchupTransitions: 0,
  lastCatchupFromVideoId: '',
  lastCatchupToVideoId: '',
  lastCatchupStartPosition: 0,
  lastCatchupEndPosition: 0,
  lastCatchupReason: '',
  lastEmbedAt: 0,
  lastEmbedVideoId: '',
  lastEmbedStartSeconds: 0,
  lastStartCorrectionAt: 0,
  lastStartCorrectionAttempts: 0,
  lastStartCorrectionObserved: 0,
  lastStartCorrectionTarget: 0,
  lastStartCorrectionVideoId: '',
  lastStartCorrectionResult: ''
}));

function currentVideoTimeOf(chIdx, now) {
  const s = channelState[chIdx];
  if (!s || !s.startWallTime) return 0;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  return Math.max(0, s.startOffset + (nowMs - s.startWallTime) / 1000);
}

function checkpointRealisticBroadcastChannel(chIdx, now, reason) {
  if (!isRealisticBroadcastChannel(chIdx)) return null;
  const ch = CHANNELS[chIdx];
  const state = channelState[chIdx];
  if (!ch || !state) return null;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  const video = state.videoIndex >= 0 && state.videoIndex < ch.videos.length ? ch.videos[state.videoIndex] : null;
  if (!video) {
    state.lastLeftAt = nowMs;
    return null;
  }

  const isCurrentChannel = chIdx === currentChannel;
  const isCommercial = !!(_commercialBreak && _commercialBreak.chIdx === chIdx);
  const currentId = activePlaybackVideoId(chIdx);
  const videoId = typeof video === 'string' ? video : video.id;
  const renderedVideoId = typeof ytIdNaTela === 'function' ? ytIdNaTela() : '';
  const reportAgeMs = Math.max(0, nowMs - (Number(lastReportedCurrentTimeAt) || 0));
  const hasFreshYoutubeTime = isCurrentChannel && !isCommercial && !state.isCorujaoVideo &&
    currentId === videoId && renderedVideoId === videoId &&
    typeof lastReportedCurrentTime === 'number' && lastReportedCurrentTime >= 0 &&
    typeof lastReportedCurrentTimeAt === 'number' && reportAgeMs < 10000;

  let position;
  let source;
  if (isCommercial) {
    position = Math.max(0, Number(_commercialBreak.resumePos) || 0);
    source = 'commercial-resume';
  } else if (hasFreshYoutubeTime && _ytLastState === 1) {
    // infoDelivery's currentTime is sampled, not synchronous. Interpolate from
    // the last sample while playback is confirmed active so we do not throw
    // away the interval between the last YouTube report and the channel zap.
    position = Math.max(0, lastReportedCurrentTime + reportAgeMs / 1000);
    source = 'youtube-playing-interpolated';
    if (currentVideoDuration > 0 && videoId) {
      state.durationVideoId = videoId;
      state.knownDuration = currentVideoDuration;
    }
  } else if (hasFreshYoutubeTime && _ytLastState === 2) {
    position = Math.max(0, lastReportedCurrentTime);
    source = 'youtube-paused';
    if (currentVideoDuration > 0 && videoId) {
      state.durationVideoId = videoId;
      state.knownDuration = currentVideoDuration;
    }
  } else {
    // Buffering, unknown player state, or a stale report: the station's own
    // wall-clock schedule continues independently of the YouTube iframe.
    position = currentVideoTimeOf(chIdx, nowMs);
    source = 'wall-clock-fallback';
  }
  if (currentVideoDuration > 0) position = Math.min(position, currentVideoDuration);

  // Rebase at the exact moment of departure. Time away from this station is
  // then added to this checkpoint when the channel is next tuned.
  state.startOffset = position;
  state.startWallTime = nowMs;
  state.lastCheckpointAt = nowMs;
  state.lastCheckpointPosition = position;
  state.lastCheckpointSource = source;
  state.lastLeftAt = nowMs;
  state.lastLeaveReason = reason || 'channel-switch';
  return {videoId, position, source, at: nowMs};
}

function markRealisticBroadcastChannelArrival(chIdx, now) {
  const state = channelState[chIdx];
  if (!state) return;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  if (state.lastLeftAt > 0) {
    state.lastAwaySeconds = Math.max(0, (nowMs - state.lastLeftAt) / 1000);
    state.lastAwayMs = nowMs - state.lastLeftAt;
    state.lastReturnedAt = nowMs;
    state.lastLeftAt = 0;
  }
  state.lastViewedAt = nowMs;
}

let tv90BroadcastDebugOpen = false;
let tv90BroadcastDebugTimer = null;

function tv90DebugSeconds(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '--:--';
  const total = Math.floor(n);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h ? String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') :
    String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

function tv90DebugClock(value) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleTimeString('pt-BR', {hour12: false});
  } catch (e) {
    return String(value);
  }
}

function tv90BroadcastDebugText() {
  const now = Date.now();
  const lines = [];
  const current = CHANNELS[currentChannel] || {};
  const currentState = channelState[currentChannel] || {};
  const currentVideo = current.videos && current.videos[currentState.videoIndex];
  const currentId = currentVideo && (typeof currentVideo === 'string' ? currentVideo : currentVideo.id);
  const currentDuration = broadcastVideoDuration(currentVideo, currentState);
  const currentPosition = currentVideo ? currentVideoTimeOf(currentChannel, now) : 0;
  const ytAge = lastReportedCurrentTimeAt ? (now - lastReportedCurrentTimeAt) / 1000 : Infinity;
  const away = currentState.lastAwaySeconds > 0 ? tv90DebugSeconds(currentState.lastAwaySeconds) : '—';
  const status = currentState.broadcastWaiting ? 'AGUARDANDO JANELA' :
    currentState.broadcastUnavailable ? 'SEM PROGRAMA ELEGÍVEL' :
    (currentState.videoIndex >= 0 ? 'PROGRAMADO' : 'AINDA NÃO INICIALIZADO');

  lines.push('TV 90 · DEBUG DA PROGRAMAÇÃO AO VIVO');
  lines.push('TAB alterna o painel · ESC fecha · atualização em tempo real');
  lines.push('');
  lines.push('MODO: ' + currentMode + ' | LIGADA: ' + (!!powered) + ' | TRANSMISSÃO REALISTA: ' + (!!more_realistic_broadcast));
  lines.push('RELÓGIO GLOBAL: ' + tv90DebugClock(broadcastTimelineEpoch) + ' | AGORA: ' + tv90DebugClock(now));
  lines.push('CANAL ATUAL: ' + (current.number || '?') + ' ' + (current.name || '—') + ' | ' + status);
  lines.push('VÍDEO: ' + (currentId || '—') + ' | ' + String(currentVideo && currentVideo.title || '').slice(0, 90));
  lines.push('TEMPO DO VÍDEO: ' + tv90DebugSeconds(currentPosition) + ' / ' + tv90DebugSeconds(currentDuration));
  const actualIframeVideoId = typeof ytIdNaTela === 'function' ? ytIdNaTela() : '';
  const playerPositionMatchesVideo = !!(currentId && actualIframeVideoId === currentId && lastReportedCurrentTime >= 0);
  const playerClockDelta = playerPositionMatchesVideo ? lastReportedCurrentTime - currentPosition : null;
  lines.push('IFRAME: ' + (actualIframeVideoId || '—') + ' | ' + (actualIframeVideoId === currentId ? 'vídeo esperado' : 'vídeo diferente/aguardando'));
  lines.push('DESVIO PLAYER/RELÓGIO: ' + (playerClockDelta == null ? '—' : (playerClockDelta >= 0 ? '+' : '') + playerClockDelta.toFixed(1) + 's'));
  lines.push('ÂNCORA: ' + tv90DebugClock(currentState.startWallTime) + ' | OFFSET: ' + tv90DebugSeconds(currentState.startOffset));
  lines.push('AFASTADO: ' + away + ' | CHECKPOINT: ' + (currentState.lastCheckpointSource || '—') + ' @ ' + tv90DebugClock(currentState.lastCheckpointAt));
  lines.push('YT currentTime: ' + (lastReportedCurrentTime >= 0 ? tv90DebugSeconds(lastReportedCurrentTime) : '—') + ' | idade: ' + (Number.isFinite(ytAge) ? ytAge.toFixed(1) + 's' : '—') + ' | estado: ' + _ytLastState);
  lines.push('CATCH-UP: fora ' + tv90DebugSeconds(currentState.lastCatchupAwaySeconds) + ' | delta ' + tv90DebugSeconds(currentState.lastCatchupElapsedSeconds) + ' | ' + (currentState.lastCatchupTransitions || 0) + ' transições');
  lines.push('  ' + (currentState.lastCatchupFromVideoId || '—') + ' ' + tv90DebugSeconds(currentState.lastCatchupStartPosition) + ' → ' + (currentState.lastCatchupToVideoId || '—') + ' ' + tv90DebugSeconds(currentState.lastCatchupEndPosition) + ' | ' + (currentState.lastCatchupReason || '—'));
  const pendingSeek = _pendingYTStartCorrection;
  lines.push('EMBED: ' + (currentState.lastEmbedVideoId || '—') + ' | start=' + tv90DebugSeconds(currentState.lastEmbedStartSeconds) + ' | ' + tv90DebugClock(currentState.lastEmbedAt));
  lines.push('SEEK: ' + (pendingSeek ? (pendingSeek.videoId + ' alvo=' + tv90DebugSeconds(pendingSeek.target) + ' tentativas=' + pendingSeek.attempts) : (currentState.lastStartCorrectionResult || 'sem correção pendente')));
  lines.push('PRÉ-CARREGAMENTO: ' + (_pre ? (_pre.id + ' ' + ( _pre.ready ? 'READY' : 'não pronto') + ' idade=' + tv90DebugSeconds((now - _pre.made) / 1000)) : 'inativo'));
  lines.push('');
  lines.push('CANAIS · posição prevista / duração conhecida · estado');
  for (let i = 0; i < CH_REAL; i++) {
    const ch = CHANNELS[i];
    const st = channelState[i];
    if (!ch || !st) continue;
    const video = st.videoIndex >= 0 && st.videoIndex < ch.videos.length ? ch.videos[st.videoIndex] : null;
    const id = video && (typeof video === 'string' ? video : video.id);
    const duration = broadcastVideoDuration(video, st);
    const pos = video ? currentVideoTimeOf(i, now) : 0;
    const slot = st.broadcastWaiting ? 'ESPERA' : st.broadcastUnavailable ? 'INDISP.' : video ? 'OK' : '—';
    const marker = i === currentChannel ? '>' : ' ';
    const label = String(ch.number || '?').padStart(2, ' ') + ' ' + String(ch.name || '').padEnd(9, ' ').slice(0, 9);
    const awayInfo = st.lastAwaySeconds > 0 ? ' fora=' + tv90DebugSeconds(st.lastAwaySeconds) : '';
    const catchupInfo = st.lastCatchupAt ? ' catchup=' + (st.lastCatchupTransitions || 0) + '/' + tv90DebugSeconds(st.lastCatchupElapsedSeconds) : '';
    lines.push(marker + label + ' ' + (id || '—') + ' ' + tv90DebugSeconds(pos) + '/' + tv90DebugSeconds(duration) + ' [' + slot + ']' + awayInfo + catchupInfo);
  }
  lines.push('');
  lines.push('NOTA: um vídeo válido sem duração conhecida impede calcular o próximo corte; consulte duração/ID acima.');
  return lines.join('\n');
}

function tv90BroadcastDebugRender() {
  if (!tv90BroadcastDebugOpen) return;
  let panel = document.getElementById('tv90BroadcastDebug');
  if (!panel) {
    panel = document.createElement('pre');
    panel.id = 'tv90BroadcastDebug';
    panel.setAttribute('aria-live', 'polite');
    panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483000;max-width:min(900px,calc(100vw - 16px));max-height:88vh;overflow:auto;box-sizing:border-box;margin:0;padding:12px 14px;border:1px solid rgba(80,220,255,.8);border-radius:6px;background:rgba(0,8,18,.96);color:#b8f4ff;box-shadow:0 6px 30px rgba(0,0,0,.65);font:12px/1.42 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:auto;text-shadow:none;';
    document.body.appendChild(panel);
  }
  panel.textContent = tv90BroadcastDebugText();
}

function tv90BroadcastDebugToggle(force) {
  tv90BroadcastDebugOpen = typeof force === 'boolean' ? force : !tv90BroadcastDebugOpen;
  if (!tv90BroadcastDebugOpen) {
    if (tv90BroadcastDebugTimer) clearInterval(tv90BroadcastDebugTimer);
    tv90BroadcastDebugTimer = null;
    const panel = document.getElementById('tv90BroadcastDebug');
    if (panel) panel.remove();
    return;
  }
  tv90BroadcastDebugRender();
  if (!tv90BroadcastDebugTimer) tv90BroadcastDebugTimer = setInterval(tv90BroadcastDebugRender, 500);
}

(function setupTV90BroadcastDebugKeys() {
  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const editable = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''));
    if (editable || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab' && !event.repeat) {
      // Do not steal ordinary keyboard navigation from focused buttons, links,
      // or other controls. Tab becomes the debug shortcut only when focus is
      // on the page/player surface; Shift+Tab always remains native navigation.
      const focusable = target && typeof target.closest === 'function' &&
        target.closest('a,button,input,textarea,select,[tabindex]:not([tabindex="-1"])');
      if (event.shiftKey || focusable) return;
      event.preventDefault();
      event.stopPropagation();
      tv90BroadcastDebugToggle();
      return;
    }
    if (event.key === 'Escape' && tv90BroadcastDebugOpen) {
      event.preventDefault();
      event.stopPropagation();
      tv90BroadcastDebugToggle(false);
    }
  }, true);
})();

// Vídeos de Encerramento migrados para data/tv90_lista.json (show_name: 'Encerramento')
const LATE_NIGHT_VIDEOS = {};

let lateNightSession = {
  active: false,
  channelsVisited: new Set()
};

let aoVivoChannelsVisited = new Set();

function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function corujaoAlreadyHappenedToday() {
  try {
    return localStorage.getItem('canal90_corujao_done') === getTodayKey();
  } catch (e) {
    return false;
  }
}

function markCorujaoHappenedToday() {
  try {
    localStorage.setItem('canal90_corujao_done', getTodayKey());
  } catch (e) {}
}

function tryActivateLateNightSession() {
  if (lateNightSession.active) return false;
  if (corujaoAlreadyHappenedToday()) return false;
  if (currentMode !== 'AOVIVO') return false;
  const h = new Date().getHours();
  if (h > 4) return false;
  lateNightSession.active = true;
  lateNightSession.channelsVisited = new Set();
  lateNightSession.fimAvisado = false;
  return true;
}

function endLateNightSession() {
  lateNightSession.active = false;
  lateNightSession.channelsVisited = new Set();
  markCorujaoHappenedToday();
}

var _loadSeq = 0;
var _ytLastState = -9;

function loadCurrentChannel() {
  if (!powered) return;
  window._vcrPaused = false;
  memoSalvar();
  const ch = CHANNELS[currentChannel];
  const playerEl = document.getElementById('player');

  if (currentMode === 'AOVIVO' && !ch.hidden) {
    aoVivoChannelsVisited.add(ch.name);
    if (aoVivoChannelsVisited.size >= 7) {
      try {
        if (localStorage.getItem('canal90_aovivo_hint_seen') !== '1' && !lateNightSession.active) {
          setTimeout(() => {
            if (typeof openInfoModal === 'function') openInfoModal('modalAoVivoHint');
          }, 1500);
        }
      } catch (e) {}
    }
  }

  if (plantaoState === 'pending') plantaoState = null;

  const reuseEl = ytPodeReusar() ? document.getElementById('ytplayer') : null;
  _reusarUmaVez = false;
  Array.from(playerEl.childNodes).forEach((n) => {
    if (!(_pre && n === _pre.el) && n !== reuseEl) ytDispose(n);
  });

  if (lateNightSession.active && new Date().getHours() > 4) endLateNightSession();
  const isMadrugadaAoVivo = currentMode === 'AOVIVO' && typeof currentPeriodCode === 'function' && currentPeriodCode() === 'MADRUGADA';
  const shouldOffAirNow = isMadrugadaAoVivo && (
    (typeof hasMadrugadaProgramming === 'function' && !hasMadrugadaProgramming(currentChannel)) ||
    (typeof isFinalMadrugadaWindow === 'function' && isFinalMadrugadaWindow())
  );
  const encerramentoVid = (shouldOffAirNow && !lateNightSession.channelsVisited.has(ch.name) && typeof pickEncerramentoVideo === 'function')
    ? pickEncerramentoVideo(currentChannel)
    : null;
  const corujaoOverride = !!encerramentoVid;

  if (shouldOffAirNow && !corujaoOverride) {
    preKill();
    showNoSignal(true);
    try {
      if (typeof showModeOsd === 'function') showModeOsd('FORA DO AR · Voltamos às 05:00');
    } catch (e) {}
    if (typeof pendingStaticEnd === 'function') {
      const fn = pendingStaticEnd;
      pendingStaticEnd = null;
      fn();
    }
    videoStartedPlaying = true;
    return;
  }

  const state = channelState[currentChannel];
  const realisticChannel = isRealisticBroadcastChannel(currentChannel);

  if (!corujaoOverride && realisticChannel) {
    prepareRealisticBroadcastChannel(currentChannel, Date.now(), true, 'tune-or-return');
  }

  if (!corujaoOverride) {
    const eligible = eligibleVideosOf(currentChannel);
    const hasCurrentBroadcast = realisticChannel && state.videoIndex >= 0 && state.videoIndex < ch.videos.length;
    if (!ch.videos || ch.videos.length === 0 || (eligible.length === 0 && !hasCurrentBroadcast)) {
      preKill();
      showNoSignal(true);
      videoStartedPlaying = true;
      if (pendingStaticEnd) {
        const cb = pendingStaticEnd;
        pendingStaticEnd = null;
        cb();
      }
      return;
    }
  }
  showNoSignal(false);

  let chosenVideo = null;
  if (!corujaoOverride) {
    // No modo Ao Vivo (canais numerados fora de Especial/VHS/Pool), sincroniza com o Guia determinístico
    const useGuiaSync = currentMode === 'AOVIVO' && !isPoolMode() &&
      !(typeof _especialState !== 'undefined' && _especialState) &&
      hasChannelNumber(ch) && !isVhsChannel(ch) &&
      window.TV90 && TV90.guia && typeof TV90.guia.getNowPlaying === 'function';
    if (useGuiaSync) {
      const guiaNow = TV90.guia.getNowPlaying(currentChannel, Date.now());
      if (guiaNow && !guiaNow.isOffAir && guiaNow.videoId) {
        const gIdx = ch.videos.findIndex(v => v && v.id === guiaNow.videoId);
        if (gIdx >= 0) {
          chosenVideo = ch.videos[gIdx];
          state.videoIndex = gIdx;
          state.startOffset = Math.max(0, guiaNow.offsetSec || 0);
          state.startWallTime = Date.now();
        }
      }
    }
    if (!chosenVideo && state.videoIndex >= 0 && state.videoIndex < ch.videos.length) {
      const memoVideo = ch.videos[state.videoIndex];
      if (realisticChannel || videoEligible(memoVideo, currentMode)) {
        chosenVideo = memoVideo;
      }
    }
    if (!chosenVideo && realisticChannel && state.broadcastWaiting && state.startWallTime > Date.now()) {
      showNoSignal(true);
      videoStartedPlaying = true;
      return;
    }
    if (!chosenVideo) {
      const seedNow = realisticChannel && (state.broadcastUnavailable || (state.broadcastWaiting && state.startWallTime <= Date.now()));
      if (seedNow) {
        state.broadcastUnavailable = false;
        state.broadcastWaiting = false;
      }
      chosenVideo = sorteiaDoCanal(currentChannel, -1);
      if (!chosenVideo) {
        showNoSignal(true);
        videoStartedPlaying = true;
        return;
      }
      state.videoIndex = ch.videos.indexOf(chosenVideo);
      state.startOffset = initialBroadcastStartOffset(chosenVideo, ch.hidden);
      state.startWallTime = realisticChannel && !seedNow ? (broadcastTimelineEpoch || Date.now()) : Date.now();
      state.broadcastWaiting = false;
      state.broadcastUnavailable = false;
      state.durationVideoId = null;
      state.knownDuration = 0;
      if (realisticChannel) advanceRealisticBroadcastChannel(currentChannel, Date.now());
      if (state.videoIndex >= 0) chosenVideo = ch.videos[state.videoIndex];
    }
  }

  let id, playFromTime, preUse = null;
  const commercialOverride = !!(_commercialBreak && _commercialBreak.chIdx === currentChannel && _commercialBreak.video && !corujaoOverride);
  if (_commercialBreak && !commercialOverride) {
    finishCommercialBreak(true);
  }

  if (corujaoOverride) {
    id = encerramentoVid.id;
    playFromTime = Number(encerramentoVid.start) || 0;
    state.startWallTime = Date.now();
    state.startOffset = playFromTime;
    state.isCorujaoVideo = true;
    lateNightSession.active = true;
    lateNightSession.channelsVisited.add(ch.name);
    markCorujaoHappenedToday();
  } else if (commercialOverride) {
    id = _commercialBreak.video.id;
    playFromTime = 0;
    state.isCorujaoVideo = false;
  } else if (typeof _especialState !== 'undefined' && _especialState && _especialState.videos && _especialState.videos.length) {
    const espVid = _especialState.videos[_especialState.index] || _especialState.videos[0];
    id = espVid.id;
    playFromTime = _especialState.keepOffset ? Math.max(0, currentVideoTimeOf(currentChannel)) : 0;
    _especialState.keepOffset = false;
    state.isCorujaoVideo = false;
  } else {
    id = chosenVideo.id;
    preUse = preTake(currentChannel, state.videoIndex, id);
    if (preUse && preUse.rebase) {
      state.startOffset = preUse.start;
      state.startWallTime = Date.now();
    }
    playFromTime = Math.max(0, Math.floor(currentVideoTimeOf(currentChannel)));
    state.isCorujaoVideo = false;
  }
  if (realisticChannel && !commercialOverride && !corujaoOverride) {
    state.lastEmbedAt = Date.now();
    state.lastEmbedVideoId = id;
    state.lastEmbedStartSeconds = Math.max(0, Number(playFromTime) || 0);
  }

  videoStartedPlaying = false;
  castPlayConfirmed = false;
  videoStartedAtMs = 0;
  currentVideoDuration = (commercialOverride
    ? broadcastVideoDuration(_commercialBreak.video, null)
    : (!corujaoOverride ? broadcastVideoDuration(chosenVideo, state) : 0)) || 0;
  proactiveEndTriggered = false;
  clearEndOfVideoTimer();
  iframeCreatedAtMs = Date.now();
  ytSawPlaying = false;
  _ytLastState = -9;
  lastReportedCurrentTime = -1;
  currentTimeAdvanceCount = 0;

  if (reuseEl && preUse) {
    preUse = null;
  }
  if (!preUse) preKill();
  const iframe = reuseEl || (preUse ? preUse.el : document.createElement('iframe'));
  musicHistRecord();
  const onPlayerLoaded = () => {
    _ytLoadedAt = Date.now();
    ytListenHandshake();
    applyVolumeToPlayer();
    setTimeout(applyVolumeToPlayer, 500);
    setTimeout(() => sendYTCommand('playVideo'), 300);
    setTimeout(() => sendYTCommand('playVideo'), 900);
    setTimeout(() => sendYTCommand('playVideo'), 1800);
    killCaptions();
    setTimeout(killCaptions, 150);
    setTimeout(killCaptions, 400);
    setTimeout(killCaptions, 900);
    setTimeout(killCaptions, 1800);
  };
  if (reuseEl) {
    ytRatioStart('');
    ytTrocaNoPlayer(id, playFromTime);
    onPlayerLoaded();
    console.log('[Canal 90] Vídeo trocado no mesmo player:', id);
  } else if (preUse) {
    _pre = null;
    iframe.id = 'ytplayer';
    iframe.classList.add('tv90-wait');
    iframe.classList.remove('tv90-pre');
    setTimeout(() => iframe.classList.remove('tv90-wait'), 9000);
    if (window.tv90AppHoldOn) window.tv90AppHoldOn();
    // preTake only returns a cue whose YouTube player has actually started and
    // responded. Start the normal handshake before seeking, then retry once
    // after the player has had time to process the command.
    onPlayerLoaded();
    if (document.body.classList.contains('tv90-app') || Math.abs(playFromTime - preUse.start) > 3) {
      sendYTCommand('seekTo', [playFromTime, true]);
      setTimeout(() => {
        if (loadSeq === _loadSeq && activePlaybackVideoId(currentChannel) === videoBeingLoaded) {
          sendYTCommand('seekTo', [playFromTime, true]);
        }
      }, 350);
    }
    sendYTCommand('playVideo');
    console.log('[Canal 90] Usando vídeo pré-carregado:', id, 'em', playFromTime, 's');
  } else {
    iframe.id = 'ytplayer';
    ytSetSrc(iframe, buildYouTubeUrl(id, playFromTime));
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    playerEl.appendChild(iframe);
    iframe.addEventListener('load', onPlayerLoaded, {
      once: true
    });
  }

  const videoBeingLoaded = id;
  const loadSeq = ++_loadSeq;
  _pendingYTStartCorrection = playFromTime > 3 ? {
    loadSeq,
    videoId: id,
    target: Math.max(0, Math.floor(Number(playFromTime) || 0)),
    attempts: 0,
    lastAttemptAt: 0
  } : null;
  state.lastStartCorrectionAttempts = 0;
  state.lastStartCorrectionObserved = 0;
  state.lastStartCorrectionTarget = Math.max(0, Number(playFromTime) || 0);
  state.lastStartCorrectionVideoId = id;
  state.lastStartCorrectionResult = playFromTime > 3 ? 'aguardando posição do YouTube' : 'início zero';

  startYtHandshakeRetry();
  updateVideoTitle();
  if (!reuseEl && preUse && preUse.cue) {
    setTimeout(() => {
      if (!powered || loadSeq !== _loadSeq || videoStartedPlaying || ytSawPlaying) return;
      if (_ytLastState === 1 || _ytLastState === 3) return;
      console.warn('[Canal 90] Vídeo adiantado não deu play; carregando normal');
      try {
        localStorage.setItem('tv90_cue_off', String(Date.now()));
      } catch (e) {}
      loadCurrentChannel();
    }, 3500);
  }
  setTimeout(() => {
    if (powered && loadSeq === _loadSeq && !state.isCorujaoVideo &&
      activePlaybackVideoId(currentChannel) === videoBeingLoaded) {
      sendYTCommand('getDuration');
    }
  }, 1500);
  setTimeout(() => {
    if (powered && loadSeq === _loadSeq && !state.isCorujaoVideo &&
      activePlaybackVideoId(currentChannel) === videoBeingLoaded) {
      sendYTCommand('getDuration');
    }
  }, 3000);
  const slowMs = _castBrainNoDraw ? 20000 : ((typeof document !== 'undefined' && document.body.classList.contains('sala-tv')) ? 12000 : 9000);
  const chkStart = () => {
    if (videoStartedPlaying || !powered || loadSeq !== _loadSeq || state.isCorujaoVideo ||
      activePlaybackVideoId(currentChannel) !== videoBeingLoaded) return;
    if (ytSawPlaying || currentTimeAdvanceCount >= 1) {
      console.log('[Canal 90] Vídeo lento, mas tocando — segue:', videoBeingLoaded);
      ytDiag('lento mas tocando (' + _ytMsgN + ' msgs)');
      signalVideoStarted();
      return;
    }
    if (!_castBrainNoDraw && _ytMsgN === 0 && _ytLoadedAt > 0) {
      console.warn('[Canal 90] Player sem contato (0 notícias em ' + slowMs + ' ms) — mantém o vídeo:', videoBeingLoaded);
      ytDiag('SEM CONTATO aos ' + slowMs + ' ms (carregou em ' + (_ytLoadedAt - iframeCreatedAtMs) + ' ms) → mantém');
      _ytSemContato = true;
      signalVideoStarted();
      return;
    }
    console.warn('[Canal 90] Vídeo não iniciou (removido/embed/restrito):', videoBeingLoaded, 'duration:', currentVideoDuration);
    ytDiag('NÃO INICIOU aos ' + slowMs + ' ms: ' + _ytMsgN + ' msgs, estado ' + _ytLastState + ', carregou ' + (_ytLoadedAt ? (_ytLoadedAt - iframeCreatedAtMs) + ' ms' : 'não') + ' → pula');
    skipBrokenVideo('timeout / vídeo indisponível');
  };
  setTimeout(chkStart, slowMs);
  if (!_castBrainNoDraw) {
    const semContato = () => {
      if (videoStartedPlaying || !powered || loadSeq !== _loadSeq) return;
      if (!_ytLoadedAt) {
        if (Date.now() - iframeCreatedAtMs < 8000) setTimeout(semContato, 500);
        return;
      }
      const falta = 3500 - (Date.now() - _ytLoadedAt);
      if (falta > 0) {
        setTimeout(semContato, falta + 20);
        return;
      }
      if (_ytMsgN > 0) return;
      ytDiag('sem contato 3,5 s após carregar → tira o chiado');
      if (pendingStaticEnd) {
        const cb = pendingStaticEnd;
        pendingStaticEnd = null;
        cb();
      }
    };
    setTimeout(semContato, 1500);
  }
}

let ytHandshakeTimer = null;
let ytPlayerResponded = false;
var _ytMsgN = 0,
  _ytMsg1At = 0,
  _ytHsAt = 0,
  _ytLoadedAt = 0,
  _ytSemContato = false;

function ytAssina() {
  const f = document.getElementById('ytplayer');
  if (!f || !f.contentWindow) return;
  try {
    f.contentWindow.postMessage(JSON.stringify({
      event: 'command',
      func: 'addEventListener',
      args: ['onStateChange'],
      id: 'ytplayer',
      channel: 'widget'
    }), '*');
  } catch (e) {}
}

function startYtHandshakeRetry() {
  ytPlayerResponded = false;
  _ytMsgN = 0;
  _ytMsg1At = 0;
  _ytLoadedAt = 0;
  _ytSemContato = false;
  if (ytHandshakeTimer) clearInterval(ytHandshakeTimer);
  const startedAt = _ytHsAt = Date.now();
  let lastSlow = 0;
  ytListenHandshake();
  ytHandshakeTimer = setInterval(() => {
    const dt = Date.now() - startedAt;
    if (ytPlayerResponded || dt > 25000 || startedAt !== _ytHsAt) {
      clearInterval(ytHandshakeTimer);
      ytHandshakeTimer = null;
      return;
    }
    if (dt > 3000) {
      if (Date.now() - lastSlow < 300) return;
      lastSlow = Date.now();
    }
    ytListenHandshake();
  }, 50);
}
const YT_DIAG = (function() {
  try {
    return /[?&]diag=1/.test(location.search);
  } catch (e) {
    return false;
  }
})();

function ytDiag(txt) {
  if (!YT_DIAG) return;
  try {
    let d = document.getElementById('tv90Diag');
    if (!d) {
      d = document.createElement('div');
      d.id = 'tv90Diag';
      d.style.cssText = 'position:fixed;left:4px;right:4px;bottom:4px;z-index:99999;background:rgba(0,0,0,.82);color:#7dffb0;font:11px/1.35 monospace;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre-wrap;max-height:38vh;overflow:hidden';
      document.body.appendChild(d);
    }
    const linhas = (d.textContent ? d.textContent.split('\n') : []).concat([new Date().toTimeString().slice(0, 8) + ' ' + txt]).slice(-9);
    d.textContent = linhas.join('\n');
  } catch (e) {}
}

function goToNextVideoInChannel(activePlaybackEnd = false, opts = {}) {
  if (!powered) return;
  if (typeof _especialState !== 'undefined' && _especialState && _especialState.videos && _especialState.videos.length) {
    if (_commercialBreak) finishCommercialBreak(false);
    _especialState.index = (_especialState.index + 1) % _especialState.videos.length;
    _especialState.keepOffset = false;
    loadCurrentChannel();
    if (typeof showChannelOsd === 'function') showChannelOsd(2500);
    return;
  }
  if (_commercialBreak && _commercialBreak.chIdx === currentChannel) {
    if (advanceCommercialBreakQueue()) {
      loadCurrentChannel();
      return;
    }
    const wasBetweenPrograms = _commercialBreak.type === 'entre_programas';
    finishCommercialBreak(true);
    if (!wasBetweenPrograms) {
      loadCurrentChannel();
      return;
    }
    // Se era intervalo entre programas, segue abaixo para carregar o próximo programa!
  } else if (activePlaybackEnd && !(opts && opts.skipBetweenBreak) && !onC90() && (typeof currentMode === 'undefined' || currentMode !== 'MUSICA')) {
    const ep = TV90_APP_CONFIG && TV90_APP_CONFIG.comerciais && TV90_APP_CONFIG.comerciais.entreProgramas;
    if (ep && ep.ativo && Math.random() * 100 < (Number(ep.chancePercent) || 0)) {
      const { queue, maxBlockSec } = buildBreakQueue(currentChannel, 'entre_programas');
      if (queue.length) {
        _commercialBreak = {
          type: 'entre_programas',
          chIdx: currentChannel,
          queue,
          queueIndex: 0,
          video: queue[0].video,
          resumePos: 0,
          maxBlockSec,
          startedAt: Date.now()
        };
        console.log('[Canal 90] Intervalo entre programas:', queue.length, 'itens');
        loadCurrentChannel();
        return;
      }
    }
  }
  if (_plantaoVolta) {
    const v = _plantaoVolta;
    _plantaoVolta = null;
    try {
      const chv = CHANNELS[v.ch],
        stv = channelState[v.ch];
      if (plantaoNaTela() && v.ch === currentChannel && !isPoolMode() && chv && chv.videos[v.vIdx] && videoEligible(chv.videos[v.vIdx], currentMode)) {
        stv.videoIndex = v.vIdx;
        stv.startOffset = v.pos;
        stv.startWallTime = Date.now();
        console.log('[Canal 90] Fim do plantão: programa volta aos ' + Math.round(v.pos) + 's');
        _reusarUmaVez = true;
        loadCurrentChannel();
        return;
      }
    } catch (e) {}
  }
  if (onC90()) {
    const st = channelState[C90_IDX],
      vs = CHANNELS[C90_IDX].videos;
    if (st.videoIndex + 1 >= vs.length) {
      c90Shuffle();
      for (const k of Array.from(brokenVideos))
        if (k.indexOf(C90_IDX + ':') === 0) brokenVideos.delete(k);
      st.videoIndex = 0;
    } else st.videoIndex++;
    st.startOffset = 0;
    st.startWallTime = Date.now();
    loadCurrentChannel();
    return;
  }
  if (isRealisticBroadcastChannel(currentChannel)) {
    const realisticState = channelState[currentChannel];
    const previousIndex = realisticState ? realisticState.videoIndex : -1;
    if (realisticState && previousIndex >= 0) {
      const previousStartWallTime = realisticState.startWallTime;
      const previousStartOffset = realisticState.startOffset;
      advanceRealisticBroadcastChannel(currentChannel, Date.now());
      if (realisticState.videoIndex !== previousIndex ||
        realisticState.startWallTime !== previousStartWallTime ||
        realisticState.startOffset !== previousStartOffset) {
        // When the viewer is watching this channel, a newly loaded program starts at 0:00.
        // Wall-clock catch-up is reserved for channels that were left in the background.
        if (activePlaybackEnd && !document.hidden) {
          realisticState.startOffset = 0;
          realisticState.startWallTime = Date.now();
        }
        loadCurrentChannel();
        return;
      }
    }
  }
  if (isPoolMode()) {
    const currentPoolIndex = channelState[currentChannel].videoIndex;
    const currentPoolVideo = CHANNELS[currentChannel] && CHANNELS[currentChannel].videos[currentPoolIndex];
    const continueShowKey = currentPoolVideo ?
      currentChannel + ':' + showGroupKey(currentPoolVideo, currentChannel + ':' + currentPoolIndex) :
      '';
    const pick = prePoolPick() || pickRandomKidsVideo({
      excludeChannel: currentChannel,
      excludeVideoIdx: currentPoolIndex,
      continueShowKey,
      sameShowChance: SAME_SHOW_CONTINUE_CHANCE
    });
    if (pick) {
      currentChannel = pick.chIdx;
      const st = channelState[currentChannel];
      st.videoIndex = pick.vIdx;
      st.startOffset = currentMode === 'MUSICA' ? 1 : 0;
      st.startWallTime = Date.now();
      loadCurrentChannel();
      return;
    }
  }
  if (typeof tryActivateLateNightSession === 'function') tryActivateLateNightSession();
  if (_commercialBreak) finishCommercialBreak(true);
  const ch = CHANNELS[currentChannel];
  if (!ch.videos || ch.videos.length === 0) return;
  const state = channelState[currentChannel];
  if (!ch.hidden) {
    const prox = sorteiaAposFim(currentChannel, state.videoIndex);
    if (prox) {
      state.videoIndex = ch.videos.indexOf(prox);
      state.startOffset = 0;
      state.startWallTime = Date.now();
      state.durationVideoId = null;
      state.knownDuration = 0;
      loadCurrentChannel();
      return;
    }
  } else {
    const total = ch.videos.length;
    let nextIdx = state.videoIndex;
    for (let i = 0; i < total; i++) {
      nextIdx = (nextIdx + 1) % total;
      if (videoEligible(ch.videos[nextIdx], currentMode)) {
        state.videoIndex = nextIdx;
        state.startOffset = 0;
        state.startWallTime = Date.now();
        state.durationVideoId = null;
        state.knownDuration = 0;
        loadCurrentChannel();
        return;
      }
    }
  }
  state.videoIndex = -1;
  loadCurrentChannel();
}

const brokenVideos = new Set();
setInterval(() => {
  if (brokenVideos.size > 0) {
    console.log('[Canal 90] Resetando lista de vídeos quebrados (' + brokenVideos.size + ' itens) — dando segunda chance');
    brokenVideos.clear();
  }
}, 30 * 60 * 1000);

const castRetried = new Set();
var castPlayConfirmed = false;
const _reportedDeadIds = new Set();

function reportDeadVideo(id, reason) {
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id) || _reportedDeadIds.has(id)) return;
  if (typeof location === 'undefined' || location.protocol === 'file:') return;
  const r = String(reason || '');
  if (!/(errorCode\s*(100|101|150|153)|código\s*(100|101|150|153)|duration=0|timeout|travado)/i.test(r)) return;
  _reportedDeadIds.add(id);
  try {
    fetch('/api/lista/dead-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, reason: r }),
      keepalive: true
    }).catch(() => {});
  } catch (e) {}
}

function openCurrentInYouTube() {
  if (!powered) return;
  const id = typeof activePlaybackVideoId === 'function' ? activePlaybackVideoId(currentChannel) : '';
  if (!id) return;
  const st = channelState[currentChannel];
  const rawSec = lastReportedCurrentTime >= 0 ? lastReportedCurrentTime : (st && Number(st.startOffset)) || 0;
  const sec = Math.max(0, Math.floor(Number(rawSec) || 0));
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&t=${sec}s`;
  sendYTCommand('pauseVideo');
  togglePower();
  window.open(url, '_blank', 'noopener');
}

function skipBrokenVideo(reason) {
  if (!powered) return;
  if (onEgg()) {
    isTransitioning = false;
    changeChannel(0, eggRet);
    return;
  }
  if (_castBrainNoDraw && (castPlayConfirmed || videoStartedPlaying) && !/forcar/.test(reason)) {
    console.warn('[Canal 90] Ignorado (vídeo já está tocando): ' + reason);
    return;
  }
  if (typeof plantaoNaTela === 'function' && plantaoNaTela() && _plantaoVolta) {
    plantaoState = null;
    plantaoBlockControls = false;
    goToNextVideoInChannel();
    return;
  }
  if (_commercialBreak && _commercialBreak.chIdx === currentChannel) {
    if (_commercialBreak.video && _commercialBreak.video.id) {
      brokenCommercialIds.add(_commercialBreak.video.id);
    }
    finishCommercialBreak(true);
    loadCurrentChannel();
    return;
  }
  if (stalledCheckTimer) {
    clearInterval(stalledCheckTimer);
    stalledCheckTimer = null;
  }
  const ch = CHANNELS[currentChannel];
  if (!ch.videos || ch.videos.length === 0) return;
  const state = channelState[currentChannel];
  if (_castBrainNoDraw) {
    try {
      window.parent.postMessage({
        tv90skip: reason
      }, '*');
    } catch (e) {}
  }
  if (_castBrainNoDraw && !/duration=0|sem-retry/.test(reason)) {
    const rk = currentChannel + ':' + state.videoIndex;
    if (!castRetried.has(rk)) {
      castRetried.add(rk);
      console.warn('[Canal 90] Problema no vídeo (' + reason + '), tentando de novo');
      loadCurrentChannel();
      return;
    }
  }

  const key = currentChannel + ':' + state.videoIndex;
  brokenVideos.add(key);
  const brokenVid = ch.videos[state.videoIndex];
  const brokenId = brokenVid && (typeof brokenVid === 'string' ? brokenVid : brokenVid.id);
  reportDeadVideo(brokenId, reason);
  if (/^lento/.test(reason)) {
    try {
      const lid = brokenVid && (typeof brokenVid === 'string' ? brokenVid : brokenVid.id);
      if (lid && window.tv90StatLento) window.tv90StatLento(lid, ch.name);
    } catch (e) {}
  }
  console.warn('[Canal 90] Vídeo quebrado (' + reason + '), pulando:', brokenVid && brokenVid.id);

  let attempts = 0;
  let nextIdx = state.videoIndex;
  while (attempts < ch.videos.length) {
    nextIdx = (nextIdx + 1) % ch.videos.length;
    const candidate = ch.videos[nextIdx];
    const candidateKey = currentChannel + ':' + nextIdx;
    if (!brokenVideos.has(candidateKey) && videoEligible(candidate, currentMode)) {
      state.videoIndex = nextIdx;
      state.startOffset = isRealisticBroadcastChannel(currentChannel)
        ? initialBroadcastStartOffset(candidate, ch.hidden, false)
        : (ch.hidden ? 0 : randomStartTime(candidate.id));
      state.startWallTime = Date.now();
      state.durationVideoId = null;
      state.knownDuration = 0;
      loadCurrentChannel();
      return;
    }
    attempts++;
  }

  const playerEl = document.getElementById('player');
  while (playerEl.firstChild) playerEl.removeChild(playerEl.firstChild);
  showNoSignal(true);
  setTimeout(() => {
    if (!powered) return;
    if (!CHANNELS[currentChannel] || CHANNELS[currentChannel].name !== ch.name) return;
    const prefix = currentChannel + ':';
    for (const key of Array.from(brokenVideos)) {
      if (key.startsWith(prefix)) brokenVideos.delete(key);
    }
    if (osdNoSignalEl && osdNoSignalEl.classList.contains('visible')) {
      console.log('[Canal 90] Tentando recarregar canal após SEM SINAL');
      state.videoIndex = -1;
      state.startWallTime = 0;
      loadCurrentChannel();
    }
  }, 30000);
}

let lastReportedCurrentTime = -1;
let lastReportedCurrentTimeAt = 0;
let stalledCheckTimer = null;
let iframeCreatedAtMs = 0;
let ytSawPlaying = false;
let currentTimeAdvanceCount = 0;

let endOfVideoTimer = null;
let videoStartedAtMs = 0;

function clearEndOfVideoTimer() {
  if (endOfVideoTimer) {
    clearTimeout(endOfVideoTimer);
    endOfVideoTimer = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!videoStartedPlaying || currentVideoDuration <= 0 || videoStartedAtMs <= 0) return;
  if (proactiveEndTriggered) return;
  if (!powered) return;
  const st = channelState[currentChannel];
  const isCom = !!(_commercialBreak && _commercialBreak.chIdx === currentChannel);
  const posSec = (!isCom && st && !st.isCorujaoVideo && st.startWallTime > 0)
    ? Math.max(0, currentVideoTimeOf(currentChannel))
    : (Date.now() - videoStartedAtMs) / 1000;
  if (posSec > currentVideoDuration + 1) {
    console.log('[Canal 90] Aba voltou — vídeo já deveria ter acabado, recuperando a programação');
    proactiveEndTriggered = true;
    clearEndOfVideoTimer();
    if (isCom) {
      goToNextVideoInChannel(true);
      return;
    }
    if (isRealisticBroadcastChannel(currentChannel)) {
      const state = channelState[currentChannel];
      const previousIndex = state ? state.videoIndex : -1;
      const previousStartWallTime = state ? state.startWallTime : 0;
      const previousStartOffset = state ? state.startOffset : 0;
      prepareRealisticBroadcastChannel(currentChannel, Date.now());
      if (state && (state.videoIndex !== previousIndex ||
          state.startWallTime !== previousStartWallTime ||
          state.startOffset !== previousStartOffset)) loadCurrentChannel();
      else goToNextVideoInChannel();
    } else {
      goToNextVideoInChannel();
    }
  }
});

function armEndOfVideoTimer() {
  if (currentVideoDuration <= 0 || videoStartedAtMs <= 0) return;
  clearEndOfVideoTimer();
  const st = channelState[currentChannel];
  const isCom = !!(_commercialBreak && _commercialBreak.chIdx === currentChannel);
  const fallbackPosSec = (!isCom && st && !st.isCorujaoVideo && st.startWallTime > 0)
    ? Math.max(0, currentVideoTimeOf(currentChannel))
    : Math.max(0, (Date.now() - videoStartedAtMs) / 1000);
  const hasFreshReport = typeof lastReportedCurrentTime === 'number' &&
    lastReportedCurrentTime >= 0 &&
    typeof lastReportedCurrentTimeAt === 'number' &&
    Date.now() - lastReportedCurrentTimeAt < 10000;
  const posSec = hasFreshReport ? lastReportedCurrentTime : fallbackPosSec;
  const remainingMs = (currentVideoDuration - posSec) * 1000;
  const fireInMs = Math.max(500, remainingMs + 2000);
  endOfVideoTimer = setTimeout(() => {
    endOfVideoTimer = null;
    if (!proactiveEndTriggered) {
      proactiveEndTriggered = true;
      console.log('[Canal 90] Timer próprio disparou fim de vídeo (aba possivelmente inativa)');
      goToNextVideoInChannel(!document.hidden && videoStartedPlaying);
    }
  }, fireInMs);
}

function startStalledWatchdog(videoIdLocal) {
  if (stalledCheckTimer) clearInterval(stalledCheckTimer);
  if (_castBrainNoDraw) {
    stalledCheckTimer = null;
    return;
  }
  lastReportedCurrentTime = -1;
  lastReportedCurrentTimeAt = Date.now();
  currentTimeAdvanceCount = 0;
  stalledCheckTimer = setInterval(() => {
    if (!powered) {
      clearInterval(stalledCheckTimer);
      stalledCheckTimer = null;
      return;
    }
    const gameActive = (typeof pongActive !== 'undefined' && pongActive) ||
      (typeof snakeActive !== 'undefined' && snakeActive) ||
      (typeof enduroActive !== 'undefined' && enduroActive);
    if (gameActive || window._vcrPaused) {
      lastReportedCurrentTimeAt = Date.now();
      return;
    }
    if (activePlaybackVideoId(currentChannel) !== videoIdLocal) {
      clearInterval(stalledCheckTimer);
      stalledCheckTimer = null;
      return;
    }
    if (lastReportedCurrentTime >= 0 && Date.now() - lastReportedCurrentTimeAt > (_castBrainNoDraw ? 20000 : 6000)) {
      console.warn('[Canal 90] currentTime travado em', lastReportedCurrentTime, '→ vídeo indisponível');
      clearInterval(stalledCheckTimer);
      stalledCheckTimer = null;
      skipBrokenVideo('currentTime travado (vídeo indisponível)');
    }
    sendYTCommand('getCurrentTime');
  }, 2000);
}

function signalVideoStarted() {
  const gameActive = (typeof pongActive !== 'undefined' && pongActive) ||
    (typeof snakeActive !== 'undefined' && snakeActive) ||
    (typeof enduroActive !== 'undefined' && enduroActive);
  if (gameActive) {
    sendYTCommand('mute');
    sendYTCommand('pauseVideo');
    return;
  }
  if (typeof applyMuteToPlayer === "function") applyMuteToPlayer();
  try {
    killCaptions();
  } catch (e) {}
  if (videoStartedPlaying) return;
  videoStartedPlaying = true;
  videoStartedAtMs = Date.now();
  if (YT_DIAG && !_ytSemContato) ytDiag('tocando em ' + (videoStartedAtMs - iframeCreatedAtMs) + ' ms · carregou ' + (_ytLoadedAt ? (_ytLoadedAt - iframeCreatedAtMs) : '?') + ' · 1ª msg ' + (_ytMsg1At ? (_ytMsg1At - iframeCreatedAtMs) : '-') + ' · ' + _ytMsgN + ' msgs');
  preSchedule();
  armEndOfVideoTimer();
  const activeVidId = activePlaybackVideoId(currentChannel);
  if (activeVidId) startStalledWatchdog(activeVidId);
  if (plantaoState === 'pending') {
    markPlantaoShown();
    _plantaoIniciou = Date.now();
    clearTimeout(_plantaoFimT);
    _plantaoFimT = setTimeout(plantaoEncerrar, Math.max(1000, (PLANTAO_FIM_S + 1 - Math.max(0, lastReportedCurrentTime)) * 1000));
    plantaoState = setTimeout(() => {
      plantaoState = null;
      plantaoBlockControls = false;
      if (typeof unlockAchievement === 'function') unlockAchievement('sobrevivente');
    }, 7000);
  }
  const revealMs = window.TV90_REVEAL_MS || 150;
  _music.started = Date.now() + revealMs;
  musicTitleTick();
  if (window.tv90AppReveal) setTimeout(window.tv90AppReveal, revealMs);
  if (pendingStaticEnd) {
    const cb = pendingStaticEnd;
    pendingStaticEnd = null;
    setTimeout(cb, revealMs);
  }
  if (typeof updateVideoTitle === 'function') updateVideoTitle();
  sendYTCommand('getDuration');
  setTimeout(() => sendYTCommand('getDuration'), 1000);
}



let currentVideoDuration = 0;
let proactiveEndTriggered = false;
let _pendingYTStartCorrection = null;

function tv90CorrectEmbedStartIfNeeded(reportedTime, nowMs) {
  const pending = _pendingYTStartCorrection;
  if (!pending || pending.loadSeq !== _loadSeq || pending.videoId !== activePlaybackVideoId(currentChannel)) return false;
  if (!Number.isFinite(reportedTime) || _ytLastState !== 1) return false;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const target = Math.max(0, Number(pending.target) || 0);
  const observed = Math.max(0, Number(reportedTime) || 0);
  const state = channelState[currentChannel];
  if (state) state.lastStartCorrectionObserved = observed;
  if (observed >= target - 3) {
    if (state) state.lastStartCorrectionResult = 'confirmado em ' + Math.floor(observed) + 's';
    _pendingYTStartCorrection = null;
    return false;
  }
  if (pending.attempts >= 2 || now - pending.lastAttemptAt < 900) return false;
  pending.attempts++;
  pending.lastAttemptAt = now;
  if (state) {
    state.lastStartCorrectionAttempts = pending.attempts;
    state.lastStartCorrectionAt = now;
    state.lastStartCorrectionResult = 'seekTo enviado (' + pending.attempts + '/2)';
  }
  console.warn('[TV 90] O embed iniciou antes da posição esperada; corrigindo:', pending.videoId, observed, '→', target);
  sendYTCommand('seekTo', [target, true]);
  return true;
}

window.addEventListener('message', (e) => {
  if (!e.origin || !/^https:\/\/(?:www\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)$/i.test(e.origin)) return;
  if (typeof e.data !== 'string' && !(e.data && typeof e.data === 'object')) return;
  if (_pre && e.source && e.source === _pre.el.contentWindow) {
    preOnMessage(typeof e.data === 'string' ? e.data : JSON.stringify(e.data));
    return;
  }
  if (e.source) {
    const cur = document.getElementById('ytplayer');
    if (!cur || e.source !== cur.contentWindow) return;
  }
  try {
    const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    if (!data || typeof data !== 'object') return;

    ytPlayerResponded = true;
    if (!_ytMsgN++) {
      _ytMsg1At = Date.now();
      ytAssina();
    }
    if (_ytStaleUntil && data.event === 'infoDelivery') {
      if (Date.now() < _ytStaleUntil) return;
      _ytStaleUntil = 0;
    }

    if (data.event === 'onApiChange' || data.event === 'onReady') {
      killCaptions();
    }

    if (data.event === 'onStateChange' && typeof data.info === 'number') _ytLastState = data.info;
    else if (data.event === 'infoDelivery' && data.info && typeof data.info.playerState === 'number') _ytLastState = data.info.playerState;
    if (data.event === 'onStateChange' && data.info === 1) ytSawPlaying = true;
    if (data.event === 'infoDelivery' && data.info && data.info.playerState === 1) ytSawPlaying = true;
    if (data.event === 'onStateChange') {
      if (data.info === 1 || data.info === 3) killCaptions();
      if (data.info === 2 && powered) {
        const gameOn = (typeof pongActive !== 'undefined' && pongActive) ||
          (typeof snakeActive !== 'undefined' && snakeActive) ||
          (typeof enduroActive !== 'undefined' && enduroActive);
        if (!gameOn && !window._vcrPaused) setTimeout(() => sendYTCommand('playVideo'), 120);
      }
      if (data.info === 0) {
        console.log('[Canal 90] Vídeo terminou (onStateChange), indo pro próximo');
        if (!proactiveEndTriggered) {
          proactiveEndTriggered = true;
          goToNextVideoInChannel(true);
        }
        return;
      }
    }

    if (data.event === 'infoDelivery' && data.info) {

      if (typeof data.info.duration === 'number' && data.info.duration > 0) {
        const oldDuration = currentVideoDuration;
        currentVideoDuration = data.info.duration;
        const durationState = channelState[currentChannel];
        const durationChannel = CHANNELS[currentChannel];
        const durationVideo = durationChannel && durationState && durationChannel.videos[durationState.videoIndex];
        const isComNow = !!(_commercialBreak && _commercialBreak.chIdx === currentChannel);
        if (!isComNow && durationState && durationVideo) {
          durationState.durationVideoId = durationVideo.id;
          durationState.knownDuration = data.info.duration;
        }
        if (oldDuration !== currentVideoDuration && videoStartedAtMs > 0) {
          armEndOfVideoTimer();
        }
      }

      if (data.info.duration === 0 && !videoStartedPlaying && !ytSawPlaying &&
        iframeCreatedAtMs > 0 && Date.now() - iframeCreatedAtMs > (_castBrainNoDraw ? 10000 : 4000)) {
        const chNow = CHANNELS[currentChannel];
        const stateNow = channelState[currentChannel];
        if (chNow && stateNow && !stateNow.isCorujaoVideo) {
          console.warn('[Canal 90] duration=0 após 1.5s → vídeo indisponível, pulando');
          skipBrokenVideo('duration=0 (vídeo removido/indisponível)');
          return;
        }
      }

      if (typeof data.info.currentTime === 'number') {
        tv90CorrectEmbedStartIfNeeded(data.info.currentTime, Date.now());
        if (data.info.currentTime !== lastReportedCurrentTime) {
          if (lastReportedCurrentTime >= 0 && data.info.currentTime > lastReportedCurrentTime) {
            currentTimeAdvanceCount++;
            if (currentTimeAdvanceCount >= 2) {
              signalVideoStarted();
            }
          }
          lastReportedCurrentTime = data.info.currentTime;
          lastReportedCurrentTimeAt = Date.now();
        }
        if (_plantaoVolta && _plantaoIniciou && Date.now() - _plantaoIniciou > 5000 && data.info.currentTime >= PLANTAO_FIM_S &&
          data.info.currentTime < PLANTAO_FIM_S + 10 && !proactiveEndTriggered && plantaoNaTela()) {
          plantaoEncerrar();
          return;
        }
        if (currentVideoDuration > 0 && !proactiveEndTriggered) {
          const remaining = currentVideoDuration - data.info.currentTime;
          if (remaining > 0 && remaining < 1.5) {
            proactiveEndTriggered = true;
            console.log('[Canal 90] Antecipando fim do vídeo (' + remaining.toFixed(2) + 's restantes)');
            goToNextVideoInChannel(true);
            return;
          }
        }
      }

      if (data.info.videoData && data.info.videoData.title) {
        if (typeof setVideoTitleText === 'function') {
          setVideoTitleText(data.info.videoData.title, data.info.videoData.video_id);
        }
      }
      if (data.info.errorCode) {
        skipBrokenVideo('errorCode ' + data.info.errorCode);
        return;
      }
    }

    if (data.event === 'onError') {
      skipBrokenVideo('código ' + data.info);
      return;
    }
  } catch (_) {}
});


var _pre = null;
var _preDir = 1;
var _preTimer = null,
  _preHsTimer = null;

function ytDispose(n) {
  try {
    if (n && n.tagName === 'IFRAME') {
      try {
        n.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: 'stopVideo',
          args: []
        }), '*');
      } catch (e) {}
      try {
        n.src = 'about:blank';
      } catch (e) {}
    }
    if (n && n.parentNode) n.parentNode.removeChild(n);
  } catch (e) {}
}

function preEnabled() {
  return false;
}
window.tv90PreSet = function(on) {
  try {
    localStorage.setItem('tv90_pre', on ? '1' : '0');
  } catch (e) {}
  if (!on) {
    clearTimeout(_preTimer);
    preKill();
  } else if (videoStartedPlaying) preSchedule();
};
window.tv90PreOn = preEnabled;
const PRE_DELAY_MS = 4000;
const PRE_MAX_AGE_MS = 5 * 60000;

function preGameOn() {
  return (typeof pongActive !== 'undefined' && pongActive) ||
    (typeof snakeActive !== 'undefined' && snakeActive) ||
    (typeof enduroActive !== 'undefined' && enduroActive);
}

function preKill() {
  if (_preHsTimer) {
    clearInterval(_preHsTimer);
    _preHsTimer = null;
  }
  if (!_pre) return;
  ytDispose(_pre.el);
  _pre = null;
}

function preSend(func, args) {
  if (!_pre || !_pre.el.contentWindow) return;
  try {
    _pre.el.contentWindow.postMessage(JSON.stringify({
      event: 'command',
      func: func,
      args: args || []
    }), '*');
  } catch (e) {}
}

function preSchedule() {
  if (!preEnabled()) return;
  clearTimeout(_preTimer);
  _preTimer = setTimeout(preMake, PRE_DELAY_MS);
}

function prePlan() {
  if (isPoolMode()) {
    const currentPoolIndex = channelState[currentChannel].videoIndex;
    const currentPoolVideo = CHANNELS[currentChannel] && CHANNELS[currentChannel].videos[currentPoolIndex];
    const continueShowKey = currentPoolVideo ?
      currentChannel + ':' + showGroupKey(currentPoolVideo, currentChannel + ':' + currentPoolIndex) :
      '';
    const pick = pickRandomKidsVideo({
      excludeChannel: currentChannel,
      excludeVideoIdx: currentPoolIndex,
      continueShowKey,
      sameShowChance: SAME_SHOW_CONTINUE_CHANCE
    });
    if (!pick) return null;
    return {
      chIdx: pick.chIdx,
      vIdx: pick.vIdx,
      id: pick.id,
      start: Math.floor(randomStartTime(pick.id)),
      pool: true,
      rebase: false
    };
  }
  const N = CH_REAL;
  const chIdx = (currentChannel + _preDir + N) % N;
  const ch = CHANNELS[chIdx],
    st = channelState[chIdx];
  if (!ch || !ch.videos || !ch.videos.length) return null;
  const elig = eligibleVideosOf(chIdx);
  const realistic = isRealisticBroadcastChannel(chIdx);
  if (!elig.length && !(realistic && st.videoIndex >= 0 && st.videoIndex < ch.videos.length)) return null;
  if (realistic && !prepareRealisticBroadcastChannel(chIdx, Date.now(), false)) return null;
  const willReset = !realistic && _preDir > 0 && chIdx === 0 && currentChannel === N - 1 && currentMode !== 'AOVIVO' && !_wrapBack;
  let v = null;
  if (!willReset && st.videoIndex >= 0 && st.videoIndex < ch.videos.length && (realistic || videoEligible(ch.videos[st.videoIndex], currentMode))) {
    v = ch.videos[st.videoIndex];
  }
  if (!v) {
    v = sorteiaDoCanal(chIdx, -1);
    if (!v) return null;
    st.videoIndex = ch.videos.indexOf(v);
    st.startOffset = initialBroadcastStartOffset(v, ch.hidden);
    st.startWallTime = isRealisticBroadcastChannel(chIdx) ? (broadcastTimelineEpoch || Date.now()) : Date.now();
  }
  const id = typeof v === 'string' ? v : v.id;
  return {
    chIdx,
    vIdx: st.videoIndex,
    id,
    start: Math.max(0, Math.floor(currentVideoTimeOf(chIdx))),
    pool: false,
    rebase: !more_realistic_broadcast && currentMode !== 'AOVIVO'
  };
}

function preMake() {
  if (typeof onEsc === 'function' && onEsc()) return;
  if (!preEnabled() || !powered || !videoStartedPlaying || isTransitioning || preGameOn()) return;
  if (typeof lateNightSession !== 'undefined' && lateNightSession.active) return;
  if (typeof plantaoState !== 'undefined' && plantaoState) return;
  const playerEl = document.getElementById('player');
  if (!playerEl) return;
  if (_pre && _pre.el.isConnected && _pre.mode === currentMode && Date.now() - _pre.made < PRE_MAX_AGE_MS) {
    if (_pre.pool) return;
    const N = CH_REAL;
    if (_pre.chIdx === (currentChannel + _preDir + N) % N && channelState[_pre.chIdx].videoIndex === _pre.vIdx) return;
  }
  preKill();
  const plan = prePlan();
  if (!plan || !plan.id) return;
  const el = document.createElement('iframe');
  el.className = 'tv90-pre';
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('tabindex', '-1');
  el.setAttribute('frameborder', '0');
  el.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
  el.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  let src = buildYouTubeUrlRaw(plan.id, plan.start);
  if (!/[?&]mute=1/.test(src)) src += '&mute=1';
  el.src = src;
  _pre = Object.assign(plan, {
    el,
    mode: currentMode,
    made: Date.now(),
    loaded: false,
    ready: false,
    heard: false
  });
  const me = _pre;
  el.addEventListener('load', () => {
    if (_pre !== me) return;
    me.loaded = true;
    const t0 = Date.now();
    if (_preHsTimer) clearInterval(_preHsTimer);
    _preHsTimer = setInterval(() => {
      if (_pre !== me || me.heard || Date.now() - t0 > 6000) {
        clearInterval(_preHsTimer);
        _preHsTimer = null;
        return;
      }
      try {
        el.contentWindow.postMessage(JSON.stringify({
          event: 'listening',
          id: 'ytpre',
          channel: 'widget'
        }), '*');
      } catch (e) {}
    }, 120);
    preSend('mute');
  }, {
    once: true
  });
  playerEl.insertBefore(el, playerEl.firstChild);
  console.log('[Canal 90] Pré-carregando:', CHANNELS[plan.chIdx].name, plan.id);
}

function preOnMessage(raw) {
  let d;
  try {
    d = JSON.parse(raw);
  } catch (e) {
    return;
  }
  if (!d || !_pre) return;
  _pre.heard = true;
  if (d.event === 'onError' || (d.event === 'infoDelivery' && d.info && d.info.errorCode)) {
    console.warn('[Canal 90] Pré-carregado com erro, descartado:', _pre.id);
    preKill();
    return;
  }
  const playing = (d.event === 'onStateChange' && d.info === 1) ||
    (d.event === 'infoDelivery' && d.info && d.info.playerState === 1);
  if (playing) {
    preSend('mute');
    preSend('pauseVideo');
    _pre.ready = true;
  }
}

function preTake(chIdx, vIdx, id) {
  if (!_pre) return null;
  const p = _pre;
  if (p.chIdx !== chIdx || p.vIdx !== vIdx || p.id !== id || p.mode !== currentMode || !p.el.isConnected) return null;
  // A timer may be throttled while the tab is backgrounded. Never reuse a cue
  // older than PRE_MAX_AGE_MS or one that has not reached YouTube's playing
  // state (the iframe load event alone is not proof the player API is ready).
  if (!p.ready || !p.loaded || Date.now() - p.made > PRE_MAX_AGE_MS) {
    preKill();
    return null;
  }
  if (_preHsTimer) {
    clearInterval(_preHsTimer);
    _preHsTimer = null;
  }
  return p;
}

function prePoolPick() {
  if (!_pre || !_pre.pool || _pre.mode !== currentMode || !_pre.el.isConnected) return null;
  if (_pre.chIdx === currentChannel && _pre.vIdx === channelState[currentChannel].videoIndex) return null;
  return {
    chIdx: _pre.chIdx,
    vIdx: _pre.vIdx,
    id: _pre.id,
    start: _pre.start
  };
}

function preBoot() {
  window.__tv90Cue = 'none';
  try {
    const q = location.search;
    if (window.top !== window || /[?&](sala|cast|embed|app)\b/.test(q) || /[?&]pre=0/.test(q)) return;
    if (document.body.classList.contains('sala-mode') || document.body.classList.contains('tv90-app')) return;
    if (powered || _pre) return;
    const off = +localStorage.getItem('tv90_cue_off') || 0;
    if (off && Date.now() - off < 7 * 864e5) return;
    const playerEl = document.getElementById('player');
    if (!playerEl) return;
    memoAplicar();
    if (typeof onEsc === 'function' && onEsc()) return;
    const ch = CHANNELS[currentChannel],
      st = channelState[currentChannel];
    if (!ch || !ch.videos || !ch.videos.length || ch.hidden) return;
    let v = (st.videoIndex >= 0 && st.videoIndex < ch.videos.length) ? ch.videos[st.videoIndex] : null;
    if (!v || !videoEligible(v, currentMode)) {
      const elig = eligibleVideosOf(currentChannel);
      if (!elig.length) return;
      v = sorteiaDoCanal(currentChannel, -1);
      st.videoIndex = ch.videos.indexOf(v);
      st.startOffset = initialBroadcastStartOffset(v, ch.hidden);
      st.startWallTime = isRealisticBroadcastChannel(currentChannel) ? (broadcastTimelineEpoch || Date.now()) : Date.now();
    }
    const id = typeof v === 'string' ? v : v.id;
    if (!id) return;
    const start = Math.max(0, Math.floor(currentVideoTimeOf(currentChannel)));
    const el = document.createElement('iframe');
    el.className = 'tv90-pre';
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('tabindex', '-1');
    el.setAttribute('frameborder', '0');
    el.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    el.setAttribute('allowfullscreen', '');
    el.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    el.src = buildYouTubeUrlRaw(id, start).replace(/([?&])autoplay=1/, '$1autoplay=0');
    const me = {
      chIdx: currentChannel,
      vIdx: st.videoIndex,
      id,
      start,
      pool: isPoolMode(),
      rebase: currentMode !== 'AOVIVO',
      el,
      mode: currentMode,
      made: Date.now(),
      loaded: false,
      ready: true,
      heard: false,
      cue: true
    };
    _pre = me;
    window.__tv90Cue = 'wait';
    el.addEventListener('load', () => {
      me.loaded = true;
      window.__tv90Cue = 'ok';
    }, {
      once: true
    });
    playerEl.insertBefore(el, playerEl.firstChild);
    console.log('[Canal 90] 1º vídeo adiantado:', ch.name, id);
  } catch (e) {
    window.__tv90Cue = 'none';
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preBoot);
else setTimeout(preBoot, 0);

setInterval(() => {
  if (!_pre) return;
  if (_pre.cue && !powered && _pre.el.isConnected) return;
  if (!powered || preGameOn() || !_pre.el.isConnected) {
    preKill();
    return;
  }
  if (Date.now() - _pre.made > PRE_MAX_AGE_MS && !isTransitioning) {
    preKill();
    preMake();
  }
}, 20000);

const osdChannelEl = document.getElementById('osdChannel');
const osdVolumeEl = document.getElementById('osdVolume');
const osdNoSignalEl = document.getElementById('osdNoSignal');
let chTimer = null,
  volTimer = null;

let lastRegularChannelIdx = 0;

function hasChannelNumber(ch) {
  return !!(ch && ch.number != null && ch.number !== '' && Number.isFinite(Number(ch.number)));
}

function isVhsChannel(ch) {
  return !!(ch && (String(ch.name || '').toUpperCase() === 'VHS' || Number(ch.number) === 99 || ch.agregadorTipo === 'filme'));
}

function chLabel(ch) {
  if (!ch) return '';
  if (!hasChannelNumber(ch) || ch.number === 90 || ch.egg) return String(ch.name || '');
  return `${String(ch.number).padStart(2, '0')}  ${ch.name}`;
}

function showChannelOsd(durationMs = 2000) {
  if (isPoolMode() && !onEsc() && !channel_osd_persistent) {
    osdChannelEl.classList.remove('visible', 'osd-persistent');
    if (chTimer) clearTimeout(chTimer);
    chTimer = null;
    return;
  }
  const ch = CHANNELS[currentChannel];
  if (!ch) return;
  osdChannelEl.classList.remove('osd-red');
  if (typeof noSignalOsdTimer !== 'undefined') clearTimeout(noSignalOsdTimer);
  osdChannelEl.textContent = chLabel(ch);
  osdChannelEl.classList.toggle('osd-persistent', !!channel_osd_persistent);
  osdChannelEl.classList.add('visible');
  if (chTimer) clearTimeout(chTimer);
  chTimer = null;
  if (!channel_osd_persistent) {
    chTimer = setTimeout(() => {
      osdChannelEl.classList.remove('visible');
      chTimer = null;
    }, durationMs);
  }

  const isOffAir = !!(osdNoSignalEl && osdNoSignalEl.classList.contains('visible'));
  if (isOffAir) {
    if (typeof _currentVideoTitle !== 'undefined') _currentVideoTitle = '';
    if (typeof hideVideoTitleOsd === 'function') hideVideoTitleOsd();
    return;
  }

  const showTitle = !!(TV90_APP_CONFIG && TV90_APP_CONFIG.geral && TV90_APP_CONFIG.geral.osdMostrarTituloAoTrocarCanal);
  if (showTitle && typeof showVideoTitleOsd === 'function') {
    let progTitle = '';
    if (_commercialBreak && _commercialBreak.chIdx === currentChannel && _commercialBreak.video) {
      progTitle = _commercialBreak.video.title || 'Intervalo Comercial';
    } else if (typeof _especialState !== 'undefined' && _especialState && _especialState.videos && _especialState.videos.length) {
      const ev = _especialState.videos[_especialState.index];
      if (ev && ev.title) progTitle = ev.title;
    } else {
      const st = channelState[currentChannel];
      const v = ch.videos && st ? ch.videos[st.videoIndex] : null;
      if (v && v.title) progTitle = v.title;
    }
    if (progTitle && typeof _currentVideoTitle !== 'undefined') {
      _currentVideoTitle = progTitle;
    }
    if (_currentVideoTitle) {
      showVideoTitleOsd(Math.max(durationMs, 3500));
    }
  }
}

function channelOsdPersistentSet(value) {
  const nextValue = !!value;
  if (nextValue === channel_osd_persistent) return;
  channel_osd_persistent = nextValue;
  writeBroadcastToggle(CHANNEL_OSD_PERSISTENT_KEY, channel_osd_persistent);
  if (chTimer) clearTimeout(chTimer);
  chTimer = null;
  osdChannelEl.classList.toggle('osd-persistent', channel_osd_persistent);
  if (powered) {
    showChannelOsd(channel_osd_persistent ? 0 : 2200);
  } else {
    osdChannelEl.classList.remove('visible');
  }
}

// Temporary channel-number/no-signal messages may reuse the channel OSD
// element. When the permanent-name option is enabled, restore the real
// station label after the temporary message instead of hiding the OSD.
function scheduleChannelOsdHide(durationMs) {
  if (chTimer) clearTimeout(chTimer);
  chTimer = setTimeout(() => {
    chTimer = null;
    if (channel_osd_persistent && powered) {
      osdChannelEl.classList.remove('osd-red');
      showChannelOsd(0);
    } else {
      osdChannelEl.classList.remove('visible');
    }
  }, durationMs);
}

let modeInfoTimer = null;

function showModeInfoOsd(durationMs = 3000) {
  const el = document.getElementById('osdModeInfo');
  if (!el) return;
  el.textContent = currentMode === 'MUSICA' ? 'MODO: MÚSICA' : modeDisplayName(currentMode);
  el.classList.add('visible');
  if (modeInfoTimer) clearTimeout(modeInfoTimer);
  modeInfoTimer = setTimeout(() => el.classList.remove('visible'), durationMs);
}

function showVolumeOsd() {
  while (osdVolumeEl.firstChild) osdVolumeEl.removeChild(osdVolumeEl.firstChild);

  const lbl = document.createElement('span');
  lbl.className = 'vol-label';
  lbl.textContent = 'VOLUME ' + String(volume).padStart(2, '0');
  osdVolumeEl.appendChild(lbl);

  const bar = document.createElement('span');
  bar.className = 'vol-bar';
  for (let i = 0; i < VOLUME_MAX; i++) {
    const seg = document.createElement('span');
    seg.className = 'vol-seg' + (i < volume ? ' on' : '');
    bar.appendChild(seg);
  }
  osdVolumeEl.appendChild(bar);

  osdVolumeEl.classList.add('visible');
  if (volTimer) clearTimeout(volTimer);
  volTimer = setTimeout(() => osdVolumeEl.classList.remove('visible'), 2000);
}

function showNoSignal(on) {
  const show = !!on;
  if (osdNoSignalEl) osdNoSignalEl.classList.toggle('visible', show);
  const playerEl = document.getElementById('player');
  if (show) {
    if (typeof _currentVideoTitle !== 'undefined') _currentVideoTitle = '';
    if (typeof hideVideoTitleOsd === 'function') hideVideoTitleOsd();
    try {
      if (typeof sendYTCommand === 'function') {
        sendYTCommand('stopVideo');
        sendYTCommand('pauseVideo');
        sendYTCommand('mute');
      }
    } catch (e) {}
    if (playerEl) {
      Array.from(playerEl.childNodes).forEach((n) => {
        try {
          if (typeof ytDispose === 'function') ytDispose(n);
          else n.remove();
        } catch (e) {}
      });
      playerEl.style.visibility = 'hidden';
    }
  } else {
    if (playerEl) playerEl.style.visibility = '';
  }
}

const clockEl = document.getElementById('clockDisplay');
let clockVisible = false;
let clockTimer = null;

function updateClock() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sep = (d.getSeconds() % 2 === 0) ? ':' : ' ';
  clockEl.textContent = `${hh}${sep}${mm}`;
}

function setClockVisible(on) {
  clockVisible = on;
  clockEl.classList.toggle('visible', on);
  if (on) {
    updateClock();
    if (!clockTimer) clockTimer = setInterval(updateClock, 1000);
  } else {
    if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  }
}

function toggleClock() {
  setClockVisible(!clockVisible);
}

function setPoweredVisual(on) {
  document.getElementById('tv').classList.toggle('off', !on);
  document.getElementById('led').classList.toggle('on', on);
  const off = document.getElementById('screenOff');
  off.classList.toggle('hidden', on);
  document.getElementById('hint').style.opacity = '1';
}

const MEMO_KEY = 'tv90_ultimo',
  MEMO_MS = 7 * 24 * 60 * 60 * 1000;
let _salvaModo = null;

function salvaModoOn() {
  if (_salvaModo === null) {
    try {
      _salvaModo = localStorage.getItem('tv90_salva_modo') === '1';
    } catch (e) {
      _salvaModo = false;
    }
  }
  return _salvaModo;
}

function salvaModoSet(on) {
  _salvaModo = !!on;
  try {
    localStorage.setItem('tv90_salva_modo', on ? '1' : '0');
  } catch (e) {}
  memoSalvar();
}
let _memoFeito = false,
  _memoAvisar = false;

function memoLer() {
  try {
    const o = JSON.parse(localStorage.getItem(MEMO_KEY) || 'null');
    if (!o || typeof o.t !== 'number') return null;
    const idade = Date.now() - o.t;
    if (idade > MEMO_MS || idade < -24 * 60 * 60 * 1000) return null;
    return o;
  } catch (e) {
    return null;
  }
}

function memoSalvar() {
  try {
    if (!powered) return;
    const ant = memoLer() || {};
    const o = {
      c: '',
      t: Date.now(),
      m: currentMode
    };
    if (!isPoolMode()) {
      const ch = CHANNELS[currentChannel];
      o.c = (ch && !ch.hidden && currentChannel < CHANNELS.length) ? ch.name : (ant.c || '');
    }
    localStorage.setItem(MEMO_KEY, JSON.stringify(o));
  } catch (e) {}
}

function memoAplicar() {
  if (_memoFeito) return false;
  _memoFeito = true;
  try {
    const o = memoLer();
    let i = (o && o.c) ? CHANNELS.findIndex(c => c.name === o.c && !c.hidden) : -1;
    if (i < 0) i = CHANNELS.findIndex(c => c.name === 'CULTURA' && !c.hidden);
    if (i >= 0) currentChannel = i;
    const m = o && o.m;
    if (salvaModoOn() && (m === 'AOVIVO' || m === 'KIDS' || m === 'MUSICA') && m !== currentMode) {
      currentMode = m;
      modoRotulo();
      if (isPoolMode(m)) {
        const pick = pickRandomKidsVideo({
          mode: m
        });
        if (pick) {
          currentChannel = pick.chIdx;
          const st = channelState[currentChannel];
          st.videoIndex = pick.vIdx;
          st.startOffset = initialBroadcastStartOffset(pick.v || CHANNELS[pick.chIdx].videos[pick.vIdx], false);
          st.startWallTime = Date.now();
        }
      }
      _memoAvisar = true;
    }
  } catch (e) {}
  return true;
}

function memoAviso() {
  if (!_memoAvisar) return;
  _memoAvisar = false;
  try {
    if (currentMode === 'MUSICA') showModeInfoOsd(4000);
    else showModeOsd('MODO ' + modeDisplayName(currentMode) + ': LIGADO', 3000);
  } catch (e) {}
}

function powerOn() {
  if (!powered) memoAplicar();
  if (typeof checkCorujao === 'function') checkCorujao();
  if (typeof trackModeUsed === 'function') trackModeUsed(currentMode);
  if (powered) return;
  if (more_realistic_broadcast && !broadcastTimelineEpoch) {
    broadcastTimelineEpoch = Date.now();
    const initialState = channelState[currentChannel];
    if (initialState && initialState.videoIndex >= 0 && initialState.startWallTime > 0 && initialState.startWallTime < broadcastTimelineEpoch) {
      initialState.startWallTime = broadcastTimelineEpoch;
    }
  }
  powered = true;
  setPoweredVisual(true);
  scheduleNextCommercial(true);

  const hint = document.getElementById('powerHint');
  if (hint) hint.classList.add('hidden');

  try {
    if (!localStorage.getItem('canal90_channel_hint_seen')) {
      setTimeout(() => {
        const ch = document.getElementById('channelHint');
        if (ch && powered) ch.classList.add('show');
      }, 2000);
    }
  } catch (e) {}

  playElectrostaticClick();

  const warmup = document.getElementById('crtWarmup');
  if (warmup) {
    warmup.classList.remove('show');
    void warmup.offsetWidth;
    warmup.classList.add('show');
  }

  setTimeout(() => {
    showStatic(true);
    startStaticSound();
  }, 380);

  setTimeout(() => {
    loadCurrentChannel();
    const startedAt = Date.now();
    const MIN_STATIC_MS = 250;
    const MAX_WAIT_MS = 7000;
    let powerOnDone = false;

    function finishPowerOn() {
      if (powerOnDone) return;
      powerOnDone = true;
      pendingStaticEnd = null;
      showStatic(false);
      stopStaticSound();
      showChannelOsd();
      memoAviso();
      if (warmup) warmup.classList.remove('show');
      startVhsTracking();
    }

    pendingStaticEnd = function() {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= MIN_STATIC_MS) {
        finishPowerOn();
      } else {
        setTimeout(finishPowerOn, MIN_STATIC_MS - elapsed);
      }
    };

    setTimeout(() => {
      if (!powerOnDone) finishPowerOn();
    }, MAX_WAIT_MS);
  }, 600);
}

function powerOff() {
  if (typeof cancelSleepTimer === "function") cancelSleepTimer(true);
  if (typeof hideMuteOsd === "function") hideMuteOsd();
  if (!powered) return;
  if (lateNightSession.active) {
    endLateNightSession();
  }
  if (onEgg()) currentChannel = eggRet;
  powered = false;
  clearCommercialBreakTimer();
  if (_commercialBreak) finishCommercialBreak(false);
  nextCommercialAt = 0;
  clearTimeout(_trLoadT);
  clearTimeout(_trMaxT);
  pendingStaticEnd = null;
  isTransitioning = false;
  _trActive = false;
  _trWaitLoad = false;
  try {
    clearTimeout(_preTimer);
    preKill();
  } catch (e) {}
  clearEndOfVideoTimer();
  if (stalledCheckTimer) {
    clearInterval(stalledCheckTimer);
    stalledCheckTimer = null;
  }
  try {
    sendYTCommand('pauseVideo');
    sendYTCommand('mute');
  } catch (e) {}
  const screen = document.getElementById('screen');
  const dot = document.getElementById('crtDot');
  screen.classList.remove('collapsing');
  void screen.offsetWidth;
  screen.classList.add('collapsing');
  dot.classList.remove('show');
  void dot.offsetWidth;
  dot.classList.add('show');
  playElectrostaticClick();
  showStatic(false);
  stopStaticSound();
  stopVhsTracking();
  osdChannelEl.classList.remove('visible');
  if (chTimer) clearTimeout(chTimer);
  chTimer = null;
  osdVolumeEl.classList.remove('visible');
  osdNoSignalEl.classList.remove('visible');
  setClockVisible(false);
  if (typeof closeMenu === 'function') closeMenu();
  setVideoTitleText('', '');
  resetAntennas(true);
  setTimeout(() => {
    if (powered) return;
    screen.classList.remove('collapsing');
    document.getElementById('player').innerHTML = '';
    if (typeof pongOverlay !== 'undefined' && pongOverlay) pongOverlay.classList.remove('visible');
    if (typeof snakeOverlay !== 'undefined' && snakeOverlay) snakeOverlay.classList.remove('visible');
    if (typeof enduroOverlay !== 'undefined' && enduroOverlay) enduroOverlay.classList.remove('visible');
    setPoweredVisual(false);
  }, 850);
}

function togglePower() {
  srvBarsStop();
  if (plantaoBlockControls) return;
  ensureAudio();
  playClick();
  powered ? powerOff() : powerOn();
}

var _wrapKeep = null,
  _wrapBack = false;
let _trSeq = 0,
  _trLoadT = null,
  _trMaxT = null,
  _trActive = false,
  _trWaitLoad = false;

function changeChannel(direction, toIdx) {
  srvBarsStop();
  if (plantaoBlockControls) return;
  const rezap = _castBrainNoDraw && isTransitioning && _trActive;
  if (!powered || (isTransitioning && !rezap)) return;
  if (rezap) {
    clearTimeout(_trLoadT);
    clearTimeout(_trMaxT);
    pendingStaticEnd = null;
  }

  const chHint = document.getElementById('channelHint');
  if (chHint && chHint.classList.contains('show')) {
    chHint.classList.remove('show');
  }
  try {
    localStorage.setItem('canal90_channel_hint_seen', '1');
  } catch (e) {}

  ensureAudio();
  playClick();

  // CH+ e CH- não saem do VHS; apenas Stop/Eject ou troca direta de modo
  const currentChObj = (typeof CHANNELS !== 'undefined' && Array.isArray(CHANNELS)) ? CHANNELS[currentChannel] : null;
  if (toIdx == null && isVhsChannel(currentChObj)) {
    if (typeof showModeOsd === 'function') showModeOsd('VHS · APERTE EJECT PARA SAIR');
    return;
  }

  if (typeof _especialState !== 'undefined' && _especialState) {
    stopEspecial(false);
  }
  isTransitioning = true;
  if (typeof trackChannelChange === 'function') trackChannelChange();

  const broadcastDepartureAt = Date.now();
  checkpointRealisticBroadcastChannel(currentChannel, broadcastDepartureAt, 'channel-switch');

  if (typeof tryActivateLateNightSession === 'function') tryActivateLateNightSession();
  if (_commercialBreak) finishCommercialBreak(true);

  resetAntennas(true);
  _trActive = true;
  _trWaitLoad = true;
  const _mySeq = ++_trSeq;
  if (_castBrainNoDraw) {
    try {
      window.parent.postMessage({
        tv90yt: 'zap'
      }, '*');
    } catch (e) {}
  }

  if (!rezap) {
    showNoSignal(false);
    showStatic(true);
    startStaticSound();
  }

  if (toIdx == null && onEgg()) {
    toIdx = eggRet;
    direction = 0;
  }
  if (toIdx == null && onC90()) currentChannel = c90Ret;
  const prevChannel = currentChannel;
  _preDir = direction < 0 ? -1 : 1;

  if (toIdx != null) {
    if (hasChannelNumber(CHANNELS[currentChannel]) && !isVhsChannel(CHANNELS[currentChannel]) && !onC90() && !onEgg()) {
      lastRegularChannelIdx = currentChannel;
    }
    if (toIdx === C90_IDX && !onC90()) c90Ret = onEgg() ? eggRet : currentChannel;
    if (toIdx === EGG_IDX && !onEgg()) eggRet = onC90() ? c90Ret : currentChannel;
    currentChannel = toIdx;
  } else if (isPoolMode()) {
    let pick = null;
    let back = null;
    if (direction < 0 && musicHist.length >= 2) {
      musicHist.pop();
      pick = back = musicHist[musicHist.length - 1];
    } else {
      const top = musicHist[musicHist.length - 1];
      if (top && top.chIdx === currentChannel && top.vIdx === channelState[currentChannel].videoIndex) {
        top.at = currentVideoTimeOf(currentChannel);
        top.wall = Date.now();
        top.dur = currentVideoDuration || 0;
      }
    }
    const prePick = !pick ? prePoolPick() : null;
    if (prePick) pick = prePick;
    if (!pick) pick = pickRandomKidsVideo({
      excludeChannel: currentChannel,
      excludeVideoIdx: channelState[currentChannel].videoIndex
    });
    if (pick) {
      currentChannel = pick.chIdx;
      const st = channelState[currentChannel];
      st.videoIndex = pick.vIdx;
      st.startOffset = prePick ? prePick.start : randomStartTime(pick.id);
      if (back && currentMode === 'KIDS' && back.wall) {
        let t = back.at + (Date.now() - back.wall) / 1000;
        if (back.dur > 0 && t > back.dur - 20) t = back.at;
        if (!(back.dur > 0) && Date.now() - back.wall > 120000) t = back.at;
        st.startOffset = Math.max(0, t);
      }
      st.startWallTime = Date.now();
    }
  } else {
    const step = direction < 0 ? -1 : 1;
    let nextIdx = currentChannel;
    let found = false;
    for (let i = 0; i < CH_REAL; i++) {
      nextIdx = (nextIdx + step + CH_REAL) % CH_REAL;
      const cand = CHANNELS[nextIdx];
      if (cand && hasChannelNumber(cand) && !isVhsChannel(cand) && !cand.hidden) {
        found = true;
        break;
      }
    }
    currentChannel = found ? nextIdx : (currentChannel + step + CH_REAL) % CH_REAL;
    if (hasChannelNumber(CHANNELS[currentChannel]) && !isVhsChannel(CHANNELS[currentChannel])) {
      lastRegularChannelIdx = currentChannel;
    }

    if (!more_realistic_broadcast && direction > 0 && currentChannel === 0 && prevChannel === CH_REAL - 1 &&
      currentMode !== 'AOVIVO') {
      if (_wrapBack) _wrapBack = false;
      else {
        for (const s of channelState) {
          if (_pre && s === channelState[_pre.chIdx]) continue;
          if (s === channelState[prevChannel]) continue;
          s.videoIndex = -1;
          s.startOffset = 0;
          s.startWallTime = 0;
        }
        _wrapKeep = prevChannel;
      }
    } else if (!more_realistic_broadcast && _wrapKeep != null) {
      _wrapBack = direction < 0 && prevChannel === 0 && currentChannel === _wrapKeep;
      if (direction > 0 && prevChannel === 0 && currentChannel !== _wrapKeep) {
        const s = channelState[_wrapKeep];
        if (s && !(_pre && s === channelState[_pre.chIdx])) {
          s.videoIndex = -1;
          s.startOffset = 0;
          s.startWallTime = 0;
        }
        _wrapKeep = null;
      }
    }
  }

  markRealisticBroadcastChannelArrival(currentChannel, Date.now());

  // Zapping Rápido: dispara o load do vídeo no milissegundo zero por trás da transição visual
  _trWaitLoad = false;
  videoStartedPlaying = false;
  loadCurrentChannel();
  if (typeof window.syncTopNavActive === 'function') window.syncTopNavActive();

  const transitionStartedAt = Date.now();
  const MIN_STATIC_MS = _castBrainNoDraw ? 180 : 500;
  const MAX_WAIT_MS = 7000;
  let transitionDone = false;

  function finishTransition() {
    if (transitionDone || _mySeq !== _trSeq) return;
    transitionDone = true;
    pendingStaticEnd = null;
    showStatic(false);
    stopStaticSound();
    showChannelOsd();
    isTransitioning = false;
    _trActive = false;
    if (typeof preWarmAdjacentChannels === 'function') {
      setTimeout(() => {
        if (_mySeq === _trSeq && powered) preWarmAdjacentChannels();
      }, 350);
    }
  }

  pendingStaticEnd = function() {
    const elapsed = Date.now() - transitionStartedAt;
    if (elapsed >= MIN_STATIC_MS) {
      finishTransition();
    } else {
      setTimeout(finishTransition, MIN_STATIC_MS - elapsed);
    }
  };

  if (videoStartedPlaying) {
    pendingStaticEnd();
  }

  _trMaxT = setTimeout(() => {
    if (!transitionDone) finishTransition();
  }, MAX_WAIT_MS);
}

function changeVolume(delta) {
  if (!powered) return;
  ensureAudio();
  playClick();
  if (isMuted) {
    isMuted = false;
    showMuteOsd();
  }
  volume = Math.max(0, Math.min(VOLUME_MAX, volume + delta));
  applyVolumeToPlayer();
  showVolumeOsd();
}

function bindBtn(el, fn) {
  let down = false;
  const press = (e) => {
    e.preventDefault();
    down = true;
    el.classList.add('pressed');
    fn();
  };
  const release = () => {
    if (!down) return;
    down = false;
    el.classList.remove('pressed');
  };
  el.addEventListener('pointerdown', press);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
}

bindBtn(document.getElementById('btnPower'), togglePower);
bindBtn(document.getElementById('btnChUp'), () => changeChannel(+1));
bindBtn(document.getElementById('btnChDown'), () => changeChannel(-1));
bindBtn(document.getElementById('btnVolUp'), () => changeVolume(+1));
bindBtn(document.getElementById('btnVolDown'), () => changeVolume(-1));
bindBtn(document.getElementById('btnMenu'), () => toggleMenu());

function isSmartTV() {
  const ua = (navigator.userAgent || '') + ' ' + (navigator.platform || '');
  if (/SmartTV|SMART-TV|Smart-TV|Tizen|Web0S|WebOS|HbbTV|NetCast|Vidaa|VIDAA|BRAVIA|GoogleTV|Google TV|AndroidTV|Android TV|AppleTV|Roku|Hisense|PhilipsTV|Viera|Panasonic|AFTM|AFTS|AFTT|AFTB|AFTR|TCL|MIBOX|MI BOX|MITV|MiBox|CrKey|Chromecast|Stbgg|NETTV|NETRANGEMMH|Opera TV|OperaTV|InettvBrowser|Maple|DTV_NETCAST|HiveOS|Foxxum/i.test(ua)) {
    return true;
  }
  try {
    const noTouch = !('ontouchstart' in window) && (!navigator.maxTouchPoints || navigator.maxTouchPoints === 0);
    const bigScreen = window.innerWidth >= 1280 && window.innerHeight >= 720;
    const linuxNotAndroid = /Linux/i.test(ua) && !/Android|Windows|Macintosh|iPhone|iPad|CrOS/i.test(ua);
    if (noTouch && bigScreen && linuxNotAndroid) return true;
  } catch (_) {}
  return false;
}
console.log('[Canal 90] User Agent:', navigator.userAgent);
console.log('[Canal 90] Detectado como Smart TV:', isSmartTV());
if (isSmartTV()) {
  document.body.classList.add('smart-tv');
  document.documentElement.style.overflowY = 'auto';
  document.documentElement.style.overflowX = 'hidden';
  document.documentElement.style.height = 'auto';
}

(function setupFsChannelButtons() {
  const up = document.getElementById('fsChUp');
  const down = document.getElementById('fsChDown');
  if (up) up.addEventListener('click', () => changeChannel(+1));
  if (down) down.addEventListener('click', () => changeChannel(-1));
})();

(function setupCanal90Link() {
  const link = document.getElementById('canal90Link');
  if (!link) return;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const ytAppUrl = 'vnd.youtube://www.youtube.com/@canal90';
    const webUrl = 'https://www.youtube.com/@canal90';
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|SmartTV|Tizen|Web0S|webOS/i.test(ua);

    if (isMobile) {
      const start = Date.now();
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.src = ytAppUrl;
      document.body.appendChild(iframe);
      setTimeout(() => {
        document.body.removeChild(iframe);
        if (Date.now() - start < 2000 && !document.hidden) {
          window.open(webUrl, '_blank', 'noopener,noreferrer');
        }
      }, 500);
    } else {
      window.open(webUrl, '_blank', 'noopener,noreferrer');
    }
  });
})();

const menuEl = document.getElementById('menuOverlay');
let menuOpen = false;
let menuScreen = 'root';

const configValues = {
  contraste: 50,
  brilho: 50,
  cor: 50,
  nitidez: 50
};

function applyConfigFilters() {
  const screen = document.getElementById('screen');
  if (!screen) return;
  const contrast = 0.5 + (configValues.contraste / 100) * 1.0;
  const brightness = 0.5 + (configValues.brilho / 100) * 1.0;
  const saturate = 0.0 + (configValues.cor / 100) * 2.0;
  const blurPx = configValues.nitidez < 50 ?
    ((50 - configValues.nitidez) / 50) * 1.5 :
    0;
  const neutral = configValues.contraste == 50 && configValues.brilho == 50 && configValues.cor == 50 && blurPx === 0;
  screen.dataset.configFilter = neutral ? '' :
    `contrast(${contrast.toFixed(2)}) brightness(${brightness.toFixed(2)}) saturate(${saturate.toFixed(2)}) blur(${blurPx.toFixed(2)}px)`;
  if (typeof applyAntennaEffects === 'function') applyAntennaEffects();
  else screen.style.filter = screen.dataset.configFilter;
}

let configAdjusterKey = null;
const CONFIG_BAR_SEGS = 10;

function openConfigAdjuster(key, label) {
  configAdjusterKey = key;
  let el = document.getElementById('configAdjuster');
  if (!el) {
    el = document.createElement('div');
    el.id = 'configAdjuster';
    el.className = 'config-adjuster';
    const tv = document.querySelector('.tv');
    (tv || document.body).appendChild(el);
  }
  el.innerHTML = `
    <div class="config-adjuster-row">
      <button class="config-adjuster-btn" data-config-adj="dec" aria-label="Diminuir">−</button>
      <span class="config-adjuster-label">${label}</span>
      <span class="config-adjuster-bar" id="configAdjusterBar"></span>
      <button class="config-adjuster-btn" data-config-adj="inc" aria-label="Aumentar">+</button>
    </div>
    <div class="config-adjuster-back-row">
      <button class="config-adjuster-back" data-config-adj="back">VOLTAR</button>
    </div>
  `;
  updateConfigAdjusterUI();
  el.classList.add('visible');

  el.querySelectorAll('[data-config-adj]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.configAdj;
      if (action === 'inc') {
        if (configValues[configAdjusterKey] < 100) {
          configValues[configAdjusterKey] = Math.min(100, configValues[configAdjusterKey] + 10);
          applyConfigFilters();
          updateConfigAdjusterUI();
        }
      } else if (action === 'dec') {
        if (configValues[configAdjusterKey] > 0) {
          configValues[configAdjusterKey] = Math.max(0, configValues[configAdjusterKey] - 10);
          applyConfigFilters();
          updateConfigAdjusterUI();
        }
      } else if (action === 'back') {
        closeConfigAdjuster();
        menuOpen = true;
        menuScreen = 'config';
        renderMenu();
        menuEl.classList.add('visible');
      }
    });
  });
}

function updateConfigAdjusterUI() {
  if (!configAdjusterKey) return;
  const v = configValues[configAdjusterKey];
  const bar = document.getElementById('configAdjusterBar');
  if (!bar) return;
  while (bar.firstChild) bar.removeChild(bar.firstChild);
  const filledSegs = Math.round(v / 10);
  for (let i = 0; i < CONFIG_BAR_SEGS; i++) {
    const seg = document.createElement('span');
    seg.className = 'vol-seg' + (i < filledSegs ? ' on' : '');
    bar.appendChild(seg);
  }
}

function closeConfigAdjuster() {
  const el = document.getElementById('configAdjuster');
  if (el) el.classList.remove('visible');
  configAdjusterKey = null;
}

function openFilterSelector() {
  let el = document.getElementById('filterSelector');
  if (!el) {
    el = document.createElement('div');
    el.id = 'filterSelector';
    el.className = 'config-adjuster filter-selector';
    const tv = document.querySelector('.tv');
    (tv || document.body).appendChild(el);
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter-sel]');
      if (!btn) return;
      e.stopPropagation();
      const action = btn.dataset.filterSel;
      if (action === 'liga') {
        document.body.classList.remove('no-crt-filter');
        renderFilterSelector(el);
      } else if (action === 'desliga') {
        document.body.classList.add('no-crt-filter');
        renderFilterSelector(el);
      } else if (action === 'back') {
        closeFilterSelector();
        menuOpen = true;
        menuScreen = 'config';
        renderMenu();
        menuEl.classList.add('visible');
      }
    });
  }
  renderFilterSelector(el);
  el.classList.add('visible');
}

function renderFilterSelector(el) {
  const isOn = !document.body.classList.contains('no-crt-filter');
  el.innerHTML = `
    <div class="filter-selector-title">FILTRO RETRÔ</div>
    <div class="filter-selector-buttons">
      <button class="filter-selector-btn ${isOn ? 'active' : ''}" data-filter-sel="liga">LIGA</button>
      <button class="filter-selector-btn ${!isOn ? 'active' : ''}" data-filter-sel="desliga">DESLIGA</button>
    </div>
    <div class="config-adjuster-back-row">
      <button class="config-adjuster-back" data-filter-sel="back">VOLTAR</button>
    </div>
  `;
}

function closeFilterSelector() {
  const el = document.getElementById('filterSelector');
  if (el) el.classList.remove('visible');
}

const ICONS = {
  modos: `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><g fill="currentColor"><rect x="1" y="1" width="1" height="1"/><rect x="2" y="1" width="1" height="1"/><rect x="3" y="1" width="1" height="1"/><rect x="4" y="1" width="1" height="1"/><rect x="5" y="1" width="1" height="1"/><rect x="6" y="1" width="1" height="1"/><rect x="7" y="1" width="1" height="1"/><rect x="8" y="1" width="1" height="1"/><rect x="9" y="1" width="1" height="1"/><rect x="10" y="1" width="1" height="1"/><rect x="11" y="1" width="1" height="1"/><rect x="12" y="1" width="1" height="1"/><rect x="13" y="1" width="1" height="1"/><rect x="14" y="1" width="1" height="1"/><rect x="0" y="2" width="1" height="1"/><rect x="3" y="2" width="1" height="1"/><rect x="4" y="2" width="1" height="1"/><rect x="5" y="2" width="1" height="1"/><rect x="6" y="2" width="1" height="1"/><rect x="7" y="2" width="1" height="1"/><rect x="8" y="2" width="1" height="1"/><rect x="9" y="2" width="1" height="1"/><rect x="15" y="2" width="1" height="1"/><rect x="0" y="3" width="1" height="1"/><rect x="2" y="3" width="1" height="1"/><rect x="3" y="3" width="1" height="1"/><rect x="10" y="3" width="1" height="1"/><rect x="15" y="3" width="1" height="1"/><rect x="0" y="4" width="1" height="1"/><rect x="2" y="4" width="1" height="1"/><rect x="11" y="4" width="1" height="1"/><rect x="13" y="4" width="1" height="1"/><rect x="15" y="4" width="1" height="1"/><rect x="0" y="5" width="1" height="1"/><rect x="2" y="5" width="1" height="1"/><rect x="11" y="5" width="1" height="1"/><rect x="13" y="5" width="1" height="1"/><rect x="15" y="5" width="1" height="1"/><rect x="0" y="6" width="1" height="1"/><rect x="2" y="6" width="1" height="1"/><rect x="11" y="6" width="1" height="1"/><rect x="15" y="6" width="1" height="1"/><rect x="0" y="7" width="1" height="1"/><rect x="2" y="7" width="1" height="1"/><rect x="11" y="7" width="1" height="1"/><rect x="15" y="7" width="1" height="1"/><rect x="0" y="8" width="1" height="1"/><rect x="2" y="8" width="1" height="1"/><rect x="11" y="8" width="1" height="1"/><rect x="13" y="8" width="1" height="1"/><rect x="15" y="8" width="1" height="1"/><rect x="0" y="9" width="1" height="1"/><rect x="2" y="9" width="1" height="1"/><rect x="11" y="9" width="1" height="1"/><rect x="15" y="9" width="1" height="1"/><rect x="0" y="10" width="1" height="1"/><rect x="2" y="10" width="1" height="1"/><rect x="10" y="10" width="1" height="1"/><rect x="11" y="10" width="1" height="1"/><rect x="13" y="10" width="1" height="1"/><rect x="15" y="10" width="1" height="1"/><rect x="0" y="11" width="1" height="1"/><rect x="3" y="11" width="1" height="1"/><rect x="4" y="11" width="1" height="1"/><rect x="5" y="11" width="1" height="1"/><rect x="6" y="11" width="1" height="1"/><rect x="7" y="11" width="1" height="1"/><rect x="8" y="11" width="1" height="1"/><rect x="9" y="11" width="1" height="1"/><rect x="10" y="11" width="1" height="1"/><rect x="15" y="11" width="1" height="1"/><rect x="1" y="12" width="1" height="1"/><rect x="14" y="12" width="1" height="1"/><rect x="15" y="12" width="1" height="1"/><rect x="1" y="13" width="1" height="1"/><rect x="2" y="13" width="1" height="1"/><rect x="3" y="13" width="1" height="1"/><rect x="4" y="13" width="1" height="1"/><rect x="5" y="13" width="1" height="1"/><rect x="6" y="13" width="1" height="1"/><rect x="7" y="13" width="1" height="1"/><rect x="8" y="13" width="1" height="1"/><rect x="9" y="13" width="1" height="1"/><rect x="10" y="13" width="1" height="1"/><rect x="11" y="13" width="1" height="1"/><rect x="12" y="13" width="1" height="1"/><rect x="13" y="13" width="1" height="1"/><rect x="14" y="13" width="1" height="1"/><rect x="2" y="14" width="1" height="1"/><rect x="3" y="14" width="1" height="1"/><rect x="12" y="14" width="1" height="1"/><rect x="13" y="14" width="1" height="1"/></g></svg>`,
  funcoes: `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><g fill="currentColor"><rect x="7" y="0" width="1" height="1"/><rect x="8" y="0" width="1" height="1"/><rect x="7" y="1" width="1" height="1"/><rect x="8" y="1" width="1" height="1"/><rect x="7" y="2" width="1" height="1"/><rect x="8" y="2" width="1" height="1"/><rect x="7" y="3" width="1" height="1"/><rect x="8" y="3" width="1" height="1"/><rect x="6" y="4" width="1" height="1"/><rect x="7" y="4" width="1" height="1"/><rect x="8" y="4" width="1" height="1"/><rect x="9" y="4" width="1" height="1"/><rect x="6" y="5" width="1" height="1"/><rect x="7" y="5" width="1" height="1"/><rect x="8" y="5" width="1" height="1"/><rect x="9" y="5" width="1" height="1"/><rect x="0" y="6" width="1" height="1"/><rect x="1" y="6" width="1" height="1"/><rect x="2" y="6" width="1" height="1"/><rect x="3" y="6" width="1" height="1"/><rect x="4" y="6" width="1" height="1"/><rect x="5" y="6" width="1" height="1"/><rect x="6" y="6" width="1" height="1"/><rect x="7" y="6" width="1" height="1"/><rect x="8" y="6" width="1" height="1"/><rect x="9" y="6" width="1" height="1"/><rect x="10" y="6" width="1" height="1"/><rect x="11" y="6" width="1" height="1"/><rect x="12" y="6" width="1" height="1"/><rect x="13" y="6" width="1" height="1"/><rect x="14" y="6" width="1" height="1"/><rect x="15" y="6" width="1" height="1"/><rect x="1" y="7" width="1" height="1"/><rect x="2" y="7" width="1" height="1"/><rect x="3" y="7" width="1" height="1"/><rect x="4" y="7" width="1" height="1"/><rect x="5" y="7" width="1" height="1"/><rect x="6" y="7" width="1" height="1"/><rect x="7" y="7" width="1" height="1"/><rect x="8" y="7" width="1" height="1"/><rect x="9" y="7" width="1" height="1"/><rect x="10" y="7" width="1" height="1"/><rect x="11" y="7" width="1" height="1"/><rect x="12" y="7" width="1" height="1"/><rect x="13" y="7" width="1" height="1"/><rect x="14" y="7" width="1" height="1"/><rect x="3" y="8" width="1" height="1"/><rect x="4" y="8" width="1" height="1"/><rect x="5" y="8" width="1" height="1"/><rect x="6" y="8" width="1" height="1"/><rect x="7" y="8" width="1" height="1"/><rect x="8" y="8" width="1" height="1"/><rect x="9" y="8" width="1" height="1"/><rect x="10" y="8" width="1" height="1"/><rect x="11" y="8" width="1" height="1"/><rect x="12" y="8" width="1" height="1"/><rect x="4" y="9" width="1" height="1"/><rect x="5" y="9" width="1" height="1"/><rect x="6" y="9" width="1" height="1"/><rect x="7" y="9" width="1" height="1"/><rect x="8" y="9" width="1" height="1"/><rect x="9" y="9" width="1" height="1"/><rect x="10" y="9" width="1" height="1"/><rect x="11" y="9" width="1" height="1"/><rect x="5" y="10" width="1" height="1"/><rect x="6" y="10" width="1" height="1"/><rect x="7" y="10" width="1" height="1"/><rect x="8" y="10" width="1" height="1"/><rect x="9" y="10" width="1" height="1"/><rect x="10" y="10" width="1" height="1"/><rect x="4" y="11" width="1" height="1"/><rect x="5" y="11" width="1" height="1"/><rect x="6" y="11" width="1" height="1"/><rect x="7" y="11" width="1" height="1"/><rect x="8" y="11" width="1" height="1"/><rect x="9" y="11" width="1" height="1"/><rect x="10" y="11" width="1" height="1"/><rect x="11" y="11" width="1" height="1"/><rect x="4" y="12" width="1" height="1"/><rect x="5" y="12" width="1" height="1"/><rect x="6" y="12" width="1" height="1"/><rect x="9" y="12" width="1" height="1"/><rect x="10" y="12" width="1" height="1"/><rect x="11" y="12" width="1" height="1"/><rect x="3" y="13" width="1" height="1"/><rect x="4" y="13" width="1" height="1"/><rect x="5" y="13" width="1" height="1"/><rect x="10" y="13" width="1" height="1"/><rect x="11" y="13" width="1" height="1"/><rect x="12" y="13" width="1" height="1"/><rect x="3" y="14" width="1" height="1"/><rect x="4" y="14" width="1" height="1"/><rect x="11" y="14" width="1" height="1"/><rect x="12" y="14" width="1" height="1"/><rect x="2" y="15" width="1" height="1"/><rect x="3" y="15" width="1" height="1"/><rect x="12" y="15" width="1" height="1"/><rect x="13" y="15" width="1" height="1"/></g></svg>`,
  config: `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><g fill="currentColor"><rect x="7" y="0" width="1" height="1"/><rect x="8" y="0" width="1" height="1"/><rect x="7" y="1" width="1" height="1"/><rect x="8" y="1" width="1" height="1"/><rect x="2" y="2" width="1" height="1"/><rect x="3" y="2" width="1" height="1"/><rect x="6" y="2" width="1" height="1"/><rect x="7" y="2" width="1" height="1"/><rect x="8" y="2" width="1" height="1"/><rect x="9" y="2" width="1" height="1"/><rect x="12" y="2" width="1" height="1"/><rect x="13" y="2" width="1" height="1"/><rect x="2" y="3" width="1" height="1"/><rect x="3" y="3" width="1" height="1"/><rect x="4" y="3" width="1" height="1"/><rect x="5" y="3" width="1" height="1"/><rect x="6" y="3" width="1" height="1"/><rect x="7" y="3" width="1" height="1"/><rect x="8" y="3" width="1" height="1"/><rect x="9" y="3" width="1" height="1"/><rect x="10" y="3" width="1" height="1"/><rect x="11" y="3" width="1" height="1"/><rect x="12" y="3" width="1" height="1"/><rect x="13" y="3" width="1" height="1"/><rect x="3" y="4" width="1" height="1"/><rect x="4" y="4" width="1" height="1"/><rect x="5" y="4" width="1" height="1"/><rect x="6" y="4" width="1" height="1"/><rect x="9" y="4" width="1" height="1"/><rect x="10" y="4" width="1" height="1"/><rect x="11" y="4" width="1" height="1"/><rect x="12" y="4" width="1" height="1"/><rect x="3" y="5" width="1" height="1"/><rect x="4" y="5" width="1" height="1"/><rect x="5" y="5" width="1" height="1"/><rect x="10" y="5" width="1" height="1"/><rect x="11" y="5" width="1" height="1"/><rect x="12" y="5" width="1" height="1"/><rect x="2" y="6" width="1" height="1"/><rect x="3" y="6" width="1" height="1"/><rect x="4" y="6" width="1" height="1"/><rect x="11" y="6" width="1" height="1"/><rect x="12" y="6" width="1" height="1"/><rect x="13" y="6" width="1" height="1"/><rect x="0" y="7" width="1" height="1"/><rect x="1" y="7" width="1" height="1"/><rect x="2" y="7" width="1" height="1"/><rect x="3" y="7" width="1" height="1"/><rect x="12" y="7" width="1" height="1"/><rect x="13" y="7" width="1" height="1"/><rect x="14" y="7" width="1" height="1"/><rect x="15" y="7" width="1" height="1"/><rect x="0" y="8" width="1" height="1"/><rect x="1" y="8" width="1" height="1"/><rect x="2" y="8" width="1" height="1"/><rect x="3" y="8" width="1" height="1"/><rect x="12" y="8" width="1" height="1"/><rect x="13" y="8" width="1" height="1"/><rect x="14" y="8" width="1" height="1"/><rect x="15" y="8" width="1" height="1"/><rect x="2" y="9" width="1" height="1"/><rect x="3" y="9" width="1" height="1"/><rect x="4" y="9" width="1" height="1"/><rect x="11" y="9" width="1" height="1"/><rect x="12" y="9" width="1" height="1"/><rect x="13" y="9" width="1" height="1"/><rect x="3" y="10" width="1" height="1"/><rect x="4" y="10" width="1" height="1"/><rect x="11" y="10" width="1" height="1"/><rect x="12" y="10" width="1" height="1"/><rect x="3" y="11" width="1" height="1"/><rect x="4" y="11" width="1" height="1"/><rect x="5" y="11" width="1" height="1"/><rect x="6" y="11" width="1" height="1"/><rect x="9" y="11" width="1" height="1"/><rect x="10" y="11" width="1" height="1"/><rect x="11" y="11" width="1" height="1"/><rect x="12" y="11" width="1" height="1"/><rect x="2" y="12" width="1" height="1"/><rect x="3" y="12" width="1" height="1"/><rect x="4" y="12" width="1" height="1"/><rect x="5" y="12" width="1" height="1"/><rect x="6" y="12" width="1" height="1"/><rect x="7" y="12" width="1" height="1"/><rect x="8" y="12" width="1" height="1"/><rect x="9" y="12" width="1" height="1"/><rect x="10" y="12" width="1" height="1"/><rect x="11" y="12" width="1" height="1"/><rect x="12" y="12" width="1" height="1"/><rect x="13" y="12" width="1" height="1"/><rect x="2" y="13" width="1" height="1"/><rect x="3" y="13" width="1" height="1"/><rect x="6" y="13" width="1" height="1"/><rect x="7" y="13" width="1" height="1"/><rect x="8" y="13" width="1" height="1"/><rect x="9" y="13" width="1" height="1"/><rect x="12" y="13" width="1" height="1"/><rect x="13" y="13" width="1" height="1"/><rect x="7" y="14" width="1" height="1"/><rect x="8" y="14" width="1" height="1"/><rect x="7" y="15" width="1" height="1"/><rect x="8" y="15" width="1" height="1"/></g></svg>`,
  sair: `<svg viewBox="0 0 8 8" shape-rendering="crispEdges"><g fill="currentColor">
    <rect x="1" y="1" width="1" height="6"/><rect x="1" y="1" width="5" height="1"/>
    <rect x="1" y="6" width="5" height="1"/>
    <rect x="4" y="3" width="3" height="1"/><rect x="4" y="4" width="3" height="1"/>
    <rect x="5" y="2" width="1" height="1"/><rect x="6" y="3" width="1" height="2"/>
    <rect x="5" y="5" width="1" height="1"/>
  </g></svg>`,
  voltar: `<svg viewBox="0 0 8 8" shape-rendering="crispEdges"><g fill="currentColor">
    <rect x="0" y="3" width="3" height="2"/>
    <rect x="1" y="2" width="1" height="1"/><rect x="2" y="1" width="1" height="1"/>
    <rect x="1" y="5" width="1" height="1"/><rect x="2" y="6" width="1" height="1"/>
    <rect x="3" y="3" width="4" height="2"/>
  </g></svg>`,
  padrao: `<svg viewBox="0 0 8 8" shape-rendering="crispEdges"><g fill="currentColor">
    <rect x="1" y="1" width="2" height="2"/><rect x="5" y="1" width="2" height="2"/>
    <rect x="3" y="3" width="2" height="2"/>
    <rect x="1" y="5" width="2" height="2"/><rect x="5" y="5" width="2" height="2"/>
  </g></svg>`,
  aovivo: `<svg viewBox="0 0 8 8" shape-rendering="crispEdges"><g fill="currentColor">
    <rect x="3" y="0" width="1" height="1"/>
    <rect x="1" y="1" width="1" height="1"/><rect x="3" y="1" width="1" height="1"/><rect x="5" y="1" width="1" height="1"/>
    <rect x="3" y="2" width="1" height="1"/>
    <rect x="2" y="3" width="3" height="1"/>
    <rect x="2" y="4" width="1" height="1"/><rect x="4" y="4" width="1" height="1"/>
    <rect x="1" y="5" width="1" height="1"/><rect x="5" y="5" width="1" height="1"/>
    <rect x="0" y="6" width="1" height="1"/><rect x="6" y="6" width="1" height="1"/>
    <rect x="0" y="7" width="1" height="1"/><rect x="6" y="7" width="1" height="1"/>
  </g></svg>`,
  kids: `<svg viewBox="0 0 8 8" shape-rendering="crispEdges"><g fill="currentColor">
    <rect x="3" y="0" width="1" height="1"/>
    <rect x="2" y="1" width="3" height="1"/>
    <rect x="1" y="2" width="5" height="1"/>
    <rect x="0" y="3" width="7" height="1"/>
    <rect x="1" y="4" width="5" height="1"/>
    <rect x="2" y="5" width="3" height="1"/>
    <rect x="2" y="6" width="1" height="1"/><rect x="4" y="6" width="1" height="1"/>
    <rect x="1" y="7" width="1" height="1"/><rect x="5" y="7" width="1" height="1"/>
  </g></svg>`
};

const UI_ICO = {
  modes: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 8h4M7 11h7"/>',
  funcs: '<path d="M12 2l2.6 6.3 6.4.5-4.9 4.2 1.5 6.3L12 16l-5.6 3.3 1.5-6.3L3 8.8l6.4-.5z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  exit: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 3l4 3 4-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  balloon: '<circle cx="12" cy="9" r="6"/><path d="M9.3 6.6a3.2 3.2 0 0 1 2.2-1.4"/><path d="M10.9 15.1l1.1 1.3 1.1-1.3"/><path d="M12 16.4c-1.6 1.4 1.6 2.6 0 4.6"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l4 6M21 9l-4 6"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  timer: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  cc: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10.6 10.3a2.1 2.1 0 1 0 0 3.4M17 10.3a2.1 2.1 0 1 0 0 3.4"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  color: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-1 1.2-1.9-.5-1 .2-2.1 1.3-2.1H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  sharp: '<path d="M12 3l9 16H3z"/><path d="M12 9v5M12 16.5v.5"/>',
  crt: '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M6 8h12M6 11h12M6 14h12"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>',
  cancel: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>'
};
const uiIco = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICO[k] || ''}</svg>`;

// Watchdog Anti-Drift (Ao Vivo): sincroniza com o Guia determinístico se desvio > 12s
(function initGuiaAntiDriftWatchdog() {
  const tick = () => {
    try {
      if (typeof powered === 'undefined' || !powered) return;
      if (typeof currentMode === 'undefined' || currentMode !== 'AOVIVO') return;
      if (typeof _especialState !== 'undefined' && _especialState) return;
      if (typeof isPoolMode === 'function' && isPoolMode()) return;
      if (typeof _commercialBreak !== 'undefined' && _commercialBreak) return;
      if (typeof isTransitioning !== 'undefined' && isTransitioning) return;
      if (window._vcrPaused) return;
      const ch = (typeof CHANNELS !== 'undefined' && Array.isArray(CHANNELS)) ? CHANNELS[currentChannel] : null;
      if (!ch || !hasChannelNumber(ch) || isVhsChannel(ch)) return;
      if (!window.TV90 || !TV90.guia || typeof TV90.guia.getNowPlaying !== 'function') return;

      const guiaNow = TV90.guia.getNowPlaying(currentChannel, Date.now());
      if (!guiaNow || guiaNow.isOffAir || guiaNow.isCommercialBreak || !guiaNow.videoId) return;

      const st = channelState[currentChannel];
      const curVid = (st && st.videoIndex >= 0 && ch.videos[st.videoIndex]) ? ch.videos[st.videoIndex] : null;
      if (!curVid || curVid.id !== guiaNow.videoId) {
        if (typeof brokenVideos !== 'undefined' && brokenVideos.has(`${currentChannel}:${guiaNow.videoId}`)) return;
        if (window.TV90 && typeof TV90.isDeadVideo === 'function' && TV90.isDeadVideo({ id: guiaNow.videoId })) return;
        loadCurrentChannel();
        return;
      }

      const nowMs = Date.now();
      const hasFreshReport = typeof lastReportedCurrentTime === 'number' &&
        lastReportedCurrentTime >= 0 &&
        typeof lastReportedCurrentTimeAt === 'number' &&
        lastReportedCurrentTimeAt > 0 &&
        nowMs - lastReportedCurrentTimeAt < 15000;
      const actualSec = hasFreshReport
        ? lastReportedCurrentTime + (_ytLastState === 1 ? (nowMs - lastReportedCurrentTimeAt) / 1000 : 0)
        : (typeof currentVideoTimeOf === 'function' ? currentVideoTimeOf(currentChannel, nowMs) : 0);
      if (Math.abs(actualSec - guiaNow.offsetSec) > 12) {
        if (typeof sendYTCommand === 'function') sendYTCommand('seekTo', [guiaNow.offsetSec, true]);
        lastReportedCurrentTime = guiaNow.offsetSec;
        lastReportedCurrentTimeAt = nowMs;
        if (st) {
          st.startOffset = guiaNow.offsetSec;
          st.startWallTime = nowMs;
        }
      }
    } catch (e) {}
  };

  if (window.TV90 && window.TV90.timers && typeof window.TV90.timers.setInterval === 'function') {
    window.TV90.timers.setInterval(tick, 15000);
  } else {
    setInterval(tick, 15000);
  }
})();
