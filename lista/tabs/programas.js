import { apiDelete, apiGet, apiPatch, apiPost } from '../core/api.js';
import { emit, on, state } from '../core/state.js';
import { $, canalClass, debounce, diaClass, esc, flagPillClass, horarioClass, horarioShort, normStr, ptCollator, TIPO_LABELS } from '../utils/dom.js';
import { compileSearch, dayMatches, flagMatches, matchPillFilter, setSearchErrorUI } from '../utils/filters.js';

function addPillEntry(arr, val) {
  if (!val || arr.some(e => e.val === val)) return;
  arr.push({ val, neg: false });
}
function removePillEntry(arr, val) {
  const idx = arr.findIndex(e => e.val === val);
  if (idx >= 0) arr.splice(idx, 1);
}
function togglePillEntry(arr, val) {
  const entry = arr.find(e => e.val === val);
  if (entry) entry.neg = !entry.neg;
}
import { syncSelectionUI } from '../utils/table.js';
import { closeModal, confirmDelete, openConfirmDialog, openModal } from '../modals/commonModals.js';

const progState = {
  filtered: [],
  selected: new Set(),
  filters: {
    search: '',
    searchRegex: false,
    emissoras: [],
    tipos: [],
    horarios: [],
    dias: [],
    flags: []
  },
  sort: { key: 'nome', dir: 'asc' },
  page: 1,
  pageSize: 100,
  editingId: null,
  sanitizeTarget: 'grade'
};

