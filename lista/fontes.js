'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const ptCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

  async function apiJson(url, method, bodyObj) {
    const opts = { method, headers: {} };
    if (bodyObj !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(bodyObj);
    }
    const r = await fetch(url, opts);
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j || j.ok === false) {
      throw new Error((j && j.erro) || `Erro HTTP ${r.status}`);
    }
    return j;
  }
  const fState = {
    activeTab: 'grade',
    sources: [],
    autoSync: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null },
    globalRules: [],
    lastSyncLog: null,
    syncStatus: { running: false },
    editingSourceId: null,
    revMode: 'pending',
    pending: [],
    ignored: [],
    revFiltered: [],
    revSelected: new Set(),
    revPage: 1,
    revPageSize: 100,
    revSort: { key: '', dir: 'asc' },
    revFilters: {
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
      alertOnly: false,
    },
    fontesPage: 1,
    fontesPageSize: 100,
    fontesSort: { key: '', dir: 'asc' },
    fontesStatus: 'all',
    fontesSearch: '',
    fontesSearchRegex: false,
    fontesSelected: new Set(),
    fontesFiltered: [],
    syncPoll: null,
  };

  function mgr() { return window.TV90_MGR; }

  function switchTab(tab) {
    fState.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    if ($('tabConfig')) $('tabConfig').hidden = tab !== 'config';
    if ($('tabCanais')) $('tabCanais').hidden = tab !== 'canais';
    $('tabGrade').hidden = tab !== 'grade';
    $('tabFontes').hidden = tab !== 'fontes';
    $('tabRevisao').hidden = tab !== 'revisao';
    if ($('tabBuscar')) $('tabBuscar').hidden = tab !== 'buscar';
    if (tab === 'grade' && mgr() && mgr().renderBulkBar) mgr().renderBulkBar();
    else $('bulkBar').hidden = true;
    if (tab !== 'revisao') $('revBulkBar').hidden = true;
    else renderRevBulkBar();
    if (tab !== 'fontes' && $('fontesBulkBar')) $('fontesBulkBar').hidden = true;
    else if (tab === 'fontes') renderFontesBulkBar();
    if (tab !== 'buscar' && $('ytBulkBar')) $('ytBulkBar').hidden = true;
    else if (tab === 'buscar' && window.TV90_BUSCAR && window.TV90_BUSCAR.renderBulkBar) window.TV90_BUSCAR.renderBulkBar();
    if (tab === 'config' && window.TV90_CONFIG && window.TV90_CONFIG.load) window.TV90_CONFIG.load();
    if (tab === 'canais' && mgr() && mgr().loadCanaisTab) mgr().loadCanaisTab();
    if (tab === 'fontes') loadFontes().catch(err => console.error('loadFontes:', err));
    if (tab === 'revisao') loadReview().catch(err => console.error('loadReview:', err));
  }
  window.TV90_SWITCH_TAB = switchTab;

  async function loadFontes() {
    const r = await fetch('/api/fontes', { cache: 'no-store' });
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j || !Array.isArray(j.sources)) {
      const msg = (j && j.erro) || `Erro HTTP ${r.status}`;
      if (!fState.sources.length && $('fontesBody')) {
        $('fontesBody').innerHTML = `<tr><td colspan="6" class="empty-cell">Erro ao carregar fontes: ${mgr().esc(msg)}</td></tr>`;
      }
      throw new Error(msg);
    }
    fState.sources = j.sources || [];
    fState.autoSync = j.autoSync || { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null };
    fState.globalRules = Array.isArray(j.globalRules) ? j.globalRules : [];
    fState.lastSyncLog = j.lastSyncLog || null;
    fState.syncStatus = j.syncStatus || { running: false };
    $('tabBadgeFontes').textContent = fState.sources.length;

    const autoBtn = $('btnAutoSync');
    if (autoBtn) {
      const on = !!fState.autoSync.enabled;
      autoBtn.classList.toggle('active', on);
      autoBtn.setAttribute('aria-pressed', String(on));
      autoBtn.textContent = on ? 'Sync Auto: ON' : 'Sync Auto: OFF';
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
          await loadFontes();
          if (!fState.syncStatus.running) {
            clearInterval(fState.syncPoll);
            fState.syncPoll = null;
            await loadReview().catch(err => console.error('loadReview:', err));
            renderFontesTable();
          }
        } catch (err) {
          console.error('syncPoll:', err);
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
      banner.textContent = `Sync finalizado: +${st.added} novos enviados para Revisão · ${st.skipped} conhecidos`
        + (st.skippedDuration ? ` · ${st.skippedDuration} curtos filtrados` : '')
        + (st.errors && st.errors.length ? ` · ${st.errors.length} erro(s)` : '');
    } else {
      banner.hidden = true;
    }
  }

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

  function renderFontesBulkBar() {
    const bar = $('fontesBulkBar');
    if (!bar) return;
    const n = fState.fontesSelected.size;
    bar.hidden = fState.activeTab !== 'fontes' || n === 0;
    $('fontesBulkCount').textContent = `${n} selecionada${n === 1 ? '' : 's'}`;
  }

  function renderFontesTable() {
    const { esc, canalClass, horarioClass, diaClass, getItems, compileSearch, setSearchErrorUI } = mgr();
    const tbody = $('fontesBody');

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
    for (const it of (getItems ? getItems() : [])) {
      if (it && it.sourceId) gradeCounts.set(it.sourceId, (gradeCounts.get(it.sourceId) || 0) + 1);
    }
    const revCounts = new Map();
    for (const it of fState.pending) {
      const k = it.sourceId || it.sourceName;
      if (k) revCounts.set(k, (revCounts.get(k) || 0) + 1);
    }
    const ignCounts = new Map();
    for (const it of fState.ignored) {
      const k = it.sourceId || it.sourceName;
      if (k) ignCounts.set(k, (ignCounts.get(k) || 0) + 1);
    }

    const compiled = compileSearch(fState.fontesSearch, fState.fontesSearchRegex);
    setSearchErrorUI($('fontesSearchInput'), compiled.error);

    const list = fState.sources
      .map((s) => {
        const srcType = s.sourceType || (/[?&]list=/i.test(s.url || '') ? 'playlist' : (/\/show\b/i.test(s.url || '') ? 'show' : 'canal'));
        return {
          ...s,
          sourceType: srcType,
          gradeCount: gradeCounts.get(s.id) || 0,
          revCount: (revCounts.get(s.id) || 0) + (s.name && s.name !== s.id ? (revCounts.get(s.name) || 0) : 0),
          ignCount: (ignCounts.get(s.id) || 0) + (s.name && s.name !== s.id ? (ignCounts.get(s.name) || 0) : 0),
        };
      })
      .filter((s) => {
        const ativo = s.enabled !== false;
        if (fState.fontesStatus === 'active' && !ativo) return false;
        if (fState.fontesStatus === 'inactive' && ativo) return false;
        if (fState.fontesSearch.trim()) {
          const hay = `${s.name || ''} ${s.playlistTitle || ''} ${s.canal || ''} ${s.show_name || ''}`;
          if (!compiled.match(hay)) return false;
        }
        return true;
      });

    if (fState.fontesSort.key) {
      const { key, dir } = fState.fontesSort;
      const mult = dir === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        if (key === 'enabled') {
          return ((a.enabled !== false ? 1 : 0) - (b.enabled !== false ? 1 : 0)) * mult;
        }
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
    fState.fontesFiltered = list;

    document.querySelectorAll('#fontesTable thead th[data-fontes-sort]').forEach((th) => {
      const ind = th.querySelector('.sort-ind');
      if (!ind) return;
      ind.textContent = th.dataset.fontesSort === fState.fontesSort.key
        ? (fState.fontesSort.dir === 'asc' ? '▲' : '▼')
        : '';
    });

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / fState.fontesPageSize));
    if (fState.fontesPage > totalPages) fState.fontesPage = totalPages;
    const start = (fState.fontesPage - 1) * fState.fontesPageSize;
    const pageSources = list.slice(start, start + fState.fontesPageSize);

    if ($('fontesPageInfo')) {
      $('fontesPageInfo').textContent = `${total} fonte${total === 1 ? '' : 's'}`;
      $('fontesPageIndicator').textContent = `${fState.fontesPage} / ${totalPages}`;
      $('btnFontesPrev').disabled = fState.fontesPage <= 1;
      $('btnFontesNext').disabled = fState.fontesPage >= totalPages;
    }

    if (!pageSources.length) {
      tbody.innerHTML = '<tr><td colspan="12" class="empty-cell">Nenhuma fonte encontrada.</td></tr>';
      if ($('chkFontesPage')) $('chkFontesPage').checked = false;
      renderFontesBulkBar();
      return;
    }
    tbody.innerHTML = pageSources.map((s) => {
      const { horarioShort } = mgr();
      const chk = fState.fontesSelected.has(s.id);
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
          <div><a class="yt-chan-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></div>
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
    if ($('chkFontesPage')) {
      $('chkFontesPage').checked = pageSources.length > 0 && pageSources.every(s => fState.fontesSelected.has(s.id));
    }
    renderFontesBulkBar();
  }

  function openSourceModal(src) {
    const { openModal, getChannels } = mgr();
    const opts = getChannels().map(c => `<option value="${mgr().esc(c.canal)}">${mgr().esc(c.canal)}</option>`).join('');
    $('srcCanal').innerHTML = opts;
    fState.editingSourceId = src ? src.id : null;
    $('sourceModalTitle').textContent = src ? 'Editar Fonte' : 'Nova Fonte';
    $('srcUrl').value = src ? src.url : '';
    $('srcName').value = src ? src.name : '';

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
    $('srcHorarios').querySelectorAll('input').forEach(i => { i.checked = hs.has(i.value); });
    $('srcRules').value = formatRules(src && src.rules);
    openModal('sourceModal');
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

  // ---- Revisão & Ignorados
  async function loadReview() {
    const r = await fetch('/api/review', { cache: 'no-store' });
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j || !Array.isArray(j.pending)) {
      const msg = (j && j.erro) || `Erro HTTP ${r.status}`;
      if (!fState.pending.length && !fState.ignored.length && $('revBody')) {
        $('revBody').innerHTML = `<tr><td colspan="11" class="empty-cell">Erro ao carregar revisão: ${mgr().esc(msg)}</td></tr>`;
      }
      throw new Error(msg);
    }
    fState.pending = j.pending || [];
    fState.ignored = j.ignored || [];
    $('tabBadgeRevisao').textContent = fState.pending.length;
    $('btnRevPending').textContent = `Pendentes (${fState.pending.length})`;
    $('btnRevIgnored').textContent = `Ignorados (${fState.ignored.length})`;

    const srcNames = [...new Set([...fState.pending, ...fState.ignored].map(x => x.sourceName || '').filter(Boolean))]
      .sort((a, b) => ptCollator.compare(a, b));
    $('revSourceFilter').innerHTML = '<option value="">+ Fonte</option>'
      + srcNames.map(s => `<option value="${mgr().esc(s)}">${mgr().esc(s)}</option>`).join('');
    $('revSourceFilter').value = '';

    const channelNames = mgr().getChannels().map(c => c.canal);
    if (!channelNames.includes('UNKNOWN')) channelNames.push('UNKNOWN');

    $('revCanalFilter').innerHTML = '<option value="">+ Emissora</option>'
      + channelNames.map(c => `<option value="${mgr().esc(c)}">${mgr().esc(c)}</option>`).join('');
    $('revCanalFilter').value = '';

    const bulkCurVal = $('revBulkCanal').value;
    $('revBulkCanal').innerHTML = '<option value="">— Manter —</option>'
      + channelNames.map(c => `<option value="${mgr().esc(c)}">${mgr().esc(c)}</option>`).join('');
    $('revBulkCanal').value = bulkCurVal;

    applyRevFilter();
    if (fState.sources.length) renderFontesTable();
  }

  function renderRevPills() {
    const { esc, canalClass, horarioClass, diaClass, flagPillClass, formatDurLabel } = mgr();
    const wrap = $('revActivePills');
    const row = $('revActivePillsRow');
    if (!wrap || !row) return;
    const pills = [];
    const rf = fState.revFilters;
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

  function applyRevFilter() {
    const { compileSearch, matchPillFilter, durationMatches, setSearchErrorUI, dayMatches, flagMatches } = mgr();
    const list = fState.revMode === 'pending' ? fState.pending : fState.ignored;
    const rf = fState.revFilters;
    const compiled = compileSearch(rf.search, rf.searchRegex);
    setSearchErrorUI($('revSearch'), compiled.error);

    const alertCount = list.filter(it => Array.isArray(it.existingSchedule) && it.existingSchedule.length > 0).length;
    if ($('revAlertBadge')) $('revAlertBadge').textContent = alertCount;

    fState.revFiltered = list.filter((it) => {
      if (rf.search.trim()) {
        const hay = `${it.title} ${it.channel} ${it.sourceName} ${it.id} ${it.show_name || ''} ${it.tipo || ''}`;
        if (!compiled.match(hay)) return false;
      }
      if (!matchPillFilter(rf.durations, sp => durationMatches(it.duration, sp))) return false;
      if (!matchPillFilter(rf.programas, p => String(it.show_name || '').trim() === p)) return false;
      if (!matchPillFilter(rf.tipos, tp => tp === '__none__' ? !it.tipo : (it.tipo || '') === tp)) return false;
      if (!matchPillFilter(rf.canais, v => it.canal === v)) return false;
      if (!matchPillFilter(rf.dias, fd => dayMatches(it.dia, fd))) return false;
      if (!matchPillFilter(rf.horarios, h => (it.horarios || []).includes(h))) return false;
      if (!matchPillFilter(rf.flags, fl => flagMatches(it, fl))) return false;
      if (!matchPillFilter(rf.sources, s => (it.sourceName || '') === s)) return false;
      const hasOther = Array.isArray(it.existingSchedule) && it.existingSchedule.length > 0;
      if (rf.alertOnly && !hasOther) return false;
      return true;
    });

    renderRevPills();

    if (fState.revSort.key) {
      const { key, dir } = fState.revSort;
      const mult = dir === 'asc' ? 1 : -1;
      fState.revFiltered.sort((a, b) => {
        if (key === 'duration') return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mult;
        const va = String(key === 'source' ? (a.sourceName || a.channel || '') : (a[key] || ''));
        const vb = String(key === 'source' ? (b.sourceName || b.channel || '') : (b[key] || ''));
        return ptCollator.compare(va, vb) * mult;
      });
    }

    document.querySelectorAll('#revTable thead th[data-rev-sort]').forEach((th) => {
      const ind = th.querySelector('.sort-ind');
      if (!ind) return;
      ind.textContent = th.dataset.revSort === fState.revSort.key
        ? (fState.revSort.dir === 'asc' ? '▲' : '▼')
        : '';
    });

    const maxPage = Math.max(1, Math.ceil(fState.revFiltered.length / fState.revPageSize));
    if (fState.revPage > maxPage) fState.revPage = maxPage;
    renderRevTable();
    renderRevBulkBar();
  }

  function renderRevTable() {
    const { esc, attachAutocomplete, getProgramas, getChannels, ytChannelUrl } = mgr();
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
      tbody.innerHTML = '<tr><td colspan="11" class="empty-cell">Nenhum item nesta lista.</td></tr>';
      $('chkRevPage').checked = false;
      $('revSelectAllBanner').hidden = true;
      return;
    }

    const chList = getChannels().map(c => c.canal);
    if (!chList.includes('UNKNOWN')) chList.push('UNKNOWN');
    const chOpts = chList.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    const diaOpts = ['TODOS', 'SEMANA', 'SEG_A_SEX', 'SEG_A_SAB', 'SAB|DOM', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
      .map(d => `<option value="${d}">${d}</option>`).join('');
    const tipoOpts = [
      ['', '—'], ['desenho', 'Desenho'], ['serie', 'Série'], ['filme', 'Filme'], ['novela', 'Novela'],
      ['jornal', 'Jornal'], ['variedades', 'Variedades'], ['musical', 'Musical'], ['esporte', 'Esporte'],
      ['comercial', 'Comercial'], ['vinheta', 'Vinheta']
    ].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

    tbody.innerHTML = pageItems.map((it) => {
      const chk = fState.revSelected.has(it.id);
      const hrs = new Set(it.horarios || ['MANHA', 'TARDE', 'NOITE']);
      const ytUrl = ytChannelUrl(it.channel, it.channel_id);
      const ytLinkHtml = it.channel
        ? `<a class="yt-chan-link" href="${esc(ytUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
        : '—';
      const actions = fState.revMode === 'pending'
        ? `<button type="button" class="btn-icon rev-approve" title="Aprovar na grade">✓</button>
           <button type="button" class="btn-icon rev-ignore" title="Ignorar">✕</button>
           <button type="button" class="btn-icon del rev-del-direct" title="Excluir da revisão (sem ignorar)">🗑</button>`
        : `<button type="button" class="btn-icon rev-restore" title="Restaurar pra Revisão">↩</button>
           <button type="button" class="btn-icon del rev-del-perm" title="Excluir definitivamente">🗑</button>`;
      const otherBadge = (Array.isArray(it.existingSchedule) && it.existingSchedule.length)
        ? `<div class="rev-other-flag" title="${esc(it.existingSchedule.join(' | '))}">⚠ Já na Grade: ${esc(it.existingSchedule.join(' · '))}</div>`
        : '';
      return `<tr class="${chk ? 'selected' : ''}" data-id="${esc(it.id)}">
        <td class="col-check"><input type="checkbox" class="rev-chk" ${chk ? 'checked' : ''}></td>
        <td class="title-cell">
          <div><button type="button" class="title-link rev-play" title="Assistir preview (ID: ${esc(it.id)})">${esc(it.title || it.id)}</button></div>
          ${otherBadge}
        </td>
        <td>${esc(it.duration_string || '—')}</td>
        <td><input type="text" class="rev-show" autocomplete="off" value="${esc(it.show_name || '')}" placeholder="Programa" ${fState.revMode === 'ignored' ? 'disabled' : ''}></td>
        <td><select class="rev-tipo" ${fState.revMode === 'ignored' ? 'disabled' : ''}>${tipoOpts}</select></td>
        <td><select class="rev-canal" ${fState.revMode === 'ignored' ? 'disabled' : ''}>${chOpts}</select></td>
        <td><select class="rev-dia" ${fState.revMode === 'ignored' ? 'disabled' : ''}>${diaOpts}</select></td>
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
      if (fState.revMode === 'pending') {
        const showInp = tr.querySelector('.rev-show');
        attachAutocomplete(showInp, getProgramas, (val) => { showInp.value = val; it.show_name = val; });
      }
    });
    const allPageSelected = pageItems.length > 0 && pageItems.every(it => fState.revSelected.has(it.id));
    const allFilteredSelected = total > 0 && fState.revFiltered.every(it => fState.revSelected.has(it.id));
    $('chkRevPage').checked = allPageSelected;
    const banner = $('revSelectAllBanner');
    clearTimeout(window._revBannerTimer);
    if (allPageSelected && total > pageItems.length && !allFilteredSelected) {
      $('revSelectAllText').textContent = `${pageItems.length} nesta página ·`;
      $('btnRevSelectAllFiltered').textContent = `Selecionar todos os ${total}`;
      $('btnRevSelectAllFiltered').dataset.action = 'select-all';
      banner.hidden = false;
      window._revBannerTimer = setTimeout(() => { banner.hidden = true; }, 8000);
    } else if (allFilteredSelected && total > pageItems.length) {
      $('revSelectAllText').textContent = `Todos os ${total} selecionados ·`;
      $('btnRevSelectAllFiltered').textContent = 'Limpar';
      $('btnRevSelectAllFiltered').dataset.action = 'clear';
      banner.hidden = false;
      window._revBannerTimer = setTimeout(() => { banner.hidden = true; }, 8000);
    } else {
      banner.hidden = true;
    }
  }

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
      musica: tr.querySelector('.rev-mus').checked,
    };
  }

  function renderRevBulkBar() {
    const n = fState.revSelected.size;
    $('revBulkBar').hidden = fState.activeTab !== 'revisao' || n === 0;
    $('revBulkCount').textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
    $('revBulkPendingBtns').hidden = fState.revMode !== 'pending';
    $('revBulkIgnoredBtns').hidden = fState.revMode !== 'ignored';
    $('btnToggleRevBulk').hidden = fState.revMode !== 'pending';
    if (fState.revMode !== 'pending') {
      $('revBulkRow').hidden = true;
      $('btnToggleRevBulk').classList.remove('active');
    }
    const applyBtn = $('btnRevApplySelected');
    if (applyBtn) {
      applyBtn.disabled = n === 0;
      applyBtn.textContent = `Aplicar (${n})`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    mgr().attachAutocomplete($('srcShow'), () => mgr().getProgramas(), (val) => { $('srcShow').value = val; });
    mgr().attachAutocomplete($('revBulkShow'), () => mgr().getProgramas(), (val) => { $('revBulkShow').value = val; });

    // Carregar contadores iniciais das abas
    loadFontes().catch(err => console.error('loadFontes:', err));
    loadReview().catch(err => console.error('loadReview:', err));

    // Config auto-sync (dias da semana + horário exato)
    const saveAutoSync = () => {
      const days = [...$('syncDaysPills').querySelectorAll('.day-pill.active')].map(b => Number(b.dataset.day));
      const enabled = $('btnAutoSync') ? $('btnAutoSync').classList.contains('active') : false;
      return fetch('/api/fontes/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          days,
          time: $('inpSyncTime').value || '03:00'
        })
      });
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
      mgr().openModal('globalRulesModal');
    });
    $('globalRulesForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const globalRules = parseRules($('globalRulesInput').value);
      await fetch('/api/fontes/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ globalRules })
      });
      mgr().closeModal('globalRulesModal');
      loadFontes();
    });

    $('btnViewSyncLog').addEventListener('click', () => {
      const log = fState.lastSyncLog;
      if (!log) return;
      const { esc } = mgr();
      $('syncLogSub').textContent = log.at ? `Executado em ${new Date(log.at).toLocaleString('pt-BR')}` : '';
      const rows = (log.items || []).map((it) => {
        const st = it.status === 'err'
          ? `<span class="badge badge-dup">ERRO</span> <span class="title-sub">${esc(it.error || '')}</span>`
          : `<span class="badge badge-kids">OK</span>`;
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
      mgr().openModal('syncLogModal');
    });

    document.querySelectorAll('#fontesTable thead th[data-fontes-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.fontesSort;
        if (fState.fontesSort.key === k) fState.fontesSort.dir = fState.fontesSort.dir === 'asc' ? 'desc' : 'asc';
        else { fState.fontesSort.key = k; fState.fontesSort.dir = 'asc'; }
        renderFontesTable();
      });
    });

    $('btnSyncAll').addEventListener('click', async () => {
      const ids = fState.fontesSelected.size > 0
        ? [...fState.fontesSelected]
        : fState.sources.map(s => s.id);
      if (!ids.length) return;
      await fetch('/api/fontes/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceIds: ids })
      });
      loadFontes();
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
      if (e.target.classList.contains('src-chk')) {
        if (e.target.checked) fState.fontesSelected.add(id);
        else fState.fontesSelected.delete(id);
        tr.classList.toggle('selected', e.target.checked);
        renderFontesTable();
        return;
      }
      if (e.target.closest('.src-toggle-status') && src) {
        try {
          const next = src.enabled === false;
          await apiJson(`/api/fontes/${encodeURIComponent(id)}`, 'PATCH', { enabled: next });
          src.enabled = next;
          renderFontesTable();
        } catch (err) {
          alert('Erro ao alterar status: ' + err.message);
        }
      } else if (e.target.closest('.src-jump-grade') && src) {
        mgr().openGradeWithSource(src.id, src.name);
      } else if (e.target.closest('.src-jump-rev') && src) {
        window.TV90_FONTES.openReviewWithSource(src.name, 'pending');
      } else if (e.target.closest('.src-jump-ign') && src) {
        window.TV90_FONTES.openReviewWithSource(src.name, 'ignored');
      } else if (e.target.closest('.src-refresh-meta') && src) {
        const btn = e.target.closest('.src-refresh-meta');
        btn.disabled = true;
        try {
          await apiJson('/api/fontes/refresh-meta', 'POST', { ids: [id] });
          await loadFontes();
        } catch (err) {
          alert('Erro ao atualizar metadados: ' + err.message);
        } finally {
          btn.disabled = false;
        }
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
          await apiJson(`/api/fontes/${encodeURIComponent(id)}`, 'DELETE');
          fState.fontesSelected.delete(id);
          await loadFontes();
        });
      }
    });

    if ($('fontesStatusPills')) {
      $('fontesStatusPills').addEventListener('click', (e) => {
        const btn = e.target.closest('.status-pill[data-status]');
        if (!btn) return;
        fState.fontesStatus = btn.dataset.status;
        fState.fontesPage = 1;
        $('fontesStatusPills').querySelectorAll('.status-pill').forEach(b => b.classList.toggle('active', b === btn));
        renderFontesTable();
      });
    }
    if ($('fontesSearchInput')) {
      $('fontesSearchInput').addEventListener('input', (e) => {
        fState.fontesSearch = e.target.value;
        fState.fontesPage = 1;
        renderFontesTable();
      });
    }
    if ($('btnFontesRegex')) {
      $('btnFontesRegex').addEventListener('click', () => {
        fState.fontesSearchRegex = !fState.fontesSearchRegex;
        $('btnFontesRegex').classList.toggle('active', fState.fontesSearchRegex);
        $('btnFontesRegex').setAttribute('aria-pressed', String(fState.fontesSearchRegex));
        fState.fontesPage = 1;
        renderFontesTable();
      });
    }
    if ($('btnRefreshAllMeta')) {
      $('btnRefreshAllMeta').addEventListener('click', async () => {
        const btn = $('btnRefreshAllMeta');
        const payload = fState.fontesSelected.size > 0 ? { ids: [...fState.fontesSelected] } : {};
        btn.disabled = true;
        try {
          await apiJson('/api/fontes/refresh-meta', 'POST', payload);
          setTimeout(() => { loadFontes().catch(() => {}); }, 2500);
        } catch (err) {
          alert('Erro ao atualizar metadados: ' + err.message);
        } finally {
          setTimeout(() => { btn.disabled = false; }, 2500);
        }
      });
    }
    if ($('chkFontesPage')) {
      $('chkFontesPage').addEventListener('change', (e) => {
        const on = e.target.checked;
        const start = (fState.fontesPage - 1) * fState.fontesPageSize;
        fState.fontesFiltered.slice(start, start + fState.fontesPageSize).forEach((s) => {
          if (on) fState.fontesSelected.add(s.id);
          else fState.fontesSelected.delete(s.id);
        });
        renderFontesTable();
      });
    }
    if ($('btnFontesClearSel')) {
      $('btnFontesClearSel').addEventListener('click', () => {
        fState.fontesSelected.clear();
        renderFontesTable();
      });
    }
    if ($('btnFontesBulkSync')) {
      $('btnFontesBulkSync').addEventListener('click', async () => {
        const ids = [...fState.fontesSelected];
        if (!ids.length) return;
        await fetch('/api/fontes/sync', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceIds: ids })
        });
        fState.fontesSelected.clear();
        loadFontes();
      });
    }
    if ($('btnFontesBulkEnable')) {
      $('btnFontesBulkEnable').addEventListener('click', async () => {
        const ids = [...fState.fontesSelected];
        if (!ids.length) return;
        try {
          await apiJson('/api/fontes/bulk', 'PATCH', { ids, enabled: true });
          fState.fontesSelected.clear();
          await loadFontes();
        } catch (err) { alert('Erro ao ativar: ' + err.message); }
      });
    }
    if ($('btnFontesBulkDisable')) {
      $('btnFontesBulkDisable').addEventListener('click', async () => {
        const ids = [...fState.fontesSelected];
        if (!ids.length) return;
        try {
          await apiJson('/api/fontes/bulk', 'PATCH', { ids, enabled: false });
          fState.fontesSelected.clear();
          await loadFontes();
        } catch (err) { alert('Erro ao desativar: ' + err.message); }
      });
    }
    if ($('btnFontesBulkDel')) {
      $('btnFontesBulkDel').addEventListener('click', () => {
        const ids = [...fState.fontesSelected];
        if (!ids.length) return;
        mgr().confirmDelete(`Excluir ${ids.length} fonte(s) selecionada(s)? Os vídeos já aprovados na grade não serão apagados.`, async () => {
          await apiJson('/api/fontes/bulk', 'DELETE', { ids });
          fState.fontesSelected.clear();
          await loadFontes();
        });
      });
    }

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
    let revSearchT = null;
    $('revSearch').addEventListener('input', (e) => {
      clearTimeout(revSearchT);
      revSearchT = setTimeout(() => {
        fState.revFilters.search = e.target.value;
        fState.revPage = 1;
        applyRevFilter();
      }, 150);
    });
    if ($('btnRevRegex')) {
      $('btnRevRegex').addEventListener('click', () => {
        fState.revFilters.searchRegex = !fState.revFilters.searchRegex;
        $('btnRevRegex').classList.toggle('active', fState.revFilters.searchRegex);
        $('btnRevRegex').setAttribute('aria-pressed', String(fState.revFilters.searchRegex));
        fState.revPage = 1;
        applyRevFilter();
      });
    }
    mgr().bindDurationPopover({
      btnId: 'btnRevDurOpen',
      popId: 'revDurPopover',
      minId: 'revDurMin',
      maxId: 'revDurMax',
      applyId: 'btnRevDurApply',
      onApply: (spec) => {
        if (!fState.revFilters.durations.some(e => e.val === spec)) {
          fState.revFilters.durations.push({ val: spec, neg: false });
          fState.revPage = 1;
          applyRevFilter();
        }
      }
    });
    const addRevPill = (filterKey, val) => {
      const v = String(val || '').trim();
      if (!v) return;
      if (!fState.revFilters[filterKey].some(e => e.val === v)) {
        fState.revFilters[filterKey].push({ val: v, neg: false });
        fState.revPage = 1;
        applyRevFilter();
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
        const set = new Set(mgr().getProgramas());
        fState.pending.concat(fState.ignored).forEach(x => { if (x.show_name) set.add(x.show_name.trim()); });
        return [...set].sort((a, b) => ptCollator.compare(a, b));
      };
      mgr().attachAutocomplete($('revProgramaFilter'), getRevProgs, (val) => {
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
          fState.revFilters[cat] = fState.revFilters[cat].filter(x => x.val !== val);
          fState.revPage = 1;
          applyRevFilter();
          return;
        }
        const pill = e.target.closest('.pill[data-cat]');
        if (pill) {
          const { cat, val } = pill.dataset;
          const item = fState.revFilters[cat].find(x => x.val === val);
          if (item) {
            item.neg = !item.neg;
            fState.revPage = 1;
            applyRevFilter();
          }
        }
      });
    }
    if ($('btnRevAlertToggle')) {
      $('btnRevAlertToggle').addEventListener('click', () => {
        fState.revFilters.alertOnly = !fState.revFilters.alertOnly;
        $('btnRevAlertToggle').classList.toggle('active', fState.revFilters.alertOnly);
        $('btnRevAlertToggle').setAttribute('aria-pressed', String(fState.revFilters.alertOnly));
        fState.revPage = 1;
        applyRevFilter();
      });
    }
    if ($('btnRevClearFilters')) {
      $('btnRevClearFilters').addEventListener('click', () => {
        fState.revFilters = {
          search: '', searchRegex: fState.revFilters.searchRegex, durations: [],
          programas: [], tipos: [], canais: [], dias: [], horarios: [], flags: [], sources: [], alertOnly: false
        };
        $('revSearch').value = '';
        mgr().setSearchErrorUI($('revSearch'), null);
        if ($('revProgramaFilter')) $('revProgramaFilter').value = '';
        if ($('btnRevAlertToggle')) {
          $('btnRevAlertToggle').classList.remove('active');
          $('btnRevAlertToggle').setAttribute('aria-pressed', 'false');
        }
        fState.revPage = 1;
        applyRevFilter();
      });
    }
    document.querySelectorAll('#revTable thead th[data-rev-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.revSort;
        if (fState.revSort.key === k) fState.revSort.dir = fState.revSort.dir === 'asc' ? 'desc' : 'asc';
        else { fState.revSort.key = k; fState.revSort.dir = 'asc'; }
        applyRevFilter();
      });
    });
    $('btnRevPrev').addEventListener('click', () => { if (fState.revPage > 1) { fState.revPage--; renderRevTable(); } });
    $('btnRevNext').addEventListener('click', () => {
      const max = Math.max(1, Math.ceil(fState.revFiltered.length / fState.revPageSize));
      if (fState.revPage < max) { fState.revPage++; renderRevTable(); }
    });
    $('revPageSizeSelect').addEventListener('change', (e) => {
      fState.revPageSize = Number(e.target.value) || 50;
      fState.revPage = 1;
      applyRevFilter();
    });
    $('btnFontesPrev').addEventListener('click', () => { if (fState.fontesPage > 1) { fState.fontesPage--; renderFontesTable(); } });
    $('btnFontesNext').addEventListener('click', () => {
      const max = Math.max(1, Math.ceil(fState.sources.length / fState.fontesPageSize));
      if (fState.fontesPage < max) { fState.fontesPage++; renderFontesTable(); }
    });
    $('fontesPageSizeSelect').addEventListener('change', (e) => {
      fState.fontesPageSize = Number(e.target.value) || 50;
      fState.fontesPage = 1;
      renderFontesTable();
    });
    $('chkRevPage').addEventListener('change', (e) => {
      const on = e.target.checked;
      if (!on && fState.revFiltered.length && fState.revFiltered.every(it => fState.revSelected.has(it.id))) {
        fState.revFiltered.forEach(it => fState.revSelected.delete(it.id));
      } else {
        const start = (fState.revPage - 1) * fState.revPageSize;
        fState.revFiltered.slice(start, start + fState.revPageSize).forEach(it => {
          if (on) fState.revSelected.add(it.id); else fState.revSelected.delete(it.id);
        });
      }
      renderRevTable();
      renderRevBulkBar();
    });
    $('btnRevSelectAllFiltered').addEventListener('click', (e) => {
      if (e.currentTarget.dataset.action === 'clear') {
        fState.revFiltered.forEach(it => fState.revSelected.delete(it.id));
      } else {
        fState.revFiltered.forEach(it => fState.revSelected.add(it.id));
      }
      renderRevTable();
      renderRevBulkBar();
    });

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
      if (!fState.revSelected.size) return;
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
        const r = await fetch('/api/review/bulk', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [...fState.revSelected], patch })
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.erro || 'Falha ao aplicar');
        $('revBulkFillStatus').textContent = `${j.updated || 0} item(ns) atualizado(s).`;
        await loadReview();
      } catch (err) {
        $('revBulkFillStatus').textContent = 'Erro: ' + err.message;
      } finally {
        renderRevBulkBar();
      }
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
      if (e.target.closest('.rev-play')) {
        if (fState.revMode === 'pending') {
          mgr().openPreview(item, {
            reviewMode: 'pending',
            initialData: readRowPayload(tr, item),
            onApprove: async (payload) => {
              await apiJson('/api/review/approve', 'POST', { items: [payload] });
              fState.revSelected.delete(id);
              await Promise.all([loadReview(), mgr().refreshCatalog()]);
            },
            onIgnore: async () => {
              await apiJson('/api/review/ignore', 'POST', { ids: [id] });
              fState.revSelected.delete(id);
              await loadReview();
            },
            onDelete: () => {
              mgr().confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
                await apiJson('/api/review/pending', 'DELETE', { ids: [id] });
                fState.revSelected.delete(id);
                await loadReview();
              });
            }
          });
        } else {
          mgr().openPreview(item);
        }
      } else if (e.target.closest('.rev-approve')) {
        try {
          await apiJson('/api/review/approve', 'POST', { items: [readRowPayload(tr, item)] });
          fState.revSelected.delete(id);
          await Promise.all([loadReview(), mgr().refreshCatalog()]);
        } catch (err) {
          alert('Erro ao aprovar: ' + err.message);
        }
      } else if (e.target.closest('.rev-ignore')) {
        try {
          await apiJson('/api/review/ignore', 'POST', { ids: [id] });
          fState.revSelected.delete(id);
          await loadReview();
        } catch (err) {
          alert('Erro ao ignorar: ' + err.message);
        }
      } else if (e.target.closest('.rev-del-direct')) {
        mgr().confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
          await apiJson('/api/review/pending', 'DELETE', { ids: [id] });
          fState.revSelected.delete(id);
          await loadReview();
        });
      } else if (e.target.closest('.rev-restore')) {
        try {
          await apiJson('/api/review/restore', 'POST', { ids: [id] });
          fState.revSelected.delete(id);
          await loadReview();
        } catch (err) {
          alert('Erro ao restaurar: ' + err.message);
        }
      } else if (e.target.closest('.rev-del-perm')) {
        mgr().confirmDelete(`Excluir "${item.title || item.id}" definitivamente dos ignorados?`, async () => {
          await apiJson('/api/review/ignored', 'DELETE', { ids: [id] });
          fState.revSelected.delete(id);
          await loadReview();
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
      try {
        await apiJson('/api/review/approve', 'POST', { items });
        fState.revSelected.clear();
        await Promise.all([loadReview(), mgr().refreshCatalog()]);
      } catch (err) {
        alert('Erro ao aprovar em lote: ' + err.message);
      }
    });

    $('btnRevBulkIgnore').addEventListener('click', async () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      try {
        await apiJson('/api/review/ignore', 'POST', { ids });
        fState.revSelected.clear();
        await loadReview();
      } catch (err) {
        alert('Erro ao ignorar em lote: ' + err.message);
      }
    });

    $('btnRevBulkDelDirect').addEventListener('click', () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      mgr().confirmDelete(`Excluir ${ids.length} vídeo(s) direto da revisão (sem enviar para Ignorados)?`, async () => {
        await apiJson('/api/review/pending', 'DELETE', { ids });
        fState.revSelected.clear();
        await loadReview();
      });
    });

    $('btnRevBulkRestore').addEventListener('click', async () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      try {
        await apiJson('/api/review/restore', 'POST', { ids });
        fState.revSelected.clear();
        await loadReview();
      } catch (err) {
        alert('Erro ao restaurar em lote: ' + err.message);
      }
    });

    $('btnRevBulkDelPerm').addEventListener('click', () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      mgr().confirmDelete(`Excluir definitivamente ${ids.length} vídeo(s) dos ignorados?`, async () => {
        await apiJson('/api/review/ignored', 'DELETE', { ids });
        fState.revSelected.clear();
        await loadReview();
      });
    });

    window.TV90_FONTES = {
      refreshAll: () => Promise.all([loadFontes(), loadReview()]),
      getSnapshot: () => ({ sources: fState.sources, pending: fState.pending, ignored: fState.ignored }),
      openNewSourcePrefilled: ({ url, name } = {}) => {
        openSourceModal(null);
        if (url && $('srcUrl')) $('srcUrl').value = url;
        if (name && $('srcName')) $('srcName').value = name;
      },
      openReviewWithSource: async (sourceName, mode = 'pending') => {
        fState.revMode = mode === 'ignored' ? 'ignored' : 'pending';
        fState.revSelected.clear();
        fState.revPage = 1;
        $('btnRevPending').className = fState.revMode === 'pending' ? 'btn btn-pri btn-sm' : 'btn btn-sec btn-sm';
        $('btnRevIgnored').className = fState.revMode === 'ignored' ? 'btn btn-pri btn-sm' : 'btn btn-sec btn-sm';
        fState.revFilters = {
          search: '', searchRegex: fState.revFilters.searchRegex, durations: [],
          programas: [], tipos: [], canais: [], dias: [], horarios: [], flags: [], sources: [], alertOnly: false
        };
        $('revSearch').value = '';
        mgr().setSearchErrorUI($('revSearch'), null);
        if ($('revProgramaFilter')) $('revProgramaFilter').value = '';
        if ($('btnRevAlertToggle')) {
          $('btnRevAlertToggle').classList.remove('active');
          $('btnRevAlertToggle').setAttribute('aria-pressed', 'false');
        }
        switchTab('revisao');
        await loadReview();
        if (sourceName) {
          fState.revFilters.sources = [{ val: sourceName, neg: false }];
          applyRevFilter();
        }
      }
    };
  });
})();
