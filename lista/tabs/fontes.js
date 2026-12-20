import { apiDelete, apiGet, apiPatch, apiPost } from '../core/api.js';
import { emit, on, state } from '../core/state.js';
import {
  $,
  attachAutocomplete,
  canalClass,
  debounce,
  diaClass,
  esc,
  horarioClass,
  horarioShort,
  ptCollator,
  safeHttpUrl
} from '../utils/dom.js';
import { compileSearch, setSearchErrorUI } from '../utils/filters.js';
import { syncSelectionUI } from '../utils/table.js';
import { closeModal, confirmDelete, openModal } from '../modals/commonModals.js';

const fState = {
  sources: [],
  sourcesById: new Map(),
  autoSync: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null },
  globalRules: [],
  lastSyncLog: null,
  syncStatus: { running: false },
  reviewCounts: { pendingTotal: 0, ignoredTotal: 0, bySource: {} },
  editingSourceId: null,
  page: 1,
  pageSize: 100,
  sort: { key: '', dir: 'asc' },
  status: 'all',
  search: '',
  searchRegex: false,
  selected: new Set(),
  filtered: [],
  syncPoll: null
};

function fmtLimitLabel(n) {
  const v = Number(n) || 0;
  return v > 0 ? String(v) : 'Tudo';
}

function fmtDurRangeLabel(minSec, maxSec) {
  const a = Number(minSec) || 0;
  const b = Number(maxSec) || 0;
  if (!a && !b) return '';
  const fmt = (s) => (s % 60 === 0 ? `${s / 60}m` : `${s}s`);
  if (a && b) return `${fmt(a)}–${fmt(b)}`;
  return a ? `>= ${fmt(a)}` : `<= ${fmt(b)}`;
}

function formatRules(rules) {
  return (rules || []).map((r) => {
    const fl = [];
    if (r.kids === true) fl.push('KIDS');
    if (r.musica === true) fl.push('MUSICA');
    let right = r.canal || '';
    if (r.show_name || fl.length) right += ` | ${r.show_name || ''}`;
    if (fl.length) right += ` | ${fl.join(' ')}`;
    return `${r.keyword} => ${right}`;
  }).join('\n');
}