const HORARIO_SHORT = { MANHA: 'M', TARDE: 'T', NOITE: 'N', MADRUGADA: 'Mad' };
const VALID_DIAS = ['SEG_A_SEX', 'SEG_A_SAB', 'TODOS', 'SAB', 'DOM', 'SAB|DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'UNKNOWN'];

function buildGradeCountMap() {
  const map = new Map();
  for (const it of (state.items || [])) {
    if (!it || !it.show_name) continue;
    const k = `${normStr(it.canal)}|${normStr(it.show_name)}`;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return map;
}

function enrichCatalogItems(items) {
  const counts = buildGradeCountMap();
  return (items || []).map(p => {
    const k = `${normStr(p.emissora)}|${normStr(p.nome)}`;
    const liveCount = state.items.length ? (counts.get(k) || 0) : (Number(p.gradeCount) || 0);
    return {
      ...p,
      gradeCount: liveCount,
      _search: normStr(`${p.nome || ''} ${p.emissora || ''} ${p.tipo || ''} ${p.dia || ''} ${(p.horarios || []).join(' ')}`)
    };
  });
}

function updateStatsSummary() {
  const all = state.catalogProgramas || [];
  if ($('tabBadgeProgramas')) $('tabBadgeProgramas').textContent = String(all.length);
}

function populateFilterOptions() {
  const all = state.catalogProgramas || [];
  const emSel = $('progFilterEmissora');
  if (emSel) {
    const emissoras = [...new Set([
      ...all.map(p => p.emissora),
      ...(state.channels || []).map(c => String(c.canal || '').toUpperCase()).filter(c => c && c !== 'COMERCIAL' && c !== 'UNKNOWN')
    ].filter(Boolean))].sort((a, b) => ptCollator.compare(a, b));
    emSel.innerHTML = `<option value="">+ Emissora</option>` +
      emissoras.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
  }
  const modalEm = $('progModalEmissora');
  if (modalEm) {
    const prev = modalEm.value;
    const emissoras = [...new Set([
      'GLOBO', 'SBT', 'CULTURA', 'BAND', 'RECORD', 'MANCHETE', 'MTV',
      ...all.map(p => p.emissora),
      ...(state.channels || []).map(c => String(c.canal || '').toUpperCase()).filter(c => c && c !== 'COMERCIAL' && c !== 'UNKNOWN')
    ].filter(Boolean))].sort((a, b) => ptCollator.compare(a, b));
    modalEm.innerHTML = emissoras.map(e => `<option value="${esc(e)}"${e === prev ? ' selected' : ''}>${esc(e)}</option>`).join('');
  }
}

export function renderProgramasBulkBar() {
  const bar = $('progBulkBar');
  if (!bar) return;
  const n = progState.selected.size;
  bar.hidden = state.activeTab !== 'programas' || n === 0;
  if ($('progBulkCount')) $('progBulkCount').textContent = `${n} selecionado(s)`;
}

function syncProgSelection(syncRowsDom = false) {
  const totalPages = Math.max(1, Math.ceil(progState.filtered.length / progState.pageSize));
  const page = Math.min(progState.page, totalPages);
  const start = (page - 1) * progState.pageSize;
  const pageIds = progState.filtered.slice(start, start + progState.pageSize).map(p => p.id);
  syncSelectionUI({
    tbody: $('programasTbody'),
    rowKeyAttr: 'data-id',
    chkSelector: '.row-check',
    chkAllEl: $('progCheckAll'),
    selectedSet: progState.selected,
    pageKeys: pageIds,
    syncRowsDom
  });
  renderProgramasBulkBar();
}

function renderProgActivePills() {
  const wrap = $('progActivePills');
  const row = $('progPillsRow');
  if (!wrap || !row) return;
  const f = progState.filters;
  const pills = [];
  const push = (cat, entry, label, cls) => {
    const negCls = entry.neg ? ' pill-neg' : '';
    const prefix = entry.neg ? '≠ ' : '';
    pills.push(
      `<span class="pill pill-clickable ${cls}${negCls}" data-cat="${cat}" data-val="${esc(entry.val)}" title="Clique para alternar Incluir / Exceto">${prefix}${esc(label)} <button type="button" class="pill-rm" data-cat="${cat}" data-val="${esc(entry.val)}" title="Remover filtro">×</button></span>`
    );
  };
  f.emissoras.forEach(e => push('emissoras', e, `Emissora: ${e.val}`, canalClass(e.val)));
  f.tipos.forEach(e => push('tipos', e, `Tipo: ${e.val === '__none__' ? 'Sem tipo' : (TIPO_LABELS[e.val] || e.val)}`, 'pill-prog'));
  f.dias.forEach(e => push('dias', e, `Dia: ${e.val}`, diaClass(e.val)));
  f.horarios.forEach(e => push('horarios', e, `Horário: ${e.val === 'NONE' ? 'Sem horário' : e.val}`, e.val === 'NONE' ? 'pill-prog' : horarioClass(e.val)));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  f.flags.forEach(e => push('flags', e, `Flag: ${flagNames[e.val] || e.val}`, flagPillClass(e.val)));

  wrap.innerHTML = pills.join('');
  const hasAny = pills.length > 0 || f.search.trim() !== '';
  if ($('btnProgClearFilters')) $('btnProgClearFilters').hidden = !hasAny;
  row.hidden = !hasAny;
}

export function applyProgramasFiltersAndSort() {
  const f = progState.filters;
  const compiled = compileSearch(f.search, f.searchRegex);
  setSearchErrorUI($('progSearch'), compiled.error);

  let rows = (state.catalogProgramas || []).filter(p => {
    if (f.search.trim() && compiled.matchNorm && !compiled.matchNorm(p._search || '')) return false;
    if (!matchPillFilter(f.emissoras, v => p.emissora === v)) return false;
    if (!matchPillFilter(f.tipos, tp => tp === '__none__' ? !p.tipo : p.tipo === tp)) return false;
    if (!matchPillFilter(f.dias, fd => fd === 'UNKNOWN' ? p.dia === 'UNKNOWN' : dayMatches(p.dia, fd))) return false;
    if (!matchPillFilter(f.horarios, h => h === 'NONE' ? (!p.horarios || !p.horarios.length) : (p.horarios || []).includes(h))) return false;
    if (!matchPillFilter(f.flags, fl => flagMatches(p, fl))) return false;
    return true;
  });

  const { key, dir } = progState.sort;
  const mult = dir === 'desc' ? -1 : 1;
  rows.sort((a, b) => {
    if (key === 'gradeCount') return ((a.gradeCount || 0) - (b.gradeCount || 0)) * mult || ptCollator.compare(a.nome, b.nome);
    if (key === 'kids') return ((a.kids ? 1 : 0) - (b.kids ? 1 : 0)) * mult || ptCollator.compare(a.nome, b.nome);
    if (key === 'horarios') return ((a.horarios || []).join(',').localeCompare((b.horarios || []).join(','))) * mult;
    return ptCollator.compare(String(a[key] || ''), String(b[key] || '')) * mult || ptCollator.compare(a.nome, b.nome);
  });

  progState.filtered = rows;
  const totalPages = Math.max(1, Math.ceil(rows.length / progState.pageSize));
  if (progState.page > totalPages) progState.page = totalPages;

  renderProgActivePills();
  renderProgramasTable();
}

function renderProgramasTable() {
  const tbody = $('programasTbody');
  if (!tbody) return;

  document.querySelectorAll('#programasTable thead th.sortable').forEach(th => {
    const k = th.dataset.sort;
    const ind = th.querySelector('.sort-ind');
    if (progState.sort.key === k) {
      th.classList.add('sorted');
      if (ind) ind.textContent = progState.sort.dir === 'asc' ? '▲' : '▼';
    } else {
      th.classList.remove('sorted');
      if (ind) ind.textContent = '';
    }
  });

  const total = progState.filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / progState.pageSize));
  const page = Math.min(progState.page, totalPages);
  const start = (page - 1) * progState.pageSize;
  const slice = progState.filtered.slice(start, start + progState.pageSize);

  if ($('progCountInfo')) $('progCountInfo').textContent = `${total} resultado${total === 1 ? '' : 's'}`;
  if ($('progPageInfo')) $('progPageInfo').textContent = `${page} / ${totalPages}`;
  if ($('progPrevPage')) $('progPrevPage').disabled = page <= 1;
  if ($('progNextPage')) $('progNextPage').disabled = page >= totalPages;

  if (!slice.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty-cell">Nenhum programa encontrado com os filtros atuais.</td></tr>`;
    syncProgSelection(false);
    return;
  }

  tbody.innerHTML = slice.map(p => {
    const sel = progState.selected.has(p.id);
    const hrs = (p.horarios && p.horarios.length)
      ? p.horarios.map(h => `<span class="badge ${horarioClass(h)}" title="${esc(h)}">${esc(horarioShort(h))}</span>`).join('')
      : '—';
    const diaBadge = `<span class="badge ${diaClass(p.dia)}">${esc(p.dia)}</span>`;
    const tipoHtml = p.tipo
      ? `<button type="button" class="badge badge-tipo badge-click" data-act="filter-tipo" title="Filtrar por tipo">${esc(TIPO_LABELS[p.tipo] || p.tipo)}</button>`
      : '—';
    const flagsHtml = (p.kids ? '<span class="badge badge-kids">KIDS</span>' : '') +
      (p.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '') || '—';
    const nomeAct = p.gradeCount > 0 ? 'goto-grade' : 'goto-buscar';
    const nomeTitle = p.gradeCount > 0 ? 'Ver vídeos deste programa na Grade Atual' : 'Sem vídeos na Grade — clique para buscar no YouTube';
    const gradeCell = p.gradeCount > 0
      ? `<button type="button" class="prog-count-link has-videos" data-act="goto-grade" title="Ver vídeos na Grade Atual">${p.gradeCount}</button>`
      : `<button type="button" class="prog-count-link" data-act="goto-buscar" title="Sem vídeos na Grade — clique para buscar no YouTube">0</button>`;
    const delTitle = p.gradeCount > 0
      ? `Exclua os ${p.gradeCount} vídeo(s) na Grade antes de remover`
      : 'Excluir programa do catálogo';

    return `<tr data-id="${esc(p.id)}" class="${sel ? 'selected' : ''}">
      <td class="col-check"><input type="checkbox" class="row-check" ${sel ? 'checked' : ''}></td>
      <td class="title-cell"><button type="button" class="title-link" data-act="${nomeAct}" title="${esc(nomeTitle)}">${esc(p.nome)}</button></td>
      <td><button type="button" class="badge ${canalClass(p.emissora)} badge-click" data-act="filter-emissora" title="Filtrar por ${esc(p.emissora)}">${esc(p.emissora)}</button></td>
      <td>${tipoHtml}</td>
      <td>${diaBadge}</td>
      <td>${hrs}</td>
      <td>${flagsHtml}</td>
      <td>${gradeCell}</td>
      <td class="col-actions">
        <button type="button" class="btn-icon" data-act="edit" title="Editar programa">✎</button>
        <button type="button" class="btn-icon" data-act="goto-buscar" title="Buscar no YouTube">⌕</button>
        <button type="button" class="btn-icon" data-act="sync-one" title="Aplicar metadados na Grade">↻</button>
        <button type="button" class="btn-icon del" data-act="delete" title="${esc(delTitle)}">🗑</button>
      </td>
    </tr>`;
  }).join('');

  syncProgSelection(false);
}

