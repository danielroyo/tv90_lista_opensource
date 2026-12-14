const PLANTAO_KEY = 'canal90_plantao_shown';
let plantaoState = null;
let _activePlantaoId = null;
var _plantaoVolta = null;
const PLANTAO_FIM_S = 43;
var _plantaoIniciou = 0,
  _plantaoFimT = null;

function pickPlantaoVideo(ch) {
  if (!ch || !Array.isArray(ch.videos)) return null;
  const pool = ch.videos.filter((v) => {
    if (!v || !v.id) return false;
    if (window.TV90 && typeof window.TV90.isDeadVideo === 'function' && window.TV90.isDeadVideo(v)) return false;
    return typeof normShowKey === 'function'
      ? normShowKey(v.show_name) === 'plantao'
      : String(v.show_name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'plantao';
  });
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

function plantaoEncerrar() {
  clearTimeout(_plantaoFimT);
  _plantaoFimT = null;
  if (!powered || !_plantaoVolta || !plantaoNaTela() || proactiveEndTriggered) return;
  proactiveEndTriggered = true;
  console.log('[Canal 90] Plantão chegou aos ' + PLANTAO_FIM_S + 's: voltando ao programa');
  goToNextVideoInChannel();
}

function plantaoNaTela() {
  return !!(_activePlantaoId && ytIdNaTela() === _activePlantaoId);
}

function isPlantaoShown() {
  try {
    return localStorage.getItem(PLANTAO_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function markPlantaoShown() {
  try {
    localStorage.setItem(PLANTAO_KEY, '1');
  } catch (e) {}
}

let plantaoBlockControls = false;

function isPlantaoBlocking() {
  return plantaoBlockControls;
}

function triggerLivePlantao() {
  if (isPlantaoShown()) return;
  const ch = CHANNELS[currentChannel];
  if (!ch) return;
  if (currentMode === 'KIDS') return;
  if (plantaoState !== null) return;
  const plantaoVideo = pickPlantaoVideo(ch);
  if (!plantaoVideo || !plantaoVideo.id) return;
  _activePlantaoId = plantaoVideo.id;
  const playerEl = document.getElementById('player');
  if (!playerEl) return;

  plantaoBlockControls = true;
  console.log('[Canal 90] 🚨 PLANTÃO (' + ch.name + ')! (sorteio ao vivo, corte direto)');

  try {
    const st0 = channelState[currentChannel];
    const pos = (videoStartedPlaying && lastReportedCurrentTime >= 0) ? lastReportedCurrentTime : currentVideoTimeOf(currentChannel);
    _plantaoVolta = (st0 && st0.videoIndex >= 0 && !st0.isCorujaoVideo) ? {
      ch: currentChannel,
      vIdx: st0.videoIndex,
      pos: Math.max(0, pos)
    } : null;
  } catch (e) {
    _plantaoVolta = null;
  }

  proactiveEndTriggered = false;
  currentVideoDuration = 0;
  videoStartedAtMs = 0;
  clearEndOfVideoTimer();
  showStatic(false);
  stopStaticSound();
  pendingStaticEnd = null;
  showNoSignal(false);

  const reusar = videoStartedPlaying && ytPodeReusar();
  if (!reusar) {
    try {
      preKill();
    } catch (e) {}
    while (playerEl.firstChild) playerEl.removeChild(playerEl.firstChild);
  }

  videoStartedPlaying = false;
  ytSawPlaying = false;
  lastReportedCurrentTime = -1;
  currentTimeAdvanceCount = 0;
  iframeCreatedAtMs = Date.now();
  _ytLastState = -9;
  plantaoState = 'pending';
  _plantaoIniciou = 0;
  clearTimeout(_plantaoFimT);
  _plantaoFimT = null;
  [1500, 3000].forEach((ms) => setTimeout(() => {
    if (powered && plantaoNaTela()) sendYTCommand('getDuration');
  }, ms));

  setTimeout(() => {
    if (plantaoState === 'pending') {
      console.warn('[Canal 90] Plantão não confirmou playback em 30s — voltando ao programa');
      plantaoState = null;
      plantaoBlockControls = false;
      if (powered && plantaoNaTela()) goToNextVideoInChannel();
    }
  }, 30000);

  const aoCarregar = () => {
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
  if (reusar) {
    ytTrocaNoPlayer(_activePlantaoId, 0);
    aoCarregar();
  } else {
    const iframe = document.createElement('iframe');
    iframe.id = 'ytplayer';
    ytSetSrc(iframe, buildYouTubeUrl(_activePlantaoId, 0));
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    playerEl.appendChild(iframe);
    iframe.addEventListener('load', aoCarregar, {
      once: true
    });
  }

  startYtHandshakeRetry();
  updateVideoTitle();

  setTimeout(() => {
    plantaoBlockControls = false;
  }, 15000);
}

// Pause heavy visual animations when page is hidden (Smart TV / tab background)
(function setupVisibilityEffectsPause() {
  function syncHidden() {
    document.documentElement.classList.toggle('tv90-hidden', !!document.hidden);
  }
  document.addEventListener('visibilitychange', syncHidden);
  syncHidden();
})();
