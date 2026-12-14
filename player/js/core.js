// ===== TV90 PLAYER CORE — Namespace, TimerRegistry & Dead Links =====
window.TV90 = window.TV90 || {};
window.TV90.timers = (function createTimerRegistry() {
  const timeouts = new Set();
  const intervals = new Set();
  return {
    setTimeout(fn, ms) {
      const id = window.setTimeout(() => { timeouts.delete(id); fn(); }, ms);
      timeouts.add(id);
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
      window.clearTimeout(id);
    },
    setInterval(fn, ms) {
      const id = window.setInterval(fn, ms);
      intervals.add(id);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
      window.clearInterval(id);
    },
    clearAll() {
      timeouts.forEach(id => window.clearTimeout(id));
      intervals.forEach(id => window.clearInterval(id));
      timeouts.clear();
      intervals.clear();
    }
  };
})();
window.TV90.deadIds = new Set();
window.TV90.isDeadVideo = function(videoOrId) {
  const id = typeof videoOrId === 'string' ? videoOrId : (videoOrId && videoOrId.id);
  return !!(id && window.TV90.deadIds.has(String(id)));
};
(function loadDeadLinksAtBoot() {
  if (location.protocol === 'file:') return;
  try {
    fetch('/api/lista/dead-check', { headers: { Accept: 'application/json' } })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data || !Array.isArray(data.items)) return;
        for (const it of data.items) {
          if (it && it.id && it.confirmed !== false) window.TV90.deadIds.add(String(it.id));
        }
      })
      .catch(() => {});
  } catch (e) {}
})();

   (function() {
  try {
    const q = new URLSearchParams(location.search);
    const set = (param, cssVar, min, max) => {
      const v = parseFloat(q.get(param));
      if (!isNaN(v) && v >= min && v <= max) {
        document.documentElement.style.setProperty(cssVar, v + '%');
      }
    };
    set('ytzoom', '--yt-zoom', 100, 200);
    set('ytshift', '--yt-shift', -50, 0);
    set('ytwidth', '--yt-width', 100, 600);
  } catch (e) {}
})();

(function() {
  const SAFETY_GAP_PX = 14;

  function getViewportHeight() {
    const innerH = window.innerHeight || 600;
    if (window.visualViewport && window.visualViewport.height) {
      return Math.min(innerH, window.visualViewport.height);
    }
    return innerH;
  }

  function updateTvMaxHeight() {
    const hint = document.getElementById('hint') || document.querySelector('.hint');
    if (!hint) return;
    const vh = getViewportHeight();
    const menuH = hint.offsetHeight;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const iosExtra = isIOS ? 30 : 0;
    const hintStyle = window.getComputedStyle(hint);
    const menuIsFixed = hintStyle.position === 'fixed' && !document.body.classList.contains('fs-mode');

    if (menuIsFixed) {
      const menuBottom = parseFloat(hintStyle.bottom) || 12;
      const reserve = Math.ceil(menuBottom + menuH + 10);
      document.body.style.paddingBottom = reserve + 'px';
      const available = vh - reserve - SAFETY_GAP_PX * 2 - iosExtra;
      document.documentElement.style.setProperty('--tv-max-h', Math.max(240, available) + 'px');
    } else {
      document.body.style.paddingBottom = '';
      const available = vh - menuH - SAFETY_GAP_PX * 2 - iosExtra;
      document.documentElement.style.setProperty('--tv-max-h', Math.max(240, available) + 'px');
    }
  }

  function init() {
    updateTvMaxHeight();
    if (window.ResizeObserver) {
      const hint = document.getElementById('hint') || document.querySelector('.hint');
      if (hint) {
        const ro = new ResizeObserver(() => updateTvMaxHeight());
        ro.observe(hint);
      }
    }
    if (window.MutationObserver) {
      new MutationObserver(() => updateTvMaxHeight())
        .observe(document.body, {
          attributes: true,
          attributeFilter: ['class']
        });
    }
    window.addEventListener('resize', updateTvMaxHeight);
    window.addEventListener('orientationchange', () => {
      setTimeout(updateTvMaxHeight, 50);
      setTimeout(updateTvMaxHeight, 250);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateTvMaxHeight);
    }
    let recalcCount = 0;
    const recalcInterval = setInterval(() => {
      updateTvMaxHeight();
      if (++recalcCount > 10) clearInterval(recalcInterval);
    }, 300);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();


let currentMode = 'PADRAO';

function isPoolMode(m) {
  m = m || currentMode;
  return m === 'KIDS' || m === 'MUSICA';
}

function poolMatch(v, m) {
  m = m || currentMode;
  return m === 'MUSICA' ? v.musica === true : v.kids === true;
}

const DAY_CODES = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

function currentDayCode(at) {
  const date = at instanceof Date ? at : new Date(at == null ? Date.now() : at);
  return DAY_CODES[date.getDay()];
}
