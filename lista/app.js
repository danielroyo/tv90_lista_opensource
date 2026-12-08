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
  pageSize: 100,
  editKeys: [],
  deleteKeys: [],
  probedEntries: [],
  previewRevHandlers: null,
};

let customConfirmFn = null;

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
    const chUrl = ytChannelUrl(it.channel, it.channel_id);
    const chHtml = it.channel
      ? `<a class="yt-chan-link" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
      : '—';
    return `<tr class="${chk ? 'selected' : ''}" data-key="${esc(it.key)}">
      <td class="col-check"><input type="checkbox" class="row-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div><button type="button" class="title-link act-play" title="Assistir preview">${esc(it.title || it.id)}</button>${offBadge}</div>
        <div class="title-sub">${esc(it.id)}</div>
      </td>
      <td>${esc(it.show_name || '—')}</td>
      <td><span class="badge ${canalClass(it.canal)}">${esc(it.canal)}</span></td>
      <td><span class="badge ${diaClass(it.dia)}">${esc(it.dia)}</span></td>
      <td>${hrs}</td>
      <td>${esc(it.duration_string || '—')}</td>
      <td>${chHtml}</td>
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
    $('prevRevCanal').value = d.canal || 'SBT';
    $('prevRevDia').value = d.dia || 'TODOS';
    $('prevRevShow').value = d.show_name || '';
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
  customConfirmFn = null;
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
    const manualBadge = e.manualFallback ? '<span class="badge badge-warn" title="yt-dlp falhou; preenchido via fallback/manual">Manual</span>' : '';
    const titleCell = e.manualFallback
      ? `<input type="text" class="imp-row-title" value="${esc(e.title)}" placeholder="Título do vídeo">
         <div class="title-sub imp-manual-sub">
           <span>${esc(e.id)}</span>
           <input type="text" class="imp-row-dur" value="${esc(e.duration_string || '')}" placeholder="mm:ss" title="Duração (mm:ss)">
           <input type="text" class="imp-row-channel" value="${esc(e.channel || '')}" placeholder="Canal YT">
           ${dupBadge} ${manualBadge}
         </div>`
      : `<div><strong>${esc(e.title)}</strong> ${manualBadge}</div>
         <div class="title-sub">${esc(e.id)} · ${esc(e.duration_string || '—')} · ${esc(e.channel || 'YouTube')} ${dupBadge}</div>`;
    return `<tr data-idx="${idx}">
      <td class="col-check"><input type="checkbox" class="imp-row-chk" ${isDup ? '' : 'checked'}></td>
      <td>${titleCell}</td>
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

  // Importar arquivo (Grade JSON/TSV, Fontes JSON, Backup Completo JSON) com pré-análise e checklist
  function videoDupKeyClient(id, canal, dia, horarios) {
    const hrs = Array.isArray(horarios) && horarios.length
      ? [...new Set(horarios.map(h => String(h).trim().toUpperCase()).filter(Boolean))].sort().join(',')
      : 'MANHA,NOITE,TARDE';
    return `${String(id || '').trim()}|${String(canal || 'SBT').trim().toUpperCase()}|${String(dia || 'TODOS').trim().toUpperCase()}|${hrs}`;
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
      const chParts = (get('tv90_channel') || 'SBT').split('|');
      const rawName = chParts[0].trim();
      const canal = legacy[rawName] || rawName || 'SBT';
      const numRaw = chParts.length > 1 ? chParts[1].trim() : get('tv90_channel_number');
      const numero = numRaw !== '' && !isNaN(Number(numRaw)) ? Number(numRaw) : null;
      let hrs = ['MANHA', 'TARDE', 'NOITE'];
      const hrsRaw = get('horarios');
      if (hrsRaw) { try { const arr = JSON.parse(hrsRaw); if (Array.isArray(arr) && arr.length) hrs = arr.map(String); } catch (e) {} }
      const dur = Number(get('duration')) || 0;
      const vObj = {
        id: vid, title: get('title') || vid, duration: dur,
        duration_string: get('duration_string'),
        upload_date: get('upload_date'), upload_date_iso: get('upload_date_iso'),
        channel: get('channel'), channel_id: get('channel_id'),
        url: get('url') || `https://www.youtube.com/watch?v=${vid}`,
        dia: get('dia') || 'TODOS', horarios: hrs,
        kids: get('kids').toLowerCase() === 'true',
        musica: get('musica').toLowerCase() === 'true',
        playlist: get('playlist') || 'no', show_name: get('show_name'),
        tv90_channel: canal, tv90_channel_number: numero
      };
      if (!chMap.has(canal)) chMap.set(canal, { canal, numero, videos: [] });
      chMap.get(canal).videos.push(vObj);
    }
    return [...chMap.values()];
  }

  let impAnalysis = null;

  function renderImpChecklist() {
    if (!impAnalysis) return;
    const q = ($('impChecklistSearch').value || '').trim().toLowerCase();
    const selCh = impAnalysis.selectedEmissoras;
    const visible = impAnalysis.entries.filter((e) => {
      if (e.block === 'lista' && !selCh.has(e.canal)) return false;
      if (q) {
        const hay = `${e.label} ${e.sub} ${e.canal || ''} ${e.blockLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const maxShow = 250;
    const slice = visible.slice(0, maxShow);
    const body = $('impChecklistBody');
    body.innerHTML = slice.map((e) => `
      <tr data-uid="${esc(e.uid)}">
        <td class="col-check"><input type="checkbox" class="imp-cl-chk" ${e.checked ? 'checked' : ''}></td>
        <td>
          <div>${esc(e.label)}</div>
          <div class="title-sub">${esc(e.sub)}</div>
        </td>
        <td>${esc(e.blockLabel)}</td>
        <td><span class="badge ${e.isDup ? 'badge-dup' : 'badge-kids'}">${e.isDup ? 'Duplicado' : 'Novo'}</span></td>
      </tr>
    `).join('') + (visible.length > maxShow
      ? `<tr><td colspan="4" class="empty-cell">Mostrando primeiros ${maxShow} de ${visible.length} itens (use a busca acima para filtrar)</td></tr>`
      : (!visible.length ? '<tr><td colspan="4" class="empty-cell">Nenhum item com esses filtros</td></tr>' : ''));

    const activeCount = impAnalysis.entries.filter(e => (e.block !== 'lista' || selCh.has(e.canal)) && e.checked).length;
    const totalAvail = impAnalysis.entries.filter(e => e.block !== 'lista' || selCh.has(e.canal)).length;
    $('btnToggleImpItems').textContent = `${impAnalysis.showChecklist ? '▾' : '▸'} Ver / escolher itens manualmente (${activeCount} de ${totalAvail})`;
  }

  function resetFileImportUI() {
    impAnalysis = null;
    $('importFileInput').value = '';
    $('fileImportStatus').hidden = true;
    $('fileDetectInfo').hidden = true;
    $('backupPartsBox').hidden = true;
    $('globalImportModeRow').hidden = true;
    $('impEmissorasBox').hidden = true;
    $('impChecklistToggleRow').hidden = true;
    $('impChecklistBox').hidden = true;
    $('impChecklistSearch').value = '';
    $('btnCancelFileImport').textContent = 'Cancelar';
    $('btnConfirmFileImport').disabled = false;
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
    const emBox = $('impEmissorasBox');
    const togRow = $('impChecklistToggleRow');
    const clBox = $('impChecklistBox');
    $('fileImportStatus').hidden = true;
    $('btnCancelFileImport').textContent = 'Cancelar';
    det.hidden = true; partsBox.hidden = true; modeRow.hidden = true; emBox.hidden = true; togRow.hidden = true; clBox.hidden = true;
    impAnalysis = null;
    if (!file) return;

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
      const snap = (window.TV90_FONTES && window.TV90_FONTES.getSnapshot) ? window.TV90_FONTES.getSnapshot() : { sources: [], pending: [], ignored: [] };
      const existingFontesUrls = new Set((snap.sources || []).map(s => s.url));
      const existingRevIds = new Set((snap.pending || []).map(x => x.id));
      const existingIgIds = new Set((snap.ignored || []).map(x => x.id));

      const entries = [];
      const emStats = new Map();
      let uidSeq = 0;

      const addChannels = (channels) => {
        for (const ch of (channels || [])) {
          const canal = String(ch.canal || 'UNKNOWN');
          if (!emStats.has(canal)) emStats.set(canal, { canal, numero: ch.numero ?? null, newCnt: 0, dupCnt: 0 });
          const st = emStats.get(canal);
          for (const v of (Array.isArray(ch.videos) ? ch.videos : [])) {
            if (!v || !v.id) continue;
            const k = videoDupKeyClient(v.id, canal, v.dia, v.horarios);
            const isDup = existingListaKeys.has(k);
            if (isDup) st.dupCnt++; else st.newCnt++;
            entries.push({
              uid: `u_${++uidSeq}`, block: 'lista', blockLabel: `Grade · ${canal}`, canal, numero: ch.numero ?? null,
              label: v.title || v.id, sub: `${v.id} · ${v.dia || 'TODOS'} · ${(v.horarios || []).join(',')}`,
              isDup, checked: !isDup, raw: v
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
          entries.push({
            uid: `u_${++uidSeq}`, block: 'fontes', blockLabel: 'Fontes', canal: '',
            label: s.name || s.url, sub: s.url, isDup, checked: !isDup, raw: s
          });
        }
        return { newCnt, dupCnt };
      };

      const addQueue = (items, block, blockLabel, existingSet) => {
        let newCnt = 0, dupCnt = 0;
        for (const it of (items || [])) {
          if (!it || !it.id) continue;
          const isDup = existingSet.has(it.id);
          if (isDup) dupCnt++; else newCnt++;
          entries.push({
            uid: `u_${++uidSeq}`, block, blockLabel, canal: '',
            label: it.title || it.id, sub: `${it.id} · ${it.sourceName || ''}`,
            isDup, checked: !isDup, raw: it
          });
        }
        return { newCnt, dupCnt };
      };

      let listaNew = 0, listaDup = 0;
      let fontesCounts = { newCnt: 0, dupCnt: 0 };
      let revCounts = { newCnt: 0, dupCnt: 0 };
      let igCounts = { newCnt: 0, dupCnt: 0 };

      if (kind === 'lista' || kind === 'tsv') {
        addChannels(parsed.channels);
        for (const s of emStats.values()) { listaNew += s.newCnt; listaDup += s.dupCnt; }
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Grade (${kind.toUpperCase()})</strong>: <span style="color:var(--green)">${listaNew} novos</span> · ${listaDup} duplicados já na grade`;
        modeRow.hidden = false;
      } else if (kind === 'fontes') {
        fontesCounts = addFontes(parsed);
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Lista de Fontes</strong>: <span style="color:var(--green)">${fontesCounts.newCnt} novas</span> · ${fontesCounts.dupCnt} já cadastradas`;
        modeRow.hidden = false;
      } else if (kind === 'backup') {
        if (parsed.lista && Array.isArray(parsed.lista.channels)) addChannels(parsed.lista.channels);
        for (const s of emStats.values()) { listaNew += s.newCnt; listaDup += s.dupCnt; }
        fontesCounts = addFontes(parsed.fontes);
        revCounts = addQueue(parsed.review && parsed.review.items, 'review', 'Revisão', existingRevIds);
        igCounts = addQueue(parsed.ignored && parsed.ignored.items, 'ignored', 'Ignorados', existingIgIds);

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
        selectedEmissoras: new Set(emStats.keys()),
        showChecklist: false
      };
      if (entries.length > 0) {
        togRow.hidden = false;
        renderImpChecklist();
      }
    } catch (e) {
      det.className = 'import-status err';
      det.hidden = false;
      det.textContent = e.message || 'Não foi possível ler o arquivo.';
    }
  });

  $('impEmissoraChips').addEventListener('change', (e) => {
    if (!impAnalysis || !e.target.classList.contains('imp-em-chk')) return;
    if (e.target.checked) impAnalysis.selectedEmissoras.add(e.target.value);
    else impAnalysis.selectedEmissoras.delete(e.target.value);
    renderImpChecklist();
  });

  $('btnToggleImpItems').addEventListener('click', () => {
    if (!impAnalysis) return;
    impAnalysis.showChecklist = !impAnalysis.showChecklist;
    $('impChecklistBox').hidden = !impAnalysis.showChecklist;
    renderImpChecklist();
  });

  $('impChecklistSearch').addEventListener('input', renderImpChecklist);

  $('impChecklistBody').addEventListener('change', (e) => {
    if (!impAnalysis || !e.target.classList.contains('imp-cl-chk')) return;
    const uid = e.target.closest('tr[data-uid]')?.dataset.uid;
    const found = impAnalysis.entries.find(x => x.uid === uid);
    if (found) found.checked = e.target.checked;
    renderImpChecklist();
  });

  const markChecklist = (fn) => {
    if (!impAnalysis) return;
    for (const e of impAnalysis.entries) e.checked = fn(e);
    renderImpChecklist();
  };
  $('btnImpMarkNew').addEventListener('click', () => markChecklist(e => !e.isDup));
  $('btnImpMarkAll').addEventListener('click', () => markChecklist(() => true));
  $('btnImpMarkNone').addEventListener('click', () => markChecklist(() => false));

  document.querySelectorAll('input[name="importMode"]').forEach((r) => {
    r.addEventListener('change', () => {
      if (!impAnalysis) return;
      const m = r.value;
      if (m === 'merge') markChecklist(e => !e.isDup);
      else markChecklist(() => true);
    });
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
        if (e.block !== 'lista' || !e.checked || !selectedEmissoras.has(e.canal)) continue;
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
      base.sources = entries.filter(e => e.block === 'fontes' && e.checked).map(e => e.raw);
      payloadObj = base;
    } else if (kind === 'backup') {
      payloadObj = {
        type: 'tv90-backup',
        version: 1,
        lista: parts.lista ? { ...(parsed.lista || {}), channels: buildFilteredChannels() } : undefined,
        fontes: parts.fontes ? { ...(parsed.fontes || {}), sources: entries.filter(e => e.block === 'fontes' && e.checked).map(e => e.raw) } : undefined,
        review: parts.review ? { items: entries.filter(e => e.block === 'review' && e.checked).map(e => e.raw) } : undefined,
        ignored: parts.ignored ? { items: entries.filter(e => e.block === 'ignored' && e.checked).map(e => e.raw) } : undefined
      };
    }

    const btn = $('btnConfirmFileImport');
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
      btn.textContent = 'Importar selecionados';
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
    if (state.deadIds.size > 0) {
      btnOnly.hidden = false;
      btnOnly.textContent = `Indisponíveis (${state.deadIds.size})`;
    } else {
      btnOnly.hidden = true;
      state.filters.deadOnly = false;
      btnOnly.classList.remove('active');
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
      } else {
        banner.hidden = true;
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

  // Confirmar exclusão (Grade ou customizado das abas Fontes/Revisão)
  $('btnConfirmDelete').addEventListener('click', async () => {
    const btn = $('btnConfirmDelete');
    btn.disabled = true;
    try {
      if (typeof customConfirmFn === 'function') {
        const fn = customConfirmFn;
        customConfirmFn = null;
        await fn();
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
      horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
      kids: $('prevRevKids').checked,
      musica: $('prevRevMusica').checked,
    };
  }
  $('btnPrevRevApprove').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onApprove) return;
    await h.onApprove(readPreviewRevPayload(h.initialData || {}));
    closeModal('previewModal');
  });
  $('btnPrevRevIgnore').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onIgnore) return;
    await h.onIgnore();
    closeModal('previewModal');
  });
  $('btnPrevRevDel').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onDelete) return;
    closeModal('previewModal');
    await h.onDelete();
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
  diaClass,
  ytChannelUrl,
  openPreview,
  openModal,
  closeModal,
  renderBulkBar,
  attachAutocomplete,
  getProgramas: () => state.programas,
  getChannels: () => state.channels,
  refreshCatalog: fetchCatalog,
  confirmDelete(message, onConfirm) {
    $('deleteMessage').textContent = message;
    customConfirmFn = onConfirm;
    openModal('deleteModal');
  }
};