function parseRules(txt) {
  return String(txt || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((line) => {
    const idx = line.indexOf('=>');
    if (idx < 0) return null;
    const kw = line.slice(0, idx).trim();
    const right = line.slice(idx + 2).trim();
    if (!kw || !right) return null;
    const [canal, show, flagsRaw] = right.split('|').map(x => x.trim());
    const out = { keyword: kw, canal: canal || '', show_name: show || '' };
    if (flagsRaw) {
      const upper = flagsRaw.toUpperCase();
      if (upper.includes('KIDS')) out.kids = true;
      if (upper.includes('MUSIC')) out.musica = true;
    }
    return out;
  }).filter(Boolean);
}

function currentFontesPageItems() {
  const start = (fState.page - 1) * fState.pageSize;
  return fState.filtered.slice(start, start + fState.pageSize);
}

export function renderFontesBulkBar() {
  const bar = $('fontesBulkBar');
  if (!bar) return;
  const n = fState.selected.size;
  bar.hidden = state.activeTab !== 'fontes' || n === 0;
  $('fontesBulkCount').textContent = `${n} selecionada${n === 1 ? '' : 's'}`;
}

function syncFontesSelection(syncRowsDom = false) {
  const pageKeys = currentFontesPageItems().map(s => s.id);
  syncSelectionUI({
    tbody: $('fontesBody'),
    rowKeyAttr: 'data-id',
    chkSelector: '.src-chk',
    chkAllEl: $('chkFontesPage'),
    pageKeys,
    selectedSet: fState.selected,
    syncRowsDom,
    onRenderBulkBar: renderFontesBulkBar
  });
}

function renderSyncStatus() {
  const st = fState.syncStatus;
  const banner = $('syncStatusBanner');
  if (!banner) return;
  $('btnSyncAll').disabled = !!st.running;
  if (st.running) {
    banner.hidden = false;
    banner.textContent = `Sincronizando (${st.done}/${st.total}): ${st.currentSource || '...'} · +${st.added} novos até agora`;
  } else if (st.finishedAt) {
    banner.hidden = false;
    banner.textContent = `Sync finalizado: +${st.added} novos enviados para Revisão · ${st.skipped} conhecidos`
      + (st.skippedDuration ? ` · ${st.skippedDuration} curtos filtrados` : '')
      + (st.errors && st.errors.length ? ` · ${st.errors.length} erro(s)` : '');
  } else {
    banner.hidden = true;
  }
}

export function openSourceModal(src, prefill = null) {
  const opts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('');
  $('srcCanal').innerHTML = opts;
  fState.editingSourceId = src ? src.id : null;
  $('sourceModalTitle').textContent = src ? 'Editar Fonte' : 'Nova Fonte';
  $('srcUrl').value = src ? src.url : (prefill?.url || '');
  $('srcName').value = src ? src.name : (prefill?.name || '');

  const firstLim = src ? (Number(src.firstLimit) || 0) : 100;
  const nextLim = src ? (src.nextLimit !== undefined ? (Number(src.nextLimit) || 0) : 50) : 50;
  $('srcFirstLimit').value = firstLim > 0 ? String(firstLim) : '';
  $('srcNextLimit').value = nextLim > 0 ? String(nextLim) : '';

  const secToMinVal = (s) => {
    const n = Number(s) || 0;
    if (n <= 0) return '';
    return n % 60 === 0 ? String(n / 60) : String(Number((n / 60).toFixed(1)));
  };
  $('srcMinDurMin').value = src ? secToMinVal(src.minDuration) : '';
  $('srcMaxDurMin').value = src ? secToMinVal(src.maxDuration) : '';

  $('srcCanal').value = src ? src.canal : 'SBT';
  $('srcDia').value = src ? (src.dia || 'TODOS') : 'TODOS';
  $('srcShow').value = src ? (src.show_name || '') : '';
  $('srcKids').checked = src ? !!src.kids : false;
  $('srcMusica').checked = src ? !!src.musica : false;
  const hs = new Set(src && src.horarios ? src.horarios : ['MANHA', 'TARDE', 'NOITE']);
  $('srcHorarios').querySelectorAll('input').forEach((i) => { i.checked = hs.has(i.value); });
  $('srcRules').value = formatRules(src && src.rules);
  openModal('sourceModal');
}

export function renderFontesTable() {
  const tbody = $('fontesBody');
  if (!tbody) return;

  const totalAll = fState.sources.length;
  const totalActive = fState.sources.filter(s => s.enabled !== false).length;
  const totalInactive = totalAll - totalActive;

  if ($('fontesStatusPills')) {
    $('fontesStatusPills').querySelectorAll('.status-pill[data-status]').forEach((btn) => {
      const st = btn.dataset.status;
      if (st === 'all') btn.textContent = `Todas (${totalAll})`;
      else if (st === 'active') btn.textContent = `Ativas (${totalActive})`;
      else if (st === 'inactive') btn.textContent = `Inativas (${totalInactive})`;
    });
  }

  const gradeCounts = new Map();
  for (const it of state.items) {
    if (it && it.sourceId) gradeCounts.set(it.sourceId, (gradeCounts.get(it.sourceId) || 0) + 1);
  }
  const bySource = (fState.reviewCounts && fState.reviewCounts.bySource) || {};

  const compiled = compileSearch(fState.search, fState.searchRegex);
  setSearchErrorUI($('fontesSearchInput'), compiled.error);

  const list = fState.sources
    .map((s) => {
      const srcType = s.sourceType || (/[?&]list=/i.test(s.url || '') ? 'playlist' : (/\/show\b/i.test(s.url || '') ? 'show' : 'canal'));
      const cById = bySource[s.id] || { pending: 0, ignored: 0 };
      const cByName = (s.name && s.name !== s.id && bySource[s.name]) ? bySource[s.name] : { pending: 0, ignored: 0 };
      return {
        ...s,
        sourceType: srcType,
        gradeCount: gradeCounts.get(s.id) || 0,
        revCount: cById.pending + cByName.pending,
        ignCount: cById.ignored + cByName.ignored
      };
    })
    .filter((s) => {
      const ativo = s.enabled !== false;
      if (fState.status === 'active' && !ativo) return false;
      if (fState.status === 'inactive' && ativo) return false;
      if (fState.search.trim()) {
        const hay = `${s.name || ''} ${s.playlistTitle || ''} ${s.canal || ''} ${s.show_name || ''}`;
        if (!compiled.match(hay)) return false;
      }
      return true;
    });

  if (fState.sort.key) {
    const { key, dir } = fState.sort;
    const mult = dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (key === 'enabled') return ((a.enabled !== false ? 1 : 0) - (b.enabled !== false ? 1 : 0)) * mult;
      if (key === 'playlistCount' || key === 'gradeCount' || key === 'revCount' || key === 'ignCount') {
        return ((Number(a[key]) || 0) - (Number(b[key]) || 0)) * mult;
      }
      if (key === 'limit') {
        const la = a.syncedOnce ? (a.nextLimit ?? 50) : (a.firstLimit || 0);
        const lb = b.syncedOnce ? (b.nextLimit ?? 50) : (b.firstLimit || 0);
        return ((la || 999999) - (lb || 999999)) * mult;
      }
      if (key === 'lastSync') {
        const ta = a.lastSync ? Date.parse(a.lastSync) : 0;
        const tb = b.lastSync ? Date.parse(b.lastSync) : 0;
        return (ta - tb) * mult;
      }
      return ptCollator.compare(String(a[key] || ''), String(b[key] || '')) * mult;
    });
  }
  fState.filtered = list;

  document.querySelectorAll('#fontesTable thead th[data-fontes-sort]').forEach((th) => {
    const ind = th.querySelector('.sort-ind');
    if (!ind) return;
    ind.textContent = th.dataset.fontesSort === fState.sort.key
      ? (fState.sort.dir === 'asc' ? '▲' : '▼')
      : '';
  });

  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / fState.pageSize));
  if (fState.page > totalPages) fState.page = totalPages;
  const pageSources = currentFontesPageItems();

  if ($('fontesPageInfo')) {
    $('fontesPageInfo').textContent = `${total} fonte${total === 1 ? '' : 's'}`;
    $('fontesPageIndicator').textContent = `${fState.page} / ${totalPages}`;
    $('btnFontesPrev').disabled = fState.page <= 1;
    $('btnFontesNext').disabled = fState.page >= totalPages;
  }

  if (!pageSources.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="empty-cell">Nenhuma fonte encontrada.</td></tr>';
    if ($('chkFontesPage')) {
      $('chkFontesPage').checked = false;
      $('chkFontesPage').indeterminate = false;
    }
    renderFontesBulkBar();
    return;
  }

  tbody.innerHTML = pageSources.map((s) => {
    const chk = fState.selected.has(s.id);
    const isOn = s.enabled !== false;
    const hrs = (s.horarios || []).map(h => `<span class="badge ${horarioClass(h)}" title="${esc(h)}">${esc(horarioShort(h))}</span>`).join('');
    const flags = (s.kids ? '<span class="badge badge-kids">KIDS</span>' : '')
      + (s.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '');
    const minLbl = fmtDurRangeLabel(s.minDuration, s.maxDuration);
    const padParts = [
      `<span class="badge ${canalClass(s.canal)}">${esc(s.canal)}</span>`,
      `<span class="badge ${diaClass(s.dia)}">${esc(s.dia || 'TODOS')}</span>`,
      hrs,
      flags,
      minLbl ? `<span class="badge">${esc(minLbl)}</span>` : ''
    ].filter(Boolean).join('<span class="pad-sep">|</span>');

    const nextLim = s.nextLimit !== undefined ? Number(s.nextLimit) : 50;
    const limTxt = `Próx: ${fmtLimitLabel(nextLim)}`;
    const limSub = `<div class="muted-sub">1ª: ${fmtLimitLabel(s.firstLimit ?? 100)}</div>`;

    const lastTxt = s.lastSync ? `${new Date(s.lastSync).toLocaleDateString('pt-BR')} (+${s.lastAdded || 0})` : 'Nunca';
    const lastExtra = s.lastError
      ? `<div class="title-sub" style="color:var(--red)" title="${esc(s.lastError)}">Erro no último sync</div>`
      : (s.lastSkippedDur ? `<div class="title-sub">${s.lastSkippedDur} curto(s) filtrados</div>` : '');

    const isPl = s.sourceType === 'playlist';
    const tipoLabel = isPl ? 'Playlist' : (s.sourceType === 'show' ? 'Show' : 'Canal');
    const tipoCls = isPl ? 'badge-src-pl' : (s.sourceType === 'show' ? 'badge-src-show' : 'badge-src-ch');
    const totalPlTxt = (isPl && s.playlistCount) ? String(s.playlistCount) : '—';
    const cleanSub = (s.playlistTitle && s.playlistTitle.toLowerCase() !== 'show' && s.playlistTitle !== s.name) ? s.playlistTitle : '';
    const showSubTitle = cleanSub
      ? `<div class="title-sub src-real-title" title="${esc(cleanSub)}">${esc(cleanSub)}</div>`
      : '';

    return `<tr class="${chk ? 'selected' : ''}" data-id="${esc(s.id)}">
      <td class="col-check"><input type="checkbox" class="src-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div><a class="yt-chan-link" href="${esc(safeHttpUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></div>
        ${showSubTitle}
      </td>
      <td><button type="button" class="src-toggle-status ${isOn ? 'badge-status-on' : 'badge-status-off'}" title="Clique para ativar/desativar">${isOn ? 'Ativa' : 'Inativa'}</button></td>
      <td>
        ${padParts}
        ${s.show_name ? `<div class="title-sub">Programa: ${esc(s.show_name)}</div>` : ''}
      </td>
      <td><span class="badge ${tipoCls}">${tipoLabel}</span></td>
      <td>${totalPlTxt}</td>
      <td><button type="button" class="title-link src-jump-grade" title="Ver vídeos desta fonte na Grade Atual">${s.gradeCount}</button></td>
      <td><button type="button" class="title-link src-jump-rev" title="Ver pendentes desta fonte na Revisão">${s.revCount}</button></td>
      <td><button type="button" class="title-link src-jump-ign" title="Ver ignorados desta fonte na Revisão">${s.ignCount}</button></td>
      <td><div>${esc(limTxt)}</div>${limSub}</td>
      <td><div>${esc(lastTxt)}</div>${lastExtra}</td>
      <td class="col-actions" style="white-space:nowrap">
        <button type="button" class="btn-icon src-sync" title="Sincronizar vídeos desta fonte">⬇</button>
        <button type="button" class="btn-icon src-refresh-meta" title="Atualizar nome e total de vídeos (sem baixar)">↻</button>
        <button type="button" class="btn-icon src-edit" title="Editar fonte">✎</button>
        <button type="button" class="btn-icon del src-del" title="Excluir fonte">🗑</button>
      </td>
    </tr>`;
  }).join('');

  syncFontesSelection(false);
}

