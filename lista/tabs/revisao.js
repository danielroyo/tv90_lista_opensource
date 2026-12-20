import { apiDelete, apiGet, apiPatch, apiPost } from '../core/api.js';
import { emit, on, state } from '../core/state.js';
import {
  $,
  attachAutocomplete,
  canalClass,
  debounce,
  DIA_OPTIONS,
  diaClass,
  esc,
  flagPillClass,
  horarioClass,
  ptCollator,
  TIPO_OPTIONS,
  ytChannelUrl
} from '../utils/dom.js';
import { bindDurationPopover, formatDurLabel, setSearchErrorUI } from '../utils/filters.js';
import { syncSelectionUI } from '../utils/table.js';
import { confirmDelete, openPreview } from '../modals/commonModals.js';

const rState = {
  mode: 'pending',
  page: 1,
  pageSize: 100,
  total: 0,
  totalPages: 1,
  counts: { pending: 0, ignored: 0, alerts: 0 },
  facets: { sources: [], programas: [] },
  items: [],
  itemsById: new Map(),
  selected: new Set(),
  sort: { key: '', dir: 'asc' },
  filters: {
    search: '',
    searchRegex: false,
    durations: [],
    programas: [],
    tipos: [],
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    sources: [],
    alertOnly: false
  },
  loadSeq: 0
};

// Fila de auto-save inline por ID para não perder edições ao trocar página/filtro
const pendingInlineSaves = new Map(); // id -> { timer, patch }

function readRowPayload(tr, baseItem) {
  const hrs = [...tr.querySelectorAll('.rev-hr:checked')].map(i => i.value);
  return {
    ...baseItem,
    canal: tr.querySelector('.rev-canal').value,
    dia: tr.querySelector('.rev-dia').value,
    show_name: tr.querySelector('.rev-show').value.trim(),
    tipo: tr.querySelector('.rev-tipo').value,
    horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
    kids: tr.querySelector('.rev-kids').checked,
    musica: tr.querySelector('.rev-mus').checked
  };
}

async function commitInlineSave(id, patch) {
  try {
    await apiPatch('/api/review/bulk', {
      ids: [id],
      patch: {
        canal: patch.canal,
        dia: patch.dia,
        show_name: patch.show_name,
        allowEmptyShowName: true,
        tipo: patch.tipo,
        allowEmptyTipo: true,
        horarios: patch.horarios,
        kids: patch.kids,
        musica: patch.musica
      }
    });
  } catch (err) {
    console.error('autoSaveInline:', err);
  }
}

function scheduleInlineSave(tr, item, delayMs = 350) {
  if (!tr || !item || rState.mode !== 'pending') return;
  const payload = readRowPayload(tr, item);
  Object.assign(item, {
    canal: payload.canal,
    dia: payload.dia,
    show_name: payload.show_name,
    tipo: payload.tipo,
    horarios: payload.horarios,
    kids: payload.kids,
    musica: payload.musica
  });

  const existing = pendingInlineSaves.get(item.id);
  if (existing) clearTimeout(existing.timer);
  const timer = setTimeout(() => {
    pendingInlineSaves.delete(item.id);
    commitInlineSave(item.id, payload);
  }, delayMs);
  pendingInlineSaves.set(item.id, { timer, payload });
}

function cancelPendingInlineSave(id) {
  const entry = pendingInlineSaves.get(id);
  if (entry && entry.timer) clearTimeout(entry.timer);
  pendingInlineSaves.delete(id);
}

async function flushPendingInlineSaves() {
  if (!pendingInlineSaves.size) return;
  const tasks = [];
  for (const [id, entry] of pendingInlineSaves.entries()) {
    clearTimeout(entry.timer);
    tasks.push(commitInlineSave(id, entry.payload));
  }
  pendingInlineSaves.clear();
  await Promise.allSettled(tasks);
}

function buildReviewQueryString({ includePage = true } = {}) {
  const qs = new URLSearchParams();
  qs.set('mode', rState.mode);
  if (includePage) {
    qs.set('page', String(rState.page));
    qs.set('pageSize', String(rState.pageSize));
  }
  if (rState.filters.search.trim()) qs.set('q', rState.filters.search.trim());
  if (rState.filters.searchRegex) qs.set('regex', '1');
  if (rState.filters.alertOnly) qs.set('alertOnly', '1');
  if (rState.sort.key) {
    qs.set('sort', rState.sort.key);
    qs.set('dir', rState.sort.dir);
  }
  const pillObj = {
    durations: rState.filters.durations,
    programas: rState.filters.programas,
    tipos: rState.filters.tipos,
    canais: rState.filters.canais,
    dias: rState.filters.dias,
    horarios: rState.filters.horarios,
    flags: rState.filters.flags,
    sources: rState.filters.sources
  };
  const hasAnyPill = Object.values(pillObj).some(arr => arr.length > 0);
  if (hasAnyPill) qs.set('filters', JSON.stringify(pillObj));
  return qs.toString();
}

