import { apiDelete, apiGet, apiPatch, apiPost } from '../core/api.js';
import { emit, on, state } from '../core/state.js';
import { $, canalClass, debounce, esc, ptCollator, TIPO_LABELS } from '../utils/dom.js';
import { compileSearch, dayMatches, setSearchErrorUI } from '../utils/filters.js';
import { confirmDelete, openConfirmDialog } from '../modals/commonModals.js';

const canaisState = {
  items: [],
  search: '',
  searchRegex: false,
  status: 'all',
  editingCanal: null,
  sort: { key: 'numero', dir: 'asc' },
  page: 1,
  pageSize: 50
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

export function renderCanaisTab() {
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
        vinhetas: m ? m.vinhetas : 0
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
    tbody.innerHTML = '<tr><td colspan="12" class="empty-cell">Nenhum canal encontrado.</td></tr>';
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
        ? `<span class="badge badge-agregador" title="Agrega automaticamente todos os vídeos do tipo ${esc(TIPO_LABELS[curAgr] || curAgr)}">${esc(TIPO_LABELS[curAgr] || curAgr)}</span>`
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

export async function loadCanaisTab() {
  const tbody = $('canaisListBody');
  if (tbody && !canaisState.items.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="empty-cell">Carregando canais...</td></tr>';
  }
  try {
    const j = await apiGet('/api/canais');
    canaisState.items = j.channels || [];
    if ($('tabBadgeCanais')) $('tabBadgeCanais').textContent = canaisState.items.length;
    renderCanaisTab();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" class="empty-cell">Erro: ${esc(err.message)}</td></tr>`;
  }
}

export function initCanaisTab({ onRefreshCatalog }) {
  on('catalog:updated', () => {
    if ($('tabCanais') && !$('tabCanais').hidden) renderCanaisTab();
  });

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
    const onSearch = debounce((val) => {
      canaisState.search = val;
      canaisState.page = 1;
      renderCanaisTab();
    }, 120);
    $('canaisSearchInput').addEventListener('input', (e) => onSearch(e.target.value));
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
    if (!canal) return;
    try {
      await apiPost('/api/canais', { canal, numero, ativo: true });
      $('newCanalNome').value = '';
      $('newCanalNumero').value = '';
      await loadCanaisTab();
      await onRefreshCatalog();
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
      await apiPatch('/api/canais/' + encodeURIComponent(orig), { ativo });
      const item = canaisState.items.find(x => x.canal === orig);
      if (item) item.ativo = ativo;
      await onRefreshCatalog();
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
      emit('grade:openWithFilter', { canais: [{ val: orig, neg: false }], deadOnly: false });
    } else if (e.target.closest('.ch-filter-dead')) {
      emit('grade:openWithFilter', { canais: [{ val: orig, neg: false }], deadOnly: true });
    } else if (e.target.closest('.ch-edit-btn')) {
      canaisState.editingCanal = orig;
      renderCanaisTab();
      const inp = $('canaisListBody').querySelector('tr .ch-edit-name');
      if (inp) inp.focus();
    } else if (e.target.closest('.ch-cancel')) {
      canaisState.editingCanal = null;
      renderCanaisTab();
    } else if (e.target.closest('.ch-save')) {
      const canal = tr.querySelector('.ch-edit-name').value.trim();
      const numRaw = tr.querySelector('.ch-edit-num').value.trim();
      const numero = numRaw === '' ? null : Number(numRaw);
      const ativo = tr.querySelector('.ch-edit-ativo').checked;
      const agregadorEl = tr.querySelector('.ch-edit-agregador');
      const agregadorTipo = agregadorEl ? agregadorEl.value : undefined;
      try {
        await apiPatch('/api/canais/' + encodeURIComponent(orig), { canal, numero, ativo, agregadorTipo });
        canaisState.editingCanal = null;
        await loadCanaisTab();
        await onRefreshCatalog();
        emit('fontes:refresh');
        emit('review:refresh');
      } catch (err) {
        alert(err.message);
      }
    } else if (e.target.closest('.ch-del')) {
      const chInfo = canaisState.items.find(x => x.canal === orig);
      const count = chInfo ? (Number(chInfo.count) || 0) : 0;
      const runChannelDelete = async (actionQuery) => {
        const qs = actionQuery ? `?videosAction=${encodeURIComponent(actionQuery)}` : '';
        await apiDelete('/api/canais/' + encodeURIComponent(orig) + qs);
        canaisState.editingCanal = null;
        await loadCanaisTab();
        await onRefreshCatalog();
        emit('fontes:refresh');
        emit('review:refresh');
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
        confirmDelete(
          `Tem certeza que deseja excluir o canal "${orig}"? (Nenhum vídeo vinculado)`,
          () => runChannelDelete('')
        );
      }
    }
  });
}