export async function loadFontesTab() {
  try {
    const j = await apiGet('/api/fontes');
    if (!j || !Array.isArray(j.sources)) throw new Error('Resposta inválida de fontes');
    fState.sources = j.sources;
    fState.sourcesById = new Map(j.sources.map(s => [s.id, s]));
    fState.autoSync = j.autoSync || { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null };
    fState.globalRules = Array.isArray(j.globalRules) ? j.globalRules : [];
    fState.lastSyncLog = j.lastSyncLog || null;
    fState.syncStatus = j.syncStatus || { running: false };
    fState.reviewCounts = j.reviewCounts || { pendingTotal: 0, ignoredTotal: 0, bySource: {} };

    state.fontesSnapshot = {
      sources: fState.sources,
      reviewCounts: fState.reviewCounts
    };

    if ($('tabBadgeFontes')) $('tabBadgeFontes').textContent = fState.sources.length;
    if ($('tabBadgeRevisao')) $('tabBadgeRevisao').textContent = fState.reviewCounts.pendingTotal ?? 0;

    const autoBtn = $('btnAutoSync');
    if (autoBtn) {
      const onAuto = !!fState.autoSync.enabled;
      autoBtn.classList.toggle('active', onAuto);
      autoBtn.setAttribute('aria-pressed', String(onAuto));
      autoBtn.textContent = onAuto ? 'Sync Auto: ON' : 'Sync Auto: OFF';
    }
    const daysSet = new Set(Array.isArray(fState.autoSync.days) ? fState.autoSync.days : [0, 1, 2, 3, 4, 5, 6]);
    $('syncDaysPills').querySelectorAll('.day-pill').forEach((btn) => {
      btn.classList.toggle('active', daysSet.has(Number(btn.dataset.day)));
    });
    $('inpSyncTime').value = fState.autoSync.time || '03:00';
    $('lastSyncInfo').textContent = fState.autoSync.lastRun
      ? 'Último sync: ' + new Date(fState.autoSync.lastRun).toLocaleString('pt-BR')
      : 'Último sync: nunca';
    $('btnViewSyncLog').hidden = !fState.lastSyncLog;
    $('btnGlobalRules').textContent = fState.globalRules.length
      ? `⚙ Regras Globais (${fState.globalRules.length})`
      : '⚙ Regras Globais';

    renderSyncStatus();
    renderFontesTable();

    if (fState.syncStatus.running && !fState.syncPoll) {
      fState.syncPoll = setInterval(async () => {
        try {
          await loadFontesTab();
          if (!fState.syncStatus.running) {
            clearInterval(fState.syncPoll);
            fState.syncPoll = null;
            emit('review:refresh');
          }
        } catch (err) {
          console.error('syncPoll:', err);
        }
      }, 1500);
    }
  } catch (err) {
    if (!fState.sources.length && $('fontesBody')) {
      $('fontesBody').innerHTML = `<tr><td colspan="12" class="empty-cell">Erro ao carregar fontes: ${esc(err.message)}</td></tr>`;
    }
    throw err;
  }
}