function syncChannelDropdowns() {
  const channelNames = state.channels.map(c => c.canal);
  if (!channelNames.includes('UNKNOWN')) channelNames.push('UNKNOWN');

  if ($('revCanalFilter')) {
    $('revCanalFilter').innerHTML = '<option value="">+ Emissora</option>'
      + channelNames.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    $('revCanalFilter').value = '';
  }

  if ($('revBulkCanal')) {
    const bulkCurVal = $('revBulkCanal').value;
    $('revBulkCanal').innerHTML = '<option value="">— Manter —</option>'
      + channelNames.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    $('revBulkCanal').value = bulkCurVal;
  }
}

function renderRevPills() {
  const wrap = $('revActivePills');
  const row = $('revActivePillsRow');
  if (!wrap || !row) return;
  const pills = [];
  const rf = rState.filters;
  const push = (cat, entry, label, cls) => {
    const negCls = entry.neg ? ' pill-neg' : '';
    const prefix = entry.neg ? '≠ ' : '';
    pills.push(
      `<span class="pill pill-clickable ${cls}${negCls}" data-cat="${cat}" data-val="${esc(entry.val)}" title="Clique para alternar Incluir / Exceto">${prefix}${esc(label)} <button type="button" class="pill-rm" data-cat="${cat}" data-val="${esc(entry.val)}" title="Remover filtro">×</button></span>`
    );
  };

  rf.durations.forEach(e => push('durations', e, `Duração: ${formatDurLabel(e.val)}`, 'pill-prog'));
  rf.programas.forEach(e => push('programas', e, `Programa: ${e.val}`, 'pill-prog'));
  rf.tipos.forEach(e => push('tipos', e, `Tipo: ${e.val === '__none__' ? 'Sem tipo' : e.val}`, 'pill-prog'));
  rf.canais.forEach(e => push('canais', e, `Emissora: ${e.val}`, canalClass(e.val)));
  rf.dias.forEach(e => push('dias', e, `Dia: ${e.val}`, diaClass(e.val)));
  rf.horarios.forEach(e => push('horarios', e, `Horário: ${e.val}`, horarioClass(e.val)));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  rf.flags.forEach(e => push('flags', e, `Flag: ${flagNames[e.val] || e.val}`, flagPillClass(e.val)));
  rf.sources.forEach(e => push('sources', e, `Fonte: ${e.val}`, 'pill-prog'));

  wrap.innerHTML = pills.join('');
  const hasAny = pills.length > 0 || rf.search.trim() !== '' || rf.alertOnly;
  if ($('btnRevClearFilters')) $('btnRevClearFilters').hidden = !hasAny;
  row.hidden = !hasAny;
}

