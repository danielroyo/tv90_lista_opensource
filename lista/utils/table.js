const bannerTimers = new Map();
let justResizedAt = 0;

export function syncSelectionUI({
  tbody,
  rowKeyAttr = 'data-key',
  chkSelector = '.row-chk',
  chkAllEl,
  pageKeys,
  selectedSet,
  totalFiltered = 0,
  bannerEl = null,
  bannerTextEl = null,
  selectAllBtnEl = null,
  bannerTimerKey = '',
  syncRowsDom = false,
  onRenderBulkBar = null
}) {
  if (syncRowsDom && tbody) {
    tbody.querySelectorAll(`tr[${rowKeyAttr}]`).forEach((tr) => {
      const k = tr.getAttribute(rowKeyAttr);
      const isSel = selectedSet.has(k);
      tr.classList.toggle('selected', isSel);
      const chk = tr.querySelector(chkSelector);
      if (chk) chk.checked = isSel;
    });
  }

  let selectedOnPage = 0;
  for (const k of pageKeys) {
    if (selectedSet.has(k)) selectedOnPage++;
  }

  const allPageSelected = pageKeys.length > 0 && selectedOnPage === pageKeys.length;
  const somePageSelected = selectedOnPage > 0 && selectedOnPage < pageKeys.length;

  if (chkAllEl) {
    chkAllEl.checked = allPageSelected;
    chkAllEl.indeterminate = somePageSelected;
  }

  if (bannerEl) {
    if (bannerTimerKey && bannerTimers.has(bannerTimerKey)) {
      clearTimeout(bannerTimers.get(bannerTimerKey));
      bannerTimers.delete(bannerTimerKey);
    }
    if (allPageSelected && totalFiltered > pageKeys.length && selectedSet.size < totalFiltered) {
      if (bannerTextEl) bannerTextEl.textContent = `${pageKeys.length} nesta página ·`;
      if (selectAllBtnEl) selectAllBtnEl.textContent = `Selecionar todos os ${totalFiltered}`;
      bannerEl.hidden = false;
      if (bannerTimerKey) {
        bannerTimers.set(bannerTimerKey, setTimeout(() => {
          bannerEl.hidden = true;
        }, 8000));
      }
    } else {
      bannerEl.hidden = true;
    }
  }

  if (typeof onRenderBulkBar === 'function') {
    onRenderBulkBar();
  }
}

export function initColumnResizers() {
  const STORE_KEY = 'tv90_col_widths';
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
  } catch (e) {
    saved = {};
  }
  const persist = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch (e) {}
  };

  document.addEventListener('click', (e) => {
    if (Date.now() - justResizedAt < 150 && e.target.closest('th')) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);

  document.querySelectorAll('table[id]').forEach((table) => {
    const tableId = table.id;
    const theadRow = table.querySelector('thead tr');
    if (!theadRow) return;
    const ths = [...theadRow.children].filter(el => el.tagName === 'TH');
    if (!ths.length) return;

    const savedW = saved[tableId];
    const syncTableWidth = () => {
      if (!table.classList.contains('has-custom-widths')) return;
      const sum = ths.reduce((acc, h) => acc + (parseFloat(h.style.width) || h.getBoundingClientRect().width), 0);
      if (sum > 0) table.style.width = `${Math.round(sum)}px`;
    };

    if (Array.isArray(savedW) && savedW.length === ths.length) {
      ths.forEach((th, idx) => {
        if (savedW[idx] > 0) th.style.width = `${savedW[idx]}px`;
      });
      table.classList.add('has-custom-widths');
      syncTableWidth();
    }

    ths.forEach((th, idx) => {
      if (idx === ths.length - 1) return;
      const handle = document.createElement('div');
      handle.className = 'col-resizer';
      handle.title = 'Arraste para redimensionar (duplo clique reseta)';
      th.appendChild(handle);

      handle.addEventListener('click', (e) => e.stopPropagation());
      handle.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        e.preventDefault();
        delete saved[tableId];
        persist();
        table.classList.remove('has-custom-widths');
        table.style.width = '';
        ths.forEach((h) => { h.style.width = ''; });
      });

      handle.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const minW = idx === 0 ? 34 : 52;
        if (!table.classList.contains('has-custom-widths')) {
          const curWidths = ths.map(h => Math.max(minW, Math.round(h.getBoundingClientRect().width)));
          ths.forEach((h, i) => { h.style.width = `${curWidths[i]}px`; });
          table.classList.add('has-custom-widths');
          syncTableWidth();
        }
        const startX = e.clientX;
        const startW = th.getBoundingClientRect().width;
        handle.classList.add('resizing');
        document.body.style.cursor = 'col-resize';

        const onMove = (mv) => {
          const w = Math.max(minW, Math.round(startW + (mv.clientX - startX)));
          th.style.width = `${w}px`;
          syncTableWidth();
        };
        const onUp = () => {
          handle.classList.remove('resizing');
          document.body.style.cursor = '';
          justResizedAt = Date.now();
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          saved[tableId] = ths.map(h => Math.round(h.getBoundingClientRect().width));
          persist();
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    });
  });
}