function openProgramaModal(prog = null) {
  progState.editingId = prog ? prog.id : null;
  populateFilterOptions();
  $('progModalTitle').textContent = prog ? 'Editar programa' : 'Novo programa';
  if ($('progModalSub')) {
    $('progModalSub').textContent = prog ? `${prog.emissora}: ${prog.nome}` : '';
    $('progModalSub').hidden = !prog;
  }
  $('progModalNome').value = prog ? prog.nome : '';
  $('progModalEmissora').value = prog ? prog.emissora : 'GLOBO';
  $('progModalTipo').value = prog ? (prog.tipo || '') : 'variedades';
  $('progModalDia').value = prog ? (prog.dia || 'SEG_A_SEX') : 'SEG_A_SEX';
  if ($('progModalKids')) $('progModalKids').dataset.state = (prog && prog.kids) ? 'yes' : 'no';
  if ($('progModalMusica')) $('progModalMusica').dataset.state = (prog && prog.musica) ? 'yes' : 'no';

  const hrs = new Set(prog ? (prog.horarios || []) : []);
  document.querySelectorAll('#progModalHorarios .edit-pill').forEach(btn => {
    btn.dataset.state = hrs.has(btn.dataset.hr) ? 'yes' : 'no';
  });

  const syncWrap = $('progModalSyncWrap');
  if (syncWrap) {
    syncWrap.hidden = !(prog && prog.gradeCount > 0);
    if ($('progModalSyncGrade')) $('progModalSyncGrade').checked = false;
    if ($('progModalSyncOverwrite')) $('progModalSyncOverwrite').checked = false;
    if ($('progModalSyncCount')) $('progModalSyncCount').textContent = String(prog ? prog.gradeCount : 0);
  }
  if ($('progModalErr')) $('progModalErr').textContent = '';
  openModal('programaModal');
  $('progModalNome').focus();
}