export function renderRevBulkBar() {
  const n = rState.selected.size;
  if (!$('revBulkBar')) return;
  $('revBulkBar').hidden = state.activeTab !== 'revisao' || n === 0;
  $('revBulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
  $('revBulkPendingBtns').hidden = rState.mode !== 'pending';
  $('revBulkIgnoredBtns').hidden = rState.mode !== 'ignored';
  $('btnToggleRevBulk').hidden = rState.mode !== 'pending';
  if (rState.mode !== 'pending') {
    $('revBulkRow').hidden = true;
    $('btnToggleRevBulk').classList.remove('active');
  }
  const applyBtn = $('btnRevApplySelected');
  if (applyBtn) {
    applyBtn.disabled = n === 0;
    applyBtn.textContent = `Aplicar (${n})`;
  }
}

function syncRevSelection(syncRowsDom = false) {
  const pageKeys = rState.items.map(it => it.id);
  const allFilteredSelected = rState.total > 0 && rState.selected.size >= rState.total;
  syncSelectionUI({
    tbody: $('revBody'),
    rowKeyAttr: 'data-id',
    chkSelector: '.rev-chk',
    chkAllEl: $('chkRevPage'),
    pageKeys,
    selectedSet: rState.selected,
    totalFiltered: rState.total,
    bannerEl: $('revSelectAllBanner'),
    bannerTextEl: $('revSelectAllText'),
    selectAllBtnEl: $('btnRevSelectAllFiltered'),
    bannerTimerKey: 'rev',
    syncRowsDom,
    onRenderBulkBar: renderRevBulkBar
  });

  // Ajusta estado do botão "Selecionar todos / Limpar" no banner da revisão
  const btnAll = $('btnRevSelectAllFiltered');
  const banner = $('revSelectAllBanner');
  if (btnAll && banner) {
    if (allFilteredSelected && rState.total > pageKeys.length) {
      $('revSelectAllText').textContent = `Todos os ${rState.total} selecionados ·`;
      btnAll.textContent = 'Limpar';
      btnAll.dataset.action = 'clear';
      banner.hidden = false;
    } else if (!banner.hidden) {
      btnAll.dataset.action = 'select-all';
    }
  }
}

function renderRevTable() {
  const tbody = $('revBody');
  if (!tbody) return;

  const pageItems = rState.items;
  $('revPageInfo').textContent = `${rState.total} ${rState.mode === 'pending' ? 'pendente(s)' : 'ignorado(s)'}`;
  $('revPageIndicator').textContent = `${rState.page} / ${rState.totalPages}`;
  $('btnRevPrev').disabled = rState.page <= 1;
  $('btnRevNext').disabled = rState.page >= rState.totalPages;

  document.querySelectorAll('#revTable thead th[data-rev-sort]').forEach((th) => {
    const ind = th.querySelector('.sort-ind');
    if (!ind) return;
    ind.textContent = th.dataset.revSort === rState.sort.key
      ? (rState.sort.dir === 'asc' ? '▲' : '▼')
      : '';
  });

  if (!pageItems.length) {
    tbody.innerHTML = '<tr><td colspan="11" class="empty-cell">Nenhum item nesta lista.</td></tr>';
    $('chkRevPage').checked = false;
    $('chkRevPage').indeterminate = false;
    $('revSelectAllBanner').hidden = true;
    renderRevBulkBar();
    return;
  }

  const chList = state.channels.map(c => c.canal);
  if (!chList.includes('UNKNOWN')) chList.push('UNKNOWN');
  const chOpts = chList.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  const diaOpts = DIA_OPTIONS.map(d => `<option value="${d}">${d}</option>`).join('');
  const tipoOpts = TIPO_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

  tbody.innerHTML = pageItems.map((it) => {
    const chk = rState.selected.has(it.id);
    const hrs = new Set(it.horarios || ['MANHA', 'TARDE', 'NOITE']);
    const ytUrl = ytChannelUrl(it.channel, it.channel_id);
    const ytLinkHtml = it.channel
      ? `<a class="yt-chan-link" href="${esc(ytUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
      : '—';
    const actions = rState.mode === 'pending'
      ? `<button type="button" class="btn-icon rev-approve" title="Aprovar na grade">✓</button>
         <button type="button" class="btn-icon rev-ignore" title="Ignorar">✕</button>
         <button type="button" class="btn-icon del rev-del-direct" title="Excluir da revisão (sem ignorar)">🗑</button>`
      : `<button type="button" class="btn-icon rev-restore" title="Restaurar pra Revisão">↩</button>
         <button type="button" class="btn-icon del rev-del-perm" title="Excluir definitivamente">🗑</button>`;
    const otherBadge = (Array.isArray(it.existingSchedule) && it.existingSchedule.length)
      ? `<div class="rev-other-flag" title="${esc(it.existingSchedule.join(' | '))}">⚠ Já na Grade: ${esc(it.existingSchedule.join(' · '))}</div>`
      : '';
    const dis = rState.mode === 'ignored' ? 'disabled' : '';
    return `<tr class="${chk ? 'selected' : ''}" data-id="${esc(it.id)}">
      <td class="col-check"><input type="checkbox" class="rev-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div><button type="button" class="title-link rev-play" title="Assistir preview (ID: ${esc(it.id)})">${esc(it.title || it.id)}</button></div>
        ${otherBadge}
      </td>
      <td>${esc(it.duration_string || '—')}</td>
      <td><input type="text" class="rev-show" autocomplete="off" value="${esc(it.show_name || '')}" placeholder="Programa" ${dis}></td>
      <td><select class="rev-tipo" ${dis}>${tipoOpts}</select></td>
      <td><select class="rev-canal" ${dis}>${chOpts}</select></td>
      <td><select class="rev-dia" ${dis}>${diaOpts}</select></td>
      <td>
        <div class="imp-mini-checks">
          <label><input type="checkbox" class="rev-hr" value="MANHA" ${hrs.has('MANHA') ? 'checked' : ''} ${dis}>M</label>
          <label><input type="checkbox" class="rev-hr" value="TARDE" ${hrs.has('TARDE') ? 'checked' : ''} ${dis}>T</label>
          <label><input type="checkbox" class="rev-hr" value="NOITE" ${hrs.has('NOITE') ? 'checked' : ''} ${dis}>N</label>
          <label><input type="checkbox" class="rev-hr" value="MADRUGADA" ${hrs.has('MADRUGADA') ? 'checked' : ''} ${dis}>Md</label>
        </div>
      </td>
      <td>
        <div class="imp-mini-checks">
          <label><input type="checkbox" class="rev-kids" ${it.kids ? 'checked' : ''} ${dis}>Kids</label>
          <label><input type="checkbox" class="rev-mus" ${it.musica ? 'checked' : ''} ${dis}>Mús</label>
        </div>
      </td>
      <td class="rev-source-cell">
        <div>${esc(it.sourceName || '—')}</div>
        <div class="title-sub">${ytLinkHtml}</div>
      </td>
      <td class="col-actions">${actions}</td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('tr').forEach((tr, i) => {
    const it = pageItems[i];
    tr.querySelector('.rev-tipo').value = it.tipo || '';
    tr.querySelector('.rev-canal').value = it.canal || 'UNKNOWN';
    tr.querySelector('.rev-dia').value = it.dia || 'TODOS';
    if (rState.mode === 'pending') {
      const showInp = tr.querySelector('.rev-show');
      attachAutocomplete(showInp, () => state.programas, (val) => {
        showInp.value = val;
        scheduleInlineSave(tr, it, 150);
      });
    }
  });

  syncRevSelection(false);
}

export async function loadReviewTab() {
  await flushPendingInlineSaves();
  const filterSig = JSON.stringify({
    mode: rState.mode,
    q: rState.filters.search.trim(),
    regex: rState.filters.searchRegex,
    alertOnly: rState.filters.alertOnly,
    durations: rState.filters.durations,
    programas: rState.filters.programas,
    tipos: rState.filters.tipos,
    canais: rState.filters.canais,
    dias: rState.filters.dias,
    horarios: rState.filters.horarios,
    flags: rState.filters.flags,
    sources: rState.filters.sources
  });
  if (rState._lastFilterSig !== undefined && rState._lastFilterSig !== filterSig) {
    rState.selected.clear();
  }
  rState._lastFilterSig = filterSig;
  const seq = ++rState.loadSeq;
  renderRevPills();
  try {
    const j = await apiGet(`/api/review?${buildReviewQueryString({ includePage: true })}`);
    if (seq !== rState.loadSeq) return; // ignora resposta antiga fora de ordem

    rState.page = j.page || 1;
    rState.total = j.total || 0;
    rState.totalPages = j.totalPages || 1;
    rState.counts = j.counts || { pending: 0, ignored: 0, alerts: 0 };
    rState.facets = j.facets || { sources: [], programas: [] };
    rState.items = Array.isArray(j.items) ? j.items : [];
    rState.itemsById = new Map(rState.items.map(it => [it.id, it]));

    setSearchErrorUI($('revSearch'), j.searchError || null);

    if ($('tabBadgeRevisao')) $('tabBadgeRevisao').textContent = rState.counts.pending;
    if ($('btnRevPending')) $('btnRevPending').textContent = `Pendentes (${rState.counts.pending})`;
    if ($('btnRevIgnored')) $('btnRevIgnored').textContent = `Ignorados (${rState.counts.ignored})`;
    if ($('revAlertBadge')) $('revAlertBadge').textContent = rState.counts.alerts;

    if ($('revSourceFilter')) {
      const srcNames = rState.facets.sources || [];
      $('revSourceFilter').innerHTML = '<option value="">+ Fonte</option>'
        + srcNames.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
      $('revSourceFilter').value = '';
    }

    syncChannelDropdowns();
    renderRevTable();
  } catch (err) {
    if (seq !== rState.loadSeq) return;
    if (!rState.items.length && $('revBody')) {
      $('revBody').innerHTML = `<tr><td colspan="11" class="empty-cell">Erro ao carregar revisão: ${esc(err.message)}</td></tr>`;
    }
    throw err;
  }
}

export function initRevisaoTab({ onRefreshCatalog }) {
  on('catalog:updated', syncChannelDropdowns);
  on('review:refresh', () => {
    if (state.activeTab === 'revisao') {
      loadReviewTab().catch(err => console.error('loadReview:', err));
    }
  });
  on('review:openWithSource', async ({ sourceName = '', mode = 'pending' } = {}) => {
    await flushPendingInlineSaves();
    rState.mode = mode === 'ignored' ? 'ignored' : 'pending';
    rState.selected.clear();
    rState.page = 1;
    $('btnRevPending').className = rState.mode === 'pending' ? 'btn btn-pri btn-sm' : 'btn btn-sec btn-sm';
    $('btnRevIgnored').className = rState.mode === 'ignored' ? 'btn btn-pri btn-sm' : 'btn btn-sec btn-sm';
    rState.filters = {
      search: '',
      searchRegex: rState.filters.searchRegex,
      durations: [],
      programas: [],
      tipos: [],
      canais: [],
      dias: [],
      horarios: [],
      flags: [],
      sources: sourceName ? [{ val: sourceName, neg: false }] : [],
      alertOnly: false
    };
    $('revSearch').value = '';
    setSearchErrorUI($('revSearch'), null);
    if ($('revProgramaFilter')) $('revProgramaFilter').value = '';
    if ($('btnRevAlertToggle')) {
      $('btnRevAlertToggle').classList.remove('active');
      $('btnRevAlertToggle').setAttribute('aria-pressed', 'false');
    }
    emit('tab:switch', 'revisao');
    await loadReviewTab();
  });

  attachAutocomplete($('revBulkShow'), () => state.programas, (val) => { $('revBulkShow').value = val; });

  $('btnRevPending').addEventListener('click', () => {
    rState.mode = 'pending';
    rState.selected.clear();
    rState.page = 1;
    $('btnRevPending').className = 'btn btn-pri btn-sm';
    $('btnRevIgnored').className = 'btn btn-sec btn-sm';
    loadReviewTab();
  });
  $('btnRevIgnored').addEventListener('click', () => {
    rState.mode = 'ignored';
    rState.selected.clear();
    rState.page = 1;
    $('btnRevIgnored').className = 'btn btn-pri btn-sm';
    $('btnRevPending').className = 'btn btn-sec btn-sm';
    loadReviewTab();
  });

  const onSearch = debounce((val) => {
    rState.filters.search = val;
    rState.page = 1;
    loadReviewTab();
  }, 150);
  $('revSearch').addEventListener('input', (e) => onSearch(e.target.value));

  if ($('btnRevRegex')) {
    $('btnRevRegex').addEventListener('click', () => {
      rState.filters.searchRegex = !rState.filters.searchRegex;
      $('btnRevRegex').classList.toggle('active', rState.filters.searchRegex);
      $('btnRevRegex').setAttribute('aria-pressed', String(rState.filters.searchRegex));
      rState.page = 1;
      loadReviewTab();
    });
  }

  bindDurationPopover({
    btnId: 'btnRevDurOpen',
    popId: 'revDurPopover',
    minId: 'revDurMin',
    maxId: 'revDurMax',
    applyId: 'btnRevDurApply',
    onApply: (spec) => {
      if (!rState.filters.durations.some(e => e.val === spec)) {
        rState.filters.durations.push({ val: spec, neg: false });
        rState.page = 1;
        loadReviewTab();
      }
    }
  });

  const addRevPill = (filterKey, val) => {
    const v = String(val || '').trim();
    if (!v) return;
    if (!rState.filters[filterKey].some(e => e.val === v)) {
      rState.filters[filterKey].push({ val: v, neg: false });
      rState.page = 1;
      loadReviewTab();
    }
  };
  const bindRevAdder = (selectId, filterKey) => {
    if (!$(selectId)) return;
    $(selectId).addEventListener('change', (e) => {
      addRevPill(filterKey, e.target.value);
      e.target.value = '';
    });
  };
  bindRevAdder('revTipoFilter', 'tipos');
  bindRevAdder('revCanalFilter', 'canais');
  bindRevAdder('revDiaFilter', 'dias');
  bindRevAdder('revHorarioFilter', 'horarios');
  bindRevAdder('revMediaFlagFilter', 'flags');
  bindRevAdder('revSourceFilter', 'sources');

  if ($('revProgramaFilter')) {
    const getRevProgs = () => {
      const set = new Set([...state.programas, ...(rState.facets.programas || [])]);
      return [...set].sort((a, b) => ptCollator.compare(a, b));
    };
    attachAutocomplete($('revProgramaFilter'), getRevProgs, (val) => {
      addRevPill('programas', val);
      $('revProgramaFilter').value = '';
    });
    $('revProgramaFilter').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && $('revProgramaFilter').value.trim()) {
        e.preventDefault();
        addRevPill('programas', $('revProgramaFilter').value.trim());
        $('revProgramaFilter').value = '';
      }
    });
  }

  if ($('revActivePills')) {
    $('revActivePills').addEventListener('click', (e) => {
      const rmBtn = e.target.closest('button.pill-rm[data-cat]');
      if (rmBtn) {
        e.stopPropagation();
        const { cat, val } = rmBtn.dataset;
        rState.filters[cat] = rState.filters[cat].filter(x => x.val !== val);
        rState.page = 1;
        loadReviewTab();
        return;
      }
      const pill = e.target.closest('.pill[data-cat]');
      if (pill) {
        const { cat, val } = pill.dataset;
        const item = rState.filters[cat].find(x => x.val === val);
        if (item) {
          item.neg = !item.neg;
          rState.page = 1;
          loadReviewTab();
        }
      }
    });
  }

  if ($('btnRevAlertToggle')) {
    $('btnRevAlertToggle').addEventListener('click', () => {
      rState.filters.alertOnly = !rState.filters.alertOnly;
      $('btnRevAlertToggle').classList.toggle('active', rState.filters.alertOnly);
      $('btnRevAlertToggle').setAttribute('aria-pressed', String(rState.filters.alertOnly));
      rState.page = 1;
      loadReviewTab();
    });
  }

  if ($('btnRevClearFilters')) {
    $('btnRevClearFilters').addEventListener('click', () => {
      rState.filters = {
        search: '',
        searchRegex: rState.filters.searchRegex,
        durations: [],
        programas: [],
        tipos: [],
        canais: [],
        dias: [],
        horarios: [],
        flags: [],
        sources: [],
        alertOnly: false
      };
      $('revSearch').value = '';
      setSearchErrorUI($('revSearch'), null);
      if ($('revProgramaFilter')) $('revProgramaFilter').value = '';
      if ($('btnRevAlertToggle')) {
        $('btnRevAlertToggle').classList.remove('active');
        $('btnRevAlertToggle').setAttribute('aria-pressed', 'false');
      }
      rState.page = 1;
      loadReviewTab();
    });
  }

  document.querySelectorAll('#revTable thead th[data-rev-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.revSort;
      if (rState.sort.key === k) rState.sort.dir = rState.sort.dir === 'asc' ? 'desc' : 'asc';
      else { rState.sort.key = k; rState.sort.dir = 'asc'; }
      rState.page = 1;
      loadReviewTab();
    });
  });

  $('btnRevPrev').addEventListener('click', () => {
    if (rState.page > 1) { rState.page--; loadReviewTab(); }
  });
  $('btnRevNext').addEventListener('click', () => {
    if (rState.page < rState.totalPages) { rState.page++; loadReviewTab(); }
  });
  $('revPageSizeSelect').addEventListener('change', (e) => {
    rState.pageSize = Number(e.target.value) || 50;
    rState.page = 1;
    loadReviewTab();
  });

  // Seleção O(1) sem redraw de tbody + /api/review/ids para todos os filtrados!
  $('chkRevPage').addEventListener('change', (e) => {
    const onChk = e.target.checked;
    if (!onChk && rState.total > 0 && rState.selected.size >= rState.total) {
      rState.selected.clear();
    } else {
      rState.items.forEach((it) => {
        if (onChk) rState.selected.add(it.id);
        else rState.selected.delete(it.id);
      });
    }
    syncRevSelection(true);
  });

  $('btnRevSelectAllFiltered').addEventListener('click', async (e) => {
    if (e.currentTarget.dataset.action === 'clear') {
      rState.selected.clear();
      syncRevSelection(true);
      return;
    }
    try {
      const j = await apiGet(`/api/review/ids?${buildReviewQueryString({ includePage: false })}`);
      for (const id of (j.ids || [])) rState.selected.add(id);
      syncRevSelection(true);
    } catch (err) {
      alert('Erro ao selecionar todos os filtrados: ' + err.message);
    }
  });

  // Linha de edição em massa (thead)
  $('btnToggleRevBulk').addEventListener('click', () => {
    const row = $('revBulkRow');
    row.hidden = !row.hidden;
    $('btnToggleRevBulk').classList.toggle('active', !row.hidden);
  });

  const setTriPillState = (btn, nextState) => {
    btn.dataset.state = nextState;
    const lbl = btn.dataset.label || btn.textContent;
    btn.textContent = lbl;
    btn.title = nextState === 'yes' ? 'Sim (marcar)' : (nextState === 'no' ? 'Não (desmarcar)' : 'Manter atual');
  };

  $('revBulkRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.tri-pill');
    if (!btn) return;
    const cur = btn.dataset.state || 'keep';
    const next = cur === 'keep' ? 'yes' : (cur === 'yes' ? 'no' : 'keep');
    setTriPillState(btn, next);
  });

  $('btnRevResetBulkFill').addEventListener('click', () => {
    $('revBulkCanal').value = '';
    $('revBulkDia').value = '';
    $('revBulkShow').value = '';
    $('revBulkTipo').value = '';
    document.querySelectorAll('#revBulkRow .tri-pill').forEach(btn => setTriPillState(btn, 'keep'));
    $('revBulkFillStatus').textContent = '';
  });

  $('btnRevApplySelected').addEventListener('click', async () => {
    if (!rState.selected.size) return;
    const patch = {};
    const canal = $('revBulkCanal').value;
    const dia = $('revBulkDia').value;
    const show = $('revBulkShow').value.trim();
    const tipo = $('revBulkTipo').value;
    if (canal) patch.canal = canal;
    if (dia) patch.dia = dia;
    if (show) patch.show_name = show;
    if (tipo) patch.tipo = tipo;

    const horariosChanges = {};
    let hasHrChange = false;
    document.querySelectorAll('#revBulkRow .tri-pill[data-hr]').forEach((btn) => {
      if (btn.dataset.state === 'yes') { horariosChanges[btn.dataset.hr] = 'add'; hasHrChange = true; }
      else if (btn.dataset.state === 'no') { horariosChanges[btn.dataset.hr] = 'remove'; hasHrChange = true; }
    });
    if (hasHrChange) patch.horariosChanges = horariosChanges;

    const kidsBtn = document.querySelector('#revBulkRow .tri-pill[data-flag="kids"]');
    if (kidsBtn && kidsBtn.dataset.state === 'yes') patch.kids = true;
    else if (kidsBtn && kidsBtn.dataset.state === 'no') patch.kids = false;

    const musBtn = document.querySelector('#revBulkRow .tri-pill[data-flag="musica"]');
    if (musBtn && musBtn.dataset.state === 'yes') patch.musica = true;
    else if (musBtn && musBtn.dataset.state === 'no') patch.musica = false;

    if (!Object.keys(patch).length) {
      $('revBulkFillStatus').textContent = 'Altere pelo menos um campo antes de aplicar.';
      return;
    }

    const btn = $('btnRevApplySelected');
    btn.disabled = true;
    btn.textContent = 'Aplicando...';
    try {
      await flushPendingInlineSaves();
      const j = await apiPatch('/api/review/bulk', { ids: [...rState.selected], patch });
      $('revBulkFillStatus').textContent = `${j.updated || 0} item(ns) atualizado(s).`;
      await loadReviewTab();
    } catch (err) {
      $('revBulkFillStatus').textContent = 'Erro: ' + err.message;
    } finally {
      renderRevBulkBar();
    }
  });

  // Auto-save das edições inline na tabela de Revisão
  $('revBody').addEventListener('input', (e) => {
    if (!e.target.classList.contains('rev-show')) return;
    const tr = e.target.closest('tr[data-id]');
    const item = tr ? rState.itemsById.get(tr.dataset.id) : null;
    if (item) scheduleInlineSave(tr, item, 400);
  });

  $('revBody').addEventListener('change', (e) => {
    if (e.target.classList.contains('rev-chk')) return;
    const tr = e.target.closest('tr[data-id]');
    const item = tr ? rState.itemsById.get(tr.dataset.id) : null;
    if (item) scheduleInlineSave(tr, item, 150);
  });

  $('revBody').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;

    if (e.target.classList.contains('rev-chk')) {
      if (e.target.checked) rState.selected.add(id);
      else rState.selected.delete(id);
      tr.classList.toggle('selected', e.target.checked);
      syncRevSelection(false);
      return;
    }

    const item = rState.itemsById.get(id);
    if (!item) return;

    if (e.target.closest('.rev-play')) {
      if (rState.mode === 'pending') {
        openPreview(item, {
          reviewMode: 'pending',
          initialData: readRowPayload(tr, item),
          onApprove: async (payload) => {
            cancelPendingInlineSave(id);
            await apiPost('/api/review/approve', { items: [payload] });
            rState.selected.delete(id);
            await Promise.all([loadReviewTab(), onRefreshCatalog()]);
            emit('fontes:refresh');
          },
          onIgnore: async () => {
            cancelPendingInlineSave(id);
            await apiPost('/api/review/ignore', { ids: [id] });
            rState.selected.delete(id);
            await loadReviewTab();
            emit('fontes:refresh');
          },
          onDelete: () => {
            confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
              cancelPendingInlineSave(id);
              await apiDelete('/api/review/pending', { ids: [id] });
              rState.selected.delete(id);
              await loadReviewTab();
              emit('fontes:refresh');
            });
          }
        });
      } else {
        openPreview(item);
      }
    } else if (e.target.closest('.rev-approve')) {
      try {
        cancelPendingInlineSave(id);
        await apiPost('/api/review/approve', { items: [readRowPayload(tr, item)] });
        rState.selected.delete(id);
        await Promise.all([loadReviewTab(), onRefreshCatalog()]);
        emit('fontes:refresh');
      } catch (err) {
        alert('Erro ao aprovar: ' + err.message);
      }
    } else if (e.target.closest('.rev-ignore')) {
      try {
        cancelPendingInlineSave(id);
        await apiPost('/api/review/ignore', { ids: [id] });
        rState.selected.delete(id);
        await loadReviewTab();
        emit('fontes:refresh');
      } catch (err) {
        alert('Erro ao ignorar: ' + err.message);
      }
    } else if (e.target.closest('.rev-del-direct')) {
      confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
        cancelPendingInlineSave(id);
        await apiDelete('/api/review/pending', { ids: [id] });
        rState.selected.delete(id);
        await loadReviewTab();
        emit('fontes:refresh');
      });
    } else if (e.target.closest('.rev-restore')) {
      try {
        await apiPost('/api/review/restore', { ids: [id] });
        rState.selected.delete(id);
        await loadReviewTab();
        emit('fontes:refresh');
      } catch (err) {
        alert('Erro ao restaurar: ' + err.message);
      }
    } else if (e.target.closest('.rev-del-perm')) {
      confirmDelete(`Excluir "${item.title || item.id}" definitivamente dos ignorados?`, async () => {
        await apiDelete('/api/review/ignored', { ids: [id] });
        rState.selected.delete(id);
        await loadReviewTab();
        emit('fontes:refresh');
      });
    }
  });

  // Ações em lote Revisão (suporta cross-page via ids + overrides)
  const clearRevSel = () => {
    rState.selected.clear();
    syncRevSelection(true);
  };
  $('btnRevClearSel').addEventListener('click', clearRevSel);
  $('btnRevClearSelIg').addEventListener('click', clearRevSel);

  $('btnRevBulkApprove').addEventListener('click', async () => {
    const ids = [...rState.selected];
    if (!ids.length) return;
    try {
      await flushPendingInlineSaves();
      const overrides = {};
      $('revBody').querySelectorAll('tr[data-id]').forEach((tr) => {
        const id = tr.dataset.id;
        if (!rState.selected.has(id)) return;
        const base = rState.itemsById.get(id);
        if (base) overrides[id] = readRowPayload(tr, base);
      });
      await apiPost('/api/review/approve', { ids, overrides });
      rState.selected.clear();
      await Promise.all([loadReviewTab(), onRefreshCatalog()]);
      emit('fontes:refresh');
    } catch (err) {
      alert('Erro ao aprovar em lote: ' + err.message);
    }
  });

  $('btnRevBulkIgnore').addEventListener('click', async () => {
    const ids = [...rState.selected];
    if (!ids.length) return;
    try {
      await flushPendingInlineSaves();
      await apiPost('/api/review/ignore', { ids });
      rState.selected.clear();
      await loadReviewTab();
      emit('fontes:refresh');
    } catch (err) {
      alert('Erro ao ignorar em lote: ' + err.message);
    }
  });

  $('btnRevBulkDelDirect').addEventListener('click', () => {
    const ids = [...rState.selected];
    if (!ids.length) return;
    confirmDelete(`Excluir ${ids.length} vídeo(s) direto da revisão (sem enviar para Ignorados)?`, async () => {
      await flushPendingInlineSaves();
      await apiDelete('/api/review/pending', { ids });
      rState.selected.clear();
      await loadReviewTab();
      emit('fontes:refresh');
    });
  });

  $('btnRevBulkRestore').addEventListener('click', async () => {
    const ids = [...rState.selected];
    if (!ids.length) return;
    try {
      await apiPost('/api/review/restore', { ids });
      rState.selected.clear();
      await loadReviewTab();
      emit('fontes:refresh');
    } catch (err) {
      alert('Erro ao restaurar em lote: ' + err.message);
    }
  });

  $('btnRevBulkDelPerm').addEventListener('click', () => {
    const ids = [...rState.selected];
    if (!ids.length) return;
    confirmDelete(`Excluir definitivamente ${ids.length} vídeo(s) dos ignorados?`, async () => {
      await apiDelete('/api/review/ignored', { ids });
      rState.selected.clear();
      await loadReviewTab();
      emit('fontes:refresh');
    });
  });
}
