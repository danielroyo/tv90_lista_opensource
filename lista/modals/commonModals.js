import { apiDelete, apiPatch } from '../core/api.js';
import { findCatalogProgram, getAllProgramNames, getItemByKey, state } from '../core/state.js';
import { $, attachAutocomplete, esc, hideAc } from '../utils/dom.js';

let customConfirmFn = null;
let customSecondaryFn = null;

function resetSecondaryDeleteBtn() {
  customSecondaryFn = null;
  const secBtn = $('btnSecondaryDelete');
  if (secBtn) {
    secBtn.hidden = true;
    secBtn.textContent = '';
    secBtn.className = 'btn btn-pri';
  }
}

export function openModal(id) {
  const el = $(id);
  if (el) el.hidden = false;
}

export function closeModal(id) {
  hideAc();
  const el = $(id);
  if (el) el.hidden = true;
  if (id === 'previewModal') {
    if ($('previewIframe')) $('previewIframe').src = '';
    state.previewRevHandlers = null;
  }
  if (id === 'deleteModal') {
    customConfirmFn = null;
    resetSecondaryDeleteBtn();
  }
}

export function openPreview(item, opts = null) {
  $('previewTitle').textContent = item.title || item.id;
  $('previewMeta').textContent = `${item.canal || 'Revisão'} · ${item.channel || 'YouTube'} · ID: ${item.id}`;
  $('previewIframe').src = `https://www.youtube.com/embed/${encodeURIComponent(item.id)}?autoplay=1`;
  $('previewYtLink').href = `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;

  const revPanel = $('previewRevPanel');
  const revActions = $('previewRevActions');
  if (opts && opts.reviewMode === 'pending') {
    const d = opts.initialData || item;
    const targetCanal = d.canal || 'SBT';
    const hasCanal = state.channels.some(c => c.canal === targetCanal);
    const chOpts = state.channels.map(c => `<option value="${esc(c.canal)}">${esc(c.canal)}</option>`).join('')
      + (!hasCanal ? `<option value="${esc(targetCanal)}">${esc(targetCanal)}</option>` : '');
    $('prevRevCanal').innerHTML = chOpts;
    $('prevRevShow').value = d.show_name || '';
    if ($('prevRevTipo')) $('prevRevTipo').value = d.tipo || '';
    $('prevRevCanal').value = targetCanal;
    $('prevRevDia').value = d.dia || 'TODOS';
    attachAutocomplete($('prevRevShow'), () => state.programas, (val) => { $('prevRevShow').value = val; });
    const hrs = new Set(d.horarios || ['MANHA', 'TARDE', 'NOITE']);
    $('prevRevHorarios').querySelectorAll('input').forEach((inp) => { inp.checked = hrs.has(inp.value); });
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

export function openEditModal(keys) {
  state.editKeys = keys;
  const selItems = keys.map(k => getItemByKey(k)).filter(Boolean);
  if (!selItems.length) return;
  const isMulti = selItems.length > 1;

  $('editModalTitle').textContent = isMulti ? `Alterar ${selItems.length} vídeos em lote` : 'Editar vídeo';
  $('editModalSub').hidden = !isMulti;
  const catalogHint = $('editCatalogHint');
  if (catalogHint) {
    catalogHint.hidden = true;
    catalogHint.innerHTML = '';
  }
  const videoNameEl = $('editVideoName');
  if (videoNameEl) {
    if (!isMulti) {
      videoNameEl.textContent = selItems[0].title || selItems[0].id;
      videoNameEl.title = `ID: ${selItems[0].id}`;
      videoNameEl.hidden = false;
    } else {
      videoNameEl.textContent = '';
      videoNameEl.hidden = true;
    }
  }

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

  const tipos = uniqueVals(x => x.effectiveTipo || '');
  const keepTipoOpt = $('editTipo').querySelector('option[value="__keep__"]');
  if (keepTipoOpt) keepTipoOpt.hidden = !isMulti;
  if (tipos.length === 1) {
    $('editTipo').value = tipos[0];
    $('editTipo').classList.remove('is-keep');
  } else {
    $('editTipo').value = '__keep__';
    $('editTipo').classList.add('is-keep');
  }
  $('editTipoApplyShow').checked = false;

  const setPillState = (el, countTrue) => {
    el.dataset.multi = isMulti ? '1' : '0';
    if (countTrue === selItems.length) el.dataset.state = 'yes';
    else if (countTrue === 0) el.dataset.state = 'no';
    else el.dataset.state = 'keep';
  };
  setPillState($('editKids'), selItems.filter(x => !!x.kids).length);
  setPillState($('editMusica'), selItems.filter(x => !!x.musica).length);

  $('editHorarios').querySelectorAll('.edit-pill').forEach((btn) => {
    const cnt = selItems.filter(x => (x.horarios || []).includes(btn.dataset.hr)).length;
    setPillState(btn, cnt);
  });

  openModal('editModal');
}

export function openConfirmDialog({
  title,
  message,
  confirmText = 'Confirmar',
  confirmClass = 'btn-pri',
  onConfirm,
  secondaryText = '',
  secondaryClass = 'btn-pri',
  onSecondary = null
}) {
  resetSecondaryDeleteBtn();
  const h3 = document.querySelector('#deleteModal .modal-head h3');
  if (h3) h3.textContent = title || 'Confirmar';
  $('deleteMessage').textContent = message || '';
  const btn = $('btnConfirmDelete');
  btn.textContent = confirmText;
  btn.className = `btn ${confirmClass}`;
  customConfirmFn = onConfirm;
  if (secondaryText && typeof onSecondary === 'function') {
    const secBtn = $('btnSecondaryDelete');
    if (secBtn) {
      secBtn.textContent = secondaryText;
      secBtn.className = `btn ${secondaryClass}`;
      secBtn.hidden = false;
      customSecondaryFn = onSecondary;
    }
  }
  openModal('deleteModal');
}

export function confirmDelete(message, onConfirm) {
  openConfirmDialog({
    title: 'Confirmar exclusão',
    message,
    confirmText: 'Excluir definitivamente',
    confirmClass: 'btn-danger',
    onConfirm
  });
}

export function openDeleteModal(keys) {
  customConfirmFn = null;
  resetSecondaryDeleteBtn();
  state.deleteKeys = keys;
  const h3 = document.querySelector('#deleteModal .modal-head h3');
  if (h3) h3.textContent = 'Confirmar exclusão';
  const btn = $('btnConfirmDelete');
  btn.textContent = 'Excluir definitivamente';
  btn.className = 'btn btn-danger';
  if (keys.length === 1) {
    const item = getItemByKey(keys[0]);
    $('deleteMessage').textContent = `Tem certeza que deseja excluir "${item ? (item.title || item.id) : keys[0]}" da lista?`;
  } else {
    $('deleteMessage').textContent = `Tem certeza que deseja excluir definitivamente os ${keys.length} vídeos selecionados?`;
  }
  openModal('deleteModal');
}

function readPreviewRevPayload(baseItem) {
  const hrs = [...$('prevRevHorarios').querySelectorAll('input:checked')].map(i => i.value);
  return {
    ...baseItem,
    canal: $('prevRevCanal').value,
    dia: $('prevRevDia').value,
    show_name: $('prevRevShow').value.trim(),
    tipo: $('prevRevTipo') ? $('prevRevTipo').value : (baseItem.tipo || ''),
    horarios: hrs.length ? hrs : ['MANHA', 'TARDE', 'NOITE'],
    kids: $('prevRevKids').checked,
    musica: $('prevRevMusica').checked
  };
}

export function initCommonModals({ onRefreshCatalog, onPollDeadCheck }) {
  function updateEditCatalogHint() {
    const box = $('editCatalogHint');
    if (!box) return;
    const showName = $('editShow').value.trim();
    const canal = $('editCanal') ? $('editCanal').value : '';
    const match = findCatalogProgram(showName, canal);
    if (!match) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    const hrsTxt = (match.horarios && match.horarios.length) ? match.horarios.join(', ') : '—';
    const meta = [match.emissora, match.tipo || 'sem tipo', match.dia, hrsTxt, match.kids ? 'Kids' : ''].filter(Boolean).join(' · ');
    box.hidden = false;
    box.innerHTML = `<span>Catálogo: <strong>${esc(meta)}</strong></span>` +
      `<button type="button" class="btn btn-sec btn-xs btn-apply-catalog">Aplicar padrão</button>`;
    const btn = box.querySelector('.btn-apply-catalog');
    if (btn) {
      btn.onclick = () => {
        if ($('editCanal') && match.emissora) {
          $('editCanal').value = match.emissora;
          $('editCanal').classList.remove('is-keep');
        }
        if ($('editDia') && match.dia && match.dia !== 'UNKNOWN') {
          $('editDia').value = match.dia;
          $('editDia').classList.remove('is-keep');
        }
        if ($('editTipo') && match.tipo) {
          $('editTipo').value = match.tipo;
          $('editTipo').classList.remove('is-keep');
        }
        if (match.horarios && match.horarios.length) {
          const hset = new Set(match.horarios);
          document.querySelectorAll('#editHorarios .edit-pill[data-hr]').forEach(p => {
            p.dataset.state = hset.has(p.dataset.hr) ? 'yes' : 'no';
          });
        }
        const kidsPill = $('editKids');
        if (kidsPill) kidsPill.dataset.state = match.kids ? 'yes' : 'no';
        const musicaPill = $('editMusica');
        if (musicaPill) musicaPill.dataset.state = match.musica ? 'yes' : 'no';
        box.hidden = true;
      };
    }
  }

  attachAutocomplete($('editShow'), () => getAllProgramNames(), (val) => {
    $('editShow').value = val;
    $('editShow').dataset.touched = '1';
    $('editShow').classList.remove('is-keep');
    updateEditCatalogHint();
  });

  $('editCanal').addEventListener('change', (e) => {
    e.target.classList.toggle('is-keep', !e.target.value);
    updateEditCatalogHint();
  });
  $('editDia').addEventListener('change', (e) => e.target.classList.toggle('is-keep', !e.target.value));
  $('editShow').addEventListener('input', (e) => {
    e.target.dataset.touched = '1';
    e.target.classList.remove('is-keep');
    updateEditCatalogHint();
  });

  $('editForm').addEventListener('click', (e) => {
    const pill = e.target.closest('.edit-pill');
    if (!pill) return;
    const isMulti = pill.dataset.multi === '1';
    const cur = pill.dataset.state || 'no';
    if (isMulti) {
      pill.dataset.state = cur === 'keep' ? 'yes' : (cur === 'yes' ? 'no' : 'keep');
    } else {
      pill.dataset.state = cur === 'yes' ? 'no' : 'yes';
    }
  });

  $('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = {};
    if ($('editCanal').value) patch.canal = $('editCanal').value;
    if ($('editDia').value) patch.dia = $('editDia').value;
    if (state.editKeys.length === 1 || $('editShow').dataset.touched === '1') {
      patch.show_name = $('editShow').value.trim();
    }
    const tipoVal = $('editTipo').value;
    if (tipoVal !== '__keep__') {
      patch.tipo = tipoVal;
    }
    const applyShowTipo = $('editTipoApplyShow').checked && tipoVal !== '__keep__';
    const kidsState = $('editKids').dataset.state;
    const musicaState = $('editMusica').dataset.state;
    if (kidsState !== 'keep') patch.kids = kidsState === 'yes';
    if (musicaState !== 'keep') patch.musica = musicaState === 'yes';

    const hrPills = [...$('editHorarios').querySelectorAll('.edit-pill')];
    const hasKeep = hrPills.some(p => p.dataset.state === 'keep');
    if (hasKeep) {
      const add = hrPills.filter(p => p.dataset.state === 'yes').map(p => p.dataset.hr);
      const remove = hrPills.filter(p => p.dataset.state === 'no').map(p => p.dataset.hr);
      if (add.length || remove.length) patch.horariosDelta = { add, remove };
    } else {
      const hs = hrPills.filter(p => p.dataset.state === 'yes').map(p => p.dataset.hr);
      if (hs.length) patch.horarios = hs;
    }

    if (!Object.keys(patch).length && !applyShowTipo) return closeModal('editModal');
    const btn = $('btnSaveEdit');
    btn.disabled = true;
    try {
      if (Object.keys(patch).length) {
        await apiPatch('/api/lista/bulk', { keys: state.editKeys, patch });
      }
      if (applyShowTipo) {
        const showNames = patch.show_name !== undefined
          ? (patch.show_name ? [patch.show_name] : [])
          : [...new Set(state.editKeys.map(k => (getItemByKey(k) || {}).show_name || '').map(s => s.trim()).filter(Boolean))];
        if (showNames.length) {
          const map = {};
          showNames.forEach((sn) => { map[sn] = tipoVal; });
          await apiPatch('/api/lista/show-types', { map });
        }
      }
      state.selected.clear();
      closeModal('editModal');
      await onRefreshCatalog();
    } catch (err) {
      alert('Erro ao salvar: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('btnSecondaryDelete').addEventListener('click', async () => {
    if (typeof customSecondaryFn !== 'function') return;
    const secBtn = $('btnSecondaryDelete');
    const mainBtn = $('btnConfirmDelete');
    secBtn.disabled = true;
    mainBtn.disabled = true;
    try {
      await customSecondaryFn();
      resetSecondaryDeleteBtn();
      customConfirmFn = null;
      closeModal('deleteModal');
    } catch (err) {
      alert('Erro: ' + err.message);
    } finally {
      secBtn.disabled = false;
      mainBtn.disabled = false;
    }
  });

  $('btnConfirmDelete').addEventListener('click', async () => {
    const btn = $('btnConfirmDelete');
    const secBtn = $('btnSecondaryDelete');
    btn.disabled = true;
    if (secBtn) secBtn.disabled = true;
    try {
      if (typeof customConfirmFn === 'function') {
        await customConfirmFn();
        customConfirmFn = null;
        resetSecondaryDeleteBtn();
        closeModal('deleteModal');
      } else {
        await apiDelete('/api/lista/bulk', { keys: state.deleteKeys });
        state.deleteKeys.forEach(k => state.selected.delete(k));
        closeModal('deleteModal');
        await onRefreshCatalog();
        if (typeof onPollDeadCheck === 'function') await onPollDeadCheck();
      }
    } catch (err) {
      alert('Erro ao excluir: ' + err.message);
    } finally {
      btn.disabled = false;
      if (secBtn) secBtn.disabled = false;
    }
  });

  $('btnPrevRevApprove').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onApprove) return;
    try {
      await h.onApprove(readPreviewRevPayload(h.initialData || {}));
      closeModal('previewModal');
    } catch (err) {
      alert('Erro na revisão: ' + err.message);
    }
  });

  $('btnPrevRevIgnore').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onIgnore) return;
    try {
      await h.onIgnore();
      closeModal('previewModal');
    } catch (err) {
      alert('Erro na revisão: ' + err.message);
    }
  });

  $('btnPrevRevDel').addEventListener('click', async () => {
    const h = state.previewRevHandlers;
    if (!h || !h.onDelete) return;
    closeModal('previewModal');
    await h.onDelete();
  });

  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });
}