async function saveProgramaModal(e) {
  e.preventDefault();
  const nome = $('progModalNome').value.trim();
  const emissora = $('progModalEmissora').value.trim();
  const tipo = $('progModalTipo').value.trim();
  const dia = $('progModalDia').value.trim();
  const kids = $('progModalKids') ? $('progModalKids').dataset.state === 'yes' : false;
  const musica = $('progModalMusica') ? $('progModalMusica').dataset.state === 'yes' : false;
  const horarios = [...document.querySelectorAll('#progModalHorarios .edit-pill[data-state="yes"]')].map(b => b.dataset.hr);

  if (!nome || !emissora) {
    if ($('progModalErr')) $('progModalErr').textContent = 'Informe nome e emissora.';
    return;
  }

  try {
    if (progState.editingId) {
      const syncGrade = !!($('progModalSyncGrade') && $('progModalSyncGrade').checked);
      const syncOverwrite = !!($('progModalSyncOverwrite') && $('progModalSyncOverwrite').checked);
      await apiPatch(`/api/programas/${encodeURIComponent(progState.editingId)}`, {
        nome, emissora, tipo, dia, horarios, kids, musica, syncGrade, syncOverwrite
      });
      if (syncGrade) emit('catalog:reload');
    } else {
      await apiPost('/api/programas', { nome, emissora, tipo, dia, horarios, kids, musica });
    }
    closeModal('programaModal');
    await loadProgramasTab();
  } catch (err) {
    if ($('progModalErr')) $('progModalErr').textContent = err.message || 'Erro ao salvar programa';
  }
}

