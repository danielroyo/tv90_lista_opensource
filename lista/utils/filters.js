import { $, normStr } from './dom.js';

const REDOS_PATTERNS = [
  /(\+|\*|\{\d+,?\d*\})\s*\)\s*(\+|\*|\{\d+,?\d*\})/,
  /\(\s*[^)]*\|[^)]*\)\s*(\+|\*|\{\d+,?\d*\})/,
  /\([^)]*(?:\+|\*|\{\d+,?\d*\})[^)]*\)\s*(?:\+|\*|\{\d+,?\d*\})/,
  /(?:\.\*|\.\+).*?(?:\.\*|\.\+).*?(?:\.\*|\.\+)/
];

export function isUnsafeRegex(pattern) {
  const s = String(pattern || '');
  if (s.length > 200) return true;
  if (REDOS_PATTERNS.some(rx => rx.test(s))) return true;
  const braces = s.match(/\{\d+(?:,\d*)?\}/g);
  if (braces) {
    for (const b of braces) {
      const nums = b.slice(1, -1).split(',').filter(Boolean).map(Number);
      if (nums.some(n => n > 50)) return true;
    }
  }
  const stack = [];
  let inClass = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '[') { inClass = true; continue; }
    if (ch === ']' && inClass) { inClass = false; continue; }
    if (inClass) continue;
    if (ch === '(') {
      stack.push({ hasQuant: false, hasAlt: false });
    } else if (ch === '|') {
      if (stack.length) stack[stack.length - 1].hasAlt = true;
    } else if (ch === '+' || ch === '*' || ch === '{') {
      if (stack.length) stack[stack.length - 1].hasQuant = true;
    } else if (ch === ')' && stack.length) {
      const grp = stack.pop();
      let j = i + 1;
      while (j < s.length && /\s/.test(s[j])) j++;
      const next = s[j];
      const hasOuterQuant = next === '+' || next === '*' || next === '{';
      if (hasOuterQuant && (grp.hasQuant || grp.hasAlt)) return true;
      if (stack.length && (grp.hasQuant || hasOuterQuant)) {
        stack[stack.length - 1].hasQuant = true;
      }
    }
  }
  return false;
}

function normalizeRegexPattern(raw) {
  return String(raw || '').replace(/\\[DSWB]|[^\\]+|\\/g, (tok) => {
    if (tok === '\\D' || tok === '\\S' || tok === '\\W' || tok === '\\B') return tok;
    return normStr(tok);
  });
}

export function compileSearch(query, isRegex) {
  const raw = String(query || '').trim();
  if (!raw) return { match: () => true, matchNorm: () => true, error: null };

  if (isRegex) {
    const normalizedPattern = normalizeRegexPattern(raw);
    if (isUnsafeRegex(normalizedPattern)) {
      return {
        match: () => false,
        matchNorm: () => false,
        error: 'Regex muito complexo (risco de travamento)'
      };
    }
    try {
      const rx = new RegExp(normalizedPattern, 'i');
      return {
        match: (hay) => rx.test(normStr(hay)),
        matchNorm: (hayNorm) => rx.test(hayNorm),
        error: null
      };
    } catch (err) {
      return {
        match: () => false,
        matchNorm: () => false,
        error: err.message || 'Regex inválido'
      };
    }
  }

  const pos = [];
  const neg = [];
  const tokens = raw.match(/-?"[^"]+"|\S+/g) || [];
  for (let tok of tokens) {
    const isNeg = tok.startsWith('-') && tok.length > 1;
    if (isNeg) tok = tok.slice(1);
    if (tok.startsWith('"') && tok.endsWith('"') && tok.length >= 2) tok = tok.slice(1, -1);
    const clean = normStr(tok);
    if (!clean) continue;
    if (isNeg) neg.push(clean);
    else pos.push(clean);
  }

  const testNorm = (hayNorm) => pos.every(t => hayNorm.includes(t)) && neg.every(t => !hayNorm.includes(t));
  return {
    match: (hay) => testNorm(normStr(hay)),
    matchNorm: testNorm,
    error: null
  };
}

export function matchPillFilter(entries, testFn) {
  if (!entries || !entries.length) return true;
  const pos = entries.filter(e => !e.neg);
  const neg = entries.filter(e => e.neg);
  if (pos.length && !pos.some(e => testFn(e.val))) return false;
  if (neg.length && neg.some(e => testFn(e.val))) return false;
  return true;
}