export function initFontesTab() {
  on('fontes:refresh', () => {
    loadFontesTab().catch(err => console.error('loadFontes:', err));
  });
  on('fontes:openNewPrefilled', (prefill) => {
    openSourceModal(null, prefill);
  });
  on('catalog:updated', () => {
    if (fState.sources.length) renderFontesTable();
  });

  attachAutocomplete($('srcShow'), () => state.programas, (val) => { $('srcShow').value = val; });

  const saveAutoSync = () => {
    const days = [...$('syncDaysPills').querySelectorAll('.day-pill.active')].map(b => Number(b.dataset.day));
    const enabled = $('btnAutoSync') ? $('btnAutoSync').classList.contains('active') : false;
    return apiPatch('/api/fontes/config', {
      enabled,
      days,
      time: $('inpSyncTime').value || '03:00'
    }).catch(err => console.error('saveAutoSync:', err));
  };

  if ($('btnAutoSync')) {
    $('btnAutoSync').addEventListener('click', () => {
      const btn = $('btnAutoSync');
      const next = !btn.classList.contains('active');
      btn.classList.toggle('active', next);
      btn.setAttribute('aria-pressed', String(next));
      btn.textContent = next ? 'Sync Auto: ON' : 'Sync Auto: OFF';
      saveAutoSync();
    });
  }
  $('inpSyncTime').addEventListener('change', saveAutoSync);
  $('syncDaysPills').addEventListener('click', (e) => {
    const btn = e.target.closest('.day-pill');
    if (!btn) return;
    btn.classList.toggle('active');
    saveAutoSync();
  });

  $('btnGlobalRules').addEventListener('click', () => {
    $('globalRulesInput').value = formatRules(fState.globalRules);
    openModal('globalRulesModal');
  });

  $('globalRulesForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const globalRules = parseRules($('globalRulesInput').value);
    try {
      await apiPatch('/api/fontes/config', { globalRules });
      closeModal('globalRulesModal');
      loadFontesTab();
    } catch (err) {
      alert('Erro ao salvar regras: ' + err.message);
    }
  });

  $('btnViewSyncLog').addEventListener('click', () => {
    const log = fState.lastSyncLog;
    if (!log) return;
    $('syncLogSub').textContent = log.at ? `Executado em ${new Date(log.at).toLocaleString('pt-BR')}` : '';
    const rows = (log.items || []).map((it) => {
      const st = it.status === 'err'
        ? `<span class="badge badge-dup">ERRO</span> <span class="title-sub">${esc(it.error || '')}</span>`
        : '<span class="badge badge-kids">OK</span>';
      const samples = (it.filteredSamples || []).map(x => `${x.title} (${x.duration_string || '0s'})`).join('\n');
      const durCell = it.skippedDuration
        ? `<span title="${esc(samples)}">${it.skippedDuration} curto(s)</span>`
        : '0';
      return `<tr>
        <td>${esc(it.sourceName)}</td>
        <td>${st}</td>
        <td>${it.fetched || 0}</td>
        <td>+${it.added || 0}</td>
        <td>${it.skippedKnown || 0}</td>
        <td>${durCell}</td>
      </tr>`;
    }).join('');
    $('syncLogContent').innerHTML = rows
      ? `<table class="sync-log-table"><thead><tr><th>Fonte</th><th>Status</th><th>Lidos</th><th>Novos</th><th>Conhecidos</th><th>Curtos filtrados</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<div class="empty-cell">Nenhum detalhe registrado.</div>';
    openModal('syncLogModal');
  });

  document.querySelectorAll('#fontesTable thead th[data-fontes-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.fontesSort;
      if (fState.sort.key === k) fState.sort.dir = fState.sort.dir === 'asc' ? 'desc' : 'asc';
      else { fState.sort.key = k; fState.sort.dir = 'asc'; }
      renderFontesTable();
    });
  });

  $('btnSyncAll').addEventListener('click', async () => {
    const hasSelection = fState.selected.size > 0;
    const payload = hasSelection ? { sourceIds: [...fState.selected] } : {};
    if (!hasSelection && !fState.sources.some(s => s.enabled !== false)) return;
    try {
      await apiPost('/api/fontes/sync', payload);
      loadFontesTab();
    } catch (err) {
      alert('Erro ao sincronizar: ' + err.message);
    }
  });

  $('btnNewSource').addEventListener('click', () => openSourceModal(null));

  $('sourceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const hrs = [...$('srcHorarios').querySelectorAll('input:checked')].map(i => i.value);
    const minDur = Math.max(0, Math.round((Number($('srcMinDurMin').value) || 0) * 60));
    const maxDur = Math.max(0, Math.round((Number($('srcMaxDurMin').value) || 0) * 60));
    const payload = {
      url: $('srcUrl').value.trim(),
      name: $('srcName').value.trim() || $('srcUrl').value.trim(),
      firstLimit: Number($('srcFirstLimit').value) || 0,
      nextLimit: Number($('srcNextLimit').value) || 0,
      minDuration: minDur,
      maxDuration: maxDur,
      canal: $('srcCanal').value,
      dia: $('srcDia').value,
      horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
      show_name: $('srcShow').value.trim(),
      kids: $('srcKids').checked,
      musica: $('srcMusica').checked,
      rules: parseRules($('srcRules').value)
    };
    try {
      if (fState.editingSourceId) {
        await apiPatch(`/api/fontes/${encodeURIComponent(fState.editingSourceId)}`, payload);
      } else {
        await apiPost('/api/fontes', payload);
      }
      closeModal('sourceModal');
      loadFontesTab();
    } catch (err) {
      alert('Erro ao salvar fonte: ' + err.message);
    }
  });

  $('fontesBody').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;
    if (e.target.classList.contains('src-chk')) {
      if (e.target.checked) fState.selected.add(id);
      else fState.selected.delete(id);
      tr.classList.toggle('selected', e.target.checked);
      syncFontesSelection(false);
      return;
    }
    const src = fState.sourcesById.get(id);
    if (!src) return;

    if (e.target.closest('.src-toggle-status')) {
      try {
        const next = src.enabled === false;
        await apiPatch(`/api/fontes/${encodeURIComponent(id)}`, { enabled: next });
        src.enabled = next;
        renderFontesTable();
      } catch (err) {
        alert('Erro ao alterar status: ' + err.message);
      }
    } else if (e.target.closest('.src-jump-grade')) {
      emit('grade:openWithFilter', { sources: [{ val: src.id, label: src.name || src.id, neg: false }], deadOnly: false });
    } else if (e.target.closest('.src-jump-rev')) {
      emit('review:openWithSource', { sourceName: src.name, mode: 'pending' });
    } else if (e.target.closest('.src-jump-ign')) {
      emit('review:openWithSource', { sourceName: src.name, mode: 'ignored' });
    } else if (e.target.closest('.src-refresh-meta')) {
      const btn = e.target.closest('.src-refresh-meta');
      btn.disabled = true;
      try {
        await apiPost('/api/fontes/refresh-meta', { ids: [id] });
        await loadFontesTab();
      } catch (err) {
        alert('Erro ao atualizar metadados: ' + err.message);
      } finally {
        btn.disabled = false;
      }
    } else if (e.target.closest('.src-sync')) {
      await apiPost('/api/fontes/sync', { sourceId: id }).catch(err => alert(err.message));
      loadFontesTab();
    } else if (e.target.closest('.src-edit')) {
      openSourceModal(src);
    } else if (e.target.closest('.src-del')) {
      confirmDelete(`Remover a fonte "${src.name}"? Os vídeos já aprovados na grade não serão apagados.`, async () => {
        await apiDelete(`/api/fontes/${encodeURIComponent(id)}`);
        fState.selected.delete(id);
        await loadFontesTab();
      });
    }
  });

  if ($('fontesStatusPills')) {
    $('fontesStatusPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.status-pill[data-status]');
      if (!btn) return;
      fState.status = btn.dataset.status;
      fState.page = 1;
      $('fontesStatusPills').querySelectorAll('.status-pill').forEach(b => b.classList.toggle('active', b === btn));
      renderFontesTable();
    });
  }

  if ($('fontesSearchInput')) {
    const onSearch = debounce((val) => {
      fState.search = val;
      fState.page = 1;
      renderFontesTable();
    }, 120);
    $('fontesSearchInput').addEventListener('input', (e) => onSearch(e.target.value));
  }

  if ($('btnFontesRegex')) {
    $('btnFontesRegex').addEventListener('click', () => {
      fState.searchRegex = !fState.searchRegex;
      $('btnFontesRegex').classList.toggle('active', fState.searchRegex);
      $('btnFontesRegex').setAttribute('aria-pressed', String(fState.searchRegex));
      fState.page = 1;
      renderFontesTable();
    });
  }

  if ($('btnRefreshAllMeta')) {
    $('btnRefreshAllMeta').addEventListener('click', async () => {
      const btn = $('btnRefreshAllMeta');
      const payload = fState.selected.size > 0 ? { ids: [...fState.selected] } : {};
      btn.disabled = true;
      try {
        await apiPost('/api/fontes/refresh-meta', payload);
        setTimeout(() => { loadFontesTab().catch(() => {}); }, 2500);
      } catch (err) {
        alert('Erro ao atualizar metadados: ' + err.message);
      } finally {
        setTimeout(() => { btn.disabled = false; }, 2500);
      }
    });
  }

  if ($('chkFontesPage')) {
    $('chkFontesPage').addEventListener('change', (e) => {
      const onChk = e.target.checked;
      currentFontesPageItems().forEach((s) => {
        if (onChk) fState.selected.add(s.id);
        else fState.selected.delete(s.id);
      });
      syncFontesSelection(true);
    });
  }

  if ($('btnFontesClearSel')) {
    $('btnFontesClearSel').addEventListener('click', () => {
      fState.selected.clear();
      syncFontesSelection(true);
    });
  }

  if ($('btnFontesBulkSync')) {
    $('btnFontesBulkSync').addEventListener('click', async () => {
      const ids = [...fState.selected];
      if (!ids.length) return;
      await apiPost('/api/fontes/sync', { sourceIds: ids }).catch(err => alert(err.message));
      fState.selected.clear();
      loadFontesTab();
    });
  }

  if ($('btnFontesBulkEnable')) {
    $('btnFontesBulkEnable').addEventListener('click', async () => {
      const ids = [...fState.selected];
      if (!ids.length) return;
      try {
        await apiPatch('/api/fontes/bulk', { ids, enabled: true });
        fState.selected.clear();
        await loadFontesTab();
      } catch (err) {
        alert('Erro ao ativar: ' + err.message);
      }
    });
  }

  if ($('btnFontesBulkDisable')) {
    $('btnFontesBulkDisable').addEventListener('click', async () => {
      const ids = [...fState.selected];
      if (!ids.length) return;
      try {
        await apiPatch('/api/fontes/bulk', { ids, enabled: false });
        fState.selected.clear();
        await loadFontesTab();
      } catch (err) {
        alert('Erro ao desativar: ' + err.message);
      }
    });
  }

  if ($('btnFontesBulkDel')) {
    $('btnFontesBulkDel').addEventListener('click', () => {
      const ids = [...fState.selected];
      if (!ids.length) return;
      confirmDelete(`Excluir ${ids.length} fonte(s) selecionada(s)? Os vídeos já aprovados na grade não serão apagados.`, async () => {
        await apiDelete('/api/fontes/bulk', { ids });
        fState.selected.clear();
        await loadFontesTab();
      });
    });
  }

  $('btnFontesPrev').addEventListener('click', () => {
    if (fState.page > 1) { fState.page--; renderFontesTable(); }
  });
  $('btnFontesNext').addEventListener('click', () => {
    const max = Math.max(1, Math.ceil(fState.filtered.length / fState.pageSize));
    if (fState.page < max) { fState.page++; renderFontesTable(); }
  });
  $('fontesPageSizeSelect').addEventListener('change', (e) => {
    fState.pageSize = Number(e.target.value) || 50;
    fState.page = 1;
    renderFontesTable();
  });
}
