'use strict';

const state = {
  items: [],
  channels: [],
  showTypes: {},
  programas: [],
  ytChannels: [],
  filtered: [],
  selected: new Set(),
  filters: {
    search: '',
    searchRegex: false,
    durations: [],
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    tipos: [],
    programas: [],
    ytChannels: [],
    sources: [],
    deadOnly: false,
  },
  deadIds: new Set(),
  deadReasons: {},
  sort: { key: 'canal', dir: 'asc' },
  page: 1,
  pageSize: 100,
  editKeys: [],
  deleteKeys: [],
  probedEntries: [],
  previewRevHandlers: null,
};

let customConfirmFn = null;
let customSecondaryFn = null;

const $ = (id) => document.getElementById(id);
const ptCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function normStr(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function canalClass(canal) {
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

function horarioClass(h) {
  const v = String(h || '').toUpperCase();
  if (v === 'MANHA') return 'hr-manha';
  if (v === 'TARDE') return 'hr-tarde';
  if (v === 'NOITE') return 'hr-noite';
  if (v === 'MADRUGADA') return 'hr-madrugada';
  return 'hr-default';
}

function horarioShort(h) {
  const v = String(h || '').toUpperCase();
  if (v === 'MANHA') return 'M';
  if (v === 'TARDE') return 'T';
  if (v === 'NOITE') return 'N';
  if (v === 'MADRUGADA') return 'Md';
  return v;
}

const TIPO_LABELS = {
  desenho: 'Desenho', serie: 'Série', filme: 'Filme', novela: 'Novela',
  jornal: 'Jornal', variedades: 'Variedades', musical: 'Musical',
  esporte: 'Esporte', comercial: 'Comercial', vinheta: 'Vinheta'
};

function diaClass(d) {
  const v = String(d || '').toUpperCase();
  if (v === 'TODOS') return 'dia-todos';
  if (v === 'SEMANA' || v === 'SEG_A_SEX' || v === 'SEG_A_SAB') return 'dia-semana';
  if (v === 'SAB' || v === 'DOM' || v === 'SAB|DOM') return 'dia-fds';
  return 'dia-unico';
}

function flagPillClass(f) {
  if (f === 'kids') return 'badge-kids';
  if (f === 'musica') return 'badge-mus';
  return 'ch-default';
}

function ytChannelUrl(channel, channelId) {
  const cid = String(channelId || '').trim();
  if (cid) return `https://www.youtube.com/channel/${encodeURIComponent(cid)}`;
  const ch = String(channel || '').trim();
  if (ch) return `https://www.youtube.com/results?search_query=${encodeURIComponent(ch)}`;
  return '';
}

function parseDurationInput(str) {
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

// Custom compact autocomplete anchored directly below the active input
let acTarget = null;
let acItems = [];
let acIdx = -1;
let acOnPick = null;

function hideAc() {
  const menu = $('acMenu');
  if (menu) { menu.hidden = true; menu.innerHTML = ''; }
  acTarget = null;
  acItems = [];
  acIdx = -1;
  acOnPick = null;
}

function renderAc(inputEl, options, onPick) {
  const menu = $('acMenu');
  const q = normStr(inputEl.value.trim());
  const matches = options.filter(o => !q || normStr(o).includes(q)).slice(0, 40);
  if (!matches.length) { hideAc(); return; }

  acTarget = inputEl;
  acItems = matches;
  acIdx = -1;
  acOnPick = onPick;

  const rect = inputEl.getBoundingClientRect();
  menu.style.left = rect.left + 'px';
  menu.style.width = Math.max(rect.width, 180) + 'px';
  const spaceBelow = window.innerHeight - rect.bottom - 10;
  if (spaceBelow < 160 && rect.top > 200) {
    menu.style.top = 'auto';
    menu.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
  } else {
    menu.style.bottom = 'auto';
    menu.style.top = (rect.bottom + 4) + 'px';
  }
  menu.innerHTML = matches.map((m, i) => `<div class="ac-item" data-i="${i}">${esc(m)}</div>`).join('');
  menu.hidden = false;
}

function attachAutocomplete(inputEl, getOptionsFn, onPickFn) {
  if (!inputEl || inputEl.dataset.acBound) return;
  inputEl.dataset.acBound = '1';
  const show = () => renderAc(inputEl, getOptionsFn(), onPickFn);
  inputEl.addEventListener('focus', show);
  inputEl.addEventListener('input', show);
  inputEl.addEventListener('keydown', (e) => {
    const menu = $('acMenu');
    if (menu.hidden || acTarget !== inputEl) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      acIdx = Math.min(acItems.length - 1, acIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      acIdx = Math.max(0, acIdx - 1);
    } else if (e.key === 'Enter' && acIdx >= 0) {
      e.preventDefault();
      const val = acItems[acIdx];
      hideAc();
      onPickFn(val);
      return;
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      hideAc();
      return;
    } else {
      return;
    }
    menu.querySelectorAll('.ac-item').forEach((el, i) => el.classList.toggle('active', i === acIdx));
    const activeEl = menu.querySelector('.ac-item.active');
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  });
}

async function fetchCatalog() {
  const r = await fetch('/api/lista', { cache: 'no-store' });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j || !Array.isArray(j.items)) {
    const msg = (j && j.erro) || `Erro HTTP ${r.status}`;
    if (!state.items.length) {
      $('statsText').textContent = 'Erro ao carregar catálogo';
      $('tableBody').innerHTML = `<tr><td colspan="11" class="empty-cell">Erro ao carregar catálogo: ${esc(msg)}</td></tr>`;
    }
    throw new Error(msg);
  }
  state.items = j.items || [];
  state.channels = j.channels || [];
  state.showTypes = j.showTypes || {};
  $('statsText').textContent = `${j.total || 0} vídeos · ${(j.channels || []).length} emissoras`;
  if ($('tabBadgeGrade')) $('tabBadgeGrade').textContent = j.total || 0;
  if ($('tabBadgeCanais')) $('tabBadgeCanais').textContent = (j.channels || []).length;
  populateChannelSelects();
  updateProgramasList();
  applyFiltersAndSort();
}

function populateChannelSelects() {
  const opts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}${c.numero ? ' (' + c.numero + ')' : ''}</option>`).join('');
  $('editCanal').innerHTML = '<option value="">— Manter atual —</option>' + opts;
  $('impDefCanal').innerHTML = opts;
  $('addCanalFilter').innerHTML = '<option value="">+ Emissora</option>' + opts;
  if ($('impDefCanal').querySelector('option[value="SBT"]')) $('impDefCanal').value = 'SBT';
}

function updateProgramasList() {
  const set = new Set();
  const ytSet = new Set();
  for (const it of state.items) {
    const s = String(it.show_name || '').trim();
    if (s) set.add(s);
    const yt = String(it.channel || '').trim();
    if (yt) ytSet.add(yt);
  }
  state.programas = [...set].sort((a, b) => ptCollator.compare(a, b));
  state.ytChannels = [...ytSet].sort((a, b) => ptCollator.compare(a, b));
}

function compileSearch(query, isRegex) {
  const raw = String(query || '').trim();
  if (!raw) return { match: () => true, error: null };
  if (isRegex) {
    try {
      const rx = new RegExp(raw, 'i');
      return { match: (hay) => rx.test(hay), error: null };
    } catch (err) {
      return { match: () => false, error: err.message || 'Regex inválido' };
    }
  }
  const pos = [];
  const neg = [];
  const tokens = raw.match(/-?"[^"]+"|\S+/g) || [];
  for (let tok of tokens) {
    const isNeg = tok.startsWith('-') && tok.length > 1;
    if (isNeg) tok = tok.slice(1);
    if (tok.startsWith('"') && tok.endsWith('"') && tok.length >= 2) tok = tok.slice(1, -1);
    const clean = tok.toLowerCase();
    if (!clean) continue;
    if (isNeg) neg.push(clean);
    else pos.push(clean);
  }
  return {
    match: (hay) => {
      const h = String(hay || '').toLowerCase();
      return pos.every(t => h.includes(t)) && neg.every(t => !h.includes(t));
    },
    error: null
  };
}

function matchPillFilter(entries, testFn) {
  if (!entries || !entries.length) return true;
  const pos = entries.filter(e => !e.neg);
  const neg = entries.filter(e => e.neg);
  if (pos.length && !pos.some(e => testFn(e.val))) return false;
  if (neg.length && neg.some(e => testFn(e.val))) return false;
  return true;
}

function durationMatches(sec, spec) {
  const [minStr, maxStr] = String(spec || '').split(':');
  const minSec = minStr !== '' && minStr !== undefined ? Number(minStr) * 60 : 0;
  const maxSec = maxStr !== '' && maxStr !== undefined ? Number(maxStr) * 60 : Infinity;
  const s = Number(sec) || 0;
  return s >= minSec && s <= maxSec;
}

function formatDurLabel(spec) {
  const [minStr, maxStr] = String(spec || '').split(':');
  if (minStr && maxStr) return `${minStr}–${maxStr} min`;
  if (minStr) return `≥ ${minStr} min`;
  if (maxStr) return `≤ ${maxStr} min`;
  return spec;
}

function setSearchErrorUI(inputEl, error) {
  const wrap = inputEl ? inputEl.closest('.search-wrap-rx') : null;
  if (!wrap) return;
  wrap.classList.toggle('search-invalid', !!error);
  inputEl.title = error ? `Regex inválido: ${error}` : '';
}

function bindDurationPopover({ btnId, popId, minId, maxId, applyId, onApply }) {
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
    document.querySelectorAll('.dur-popover').forEach(p => {
      if (p !== pop && !p.hidden) {
        if (p._closePopover) p._closePopover();
        else p.hidden = true;
      }
    });
    if (opening) {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDocClick);
      if (minInp) minInp.focus();
    } else {
      close();
    }
  });
  pop.addEventListener('click', (e) => {
    e.stopPropagation();
    const preset = e.target.closest('button[data-dmin]');
    if (preset) {
      minInp.value = preset.dataset.dmin || '';
      maxInp.value = preset.dataset.dmax || '';
      apply();
    }
  });
  const apply = () => {
    const mn = minInp.value.trim();
    const mx = maxInp.value.trim();
    if (mn === '' && mx === '') { close(); return; }
    onApply(`${mn}:${mx}`);
    minInp.value = '';
    maxInp.value = '';
    close();
  };
  applyBtn.addEventListener('click', apply);
  [minInp, maxInp].forEach(inp => inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); apply(); }
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }));
}

function dayMatches(videoDia, filterDia) {
  const d = String(videoDia || 'TODOS').toUpperCase();
  if (filterDia === 'TODOS' || filterDia === 'SEMANA' || filterDia === 'SEG_A_SEX' || filterDia === 'SEG_A_SAB') return d === filterDia;
  if (filterDia === 'SAB|DOM') return d === 'SAB|DOM' || d === 'DOM|SAB';
  if (d === 'TODOS') return true;
  if ((d === 'SEMANA' || d === 'SEG_A_SEX') && ['SEG', 'TER', 'QUA', 'QUI', 'SEX'].includes(filterDia)) return true;
  if (d === 'SEG_A_SAB' && ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].includes(filterDia)) return true;
  return d.split(/[|,]/).map(s => s.trim()).includes(filterDia);
}

function flagMatches(item, flag) {
  if (flag === 'kids') return !!item.kids;
  if (flag === 'musica') return !!item.musica;
  if (flag === 'no-kids') return !item.kids;
  if (flag === 'no-musica') return !item.musica;
  return true;
}

function applyFiltersAndSort() {
  const compiled = compileSearch(state.filters.search, state.filters.searchRegex);
  setSearchErrorUI($('searchInput'), compiled.error);
  const { durations, canais, dias, horarios, flags, tipos, programas, ytChannels, sources } = state.filters;

  const list = state.items.filter((it) => {
    if (state.filters.search.trim()) {
      const hay = `${it.title} ${it.show_name} ${it.channel} ${it.id} ${it.effectiveTipo || ''}`;
      if (!compiled.match(hay)) return false;
    }
    if (!matchPillFilter(durations, sp => durationMatches(it.duration, sp))) return false;
    if (!matchPillFilter(canais, v => it.canal === v)) return false;
    if (!matchPillFilter(dias, fd => dayMatches(it.dia, fd))) return false;
    if (!matchPillFilter(horarios, h => (it.horarios || []).includes(h))) return false;
    if (!matchPillFilter(flags, fl => flagMatches(it, fl))) return false;
    if (!matchPillFilter(tipos, tp => tp === '__none__' ? !it.effectiveTipo : it.effectiveTipo === tp)) return false;
    if (!matchPillFilter(programas, p => String(it.show_name || '').trim() === p)) return false;
    if (!matchPillFilter(ytChannels, yt => String(it.channel || '').trim() === yt)) return false;
    if (!matchPillFilter(sources, sid => (it.sourceId || '') === sid)) return false;
    if (state.filters.deadOnly && !state.deadIds.has(it.id)) return false;
    return true;
  });

  const { key, dir } = state.sort;
  const mul = dir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    let va, vb;
    if (key === 'duration') return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mul;
    if (key === 'horarios') {
      va = (a.horarios || []).join(',');
      vb = (b.horarios || []).join(',');
    } else if (key === 'flags') {
      va = (a.kids ? 'K' : '') + (a.musica ? 'M' : '');
      vb = (b.kids ? 'K' : '') + (b.musica ? 'M' : '');
    } else {
      va = String(a[key] || '');
      vb = String(b[key] || '');
    }
    return ptCollator.compare(va, vb) * mul;
  });

  state.filtered = list;
  const maxPage = Math.max(1, Math.ceil(list.length / state.pageSize));
  if (state.page > maxPage) state.page = maxPage;

  renderPills();
  renderSortHeaders();
  renderTable();
  renderBulkBar();
}

function renderPills() {
  const wrap = $('activePills');
  const row = $('activePillsRow');
  const pills = [];
  const push = (cat, entry, label, cls) => {
    const negCls = entry.neg ? ' pill-neg' : '';
    const prefix = entry.neg ? '≠ ' : '';
    pills.push(
      `<span class="pill pill-clickable ${cls}${negCls}" data-cat="${cat}" data-val="${esc(entry.val)}" title="Clique para alternar Incluir / Exceto">${prefix}${esc(label)} <button type="button" class="pill-rm" data-cat="${cat}" data-val="${esc(entry.val)}" title="Remover filtro">×</button></span>`
    );
  };
  state.filters.durations.forEach(e => push('durations', e, `Duração: ${formatDurLabel(e.val)}`, 'pill-prog'));
  state.filters.canais.forEach(e => push('canais', e, `Emissora: ${e.val}`, canalClass(e.val)));
  state.filters.dias.forEach(e => push('dias', e, `Dia: ${e.val}`, diaClass(e.val)));
  state.filters.horarios.forEach(e => push('horarios', e, `Horário: ${e.val}`, horarioClass(e.val)));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  state.filters.flags.forEach(e => push('flags', e, `Flag: ${flagNames[e.val] || e.val}`, flagPillClass(e.val)));
  state.filters.tipos.forEach(e => push('tipos', e, `Tipo: ${e.val === '__none__' ? 'Sem tipo' : e.val}`, 'pill-prog'));
  state.filters.programas.forEach(e => push('programas', e, `Programa: ${e.val}`, 'pill-prog'));
  state.filters.ytChannels.forEach(e => push('ytChannels', e, `Canal YT: ${e.val}`, 'pill-prog'));
  state.filters.sources.forEach(e => push('sources', e, `Fonte: ${e.label || e.val}`, 'pill-prog'));

  wrap.innerHTML = pills.join('');
  const hasAny = pills.length > 0 || state.filters.search.trim() !== '' || state.filters.deadOnly;
  $('btnClearFilters').hidden = !hasAny;
  if (row) row.hidden = !hasAny;
}

function renderSortHeaders() {
  document.querySelectorAll('thead th.sortable').forEach((th) => {
    const k = th.dataset.sort;
    const ind = th.querySelector('.sort-ind');
    if (k === state.sort.key) {
      th.classList.add('sorted');
      ind.textContent = state.sort.dir === 'asc' ? '▲' : '▼';
    } else {
      th.classList.remove('sorted');
      ind.textContent = '';
    }
  });
}

function currentPageItems() {
  const start = (state.page - 1) * state.pageSize;
  return state.filtered.slice(start, start + state.pageSize);
}

function renderTable() {
  const tbody = $('tableBody');
  const pageItems = currentPageItems();
  const total = state.filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));

  $('pageInfo').textContent = `${total} resultado${total === 1 ? '' : 's'}`;
  $('pageIndicator').textContent = `${state.page} / ${totalPages}`;
  $('btnPrevPage').disabled = state.page <= 1;
  $('btnNextPage').disabled = state.page >= totalPages;

  if (!pageItems.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Nenhum vídeo encontrado com esses filtros.</td></tr>';
    $('chkPage').checked = false;
    $('selectAllBanner').hidden = true;
    return;
  }

  tbody.innerHTML = pageItems.map((it) => {
    const chk = state.selected.has(it.key);
    const hrs = (it.horarios || []).map(h => `<span class="badge ${horarioClass(h)}" title="${esc(h)}">${esc(horarioShort(h))}</span>`).join('');
    const flags = (it.kids ? '<span class="badge badge-kids">KIDS</span>' : '')
                + (it.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '');
    const deadReason = state.deadIds.has(it.id) ? (state.deadReasons[it.id] || 'OFFLINE') : '';
    const offBadge = deadReason === 'EMBED_BLOCKED'
      ? ' <span class="badge badge-embed" title="Embed bloqueado pelo dono no YouTube">EMBED_BLOCKED</span>'
      : (deadReason ? ' <span class="badge badge-dup" title="Vídeo removido/indisponível">OFFLINE</span>' : '');
    const chUrl = ytChannelUrl(it.channel, it.channel_id);
    const chHtml = it.channel
      ? `<a class="yt-chan-link" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
      : '—';
    const tipoHtml = it.effectiveTipo
      ? `<span class="badge badge-tipo">${esc(TIPO_LABELS[it.effectiveTipo] || it.effectiveTipo)}</span>`
      : '—';
    return `<tr class="${chk ? 'selected' : ''}" data-key="${esc(it.key)}">
      <td class="col-check"><input type="checkbox" class="row-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div><button type="button" class="title-link act-play" title="Assistir preview (ID: ${esc(it.id)})">${esc(it.title || it.id)}</button>${offBadge}</div>
      </td>
      <td>${esc(it.duration_string || '—')}</td>
      <td>${esc(it.show_name || '—')}</td>
      <td>${tipoHtml}</td>
      <td><span class="badge ${canalClass(it.canal)}">${esc(it.canal)}</span></td>
      <td><span class="badge ${diaClass(it.dia)}">${esc(it.dia)}</span></td>
      <td>${hrs}</td>
      <td>${flags || '—'}</td>
      <td class="yt-chan-cell">${chHtml}</td>
      <td class="col-actions">
        <button type="button" class="btn-icon act-edit" title="Editar">✎</button>
        <button type="button" class="btn-icon del act-del" title="Excluir">🗑</button>
      </td>
    </tr>`;
  }).join('');

  const allPageSelected = pageItems.every(it => state.selected.has(it.key));
  $('chkPage').checked = allPageSelected;

  const banner = $('selectAllBanner');
  clearTimeout(window._gradeBannerTimer);
  if (allPageSelected && total > pageItems.length && state.selected.size < total) {
    $('selectAllText').textContent = `${pageItems.length} nesta página ·`;
    $('btnSelectAllFiltered').textContent = `Selecionar todos os ${total}`;
    banner.hidden = false;
    window._gradeBannerTimer = setTimeout(() => { banner.hidden = true; }, 8000);
  } else {
    banner.hidden = true;
  }
}

