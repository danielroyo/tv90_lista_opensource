/* ==========================================================================
   TV90 — Aba Buscar (YouTube Search → Revisão / Fontes)
   ========================================================================== */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mgr = () => window.TV90_MGR;

  const sState = {
    query: '',
    items: [],
    filtered: [],
    selected: new Set(),
    embedMap: {}, // id -> 'OK' | 'EMBED_BLOCKED' | 'OFFLINE'
    loading: false,
    checkingEmbed: false,
    page: 1,
    pageSize: 50,
    sortBy: null,
    sortDir: 'asc',
    filters: {
      search: '',
      searchRegex: false,
      durations: [], // [{ min, max, label }]
      types: [],     // ['video', 'playlist', 'channel']
      statuses: [],  // ['novo', 'grade', 'revisao', 'ignorado', 'fonte']
      channels: [],  // ['canal']
      hideKnown: false,
      hideBlocked: false
    }
  };

  function esc(s) {
    return mgr() && mgr().esc ? mgr().esc(s) : String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg, type = 'info') {
    if (mgr() && mgr().toast) mgr().toast(msg, type);
  }

  function itemKey(it) {
    return `${it.type}:${it.id}`;
  }

  function matchesTextFilter(it, rawQuery, useRegex) {
    const q = String(rawQuery || '').trim();
    if (!q) return true;
    const hay = `${it.title || ''} ${it.channel || ''} ${it.id || ''}`;
    if (useRegex) {
      try {
        const re = new RegExp(q, 'i');
        return re.test(hay);
      } catch (e) {
        return true;
      }
    }
    const hayLow = hay.toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    for (const tok of tokens) {
      if (tok.startsWith('-') && tok.length > 1) {
        if (hayLow.includes(tok.slice(1).toLowerCase())) return false;
      } else {
        if (!hayLow.includes(tok.toLowerCase())) return false;
      }
    }
    return true;
  }

  function matchesDuration(it, durations) {
    if (!durations.length) return true;
    if (it.type !== 'video') return false;
    const mins = (Number(it.duration) || 0) / 60;
    return durations.some(d => {
      const okMin = d.min === null || mins >= d.min;
      const okMax = d.max === null || mins <= d.max;
      return okMin && okMax;
    });
  }

  function applyFilterAndSort() {
    const f = sState.filters;
    const list = sState.items.filter(it => {
      if (f.hideKnown && it.localStatus !== 'novo') return false;
      if (f.hideBlocked && it.type === 'video') {
        const em = sState.embedMap[it.id];
        if (em === 'EMBED_BLOCKED' || em === 'OFFLINE') return false;
      }
      if (f.types.length && !f.types.includes(it.type)) return false;
      if (f.statuses.length && !f.statuses.includes(it.localStatus)) return false;
      if (f.channels.length) {
        const chLow = String(it.channel || '').toLowerCase();
        if (!f.channels.some(c => chLow.includes(c.toLowerCase()))) return false;
      }
      if (!matchesDuration(it, f.durations)) return false;
      if (!matchesTextFilter(it, f.search, f.searchRegex)) return false;
      return true;
    });

    if (sState.sortBy) {
      const dir = sState.sortDir === 'desc' ? -1 : 1;
      const col = sState.sortBy;
      const stOrder = { novo: 0, grade: 1, revisao: 2, ignorado: 3, fonte: 4 };
      list.sort((a, b) => {
        let va, vb;
        if (col === 'duration' || col === 'playlist_count' || col === 'follower_count' || col === 'view_count') {
          va = Number(a[col]) || 0;
          vb = Number(b[col]) || 0;
          return (va - vb) * dir;
        }
        if (col === 'localStatus') {
          va = stOrder[a.localStatus] ?? 9;
          vb = stOrder[b.localStatus] ?? 9;
          return (va - vb) * dir;
        }
        va = String(a[col] || '').toLowerCase();
        vb = String(b[col] || '').toLowerCase();
        return va.localeCompare(vb, 'pt-BR') * dir;
      });
    }

    sState.filtered = list;
    const totalPages = Math.max(1, Math.ceil(list.length / sState.pageSize));
    if (sState.page > totalPages) sState.page = totalPages;

    renderPills();
    renderTable();
    renderBulkBar();
    updateBadge();
  }

  function updateBadge() {
    const b = $('tabBadgeBuscar');
    if (b) b.textContent = String(sState.items.length);
  }

  function updateBlockedButton() {
    const btn = $('btnYtHideBlocked');
    if (!btn) return;
    const blockedCount = sState.items.filter(it => {
      if (it.type !== 'video') return false;
      const em = sState.embedMap[it.id];
      return em === 'EMBED_BLOCKED' || em === 'OFFLINE';
    }).length;
    const checkedAny = Object.keys(sState.embedMap).length > 0;
    btn.hidden = !checkedAny;
    btn.textContent = `Ocultar bloqueados (${blockedCount})`;
    btn.setAttribute('aria-pressed', sState.filters.hideBlocked ? 'true' : 'false');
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
    document.querySelectorAll('#searchTable th[data-yt-sort]').forEach(th => {
      const ind = th.querySelector('.sort-ind');
      if (!ind) return;
      if (th.dataset.ytSort === sState.sortBy) {
        ind.textContent = sState.sortDir === 'asc' ? '▲' : '▼';
      } else {
        ind.textContent = '';
      }
    });
  }

  function renderTable() {
    const tbody = $('ytSearchBody');
    if (!tbody) return;
    renderSortIndicators();

    const total = sState.filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / sState.pageSize));
    const start = (sState.page - 1) * sState.pageSize;
    const pageItems = sState.filtered.slice(start, start + sState.pageSize);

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

    const rowsHtml = pageItems.map(it => {
      const k = itemKey(it);
      const checked = sState.selected.has(k) ? 'checked' : '';
      const em = it.type === 'video' ? sState.embedMap[it.id] : null;
      const isBlocked = em === 'EMBED_BLOCKED' || em === 'OFFLINE';
      let emHtml = '';
      if (em === 'EMBED_BLOCKED') emHtml = '<span class="yt-badge yt-embed-bad" title="Embed bloqueado pelo dono">Embed Blocked</span>';
      else if (em === 'OFFLINE') emHtml = '<span class="yt-badge yt-embed-bad" title="Vídeo indisponível/offline">Offline</span>';
      if (it.is_live) emHtml += '<span class="yt-badge yt-live-badge" title="Transmissão ao vivo">AO VIVO</span>';

      const titleHtml = it.type === 'video'
        ? `<button type="button" class="title-link yt-play" data-key="${esc(k)}" title="Assistir preview (ID: ${esc(it.id)})">${esc(it.title)}</button>`
        : `<a class="title-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" title="Abrir no YouTube">${esc(it.title)}</a>`;

      const chanHtml = it.channel
        ? (it.channel_url
          ? `<a class="yt-chan-link" href="${esc(it.channel_url)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
          : esc(it.channel))
        : '—';

      const durStr = it.type === 'video' ? (it.duration_string || '—') : '—';
      const vidsStr = it.type === 'playlist' ? (it.playlist_count > 0 ? String(it.playlist_count) : '…') : '—';
      const inscrStr = it.type === 'channel' ? fmtCompact(it.follower_count) : '—';
      const viewsStr = it.type === 'video' ? fmtCompact(it.view_count) : '—';
      const actBtn = it.type === 'video'
        ? `<button type="button" class="btn btn-sec btn-sm yt-add-rev" data-key="${esc(k)}" ${it.localStatus === 'revisao' ? 'disabled' : ''}>+ Revisão</button>`
        : `<button type="button" class="btn btn-sec btn-sm yt-add-fonte" data-key="${esc(k)}">+ Fonte</button>`;

      return `<tr class="${isBlocked ? 'yt-row-blocked' : ''}" data-key="${esc(k)}">
        <td class="col-check"><input type="checkbox" class="yt-row-chk" data-key="${esc(k)}" ${checked}></td>
        <td><div class="title-cell">${titleHtml}</div></td>
        <td>${typeBadge[it.type] || esc(it.type)}</td>
        <td class="mono">${esc(durStr)}</td>
        <td class="mono">${esc(vidsStr)}</td>
        <td class="mono">${esc(inscrStr)}</td>
        <td class="mono">${esc(viewsStr)}</td>
        <td>${chanHtml}</td>
        <td>${stBadge[it.localStatus] || esc(it.localStatus)}${emHtml}</td>
        <td class="col-actions">
          <div class="row-actions">${actBtn}</div>
        </td>
      </tr>`;
    }).join('');

    tbody.innerHTML = rowsHtml;

    const allPageChecked = pageItems.length > 0 && pageItems.every(it => sState.selected.has(itemKey(it)));
    if ($('chkYtPage')) $('chkYtPage').checked = allPageChecked;

    const banner = $('ytSelectAllBanner');
    if (banner) {
      if (allPageChecked && total > pageItems.length && sState.selected.size < total) {
        $('ytSelectAllText').textContent = `Todos os ${pageItems.length} itens desta página estão selecionados.`;
        $('btnYtSelectAllFiltered').textContent = `Selecionar todos os ${total} filtrados`;
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }
  }

  function renderBulkBar() {
    const bar = $('ytBulkBar');
    if (!bar) return;
    const isTabActive = $('tabBuscar') && !$('tabBuscar').hidden;
    if (!isTabActive || !sState.selected.size) {
      bar.hidden = true;
      return;
    }
    const selItems = sState.items.filter(it => sState.selected.has(itemKey(it)));
    const nVid = selItems.filter(it => it.type === 'video').length;
    const nSrc = selItems.length - nVid;
    $('ytBulkCount').textContent = `${selItems.length} selecionado${selItems.length === 1 ? '' : 's'}`;

    const parts = [];
    if (nVid) parts.push(`${nVid} vídeo${nVid === 1 ? '' : 's'} → Revisão`);
    if (nSrc) parts.push(`${nSrc} fonte${nSrc === 1 ? '' : 's'} → Fontes`);
    $('btnYtBulkImport').textContent = `⬇ Importar (${parts.join(' · ')})`;
    bar.hidden = false;
  }

  async function runSearch() {
    const query = ($('ytSearchQuery') ? $('ytSearchQuery').value : '').trim();
    if (!query) {
      toast('Digite um termo para buscar no YouTube', 'warn');
      return;
    }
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
      const r = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, type, limit })
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) {
        throw new Error((j && j.erro) || `Erro HTTP ${r.status}`);
      }
      sState.items = Array.isArray(j.items) ? j.items : [];
      toast(`${sState.items.length} resultado(s) encontrado(s) para "${query}"`, 'ok');
    } catch (err) {
      sState.items = [];
      toast(`Erro na busca: ${err.message}`, 'err');
    } finally {
      sState.loading = false;
      if ($('btnYtSearchRun')) $('btnYtSearchRun').disabled = false;
      applyFilterAndSort();
      if (sState.items.some(it => it.type === 'video')) {
        checkEmbeds({ silent: true });
      }
      if (sState.items.some(it => it.type === 'playlist')) {
        fetchPlaylistCounts();
      }
    }
  }

  async function fetchPlaylistCounts() {
    const playlists = sState.items
      .filter(it => it.type === 'playlist' && it.id && it.url)
      .map(it => ({ id: it.id, url: it.url }));
    if (!playlists.length) return;
    const runQuery = sState.query;
    try {
      const r = await fetch('/api/search/playlist-counts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playlists })
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok || sState.query !== runQuery) return;
      const counts = j.counts || {};
      for (const it of sState.items) {
        if (it.type === 'playlist') {
          it.playlist_count = Number(counts[it.id]) || 0;
        }
      }
      applyFilterAndSort();
    } catch (e) {}
  }

  async function checkEmbeds({ silent = false } = {}) {
    if (sState.checkingEmbed) return;
    const videoIds = sState.items.filter(it => it.type === 'video' && it.id).map(it => it.id);
    if (!videoIds.length) {
      if (!silent) toast('Nenhum vídeo nos resultados para checar embed', 'warn');
      return;
    }
    const runQuery = sState.query;
    sState.checkingEmbed = true;
    const btn = $('btnYtCheckEmbed');
    const prevTxt = btn ? btn.textContent : 'Checar Embed';
    if (btn) { btn.disabled = true; btn.textContent = `Checando (${videoIds.length})...`; }

    try {
      const r = await fetch('/api/search/check-embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: videoIds })
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) throw new Error((j && j.erro) || `Erro HTTP ${r.status}`);
      if (sState.query !== runQuery) return;
      Object.assign(sState.embedMap, j.results || {});
      const bad = Object.values(j.results || {}).filter(v => v === 'EMBED_BLOCKED' || v === 'OFFLINE').length;
      if (!silent || bad > 0) {
        toast(`Embed checado: ${bad} bloqueado(s)/offline de ${videoIds.length}`, bad > 0 ? 'warn' : 'ok');
      }
      updateBlockedButton();
      applyFilterAndSort();
    } catch (err) {
      if (!silent) toast(`Erro ao checar embed: ${err.message}`, 'err');
    } finally {
      sState.checkingEmbed = false;
      if (btn) { btn.disabled = false; btn.textContent = prevTxt; }
    }
  }

  async function importVideosToReview(videos) {
    if (!videos.length) return { added: 0, skipped: 0 };
    const sourceName = `Busca · ${sState.query || 'YouTube'}`;
    const payload = {
      sourceName,
      items: videos.map(v => ({
        id: v.id,
        title: v.title,
        duration: v.duration || 0,
        duration_string: v.duration_string || '',
        channel: v.channel || '',
        channel_url: v.channel_url || ''
      }))
    };
    const r = await fetch('/api/review/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok) throw new Error((j && j.erro) || `Erro HTTP ${r.status}`);
    for (const v of videos) {
      if (v.localStatus === 'novo') v.localStatus = 'revisao';
    }
    return { added: j.added || 0, skipped: j.skipped || 0 };
  }

  async function importSourcesBulk(sources) {
    let added = 0;
    for (const s of sources) {
      const r = await fetch('/api/fontes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: s.title || s.channel || s.url,
          url: s.url,
          enabled: false
        })
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok) {
        added++;
        s.localStatus = 'fonte';
      }
    }
    return added;
  }

  async function runBulkImport() {
    const selItems = sState.items.filter(it => sState.selected.has(itemKey(it)));
    if (!selItems.length) return;
    const videos = selItems.filter(it => it.type === 'video');
    const sources = selItems.filter(it => it.type !== 'video');
    const btn = $('btnYtBulkImport');
    if (btn) btn.disabled = true;

    try {
      const msgs = [];
      if (videos.length) {
        const res = await importVideosToReview(videos);
        msgs.push(`${res.added} vídeo(s) → Revisão${res.skipped ? ` (${res.skipped} já existiam)` : ''}`);
      }
      if (sources.length) {
        const addedSrc = await importSourcesBulk(sources);
        msgs.push(`${addedSrc} fonte(s) → Fontes (inativas)`);
      }
      sState.selected.clear();
      toast(msgs.join(' · ') || 'Importação concluída', 'ok');
      if (window.TV90_FONTES && window.TV90_FONTES.refreshAll) {
        window.TV90_FONTES.refreshAll().catch(() => {});
      }
      applyFilterAndSort();
    } catch (err) {
      toast(`Erro ao importar: ${err.message}`, 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!$('tabBuscar')) return;

    // Form de busca no YouTube
    $('ytSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch();
    });

    // Filtro de texto rápido + Regex
    $('ytResFilter').addEventListener('input', () => {
      sState.filters.search = $('ytResFilter').value;
      sState.page = 1;
      applyFilterAndSort();
    });
    $('btnYtResRegex').addEventListener('click', () => {
      sState.filters.searchRegex = !sState.filters.searchRegex;
      $('btnYtResRegex').setAttribute('aria-pressed', sState.filters.searchRegex ? 'true' : 'false');
      $('btnYtResRegex').classList.toggle('active', sState.filters.searchRegex);
      sState.page = 1;
      applyFilterAndSort();
    });

    // Popover + Duração (padrão Grade)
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
    durPop.querySelectorAll('.dur-pop-presets button').forEach(b => {
      b.addEventListener('click', () => {
        $('ytDurMin').value = b.dataset.dmin || '';
        $('ytDurMax').value = b.dataset.dmax || '';
      });
    });
    $('btnYtDurApply').addEventListener('click', () => {
      const minRaw = $('ytDurMin').value.trim();
      const maxRaw = $('ytDurMax').value.trim();
      const min = minRaw === '' ? null : Math.max(0, Number(minRaw));
      const max = maxRaw === '' ? null : Math.max(0, Number(maxRaw));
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

    // Selects de filtro pós-busca (+ Tipo, + Status, + Canal YT)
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

    // Botões toggle: Ocultar conhecidos, Checar Embed, Ocultar bloqueados
    $('btnYtHideKnown').addEventListener('click', () => {
      sState.filters.hideKnown = !sState.filters.hideKnown;
      $('btnYtHideKnown').setAttribute('aria-pressed', sState.filters.hideKnown ? 'true' : 'false');
      sState.page = 1;
      applyFilterAndSort();
    });
    $('btnYtCheckEmbed').addEventListener('click', checkEmbeds);
    $('btnYtHideBlocked').addEventListener('click', () => {
      sState.filters.hideBlocked = !sState.filters.hideBlocked;
      updateBlockedButton();
      sState.page = 1;
      applyFilterAndSort();
    });

    // Limpar filtros
    $('btnYtClearFilters').addEventListener('click', () => {
      sState.filters.search = '';
      sState.filters.durations = [];
      sState.filters.types = [];
      sState.filters.statuses = [];
      sState.filters.channels = [];
      sState.filters.hideKnown = false;
      sState.filters.hideBlocked = false;
      $('ytResFilter').value = '';
      $('ytResChanFilter').value = '';
      $('btnYtHideKnown').setAttribute('aria-pressed', 'false');
      updateBlockedButton();
      sState.page = 1;
      applyFilterAndSort();
    });

    // Ordenação nas colunas
    document.querySelectorAll('#searchTable th[data-yt-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.ytSort;
        if (sState.sortBy === col) {
          sState.sortDir = sState.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sState.sortBy = col;
          sState.sortDir = 'asc';
        }
        applyFilterAndSort();
      });
    });

    // Seleção de página e "Selecionar todos filtrados"
    $('chkYtPage').addEventListener('change', () => {
      const start = (sState.page - 1) * sState.pageSize;
      const pageItems = sState.filtered.slice(start, start + sState.pageSize);
      for (const it of pageItems) {
        if ($('chkYtPage').checked) sState.selected.add(itemKey(it));
        else sState.selected.delete(itemKey(it));
      }
      renderTable();
      renderBulkBar();
    });
    $('btnYtSelectAllFiltered').addEventListener('click', () => {
      for (const it of sState.filtered) sState.selected.add(itemKey(it));
      renderTable();
      renderBulkBar();
    });

    // Cliques na tabela (checkbox, preview, + Revisão, + Fonte)
    $('ytSearchBody').addEventListener('click', async (e) => {
      const chk = e.target.closest('.yt-row-chk');
      if (chk) {
        if (chk.checked) sState.selected.add(chk.dataset.key);
        else sState.selected.delete(chk.dataset.key);
        renderTable();
        renderBulkBar();
        return;
      }
      const playBtn = e.target.closest('.yt-play');
      if (playBtn) {
        const it = sState.items.find(x => itemKey(x) === playBtn.dataset.key);
        if (it && mgr() && mgr().openPreview) {
          mgr().openPreview({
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
        const it = sState.items.find(x => itemKey(x) === revBtn.dataset.key);
        if (!it) return;
        revBtn.disabled = true;
        try {
          const res = await importVideosToReview([it]);
          toast(res.added ? 'Vídeo enviado para Revisão' : 'Vídeo já existe na base', res.added ? 'ok' : 'warn');
          if (window.TV90_FONTES && window.TV90_FONTES.refreshAll) window.TV90_FONTES.refreshAll().catch(() => {});
          applyFilterAndSort();
        } catch (err) {
          toast(`Erro: ${err.message}`, 'err');
          revBtn.disabled = false;
        }
        return;
      }
      const fonteBtn = e.target.closest('.yt-add-fonte');
      if (fonteBtn) {
        const it = sState.items.find(x => itemKey(x) === fonteBtn.dataset.key);
        if (it && window.TV90_FONTES && window.TV90_FONTES.openNewSourcePrefilled) {
          window.TV90_FONTES.openNewSourcePrefilled({ url: it.url, name: it.title || it.channel });
        }
      }
    });

    // Paginação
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

    // Ações em lote
    $('btnYtBulkImport').addEventListener('click', runBulkImport);
    $('btnYtClearSel').addEventListener('click', () => {
      sState.selected.clear();
      renderTable();
      renderBulkBar();
    });

    window.TV90_BUSCAR = {
      renderBulkBar
    };
  });
})();
