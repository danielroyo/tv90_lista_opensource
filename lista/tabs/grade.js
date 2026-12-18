import { apiDelete, apiGet, apiPost } from '../core/api.js';
import {
  clearGradeFilters,
  emit,
  getItemByKey,
  indexCatalogItems,
  on,
  state
} from '../core/state.js';
import {
  $,
  attachAutocomplete,
  canalClass,
  debounce,
  diaClass,
  esc,
  flagPillClass,
  hideAc,
  horarioClass,
  horarioShort,
  ptCollator,
  TIPO_LABELS,
  ytChannelUrl
} from '../utils/dom.js';
import {
  bindDurationPopover,
  compileSearch,
  dayMatches,
  durationMatches,
  flagMatches,
  formatDurLabel,
  matchPillFilter,
  setSearchErrorUI
} from '../utils/filters.js';
import { syncSelectionUI } from '../utils/table.js';
import { openConfirmDialog, openDeleteModal, openEditModal, openPreview } from '../modals/commonModals.js';

let deadPollTimer = null;

function currentPageItems() {
  const start = (state.page - 1) * state.pageSize;
  return state.filtered.slice(start, start + state.pageSize);
}

function populateChannelSelects() {
  const opts = state.channels
    .map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}${c.numero ? ' (' + c.numero + ')' : ''}</option>`)
    .join('');
  const addSel = $('addCanalFilter');
  const editSel = $('editCanal');
  const impDef = $('impDefCanal');

  if (addSel) addSel.innerHTML = '<option value="">+ Emissora</option>' + opts;
  if (editSel) editSel.innerHTML = '<option value="">— Manter atual —</option>' + opts;
  if (impDef) {
    impDef.innerHTML = opts;
    if (impDef.querySelector('option[value="SBT"]')) impDef.value = 'SBT';
  }
}

function renderActivePills() {
  const wrap = $('activePills');
  const row = $('activePillsRow');
  const pills = [];
  const f = state.filters;

  const push = (cat, entry, label, cls) => {
    const negCls = entry.neg ? ' pill-neg' : '';
    const prefix = entry.neg ? '≠ ' : '';
    pills.push(
      `<span class="pill pill-clickable ${cls}${negCls}" data-cat="${cat}" data-val="${esc(entry.val)}" title="Clique para alternar Incluir / Exceto">${prefix}${esc(label)} <button type="button" class="pill-rm" data-cat="${cat}" data-val="${esc(entry.val)}" title="Remover filtro">×</button></span>`
    );
  };

  f.durations.forEach(e => push('durations', e, `Duração: ${formatDurLabel(e.val)}`, 'pill-prog'));
  f.canais.forEach(e => push('canais', e, `Emissora: ${e.val}`, canalClass(e.val)));
  f.dias.forEach(e => push('dias', e, `Dia: ${e.val}`, diaClass(e.val)));
  f.horarios.forEach(e => push('horarios', e, `Horário: ${e.val}`, horarioClass(e.val)));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  f.flags.forEach(e => push('flags', e, `Flag: ${flagNames[e.val] || e.val}`, flagPillClass(e.val)));
  f.tipos.forEach(e => push('tipos', e, `Tipo: ${e.val === '__none__' ? 'Sem tipo' : (TIPO_LABELS[e.val] || e.val)}`, 'pill-prog'));
  f.programas.forEach(e => push('programas', e, `Programa: ${e.val}`, 'pill-prog'));
  f.ytChannels.forEach(e => push('ytChannels', e, `Canal YT: ${e.val}`, 'pill-prog'));
  f.sources.forEach(e => push('sources', e, `Fonte: ${e.label || e.val}`, 'pill-prog'));

  wrap.innerHTML = pills.join('');
  const hasAny = pills.length > 0 || f.search.trim() !== '' || f.deadOnly;
  $('btnClearFilters').hidden = !hasAny;
  row.hidden = !hasAny;
}

function updateSortIndicators() {
  document.querySelectorAll('#videosTable thead th.sortable').forEach((th) => {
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

export function renderGradeBulkBar() {
  const n = state.selected.size;
  const bar = $('bulkBar');
  if (!bar) return;
  const onGrade = $('tabGrade') ? !$('tabGrade').hidden : true;
  bar.dataset.empty = n === 0 ? '1' : '0';
  bar.hidden = n === 0 || !onGrade;
  $('bulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
}

function syncGradeSelection(syncRowsDom = false) {
  const pageKeys = currentPageItems().map(it => it.key);
  syncSelectionUI({
    tbody: $('tableBody'),
    rowKeyAttr: 'data-key',
    chkSelector: '.row-chk',
    chkAllEl: $('chkPage'),
    pageKeys,
    selectedSet: state.selected,
    totalFiltered: state.filtered.length,
    bannerEl: $('selectAllBanner'),
    bannerTextEl: $('selectAllText'),
    selectAllBtnEl: $('btnSelectAllFiltered'),
    bannerTimerKey: 'grade',
    syncRowsDom,
    onRenderBulkBar: renderGradeBulkBar
  });
}

export function renderGradeTable() {
  const tbody = $('tableBody');
  const pageItems = currentPageItems();
  const total = state.filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));

  $('pageInfo').textContent = `${total} resultado${total === 1 ? '' : 's'}`;
  $('pageIndicator').textContent = `${state.page} / ${totalPages}`;
  $('btnPrevPage').disabled = state.page <= 1;
  $('btnNextPage').disabled = state.page >= totalPages;

  if (!pageItems.length) {
    tbody.innerHTML = '<tr><td colspan="11" class="empty-cell">Nenhum vídeo encontrado com esses filtros.</td></tr>';
    $('chkPage').checked = false;
    $('chkPage').indeterminate = false;
    $('selectAllBanner').hidden = true;
    renderGradeBulkBar();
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

  syncGradeSelection(false);
}

export function applyGradeFiltersAndSort() {
  const compiled = compileSearch(state.filters.search, state.filters.searchRegex);
  setSearchErrorUI($('searchInput'), compiled.error);
  const { durations, canais, dias, horarios, flags, tipos, programas, ytChannels, sources } = state.filters;
  const hasSearch = state.filters.search.trim() !== '';

  const list = state.items.filter((it) => {
    if (hasSearch && !compiled.matchNorm(it._search || '')) return false;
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
    if (key === 'duration') return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mul;
    let va;
    let vb;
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

  renderActivePills();
  updateSortIndicators();
  renderGradeTable();
}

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
      + '<button type="button" class="btn-icon dead-cancel-btn" id="btnCancelDeadCheck" title="Interromper e salvar erros encontrados" aria-label="Interromper checagem">✕</button>';
    $('btnDeadCheck').disabled = true;
  } else {
    $('btnDeadCheck').disabled = false;
    banner.hidden = true;
    banner.innerHTML = '';
  }
  applyGradeFiltersAndSort();
}

export async function pollDeadCheck() {
  try {
    const st = await apiGet('/api/lista/dead-check');
    renderDeadStatus(st);
    if (!st.running && deadPollTimer) {
      clearInterval(deadPollTimer);
      deadPollTimer = null;
    } else if (st.running && !deadPollTimer) {
      deadPollTimer = setInterval(pollDeadCheck, 1500);
    }
  } catch (e) {}
}

export async function fetchCatalog() {
  try {
    const data = await apiGet('/api/lista');
    if (!data || !Array.isArray(data.items)) {
      throw new Error('Resposta inválida do servidor');
    }
    state.channels = data.channels || [];
    state.showTypes = data.showTypes || {};
    indexCatalogItems(data.items);

    $('statsText').textContent = `${data.total || 0} vídeos · ${(data.channels || []).length} emissoras`;
    if ($('tabBadgeGrade')) $('tabBadgeGrade').textContent = data.total ?? state.items.length;
    if ($('tabBadgeCanais')) $('tabBadgeCanais').textContent = state.channels.length;

    populateChannelSelects();
    applyGradeFiltersAndSort();
    emit('catalog:updated', { channels: state.channels, items: state.items });
  } catch (err) {
    const tbody = $('tableBody');
    if (tbody && !state.items.length) {
      $('statsText').textContent = 'Erro ao carregar catálogo';
      tbody.innerHTML = `<tr><td colspan="11" class="empty-cell">Erro ao carregar catálogo: ${esc(err.message)}</td></tr>`;
    }
    throw err;
  }
}

export function initGradeTab() {
  // Eventos cross-tab (Canais / Fontes -> Grade Atual filtrada)
  on('grade:openWithFilter', ({ canais = [], sources = [], programas = [], deadOnly = false } = {}) => {
    const toFilterObjs = (arr) => (arr || [])
      .map(x => (typeof x === 'string' ? { val: x, neg: false } : (x && x.val ? x : (x && x.value ? { val: x.value, neg: !!x.neg } : null))))
      .filter(x => x && x.val);
    clearGradeFilters();
    state.filters.canais = toFilterObjs(canais);
    state.filters.sources = toFilterObjs(sources);
    state.filters.programas = toFilterObjs(programas);
    state.filters.deadOnly = !!deadOnly;
    $('searchInput').value = '';
    setSearchErrorUI($('searchInput'), null);
    if ($('addProgramaFilter')) $('addProgramaFilter').value = '';
    if ($('addYtChanFilter')) $('addYtChanFilter').value = '';
    if ($('btnDeadOnly')) $('btnDeadOnly').classList.toggle('active', !!deadOnly);
    state.page = 1;
    applyGradeFiltersAndSort();
    emit('tab:switch', 'grade');
  });

  // Dropdown Exportar
  const expMenu = $('exportMenu');
  const expBtn = $('btnExportMenu');
  expBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !expMenu.hidden;
    expMenu.hidden = open;
    expBtn.setAttribute('aria-expanded', String(!open));
  });
  document.addEventListener('click', () => {
    if (!expMenu.hidden) {
      expMenu.hidden = true;
      expBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Autocomplete Programa e Canal YT nos filtros
  const addGradePill = (filterKey, val) => {
    const v = String(val || '').trim();
    if (!v) return;
    if (!state.filters[filterKey].some(e => e.val === v)) {
      state.filters[filterKey].push({ val: v, neg: false });
      state.page = 1;
      applyGradeFiltersAndSort();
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

  // Busca textual com debounce
  const onSearchInput = debounce((val) => {
    state.filters.search = val;
    state.page = 1;
    applyGradeFiltersAndSort();
  }, 120);
  $('searchInput').addEventListener('input', (e) => onSearchInput(e.target.value));

  if ($('btnGradeRegex')) {
    $('btnGradeRegex').addEventListener('click', () => {
      state.filters.searchRegex = !state.filters.searchRegex;
      $('btnGradeRegex').classList.toggle('active', state.filters.searchRegex);
      $('btnGradeRegex').setAttribute('aria-pressed', String(state.filters.searchRegex));
      state.page = 1;
      applyGradeFiltersAndSort();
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
        applyGradeFiltersAndSort();
      }
    }
  });

  const bindAdder = (selectId, filterKey) => {
    $(selectId).addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && !state.filters[filterKey].some(x => x.val === val)) {
        state.filters[filterKey].push({ val, neg: false });
        state.page = 1;
        applyGradeFiltersAndSort();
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
      applyGradeFiltersAndSort();
      return;
    }
    const pill = e.target.closest('.pill[data-cat]');
    if (pill) {
      const { cat, val } = pill.dataset;
      const item = state.filters[cat].find(x => x.val === val);
      if (item) {
        item.neg = !item.neg;
        state.page = 1;
        applyGradeFiltersAndSort();
      }
    }
  });

  $('btnClearFilters').addEventListener('click', () => {
    clearGradeFilters();
    $('searchInput').value = '';
    setSearchErrorUI($('searchInput'), null);
    $('addProgramaFilter').value = '';
    if ($('addYtChanFilter')) $('addYtChanFilter').value = '';
    if ($('btnDeadOnly')) $('btnDeadOnly').classList.remove('active');
    state.page = 1;
    applyGradeFiltersAndSort();
  });

  // Checar Erros (dead-check)
  $('deadCheckBanner').addEventListener('click', async (e) => {
    const btn = e.target.closest('#btnCancelDeadCheck');
    if (!btn) return;
    btn.disabled = true;
    await apiDelete('/api/lista/dead-check').catch(() => {});
    await pollDeadCheck();
  });
  $('btnDeadCheck').addEventListener('click', () => {
    openConfirmDialog({
      title: 'Checar Erros',
      message: 'Deseja verificar no YouTube quais vídeos do catálogo estão indisponíveis ou com erro de embed?',
      confirmText: 'Iniciar checagem',
      confirmClass: 'btn-pri',
      onConfirm: async () => {
        await apiPost('/api/lista/dead-check', {});
        await pollDeadCheck();
        if (!deadPollTimer) deadPollTimer = setInterval(pollDeadCheck, 1500);
      }
    });
  });
  $('btnDeadOnly').addEventListener('click', () => {
    state.filters.deadOnly = !state.filters.deadOnly;
    $('btnDeadOnly').classList.toggle('active', state.filters.deadOnly);
    state.page = 1;
    applyGradeFiltersAndSort();
  });

  // Ordenação
  document.querySelectorAll('#videosTable thead th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.sort;
      if (state.sort.key === k) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort.key = k; state.sort.dir = 'asc'; }
      applyGradeFiltersAndSort();
    });
  });

  // Paginação
  $('pageSizeSelect').addEventListener('change', (e) => {
    state.pageSize = Number(e.target.value) || 50;
    state.page = 1;
    renderGradeTable();
  });
  $('btnPrevPage').addEventListener('click', () => {
    if (state.page > 1) { state.page--; renderGradeTable(); }
  });
  $('btnNextPage').addEventListener('click', () => {
    const max = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    if (state.page < max) { state.page++; renderGradeTable(); }
  });

  // Seleção O(1) sem redraw de tbody!
  $('chkPage').addEventListener('change', (e) => {
    const onChk = e.target.checked;
    currentPageItems().forEach((it) => {
      if (onChk) state.selected.add(it.key);
      else state.selected.delete(it.key);
    });
    syncGradeSelection(true);
  });

  $('btnSelectAllFiltered').addEventListener('click', () => {
    state.filtered.forEach(it => state.selected.add(it.key));
    syncGradeSelection(true);
  });

  $('tableBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr) return;
    const key = tr.dataset.key;
    if (e.target.classList.contains('row-chk')) {
      if (e.target.checked) state.selected.add(key);
      else state.selected.delete(key);
      tr.classList.toggle('selected', e.target.checked);
      syncGradeSelection(false);
      return;
    }
    const item = getItemByKey(key);
    if (e.target.closest('.act-play') && item) openPreview(item);
    else if (e.target.closest('.act-edit')) openEditModal([key]);
    else if (e.target.closest('.act-del')) openDeleteModal([key]);
  });

  // Bulk bar
  $('btnClearSelection').addEventListener('click', () => {
    state.selected.clear();
    syncGradeSelection(true);
  });
  $('btnBulkEdit').addEventListener('click', () => {
    if (state.selected.size) openEditModal([...state.selected]);
  });
  $('btnBulkDelete').addEventListener('click', () => {
    if (state.selected.size) openDeleteModal([...state.selected]);
  });

  pollDeadCheck();
}
