'use strict';

const state = {
  items: [],
  channels: [],
  programas: [],
  filtered: [],
  selected: new Set(),
  filters: {
    search: '',
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    programas: [],
    deadOnly: false,
  },
  deadIds: new Set(),
  sort: { key: 'canal', dir: 'asc' },
  page: 1,
  pageSize: 50,
  editKeys: [],
  deleteKeys: [],
  probedEntries: [],
};

const $ = (id) => document.getElementById(id);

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

function diaClass(d) {
  const v = String(d || '').toUpperCase();
  if (v === 'TODOS') return 'dia-todos';
  if (v === 'SEMANA' || v === 'SEG_A_SAB') return 'dia-semana';
  if (v === 'SAB' || v === 'DOM' || v === 'SAB|DOM') return 'dia-fds';
  return 'dia-unico';
}

function flagPillClass(f) {
  if (f === 'kids') return 'badge-kids';
  if (f === 'musica') return 'badge-mus';
  return 'ch-default';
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
  const j = await r.json();
  state.items = j.items || [];
  state.channels = j.channels || [];
  $('statsText').textContent = `${j.total || 0} vídeos · ${(j.channels || []).length} emissoras`;
  if ($('tabBadgeGrade')) $('tabBadgeGrade').textContent = j.total || 0;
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
  for (const it of state.items) {
    const s = String(it.show_name || '').trim();
    if (s) set.add(s);
  }
  state.programas = [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
}

function dayMatches(videoDia, filterDia) {
  const d = String(videoDia || 'TODOS').toUpperCase();
  if (filterDia === 'TODOS' || filterDia === 'SEMANA' || filterDia === 'SEG_A_SAB') return d === filterDia;
  if (d === 'TODOS') return true;
  if (d === 'SEMANA' && ['SEG', 'TER', 'QUA', 'QUI', 'SEX'].includes(filterDia)) return true;
  if (d === 'SEG_A_SAB' && ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].includes(filterDia)) return true;
  return d.split('|').includes(filterDia);
}

function flagMatches(item, flag) {
  if (flag === 'kids') return !!item.kids;
  if (flag === 'musica') return !!item.musica;
  if (flag === 'no-kids') return !item.kids;
  if (flag === 'no-musica') return !item.musica;
  return true;
}