function renderBulkBar() {
  const n = state.selected.size;
  const bar = $('bulkBar');
  const onGrade = $('tabGrade') ? !$('tabGrade').hidden : true;
  bar.dataset.empty = n === 0 ? '1' : '0';
  bar.hidden = n === 0 || !onGrade;
  $('bulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
}

function openModal(id) { $(id).hidden = false; }
function closeModal(id) {
  hideAc();
  $(id).hidden = true;
  if (id === 'previewModal') {
    $('previewIframe').src = '';
    state.previewRevHandlers = null;
  }
  if (id === 'deleteModal') {
    customConfirmFn = null;
  }
}

function openPreview(item, opts = null) {
  $('previewTitle').textContent = item.title || item.id;
  $('previewMeta').textContent = `${item.canal || 'Revisão'} · ${item.channel || 'YouTube'} · ID: ${item.id}`;
  $('previewIframe').src = `https://www.youtube.com/embed/${encodeURIComponent(item.id)}?autoplay=1`;
  $('previewYtLink').href = `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;

  const revPanel = $('previewRevPanel');
  const revActions = $('previewRevActions');
  if (opts && opts.reviewMode === 'pending') {
    const d = opts.initialData || item;
    const chOpts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('');
    $('prevRevCanal').innerHTML = chOpts;
    $('prevRevShow').value = d.show_name || '';
    if ($('prevRevTipo')) $('prevRevTipo').value = d.tipo || '';
    $('prevRevCanal').value = d.canal || 'SBT';
    $('prevRevDia').value = d.dia || 'TODOS';
    attachAutocomplete($('prevRevShow'), () => state.programas, (val) => { $('prevRevShow').value = val; });
    const hrs = new Set(d.horarios || ['MANHA', 'TARDE', 'NOITE']);
    $('prevRevHorarios').querySelectorAll('input').forEach(inp => { inp.checked = hrs.has(inp.value); });
    $('prevRevKids').checked = !!d.kids;
    $('prevRevMusica').checked = !!d.musica;
    revPanel.hidden = false;
    revActions.hidden = false;
    $('btnPrevClose').className = 'btn btn-sec';
    state.previewRevHandlers = opts;
  } else {
    revPanel.hidden = true;
    revActions.hidden = true;
    $('btnPrevClose').className = 'btn btn-pri';
    state.previewRevHandlers = null;
  }

  openModal('previewModal');
}

function openEditModal(keys) {
  state.editKeys = keys;
  const selItems = keys.map(k => state.items.find(x => x.key === k)).filter(Boolean);
  if (!selItems.length) return;
  const isMulti = selItems.length > 1;

  $('editModalTitle').textContent = isMulti ? `Alterar ${selItems.length} vídeos em lote` : 'Editar vídeo';
  $('editModalSub').hidden = !isMulti;
  const videoNameEl = $('editVideoName');
  if (videoNameEl) {
    if (!isMulti) {
      videoNameEl.textContent = selItems[0].title || selItems[0].id;
      videoNameEl.title = `ID: ${selItems[0].id}`;
      videoNameEl.hidden = false;
    } else {
      videoNameEl.textContent = '';
      videoNameEl.hidden = true;
    }
  }

  const uniqueVals = (fn) => [...new Set(selItems.map(fn))];

  const canais = uniqueVals(x => x.canal);
  const keepCanalOpt = $('editCanal').querySelector('option[value=""]');
  if (keepCanalOpt) keepCanalOpt.hidden = !isMulti;
  if (canais.length === 1) {
    $('editCanal').value = canais[0];
    $('editCanal').classList.remove('is-keep');
  } else {
    $('editCanal').value = '';
    $('editCanal').classList.add('is-keep');
  }

  const dias = uniqueVals(x => x.dia || 'TODOS');
  const keepDiaOpt = $('editDia').querySelector('option[value=""]');
  if (keepDiaOpt) keepDiaOpt.hidden = !isMulti;
  if (dias.length === 1) {
    $('editDia').value = dias[0];
    $('editDia').classList.remove('is-keep');
  } else {
    $('editDia').value = '';
    $('editDia').classList.add('is-keep');
  }

  const shows = uniqueVals(x => String(x.show_name || '').trim());
  const showInput = $('editShow');
  if (shows.length === 1) {
    showInput.value = shows[0];
    showInput.placeholder = 'Nome do programa';
    showInput.dataset.mixed = '0';
    showInput.dataset.touched = '1';
    showInput.classList.remove('is-keep');
  } else {
    showInput.value = '';
    showInput.placeholder = '— Manter atual —';
    showInput.dataset.mixed = '1';
    showInput.dataset.touched = '0';
    showInput.classList.add('is-keep');
  }

  const tipos = uniqueVals(x => x.effectiveTipo || '');
  const keepTipoOpt = $('editTipo').querySelector('option[value="__keep__"]');
  if (keepTipoOpt) keepTipoOpt.hidden = !isMulti;
  if (tipos.length === 1) {
    $('editTipo').value = tipos[0];
    $('editTipo').classList.remove('is-keep');
  } else {
    $('editTipo').value = '__keep__';
    $('editTipo').classList.add('is-keep');
  }
  $('editTipoApplyShow').checked = false;

  const setPillState = (el, countTrue) => {
    el.dataset.multi = isMulti ? '1' : '0';
    if (countTrue === selItems.length) el.dataset.state = 'yes';
    else if (countTrue === 0) el.dataset.state = 'no';
    else el.dataset.state = 'keep';
  };
  setPillState($('editKids'), selItems.filter(x => !!x.kids).length);
  setPillState($('editMusica'), selItems.filter(x => !!x.musica).length);

  $('editHorarios').querySelectorAll('.edit-pill').forEach((btn) => {
    const cnt = selItems.filter(x => (x.horarios || []).includes(btn.dataset.hr)).length;
    setPillState(btn, cnt);
  });

  openModal('editModal');
}

function resetSecondaryDeleteBtn() {
  customSecondaryFn = null;
  const secBtn = $('btnSecondaryDelete');
  if (secBtn) {
    secBtn.hidden = true;
    secBtn.textContent = '';
    secBtn.className = 'btn btn-pri';
  }
}

function openConfirmDialog({
  title,
  message,
  confirmText = 'Confirmar',
  confirmClass = 'btn-pri',
  onConfirm,
  secondaryText = '',
  secondaryClass = 'btn-pri',
  onSecondary = null
}) {
  resetSecondaryDeleteBtn();
  const h3 = document.querySelector('#deleteModal .modal-head h3');
  if (h3) h3.textContent = title || 'Confirmar';
  $('deleteMessage').textContent = message || '';
  const btn = $('btnConfirmDelete');
  btn.textContent = confirmText;
  btn.className = `btn ${confirmClass}`;
  customConfirmFn = onConfirm;
  if (secondaryText && typeof onSecondary === 'function') {
    const secBtn = $('btnSecondaryDelete');
    if (secBtn) {
      secBtn.textContent = secondaryText;
      secBtn.className = `btn ${secondaryClass}`;
      secBtn.hidden = false;
      customSecondaryFn = onSecondary;
    }
  }
  openModal('deleteModal');
}

function openDeleteModal(keys) {
  customConfirmFn = null;
  resetSecondaryDeleteBtn();
  state.deleteKeys = keys;
  const h3 = document.querySelector('#deleteModal .modal-head h3');
  if (h3) h3.textContent = 'Confirmar exclusão';
  const btn = $('btnConfirmDelete');
  btn.textContent = 'Excluir definitivamente';
  btn.className = 'btn btn-danger';
  if (keys.length === 1) {
    const item = state.items.find(x => x.key === keys[0]);
    $('deleteMessage').textContent = `Tem certeza que deseja excluir "${item ? (item.title || item.id) : keys[0]}" da lista?`;
  } else {
    $('deleteMessage').textContent = `Tem certeza que deseja excluir definitivamente os ${keys.length} vídeos selecionados?`;
  }
  openModal('deleteModal');
}

// Adicionar links/playlists em 2 etapas
function resetImportModal() {
  $('impStep1').hidden = false;
  $('impStep2').hidden = true;
  $('impProbeStatus').hidden = true;
  $('impCommitStatus').hidden = true;
  $('importSub').textContent = 'Etapa 1 de 2 · Cole os links ou IDs do YouTube para buscar os metadados';
  state.probedEntries = [];
}

function updateCommitButtonCount() {
  const checked = $('impTableBody').querySelectorAll('.imp-row-chk:checked').length;
  $('btnCommitImport').textContent = `Adicionar ${checked} vídeo${checked === 1 ? '' : 's'} na lista`;
  $('btnCommitImport').disabled = checked === 0;
}

function renderImportReviewTable(entries, errors) {
  const defCanal = $('impDefCanal').value || 'SBT';
  const defDia = $('impDefDia').value || 'TODOS';
  const defShow = $('impDefShow').value.trim();
  const defHorarios = new Set([...$('impDefHorarios').querySelectorAll('input:checked')].map(i => i.value));
  const defKids = $('impDefKids').checked;
  const defMusica = $('impDefMusica').checked;

  const chOpts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('');
  const diaOpts = ['TODOS', 'SEMANA', 'SEG_A_SEX', 'SEG_A_SAB', 'SAB|DOM', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    .map(d => `<option value="${d}">${d}</option>`).join('');

  const dupCount = entries.filter(e => e.existingChannels && e.existingChannels.length).length;
  $('impSummaryText').textContent = `${entries.length} vídeo(s) encontrado(s) · ${dupCount} já existe(m) na lista`
    + (errors.length ? ` · ${errors.length} erro(s)` : '');

  $('impTableBody').innerHTML = entries.map((e, idx) => {
    const isDup = e.existingChannels && e.existingChannels.length > 0;
    const dupBadge = isDup ? `<span class="badge badge-dup">Já em: ${esc(e.existingChannels.join(', '))}</span>` : '';
    const manualBadge = e.manualFallback ? '<span class="badge badge-warn" title="yt-dlp falhou; preenchido via fallback/manual">Manual</span>' : '';
    const titleCell = e.manualFallback
      ? `<input type="text" class="imp-row-title" value="${esc(e.title)}" placeholder="Título do vídeo">
         <div class="title-sub imp-manual-sub">
           <button type="button" class="btn-icon imp-play" title="Assistir preview">▶</button>
           <span>${esc(e.id)}</span>
           <input type="text" class="imp-row-dur" value="${esc(e.duration_string || '')}" placeholder="mm:ss" title="Duração (mm:ss)">
           <input type="text" class="imp-row-channel" value="${esc(e.channel || '')}" placeholder="Canal YT">
           ${dupBadge} ${manualBadge}
         </div>`
      : `<div><button type="button" class="title-link imp-play" title="Assistir preview">${esc(e.title)}</button> ${manualBadge}</div>
         <div class="title-sub">${esc(e.id)} · ${esc(e.duration_string || '—')} · ${esc(e.channel || 'YouTube')} ${dupBadge}</div>`;
    return `<tr data-idx="${idx}">
      <td class="col-check"><input type="checkbox" class="imp-row-chk" ${isDup ? '' : 'checked'}></td>
      <td>${titleCell}</td>
      <td><select class="imp-row-canal">${chOpts}</select></td>
      <td><select class="imp-row-dia">${diaOpts}</select></td>
      <td><input type="text" class="imp-row-show imp-show-input" autocomplete="off" value="${esc(defShow)}" placeholder="Programa"></td>
      <td>
        <div class="imp-mini-checks">
          <label><input type="checkbox" class="imp-row-hr" value="MANHA" ${defHorarios.has('MANHA') ? 'checked' : ''}>M</label>
          <label><input type="checkbox" class="imp-row-hr" value="TARDE" ${defHorarios.has('TARDE') ? 'checked' : ''}>T</label>
          <label><input type="checkbox" class="imp-row-hr" value="NOITE" ${defHorarios.has('NOITE') ? 'checked' : ''}>N</label>
          <label><input type="checkbox" class="imp-row-hr" value="MADRUGADA" ${defHorarios.has('MADRUGADA') ? 'checked' : ''}>Md</label>
        </div>
      </td>
      <td>
        <div class="imp-mini-checks">
          <label><input type="checkbox" class="imp-row-kids" ${defKids ? 'checked' : ''}>Kids</label>
          <label><input type="checkbox" class="imp-row-mus" ${defMusica ? 'checked' : ''}>Música</label>
        </div>
      </td>
    </tr>`;
  }).join('');

  $('impTableBody').querySelectorAll('tr').forEach((tr) => {
    tr.querySelector('.imp-row-canal').value = defCanal;
    tr.querySelector('.imp-row-dia').value = defDia;
    const showInp = tr.querySelector('.imp-row-show');
    attachAutocomplete(showInp, () => state.programas, (val) => { showInp.value = val; });
  });
  $('chkImpAll').checked = entries.some(e => !(e.existingChannels && e.existingChannels.length));
  updateCommitButtonCount();
}

function initColumnResizers() {
  const STORE_KEY = 'tv90_col_widths';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
  const persist = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch (e) {} };

  document.addEventListener('click', (e) => {
    if (Date.now() - (window._tv90JustResizedAt || 0) < 150 && e.target.closest('th')) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);

  const MIN_WIDTHS = {
    videosTable: [34, 160, 78, 90, 96, 102, 104, 124, 118, 78, 78],
    revTable:    [34, 160, 78, 90, 96, 102, 104, 148, 104, 80, 106],
    canaisTable: [54, 100, 64, 64, 72, 72, 160, 120, 76, 72, 78],
    fontesTable: [34, 220, 80, 180, 82, 72, 64, 72, 80, 92, 110, 164],
    searchTable: [34, 240, 78, 68, 60, 66, 68, 145, 124, 94],
  };

  ['canaisTable', 'videosTable', 'fontesTable', 'revTable', 'searchTable'].forEach((tableId) => {
    const tbl = $(tableId);
    if (!tbl) return;
    const headerRow = tbl.querySelector('thead tr:first-child');
    if (!headerRow) return;
    const ths = [...headerRow.children];
    const mins = MIN_WIDTHS[tableId] || [];

    const syncTableWidth = () => {
      tbl.style.width = '';
      const wrapW = tbl.parentElement ? tbl.parentElement.clientWidth : 0;
      const sum = ths.reduce((s, h) => s + (parseFloat(h.style.width) || Math.round(h.getBoundingClientRect().width)), 0);
      if (sum > wrapW) tbl.style.width = `${sum}px`;
    };

    if (Array.isArray(saved[tableId]) && saved[tableId].length === ths.length) {
      ths.forEach((th, idx) => {
        if (idx >= 1 && idx < ths.length - 1 && saved[tableId][idx] > 0) {
          const minW = mins[idx] || 60;
          th.style.width = `${Math.max(minW, saved[tableId][idx])}px`;
        }
      });
      syncTableWidth();
    }

    ths.forEach((th, idx) => {
      if (idx === 0 || idx === ths.length - 1) return;
      const minW = mins[idx] || 60;
      const handle = document.createElement('span');
      handle.className = 'col-resizer';
      handle.setAttribute('aria-hidden', 'true');
      handle.title = 'Arraste para ajustar (duplo clique para resetar)';
      th.appendChild(handle);

      handle.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
      handle.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        e.preventDefault();
        delete saved[tableId];
        persist();
        tbl.style.width = '';
        ths.forEach(h => { h.style.width = ''; });
      });
      handle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const startX = e.clientX;
        const startW = th.getBoundingClientRect().width;
        handle.classList.add('resizing');
        document.body.style.cursor = 'col-resize';
        const onMove = (mv) => {
          const w = Math.max(minW, Math.round(startW + (mv.clientX - startX)));
          th.style.width = `${w}px`;
          syncTableWidth();
        };
        const onUp = () => {
          handle.classList.remove('resizing');
          document.body.style.cursor = '';
          window._tv90JustResizedAt = Date.now();
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          saved[tableId] = ths.map(h => Math.round(h.getBoundingClientRect().width));
          persist();
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  fetchCatalog().catch((err) => console.error('fetchCatalog:', err));
  initColumnResizers();

  // Autocomplete customizado global
  $('acMenu').addEventListener('mousedown', (e) => {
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
    if (acTarget && e.target !== $('acMenu')) hideAc();
  }, true);

  attachAutocomplete($('editShow'), () => state.programas, (val) => {
    $('editShow').value = val;
    $('editShow').dataset.touched = '1';
    $('editShow').classList.remove('is-keep');
  });
  attachAutocomplete($('impDefShow'), () => state.programas, (val) => {
    $('impDefShow').value = val;
  });
  const addGradePill = (filterKey, val) => {
    const v = String(val || '').trim();
    if (!v) return;
    if (!state.filters[filterKey].some(e => e.val === v)) {
      state.filters[filterKey].push({ val: v, neg: false });
      state.page = 1;
      applyFiltersAndSort();
    }
  };
  attachAutocomplete($('addProgramaFilter'), () => state.programas, (val) => {
    addGradePill('programas', val);
    $('addProgramaFilter').value = '';
  });
  $('addProgramaFilter').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && $('addProgramaFilter').value.trim()) {
      e.preventDefault();
      addGradePill('programas', $('addProgramaFilter').value.trim());
      $('addProgramaFilter').value = '';
      hideAc();
    }
  });
  attachAutocomplete($('addYtChanFilter'), () => state.ytChannels, (val) => {
    addGradePill('ytChannels', val);
    $('addYtChanFilter').value = '';
  });
  $('addYtChanFilter').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && $('addYtChanFilter').value.trim()) {
      e.preventDefault();
      addGradePill('ytChannels', $('addYtChanFilter').value.trim());
      $('addYtChanFilter').value = '';
      hideAc();
    }
  });

  // Exportar dropdown
  const expMenu = $('exportMenu');
  const expBtn = $('btnExportMenu');
  expBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !expMenu.hidden;
    expMenu.hidden = open;
    expBtn.setAttribute('aria-expanded', String(!open));
  });
  document.addEventListener('click', () => {
    if (!expMenu.hidden) { expMenu.hidden = true; expBtn.setAttribute('aria-expanded', 'false'); }
  });

  // Importar arquivo (Grade JSON/TSV, Fontes JSON, Backup Completo JSON) com pré-análise e checklist
  function videoDupKeyClient(id, canal, dia, horarios) {
    const hrs = Array.isArray(horarios) && horarios.length
      ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
      : 'MANHA,NOITE,TARDE';
    return `${String(id || '').trim()}|${String(canal || 'UNKNOWN').trim().toUpperCase()}|${String(dia || 'TODOS').trim().toUpperCase()}|${hrs}`;
  }

  function parseDurationSec(raw) {
    const s = String(raw || '').trim();
    if (!s) return 0;
    if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)) || 0;
    const parts = s.split(':').map(Number);
    if (parts.some(n => isNaN(n) || n < 0)) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  }

  function mapSortOfProgramToTipo(raw) {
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

  function parseTsvToChannels(content) {
    const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) throw new Error('TSV sem linhas de dados');
    const header = lines[0].split('\t').map(h => h.trim());
    const idxOf = (name) => header.indexOf(name);
    if (idxOf('id') < 0) throw new Error('Coluna "id" não encontrada no TSV');
    const chMap = new Map();
    const legacy = { 'TV Globo': 'GLOBO', 'TV Cultura': 'CULTURA', 'TV Record': 'RECORD', 'TV Manchete': 'MANCHETE', 'TV Bandeirantes': 'BAND' };
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split('\t');
      const get = (colName) => { const idx = idxOf(colName); return idx >= 0 && idx < cols.length ? cols[idx].trim() : ''; };
      const vid = get('id');
      if (!vid) continue;
      const rawCh = get('tv90_channel');
      const chParts = rawCh ? rawCh.split('|') : [];
      const rawName = (chParts[0] || '').trim();
      const canal = legacy[rawName] || rawName || 'UNKNOWN';
      const numRaw = chParts.length > 1 ? chParts[1].trim() : get('tv90_channel_number');
      const numero = numRaw !== '' && !isNaN(Number(numRaw)) ? Number(numRaw) : null;
      let hrs = ['MANHA', 'TARDE', 'NOITE'];
      const hrsRaw = get('horarios') || get('schedule');
      if (hrsRaw) {
        try {
          const arr = JSON.parse(hrsRaw);
          if (Array.isArray(arr) && arr.length) hrs = arr.map(s => String(s).trim().toUpperCase()).filter(Boolean);
        } catch (e) {
          const tokens = hrsRaw.split(/[,|;\s]+/).map(s => s.trim().toUpperCase()).filter(s => ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'].includes(s));
          if (tokens.length) hrs = [...new Set(tokens)];
        }
      }
      const durRaw = get('duration');
      const dur = parseDurationSec(durRaw);
      const durStr = get('duration_string') || (durRaw && durRaw.includes(':') ? durRaw : (dur > 0 ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : ''));
      const rawUd = get('upload_date');
      let ud = rawUd;
      let udIso = get('upload_date_iso');
      if (!udIso && /^\d{4}-\d{2}-\d{2}$/.test(rawUd)) {
        udIso = rawUd;
        ud = rawUd.replace(/-/g, '');
      }
      const tipo = get('tipo').toLowerCase() || mapSortOfProgramToTipo(get('sort_of_program'));
      const vObj = {
        id: vid, title: get('title') || vid, duration: dur,
        duration_string: durStr,
        upload_date: ud, upload_date_iso: udIso,
        channel: get('channel') || get('channel_name'), channel_id: get('channel_id'),
        url: get('url') || `https://www.youtube.com/watch?v=${vid}`,
        dia: get('dia') || get('day') || 'TODOS', horarios: hrs,
        kids: get('kids').toLowerCase() === 'true',
        musica: get('musica').toLowerCase() === 'true',
        playlist: get('playlist') || 'no', show_name: get('show_name'),
        tv90_channel: canal, tv90_channel_number: numero
      };
      if (tipo) vObj.tipo = tipo;
      if (!chMap.has(canal)) chMap.set(canal, { canal, numero, videos: [] });
      chMap.get(canal).videos.push(vObj);
    }
    return [...chMap.values()];
  }

  let impAnalysis = null;

  function getImportDest() {
    const el = document.querySelector('input[name="importDest"]:checked');
    return el ? el.value : 'review';
  }

  function updateFileImportControls() {
    const btn = $('btnConfirmFileImport');
    if (!impAnalysis) {
      btn.textContent = 'Importar';
      return;
    }
    const { kind, entries, selectedEmissoras } = impAnalysis;
    if (kind === 'lista' || kind === 'tsv') {
      const dest = getImportDest();
      $('impDestRow').hidden = false;
      $('impReviewSourceWrap').hidden = dest !== 'review';
      $('globalImportModeRow').hidden = dest !== 'grade';
      const includeOther = $('impIncludeOtherSchedule').checked;
      const newCount = entries.filter(e => e.block === 'lista' && !e.isDup && selectedEmissoras.has(e.canal)).length;
      const otherCount = entries.filter(e => e.block === 'lista' && e.isOtherSched && selectedEmissoras.has(e.canal)).length;
      const allCount = entries.filter(e => e.block === 'lista' && selectedEmissoras.has(e.canal)).length;
      if (dest === 'review') {
        const sendCount = newCount + (includeOther ? otherCount : 0);
        btn.textContent = `Enviar ${sendCount} para Revisão`;
      } else {
        const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
        btn.textContent = mode === 'merge' ? `Importar ${newCount} novos na Grade` : `Importar ${allCount} itens na Grade`;
      }
    } else if (kind === 'fontes') {
      $('impDestRow').hidden = true;
      $('globalImportModeRow').hidden = false;
      btn.textContent = 'Importar Fontes';
    } else {
      $('impDestRow').hidden = true;
      $('globalImportModeRow').hidden = true;
      btn.textContent = 'Restaurar Backup';
    }
  }

  function resetFileImportUI() {
    impAnalysis = null;
    $('importFileInput').value = '';
    $('fileImportStatus').hidden = true;
    $('fileDetectInfo').hidden = true;
    $('impDestRow').hidden = true;
    $('impReviewSourceName').value = '';
    $('impIncludeOtherSchedule').checked = false;
    $('impIncludeOtherWrap').hidden = true;
    $('backupPartsBox').hidden = true;
    $('globalImportModeRow').hidden = true;
    $('impEmissorasBox').hidden = true;
    const revRadio = document.querySelector('input[name="importDest"][value="review"]');
    if (revRadio) revRadio.checked = true;
    const mergeRadio = document.querySelector('input[name="importMode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    $('btnCancelFileImport').textContent = 'Cancelar';
    $('btnConfirmFileImport').disabled = false;
    $('btnConfirmFileImport').textContent = 'Importar';
  }

  $('btnOpenFileImport').addEventListener('click', () => {
    resetFileImportUI();
    openModal('fileImportModal');
  });

  $('importFileInput').addEventListener('change', async () => {
    const file = $('importFileInput').files[0];
    const det = $('fileDetectInfo');
    const partsBox = $('backupPartsBox');
    const modeRow = $('globalImportModeRow');
    const destRow = $('impDestRow');
    const emBox = $('impEmissorasBox');
    $('fileImportStatus').hidden = true;
    $('btnCancelFileImport').textContent = 'Cancelar';
    det.hidden = true; partsBox.hidden = true; modeRow.hidden = true; destRow.hidden = true; emBox.hidden = true;
    $('impIncludeOtherSchedule').checked = false;
    $('impIncludeOtherWrap').hidden = true;
    impAnalysis = null;
    if (!file) {
      updateFileImportControls();
      return;
    }

    try {
      const txt = await file.text();
      let parsed = null;
      let kind = '';
      if (file.name.toLowerCase().endsWith('.tsv')) {
        parsed = { channels: parseTsvToChannels(txt) };
        kind = 'tsv';
      } else {
        const j = JSON.parse(txt);
        if (j && j.type === 'tv90-backup') { parsed = j; kind = 'backup'; }
        else if (j && Array.isArray(j.sources)) { parsed = j; kind = 'fontes'; }
        else if (j && Array.isArray(j.channels)) { parsed = j; kind = 'lista'; }
        else throw new Error('Formato JSON não reconhecido');
      }

      const existingListaKeys = new Set(state.items.map(it => videoDupKeyClient(it.id, it.canal, it.dia, it.horarios)));
      const existingListaIds = new Set(state.items.map(it => it.id));
      const snap = (window.TV90_FONTES && window.TV90_FONTES.getSnapshot) ? window.TV90_FONTES.getSnapshot() : { sources: [], pending: [], ignored: [] };
      const existingFontesUrls = new Set((snap.sources || []).map(s => s.url));
      const existingRevIds = new Set((snap.pending || []).map(x => x.id));
      const existingIgIds = new Set((snap.ignored || []).map(x => x.id));

      const entries = [];
      const emStats = new Map();

      const addChannels = (channels, checkAllKnownIds) => {
        for (const ch of (channels || [])) {
          const canal = String(ch.canal || 'UNKNOWN');
          if (!emStats.has(canal)) emStats.set(canal, { canal, numero: ch.numero ?? null, newCnt: 0, dupCnt: 0, otherCnt: 0 });
          const st = emStats.get(canal);
          for (const v of (Array.isArray(ch.videos) ? ch.videos : [])) {
            if (!v || !v.id) continue;
            const k = videoDupKeyClient(v.id, canal, v.dia, v.horarios);
            let isExactDup = false;
            let isOtherSched = false;
            if (checkAllKnownIds) {
              isExactDup = existingListaKeys.has(k) || existingRevIds.has(v.id) || existingIgIds.has(v.id);
              isOtherSched = !isExactDup && existingListaIds.has(v.id);
            } else {
              isExactDup = existingListaKeys.has(k);
            }
            const isDup = isExactDup || isOtherSched;
            if (isOtherSched) st.otherCnt++;
            else if (isExactDup) st.dupCnt++;
            else st.newCnt++;
            entries.push({
              block: 'lista', canal, numero: ch.numero ?? null,
              isDup, isExactDup, isOtherSched, raw: v
            });
          }
        }
      };

      const addFontes = (fontesObj) => {
        const list = Array.isArray(fontesObj) ? fontesObj : (Array.isArray(fontesObj && fontesObj.sources) ? fontesObj.sources : []);
        let newCnt = 0, dupCnt = 0;
        for (const s of list) {
          if (!s || !s.url) continue;
          const isDup = existingFontesUrls.has(s.url);
          if (isDup) dupCnt++; else newCnt++;
          entries.push({ block: 'fontes', canal: '', isDup, raw: s });
        }
        return { newCnt, dupCnt };
      };

      const addQueue = (items, block, existingSet) => {
        let newCnt = 0, dupCnt = 0;
        for (const it of (items || [])) {
          if (!it || !it.id) continue;
          const isDup = existingSet.has(it.id);
          if (isDup) dupCnt++; else newCnt++;
          entries.push({ block, canal: '', isDup, raw: it });
        }
        return { newCnt, dupCnt };
      };

      let listaNew = 0, listaDup = 0, listaOther = 0;
      let fontesCounts = { newCnt: 0, dupCnt: 0 };
      let revCounts = { newCnt: 0, dupCnt: 0 };
      let igCounts = { newCnt: 0, dupCnt: 0 };

      if (kind === 'lista' || kind === 'tsv') {
        addChannels(parsed.channels, true);
        for (const s of emStats.values()) { listaNew += s.newCnt; listaDup += s.dupCnt; listaOther += s.otherCnt; }
        const nowBr = new Date().toLocaleDateString('pt-BR');
        $('impReviewSourceName').value = `${file.name} · ${nowBr}`;
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Grade (${kind.toUpperCase()})</strong>: <span style="color:var(--green)">${listaNew} novos</span>`
          + (listaOther ? ` · <span style="color:var(--yellow)">${listaOther} em outra programação</span>` : '')
          + ` · ${listaDup} duplicados exatos`;
        if (listaOther > 0) {
          $('impIncludeOtherWrap').hidden = false;
          $('impIncludeOtherLbl').textContent = `Incluir ${listaOther} vídeo(s) já na Grade com outra programação (marcar com flag na Revisão)`;
        }
      } else if (kind === 'fontes') {
        fontesCounts = addFontes(parsed);
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Lista de Fontes</strong>: <span style="color:var(--green)">${fontesCounts.newCnt} novas</span> · ${fontesCounts.dupCnt} já cadastradas`;
      } else if (kind === 'backup') {
        if (parsed.lista && Array.isArray(parsed.lista.channels)) addChannels(parsed.lista.channels, false);
        for (const s of emStats.values()) { listaNew += s.newCnt; listaDup += s.dupCnt; }
        fontesCounts = addFontes(parsed.fontes);
        revCounts = addQueue(parsed.review && parsed.review.items, 'review', existingRevIds);
        igCounts = addQueue(parsed.ignored && parsed.ignored.items, 'ignored', existingIgIds);

        $('impPartListaLbl').textContent = `Grade (${listaNew} novos · ${listaDup} dup)`;
        $('impPartFontesLbl').textContent = `Fontes (${fontesCounts.newCnt} novas · ${fontesCounts.dupCnt} dup)`;
        $('impPartReviewLbl').textContent = `Revisão (${revCounts.newCnt} novos · ${revCounts.dupCnt} dup)`;
        $('impPartIgnoredLbl').textContent = `Ignorados (${igCounts.newCnt} novos · ${igCounts.dupCnt} dup)`;
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Backup Completo</strong> detectado · Total de <span style="color:var(--green)">${listaNew + fontesCounts.newCnt + revCounts.newCnt + igCounts.newCnt} itens novos</span>`;
        partsBox.hidden = false;
      }

      if (emStats.size > 0) {
        $('impEmissoraChips').innerHTML = [...emStats.values()].map(s => `
          <label class="imp-emissora-chip">
            <input type="checkbox" class="imp-em-chk" value="${esc(s.canal)}" checked>
            <span>${esc(s.canal)} (${s.newCnt} novos / ${s.newCnt + s.dupCnt})</span>
          </label>
        `).join('');
        emBox.hidden = false;
      }

      impAnalysis = {
        kind,
        parsed,
        entries,
        selectedEmissoras: new Set(emStats.keys())
      };
      updateFileImportControls();
    } catch (e) {
      det.className = 'import-status err';
      det.hidden = false;
      det.textContent = e.message || 'Não foi possível ler o arquivo.';
      updateFileImportControls();
    }
  });

  $('impEmissoraChips').addEventListener('change', (e) => {
    if (!impAnalysis || !e.target.classList.contains('imp-em-chk')) return;
    if (e.target.checked) impAnalysis.selectedEmissoras.add(e.target.value);
    else impAnalysis.selectedEmissoras.delete(e.target.value);
    updateFileImportControls();
  });

  document.querySelectorAll('input[name="importDest"]').forEach((r) => {
    r.addEventListener('change', updateFileImportControls);
  });

  $('impIncludeOtherSchedule').addEventListener('change', updateFileImportControls);

  document.querySelectorAll('input[name="importMode"]').forEach((r) => {
    r.addEventListener('change', updateFileImportControls);
  });

  $('fileImportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const st = $('fileImportStatus');
    if (!impAnalysis) {
      st.className = 'import-status err';
      st.hidden = false;
      st.textContent = 'Selecione um arquivo .json ou .tsv válido primeiro.';
      return;
    }
    const { kind, parsed, entries, selectedEmissoras } = impAnalysis;
    const dest = getImportDest();
    const btn = $('btnConfirmFileImport');

    if ((kind === 'lista' || kind === 'tsv') && dest === 'review') {
      const includeOtherSchedule = $('impIncludeOtherSchedule').checked;
      const itemsToReview = entries
        .filter(e => e.block === 'lista' && selectedEmissoras.has(e.canal) && (!e.isDup || (includeOtherSchedule && e.isOtherSched)))
        .map(e => ({ ...e.raw, canal: e.canal }));
      if (!itemsToReview.length) {
        st.className = 'import-status err';
        st.hidden = false;
        st.textContent = 'Nenhum item novo nas emissoras selecionadas para enviar à Revisão.';
        return;
      }
      const sourceName = $('impReviewSourceName').value.trim() || `Importação · ${new Date().toLocaleDateString('pt-BR')}`;
      btn.disabled = true;
      btn.textContent = 'Enviando para Revisão...';
      st.className = 'import-status';
      st.hidden = false;
      st.textContent = `Enviando ${itemsToReview.length} itens para a aba Revisão...`;
      try {
        const r = await fetch('/api/review/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceName, items: itemsToReview, includeOtherSchedule })
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao enviar para revisão');
        closeModal('fileImportModal');
        if (window.TV90_FONTES && window.TV90_FONTES.openReviewWithSource) {
          await window.TV90_FONTES.openReviewWithSource(j.sourceName || sourceName);
        }
      } catch (err) {
        st.className = 'import-status err';
        st.textContent = 'Falha ao enviar para revisão: ' + err.message;
      } finally {
        btn.disabled = false;
        updateFileImportControls();
      }
      return;
    }

    const mode = document.querySelector('input[name="importMode"]:checked').value;
    const isBackup = kind === 'backup';
    const parts = isBackup ? {
      lista: $('impPartLista').checked,
      fontes: $('impPartFontes').checked,
      review: $('impPartReview').checked,
      ignored: $('impPartIgnored').checked
    } : undefined;
    const partModes = isBackup ? {
      lista: $('impModeLista').value,
      fontes: $('impModeFontes').value,
      review: $('impModeReview').value,
      ignored: $('impModeIgnored').value
    } : undefined;
    if (isBackup && !parts.lista && !parts.fontes && !parts.review && !parts.ignored) {
      st.className = 'import-status err';
      st.hidden = false;
      st.textContent = 'Marque pelo menos um bloco para importar.';
      return;
    }

    const buildFilteredChannels = () => {
      const chMap = new Map();
      for (const e of entries) {
        if (e.block !== 'lista' || !selectedEmissoras.has(e.canal)) continue;
        if (mode === 'merge' && !isBackup && e.isDup) continue;
        if (!chMap.has(e.canal)) chMap.set(e.canal, { canal: e.canal, numero: e.numero, videos: [] });
        chMap.get(e.canal).videos.push(e.raw);
      }
      return [...chMap.values()];
    };

    let payloadObj = null;
    if (kind === 'lista' || kind === 'tsv') {
      payloadObj = { channels: buildFilteredChannels() };
    } else if (kind === 'fontes') {
      const base = Array.isArray(parsed) ? {} : { ...parsed };
      base.sources = entries.filter(e => e.block === 'fontes').map(e => e.raw);
      payloadObj = base;
    } else if (kind === 'backup') {
      payloadObj = {
        type: 'tv90-backup',
        version: 1,
        lista: parts.lista ? { ...(parsed.lista || {}), channels: buildFilteredChannels() } : undefined,
        fontes: parts.fontes ? { ...(parsed.fontes || {}), sources: entries.filter(e => e.block === 'fontes').map(e => e.raw) } : undefined,
        review: parts.review ? { items: entries.filter(e => e.block === 'review').map(e => e.raw) } : undefined,
        ignored: parts.ignored ? { items: entries.filter(e => e.block === 'ignored').map(e => e.raw) } : undefined
      };
    }

    btn.disabled = true;
    btn.textContent = 'Importando...';
    st.className = 'import-status';
    st.hidden = false;
    st.textContent = 'Processando itens selecionados...';
    try {
      const r = await fetch('/api/lista/import-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'json', mode, content: JSON.stringify(payloadObj), parts, partModes })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao importar');

      const msgs = [];
      const sum = j.summary || j;
      const l = sum.lista || (j.detected === 'lista' ? j : null);
      if (l) msgs.push(`Grade: +${l.added || 0} novos${l.updated ? `, ${l.updated} atualizados` : ''}, ${l.skipped || 0} ignorados`);
      const f = sum.fontes || (j.detected === 'fontes' ? sum : null);
      if (f) msgs.push(`Fontes: +${f.added || 0} novas${f.updated ? `, ${f.updated} atualizadas` : ''}`);
      if (sum.reviewAdded !== undefined && isBackup && parts.review) msgs.push(`Revisão: +${sum.reviewAdded}`);
      if (sum.ignoredAdded !== undefined && isBackup && parts.ignored) msgs.push(`Ignorados: +${sum.ignoredAdded}`);
      st.className = 'import-status';
      st.textContent = 'Concluído! ' + (msgs.join(' · ') || 'Base atualizada');
      $('btnCancelFileImport').textContent = 'Fechar';

      await fetchCatalog();
      if (window.TV90_FONTES && window.TV90_FONTES.refreshAll) await window.TV90_FONTES.refreshAll();
    } catch (err) {
      st.className = 'import-status err';
      st.textContent = 'Falha ao importar: ' + err.message;
    } finally {
      btn.disabled = false;
      updateFileImportControls();
    }
  });

  // Adicionar links/playlists (2 etapas)
  $('btnOpenAdd').addEventListener('click', () => {
    resetImportModal();
    openModal('importModal');
    setTimeout(() => $('importUrls').focus(), 40);
  });

  $('btnImpBack').addEventListener('click', () => {
    $('impStep2').hidden = true;
    $('impStep1').hidden = false;
    $('importSub').textContent = 'Etapa 1 de 2 · Cole os links ou IDs do YouTube para buscar os metadados';
  });

  $('btnProbeLinks').addEventListener('click', async () => {
    const urls = $('importUrls').value.trim();
    if (!urls) return;
    const btn = $('btnProbeLinks');
    const st = $('impProbeStatus');
    btn.disabled = true;
    btn.textContent = 'Buscando metadados...';
    st.className = 'import-status';
    st.hidden = false;
    st.textContent = 'Consultando YouTube via yt-dlp (playlists grandes podem levar alguns segundos)...';

    try {
      const r = await fetch('/api/lista/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao buscar metadados');
      if (!j.entries.length) {
        const errTxt = (j.errors || []).map(x => `${x.url} (${x.erro})`).join('; ');
        throw new Error(errTxt || 'Nenhum vídeo encontrado');
      }
      state.probedEntries = j.entries;
      $('impStep1').hidden = true;
      $('impStep2').hidden = false;
      $('importSub').textContent = 'Etapa 2 de 2 · Revise emissora, dia, programa e horários antes de adicionar';
      renderImportReviewTable(j.entries, j.errors || []);
    } catch (err) {
      st.className = 'import-status err';
      st.textContent = 'Falha: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Buscar metadados';
    }
  });

  const applyImpDefaults = (onlySelected) => {
    const c = $('impDefCanal').value;
    const d = $('impDefDia').value;
    const s = $('impDefShow').value.trim();
    const hs = new Set([...$('impDefHorarios').querySelectorAll('input:checked')].map(i => i.value));
    const k = $('impDefKids').checked;
    const m = $('impDefMusica').checked;
    $('impTableBody').querySelectorAll('tr').forEach((tr) => {
      if (onlySelected && !tr.querySelector('.imp-row-chk').checked) return;
      tr.querySelector('.imp-row-canal').value = c;
      tr.querySelector('.imp-row-dia').value = d;
      tr.querySelector('.imp-row-show').value = s;
      tr.querySelectorAll('.imp-row-hr').forEach(inp => { inp.checked = hs.has(inp.value); });
      tr.querySelector('.imp-row-kids').checked = k;
      tr.querySelector('.imp-row-mus').checked = m;
    });
  };
  $('btnApplyDefaults').addEventListener('click', () => applyImpDefaults(false));
  $('btnApplySelected').addEventListener('click', () => applyImpDefaults(true));

  $('chkImpAll').addEventListener('change', (e) => {
    const on = e.target.checked;
    $('impTableBody').querySelectorAll('.imp-row-chk').forEach(c => { c.checked = on; });
    updateCommitButtonCount();
  });
  $('impTableBody').addEventListener('change', (e) => {
    if (e.target.classList.contains('imp-row-chk')) updateCommitButtonCount();
  });
  $('impTableBody').addEventListener('click', (e) => {
    if (!e.target.closest('.imp-play')) return;
    const tr = e.target.closest('tr[data-idx]');
    const base = tr ? state.probedEntries[Number(tr.dataset.idx)] : null;
    if (base) openPreview({ ...base, canal: tr.querySelector('.imp-row-canal')?.value || 'Novo' });
  });

  $('btnCommitImport').addEventListener('click', async () => {
    const items = [];
    $('impTableBody').querySelectorAll('tr').forEach((tr) => {
      if (!tr.querySelector('.imp-row-chk').checked) return;
      const base = state.probedEntries[Number(tr.dataset.idx)];
      if (!base) return;
      const hrs = [...tr.querySelectorAll('.imp-row-hr:checked')].map(i => i.value);
      const titleEl = tr.querySelector('.imp-row-title');
      const durEl = tr.querySelector('.imp-row-dur');
      const chEl = tr.querySelector('.imp-row-channel');
      const parsedDur = durEl ? parseDurationInput(durEl.value) : null;
      items.push({
        ...base,
        title: titleEl ? (titleEl.value.trim() || base.title) : base.title,
        channel: chEl ? chEl.value.trim() : base.channel,
        duration: parsedDur ? parsedDur.duration : base.duration,
        duration_string: parsedDur ? parsedDur.duration_string : base.duration_string,
        canal: tr.querySelector('.imp-row-canal').value,
        dia: tr.querySelector('.imp-row-dia').value,
        show_name: tr.querySelector('.imp-row-show').value.trim(),
        horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
        kids: tr.querySelector('.imp-row-kids').checked,
        musica: tr.querySelector('.imp-row-mus').checked,
      });
    });
    if (!items.length) return;
    const btn = $('btnCommitImport');
    const st = $('impCommitStatus');
    btn.disabled = true;
    btn.textContent = 'Salvando...';
    st.hidden = true;
    try {
      const r = await fetch('/api/lista/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao salvar');
      $('importUrls').value = '';
      closeModal('importModal');
      await fetchCatalog();
    } catch (err) {
      st.className = 'import-status err';
      st.hidden = false;
      st.textContent = 'Erro ao adicionar: ' + err.message;
      updateCommitButtonCount();
    }
  });

  // Filtros
  let searchT = null;
  $('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchT);
    searchT = setTimeout(() => {
      state.filters.search = e.target.value;
      state.page = 1;
      applyFiltersAndSort();
    }, 150);
  });
  if ($('btnGradeRegex')) {
    $('btnGradeRegex').addEventListener('click', () => {
      state.filters.searchRegex = !state.filters.searchRegex;
      $('btnGradeRegex').classList.toggle('active', state.filters.searchRegex);
      $('btnGradeRegex').setAttribute('aria-pressed', String(state.filters.searchRegex));
      state.page = 1;
      applyFiltersAndSort();
    });
  }

  bindDurationPopover({
    btnId: 'btnGradeDurOpen',
    popId: 'gradeDurPopover',
    minId: 'gradeDurMin',
    maxId: 'gradeDurMax',
    applyId: 'btnGradeDurApply',
    onApply: (spec) => {
      if (!state.filters.durations.some(e => e.val === spec)) {
        state.filters.durations.push({ val: spec, neg: false });
        state.page = 1;
        applyFiltersAndSort();
      }
    }
  });

  const bindAdder = (selectId, filterKey) => {
    $(selectId).addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && !state.filters[filterKey].some(x => x.val === val)) {
        state.filters[filterKey].push({ val, neg: false });
        state.page = 1;
        applyFiltersAndSort();
      }
      e.target.value = '';
    });
  };
  bindAdder('addCanalFilter', 'canais');
  bindAdder('addDiaFilter', 'dias');
  bindAdder('addHorarioFilter', 'horarios');
  bindAdder('addFlagFilter', 'flags');
  bindAdder('addTipoFilter', 'tipos');

  $('activePills').addEventListener('click', (e) => {
    const rmBtn = e.target.closest('button.pill-rm[data-cat]');
    if (rmBtn) {
      e.stopPropagation();
      const { cat, val } = rmBtn.dataset;
      state.filters[cat] = state.filters[cat].filter(x => x.val !== val);
      state.page = 1;
      applyFiltersAndSort();
      return;
    }
    const pill = e.target.closest('.pill[data-cat]');
    if (pill) {
      const { cat, val } = pill.dataset;
      const item = state.filters[cat].find(x => x.val === val);
      if (item) {
        item.neg = !item.neg;
        state.page = 1;
        applyFiltersAndSort();
      }
    }
  });

  $('btnClearFilters').addEventListener('click', () => {
    state.filters = {
      search: '', searchRegex: state.filters.searchRegex, durations: [],
      canais: [], dias: [], horarios: [], flags: [], tipos: [], programas: [], ytChannels: [], sources: [], deadOnly: false
    };
    $('searchInput').value = '';
    setSearchErrorUI($('searchInput'), null);
    $('addProgramaFilter').value = '';
    if ($('addYtChanFilter')) $('addYtChanFilter').value = '';
    if ($('btnDeadOnly')) $('btnDeadOnly').classList.remove('active');
    state.page = 1;
    applyFiltersAndSort();
  });

  // Checar Erros
  let deadPollTimer = null;
  function renderDeadStatus(st) {
    state.deadIds = new Set(st.deadIds || []);
    state.deadReasons = (st.reasons && typeof st.reasons === 'object') ? st.reasons : {};
    const btnOnly = $('btnDeadOnly');
    if (state.deadIds.size > 0) {
      btnOnly.hidden = false;
      btnOnly.textContent = `Erros (${state.deadIds.size})`;
    } else {
      btnOnly.hidden = true;
      state.filters.deadOnly = false;
      btnOnly.classList.remove('active');
    }
    const banner = $('deadCheckBanner');
    if (st.running) {
      banner.hidden = false;
      banner.innerHTML = `<span>Verificando vídeos no YouTube: ${st.checked} / ${st.total} · ${st.deadCount} erro(s) até agora...</span>`
        + `<button type="button" class="btn-icon dead-cancel-btn" id="btnCancelDeadCheck" title="Interromper e salvar erros encontrados" aria-label="Interromper checagem">✕</button>`;
      $('btnDeadCheck').disabled = true;
    } else {
      $('btnDeadCheck').disabled = false;
      banner.hidden = true;
      banner.innerHTML = '';
    }
    applyFiltersAndSort();
  }
  async function pollDeadCheck() {
    try {
      const r = await fetch('/api/lista/dead-check', { cache: 'no-store' });
      const st = await r.json();
      renderDeadStatus(st);
      if (!st.running && deadPollTimer) { clearInterval(deadPollTimer); deadPollTimer = null; }
    } catch (e) {}
  }
  pollDeadCheck();
  $('deadCheckBanner').addEventListener('click', async (e) => {
    if (!e.target.closest('#btnCancelDeadCheck')) return;
    const btn = e.target.closest('#btnCancelDeadCheck');
    btn.disabled = true;
    await fetch('/api/lista/dead-check', { method: 'DELETE' });
    await pollDeadCheck();
  });
  $('btnDeadCheck').addEventListener('click', () => {
    openConfirmDialog({
      title: 'Checar Erros',
      message: 'Deseja verificar no YouTube quais vídeos do catálogo estão indisponíveis ou com erro de embed?',
      confirmText: 'Iniciar checagem',
      confirmClass: 'btn-pri',
      onConfirm: async () => {
        await fetch('/api/lista/dead-check', { method: 'POST' });
        await pollDeadCheck();
        if (!deadPollTimer) deadPollTimer = setInterval(pollDeadCheck, 1500);
      }
    });
  });
  $('btnDeadOnly').addEventListener('click', () => {
    state.filters.deadOnly = !state.filters.deadOnly;
    $('btnDeadOnly').classList.toggle('active', state.filters.deadOnly);
    state.page = 1;
    applyFiltersAndSort();
  });

  // Sort
  document.querySelectorAll('#videosTable thead th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.sort;
      if (state.sort.key === k) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort.key = k; state.sort.dir = 'asc'; }
      applyFiltersAndSort();
    });
  });

  // Paginação
  $('pageSizeSelect').addEventListener('change', (e) => {
    state.pageSize = Number(e.target.value) || 50;
    state.page = 1;
    renderTable();
  });
  $('btnPrevPage').addEventListener('click', () => { if (state.page > 1) { state.page--; renderTable(); } });
  $('btnNextPage').addEventListener('click', () => {
    const max = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    if (state.page < max) { state.page++; renderTable(); }
  });

  // Seleção e Ações da tabela
  $('chkPage').addEventListener('change', (e) => {
    const on = e.target.checked;
    currentPageItems().forEach(it => { if (on) state.selected.add(it.key); else state.selected.delete(it.key); });
    renderTable();
    renderBulkBar();
  });

  $('btnSelectAllFiltered').addEventListener('click', () => {
    state.filtered.forEach(it => state.selected.add(it.key));
    renderTable();
    renderBulkBar();
  });

  $('tableBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    const item = state.items.find(x => x.key === key);
    if (e.target.classList.contains('row-chk')) {
      if (e.target.checked) state.selected.add(key); else state.selected.delete(key);
      tr.classList.toggle('selected', e.target.checked);
      renderBulkBar();
      renderTable();
      return;
    }
    if (e.target.closest('.act-play') && item) openPreview(item);
    else if (e.target.closest('.act-edit')) openEditModal([key]);
    else if (e.target.closest('.act-del')) openDeleteModal([key]);
  });

  // Bulk bar
  $('btnClearSelection').addEventListener('click', () => { state.selected.clear(); renderTable(); renderBulkBar(); });
  $('btnBulkEdit').addEventListener('click', () => { if (state.selected.size) openEditModal([...state.selected]); });
  $('btnBulkDelete').addEventListener('click', () => { if (state.selected.size) openDeleteModal([...state.selected]); });

  // Interações de "— Manter atual —" no modal de edição
  $('editCanal').addEventListener('change', (e) => e.target.classList.toggle('is-keep', !e.target.value));
  $('editDia').addEventListener('change', (e) => e.target.classList.toggle('is-keep', !e.target.value));
  $('editShow').addEventListener('input', (e) => {
    e.target.dataset.touched = '1';
    e.target.classList.remove('is-keep');
  });

  // Toggle das pills no Modal Editar Vídeos
  $('editForm').addEventListener('click', (e) => {
    const pill = e.target.closest('.edit-pill');
    if (!pill) return;
    const isMulti = pill.dataset.multi === '1';
    const cur = pill.dataset.state || 'no';
    if (isMulti) {
      pill.dataset.state = cur === 'keep' ? 'yes' : (cur === 'yes' ? 'no' : 'keep');
    } else {
      pill.dataset.state = cur === 'yes' ? 'no' : 'yes';
    }
  });

  // Salvar edição (único ou lote)
  $('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = {};
    if ($('editCanal').value) patch.canal = $('editCanal').value;
    if ($('editDia').value) patch.dia = $('editDia').value;
    if (state.editKeys.length === 1 || $('editShow').dataset.touched === '1') {
      patch.show_name = $('editShow').value.trim();
    }
    const tipoVal = $('editTipo').value;
    if (tipoVal !== '__keep__') {
      patch.tipo = tipoVal;
    }
    const applyShowTipo = $('editTipoApplyShow').checked && tipoVal !== '__keep__';
    const kidsState = $('editKids').dataset.state;
    const musicaState = $('editMusica').dataset.state;
    if (kidsState !== 'keep') patch.kids = kidsState === 'yes';
    if (musicaState !== 'keep') patch.musica = musicaState === 'yes';

    const hrPills = [...$('editHorarios').querySelectorAll('.edit-pill')];
    const hasKeep = hrPills.some(p => p.dataset.state === 'keep');
    if (hasKeep) {
      const add = hrPills.filter(p => p.dataset.state === 'yes').map(p => p.dataset.hr);
      const remove = hrPills.filter(p => p.dataset.state === 'no').map(p => p.dataset.hr);
      if (add.length || remove.length) patch.horariosDelta = { add, remove };
    } else {
      const hs = hrPills.filter(p => p.dataset.state === 'yes').map(p => p.dataset.hr);
      if (hs.length) patch.horarios = hs;
    }

    if (!Object.keys(patch).length && !applyShowTipo) return closeModal('editModal');
    const btn = $('btnSaveEdit');
    btn.disabled = true;
    try {
      if (Object.keys(patch).length) {
        const r = await fetch('/api/lista/bulk', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keys: state.editKeys, patch })
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao salvar');
      }
      if (applyShowTipo) {
        const showNames = patch.show_name !== undefined
          ? (patch.show_name ? [patch.show_name] : [])
          : [...new Set(state.editKeys.map(k => (state.items.find(x => x.key === k) || {}).show_name || '').map(s => s.trim()).filter(Boolean))];
        if (showNames.length) {
          const map = {};
          showNames.forEach(sn => { map[sn] = tipoVal; });
          const r2 = await fetch('/api/lista/show-types', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ map })
          });
          const j2 = await r2.json();
          if (!r2.ok || !j2.ok) throw new Error(j2.erro || 'Erro ao salvar tipo do programa');
        }
      }
      state.selected.clear();
      closeModal('editModal');
      await fetchCatalog();
    } catch (err) {
      alert('Erro ao salvar: ' + err.message);
    } finally {
      btn.disabled = false;
      if (secBtn) secBtn.disabled = false;
    }
  });

  // Confirmar exclusão (Grade ou customizado das abas Fontes/Revisão/Canais)
  $('btnSecondaryDelete').addEventListener('click', async () => {
    if (typeof customSecondaryFn !== 'function') return;
    const secBtn = $('btnSecondaryDelete');
    const mainBtn = $('btnConfirmDelete');
    secBtn.disabled = true;
    mainBtn.disabled = true;
    try {
      await customSecondaryFn();
      resetSecondaryDeleteBtn();
      customConfirmFn = null;
      closeModal('deleteModal');
    } catch (err) {
      alert('Erro: ' + err.message);
    } finally {
      secBtn.disabled = false;
      mainBtn.disabled = false;
    }
  });

  $('btnConfirmDelete').addEventListener('click', async () => {
    const btn = $('btnConfirmDelete');
    const secBtn = $('btnSecondaryDelete');
    btn.disabled = true;
    if (secBtn) secBtn.disabled = true;
    try {
      if (typeof customConfirmFn === 'function') {
        await customConfirmFn();
        customConfirmFn = null;
        resetSecondaryDeleteBtn();
        closeModal('deleteModal');
      } else {
        const r = await fetch('/api/lista/bulk', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keys: state.deleteKeys })
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao excluir');
        state.deleteKeys.forEach(k => state.selected.delete(k));
        closeModal('deleteModal');
        await fetchCatalog();
        await pollDeadCheck();
      }
    } catch (err) {
      alert('Erro ao excluir: ' + err.message);
    } finally {
      btn.disabled = false;
      if (secBtn) secBtn.disabled = false;
    }
  });

  // Ações rápidas da Revisão dentro do Modal Preview
  function readPreviewRevPayload(baseItem) {
    const hrs = [...$('prevRevHorarios').querySelectorAll('input:checked')].map(i => i.value);
    return {
      ...baseItem,
      canal: $('prevRevCanal').value,
      dia: $('prevRevDia').value,
      show_name: $('prevRevShow').value.trim(),
      tipo: $('prevRevTipo') ? $('prevRevTipo').value : (baseItem.tipo || ''),
      horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
      kids: $('prevRevKids').checked,
      musica: $('prevRevMusica').checked,
    };
  }
  $('btnPrevRevApprove').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onApprove) return;
    try {
      await h.onApprove(readPreviewRevPayload(h.initialData || {}));
      closeModal('previewModal');
    } catch (err) {
      alert('Erro na revisão: ' + err.message);
    }
  });
  $('btnPrevRevIgnore').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onIgnore) return;
    try {
      await h.onIgnore();
      closeModal('previewModal');
    } catch (err) {
      alert('Erro na revisão: ' + err.message);
    }
  });
  $('btnPrevRevDel').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onDelete) return;
    closeModal('previewModal');
    await h.onDelete();
  });

  // Aba Canais (sort, paginação, pills, métricas e edição via lápis)
  const canaisState = {
    items: [],
    search: '',
    status: 'all',
    editingCanal: null,
    sort: { key: 'numero', dir: 'asc' },
    page: 1,
    pageSize: 50,
  };

  function formatHours(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    if (!s) return '—';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function buildCanaisMetrics() {
    const map = new Map();
    const dias = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
    for (const it of state.items) {
      let m = map.get(it.canal);
      if (!m) {
        m = {
          progs: new Set(),
          dur: 0,
          hrs: { MANHA: 0, TARDE: 0, NOITE: 0, MADRUGADA: 0 },
          dias: { DOM: 0, SEG: 0, TER: 0, QUA: 0, QUI: 0, SEX: 0, SAB: 0 },
          dead: 0,
          vinhetas: 0
        };
        map.set(it.canal, m);
      }
      if (it.show_name) m.progs.add(it.show_name.trim());
      m.dur += Number(it.duration) || 0;
      for (const h of (it.horarios || [])) {
        if (m.hrs[h] !== undefined) m.hrs[h]++;
      }
      for (const d of dias) {
        if (dayMatches(it.dia, d)) m.dias[d]++;
      }
      if (state.deadIds.has(it.id)) m.dead++;
      if (it.effectiveTipo === 'vinheta') m.vinhetas++;
    }
    return map;
  }

  function renderCanaisTab() {
    const tbody = $('canaisListBody');
    if (!tbody) return;
    const metrics = buildCanaisMetrics();
    const q = canaisState.search.trim();
    const compiledCanais = compileSearch(q, !!canaisState.searchRegex);
    setSearchErrorUI($('canaisSearchInput'), compiledCanais.error);
    const stFilter = canaisState.status;

    const list = canaisState.items
      .map((c) => {
        const m = metrics.get(c.canal);
        return {
          ...c,
          programas: m ? m.progs.size : 0,
          totalDuration: m ? m.dur : 0,
          hrs: m ? m.hrs : { MANHA: 0, TARDE: 0, NOITE: 0, MADRUGADA: 0 },
          dias: m ? m.dias : { DOM: 0, SEG: 0, TER: 0, QUA: 0, QUI: 0, SEX: 0, SAB: 0 },
          deadCount: m ? m.dead : 0,
          vinhetas: m ? m.vinhetas : 0,
        };
      })
      .filter((c) => {
        const ativo = c.ativo !== false;
        if (stFilter === 'active' && !ativo) return false;
        if (stFilter === 'inactive' && ativo) return false;
        if (q) {
          const hay = `${c.canal || ''} ${c.numero ?? ''}`;
          if (!compiledCanais.match(hay)) return false;
        }
        return true;
      });

    const { key, dir } = canaisState.sort;
    const mul = dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (key === 'numero') {
        const na = a.numero !== null && a.numero !== undefined && a.numero !== '' ? Number(a.numero) : 999999;
        const nb = b.numero !== null && b.numero !== undefined && b.numero !== '' ? Number(b.numero) : 999999;
        if (na !== nb) return (na - nb) * mul;
        return ptCollator.compare(String(a.canal || ''), String(b.canal || '')) * mul;
      }
      if (key === 'count' || key === 'programas' || key === 'totalDuration' || key === 'deadCount' || key === 'vinhetas') {
        return ((a[key] || 0) - (b[key] || 0)) * mul;
      }
      if (key === 'ativo') return ((a.ativo !== false ? 1 : 0) - (b.ativo !== false ? 1 : 0)) * mul;
      return ptCollator.compare(String(a.canal || ''), String(b.canal || '')) * mul;
    });

    document.querySelectorAll('#canaisTable thead th[data-csort]').forEach((th) => {
      const ind = th.querySelector('.sort-ind');
      if (th.dataset.csort === key) {
        th.classList.add('sorted');
        if (ind) ind.textContent = dir === 'asc' ? '▲' : '▼';
      } else {
        th.classList.remove('sorted');
        if (ind) ind.textContent = '';
      }
    });

    const total = list.length;
    const maxPage = Math.max(1, Math.ceil(total / canaisState.pageSize));
    if (canaisState.page > maxPage) canaisState.page = maxPage;
    const start = (canaisState.page - 1) * canaisState.pageSize;
    const pageItems = list.slice(start, start + canaisState.pageSize);

    $('canaisPageInfo').textContent = `${total} ${total === 1 ? 'canal' : 'canais'}`;
    $('canaisPageIndicator').textContent = `${canaisState.page} / ${maxPage}`;
    $('btnCanaisPrevPage').disabled = canaisState.page <= 1;
    $('btnCanaisNextPage').disabled = canaisState.page >= maxPage;

    if (!pageItems.length) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty-cell">Nenhum canal encontrado.</td></tr>';
      return;
    }

    const slotCls = (n, avg) => {
      if (n === 0) return ' off';
      const ratio = avg > 0 ? n / avg : 0;
      if (ratio < 0.5) return ' crit';
      if (ratio < 0.85) return ' low';
      return '';
    };
    const diasHtml = (dias, totalCount) => {
      const keys = [['DOM', 'D'], ['SEG', 'S'], ['TER', 'T'], ['QUA', 'Q'], ['QUI', 'Q'], ['SEX', 'S'], ['SAB', 'S']];
      const avg = keys.reduce((s, [k]) => s + (dias[k] || 0), 0) / 7;
      return keys.map(([k, lbl]) => {
        const n = dias[k] || 0;
        const pct = totalCount > 0 ? Math.round((n / totalCount) * 100) : 0;
        return `<span class="cov-badge${slotCls(n, avg)}" title="${k}: ${n} vídeo(s) (${pct}%)">${lbl}</span>`;
      }).join('');
    };
    const covHtml = (hrs, totalCount) => {
      const keys = [['MANHA', 'M'], ['TARDE', 'T'], ['NOITE', 'N'], ['MADRUGADA', 'Md']];
      const avg = keys.reduce((s, [k]) => s + (hrs[k] || 0), 0) / 4;
      return keys.map(([k, lbl]) => {
        const n = hrs[k] || 0;
        const pct = totalCount > 0 ? Math.round((n / totalCount) * 100) : 0;
        return `<span class="cov-badge${slotCls(n, avg)}" title="${k}: ${n} vídeo(s) (${pct}%)">${lbl}</span>`;
      }).join('');
    };

    tbody.innerHTML = pageItems.map((c) => {
      const isEditing = canaisState.editingCanal === c.canal;
      const canalCell = isEditing
        ? `<input type="text" class="ch-edit-name ch-inline-input" value="${esc(c.canal)}">`
        : `<span class="badge ${canalClass(c.canal)}">${esc(c.canal)}</span>`;
      const numCell = isEditing
        ? `<input type="number" class="ch-edit-num ch-num-input" value="${c.numero ?? ''}" min="1" max="999" placeholder="—">`
        : (c.numero ?? '—');
      const curAgr = String(c.agregadorTipo || '').trim().toLowerCase();
      const agrOpts = Object.entries(TIPO_LABELS)
        .filter(([k]) => k !== 'comercial' && k !== 'vinheta')
        .map(([k, lbl]) => `<option value="${esc(k)}" ${curAgr === k ? 'selected' : ''}>${esc(lbl)}</option>`)
        .join('');
      const agrCell = isEditing
        ? `<select class="ch-edit-agregador ch-inline-input" style="max-width:115px"><option value="">Nenhum</option>${agrOpts}</select>`
        : (curAgr
            ? `<span class="badge" style="background:rgba(167,139,250,0.16);color:#c4b5fd;border:1px solid rgba(167,139,250,0.35);font-size:11px" title="Agrega automaticamente todos os vídeos do tipo ${esc(TIPO_LABELS[curAgr] || curAgr)}">${esc(TIPO_LABELS[curAgr] || curAgr)}</span>`
            : '—');
      const deadCell = c.deadCount > 0
        ? `<button type="button" class="title-link ch-filter-dead" style="color:#fca5a5" title="Ver erros de ${esc(c.canal)}">${c.deadCount}</button>`
        : '0';
      const actionsCell = isEditing
        ? `<button type="button" class="btn-icon ch-save" title="Salvar alterações">💾</button>
           <button type="button" class="btn-icon ch-cancel" title="Cancelar">✕</button>`
        : `<button type="button" class="btn-icon ch-edit-btn" title="Editar canal">✎</button>
           <button type="button" class="btn-icon ch-del" title="Excluir canal">🗑</button>`;
      return `<tr data-canal="${esc(c.canal)}">
        <td><input type="checkbox" class="ch-edit-ativo" ${c.ativo !== false ? 'checked' : ''} title="Ativar/desativar canal na TV"></td>
        <td>${canalCell}</td>
        <td>${numCell}</td>
        <td>${agrCell}</td>
        <td><button type="button" class="title-link ch-filter-videos" title="Filtrar Grade Atual por ${esc(c.canal)}">${c.count || 0}</button></td>
        <td>${deadCell}</td>
        <td>${formatHours(c.totalDuration)}</td>
        <td><div class="cov-badges">${diasHtml(c.dias, c.count || 0)}</div></td>
        <td><div class="cov-badges">${covHtml(c.hrs, c.count || 0)}</div></td>
        <td>${c.programas}</td>
        <td>${c.vinhetas}</td>
        <td class="col-actions" style="white-space:nowrap">${actionsCell}</td>
      </tr>`;
    }).join('');
  }

  async function loadCanaisTab() {
    const tbody = $('canaisListBody');
    if (tbody && !canaisState.items.length) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty-cell">Carregando canais...</td></tr>';
    }
    try {
      const r = await fetch('/api/canais', { cache: 'no-store' });
      const j = await r.json();
      canaisState.items = j.channels || [];
      if ($('tabBadgeCanais')) $('tabBadgeCanais').textContent = canaisState.items.length;
      renderCanaisTab();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="11" class="empty-cell">Erro: ${esc(err.message)}</td></tr>`;
    }
  }
  window._loadCanaisTab = loadCanaisTab;

  document.querySelectorAll('#canaisTable thead th[data-csort]').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.csort;
      if (canaisState.sort.key === k) {
        canaisState.sort.dir = canaisState.sort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        canaisState.sort = { key: k, dir: 'asc' };
      }
      renderCanaisTab();
    });
  });

  if ($('canaisSearchInput')) {
    $('canaisSearchInput').addEventListener('input', (e) => {
      canaisState.search = e.target.value;
      canaisState.page = 1;
      renderCanaisTab();
    });
  }
  if ($('btnCanaisRegex')) {
    $('btnCanaisRegex').addEventListener('click', () => {
      canaisState.searchRegex = !canaisState.searchRegex;
      $('btnCanaisRegex').classList.toggle('active', canaisState.searchRegex);
      $('btnCanaisRegex').setAttribute('aria-pressed', String(canaisState.searchRegex));
      canaisState.page = 1;
      renderCanaisTab();
    });
  }
  if ($('canaisStatusPills')) {
    $('canaisStatusPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.status-pill[data-status]');
      if (!btn) return;
      canaisState.status = btn.dataset.status;
      canaisState.page = 1;
      $('canaisStatusPills').querySelectorAll('.status-pill').forEach(b => b.classList.toggle('active', b === btn));
      renderCanaisTab();
    });
  }
  if ($('canaisPageSizeSelect')) {
    $('canaisPageSizeSelect').addEventListener('change', (e) => {
      canaisState.pageSize = Number(e.target.value) || 50;
      canaisState.page = 1;
      renderCanaisTab();
    });
  }
  if ($('btnCanaisPrevPage')) {
    $('btnCanaisPrevPage').addEventListener('click', () => {
      if (canaisState.page > 1) { canaisState.page--; renderCanaisTab(); }
    });
  }
  if ($('btnCanaisNextPage')) {
    $('btnCanaisNextPage').addEventListener('click', () => {
      canaisState.page++;
      renderCanaisTab();
    });
  }

  $('newCanalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const canal = $('newCanalNome').value.trim();
    const numRaw = $('newCanalNumero').value.trim();
    const numero = numRaw === '' ? null : Number(numRaw);
    const ativo = true;
    if (!canal) return;
    try {
      const r = await fetch('/api/canais', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canal, numero, ativo })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao criar canal');
      $('newCanalNome').value = '';
      $('newCanalNumero').value = '';
      await loadCanaisTab();
      await fetchCatalog();
    } catch (err) {
      alert(err.message);
    }
  });

  $('canaisListBody').addEventListener('change', async (e) => {
    if (!e.target.classList.contains('ch-edit-ativo')) return;
    const tr = e.target.closest('tr[data-canal]');
    if (!tr) return;
    const orig = tr.dataset.canal;
    const ativo = e.target.checked;
    try {
      const r = await fetch('/api/canais/' + encodeURIComponent(orig), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao atualizar status');
      const item = canaisState.items.find(x => x.canal === orig);
      if (item) item.ativo = ativo;
      await fetchCatalog();
    } catch (err) {
      e.target.checked = !ativo;
      alert(err.message);
    }
  });

  $('canaisListBody').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-canal]');
    if (!tr) return;
    const orig = tr.dataset.canal;
    if (e.target.closest('.ch-filter-videos')) {
      state.filters.canais = [{ val: orig, neg: false }];
      state.filters.deadOnly = false;
      if ($('btnDeadOnly')) $('btnDeadOnly').classList.remove('active');
      state.page = 1;
      applyFiltersAndSort();
      if (typeof window.TV90_SWITCH_TAB === 'function') window.TV90_SWITCH_TAB('grade');
      return;
    }
    if (e.target.closest('.ch-filter-dead')) {
      state.filters.canais = [{ val: orig, neg: false }];
      state.filters.deadOnly = true;
      if ($('btnDeadOnly')) $('btnDeadOnly').classList.add('active');
      state.page = 1;
      applyFiltersAndSort();
      if (typeof window.TV90_SWITCH_TAB === 'function') window.TV90_SWITCH_TAB('grade');
      return;
    }
    if (e.target.closest('.ch-edit-btn')) {
      canaisState.editingCanal = orig;
      renderCanaisTab();
      const inp = $('canaisListBody').querySelector('.ch-edit-name');
      if (inp) inp.focus();
      return;
    }
    if (e.target.closest('.ch-cancel')) {
      canaisState.editingCanal = null;
      renderCanaisTab();
      return;
    }
    if (e.target.closest('.ch-save')) {
      const canal = tr.querySelector('.ch-edit-name').value.trim();
      const numRaw = tr.querySelector('.ch-edit-num').value.trim();
      const numero = numRaw === '' ? null : Number(numRaw);
      const ativo = tr.querySelector('.ch-edit-ativo').checked;
      const agregadorEl = tr.querySelector('.ch-edit-agregador');
      const agregadorTipo = agregadorEl ? agregadorEl.value : undefined;
      try {
        const r = await fetch('/api/canais/' + encodeURIComponent(orig), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ canal, numero, ativo, agregadorTipo })
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao atualizar canal');
        canaisState.editingCanal = null;
        await loadCanaisTab();
        await fetchCatalog();
      } catch (err) {
        alert(err.message);
      }
    } else if (e.target.closest('.ch-del')) {
      const chInfo = canaisState.items.find(x => x.canal === orig);
      const count = chInfo ? (Number(chInfo.count) || 0) : 0;
      const runChannelDelete = async (actionQuery) => {
        const qs = actionQuery ? `?videosAction=${encodeURIComponent(actionQuery)}` : '';
        const r = await fetch('/api/canais/' + encodeURIComponent(orig) + qs, { method: 'DELETE' });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao excluir canal');
        canaisState.editingCanal = null;
        await loadCanaisTab();
        await fetchCatalog();
      };

      if (count > 0 && orig !== 'UNKNOWN') {
        openConfirmDialog({
          title: `Excluir canal "${orig}"`,
          message: `O canal "${orig}" possui ${count} vídeo(s). Você deseja mover esses vídeos para UNKNOWN ou excluir o canal junto com todos os seus vídeos?`,
          secondaryText: 'Mover p/ UNKNOWN',
          secondaryClass: 'btn-pri',
          onSecondary: () => runChannelDelete('move'),
          confirmText: 'Excluir canal e vídeos',
          confirmClass: 'btn-danger',
          onConfirm: () => runChannelDelete('delete')
        });
      } else if (count > 0 && orig === 'UNKNOWN') {
        openConfirmDialog({
          title: 'Excluir canal UNKNOWN',
          message: `O canal UNKNOWN possui ${count} vídeo(s). Deseja excluir o canal e apagar definitivamente esses ${count} vídeo(s)?`,
          confirmText: 'Excluir canal e vídeos',
          confirmClass: 'btn-danger',
          onConfirm: () => runChannelDelete('delete')
        });
      } else {
        window.TV90_MGR.confirmDelete(
          `Tem certeza que deseja excluir o canal "${orig}"? (Nenhum vídeo vinculado)`,
          () => runChannelDelete('')
        );
      }
    }
  });

  // Fechar modais (apenas botão fechar/cancelar ou Esc) e dropdown
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!expMenu.hidden) { expMenu.hidden = true; expBtn.setAttribute('aria-expanded', 'false'); }
      ['sourceModal', 'globalRulesModal', 'syncLogModal', 'fileImportModal', 'importModal', 'previewModal', 'editModal', 'deleteModal'].forEach(id => {
        if (!$(id).hidden) closeModal(id);
      });
    }
  });
});