export function durationMatches(sec, spec) {
  const [minStr, maxStr] = String(spec || '').split(':');
  const minSec = minStr !== '' && minStr !== undefined ? Number(minStr) * 60 : 0;
  const maxSec = maxStr !== '' && maxStr !== undefined ? Number(maxStr) * 60 : Infinity;
  const s = Number(sec) || 0;
  return s >= minSec && s <= maxSec;
}

export function formatDurLabel(spec) {
  const [minStr, maxStr] = String(spec || '').split(':');
  if (minStr && maxStr) return `${minStr}–${maxStr} min`;
  if (minStr) return `≥ ${minStr} min`;
  if (maxStr) return `≤ ${maxStr} min`;
  return spec;
}

export function dayMatches(videoDia, filterDia) {
  const d = String(videoDia || 'TODOS').toUpperCase();
  if (filterDia === 'TODOS' || filterDia === 'SEMANA' || filterDia === 'SEG_A_SEX' || filterDia === 'SEG_A_SAB') {
    return d === filterDia;
  }
  if (filterDia === 'SAB|DOM') return d === 'SAB|DOM' || d === 'DOM|SAB';
  if (d === 'TODOS') return true;
  if ((d === 'SEMANA' || d === 'SEG_A_SEX') && ['SEG', 'TER', 'QUA', 'QUI', 'SEX'].includes(filterDia)) return true;
  if (d === 'SEG_A_SAB' && ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].includes(filterDia)) return true;
  return d.split(/[|,]/).map(s => s.trim()).includes(filterDia);
}

export function flagMatches(item, flag) {
  if (flag === 'kids') return !!item.kids;
  if (flag === 'musica') return !!item.musica;
  if (flag === 'no-kids') return !item.kids;
  if (flag === 'no-musica') return !item.musica;
  return true;
}

export function setSearchErrorUI(inputEl, error) {
  const wrap = inputEl ? inputEl.closest('.search-wrap-rx') : null;
  if (!wrap) return;
  wrap.classList.toggle('search-invalid', !!error);
  inputEl.title = error ? `Regex inválido: ${error}` : '';
}

export function bindDurationPopover({ btnId, popId, minId, maxId, applyId, onApply }) {
  const btn = $(btnId);
  const pop = $(popId);
  const minInp = $(minId);
  const maxInp = $(maxId);
  const applyBtn = $(applyId);
  if (!btn || !pop || btn.dataset.durBound) return;
  btn.dataset.durBound = '1';

  const onDocClick = () => close();
  const close = () => {
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onDocClick);
  };
  pop._closePopover = close;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = pop.hidden;
    document.querySelectorAll('.dur-popover').forEach((p) => {
      if (p !== pop && !p.hidden) {
        if (p._closePopover) p._closePopover();
        else p.hidden = true;
      }
    });
    if (opening) {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      setTimeout(() => document.addEventListener('click', onDocClick), 0);
      minInp.focus();
    } else {
      close();
    }
  });

  pop.addEventListener('click', (e) => e.stopPropagation());

  const apply = () => {
    const a = minInp.value.trim();
    const b = maxInp.value.trim();
    if (!a && !b) {
      close();
      return;
    }
    const minN = a !== '' ? Math.max(0, Number(a)) : '';
    const maxN = b !== '' ? Math.max(0, Number(b)) : '';
    if ((minN !== '' && Number.isNaN(minN)) || (maxN !== '' && Number.isNaN(maxN))) return;
    if (minN !== '' && maxN !== '' && minN > maxN) {
      onApply(`${maxN}:${minN}`);
    } else {
      onApply(`${minN}:${maxN}`);
    }
    minInp.value = '';
    maxInp.value = '';
    close();
  };

  pop.querySelectorAll('.dur-pop-presets button').forEach((b) => {
    b.addEventListener('click', () => {
      minInp.value = b.dataset.dmin || '';
      maxInp.value = b.dataset.dmax || '';
      apply();
    });
  });

  applyBtn.addEventListener('click', apply);
  [minInp, maxInp].forEach((inp) => inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      apply();
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }));
}