async function openSanitizeModal(target, singleProg = null) {
  progState.sanitizeTarget = target;
  progState.sanitizeSingleId = singleProg ? singleProg.id : '';
  $('sanitizeModalTitle').textContent = singleProg
    ? `Sincronizar "${singleProg.nome}" (${singleProg.emissora}) na Grade`
    : (target === 'grade' ? 'Sanear Grade Atual pelo Catálogo' : 'Sanear Fila de Revisão pelo Catálogo');
  $('sanitizeOverwrite').checked = false;
  $('sanitizePreviewBody').innerHTML = '<p class="muted">Calculando preview...</p>';
  $('btnRunSanitize').disabled = true;
  openModal('sanitizeModal');
  await refreshSanitizePreview();
}

async function refreshSanitizePreview() {
  const overwrite = $('sanitizeOverwrite').checked;
  $('sanitizePreviewBody').innerHTML = '<p class="muted">Analisando...</p>';
  $('btnRunSanitize').disabled = true;
  try {
    const res = await apiPost('/api/programas/sanitize', {
      target: progState.sanitizeTarget,
      dryRun: true,
      overwrite,
      id: progState.sanitizeSingleId || undefined
    });
    const f = res.fields || {};
    const fieldSummary = Object.entries(f)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `<strong>${esc(k)}</strong>: ${v}`)
      .join(' · ') || 'nenhum campo pendente';

    const sampleHtml = (res.samples || []).length
      ? `<ul class="sanitize-samples">${res.samples.map(s =>
          `<li><span class="badge ${canalClass(s.canal)}">${esc(s.canal)}</span> <strong>${esc(s.show_name)}</strong> — ${esc(s.title)}<br><small>${esc(s.changes.join(' | '))}</small></li>`
        ).join('')}</ul>`
      : '<p class="muted">Nenhum vídeo precisa ser alterado com essa opção.</p>';

    $('sanitizePreviewBody').innerHTML = `
      <div class="sanitize-stats">
        <div>Analisados: <strong>${res.totalScanned}</strong></div>
        <div>Encontrados no catálogo: <strong>${res.matched}</strong></div>
        <div>Serão atualizados: <strong>${res.updated}</strong></div>
      </div>
      <div class="sanitize-fields">Campos: ${fieldSummary}</div>
      ${sampleHtml}
    `;
    $('btnRunSanitize').disabled = res.updated === 0;
  } catch (err) {
    $('sanitizePreviewBody').innerHTML = `<p class="err">${esc(err.message || 'Erro no preview')}</p>`;
  }
}

async function runSanitizeCommit() {
  const overwrite = $('sanitizeOverwrite').checked;
  $('btnRunSanitize').disabled = true;
  try {
    await apiPost('/api/programas/sanitize', {
      target: progState.sanitizeTarget,
      dryRun: false,
      overwrite,
      id: progState.sanitizeSingleId || undefined
    });
    closeModal('sanitizeModal');
    if (progState.sanitizeTarget === 'grade') emit('catalog:reload');
    else emit('review:reload');
    await loadProgramasTab();
  } catch (err) {
    $('sanitizePreviewBody').innerHTML = `<p class="err">${esc(err.message || 'Erro ao aplicar saneamento')}</p>`;
    $('btnRunSanitize').disabled = false;
  }
}

export async function loadProgramasTab() {
  const data = await apiGet('/api/programas');
  state.catalogProgramas = enrichCatalogItems(data.items || []);
  updateStatsSummary();
  populateFilterOptions();
  applyProgramasFiltersAndSort();
}

