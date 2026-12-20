export const $ = (id) => document.getElementById(id);

export const ptCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

export const TIPO_LABELS = {
  desenho: 'Desenho',
  serie: 'Série',
  filme: 'Filme',
  novela: 'Novela',
  jornal: 'Jornal',
  variedades: 'Variedades',
  musical: 'Musical',
  esporte: 'Esporte',
  comercial: 'Comercial',
  vinheta: 'Vinheta'
};

export const DIA_OPTIONS = [
  'TODOS', 'SEMANA', 'SEG_A_SEX', 'SEG_A_SAB', 'SAB|DOM',
  'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'
];

export const TIPO_OPTIONS = [
  ['', '—'],
  ['desenho', 'Desenho'],
  ['serie', 'Série'],
  ['filme', 'Filme'],
  ['novela', 'Novela'],
  ['jornal', 'Jornal'],
  ['variedades', 'Variedades'],
  ['musical', 'Musical'],
  ['esporte', 'Esporte'],
  ['comercial', 'Comercial'],
  ['vinheta', 'Vinheta']
];

export function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

export function normStr(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function canalClass(canal) {
  const c = String(canal || '').toLowerCase();
  if (c === 'globo') return 'ch-globo';
  if (c === 'sbt') return 'ch-sbt';
  if (c === 'cultura') return 'ch-cultura';
  if (c === 'record') return 'ch-record';
  if (c === 'manchete') return 'ch-manchete';
  if (c === 'band') return 'ch-band';
  if (c === 'mtv') return 'ch-mtv';
  if (c === 'comercial') return 'ch-comercial';
  return 'ch-default';
}

export function horarioClass(h) {
  const v = String(h || '').toUpperCase();
  if (v === 'MANHA') return 'hr-manha';
  if (v === 'TARDE') return 'hr-tarde';
  if (v === 'NOITE') return 'hr-noite';
  if (v === 'MADRUGADA') return 'hr-madrugada';
  return 'ch-default';
}

export function horarioShort(h) {
  const v = String(h || '').toUpperCase();
  if (v === 'MANHA') return 'M';
  if (v === 'TARDE') return 'T';
  if (v === 'NOITE') return 'N';
  if (v === 'MADRUGADA') return 'Md';
  return v;
}

export function diaClass(d) {
  const v = String(d || '').toUpperCase();
  if (v === 'TODOS') return 'dia-todos';
  if (v === 'SEMANA' || v === 'SEG_A_SEX' || v === 'SEG_A_SAB') return 'dia-semana';
  if (v === 'SAB' || v === 'DOM' || v === 'SAB|DOM') return 'dia-fds';
  return 'dia-unico';
}

export function flagPillClass(f) {
  if (f === 'kids') return 'badge-kids';
  if (f === 'musica') return 'badge-mus';
  return 'ch-default';
}

export function ytChannelUrl(channel, channelId) {
  const cid = String(channelId || '').trim();
  if (cid) return `https://www.youtube.com/channel/${encodeURIComponent(cid)}`;
  const ch = String(channel || '').trim();
  if (ch) return `https://www.youtube.com/results?search_query=${encodeURIComponent(ch)}`;
  return '';
}

export function parseDurationInput(str) {
  const s = String(str || '').trim();
  if (!s) return { duration: 0, duration_string: '' };
  if (/^\d+$/.test(s)) {
    const sec = Number(s) || 0;
    const m = Math.floor(sec / 60);
    const r = sec % 60;
    return { duration: sec, duration_string: sec ? `${m}:${String(r).padStart(2, '0')}` : '' };
  }
  const parts = s.split(':').map(n => Number(n));
  if (parts.some(n => Number.isNaN(n) || n < 0)) return { duration: 0, duration_string: '' };
  let sec = 0;
  if (parts.length === 2) sec = parts[0] * 60 + parts[1];
  else if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
  return { duration: sec, duration_string: sec ? s : '' };
}

export function videoDupKeyClient(id, canal, dia, horarios) {
  const hrs = Array.isArray(horarios) && horarios.length
    ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
    : 'MANHA,NOITE,TARDE';
  return `${String(id || '').trim()}|${String(canal || 'UNKNOWN').trim().toUpperCase()}|${String(dia || 'TODOS').trim().toUpperCase()}|${hrs}`;
}

export function debounce(fn, waitMs = 130) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };
}

// ---- Autocomplete flutuante compartilhado
let acTarget = null;
let acItems = [];
let acIdx = -1;
let acOnPick = null;
let acInitialized = false;

export function hideAc() {
  const menu = $('acMenu');
  if (menu) {
    menu.hidden = true;
    menu.innerHTML = '';
  }
  acTarget = null;
  acItems = [];
  acIdx = -1;
  acOnPick = null;
}

function updateAcActive() {
  const menu = $('acMenu');
  if (!menu) return;
  menu.querySelectorAll('.ac-item').forEach((el, i) => {
    el.classList.toggle('active', i === acIdx);
    if (i === acIdx) el.scrollIntoView({ block: 'nearest' });
  });
}

function renderAc(inputEl, options, onPick) {
  const menu = $('acMenu');
  if (!menu) return;
  const q = normStr(inputEl.value.trim());
  const matches = options.filter(o => !q || normStr(o).includes(q)).slice(0, 40);
  if (!matches.length) {
    hideAc();
    return;
  }

  acTarget = inputEl;
  acItems = matches;
  acIdx = -1;
  acOnPick = onPick;

  menu.innerHTML = matches.map((val, i) => `<div class="ac-item" data-i="${i}">${esc(val)}</div>`).join('');
  const rect = inputEl.getBoundingClientRect();
  menu.style.minWidth = `${Math.max(rect.width, 180)}px`;
  menu.style.left = `${Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 8)}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  menu.hidden = false;
}

export function initAutocomplete() {
  if (acInitialized) return;
  acInitialized = true;
  const menu = $('acMenu');
  if (!menu) return;

  menu.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    e.preventDefault();
    const val = acItems[Number(item.dataset.i)];
    const cb = acOnPick;
    hideAc();
    if (cb && val !== undefined) cb(val);
  });

  document.addEventListener('mousedown', (e) => {
    if (acTarget && e.target !== acTarget && !e.target.closest('#acMenu')) hideAc();
  });

  document.addEventListener('scroll', (e) => {
    if (acTarget && e.target !== menu) hideAc();
  }, true);
}

export function attachAutocomplete(inputEl, getOptions, onPick) {
  if (!inputEl || inputEl.dataset.acBound) return;
  inputEl.dataset.acBound = '1';
  const show = () => renderAc(inputEl, getOptions(), onPick);
  inputEl.addEventListener('focus', show);
  inputEl.addEventListener('input', show);
  inputEl.addEventListener('keydown', (e) => {
    if (acTarget !== inputEl) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      acIdx = (acIdx + 1) % acItems.length;
      updateAcActive();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      acIdx = (acIdx - 1 + acItems.length) % acItems.length;
      updateAcActive();
    } else if (e.key === 'Enter' && acIdx >= 0) {
      e.preventDefault();
      const val = acItems[acIdx];
      hideAc();
      if (onPick && val !== undefined) onPick(val);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      hideAc();
    }
  });
}

export function safeHttpUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '#';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch (e) {}
  return '#';
}
