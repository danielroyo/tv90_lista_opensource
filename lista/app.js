'use strict';

const state = {
  items: [],
  channels: [],
  filtered: [],
  selected: new Set(),
  filters: {
    search: '',
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
  },
  sort: { key: 'canal', dir: 'asc' },
  page: 1,
  pageSize: 50,
  editKeys: [],
  deleteKeys: [],
};

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function fetchCatalog() {
  const r = await fetch('/api/lista', { cache: 'no-store' });
  const j = await r.json();
  state.items = j.items || [];
  state.channels = j.channels || [];
  $('statsText').textContent = `${j.total || 0} vídeos · ${(j.channels || []).length} emissoras`;
  populateChannelSelects();
  applyFiltersAndSort();
}

function populateChannelSelects() {
  const opts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}${c.numero ? ' (' + c.numero + ')' : ''}</option>`).join('');
  $('impCanal').innerHTML = opts;
  $('editCanal').innerHTML = opts;
  $('addCanalFilter').innerHTML = '<option value="">+ Emissora</option>' + opts;
  if ($('impCanal').querySelector('option[value="SBT"]')) $('impCanal').value = 'SBT';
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
  const { canais, dias, horarios, flags } = state.filters;

  let list = state.items.filter((it) => {
    if (q) {
      const hay = `${it.title} ${it.show_name} ${it.channel} ${it.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (canais.length && !canais.includes(it.canal)) return false;
    if (dias.length && !dias.some((fd) => dayMatches(it.dia, fd))) return false;
    if (horarios.length && !horarios.some((h) => (it.horarios || []).includes(h))) return false;
    if (flags.length && !flags.some((fl) => flagMatches(it, fl))) return false;
    return true;
  });

  const { key, dir } = state.sort;
  const mul = dir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    let va, vb;
    if (key === 'duration') {
      return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mul;
    }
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
  const push = (cat, val, label) => pills.push(
    `<span class="pill">${esc(label)} <button type="button" data-cat="${cat}" data-val="${esc(val)}" title="Remover filtro">×</button></span>`
  );
  state.filters.canais.forEach(v => push('canais', v, `Emissora: ${v}`));
  state.filters.dias.forEach(v => push('dias', v, `Dia: ${v}`));
  state.filters.horarios.forEach(v => push('horarios', v, `Horário: ${v}`));
  const flagNames = { kids: 'Kids', musica: 'Música', 'no-kids': 'Sem Kids', 'no-musica': 'Sem Música' };
  state.filters.flags.forEach(v => push('flags', v, `Flag: ${flagNames[v] || v}`));

  wrap.innerHTML = pills.join('');
  wrap.hidden = pills.length === 0;
  $('btnClearFilters').hidden = pills.length === 0 && !state.filters.search.trim();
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
    const hrs = (it.horarios || []).map(h => `<span class="badge">${esc(h)}</span>`).join('');
    const flags = (it.kids ? '<span class="badge badge-kids">KIDS</span>' : '')
                + (it.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '');
    return `<tr class="${chk ? 'selected' : ''}" data-key="${esc(it.key)}">
      <td class="col-check"><input type="checkbox" class="row-chk" ${chk ? 'checked' : ''}></td>
      <td class="title-cell">
        <div>${esc(it.title || it.id)}</div>
        <div class="title-sub">${esc(it.id)}</div>
      </td>
      <td>${esc(it.show_name || '—')}</td>
      <td><span class="badge badge-ch">${esc(it.canal)}</span></td>
      <td>${esc(it.dia)}</td>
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
  const isBulk = keys.length > 1;
  $('editModalTitle').textContent = isBulk ? `Alterar ${keys.length} vídeos em lote` : 'Editar vídeo';

  const applyChecks = ['applyCanal', 'applyDia', 'applyHorarios', 'applyShow', 'applyKids', 'applyMusica'];
  applyChecks.forEach(id => { $(id).checked = !isBulk; });

  if (!isBulk) {
    const item = state.items.find(x => x.key === keys[0]);
    if (item) {
      $('editCanal').value = item.canal;
      $('editDia').value = item.dia || 'TODOS';
      $('editShow').value = item.show_name || '';
      $('editKids').checked = !!item.kids;
      $('editMusica').checked = !!item.musica;
      const hs = new Set(item.horarios || []);
      $('editHorarios').querySelectorAll('input').forEach(inp => { inp.checked = hs.has(inp.value); });
    }
  } else {
    $('editShow').value = '';
    $('editKids').checked = false;
    $('editMusica').checked = false;
    $('editHorarios').querySelectorAll('input').forEach(inp => { inp.checked = false; });
  }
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

// Eventos
document.addEventListener('DOMContentLoaded', () => {
  fetchCatalog();

  $('btnToggleImport').addEventListener('click', () => { $('importPanel').hidden = !$('importPanel').hidden; });
  $('btnCloseImport').addEventListener('click', () => { $('importPanel').hidden = true; });

  $('importForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const urls = $('importUrls').value.trim();
    if (!urls) return;
    const horarios = [...$('importPanel').querySelectorAll('#impHorarios input:checked')].map(i => i.value);
    const btn = $('btnImportGo');
    const st = $('importStatus');
    btn.disabled = true;
    btn.textContent = 'Baixando metadados via yt-dlp...';
    st.className = 'import-status';
    st.hidden = false;
    st.textContent = 'Consultando YouTube via yt-dlp (playlists grandes podem levar alguns segundos)...';

    try {
      const r = await fetch('/api/lista/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls,
          canal: $('impCanal').value,
          dia: $('impDia').value,
          horarios,
          kids: $('impKids').checked,
          musica: $('impMusica').checked,
          show_name: $('impShow').value.trim(),
        })
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Erro ao importar');
      st.textContent = `Concluído: ${j.added.length} adicionado(s) · ${j.skipped.length} duplicado(s) ignorado(s) · ${j.errors.length} erro(s).`;
      if (j.errors.length) st.textContent += ' Erros: ' + j.errors.map(x => `${x.url} (${x.erro})`).join('; ');
      if (j.added.length) {
        $('importUrls').value = '';
        await fetchCatalog();
      }
    } catch (err) {
      st.className = 'import-status err';
      st.textContent = 'Falha na importação: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Baixar metadados e Adicionar';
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
    state.filters = { search: '', canais: [], dias: [], horarios: [], flags: [] };
    $('searchInput').value = '';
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

  // Salvar edição
  $('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = {};
    if ($('applyCanal').checked) patch.canal = $('editCanal').value;
    if ($('applyDia').checked) patch.dia = $('editDia').value;
    if ($('applyHorarios').checked) {
      const hs = [...$('editHorarios').querySelectorAll('input:checked')].map(i => i.value);
      if (hs.length) patch.horarios = hs;
    }
    if ($('applyShow').checked) patch.show_name = $('editShow').value.trim();
    if ($('applyKids').checked) patch.kids = $('editKids').checked;
    if ($('applyMusica').checked) patch.musica = $('editMusica').checked;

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

  // Fechar modais
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => { if (e.target === bd) closeModal(bd.id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['previewModal', 'editModal', 'deleteModal'].forEach(id => { if (!$(id).hidden) closeModal(id); });
    }
  });
});