export function initProgramasTab() {
  const debouncedFilter = debounce(() => {
    progState.page = 1;
    applyProgramasFiltersAndSort();
  }, 150);

  $('progSearch')?.addEventListener('input', (e) => {
    progState.filters.search = e.target.value;
    debouncedFilter();
  });
  $('progSearchRegex')?.addEventListener('click', () => {
    progState.filters.searchRegex = !progState.filters.searchRegex;
    $('progSearchRegex').classList.toggle('active', progState.filters.searchRegex);
    $('progSearchRegex').setAttribute('aria-pressed', progState.filters.searchRegex ? 'true' : 'false');
    progState.page = 1;
    applyProgramasFiltersAndSort();
  });

  $('programaForm')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.edit-pill');
    if (!pill) return;
    pill.dataset.state = pill.dataset.state === 'yes' ? 'no' : 'yes';
  });

  const bindPillSelect = (id, key) => {
    $(id)?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (!val) return;
      addPillEntry(progState.filters[key], val);
      e.target.value = '';
      progState.page = 1;
      applyProgramasFiltersAndSort();
    });
  };
  bindPillSelect('progFilterEmissora', 'emissoras');
  bindPillSelect('progFilterTipo', 'tipos');
  bindPillSelect('progFilterHorario', 'horarios');
  bindPillSelect('progFilterDia', 'dias');
  bindPillSelect('progFilterKids', 'flags');

  $('progActivePills')?.addEventListener('click', (e) => {
    const rm = e.target.closest('.pill-rm');
    if (rm) {
      e.stopPropagation();
      const { cat, val } = rm.dataset;
      if (cat && progState.filters[cat]) {
        removePillEntry(progState.filters[cat], val);
        progState.page = 1;
        applyProgramasFiltersAndSort();
      }
      return;
    }
    const pill = e.target.closest('.pill-clickable');
    if (pill) {
      const { cat, val } = pill.dataset;
      if (cat && progState.filters[cat]) {
        togglePillEntry(progState.filters[cat], val);
        progState.page = 1;
        applyProgramasFiltersAndSort();
      }
    }
  });

  $('btnProgClearFilters')?.addEventListener('click', () => {
    progState.filters = {
      search: '',
      searchRegex: progState.filters.searchRegex,
      emissoras: [],
      tipos: [],
      horarios: [],
      dias: [],
      flags: []
    };
    if ($('progSearch')) $('progSearch').value = '';
    setSearchErrorUI($('progSearch'), null);
    progState.page = 1;
    applyProgramasFiltersAndSort();
  });

  document.querySelectorAll('#programasTable th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (progState.sort.key === key) {
        progState.sort.dir = progState.sort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        progState.sort = { key, dir: key === 'gradeCount' ? 'desc' : 'asc' };
      }
      applyProgramasFiltersAndSort();
    });
  });

  $('progPrevPage')?.addEventListener('click', () => {
    if (progState.page > 1) { progState.page--; renderProgramasTable(); }
  });
  $('progNextPage')?.addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(progState.filtered.length / progState.pageSize));
    if (progState.page < totalPages) { progState.page++; renderProgramasTable(); }
  });
  $('progPageSize')?.addEventListener('change', (e) => {
    progState.pageSize = Number(e.target.value) || 100;
    progState.page = 1;
    renderProgramasTable();
  });

  $('progCheckAll')?.addEventListener('change', (e) => {
    const start = (progState.page - 1) * progState.pageSize;
    const slice = progState.filtered.slice(start, start + progState.pageSize);
    for (const p of slice) {
      if (e.target.checked) progState.selected.add(p.id);
      else progState.selected.delete(p.id);
    }
    syncProgSelection(true);
  });

  $('programasTbody')?.addEventListener('change', (e) => {
    if (!e.target.classList.contains('row-check')) return;
    const tr = e.target.closest('tr');
    const id = tr && tr.dataset.id;
    if (!id) return;
    if (e.target.checked) progState.selected.add(id);
    else progState.selected.delete(id);
    tr.classList.toggle('selected', e.target.checked);
    syncProgSelection(false);
  });

  $('programasTbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const tr = btn.closest('tr');
    const id = tr && tr.dataset.id;
    const prog = (state.catalogProgramas || []).find(p => p.id === id);
    if (!prog) return;
    const act = btn.dataset.act;

    if (act === 'edit') {
      openProgramaModal(prog);
    } else if (act === 'filter-emissora') {
      addPillEntry(progState.filters.emissoras, prog.emissora);
      progState.page = 1;
      applyProgramasFiltersAndSort();
    } else if (act === 'filter-tipo') {
      addPillEntry(progState.filters.tipos, prog.tipo);
      progState.page = 1;
      applyProgramasFiltersAndSort();
    } else if (act === 'toggle-kids') {
      try {
        await apiPatch(`/api/programas/${encodeURIComponent(prog.id)}`, { kids: !prog.kids });
        await loadProgramasTab();
      } catch (err) {
        alert(err.message || 'Erro ao atualizar Kids');
      }
    } else if (act === 'goto-grade') {
      emit('grade:openWithFilter', { canais: [prog.emissora], programas: [prog.nome] });
    } else if (act === 'goto-buscar') {
      emit('buscar:openWithQuery', { query: `${prog.nome} ${prog.emissora} anos 90` });
    } else if (act === 'sync-one') {
      openSanitizeModal('grade', prog);
    } else if (act === 'delete') {
      if (prog.gradeCount > 0) {
        openConfirmDialog({
          title: 'Programa em uso na Grade',
          message: `"${prog.nome}" (${prog.emissora}) possui ${prog.gradeCount} vídeo(s) na Grade Atual. Para excluir do catálogo, exclua ou mova os vídeos na Grade primeiro. Deseja ir para a Grade filtrada por este programa?`,
          confirmText: 'Ir para a Grade',
          onConfirm: () => emit('grade:openWithFilter', { canais: [prog.emissora], programas: [prog.nome] })
        });
        return;
      }
      confirmDelete(`Excluir "${prog.nome}" (${prog.emissora}) do catálogo de programas?`, async () => {
        await apiDelete(`/api/programas/${encodeURIComponent(prog.id)}`);
        progState.selected.delete(prog.id);
        await loadProgramasTab();
      });
    }
  });

  $('btnNewPrograma')?.addEventListener('click', () => openProgramaModal(null));
  $('btnSanitizeGrade')?.addEventListener('click', () => openSanitizeModal('grade'));
  $('btnSanitizeReview')?.addEventListener('click', () => openSanitizeModal('review'));
  $('programaForm')?.addEventListener('submit', saveProgramaModal);
  $('sanitizeOverwrite')?.addEventListener('change', refreshSanitizePreview);
  $('btnRunSanitize')?.addEventListener('click', runSanitizeCommit);

  $('btnProgBulkClear')?.addEventListener('click', () => {
    progState.selected.clear();
    syncProgSelection(true);
  });

  $('btnProgBulkDelete')?.addEventListener('click', () => {
    const ids = [...progState.selected];
    if (!ids.length) return;
    confirmDelete(`Excluir ${ids.length} programa(s) selecionado(s)? (Programas com vídeos na Grade serão preservados.)`, async () => {
      try {
        const res = await apiDelete('/api/programas/bulk', { ids });
        progState.selected.clear();
        await loadProgramasTab();
        if (res.blocked && res.blocked.length) {
          alert(`${res.removed} excluído(s). ${res.blocked.length} não puderam ser excluídos pois ainda possuem vídeos na Grade.`);
        }
      } catch (err) {
        alert(err.message || 'Erro na exclusão em massa');
      }
    });
  });

  // Recalcula contagens quando a Grade é recarregada
  on('catalog:updated', () => {
    if (state.catalogProgramas && state.catalogProgramas.length) {
      state.catalogProgramas = enrichCatalogItems(state.catalogProgramas);
      updateStatsSummary();
      if (state.activeTab === 'programas') applyProgramasFiltersAndSort();
    }
  });
}
