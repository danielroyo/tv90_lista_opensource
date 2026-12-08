'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const fState = {
    activeTab: 'grade',
    sources: [],
    autoSync: { enabled: false, intervalHours: 24, lastRun: null },
    syncStatus: { running: false },
    editingSourceId: null,
    revMode: 'pending',
    pending: [],
    ignored: [],
    revFiltered: [],
    revSelected: new Set(),
    revPage: 1,
    revPageSize: 50,
    syncPoll: null,
  };

  function mgr() { return window.TV90_MGR; }

  function switchTab(tab) {
    fState.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $('tabGrade').hidden = tab !== 'grade';
    $('tabFontes').hidden = tab !== 'fontes';
    $('tabRevisao').hidden = tab !== 'revisao';
    $('bulkBar').hidden = tab !== 'grade' || $('bulkBar').dataset.empty === '1';
    if (tab !== 'grade') $('bulkBar').hidden = true;
    if (tab !== 'revisao') $('revBulkBar').hidden = true;
    else renderRevBulkBar();
    if (tab === 'fontes') loadFontes();
    if (tab === 'revisao') loadReview();
  }

  async function loadFontes() {
    const r = await fetch('/api/fontes', { cache: 'no-store' });
    const j = await r.json();
    fState.sources = j.sources || [];
    fState.autoSync = j.autoSync || { enabled: false, intervalHours: 24, lastRun: null };
    fState.syncStatus = j.syncStatus || { running: false };
    $('tabBadgeFontes').textContent = fState.sources.length;

    $('chkAutoSync').checked = !!fState.autoSync.enabled;
    $('selSyncInterval').value = String(fState.autoSync.intervalHours || 24);
    $('lastSyncInfo').textContent = fState.autoSync.lastRun
      ? 'Último sync: ' + new Date(fState.autoSync.lastRun).toLocaleString('pt-BR')
      : 'Último sync: nunca';

    renderSyncStatus();
    renderFontesTable();

    if (fState.syncStatus.running && !fState.syncPoll) {
      fState.syncPoll = setInterval(async () => {
        await loadFontes();
        if (!fState.syncStatus.running) {
          clearInterval(fState.syncPoll);
          fState.syncPoll = null;
          loadReview();
        }
      }, 1500);
    }
  }

  function renderSyncStatus() {
    const st = fState.syncStatus;
    const banner = $('syncStatusBanner');
    $('btnSyncAll').disabled = !!st.running;
    if (st.running) {
      banner.hidden = false;
      banner.textContent = `Sincronizando (${st.done}/${st.total}): ${st.currentSource || '...'} · +${st.added} novos até agora`;
    } else if (st.finishedAt) {
      banner.hidden = false;
      banner.textContent = `Sync finalizado: +${st.added} novos enviados para Revisão · ${st.skipped} já conhecidos`
        + (st.errors && st.errors.length ? ` · ${st.errors.length} erro(s)` : '');
    } else {
      banner.hidden = true;
    }
  }

  function renderFontesTable() {
    const { esc, canalClass, horarioClass, diaClass } = mgr();
    const tbody = $('fontesBody');
    if (!fState.sources.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Nenhuma fonte cadastrada.</td></tr>';
      return;
    }
    tbody.innerHTML = fState.sources.map((s) => {
      const hrs = (s.horarios || []).map(h => `<span class="badge ${horarioClass(h)}">${esc(h)}</span>`).join('');
      const flags = (s.kids ? '<span class="badge badge-kids">KIDS</span>' : '')
                  + (s.musica ? '<span class="badge badge-mus">MÚSICA</span>' : '');
      const lim = s.syncedOnce ? 'Últimos 50' : (s.firstLimit ? `Top ${s.firstLimit}` : 'Tudo');
      const lastTxt = s.lastSync ? `${new Date(s.lastSync).toLocaleDateString('pt-BR')} (+${s.lastAdded || 0})` : 'Nunca';
      return `<tr data-id="${esc(s.id)}">
        <td class="col-check"><input type="checkbox" class="src-enable" ${s.enabled !== false ? 'checked' : ''}></td>
        <td class="title-cell">
          <div>${esc(s.name)}</div>
          <div class="title-sub">${esc(s.url)}</div>
        </td>
        <td>
          <span class="badge ${canalClass(s.canal)}">${esc(s.canal)}</span>
          <span class="badge ${diaClass(s.dia)}">${esc(s.dia || 'TODOS')}</span>
          ${hrs} ${flags}
          ${s.show_name ? `<div class="title-sub">Programa: ${esc(s.show_name)}</div>` : ''}
        </td>
        <td>${esc(lim)}</td>
        <td>${esc(lastTxt)}</td>
        <td class="col-actions">
          <button type="button" class="btn-icon src-sync" title="Sincronizar esta fonte">↻</button>
          <button type="button" class="btn-icon src-edit" title="Editar fonte">✎</button>
          <button type="button" class="btn-icon del src-del" title="Excluir fonte">🗑</button>
        </td>
      </tr>`;
    }).join('');
  }

  function openSourceModal(src) {
    const { openModal, getChannels } = mgr();
    const opts = getChannels().map(c => `<option value="${mgr().esc(c.canal)}">${mgr().esc(c.canal)}</option>`).join('');
    $('srcCanal').innerHTML = opts;
    fState.editingSourceId = src ? src.id : null;
    $('sourceModalTitle').textContent = src ? 'Editar Fonte' : 'Nova Fonte';
    $('srcUrl').value = src ? src.url : '';
    $('srcName').value = src ? src.name : '';
    $('srcFirstLimit').value = src ? String(src.firstLimit || 0) : '100';
    $('srcCanal').value = src ? src.canal : 'SBT';
    $('srcDia').value = src ? (src.dia || 'TODOS') : 'TODOS';
    $('srcShow').value = src ? (src.show_name || '') : '';
    $('srcKids').checked = src ? !!src.kids : false;
    $('srcMusica').checked = src ? !!src.musica : false;
    const hs = new Set(src && src.horarios ? src.horarios : ['MANHA', 'TARDE', 'NOITE']);
    $('srcHorarios').querySelectorAll('input').forEach(i => { i.checked = hs.has(i.value); });
    $('srcRules').value = (src && src.rules || []).map(r => `${r.keyword} => ${r.canal || ''}${r.show_name ? ' | ' + r.show_name : ''}`).join('\n');
    openModal('sourceModal');
  }

  function parseRules(txt) {
    return String(txt || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((line) => {
      const [kw, right] = line.split('=>');
      if (!kw || !right) return null;
      const [canal, show] = right.split('|').map(x => x.trim());
      return { keyword: kw.trim(), canal: canal || '', show_name: show || '' };
    }).filter(Boolean);
  }

  // ---- Revisão & Ignorados
  async function loadReview() {
    const r = await fetch('/api/review', { cache: 'no-store' });
    const j = await r.json();
    fState.pending = j.pending || [];
    fState.ignored = j.ignored || [];
    $('tabBadgeRevisao').textContent = fState.pending.length;
    $('btnRevPending').textContent = `Pendentes (${fState.pending.length})`;
    $('btnRevIgnored').textContent = `Ignorados (${fState.ignored.length})`;

    const chOpts = '<option value="">Todas emissoras</option>'
      + mgr().getChannels().map(c => `<option value="${mgr().esc(c.canal)}">${mgr().esc(c.canal)}</option>`).join('');
    const curVal = $('revCanalFilter').value;
    $('revCanalFilter').innerHTML = chOpts;
    $('revCanalFilter').value = curVal;

    applyRevFilter();
  }

  function applyRevFilter() {
    const list = fState.revMode === 'pending' ? fState.pending : fState.ignored;
    const q = $('revSearch').value.trim().toLowerCase();
    const ch = $('revCanalFilter').value;
    fState.revFiltered = list.filter((it) => {
      if (ch && it.canal !== ch) return false;
      if (q) {
        const hay = `${it.title} ${it.channel} ${it.sourceName} ${it.id} ${it.show_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const maxPage = Math.max(1, Math.ceil(fState.revFiltered.length / fState.revPageSize));
    if (fState.revPage > maxPage) fState.revPage = maxPage;
    renderRevTable();
    renderRevBulkBar();
  }

  function renderRevTable() {
    const { esc, attachAutocomplete, getProgramas, getChannels } = mgr();
    const tbody = $('revBody');
    const start = (fState.revPage - 1) * fState.revPageSize;
    const pageItems = fState.revFiltered.slice(start, start + fState.revPageSize);
    const total = fState.revFiltered.length;
    const totalPages = Math.max(1, Math.ceil(total / fState.revPageSize));

    $('revPageInfo').textContent = `${total} ${fState.revMode === 'pending' ? 'pendente(s)' : 'ignorado(s)'}`;
    $('revPageIndicator').textContent = `${fState.revPage} / ${totalPages}`;
    $('btnRevPrev').disabled = fState.revPage <= 1;
    $('btnRevNext').disabled = fState.revPage >= totalPages;

    if (!pageItems.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Nenhum item nesta lista.</td></tr>';
      $('chkRevPage').checked = false;
      return;
    }

    const chOpts = getChannels().map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('');
    const diaOpts = ['TODOS', 'SEMANA', 'SEG_A_SAB', 'SAB|DOM', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
      .map(d => `<option value="${d}">${d}</option>`).join('');

    tbody.innerHTML = pageItems.map((it) => {
      const chk = fState.revSelected.has(it.id);
      const hrs = new Set(it.horarios || ['MANHA', 'TARDE', 'NOITE']);
      const actions = fState.revMode === 'pending'
        ? `<button type="button" class="btn-icon rev-play" title="Preview">▶</button>
           <button type="button" class="btn-icon rev-approve" title="Aprovar na grade">✓</button>
           <button type="button" class="btn-icon del rev-ignore" title="Ignorar">✕</button>`
        : `<button type="button" class="btn-icon rev-play" title="Preview">▶</button>
           <button type="button" class="btn-icon rev-restore" title="Restaurar pra Revisão">↩</button>
           <button type="button" class="btn-icon del rev-del-perm" title="Excluir definitivamente">🗑</button>`;
      return `<tr class="${chk ? 'selected' : ''}" data-id="${esc(it.id)}">
        <td class="col-check"><input type="checkbox" class="rev-chk" ${chk ? 'checked' : ''}></td>
        <td class="title-cell">
          <div>${esc(it.title || it.id)}</div>
          <div class="title-sub">${esc(it.id)} · ${esc(it.duration_string || '—')} · ${esc(it.sourceName || it.channel || '')}</div>
        </td>
        <td><select class="rev-canal" ${fState.revMode === 'ignored' ? 'disabled' : ''}>${chOpts}</select></td>
        <td><select class="rev-dia" ${fState.revMode === 'ignored' ? 'disabled' : ''}>${diaOpts}</select></td>
        <td><input type="text" class="rev-show" autocomplete="off" value="${esc(it.show_name || '')}" placeholder="Programa" ${fState.revMode === 'ignored' ? 'disabled' : ''}></td>
        <td>
          <div class="imp-mini-checks">
            <label><input type="checkbox" class="rev-hr" value="MANHA" ${hrs.has('MANHA') ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>M</label>
            <label><input type="checkbox" class="rev-hr" value="TARDE" ${hrs.has('TARDE') ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>T</label>
            <label><input type="checkbox" class="rev-hr" value="NOITE" ${hrs.has('NOITE') ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>N</label>
            <label><input type="checkbox" class="rev-hr" value="MADRUGADA" ${hrs.has('MADRUGADA') ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>Md</label>
          </div>
        </td>
        <td>
          <div class="imp-mini-checks">
            <label><input type="checkbox" class="rev-kids" ${it.kids ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>Kids</label>
            <label><input type="checkbox" class="rev-mus" ${it.musica ? 'checked' : ''} ${fState.revMode === 'ignored' ? 'disabled' : ''}>Mús</label>
          </div>
        </td>
        <td class="col-actions">${actions}</td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('tr').forEach((tr, i) => {
      const it = pageItems[i];
      tr.querySelector('.rev-canal').value = it.canal || 'SBT';
      tr.querySelector('.rev-dia').value = it.dia || 'TODOS';
      if (fState.revMode === 'pending') {
        const showInp = tr.querySelector('.rev-show');
        attachAutocomplete(showInp, getProgramas, (val) => { showInp.value = val; it.show_name = val; });
      }
    });
    $('chkRevPage').checked = pageItems.every(it => fState.revSelected.has(it.id));
  }

  function readRowPayload(tr, baseItem) {
    const hrs = [...tr.querySelectorAll('.rev-hr:checked')].map(i => i.value);
    return {
      ...baseItem,
      canal: tr.querySelector('.rev-canal').value,
      dia: tr.querySelector('.rev-dia').value,
      show_name: tr.querySelector('.rev-show').value.trim(),
      horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
      kids: tr.querySelector('.rev-kids').checked,
      musica: tr.querySelector('.rev-mus').checked,
    };
  }

  function renderRevBulkBar() {
    const n = fState.revSelected.size;
    $('revBulkBar').hidden = fState.activeTab !== 'revisao' || n === 0;
    $('revBulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
    $('revBulkPendingBtns').hidden = fState.revMode !== 'pending';
    $('revBulkIgnoredBtns').hidden = fState.revMode !== 'ignored';
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    mgr().attachAutocomplete($('srcShow'), () => mgr().getProgramas(), (val) => { $('srcShow').value = val; });

    // Carregar contadores iniciais das abas
    loadFontes();
    loadReview();

    // Config auto-sync
    const saveAutoSync = () => fetch('/api/fontes/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: $('chkAutoSync').checked, intervalHours: Number($('selSyncInterval').value) })
    });
    $('chkAutoSync').addEventListener('change', saveAutoSync);
    $('selSyncInterval').addEventListener('change', saveAutoSync);

    $('btnSyncAll').addEventListener('click', async () => {
      await fetch('/api/fontes/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      loadFontes();
    });
    $('btnNewSource').addEventListener('click', () => openSourceModal(null));

    $('sourceForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const hrs = [...$('srcHorarios').querySelectorAll('input:checked')].map(i => i.value);
      const payload = {
        url: $('srcUrl').value.trim(),
        name: $('srcName').value.trim() || $('srcUrl').value.trim(),
        firstLimit: Number($('srcFirstLimit').value) || 0,
        canal: $('srcCanal').value,
        dia: $('srcDia').value,
        horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
        show_name: $('srcShow').value.trim(),
        kids: $('srcKids').checked,
        musica: $('srcMusica').checked,
        rules: parseRules($('srcRules').value),
      };
      const url = fState.editingSourceId ? `/api/fontes/${encodeURIComponent(fState.editingSourceId)}` : '/api/fontes';
      const method = fState.editingSourceId ? 'PATCH' : 'POST';
      await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      mgr().closeModal('sourceModal');
      loadFontes();
    });

    $('fontesBody').addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      const id = tr.dataset.id;
      const src = fState.sources.find(s => s.id === id);
      if (e.target.classList.contains('src-enable')) {
        await fetch(`/api/fontes/${encodeURIComponent(id)}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: e.target.checked })
        });
      } else if (e.target.closest('.src-sync')) {
        await fetch('/api/fontes/sync', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceId: id })
        });
        loadFontes();
      } else if (e.target.closest('.src-edit') && src) {
        openSourceModal(src);
      } else if (e.target.closest('.src-del') && src) {
        mgr().confirmDelete(`Remover a fonte "${src.name}"? Os vídeos já aprovados na grade não serão apagados.`, async () => {
          await fetch(`/api/fontes/${encodeURIComponent(id)}`, { method: 'DELETE' });
          loadFontes();
        });
      }
    });

    // Revisão eventos
    $('btnRevPending').addEventListener('click', () => {
      fState.revMode = 'pending'; fState.revSelected.clear(); fState.revPage = 1;
      $('btnRevPending').className = 'btn btn-pri btn-sm';
      $('btnRevIgnored').className = 'btn btn-sec btn-sm';
      applyRevFilter();
    });
    $('btnRevIgnored').addEventListener('click', () => {
      fState.revMode = 'ignored'; fState.revSelected.clear(); fState.revPage = 1;
      $('btnRevIgnored').className = 'btn btn-pri btn-sm';
      $('btnRevPending').className = 'btn btn-sec btn-sm';
      applyRevFilter();
    });
    $('revSearch').addEventListener('input', () => { fState.revPage = 1; applyRevFilter(); });
    $('revCanalFilter').addEventListener('change', () => { fState.revPage = 1; applyRevFilter(); });
    $('btnRevPrev').addEventListener('click', () => { if (fState.revPage > 1) { fState.revPage--; renderRevTable(); } });
    $('btnRevNext').addEventListener('click', () => {
      const max = Math.max(1, Math.ceil(fState.revFiltered.length / fState.revPageSize));
      if (fState.revPage < max) { fState.revPage++; renderRevTable(); }
    });
    $('chkRevPage').addEventListener('change', (e) => {
      const on = e.target.checked;
      const start = (fState.revPage - 1) * fState.revPageSize;
      fState.revFiltered.slice(start, start + fState.revPageSize).forEach(it => {
        if (on) fState.revSelected.add(it.id); else fState.revSelected.delete(it.id);
      });
      renderRevTable();
      renderRevBulkBar();
    });

    $('revBody').addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      const id = tr.dataset.id;
      const item = (fState.revMode === 'pending' ? fState.pending : fState.ignored).find(x => x.id === id);
      if (!item) return;

      if (e.target.classList.contains('rev-chk')) {
        if (e.target.checked) fState.revSelected.add(id); else fState.revSelected.delete(id);
        tr.classList.toggle('selected', e.target.checked);
        renderRevBulkBar();
        return;
      }
      if (e.target.closest('.rev-play')) mgr().openPreview(item);
      else if (e.target.closest('.rev-approve')) {
        await fetch('/api/review/approve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [readRowPayload(tr, item)] })
        });
        await Promise.all([loadReview(), mgr().refreshCatalog()]);
      } else if (e.target.closest('.rev-ignore')) {
        await fetch('/api/review/ignore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [id] })
        });
        fState.revSelected.delete(id);
        loadReview();
      } else if (e.target.closest('.rev-restore')) {
        await fetch('/api/review/restore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [id] })
        });
        fState.revSelected.delete(id);
        loadReview();
      } else if (e.target.closest('.rev-del-perm')) {
        mgr().confirmDelete(`Excluir "${item.title || item.id}" definitivamente dos ignorados?`, async () => {
          await fetch('/api/review/ignored', {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: [id] })
          });
          fState.revSelected.delete(id);
          loadReview();
        });
      }
    });

    // Ações em lote Revisão
    const clearRevSel = () => { fState.revSelected.clear(); renderRevTable(); renderRevBulkBar(); };
    $('btnRevClearSel').addEventListener('click', clearRevSel);
    $('btnRevClearSelIg').addEventListener('click', clearRevSel);

    $('btnRevBulkApprove').addEventListener('click', async () => {
      const items = [];
      const rowsById = new Map([...$('revBody').querySelectorAll('tr[data-id]')].map(tr => [tr.dataset.id, tr]));
      for (const id of fState.revSelected) {
        const it = fState.pending.find(x => x.id === id);
        if (!it) continue;
        const tr = rowsById.get(id);
        items.push(tr ? readRowPayload(tr, it) : it);
      }
      if (!items.length) return;
      await fetch('/api/review/approve', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      });
      fState.revSelected.clear();
      await Promise.all([loadReview(), mgr().refreshCatalog()]);
    });

    $('btnRevBulkIgnore').addEventListener('click', async () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      await fetch('/api/review/ignore', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      fState.revSelected.clear();
      loadReview();
    });

    $('btnRevBulkRestore').addEventListener('click', async () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      await fetch('/api/review/restore', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      fState.revSelected.clear();
      loadReview();
    });

    $('btnRevBulkDelPerm').addEventListener('click', () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      mgr().confirmDelete(`Excluir definitivamente ${ids.length} vídeo(s) dos ignorados?`, async () => {
        await fetch('/api/review/ignored', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids })
        });
        fState.revSelected.clear();
        loadReview();
      });
    });

    window.TV90_FONTES = {
      refreshAll: () => Promise.all([loadFontes(), loadReview()])
    };
  });
})();
