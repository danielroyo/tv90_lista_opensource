import { apiPost } from '../core/api.js';
import { emit, on, state } from '../core/state.js';
import { $, debounce, esc, normStr, ptCollator, safeHttpUrl } from '../utils/dom.js';
import { compileSearch, setSearchErrorUI } from '../utils/filters.js';
import { syncSelectionUI } from '../utils/table.js';
import { openPreview } from '../modals/commonModals.js';

const sState = {
  query: '',
  items: [],
  itemsByKey: new Map(),
  filtered: [],
  selected: new Set(),
  embedMap: {},
  loading: false,
  checkingEmbed: false,
  page: 1,
  pageSize: 50,
  sortBy: null,
  sortDir: 'asc',
  filters: {
    search: '',
    searchRegex: false,
    durations: [],
    types: [],
    statuses: [],
    channels: [],
    hideKnown: false,
    hideBlocked: false
  }
};

function itemKey(it) {
  return `${it.type}:${it.id}`;
}

function currentSearchPageItems() {
  const start = (sState.page - 1) * sState.pageSize;
  return sState.filtered.slice(start, start + sState.pageSize);
}

function matchesDuration(it, durations) {
  if (!durations.length) return true;
  if (it.type !== 'video') return false;
  const mins = (Number(it.duration) || 0) / 60;
  return durations.some(d => (d.min === null || mins >= d.min) && (d.max === null || mins <= d.max));
}

function updateBadge() {
  const b = $('tabBadgeBuscar');
  if (b) b.textContent = String(sState.items.length);
}

function updateBlockedButton() {
  const btn = $('btnYtHideBlocked');
  if (!btn) return;
  const blockedCount = sState.items.filter((it) => {
    if (it.type !== 'video') return false;
    const em = sState.embedMap[it.id];
    return em === 'EMBED_BLOCKED' || em === 'OFFLINE';
  }).length;
  const checkedAny = Object.keys(sState.embedMap).length > 0;
  btn.hidden = !checkedAny;
  btn.textContent = `Ocultar bloqueados (${blockedCount})`;
  btn.setAttribute('aria-pressed', sState.filters.hideBlocked ? 'true' : 'false');
}

export function renderBuscarBulkBar() {
  const bar = $('ytBulkBar');
  if (!bar) return;
  const isTabActive = state.activeTab === 'buscar';
  if (!isTabActive || !sState.selected.size) {
    bar.hidden = true;
    return;
  }
  const selItems = [];
  for (const k of sState.selected) {
    const it = sState.itemsByKey.get(k);
    if (it) selItems.push(it);
  }
  const nVid = selItems.filter(it => it.type === 'video').length;
  const nSrc = selItems.length - nVid;
  $('ytBulkCount').textContent = `${selItems.length} selecionado${selItems.length === 1 ? '' : 's'}`;

  const parts = [];
  if (nVid) parts.push(`${nVid} vídeo${nVid === 1 ? '' : 's'} → Revisão`);
  if (nSrc) parts.push(`${nSrc} fonte${nSrc === 1 ? '' : 's'} → Fontes`);
  $('btnYtBulkImport').textContent = `⬇ Importar (${parts.join(' · ')})`;
  bar.hidden = false;
}

function syncBuscarSelection(syncRowsDom = false) {
  const pageKeys = currentSearchPageItems().map(it => itemKey(it));
  syncSelectionUI({
    tbody: $('ytSearchBody'),
    rowKeyAttr: 'data-key',
    chkSelector: '.yt-row-chk',
    chkAllEl: $('chkYtPage'),
    pageKeys,
    selectedSet: sState.selected,
    totalFiltered: sState.filtered.length,
    bannerEl: $('ytSelectAllBanner'),
    bannerTextEl: $('ytSelectAllText'),
    selectAllBtnEl: $('btnYtSelectAllFiltered'),
    bannerTimerKey: 'buscar',
    syncRowsDom,
    onRenderBulkBar: renderBuscarBulkBar
  });
}

