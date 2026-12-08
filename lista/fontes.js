'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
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
    fontesPage: 1,
    fontesPageSize: 100,
    fontesSort: { key: '', dir: 'asc' },
    syncPoll: null,
  };

  function mgr() { return window.TV90_MGR; }

  function switchTab(tab) {
    fState.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $('tabGrade').hidden = tab !== 'grade';
    $('tabFontes').hidden = tab !== 'fontes';
    $('tabRevisao').hidden = tab !== 'revisao';
    if (tab === 'grade' && mgr() && mgr().renderBulkBar) mgr().renderBulkBar();
    else $('bulkBar').hidden = true;
    if (tab !== 'revisao') $('revBulkBar').hidden = true;
    else renderRevBulkBar();
    if (tab === 'fontes') loadFontes();
    if (tab === 'revisao') loadReview();
  }

  async function loadFontes() {
    const r = await fetch('/api/fontes', { cache: 'no-store' });
    const j = await r.json();
    fState.sources = j.sources || [];
    fState.autoSync = j.autoSync || { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', lastRun: null };
    fState.globalRules = Array.isArray(j.globalRules) ? j.globalRules : [];
    fState.lastSyncLog = j.lastSyncLog || null;
    fState.syncStatus = j.syncStatus || { running: false };
    $('tabBadgeFontes').textContent = fState.sources.length;

    $('chkAutoSync').checked = !!fState.autoSync.enabled;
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

  function renderFontesTable() {
    const { esc, canalClass, horarioClass, diaClass } = mgr();
    const tbody = $('fontesBody');
    const list = [...fState.sources];
    if (fState.fontesSort.key) {
      const { key, dir } = fState.fontesSort;
      const mult = dir === 'asc' ? 1 : -1;
      list.sort((a, b) => {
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
        return String(a[key] || '').localeCompare(String(b[key] || ''), 'pt-BR') * mult;
      });
    }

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
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Nenhuma fonte cadastrada.</td></tr>';
      return;
    }
    tbody.innerHTML = pageSources.map((s) => {
      const hrs = (s.horarios || []).map(h => `<span class="badge ${horarioClass(h)}">${esc(h)}</span>`).join('');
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
      const limTxt = s.syncedOnce
        ? `Próx: ${fmtLimitLabel(nextLim)}`
        : `1ª: ${fmtLimitLabel(s.firstLimit ?? 100)} · Próx: ${fmtLimitLabel(nextLim)}`;
      const limSub = s.syncedOnce ? `<div class="title-sub">1ª: ${fmtLimitLabel(s.firstLimit ?? 100)}</div>` : '';

      const lastTxt = s.lastSync ? `${new Date(s.lastSync).toLocaleDateString('pt-BR')} (+${s.lastAdded || 0})` : 'Nunca';
      const lastExtra = s.lastError
        ? `<div class="title-sub" style="color:var(--red)" title="${esc(s.lastError)}">Erro no último sync</div>`
        : (s.lastSkippedDur ? `<div class="title-sub">${s.lastSkippedDur} curto(s) filtrados</div>` : '');

      return `<tr data-id="${esc(s.id)}">
        <td class="col-check"><input type="checkbox" class="src-enable" ${s.enabled !== false ? 'checked' : ''}></td>
        <td class="title-cell">
          <div>${esc(s.name)}</div>
          <div class="title-sub"><a class="yt-chan-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a></div>
        </td>
        <td>
          ${padParts}
          ${s.show_name ? `<div class="title-sub">Programa: ${esc(s.show_name)}</div>` : ''}
        </td>
        <td><div>${esc(limTxt)}</div>${limSub}</td>
        <td><div>${esc(lastTxt)}</div>${lastExtra}</td>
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
    const j = await r.json();
    fState.pending = j.pending || [];
    fState.ignored = j.ignored || [];
    $('tabBadgeRevisao').textContent = fState.pending.length;
    $('btnRevPending').textContent = `Pendentes (${fState.pending.length})`;
    $('btnRevIgnored').textContent = `Ignorados (${fState.ignored.length})`;

    const srcNames = [...new Set([...fState.pending, ...fState.ignored].map(x => x.sourceName || '').filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const curSrc = $('revSourceFilter').value;
    $('revSourceFilter').innerHTML = '<option value="">Todas fontes</option>'
      + srcNames.map(s => `<option value="${mgr().esc(s)}">${mgr().esc(s)}</option>`).join('');
    $('revSourceFilter').value = curSrc;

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
    const src = $('revSourceFilter').value;
    const dur = $('revDurFilter').value;
    const ch = $('revCanalFilter').value;
    fState.revFiltered = list.filter((it) => {
      if (src && (it.sourceName || '') !== src) return false;
      if (ch && it.canal !== ch) return false;
      if (dur) {
        const sec = Number(it.duration) || 0;
        if (dur === 'short' && !(sec > 0 && sec < 180)) return false;
        if (dur === 'medium' && !(sec >= 180 && sec <= 1200)) return false;
        if (dur === 'long' && !(sec > 1200)) return false;
        if (dur === 'none' && sec > 0) return false;
      }
      if (q) {
        const hay = `${it.title} ${it.channel} ${it.sourceName} ${it.id} ${it.show_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (fState.revSort.key) {
      const { key, dir } = fState.revSort;
      const mult = dir === 'asc' ? 1 : -1;
      fState.revFiltered.sort((a, b) => {
        if (key === 'duration') return ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * mult;
        const va = String(key === 'source' ? (a.sourceName || a.channel || '') : (a[key] || ''));
        const vb = String(key === 'source' ? (b.sourceName || b.channel || '') : (b[key] || ''));
        return va.localeCompare(vb, 'pt-BR') * mult;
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
      tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Nenhum item nesta lista.</td></tr>';
      $('chkRevPage').checked = false;
      return;
    }

    const chOpts = getChannels().map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('');
    const diaOpts = ['TODOS', 'SEMANA', 'SEG_A_SAB', 'SAB|DOM', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
      .map(d => `<option value="${d}">${d}</option>`).join('');

    tbody.innerHTML = pageItems.map((it) => {
      const chk = fState.revSelected.has(it.id);
      const hrs = new Set(it.horarios || ['MANHA', 'TARDE', 'NOITE']);
      const ytUrl = ytChannelUrl(it.channel, it.channel_id);
      const ytLinkHtml = it.channel
        ? `<a class="yt-chan-link" href="${esc(ytUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir canal no YouTube">${esc(it.channel)}</a>`
        : '—';
      const actions = fState.revMode === 'pending'
        ? `<button type="button" class="btn-icon rev-play" title="Preview">▶</button>
           <button type="button" class="btn-icon rev-approve" title="Aprovar na grade">✓</button>
           <button type="button" class="btn-icon rev-ignore" title="Ignorar">✕</button>
           <button type="button" class="btn-icon del rev-del-direct" title="Excluir da revisão (sem ignorar)">🗑</button>`
        : `<button type="button" class="btn-icon rev-play" title="Preview">▶</button>
           <button type="button" class="btn-icon rev-restore" title="Restaurar pra Revisão">↩</button>
           <button type="button" class="btn-icon del rev-del-perm" title="Excluir definitivamente">🗑</button>`;
      return `<tr class="${chk ? 'selected' : ''}" data-id="${esc(it.id)}">
        <td class="col-check"><input type="checkbox" class="rev-chk" ${chk ? 'checked' : ''}></td>
        <td class="title-cell">
          <div><button type="button" class="title-link rev-play" title="Assistir preview">${esc(it.title || it.id)}</button></div>
          <div class="title-sub">${esc(it.id)}</div>
        </td>
        <td>
          <div>${esc(it.sourceName || '—')}</div>
          <div class="title-sub">${ytLinkHtml}</div>
        </td>
        <td>${esc(it.duration_string || '—')}</td>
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
    $('chkRevPage').checked = pageItems.length > 0 && pageItems.every(it => fState.revSelected.has(it.id));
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

    // Config auto-sync (dias da semana + horário exato)
    const saveAutoSync = () => {
      const days = [...$('syncDaysPills').querySelectorAll('.day-pill.active')].map(b => Number(b.dataset.day));
      return fetch('/api/fontes/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: $('chkAutoSync').checked,
          days,
          time: $('inpSyncTime').value || '03:00'
        })
      });
    };
    $('chkAutoSync').addEventListener('change', saveAutoSync);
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
      await fetch('/api/fontes/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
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
    $('revSourceFilter').addEventListener('change', () => { fState.revPage = 1; applyRevFilter(); });
    $('revDurFilter').addEventListener('change', () => { fState.revPage = 1; applyRevFilter(); });
    $('revCanalFilter').addEventListener('change', () => { fState.revPage = 1; applyRevFilter(); });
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
      if (e.target.closest('.rev-play')) {
        if (fState.revMode === 'pending') {
          mgr().openPreview(item, {
            reviewMode: 'pending',
            initialData: readRowPayload(tr, item),
            onApprove: async (payload) => {
              await fetch('/api/review/approve', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: [payload] })
              });
              fState.revSelected.delete(id);
              await Promise.all([loadReview(), mgr().refreshCatalog()]);
            },
            onIgnore: async () => {
              await fetch('/api/review/ignore', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: [id] })
              });
              fState.revSelected.delete(id);
              loadReview();
            },
            onDelete: () => {
              mgr().confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
                await fetch('/api/review/pending', {
                  method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ids: [id] })
                });
                fState.revSelected.delete(id);
                loadReview();
              });
            }
          });
        } else {
          mgr().openPreview(item);
        }
      } else if (e.target.closest('.rev-approve')) {
        await fetch('/api/review/approve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [readRowPayload(tr, item)] })
        });
        fState.revSelected.delete(id);
        await Promise.all([loadReview(), mgr().refreshCatalog()]);
      } else if (e.target.closest('.rev-ignore')) {
        await fetch('/api/review/ignore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [id] })
        });
        fState.revSelected.delete(id);
        loadReview();
      } else if (e.target.closest('.rev-del-direct')) {
        mgr().confirmDelete(`Excluir "${item.title || item.id}" direto da fila de revisão (sem enviar para Ignorados)?`, async () => {
          await fetch('/api/review/pending', {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: [id] })
          });
          fState.revSelected.delete(id);
          loadReview();
        });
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

    $('btnRevBulkDelDirect').addEventListener('click', () => {
      const ids = [...fState.revSelected];
      if (!ids.length) return;
      mgr().confirmDelete(`Excluir ${ids.length} vídeo(s) direto da revisão (sem enviar para Ignorados)?`, async () => {
        await fetch('/api/review/pending', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids })
        });
        fState.revSelected.clear();
        loadReview();
      });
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
      refreshAll: () => Promise.all([loadFontes(), loadReview()]),
      getSnapshot: () => ({ sources: fState.sources, pending: fState.pending, ignored: fState.ignored })
    };
  });
})();
