(function() {
  'use strict';

  const TV90 = (window.TV90 = window.TV90 || {});

  const PERIOD_WINDOWS = [
    { code: 'MADRUGADA', label: 'Madrugada', startSec: 0, endSec: 5 * 3600 },
    { code: 'MANHA', label: 'Manhã', startSec: 5 * 3600, endSec: 12 * 3600 },
    { code: 'TARDE', label: 'Tarde', startSec: 12 * 3600, endSec: 18 * 3600 },
    { code: 'NOITE', label: 'Noite', startSec: 18 * 3600, endSec: 24 * 3600 }
  ];

  const FINAL_MADRUGADA_SEC = 4 * 3600 + 30 * 60; // 04:30
  const DAY_SECONDS = 24 * 3600;
  const DEFAULT_VIDEO_DURATION_SEC = 1800; // 30 min fallback
  const DEFAULT_COMM_DURATION_SEC = 30;
  const DEFAULT_ENC_DURATION_SEC = 180;

  // Hash determinístico FNV-1a (32 bits)
  function hashSeed(str) {
    const s = String(str || '');
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // PRNG determinístico Mulberry32
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededShuffle(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function formatDateKey(date) {
    const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatClock(sec) {
    const total = Math.max(0, Math.floor(sec)) % DAY_SECONDS;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function formatDurationLabel(sec) {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0 && m > 0) return `${h}h ${m}min`;
    if (h > 0) return `${h}h`;
    return `${Math.max(1, m)}min`;
  }

  function parseDurationString(str) {
    if (typeof str !== 'string' || !str.trim()) return 0;
    const parts = str.trim().split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0];
    return 0;
  }

  function getVideoDurationSec(v, fallback) {
    if (!v) return fallback || DEFAULT_VIDEO_DURATION_SEC;
    const d = Number(v.duration);
    if (Number.isFinite(d) && d > 0) return Math.round(d);
    const fromStr = parseDurationString(v.duration_string);
    if (fromStr > 0) return Math.round(fromStr);
    return fallback || DEFAULT_VIDEO_DURATION_SEC;
  }

  function isNumberedRegularChannel(ch) {
    if (!ch || ch.hidden) return false;
    const hasNum = (typeof hasChannelNumber === 'function')
      ? hasChannelNumber(ch)
      : (ch.number != null && ch.number !== '' && Number.isFinite(Number(ch.number)));
    if (!hasNum) return false;
    if (ch.number === 90 || ch.egg) return false;
    const isVhs = (typeof isVhsChannel === 'function')
      ? isVhsChannel(ch)
      : (String(ch.name || '').toUpperCase() === 'VHS' || Number(ch.number) === 99 || ch.agregadorTipo === 'filme');
    return !isVhs;
  }

  function normKey(str) {
    if (typeof normShowKey === 'function') return normShowKey(str);
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  }

  function getConfigObj(opts) {
    if (opts && opts.config) return opts.config;
    if (typeof TV90_APP_CONFIG !== 'undefined' && TV90_APP_CONFIG) return TV90_APP_CONFIG;
    return {};
  }

  function getMeioEnabled(opts) {
    if (opts && typeof opts.meioEnabled === 'boolean') return opts.meioEnabled;
    return (typeof commercials_enabled !== 'undefined') ? !!commercials_enabled : false;
  }

  function getCommercialPool(opts) {
    if (opts && Array.isArray(opts.commercials)) return opts.commercials;
    return (typeof TV90_COMMERCIAL_VIDEOS !== 'undefined' && Array.isArray(TV90_COMMERCIAL_VIDEOS))
      ? TV90_COMMERCIAL_VIDEOS
      : [];
  }

  function pickBreakDurationSec(rng, commPool, minCount, maxCount, maxDurSec) {
    if (!commPool || !commPool.length) {
      const avg = DEFAULT_COMM_DURATION_SEC;
      const count = minCount + Math.floor(rng() * (Math.max(minCount, maxCount) - minCount + 1));
      return Math.min(maxDurSec > 0 ? maxDurSec : 9999, Math.max(0, count * avg));
    }
    const lo = Math.max(0, Number(minCount) || 1);
    const hi = Math.max(lo, Number(maxCount) || lo);
    const targetCount = lo + Math.floor(rng() * (hi - lo + 1));
    let total = 0;
    for (let i = 0; i < targetCount; i++) {
      const picked = commPool[Math.floor(rng() * commPool.length)];
      const dur = Math.min(120, Math.max(5, getVideoDurationSec(picked, DEFAULT_COMM_DURATION_SEC)));
      if (maxDurSec > 0 && total > 0 && total + dur > maxDurSec) break;
      total += dur;
    }
    return total;
  }

  const EXCLUDED_TIPOS = new Set(['comercial', 'comerciais', 'vinheta', 'vinhetas', 'chamada', 'chamadas']);
  const EXCLUDED_SHOWS = new Set(['comercial', 'comerciais', 'vinheta', 'vinhetas', 'chamada', 'chamadas', 'intervalo', 'intervalos', 'encerramento', 'plantao']);

  function getEffectiveTipo(v) {
    if (!v || typeof v !== 'object') return '';
    const direct = String(v.tipo || v.effectiveTipo || '').trim();
    if (direct) return direct;
    const showName = String(v.show_name || '').trim();
    if (!showName) return '';
    const st = (typeof window !== 'undefined' && window.TV90_LIBRARY_JSON && window.TV90_LIBRARY_JSON.showTypes) || null;
    if (!st || typeof st !== 'object') return '';
    if (st[showName]) return String(st[showName]).trim();
    const targetK = normKey(showName);
    for (const k of Object.keys(st)) {
      if (normKey(k) === targetK) return String(st[k] || '').trim();
    }
    return '';
  }

  function isEligibleForPeriod(v, refDate, opts) {
    if (!v || typeof v !== 'object' || !v.id) return false;
    const tp = normKey(getEffectiveTipo(v));
    const showK = normKey(v.show_name);
    if (tp && EXCLUDED_TIPOS.has(tp)) return false;
    if (showK && EXCLUDED_SHOWS.has(showK)) return false;
    if (opts && typeof opts.videoEligible === 'function') {
      return opts.videoEligible(v, 'AOVIVO', refDate);
    }
    if (typeof videoEligible === 'function') {
      return videoEligible(v, 'AOVIVO', refDate);
    }
    return true;
  }

  function getTipoLabel(raw) {
    const k = normKey(raw);
    if (!k) return '';
    const map = {
      desenho: 'Desenho',
      filme: 'Filme',
      show: 'Show',
      jornal: 'Jornal',
      serie: 'Série',
      novela: 'Novela',
      variedades: 'Variedades',
      esporte: 'Esporte',
      musical: 'Musical',
      musica: 'Música',
      documentario: 'Documentário',
      humor: 'Humor',
      infantil: 'Infantil',
      talkshow: 'Talk Show',
      auditorio: 'Auditório',
      educativo: 'Educativo',
      especial: 'Especial'
    };
    return map[k] || String(raw).trim();
  }

  function renderTypePill(tipo) {
    const label = getTipoLabel(tipo);
    if (!label) return '';
    const cls = normKey(tipo).replace(/[^a-z0-9]+/g, '-') || 'outro';
    return `<span class="guia-type-pill guia-type-${escapeHtml(cls)}">${escapeHtml(label)}</span>`;
  }

  function findEncerramentoVideo(ch, rng) {
    if (!ch || !Array.isArray(ch.videos)) return null;
    const pool = ch.videos.filter((v) => v && v.id && normKey(v.show_name) === 'encerramento'
      && !(window.TV90 && typeof TV90.isDeadVideo === 'function' && TV90.isDeadVideo(v)));
    if (!pool.length) return null;
    return pool[Math.floor(rng() * pool.length)];
  }

  // Sorteio determinístico por programa (round-robin equilibrado, máx. 2 seguidos do mesmo programa)
  function buildPeriodProgramOrder(pool, rng) {
    const groupsMap = new Map();
    for (const v of pool) {
      const rawShow = normKey(v.show_name);
      const key = rawShow || `vid:${v.id}`;
      if (!groupsMap.has(key)) groupsMap.set(key, { key, videos: [], totalDur: 0 });
      const g = groupsMap.get(key);
      g.videos.push(v);
      g.totalDur += getVideoDurationSec(v, DEFAULT_VIDEO_DURATION_SEC);
    }

    const groups = Array.from(groupsMap.values());
    for (const g of groups) {
      g.queue = seededShuffle(g.videos, rng);
      g.cursor = 0;
      g.avgDur = g.videos.length ? (g.totalDur / g.videos.length) : DEFAULT_VIDEO_DURATION_SEC;
      g.extraSlot = groups.length > 1 && (g.avgDur < 720 || g.videos.length >= 10);
    }

    const nextFromGroup = (g) => {
      if (g.cursor >= g.queue.length) {
        g.queue = seededShuffle(g.videos, rng);
        g.cursor = 0;
      }
      return g.queue[g.cursor++];
    };

    const result = [];
    const targetLen = Math.max(pool.length, groups.length * 4, 24);
    let lastKey = null;
    let runCount = 0;
    let rounds = 0;

    while (result.length < targetLen && rounds < 40) {
      rounds++;
      const roundItems = [];
      for (const g of seededShuffle(groups, rng)) {
        roundItems.push(g);
        if (g.extraSlot) roundItems.push(g);
      }

      const pending = roundItems.slice();
      while (pending.length && result.length < targetLen) {
        let pickIdx = 0;
        if (groups.length > 1 && runCount >= 2 && pending[0].key === lastKey) {
          const alt = pending.findIndex((g) => g.key !== lastKey);
          if (alt >= 0) pickIdx = alt;
        }
        const g = pending.splice(pickIdx, 1)[0];
        const video = nextFromGroup(g);
        result.push({ video, groupKey: g.key });
        if (g.key === lastKey) runCount++;
        else {
          lastKey = g.key;
          runCount = 1;
        }
      }
    }

    return result.map((entry) => entry.video);
  }

  // Constrói segmentos internos de um programa (considerando meioPrograma quando ligado na TV)
  function buildProgramSegments(video, rawDurSec, startSec, rng, meioEnabled, mpCfg, commPool) {
    const minProgSec = Math.max(60, (Number(mpCfg.duracaoMinimaProgramaMin) || 20) * 60);
    if (!meioEnabled || rawDurSec < minProgSec) {
      return {
        totalDurSec: rawDurSec,
        segments: [{
          type: 'program',
          startSec,
          endSec: startSec + rawDurSec,
          videoStartSec: 0,
          videoEndSec: rawDurSec
        }]
      };
    }

    const intMin = Math.max(60, (Number(mpCfg.intervaloMinutosMin) || 8) * 60);
    const intMax = Math.max(intMin, (Number(mpCfg.intervaloMinutosMax) || 12) * 60);
    const marginSec = Math.max(60, (Number(mpCfg.margemSegurancaMin) || 5) * 60);
    const minCom = Number(mpCfg.minComerciais) || 2;
    const maxCom = Number(mpCfg.maxComerciais) || 3;
    const maxBlock = Number(mpCfg.maxDuracaoBlocoSeg) || 150;

    const segments = [];
    let cursor = startSec;
    let vidPos = 0;

    while (vidPos < rawDurSec) {
      const remaining = rawDurSec - vidPos;
      if (remaining <= intMin + marginSec) {
        segments.push({
          type: 'program',
          startSec: cursor,
          endSec: cursor + remaining,
          videoStartSec: vidPos,
          videoEndSec: rawDurSec
        });
        cursor += remaining;
        vidPos = rawDurSec;
        break;
      }
      const slice = Math.min(
        remaining - marginSec,
        intMin + Math.floor(rng() * (intMax - intMin + 1))
      );
      segments.push({
        type: 'program',
        startSec: cursor,
        endSec: cursor + slice,
        videoStartSec: vidPos,
        videoEndSec: vidPos + slice
      });
      cursor += slice;
      vidPos += slice;

      const brkDur = pickBreakDurationSec(rng, commPool, minCom, maxCom, maxBlock);
      if (brkDur > 0) {
        segments.push({
          type: 'break',
          startSec: cursor,
          endSec: cursor + brkDur
        });
        cursor += brkDur;
      }
    }

    return { totalDurSec: cursor - startSec, segments };
  }

  // Cache leve por (dateKey|chIdx|meioEnabled|epAtivo)
  const _scheduleCache = new Map();

  function clearCache() {
    _scheduleCache.clear();
  }

  function buildChannelDaySchedule(chIdx, date, opts) {
    const chList = (opts && Array.isArray(opts.channels)) ? opts.channels : (typeof CHANNELS !== 'undefined' ? CHANNELS : []);
    const ch = chList[chIdx];
    const d = date instanceof Date ? new Date(date.getTime()) : new Date(date == null ? Date.now() : date);
    const dateKey = formatDateKey(d);
    if (!ch || !Array.isArray(ch.videos)) {
      return { dateKey, chIdx, channelName: ch ? ch.name : '', items: [] };
    }

    const cfg = getConfigObj(opts);
    const comCfg = (cfg && cfg.comerciais) || {};
    const epCfg = comCfg.entreProgramas || { ativo: true, chancePercent: 70, minComerciais: 2, maxComerciais: 3, maxDuracaoBlocoSeg: 160 };
    const mpCfg = comCfg.meioPrograma || { duracaoMinimaProgramaMin: 20, intervaloMinutosMin: 8, intervaloMinutosMax: 12, margemSegurancaMin: 5, minComerciais: 2, maxComerciais: 3, maxDuracaoBlocoSeg: 150 };
    const meioEnabled = getMeioEnabled(opts);
    const commPool = getCommercialPool(opts);

    const cacheKey = `${dateKey}|${chIdx}|${ch.name}|${meioEnabled ? 1 : 0}|${epCfg.ativo ? 1 : 0}|${opts ? 'custom' : 'live'}`;
    if (!opts && _scheduleCache.has(cacheKey)) {
      return _scheduleCache.get(cacheKey);
    }

    const items = [];
    const midHourMap = { MADRUGADA: 2, MANHA: 9, TARDE: 15, NOITE: 20 };

    // Verifica se há programação de MADRUGADA para decidir janela de Encerramento/FORA DO AR
    const madRef = new Date(d.getTime());
    madRef.setHours(2, 0, 0, 0);
    const hasMad = ch.videos.some((v) => isEligibleForPeriod(v, madRef, opts));

    for (const win of PERIOD_WINDOWS) {
      const refDate = new Date(d.getTime());
      refDate.setHours(midHourMap[win.code] || 12, 0, 0, 0);
      const rng = mulberry32(hashSeed(`${dateKey}|${ch.name}|${win.code}`));

      if (win.code === 'MADRUGADA' && !hasMad) {
        const enc = findEncerramentoVideo(ch, rng);
        let cur = win.startSec;
        if (enc) {
          const encDur = Math.min(FINAL_MADRUGADA_SEC, getVideoDurationSec(enc, DEFAULT_ENC_DURATION_SEC));
          items.push({
            period: win.code,
            startSec: cur,
            endSec: cur + encDur,
            durationSec: encDur,
            title: enc.title || 'Encerramento',
            showName: enc.show_name || 'Encerramento',
            tipo: enc.tipo || enc.effectiveTipo || '',
            videoId: enc.id,
            videoObj: enc,
            isOffAir: false,
            isEncerramento: true,
            segments: [{ type: 'program', startSec: cur, endSec: cur + encDur, videoStartSec: 0, videoEndSec: encDur }]
          });
          cur += encDur;
        }
        items.push({
          period: win.code,
          startSec: cur,
          endSec: win.endSec,
          durationSec: win.endSec - cur,
          title: 'FORA DO AR · Voltamos às 05:00',
          showName: 'FORA DO AR',
          tipo: '',
          videoId: null,
          videoObj: null,
          isOffAir: true,
          isEncerramento: false,
          segments: []
        });
        continue;
      }

      const pool = ch.videos.filter((v) => isEligibleForPeriod(v, refDate, opts));
      if (!pool.length) {
        items.push({
          period: win.code,
          startSec: win.startSec,
          endSec: win.endSec,
          durationSec: win.endSec - win.startSec,
          title: 'Sem programação neste turno',
          showName: 'FORA DO AR',
          tipo: '',
          videoId: null,
          videoObj: null,
          isOffAir: true,
          isEncerramento: false,
          segments: []
        });
        continue;
      }

      const shuffled = buildPeriodProgramOrder(pool, rng);
      const effectiveEnd = (win.code === 'MADRUGADA' && hasMad) ? FINAL_MADRUGADA_SEC : win.endSec;
      let cursor = win.startSec;
      let idx = 0;
      let safety = 0;

      while (cursor < effectiveEnd && safety < 200) {
        safety++;
        const video = shuffled[idx % shuffled.length];
        idx++;
        const rawDur = Math.max(60, getVideoDurationSec(video, DEFAULT_VIDEO_DURATION_SEC));
        const built = buildProgramSegments(video, rawDur, cursor, rng, meioEnabled, mpCfg, commPool);
        const itemEnd = Math.min(effectiveEnd, cursor + built.totalDurSec);

        items.push({
          period: win.code,
          startSec: cursor,
          endSec: itemEnd,
          durationSec: itemEnd - cursor,
          title: video.title || video.show_name || 'Programa',
          showName: video.show_name || '',
          tipo: getEffectiveTipo(video),
          videoId: video.id,
          videoObj: video,
          isOffAir: false,
          isEncerramento: false,
          segments: built.segments
        });

        cursor = itemEnd;

        // Intervalo entre programas (entra no cálculo do relógio, oculto da listagem visual do Guia)
        if (cursor < effectiveEnd && epCfg.ativo !== false) {
          const chance = Math.max(0, Math.min(100, Number(epCfg.chancePercent) || 0));
          if (rng() * 100 < chance) {
            const gap = pickBreakDurationSec(rng, commPool, epCfg.minComerciais || 1, epCfg.maxComerciais || 3, epCfg.maxDuracaoBlocoSeg || 160);
            cursor = Math.min(effectiveEnd, cursor + gap);
          }
        }
      }

      // Janela final da madrugada (04:30 - 05:00) quando há programação de madrugada
      if (win.code === 'MADRUGADA' && hasMad) {
        const enc = findEncerramentoVideo(ch, rng);
        let cur = FINAL_MADRUGADA_SEC;
        if (enc) {
          const encDur = Math.min(win.endSec - cur, getVideoDurationSec(enc, DEFAULT_ENC_DURATION_SEC));
          items.push({
            period: win.code,
            startSec: cur,
            endSec: cur + encDur,
            durationSec: encDur,
            title: enc.title || 'Encerramento',
            showName: enc.show_name || 'Encerramento',
            videoId: enc.id,
            videoObj: enc,
            isOffAir: false,
            isEncerramento: true,
            segments: [{ type: 'program', startSec: cur, endSec: cur + encDur, videoStartSec: 0, videoEndSec: encDur }]
          });
          cur += encDur;
        }
        if (cur < win.endSec) {
          items.push({
            period: win.code,
            startSec: cur,
            endSec: win.endSec,
            durationSec: win.endSec - cur,
            title: 'FORA DO AR · Voltamos às 05:00',
            showName: 'FORA DO AR',
            videoId: null,
            videoObj: null,
            isOffAir: true,
            isEncerramento: false,
            segments: []
          });
        }
      }
    }

    const result = {
      dateKey,
      chIdx,
      channelName: ch.name || '',
      channelNumber: ch.number,
      meioEnabled,
      items
    };

    if (!opts) {
      if (_scheduleCache.size > 40) _scheduleCache.clear();
      _scheduleCache.set(cacheKey, result);
    }
    return result;
  }

  function getNowPlaying(chIdx, nowMs, opts) {
    const now = new Date(nowMs == null ? Date.now() : nowMs);
    const secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const sched = buildChannelDaySchedule(chIdx, now, opts);
    if (!sched.items.length) return null;

    let item = sched.items.find((it) => secOfDay >= it.startSec && secOfDay < it.endSec);
    if (!item) {
      // Está dentro de um intervalo entre programas: encontra o item imediatamente anterior
      for (let i = sched.items.length - 1; i >= 0; i--) {
        if (sched.items[i].endSec <= secOfDay) {
          const next = sched.items[i + 1] || null;
          return {
            item: sched.items[i],
            nextItem: next,
            segment: null,
            isCommercialBreak: true,
            isOffAir: false,
            videoId: sched.items[i].videoId,
            videoObj: sched.items[i].videoObj,
            offsetSec: 0,
            remainingSec: next ? Math.max(0, next.startSec - secOfDay) : 0,
            progressPct: 100
          };
        }
      }
      return null;
    }

    const nextIdx = sched.items.indexOf(item) + 1;
    const nextItem = sched.items[nextIdx] || null;
    const elapsedInItem = Math.max(0, secOfDay - item.startSec);
    const totalDur = Math.max(1, item.endSec - item.startSec);
    const progressPct = Math.max(0, Math.min(100, (elapsedInItem / totalDur) * 100));

    if (item.isOffAir) {
      return {
        item,
        nextItem,
        segment: null,
        isCommercialBreak: false,
        isOffAir: true,
        videoId: null,
        videoObj: null,
        offsetSec: 0,
        remainingSec: Math.max(0, item.endSec - secOfDay),
        progressPct
      };
    }

    // Descobre se o segundo atual está num segmento de programa ou de intervalo comercial interno
    let seg = null;
    if (Array.isArray(item.segments)) {
      seg = item.segments.find((s) => secOfDay >= s.startSec && secOfDay < s.endSec) || null;
    }
    if (seg && seg.type === 'break') {
      return {
        item,
        nextItem,
        segment: seg,
        isCommercialBreak: true,
        isOffAir: false,
        videoId: item.videoId,
        videoObj: item.videoObj,
        offsetSec: 0,
        remainingSec: Math.max(0, seg.endSec - secOfDay),
        progressPct
      };
    }

    const offsetSec = seg
      ? Math.max(0, Math.floor(seg.videoStartSec + (secOfDay - seg.startSec)))
      : Math.max(0, Math.floor(elapsedInItem));

    return {
      item,
      nextItem,
      segment: seg,
      isCommercialBreak: false,
      isOffAir: false,
      videoId: item.videoId,
      videoObj: item.videoObj,
      offsetSec,
      remainingSec: Math.max(0, item.endSec - secOfDay),
      progressPct
    };
  }

  // ==================== MODAL DE GUIA DE PROGRAMAÇÃO ====================
  let _modalEl = null;
  let _guiaOpen = false;
  let _selectedChIdx = 0;
  let _refreshTimer = null;
  let _focusedRowIdx = -1;

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getNumberedChannelIndices() {
    if (typeof CHANNELS === 'undefined' || !Array.isArray(CHANNELS)) return [];
    const indices = [];
    for (let i = 0; i < CHANNELS.length; i++) {
      if (isNumberedRegularChannel(CHANNELS[i])) indices.push(i);
    }
    return indices;
  }

  function ensureModalDom() {
    if (_modalEl) return _modalEl;
    const el = document.createElement('div');
    el.id = 'guiaModalBackdrop';
    el.className = 'guia-backdrop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Guia de Programação');
    el.innerHTML = `
      <div class="guia-modal" role="document">
        <div class="guia-header">
          <div class="guia-title-wrap">
            <span class="guia-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/></svg>
            </span>
            <h2 class="guia-title">Guia de Programação</h2>
          </div>
          <div class="guia-header-right">
            <span class="guia-clock" id="guiaClock">--:--</span>
            <button type="button" class="guia-close-btn" id="guiaCloseBtn" aria-label="Fechar Guia">✕</button>
          </div>
        </div>
        <div class="guia-tabs" id="guiaTabs" role="tablist"></div>
        <div class="guia-body" id="guiaBody"></div>
        <div class="guia-footer">
          <span><kbd>◄</kbd><kbd>►</kbd> Trocar Canal · <kbd>▲</kbd><kbd>▼</kbd> Navegar Programação · <kbd>ENTER</kbd> Sintonizar · <kbd>ESC</kbd> Fechar Guia</span>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      if (e.target === el) closeGuiaModal();
    });
    el.querySelector('#guiaCloseBtn')?.addEventListener('click', () => closeGuiaModal());
    _modalEl = el;
    return el;
  }

  function tuneFromGuia(chIdx) {
    closeGuiaModal();
    if (typeof powered !== 'undefined' && !powered && typeof togglePower === 'function') {
      togglePower();
    }
    if (typeof currentMode !== 'undefined' && currentMode !== 'AOVIVO' && typeof setMode === 'function') {
      setMode('AOVIVO');
    }
    if (typeof changeChannel === 'function') {
      changeChannel(0, chIdx);
    }
    if (typeof window.syncTopNavActive === 'function') window.syncTopNavActive();
  }

  function renderGuia() {
    if (!_modalEl) return;
    const now = new Date();
    const secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const clockEl = _modalEl.querySelector('#guiaClock');
    if (clockEl) clockEl.textContent = formatClock(secOfDay);

    const indices = getNumberedChannelIndices();
    const tabsEl = _modalEl.querySelector('#guiaTabs');
    const bodyEl = _modalEl.querySelector('#guiaBody');
    if (!tabsEl || !bodyEl) return;

    if (!indices.length) {
      tabsEl.innerHTML = '';
      bodyEl.innerHTML = '<div class="guia-empty">Nenhum canal numerado disponível no Guia.</div>';
      return;
    }

    if (!indices.includes(_selectedChIdx)) {
      _selectedChIdx = indices[0];
    }

    const tunedIdx = (typeof currentChannel !== 'undefined' && (typeof powered === 'undefined' || powered)) ? currentChannel : -1;
    tabsEl.innerHTML = indices.map((idx) => {
      const ch = CHANNELS[idx];
      const active = idx === _selectedChIdx;
      const isTuned = idx === tunedIdx;
      const num = String(ch.number).padStart(2, '0');
      return `<button type="button" class="guia-tab${active ? ' active' : ''}${isTuned ? ' is-tuned' : ''}" role="tab" aria-selected="${active}" data-ch-idx="${idx}">${isTuned ? '<span class="guia-tab-live-dot" title="Sintonizado agora"></span>' : ''}<span class="guia-tab-num">${num}</span><span class="guia-tab-name">${escapeHtml(ch.name)}</span></button>`;
    }).join('');

    tabsEl.querySelectorAll('.guia-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        _selectedChIdx = Number(btn.dataset.chIdx);
        _focusedRowIdx = -1;
        renderGuia();
      });
    });

    const sched = buildChannelDaySchedule(_selectedChIdx, now);
    const nowInfo = getNowPlaying(_selectedChIdx, now.getTime());
    const upcoming = sched.items.filter((it) => it.endSec > secOfDay && (!nowInfo || it !== nowInfo.item));

    let nowHtml = '';
    if (nowInfo && nowInfo.item) {
      const it = nowInfo.item;
      const passedSec = Math.max(0, secOfDay - it.startSec);
      const remSec = Math.max(0, it.endSec - secOfDay);
      const pct = Math.round(nowInfo.progressPct || 0);
      const ytLink = it.videoId
        ? `<a class="guia-yt-link" href="https://www.youtube.com/watch?v=${encodeURIComponent(it.videoId)}" target="_blank" rel="noopener noreferrer">YouTube ↗</a>`
        : '';
      const subShow = (it.showName && it.showName !== it.title) ? it.showName : '';
      const pillHtml = renderTypePill(it.tipo);
      const screenState = it.isOffAir ? 'offair' : (nowInfo.isCommercialBreak ? 'break' : 'live');
      const screenLabel = it.isOffAir ? 'FORA DO AR' : (nowInfo.isCommercialBreak ? 'INTERVALO' : 'NO AR AGORA');
      const thumbStyle = (!it.isOffAir && it.videoId)
        ? ` style="background-image: linear-gradient(rgba(6, 10, 18, 0.38), rgba(6, 10, 18, 0.54)), url('https://i.ytimg.com/vi/${encodeURIComponent(it.videoId)}/mqdefault.jpg'); background-size: cover; background-position: center;"`
        : '';
      nowHtml = `
        <div class="guia-now-wrap">
          <div class="guia-now-card">
            <div class="guia-now-screen is-${screenState}"${thumbStyle}>
              <span class="guia-now-screen-pill">${screenLabel}</span>
            </div>
            <div class="guia-now-center">
              <div class="guia-now-title">${escapeHtml(it.title || it.showName)}</div>
              <div class="guia-now-sub-line">${subShow ? `<span class="guia-now-sub">${escapeHtml(subShow)}</span>` : ''}${pillHtml}</div>
              <div class="guia-progress-track"><div class="guia-progress-fill" style="width:${pct}%"></div></div>
              <div class="guia-now-meta">
                <span>Passaram ${formatDurationLabel(passedSec)} · Restam ${formatDurationLabel(remSec)} | ${formatClock(it.startSec)} – ${formatClock(it.endSec)}</span>
                ${ytLink}
              </div>
            </div>
            <button type="button" class="guia-tune-btn" id="guiaTuneBtn">▶ Sintonizar</button>
          </div>
        </div>
      `;
    }

    const periodLabels = { MADRUGADA: 'Madrugada', MANHA: 'Manhã', TARDE: 'Tarde', NOITE: 'Noite' };
    let lastPeriod = '';
    const listHtml = upcoming.length
      ? upcoming.map((it, i) => {
          const isKeyFocus = i === _focusedRowIdx;
          const ytLink = it.videoId
            ? `<a class="guia-row-yt" href="https://www.youtube.com/watch?v=${encodeURIComponent(it.videoId)}" target="_blank" rel="noopener noreferrer" title="Abrir fonte no YouTube">↗</a>`
            : '';
          const subShow = (it.showName && it.showName !== it.title) ? it.showName : '';
          const pillHtml = renderTypePill(it.tipo);
          let divider = '';
          if (it.period && it.period !== lastPeriod) {
            lastPeriod = it.period;
            divider = `<div class="guia-period-divider">${escapeHtml(periodLabels[it.period] || it.period)}</div>`;
          }
          return `${divider}
            <div class="guia-row${isKeyFocus ? ' key-focus' : ''}${it.isOffAir ? ' is-offair' : ''}" data-row-idx="${i}" tabindex="-1">
              <span class="guia-row-time">${formatClock(it.startSec)}</span>
              <span class="guia-row-dot-wrap" aria-hidden="true"><span class="guia-row-dot"></span></span>
              <div class="guia-row-info">
                <div class="guia-row-title">${escapeHtml(it.title || it.showName)}</div>
                ${subShow ? `<div class="guia-row-sub">${escapeHtml(subShow)}</div>` : ''}
              </div>
              <div class="guia-row-right">
                ${pillHtml}
                <span class="guia-row-dur">${formatDurationLabel(it.durationSec)}</span>
                ${ytLink}
              </div>
            </div>
          `;
        }).join('')
      : '<div class="guia-empty">Sem próximos programas neste dia.</div>';

    bodyEl.innerHTML = `${nowHtml}<div class="guia-list-wrap"><div class="guia-list-title">A seguir hoje</div><div class="guia-list guia-timeline">${listHtml}</div></div>`;

    bodyEl.querySelector('#guiaTuneBtn')?.addEventListener('click', () => tuneFromGuia(_selectedChIdx));
  }

  function handleGuiaKeydown(e) {
    if (!_guiaOpen) return;
    const k = e.key;
    const indices = getNumberedChannelIndices();
    if (!indices.length) return;

    if (k === 'Escape' || k === 'Backspace' || k === 'g' || k === 'G') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeGuiaModal();
      return;
    }
    if (k === 'ArrowRight') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const pos = indices.indexOf(_selectedChIdx);
      _selectedChIdx = indices[(pos + 1) % indices.length];
      _focusedRowIdx = -1;
      renderGuia();
      return;
    }
    if (k === 'ArrowLeft') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const pos = indices.indexOf(_selectedChIdx);
      _selectedChIdx = indices[(pos - 1 + indices.length) % indices.length];
      _focusedRowIdx = -1;
      renderGuia();
      return;
    }
    if (k === 'ArrowDown') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const rows = _modalEl ? _modalEl.querySelectorAll('.guia-row') : [];
      if (rows.length) {
        _focusedRowIdx = Math.min(rows.length - 1, _focusedRowIdx + 1);
        renderGuia();
        _modalEl.querySelector(`.guia-row[data-row-idx="${_focusedRowIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (k === 'ArrowUp') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const rows = _modalEl ? _modalEl.querySelectorAll('.guia-row') : [];
      if (rows.length) {
        _focusedRowIdx = Math.max(0, _focusedRowIdx - 1);
        renderGuia();
        _modalEl.querySelector(`.guia-row[data-row-idx="${_focusedRowIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (k === 'Enter') {
      e.preventDefault();
      e.stopImmediatePropagation();
      tuneFromGuia(_selectedChIdx);
    }
  }

  function handleRemoteCmd(cmd) {
    if (!_guiaOpen) return false;
    const indices = getNumberedChannelIndices();
    if (!indices.length) return false;
    if (cmd === 'back') {
      closeGuiaModal();
      return true;
    }
    if (cmd === 'ok') {
      tuneFromGuia(_selectedChIdx);
      return true;
    }
    if (cmd === 'right') {
      const pos = indices.indexOf(_selectedChIdx);
      _selectedChIdx = indices[(pos + 1) % indices.length];
      _focusedRowIdx = -1;
      renderGuia();
      return true;
    }
    if (cmd === 'left') {
      const pos = indices.indexOf(_selectedChIdx);
      _selectedChIdx = indices[(pos - 1 + indices.length) % indices.length];
      _focusedRowIdx = -1;
      renderGuia();
      return true;
    }
    if (cmd === 'down') {
      const rows = _modalEl ? _modalEl.querySelectorAll('.guia-row') : [];
      if (rows.length) {
        _focusedRowIdx = Math.min(rows.length - 1, _focusedRowIdx + 1);
        renderGuia();
        _modalEl.querySelector(`.guia-row[data-row-idx="${_focusedRowIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
      return true;
    }
    if (cmd === 'up') {
      const rows = _modalEl ? _modalEl.querySelectorAll('.guia-row') : [];
      if (rows.length) {
        _focusedRowIdx = Math.max(0, _focusedRowIdx - 1);
        renderGuia();
        _modalEl.querySelector(`.guia-row[data-row-idx="${_focusedRowIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
      return true;
    }
    return false;
  }

  function openGuiaModal() {
    ensureModalDom();
    const indices = getNumberedChannelIndices();
    if (typeof currentChannel !== 'undefined' && indices.includes(currentChannel)) {
      _selectedChIdx = currentChannel;
    } else if (indices.length) {
      _selectedChIdx = indices[0];
    }
    _focusedRowIdx = -1;
    _guiaOpen = true;
    _modalEl.classList.add('open');
    renderGuia();
    document.addEventListener('keydown', handleGuiaKeydown, true);
    if (_refreshTimer) clearInterval(_refreshTimer);
    _refreshTimer = setInterval(() => {
      if (_guiaOpen) renderGuia();
    }, 30000);
  }

  function closeGuiaModal() {
    if (!_guiaOpen) return;
    _guiaOpen = false;
    if (_modalEl) _modalEl.classList.remove('open');
    document.removeEventListener('keydown', handleGuiaKeydown, true);
    if (_refreshTimer) {
      clearInterval(_refreshTimer);
      _refreshTimer = null;
    }
  }

  function toggleGuiaModal() {
    if (_guiaOpen) closeGuiaModal();
    else openGuiaModal();
  }

  function isGuiaOpen() {
    return _guiaOpen;
  }

  TV90.guia = {
    hashSeed,
    mulberry32,
    seededShuffle,
    formatDateKey,
    formatClock,
    buildChannelDaySchedule,
    getNowPlaying,
    clearCache,
    openGuiaModal,
    closeGuiaModal,
    toggleGuiaModal,
    isGuiaOpen,
    handleRemoteCmd,
    refresh: () => {
      clearCache();
      if (_guiaOpen) renderGuia();
    }
  };
})();