function renderPills() {
  const row = $('ytActivePillsRow');
  const listEl = $('ytActivePills');
  const clearBtn = $('btnYtClearFilters');
  if (!row || !listEl) return;

  const pills = [];
  const f = sState.filters;
  const typeLabels = { video: 'Vídeo', playlist: 'Playlist', channel: 'Canal' };
  const stLabels = { novo: 'Novo', grade: 'Grade', revisao: 'Revisão', ignorado: 'Ignorado', fonte: 'Fonte' };

  f.durations.forEach((d, idx) => pills.push({ label: `Duração: ${d.label}`, onRemove: () => { f.durations.splice(idx, 1); sState.page = 1; applyFilterAndSort(); } }));
  f.types.forEach((t, idx) => pills.push({ label: `Tipo: ${typeLabels[t] || t}`, onRemove: () => { f.types.splice(idx, 1); sState.page = 1; applyFilterAndSort(); } }));
  f.statuses.forEach((s, idx) => pills.push({ label: `Status: ${stLabels[s] || s}`, onRemove: () => { f.statuses.splice(idx, 1); sState.page = 1; applyFilterAndSort(); } }));
  f.channels.forEach((c, idx) => pills.push({ label: `Canal YT: ${c}`, onRemove: () => { f.channels.splice(idx, 1); sState.page = 1; applyFilterAndSort(); } }));
  if (f.hideKnown) pills.push({ label: 'Ocultar conhecidos', onRemove: () => { f.hideKnown = false; $('btnYtHideKnown').setAttribute('aria-pressed', 'false'); sState.page = 1; applyFilterAndSort(); } });
  if (f.hideBlocked) pills.push({ label: 'Ocultar bloqueados', onRemove: () => { f.hideBlocked = false; updateBlockedButton(); sState.page = 1; applyFilterAndSort(); } });

  const hasAny = pills.length > 0 || !!f.search.trim();
  row.hidden = !hasAny;
  if (clearBtn) clearBtn.hidden = !hasAny;
  listEl.innerHTML = '';
  for (const p of pills) {
    const el = document.createElement('span');
    el.className = 'pill pill-prog';
    el.innerHTML = `${esc(p.label)} <button type="button" class="pill-rm" title="Remover filtro" aria-label="Remover filtro">×</button>`;
    el.querySelector('.pill-rm').addEventListener('click', p.onRemove);
    listEl.appendChild(el);
  }
}

function renderSortIndicators() {
  document.querySelectorAll('#searchTable th[data-yt-sort]').forEach((th) => {
    const ind = th.querySelector('.sort-ind');
    if (!ind) return;
    ind.textContent = th.dataset.ytSort === sState.sortBy
      ? (sState.sortDir === 'asc' ? '▲' : '▼')
      : '';
  });
}