window.TV90_MGR = {
  esc,
  canalClass,
  horarioClass,
  horarioShort,
  diaClass,
  ytChannelUrl,
  openPreview,
  openModal,
  closeModal,
  renderBulkBar,
  attachAutocomplete,
  compileSearch,
  matchPillFilter,
  durationMatches,
  formatDurLabel,
  setSearchErrorUI,
  bindDurationPopover,
  dayMatches,
  flagMatches,
  flagPillClass,
  getProgramas: () => state.programas,
  getChannels: () => state.channels,
  getItems: () => state.items,
  openGradeWithSource(sourceId, sourceName) {
    if (!sourceId) return;
    state.filters.sources = [{ val: sourceId, label: sourceName || sourceId, neg: false }];
    state.filters.deadOnly = false;
    if ($('btnDeadOnly')) $('btnDeadOnly').classList.remove('active');
    state.page = 1;
    applyFiltersAndSort();
    if (typeof window.TV90_SWITCH_TAB === 'function') window.TV90_SWITCH_TAB('grade');
  },
  refreshCatalog: fetchCatalog,
  loadCanaisTab: () => window._loadCanaisTab && window._loadCanaisTab(),
  confirmDelete(message, onConfirm) {
    resetSecondaryDeleteBtn();
    const h3 = document.querySelector('#deleteModal .modal-head h3');
    if (h3) h3.textContent = 'Confirmar exclusão';
    const btn = $('btnConfirmDelete');
    btn.textContent = 'Excluir definitivamente';
    btn.className = 'btn btn-danger';
    $('deleteMessage').textContent = message;
    customConfirmFn = onConfirm;
    openModal('deleteModal');
  }
};