function applyFiltersAndSort() {
  const q = state.filters.search.trim().toLowerCase();
  const { canais, dias, horarios, flags, programas } = state.filters;

  const list = state.items.filter((it) => {
    if (q) {
      const hay = `${it.title} ${it.show_name} ${it.channel} ${it.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (canais.length && !canais.includes(it.canal)) return false;
    if (dias.length && !dias.some((fd) => dayMatches(it.dia, fd))) return false;
    if (horarios.length && !horarios.some((h) => (it.horarios || []).includes(h))) return false;
    if (flags.length && !flags.some((fl) => flagMatches(it, fl))) return false;
    if (programas.length && !programas.includes(String(it.show_name || '').trim())) return false;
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
    return va.localeCompare(vb, 'pt-BR', { sensitivity: 'base' }) * mul;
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
  const pills = [];
  const push = (cat, val, label, cls) => pills.push(
    `<span class="pill ${cls}">${esc(label)} <button type="button" data-cat="${cat}" data-val="${esc(val)}" title="Remover filtro">×</button></span>`
  );
  state.filters.canais.forEach(v => push('canais', v, `Emissora: ${v}`, canalClass(v)));
  state.filters.dias.forEach(v => push('dias', v, `Dia: ${v}`, diaClass(v)));
  state.filters.horarios.forEach(v => push('horarios', v, `Horário: ${v}`, horarioClass(v)));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  state.filters.flags.forEach(v => push('flags', v, `Flag: ${flagNames[v] || v}`, flagPillClass(v)));
  state.filters.programas.forEach(v => push('programas', v, `Programa: ${v}`, 'pill-prog'));

  wrap.innerHTML = pills.join('');
  wrap.hidden = pills.length === 0;
  $('btnClearFilters').hidden = pills.length === 0 && !state.filters.search.trim() && !state.filters.deadOnly;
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
    const hrs = (it.horarios || []).map(h => `<span class="badge ${horarioClass(h)}">${esc(h)}</span>`).join('');
    const flags = (it.kids ? '<span class="badge badge-kids">KIDS</span>' : '')
                + (it.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '');
    const offBadge = state.deadIds.has(it.id) ? ' <span class="badge badge-dup">OFFLINE</span>' : '';
    return `<tr class="${chk ? 'selected' : ''}" data-key="${esc(it.key)}">
      <td class="col-check"><input type="checkbox" class="row-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div>${esc(it.title || it.id)}${offBadge}</div>
        <div class="title-sub">${esc(it.id)}</div>
      </td>
      <td>${esc(it.show_name || '—')}</td>
      <td><span class="badge ${canalClass(it.canal)}">${esc(it.canal)}</span></td>
      <td><span class="badge ${diaClass(it.dia)}">${esc(it.dia)}</span></td>
      <td>${hrs}</td>
      <td>${esc(it.duration_string || '—')}</td>
      <td>${esc(it.channel || '—')}</td>
      <td>${flags || '—'}</td>
      <td class="col-actions">
        <button type="button" class="btn-icon act-play" title="Assistir preview">▶</button>
        <button type="button" class="btn-icon act-edit" title="Editar">✎</button>
        <button type="button" class="btn-icon del act-del" title="Excluir">🗑</button>
      </td>
    </tr>`;
  }).join('');

  const allPageSelected = pageItems.every(it => state.selected.has(it.key));
  $('chkPage').checked = allPageSelected;

  const banner = $('selectAllBanner');
  if (allPageSelected && total > pageItems.length && state.selected.size < total) {
    $('selectAllText').textContent = `Todos os ${pageItems.length} vídeos desta página estão selecionados.`;
    $('btnSelectAllFiltered').textContent = `Selecionar todos os ${total} vídeos filtrados`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

function renderBulkBar() {
  const n = state.selected.size;
  $('bulkBar').hidden = n === 0;
  $('bulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
}

function openModal(id) { $(id).hidden = false; }
function closeModal(id) {
  hideAc();
  $(id).hidden = true;
  if (id === 'previewModal') $('previewIframe').src = '';
}

function openPreview(item) {
  $('previewTitle').textContent = item.title || item.id;
  $('previewMeta').textContent = `${item.canal} · ${item.channel || 'YouTube'} · ID: ${item.id}`;
  $('previewIframe').src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.id)}?autoplay=1`;
  $('previewYtLink').href = `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;
  openModal('previewModal');
}

function openEditModal(keys) {
  state.editKeys = keys;
  const selItems = keys.map(k => state.items.find(x => x.key === k)).filter(Boolean);
  if (!selItems.length) return;
  const isMulti = selItems.length > 1;

  $('editModalTitle').textContent = isMulti ? `Alterar ${selItems.length} vídeos em lote` : 'Editar vídeo';
  $('editModalSub').hidden = !isMulti;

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

  const setTri = (el, countTrue) => {
    if (countTrue === selItems.length) { el.checked = true; el.indeterminate = false; }
    else if (countTrue === 0) { el.checked = false; el.indeterminate = false; }
    else { el.checked = false; el.indeterminate = true; }
  };
  setTri($('editKids'), selItems.filter(x => !!x.kids).length);
  setTri($('editMusica'), selItems.filter(x => !!x.musica).length);

  $('editHorarios').querySelectorAll('input').forEach((inp) => {
    const cnt = selItems.filter(x => (x.horarios || []).includes(inp.value)).length;
    setTri(inp, cnt);
  });

  openModal('editModal');
}

function openDeleteModal(keys) {
  state.deleteKeys = keys;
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
  const diaOpts = ['TODOS', 'SEMANA', 'SEG_A_SAB', 'SAB|DOM', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    .map(d => `<option value="${d}">${d}</option>`).join('');

  const dupCount = entries.filter(e => e.existingChannels && e.existingChannels.length).length;
  $('impSummaryText').textContent = `${entries.length} vídeo(s) encontrado(s) · ${dupCount} já existe(m) na lista`
    + (errors.length ? ` · ${errors.length} erro(s)` : '');

  $('impTableBody').innerHTML = entries.map((e, idx) => {
    const isDup = e.existingChannels && e.existingChannels.length > 0;
    const dupBadge = isDup ? `<span class="badge badge-dup">Já em: ${esc(e.existingChannels.join(', '))}</span>` : '';
    return `<tr data-idx="${idx}">
      <td class="col-check"><input type="checkbox" class="imp-row-chk" ${isDup ? '' : 'checked'}></td>
      <td>
        <div><strong>${esc(e.title)}</strong></div>
        <div class="title-sub">${esc(e.id)} · ${esc(e.duration_string || '—')} · ${esc(e.channel || 'YouTube')} ${dupBadge}</div>
      </td>
      <td><select class="imp-row-canal">${chOpts}</select></td>
      <td><select class="imp-row-dia">${diaOpts}</select></td>
      <td><input type="text" class="imp-row-show" autocomplete="off" value="${esc(defShow)}" placeholder="Programa"></td>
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
          <label><input type="checkbox" class="imp-row-mus" ${defMusica ? 'checked' : ''}>Mús</label>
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

document.addEventListener('DOMContentLoaded', () => {
  fetchCatalog();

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
  attachAutocomplete($('addProgramaFilter'), () => state.programas, (val) => {
    if (val && !state.filters.programas.includes(val)) {
      state.filters.programas.push(val);
      state.page = 1;
      applyFiltersAndSort();
    }
    $('addProgramaFilter').value = '';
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

  // Importar arquivo (Grade JSON/TSV, Fontes JSON, Backup Completo JSON)
  $('btnOpenFileImport').addEventListener('click', () => {
    $('importFileInput').value = '';
    $('fileImportStatus').hidden = true;
    $('fileDetectInfo').hidden = true;
    $('backupPartsBox').hidden = true;
    openModal('fileImportModal');
  });

  $('importFileInput').addEventListener('change', async () => {
    const file = $('importFileInput').files[0];
    const det = $('fileDetectInfo');
    const partsBox = $('backupPartsBox');
    det.hidden = true;
    partsBox.hidden = true;
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.tsv')) {
      det.className = 'import-status';
      det.hidden = false;
      det.textContent = 'Detectado: Grade de canais (TSV)';
      return;
    }
    try {
      const txt = await file.text();
      const j = JSON.parse(txt);
      det.className = 'import-status';
      det.hidden = false;
      if (j && j.type === 'tv90-backup') {
        det.textContent = 'Detectado: Backup Completo (Grade + Fontes + Revisão + Ignorados)';
        partsBox.hidden = false;
      } else if (j && Array.isArray(j.sources)) {
        det.textContent = `Detectado: Lista de Fontes (${j.sources.length} fontes)`;
      } else if (j && Array.isArray(j.channels)) {
        det.textContent = `Detectado: Grade de canais (JSON · ${j.total_videos || '?'} vídeos)`;
      } else {
        det.className = 'import-status err';
        det.textContent = 'Formato JSON não reconhecido.';
      }
    } catch (e) {
      det.className = 'import-status err';
      det.hidden = false;
      det.textContent = 'Não foi possível ler o arquivo como JSON válido.';
    }
  });

  $('fileImportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('importFileInput').files[0];
    const st = $('fileImportStatus');
    if (!file) {
      st.className = 'import-status err';
      st.hidden = false;
      st.textContent = 'Selecione um arquivo .json ou .tsv primeiro.';
      return;
    }
    const fmt = file.name.toLowerCase().endsWith('.tsv') ? 'tsv' : 'json';
    const mode = document.querySelector('input[name="importMode"]:checked').value;
    const parts = !$('backupPartsBox').hidden ? {
      lista: $('impPartLista').checked,
      fontes: $('impPartFontes').checked,
      review: $('impPartReview').checked,
      ignored: $('impPartIgnored').checked
    } : undefined;
    const btn = $('btnConfirmFileImport');
    btn.disabled = true;
    btn.textContent = 'Importando...';
    st.className = 'import-status';
    st.hidden = false;
    st.textContent = 'Lendo e processando arquivo...';
    try {
      const content = await file.text();
      const r = await fetch('/api/lista/import-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: fmt, mode, content, parts })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao importar');
      closeModal('fileImportModal');
      await fetchCatalog();
      if (window.TV90_FONTES && window.TV90_FONTES.refreshAll) await window.TV90_FONTES.refreshAll();
    } catch (err) {
      st.className = 'import-status err';
      st.textContent = 'Falha ao importar: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Importar arquivo';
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

  $('btnApplyDefaults').addEventListener('click', () => {
    const c = $('impDefCanal').value;
    const d = $('impDefDia').value;
    const s = $('impDefShow').value.trim();
    const hs = new Set([...$('impDefHorarios').querySelectorAll('input:checked')].map(i => i.value));
    const k = $('impDefKids').checked;
    const m = $('impDefMusica').checked;
    $('impTableBody').querySelectorAll('tr').forEach((tr) => {
      tr.querySelector('.imp-row-canal').value = c;
      tr.querySelector('.imp-row-dia').value = d;
      tr.querySelector('.imp-row-show').value = s;
      tr.querySelectorAll('.imp-row-hr').forEach(inp => { inp.checked = hs.has(inp.value); });
      tr.querySelector('.imp-row-kids').checked = k;
      tr.querySelector('.imp-row-mus').checked = m;
    });
  });

  $('chkImpAll').addEventListener('change', (e) => {
    const on = e.target.checked;
    $('impTableBody').querySelectorAll('.imp-row-chk').forEach(c => { c.checked = on; });
    updateCommitButtonCount();
  });
  $('impTableBody').addEventListener('change', (e) => {
    if (e.target.classList.contains('imp-row-chk')) updateCommitButtonCount();
  });

  $('btnCommitImport').addEventListener('click', async () => {
    const items = [];
    $('impTableBody').querySelectorAll('tr').forEach((tr) => {
      if (!tr.querySelector('.imp-row-chk').checked) return;
      const base = state.probedEntries[Number(tr.dataset.idx)];
      if (!base) return;
      const hrs = [...tr.querySelectorAll('.imp-row-hr:checked')].map(i => i.value);
      items.push({
        ...base,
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

  const bindAdder = (selectId, filterKey) => {
    $(selectId).addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && !state.filters[filterKey].includes(val)) {
        state.filters[filterKey].push(val);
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

  $('activePills').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cat]');
    if (!btn) return;
    const { cat, val } = btn.dataset;
    state.filters[cat] = state.filters[cat].filter(v => v !== val);
    state.page = 1;
    applyFiltersAndSort();
  });

  $('btnClearFilters').addEventListener('click', () => {
    state.filters = { search: '', canais: [], dias: [], horarios: [], flags: [], programas: [], deadOnly: false };
    $('searchInput').value = '';
    $('addProgramaFilter').value = '';
    if ($('btnDeadOnly')) $('btnDeadOnly').classList.remove('active');
    state.page = 1;
    applyFiltersAndSort();
  });

  // Checar links mortos
  let deadPollTimer = null;
  function renderDeadStatus(st) {
    state.deadIds = new Set(st.deadIds || []);
    const btnOnly = $('btnDeadOnly');
    if (st.deadCount > 0 || state.deadIds.size > 0) {
      btnOnly.hidden = false;
      btnOnly.textContent = `Indisponíveis (${state.deadIds.size})`;
    } else {
      btnOnly.hidden = true;
    }
    const banner = $('deadCheckBanner');
    if (st.running) {
      banner.hidden = false;
      banner.textContent = `Verificando links no YouTube: ${st.checked} / ${st.total} · ${st.deadCount} indisponível(is) até agora...`;
      $('btnDeadCheck').disabled = true;
    } else {
      $('btnDeadCheck').disabled = false;
      if (st.checkedAt) {
        banner.hidden = false;
        banner.textContent = `Última checagem: ${st.deadIds.length} link(s) indisponível(is) de ${st.total || state.items.length}. Nenhum vídeo foi apagado automaticamente.`;
      }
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
  $('btnDeadCheck').addEventListener('click', async () => {
    await fetch('/api/lista/dead-check', { method: 'POST' });
    await pollDeadCheck();
    if (!deadPollTimer) deadPollTimer = setInterval(pollDeadCheck, 1500);
  });
  $('btnDeadOnly').addEventListener('click', () => {
    state.filters.deadOnly = !state.filters.deadOnly;
    $('btnDeadOnly').classList.toggle('active', state.filters.deadOnly);
    state.page = 1;
    applyFiltersAndSort();
  });

  // Sort
  document.querySelectorAll('thead th.sortable').forEach((th) => {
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

  // Salvar edição (único ou lote)
  $('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = {};
    if ($('editCanal').value) patch.canal = $('editCanal').value;
    if ($('editDia').value) patch.dia = $('editDia').value;
    if (state.editKeys.length === 1 || $('editShow').dataset.touched === '1') {
      patch.show_name = $('editShow').value.trim();
    }
    if (!$('editKids').indeterminate) patch.kids = $('editKids').checked;
    if (!$('editMusica').indeterminate) patch.musica = $('editMusica').checked;

    const hrInps = [...$('editHorarios').querySelectorAll('input')];
    const hasIndet = hrInps.some(i => i.indeterminate);
    if (hasIndet) {
      const add = hrInps.filter(i => !i.indeterminate && i.checked).map(i => i.value);
      const remove = hrInps.filter(i => !i.indeterminate && !i.checked).map(i => i.value);
      if (add.length || remove.length) patch.horariosDelta = { add, remove };
    } else {
      const hs = hrInps.filter(i => i.checked).map(i => i.value);
      if (hs.length) patch.horarios = hs;
    }

    if (!Object.keys(patch).length) return closeModal('editModal');
    const btn = $('btnSaveEdit');
    btn.disabled = true;
    try {
      const r = await fetch('/api/lista/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: state.editKeys, patch })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao salvar');
      state.selected.clear();
      closeModal('editModal');
      await fetchCatalog();
    } catch (err) {
      alert('Erro ao salvar: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Confirmar exclusão
  $('btnConfirmDelete').addEventListener('click', async () => {
    const btn = $('btnConfirmDelete');
    btn.disabled = true;
    try {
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
    } catch (err) {
      alert('Erro ao excluir: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Fechar modais e dropdown
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => { if (e.target === bd) closeModal(bd.id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!expMenu.hidden) { expMenu.hidden = true; expBtn.setAttribute('aria-expanded', 'false'); }
      ['sourceModal', 'fileImportModal', 'importModal', 'previewModal', 'editModal', 'deleteModal'].forEach(id => {
        if (!$(id).hidden) closeModal(id);
      });
    }
  });
});

window.TV90_MGR = {
  esc,
  canalClass,
  horarioClass,
  diaClass,
  openPreview,
  openModal,
  closeModal,
  attachAutocomplete,
  getProgramas: () => state.programas,
  getChannels: () => state.channels,
  refreshCatalog: fetchCatalog,
  confirmDelete(message, onConfirm) {
    $('deleteMessage').textContent = message;
    const btn = $('btnConfirmDelete');
    const clone = btn.cloneNode(true);
    btn.parentNode.replaceChild(clone, btn);
    clone.addEventListener('click', async () => {
      clone.disabled = true;
      try { await onConfirm(); closeModal('deleteModal'); }
      finally { clone.disabled = false; }
    });
    openModal('deleteModal');
  }
};