function renderTable() {
  const tbody = $('ytSearchBody');
  if (!tbody) return;
  renderSortIndicators();

  const total = sState.filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / sState.pageSize));
  const pageItems = currentSearchPageItems();

  if ($('ytPageInfo')) {
    $('ytPageInfo').textContent = total === sState.items.length
      ? `${total} resultado${total === 1 ? '' : 's'}`
      : `${total} de ${sState.items.length} resultados`;
  }
  if ($('ytPageIndicator')) $('ytPageIndicator').textContent = `${sState.page} / ${totalPages}`;
  if ($('btnYtPrev')) $('btnYtPrev').disabled = sState.page <= 1;
  if ($('btnYtNext')) $('btnYtNext').disabled = sState.page >= totalPages;

  if (sState.loading) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Buscando no YouTube via yt-dlp...</td></tr>';
    return;
  }
  if (!sState.items.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Digite um termo acima e clique em <strong>Buscar</strong> para pesquisar no YouTube.</td></tr>';
    return;
  }
  if (!pageItems.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Nenhum resultado corresponde aos filtros atuais.</td></tr>';
    return;
  }

  const fmtCompact = (n) => {
    const num = Number(n) || 0;
    if (num <= 0) return '—';
    if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(num);
  };

  const typeBadge = {
    video: '<span class="yt-badge yt-badge-video">Vídeo</span>',
    playlist: '<span class="yt-badge yt-badge-playlist">Playlist</span>',
    channel: '<span class="yt-badge yt-badge-channel">Canal</span>'
  };
  const stBadge = {
    novo: '<span class="yt-badge yt-st-novo">Novo</span>',
    grade: '<span class="yt-badge yt-st-grade">Grade</span>',
    revisao: '<span class="yt-badge yt-st-revisao">Revisão</span>',
    ignorado: '<span class="yt-badge yt-st-ignorado">Ignorado</span>',
    fonte: '<span class="yt-badge yt-st-fonte">Fonte</span>'
  };

  tbody.innerHTML = pageItems.map((it) => {
    const k = itemKey(it);
    const isSel = sState.selected.has(k);
    const em = it.type === 'video' ? sState.embedMap[it.id] : null;
    const isBlocked = em === 'EMBED_BLOCKED' || em === 'OFFLINE';
    let emHtml = '';
    if (em === 'EMBED_BLOCKED') emHtml = '<span class="yt-badge yt-embed-bad" title="Embed bloqueado pelo dono">Embed Blocked</span>';
    else if (em === 'OFFLINE') emHtml = '<span class="yt-badge yt-embed-bad" title="Vídeo indisponível/offline">Offline</span>';
    if (it.is_live) emHtml += '<span class="yt-badge yt-live-badge" title="Transmissão ao vivo">AO VIVO</span>';

    const titleHtml = it.type === 'video'
      ? `<button type="button" class="title-link yt-play" data-key="${esc(k)}" title="Assistir preview (ID: ${esc(it.id)})">${esc(it.title)}</button>`
      : `<a class="title-link" href="${esc(safeHttpUrl(it.url))}" target="_blank" rel="noopener noreferrer" title="Abrir no YouTube">${esc(it.title)}</a>`;

    const chanHtml = it.channel
      ? (it.channel_url
        ? `<a class="yt-chan-link" href="${esc(safeHttpUrl(it.channel_url))}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
        : esc(it.channel))
      : '—';

    const durStr = it.type === 'video' ? (it.duration_string || '—') : '—';
    const vidsStr = it.type === 'playlist' ? (it.playlist_count > 0 ? String(it.playlist_count) : '…') : '—';
    const inscrStr = it.type === 'channel' ? fmtCompact(it.follower_count) : '—';
    const viewsStr = it.type === 'video' ? fmtCompact(it.view_count) : '—';
    const actBtn = it.type === 'video'
      ? `<button type="button" class="btn btn-sec btn-sm yt-add-rev" data-key="${esc(k)}" ${it.localStatus === 'revisao' ? 'disabled' : ''}>+ Revisão</button>`
      : `<button type="button" class="btn btn-sec btn-sm yt-add-fonte" data-key="${esc(k)}">+ Fonte</button>`;

    const trCls = [isBlocked ? 'yt-row-blocked' : '', isSel ? 'selected' : ''].filter(Boolean).join(' ');
    return `<tr class="${trCls}" data-key="${esc(k)}">
      <td class="col-check"><input type="checkbox" class="yt-row-chk" data-key="${esc(k)}" ${isSel ? 'checked' : ''}></td>
      <td><div class="title-cell">${titleHtml}</div></td>
      <td>${typeBadge[it.type] || esc(it.type)}</td>
      <td class="mono">${esc(durStr)}</td>
      <td class="mono">${esc(vidsStr)}</td>
      <td class="mono">${esc(inscrStr)}</td>
      <td class="mono">${esc(viewsStr)}</td>
      <td>${chanHtml}</td>
      <td>${stBadge[it.localStatus] || esc(it.localStatus)}${emHtml}</td>
      <td class="col-actions"><div class="row-actions">${actBtn}</div></td>
    </tr>`;
  }).join('');

  syncBuscarSelection(false);
}

function applyFilterAndSort() {
  const f = sState.filters;
  const compiled = compileSearch(f.search, f.searchRegex);
  setSearchErrorUI($('ytResFilter'), compiled.error);
  const hasSearch = f.search.trim() !== '';

  const list = sState.items.filter((it) => {
    if (f.hideKnown && it.localStatus !== 'novo') return false;
    if (f.hideBlocked && it.type === 'video') {
      const em = sState.embedMap[it.id];
      if (em === 'EMBED_BLOCKED' || em === 'OFFLINE') return false;
    }
    if (f.types.length && !f.types.includes(it.type)) return false;
    if (f.statuses.length && !f.statuses.includes(it.localStatus)) return false;
    if (f.channels.length) {
      const chNorm = normStr(it.channel || '');
      if (!f.channels.some(c => chNorm.includes(normStr(c)))) return false;
    }
    if (!matchesDuration(it, f.durations)) return false;
    if (hasSearch && !compiled.matchNorm(it._search || '')) return false;
    return true;
  });

  if (sState.sortBy) {
    const dir = sState.sortDir === 'desc' ? -1 : 1;
    const col = sState.sortBy;
    const stOrder = { novo: 0, grade: 1, revisao: 2, ignorado: 3, fonte: 4 };
    list.sort((a, b) => {
      if (col === 'duration' || col === 'playlist_count' || col === 'follower_count' || col === 'view_count') {
        return ((Number(a[col]) || 0) - (Number(b[col]) || 0)) * dir;
      }
      if (col === 'localStatus') {
        return ((stOrder[a.localStatus] ?? 9) - (stOrder[b.localStatus] ?? 9)) * dir;
      }
      return ptCollator.compare(String(a[col] || ''), String(b[col] || '')) * dir;
    });
  }

  sState.filtered = list;
  const totalPages = Math.max(1, Math.ceil(list.length / sState.pageSize));
  if (sState.page > totalPages) sState.page = totalPages;

  renderPills();
  renderTable();
  updateBadge();
}

async function fetchPlaylistCounts() {
  const playlists = sState.items
    .filter(it => it.type === 'playlist' && it.id && it.url)
    .map(it => ({ id: it.id, url: it.url }));
  if (!playlists.length) return;
  const runQuery = sState.query;
  try {
    const j = await apiPost('/api/search/playlist-counts', { playlists });
    if (sState.query !== runQuery) return;
    const counts = j.counts || {};
    for (const it of sState.items) {
      if (it.type === 'playlist') it.playlist_count = Number(counts[it.id]) || 0;
    }
    applyFilterAndSort();
  } catch (e) {}
}

async function checkEmbeds({ silent = false } = {}) {
  if (sState.checkingEmbed) return;
  const videoIds = sState.items.filter(it => it.type === 'video' && it.id).map(it => it.id);
  if (!videoIds.length) return;
  const runQuery = sState.query;
  sState.checkingEmbed = true;
  const btn = $('btnYtCheckEmbed');
  const prevTxt = btn ? btn.textContent : 'Checar Embed';
  if (btn) { btn.disabled = true; btn.textContent = `Checando (${videoIds.length})...`; }

  try {
    const j = await apiPost('/api/search/check-embed', { ids: videoIds });
    if (sState.query !== runQuery) return;
    Object.assign(sState.embedMap, j.results || {});
    updateBlockedButton();
    applyFilterAndSort();
  } catch (err) {
    if (!silent) alert(`Erro ao checar embed: ${err.message}`);
  } finally {
    sState.checkingEmbed = false;
    if (btn) { btn.disabled = false; btn.textContent = prevTxt; }
  }
}

async function runSearch() {
  const query = ($('ytSearchQuery') ? $('ytSearchQuery').value : '').trim();
  if (!query) return;
  const type = $('ytSearchType') ? $('ytSearchType').value : 'video';
  const limit = Number($('ytSearchLimit') ? $('ytSearchLimit').value : 50) || 50;

  sState.loading = true;
  sState.query = query;
  sState.selected.clear();
  sState.embedMap = {};
  sState.filters.hideBlocked = false;
  updateBlockedButton();
  sState.page = 1;
  if ($('btnYtSearchRun')) $('btnYtSearchRun').disabled = true;
  renderTable();

  try {
    const j = await apiPost('/api/search', { query, type, limit });
    const rawItems = Array.isArray(j.items) ? j.items : [];
    const byKey = new Map();
    for (const it of rawItems) {
      it._search = normStr(`${it.title || ''} ${it.channel || ''} ${it.id || ''}`);
      byKey.set(itemKey(it), it);
    }
    sState.items = rawItems;
    sState.itemsByKey = byKey;
  } catch (err) {
    sState.items = [];
    sState.itemsByKey = new Map();
    alert(`Erro na busca: ${err.message}`);
  } finally {
    sState.loading = false;
    if ($('btnYtSearchRun')) $('btnYtSearchRun').disabled = false;
    applyFilterAndSort();
    if (sState.items.some(it => it.type === 'video')) checkEmbeds({ silent: true });
    if (sState.items.some(it => it.type === 'playlist')) fetchPlaylistCounts();
  }
}

async function importVideosToReview(videos) {
  if (!videos.length) return { added: 0, skipped: 0 };
  const sourceName = `Busca · ${sState.query || 'YouTube'}`;
  const j = await apiPost('/api/review/import', {
    sourceName,
    items: videos.map(v => ({
      id: v.id,
      title: v.title,
      duration: v.duration || 0,
      duration_string: v.duration_string || '',
      channel: v.channel || '',
      channel_url: v.channel_url || ''
    }))
  });
  for (const v of videos) {
    if (v.localStatus === 'novo') v.localStatus = 'revisao';
  }
  return { added: j.added || 0, skipped: j.skipped || 0 };
}

async function importSourcesBulk(sources) {
  let added = 0;
  for (const s of sources) {
    try {
      await apiPost('/api/fontes', {
        name: s.title || s.channel || s.url,
        url: s.url,
        enabled: false
      });
      added++;
      s.localStatus = 'fonte';
    } catch (e) {}
  }
  return added;
}

async function runBulkImport() {
  const selItems = [];
  for (const k of sState.selected) {
    const it = sState.itemsByKey.get(k);
    if (it) selItems.push(it);
  }
  if (!selItems.length) return;
  const videos = selItems.filter(it => it.type === 'video');
  const sources = selItems.filter(it => it.type !== 'video');
  const btn = $('btnYtBulkImport');
  if (btn) btn.disabled = true;

  try {
    if (videos.length) await importVideosToReview(videos);
    if (sources.length) await importSourcesBulk(sources);
    sState.selected.clear();
    emit('fontes:refresh');
    emit('review:refresh');
    applyFilterAndSort();
  } catch (err) {
    alert(`Erro ao importar: ${err.message}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function initBuscarTab() {
  if (!$('tabBuscar')) return;

  on('buscar:openWithQuery', ({ query = '' } = {}) => {
    const q = String(query || '').trim();
    if ($('ytSearchQuery')) $('ytSearchQuery').value = q;
    emit('tab:switch', 'buscar');
    if (q) runSearch();
  });

  $('ytSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });

  const onResFilter = debounce((val) => {
    sState.filters.search = val;
    sState.page = 1;
    applyFilterAndSort();
  }, 120);
  $('ytResFilter').addEventListener('input', (e) => onResFilter(e.target.value));

  $('btnYtResRegex').addEventListener('click', () => {
    sState.filters.searchRegex = !sState.filters.searchRegex;
    $('btnYtResRegex').setAttribute('aria-pressed', sState.filters.searchRegex ? 'true' : 'false');
    $('btnYtResRegex').classList.toggle('active', sState.filters.searchRegex);
    sState.page = 1;
    applyFilterAndSort();
  });

  // Popover + Duração
  const durOpen = $('btnYtDurOpen');
  const durPop = $('ytDurPopover');
  durOpen.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = durPop.hidden;
    durPop.hidden = !willOpen;
    durOpen.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });
  document.addEventListener('click', (e) => {
    if (!durPop.hidden && !$('ytDurWrap').contains(e.target)) {
      durPop.hidden = true;
      durOpen.setAttribute('aria-expanded', 'false');
    }
  });
  durPop.querySelectorAll('.dur-pop-presets button').forEach((b) => {
    b.addEventListener('click', () => {
      $('ytDurMin').value = b.dataset.dmin || '';
      $('ytDurMax').value = b.dataset.dmax || '';
    });
  });
  $('btnYtDurApply').addEventListener('click', () => {
    const minRaw = $('ytDurMin').value.trim();
    const maxRaw = $('ytDurMax').value.trim();
    let min = minRaw === '' ? null : Math.max(0, Number(minRaw));
    let max = maxRaw === '' ? null : Math.max(0, Number(maxRaw));
    if ((min !== null && Number.isNaN(min)) || (max !== null && Number.isNaN(max))) return;
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    if (min !== null || max !== null) {
      const label = min !== null && max !== null ? `${min}–${max}m` : (min !== null ? `≥ ${min}m` : `≤ ${max}m`);
      if (!sState.filters.durations.some(d => d.label === label)) {
        sState.filters.durations.push({ min, max, label });
      }
    }
    $('ytDurMin').value = '';
    $('ytDurMax').value = '';
    durPop.hidden = true;
    durOpen.setAttribute('aria-expanded', 'false');
    sState.page = 1;
    applyFilterAndSort();
  });

  $('ytResTypeFilter').addEventListener('change', () => {
    const v = $('ytResTypeFilter').value;
    if (v && !sState.filters.types.includes(v)) sState.filters.types.push(v);
    $('ytResTypeFilter').value = '';
    sState.page = 1;
    applyFilterAndSort();
  });
  $('ytResStatusFilter').addEventListener('change', () => {
    const v = $('ytResStatusFilter').value;
    if (v && !sState.filters.statuses.includes(v)) sState.filters.statuses.push(v);
    $('ytResStatusFilter').value = '';
    sState.page = 1;
    applyFilterAndSort();
  });
  $('ytResChanFilter').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = $('ytResChanFilter').value.trim();
    if (v && !sState.filters.channels.includes(v)) sState.filters.channels.push(v);
    $('ytResChanFilter').value = '';
    sState.page = 1;
    applyFilterAndSort();
  });

  $('btnYtHideKnown').addEventListener('click', () => {
    sState.filters.hideKnown = !sState.filters.hideKnown;
    $('btnYtHideKnown').setAttribute('aria-pressed', sState.filters.hideKnown ? 'true' : 'false');
    sState.page = 1;
    applyFilterAndSort();
  });
  $('btnYtCheckEmbed').addEventListener('click', () => checkEmbeds({ silent: false }));
  $('btnYtHideBlocked').addEventListener('click', () => {
    sState.filters.hideBlocked = !sState.filters.hideBlocked;
    updateBlockedButton();
    sState.page = 1;
    applyFilterAndSort();
  });

  $('btnYtClearFilters').addEventListener('click', () => {
    sState.filters.search = '';
    sState.filters.durations = [];
    sState.filters.types = [];
    sState.filters.statuses = [];
    sState.filters.channels = [];
    sState.filters.hideKnown = false;
    sState.filters.hideBlocked = false;
    $('ytResFilter').value = '';
    setSearchErrorUI($('ytResFilter'), null);
    $('ytResChanFilter').value = '';
    $('btnYtHideKnown').setAttribute('aria-pressed', 'false');
    updateBlockedButton();
    sState.page = 1;
    applyFilterAndSort();
  });

  document.querySelectorAll('#searchTable th[data-yt-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.dataset.ytSort;
      if (sState.sortBy === col) sState.sortDir = sState.sortDir === 'asc' ? 'desc' : 'asc';
      else { sState.sortBy = col; sState.sortDir = 'asc'; }
      applyFilterAndSort();
    });
  });

  // Seleção O(1) sem redraw de tbody!
  $('chkYtPage').addEventListener('change', (e) => {
    const onChk = e.target.checked;
    currentSearchPageItems().forEach((it) => {
      if (onChk) sState.selected.add(itemKey(it));
      else sState.selected.delete(itemKey(it));
    });
    syncBuscarSelection(true);
  });

  $('btnYtSelectAllFiltered').addEventListener('click', () => {
    for (const it of sState.filtered) sState.selected.add(itemKey(it));
    syncBuscarSelection(true);
  });

  $('ytSearchBody').addEventListener('click', async (e) => {
    const chk = e.target.closest('.yt-row-chk');
    if (chk) {
      const tr = chk.closest('tr[data-key]');
      if (chk.checked) sState.selected.add(chk.dataset.key);
      else sState.selected.delete(chk.dataset.key);
      if (tr) tr.classList.toggle('selected', chk.checked);
      syncBuscarSelection(false);
      return;
    }
    const playBtn = e.target.closest('.yt-play');
    if (playBtn) {
      const it = sState.itemsByKey.get(playBtn.dataset.key);
      if (it) {
        openPreview({
          id: it.id,
          title: it.title,
          duration: it.duration,
          duration_string: it.duration_string,
          channel: it.channel,
          canal: 'Busca YT'
        });
      }
      return;
    }
    const revBtn = e.target.closest('.yt-add-rev');
    if (revBtn) {
      const it = sState.itemsByKey.get(revBtn.dataset.key);
      if (!it) return;
      revBtn.disabled = true;
      try {
        await importVideosToReview([it]);
        emit('fontes:refresh');
        emit('review:refresh');
        applyFilterAndSort();
      } catch (err) {
        alert(`Erro: ${err.message}`);
        revBtn.disabled = false;
      }
      return;
    }
    const fonteBtn = e.target.closest('.yt-add-fonte');
    if (fonteBtn) {
      const it = sState.itemsByKey.get(fonteBtn.dataset.key);
      if (it) emit('fontes:openNewPrefilled', { url: it.url, name: it.title || it.channel });
    }
  });

  $('ytPageSizeSelect').addEventListener('change', () => {
    sState.pageSize = Number($('ytPageSizeSelect').value) || 50;
    sState.page = 1;
    renderTable();
  });
  $('btnYtPrev').addEventListener('click', () => {
    if (sState.page > 1) { sState.page--; renderTable(); }
  });
  $('btnYtNext').addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(sState.filtered.length / sState.pageSize));
    if (sState.page < totalPages) { sState.page++; renderTable(); }
  });

  $('btnYtBulkImport').addEventListener('click', runBulkImport);
  $('btnYtClearSel').addEventListener('click', () => {
    sState.selected.clear();
    syncBuscarSelection(true);
  });
}
