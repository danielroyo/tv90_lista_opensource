import { apiGet, apiPost } from '../core/api.js';
import { emit, state } from '../core/state.js';
import {
  $,
  attachAutocomplete,
  DIA_OPTIONS,
  esc,
  parseDurationInput,
  videoDupKeyClient
} from '../utils/dom.js';
import { closeModal, openModal, openPreview } from './commonModals.js';

function parseDurationSec(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)) || 0;
  const parts = s.split(':').map(Number);
  if (parts.some(n => isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function mapSortOfProgramToTipo(raw) {
  const t = String(raw || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!t) return '';
  if (t.includes('DESENHO') || t.includes('ANIMACAO')) return 'desenho';
  if (t.includes('SERIE') || t.includes('SITCOM')) return 'serie';
  if (t.includes('FILME') || t.includes('CINEMA')) return 'filme';
  if (t.includes('NOVELA')) return 'novela';
  if (t.includes('JORNAL') || t.includes('NOTICIA') || t.includes('TELEJORNAL')) return 'jornal';
  if (t.includes('AUDITORIO') || t.includes('VARIEDADE') || t.includes('TALK') || t.includes('ENTREVISTA') || t.includes('HUMOR') || t.includes('GAME')) return 'variedades';
  if (t.includes('MUSIC') || t.includes('CLIPE') || t.includes('SHOW')) return 'musical';
  if (t.includes('ESPORT') || t.includes('FUTEBOL')) return 'esporte';
  if (t.includes('COMERCIAL') || t.includes('PROPAGANDA') || t.includes('INTERVALO')) return 'comercial';
  if (t.includes('VINHETA') || t.includes('CHAMADA')) return 'vinheta';
  return '';
}

function parseTsvToChannels(content) {
  const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new Error('TSV sem linhas de dados');
  const header = lines[0].split('\t').map(h => h.trim());
  const idxOf = (name) => header.indexOf(name);
  if (idxOf('id') < 0) throw new Error('Coluna "id" não encontrada no TSV');
  const chMap = new Map();
  const legacy = {
    'TV Globo': 'GLOBO',
    'TV Cultura': 'CULTURA',
    'TV Record': 'RECORD',
    'TV Manchete': 'MANCHETE',
    'TV Bandeirantes': 'BAND'
  };
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t');
    const get = (colName) => {
      const idx = idxOf(colName);
      return idx >= 0 && idx < cols.length ? cols[idx].trim() : '';
    };
    const vid = get('id');
    if (!vid) continue;
    const rawCh = get('tv90_channel');
    const chParts = rawCh ? rawCh.split('|') : [];
    const rawName = (chParts[0] || '').trim();
    const canal = legacy[rawName] || rawName || 'UNKNOWN';
    const numRaw = chParts.length > 1 ? chParts[1].trim() : get('tv90_channel_number');
    const numero = numRaw !== '' && !isNaN(Number(numRaw)) ? Number(numRaw) : null;
    let hrs = ['MANHA', 'TARDE', 'NOITE'];
    const hrsRaw = get('horarios') || get('schedule');
    if (hrsRaw) {
      try {
        const arr = JSON.parse(hrsRaw);
        if (Array.isArray(arr) && arr.length) hrs = arr.map(s => String(s).trim().toUpperCase()).filter(Boolean);
      } catch (e) {
        const tokens = hrsRaw.split(/[,|;\s]+/).map(s => s.trim().toUpperCase()).filter(s => ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'].includes(s));
        if (tokens.length) hrs = [...new Set(tokens)];
      }
    }
    const durRaw = get('duration');
    const dur = parseDurationSec(durRaw);
    const durStr = get('duration_string') || (durRaw && durRaw.includes(':') ? durRaw : (dur > 0 ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : ''));
    const rawUd = get('upload_date');
    let ud = rawUd;
    let udIso = get('upload_date_iso');
    if (!udIso && /^\d{4}-\d{2}-\d{2}$/.test(rawUd)) {
      udIso = rawUd;
      ud = rawUd.replace(/-/g, '');
    }
    const tipo = get('tipo').toLowerCase() || mapSortOfProgramToTipo(get('sort_of_program'));
    const vObj = {
      id: vid,
      title: get('title') || vid,
      duration: dur,
      duration_string: durStr,
      upload_date: ud,
      upload_date_iso: udIso,
      channel: get('channel') || get('channel_name'),
      channel_id: get('channel_id'),
      url: get('url') || `https://www.youtube.com/watch?v=${vid}`,
      dia: get('dia') || get('day') || 'TODOS',
      horarios: hrs,
      kids: get('kids').toLowerCase() === 'true',
      musica: get('musica').toLowerCase() === 'true',
      playlist: get('playlist') || 'no',
      show_name: get('show_name'),
      tv90_channel: canal,
      tv90_channel_number: numero
    };
    if (tipo) vObj.tipo = tipo;
    if (!chMap.has(canal)) chMap.set(canal, { canal, numero, videos: [] });
    chMap.get(canal).videos.push(vObj);
  }
  return [...chMap.values()];
}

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
  const diaOpts = DIA_OPTIONS.map(d => `<option value="${d}">${d}</option>`).join('');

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
           <button type="button" class="btn-icon imp-play" title="Assistir preview">▶</button>
           <span>${esc(e.id)}</span>
           <input type="text" class="imp-row-dur" value="${esc(e.duration_string || '')}" placeholder="mm:ss" title="Duração (mm:ss)">
           <input type="text" class="imp-row-channel" value="${esc(e.channel || '')}" placeholder="Canal YT">
           ${dupBadge} ${manualBadge}
         </div>`
      : `<div><button type="button" class="title-link imp-play" title="Assistir preview">${esc(e.title)}</button> ${manualBadge}</div>
         <div class="title-sub">${esc(e.id)} · ${esc(e.duration_string || '—')} · ${esc(e.channel || 'YouTube')} ${dupBadge}</div>`;
    return `<tr data-idx="${idx}">
      <td class="col-check"><input type="checkbox" class="imp-row-chk" ${isDup ? '' : 'checked'}></td>
      <td>${titleCell}</td>
      <td><select class="imp-row-canal">${chOpts}</select></td>
      <td><select class="imp-row-dia">${diaOpts}</select></td>
      <td><input type="text" class="imp-row-show imp-show-input" autocomplete="off" value="${esc(defShow)}" placeholder="Programa"></td>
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
          <label><input type="checkbox" class="imp-row-mus" ${defMusica ? 'checked' : ''}>Música</label>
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

export function initImportModals({ onRefreshCatalog }) {
  attachAutocomplete($('impDefShow'), () => state.programas, (val) => {
    $('impDefShow').value = val;
  });

  // ---- Modal Importar Arquivo (JSON/TSV/Backup)
  let impAnalysis = null;

  const getImportDest = () => {
    const el = document.querySelector('input[name="importDest"]:checked');
    return el ? el.value : 'review';
  };

  function updateFileImportControls() {
    const btn = $('btnConfirmFileImport');
    if (!impAnalysis) {
      btn.textContent = 'Importar';
      return;
    }
    const { kind, entries, selectedEmissoras } = impAnalysis;
    if (kind === 'lista' || kind === 'tsv') {
      const dest = getImportDest();
      $('impDestRow').hidden = false;
      $('impReviewSourceWrap').hidden = dest !== 'review';
      $('globalImportModeRow').hidden = dest !== 'grade';
      const includeOther = $('impIncludeOtherSchedule').checked;
      const newCount = entries.filter(e => e.block === 'lista' && !e.isDup && selectedEmissoras.has(e.canal)).length;
      const otherCount = entries.filter(e => e.block === 'lista' && e.isOtherSched && selectedEmissoras.has(e.canal)).length;
      const allCount = entries.filter(e => e.block === 'lista' && selectedEmissoras.has(e.canal)).length;
      if (dest === 'review') {
        const sendCount = newCount + (includeOther ? otherCount : 0);
        btn.textContent = `Enviar ${sendCount} para Revisão`;
      } else {
        const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
        btn.textContent = mode === 'merge' ? `Importar ${newCount} novos na Grade` : `Importar ${allCount} itens na Grade`;
      }
    } else if (kind === 'fontes') {
      $('impDestRow').hidden = true;
      $('globalImportModeRow').hidden = false;
      btn.textContent = 'Importar Fontes';
    } else {
      $('impDestRow').hidden = true;
      $('globalImportModeRow').hidden = true;
      btn.textContent = 'Restaurar Backup';
    }
  }

  function resetFileImportUI() {
    impAnalysis = null;
    $('importFileInput').value = '';
    $('fileImportStatus').hidden = true;
    $('fileDetectInfo').hidden = true;
    $('impDestRow').hidden = true;
    $('impReviewSourceName').value = '';
    $('impIncludeOtherSchedule').checked = false;
    $('impIncludeOtherWrap').hidden = true;
    $('backupPartsBox').hidden = true;
    $('globalImportModeRow').hidden = true;
    $('impEmissorasBox').hidden = true;
    const revRadio = document.querySelector('input[name="importDest"][value="review"]');
    if (revRadio) revRadio.checked = true;
    const mergeRadio = document.querySelector('input[name="importMode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    $('btnCancelFileImport').textContent = 'Cancelar';
    $('btnConfirmFileImport').disabled = false;
    $('btnConfirmFileImport').textContent = 'Importar';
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
    const destRow = $('impDestRow');
    const emBox = $('impEmissorasBox');
    $('fileImportStatus').hidden = true;
    $('btnCancelFileImport').textContent = 'Cancelar';
    det.hidden = true;
    partsBox.hidden = true;
    modeRow.hidden = true;
    destRow.hidden = true;
    emBox.hidden = true;
    $('impIncludeOtherSchedule').checked = false;
    $('impIncludeOtherWrap').hidden = true;
    impAnalysis = null;
    if (!file) {
      updateFileImportControls();
      return;
    }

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

      // Consulta apenas IDs leves das filas de revisão/ignorados para o diagnóstico exato
      const [revIdsRes, ignIdsRes] = await Promise.all([
        apiGet('/api/review/ids?mode=pending').catch(() => ({ ids: [] })),
        apiGet('/api/review/ids?mode=ignored').catch(() => ({ ids: [] }))
      ]);

      const existingListaKeys = new Set(state.items.map(it => videoDupKeyClient(it.id, it.canal, it.dia, it.horarios)));
      const existingListaIds = new Set(state.items.map(it => it.id));
      const existingFontesUrls = new Set((state.fontesSnapshot.sources || []).map(s => s.url));
      const existingRevIds = new Set(revIdsRes.ids || []);
      const existingIgIds = new Set(ignIdsRes.ids || []);

      const entries = [];
      const emStats = new Map();

      const addChannels = (channels, checkAllKnownIds) => {
        for (const ch of (channels || [])) {
          const canal = String(ch.canal || 'UNKNOWN');
          if (!emStats.has(canal)) {
            emStats.set(canal, {
              canal,
              numero: ch.numero ?? null,
              ativo: ch.ativo,
              agregadorTipo: ch.agregadorTipo,
              newCnt: 0,
              dupCnt: 0,
              otherCnt: 0
            });
          }
          const st = emStats.get(canal);
          for (const v of (Array.isArray(ch.videos) ? ch.videos : [])) {
            if (!v || !v.id) continue;
            const k = videoDupKeyClient(v.id, canal, v.dia, v.horarios);
            let isExactDup = false;
            let isOtherSched = false;
            if (checkAllKnownIds) {
              isExactDup = existingListaKeys.has(k) || existingRevIds.has(v.id) || existingIgIds.has(v.id);
              isOtherSched = !isExactDup && existingListaIds.has(v.id);
            } else {
              isExactDup = existingListaKeys.has(k);
            }
            const isDup = isExactDup || isOtherSched;
            if (isOtherSched) st.otherCnt++;
            else if (isExactDup) st.dupCnt++;
            else st.newCnt++;
            entries.push({
              block: 'lista',
              canal,
              numero: ch.numero ?? null,
              ativo: ch.ativo,
              agregadorTipo: ch.agregadorTipo,
              isDup,
              isExactDup,
              isOtherSched,
              raw: v
            });
          }
        }
      };

      const addFontes = (fontesObj) => {
        const list = Array.isArray(fontesObj) ? fontesObj : (Array.isArray(fontesObj && fontesObj.sources) ? fontesObj.sources : []);
        let newCnt = 0;
        let dupCnt = 0;
        for (const s of list) {
          if (!s || !s.url) continue;
          const isDup = existingFontesUrls.has(s.url);
          if (isDup) dupCnt++; else newCnt++;
          entries.push({ block: 'fontes', canal: '', isDup, raw: s });
        }
        return { newCnt, dupCnt };
      };

      const addQueue = (items, block, existingSet) => {
        let newCnt = 0;
        let dupCnt = 0;
        for (const it of (items || [])) {
          if (!it || !it.id) continue;
          const isDup = existingSet.has(it.id);
          if (isDup) dupCnt++; else newCnt++;
          entries.push({ block, canal: '', isDup, raw: it });
        }
        return { newCnt, dupCnt };
      };

      let listaNew = 0;
      let listaDup = 0;
      let listaOther = 0;
      let fontesCounts = { newCnt: 0, dupCnt: 0 };
      let revCounts = { newCnt: 0, dupCnt: 0 };
      let igCounts = { newCnt: 0, dupCnt: 0 };

      if (kind === 'lista' || kind === 'tsv') {
        addChannels(parsed.channels, true);
        for (const s of emStats.values()) {
          listaNew += s.newCnt;
          listaDup += s.dupCnt;
          listaOther += s.otherCnt;
        }
        const nowBr = new Date().toLocaleDateString('pt-BR');
        $('impReviewSourceName').value = `${file.name} · ${nowBr}`;
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Grade (${kind.toUpperCase()})</strong>: <span style="color:var(--green)">${listaNew} novos</span>`
          + (listaOther ? ` · <span style="color:var(--yellow)">${listaOther} em outra programação</span>` : '')
          + ` · ${listaDup} duplicados exatos`;
        if (listaOther > 0) {
          $('impIncludeOtherWrap').hidden = false;
          $('impIncludeOtherLbl').textContent = `Incluir ${listaOther} vídeo(s) já na Grade com outra programação (marcar com flag na Revisão)`;
        }
      } else if (kind === 'fontes') {
        fontesCounts = addFontes(parsed);
        det.className = 'imp-diag-summary';
        det.hidden = false;
        det.innerHTML = `<strong>Lista de Fontes</strong>: <span style="color:var(--green)">${fontesCounts.newCnt} novas</span> · ${fontesCounts.dupCnt} já cadastradas`;
      } else if (kind === 'backup') {
        if (parsed.lista && Array.isArray(parsed.lista.channels)) addChannels(parsed.lista.channels, false);
        for (const s of emStats.values()) {
          listaNew += s.newCnt;
          listaDup += s.dupCnt;
        }
        fontesCounts = addFontes(parsed.fontes);
        revCounts = addQueue(parsed.review && parsed.review.items, 'review', existingRevIds);
        igCounts = addQueue(parsed.ignored && parsed.ignored.items, 'ignored', existingIgIds);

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
        selectedEmissoras: new Set(emStats.keys())
      };
      updateFileImportControls();
    } catch (e) {
      det.className = 'import-status err';
      det.hidden = false;
      det.textContent = e.message || 'Não foi possível ler o arquivo.';
      updateFileImportControls();
    }
  });

  $('impEmissoraChips').addEventListener('change', (e) => {
    if (!impAnalysis || !e.target.classList.contains('imp-em-chk')) return;
    if (e.target.checked) impAnalysis.selectedEmissoras.add(e.target.value);
    else impAnalysis.selectedEmissoras.delete(e.target.value);
    updateFileImportControls();
  });

  document.querySelectorAll('input[name="importDest"]').forEach((r) => {
    r.addEventListener('change', updateFileImportControls);
  });
  $('impIncludeOtherSchedule').addEventListener('change', updateFileImportControls);
  document.querySelectorAll('input[name="importMode"]').forEach((r) => {
    r.addEventListener('change', updateFileImportControls);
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
    const dest = getImportDest();
    const btn = $('btnConfirmFileImport');

    if ((kind === 'lista' || kind === 'tsv') && dest === 'review') {
      const includeOtherSchedule = $('impIncludeOtherSchedule').checked;
      const itemsToReview = entries
        .filter(it => it.block === 'lista' && selectedEmissoras.has(it.canal) && (!it.isDup || (includeOtherSchedule && it.isOtherSched)))
        .map(it => ({ ...it.raw, canal: it.canal }));
      if (!itemsToReview.length) {
        st.className = 'import-status err';
        st.hidden = false;
        st.textContent = 'Nenhum item novo nas emissoras selecionadas para enviar à Revisão.';
        return;
      }
      const sourceName = $('impReviewSourceName').value.trim() || `Importação · ${new Date().toLocaleDateString('pt-BR')}`;
      btn.disabled = true;
      btn.textContent = 'Enviando para Revisão...';
      st.className = 'import-status';
      st.hidden = false;
      st.textContent = `Enviando ${itemsToReview.length} itens para a aba Revisão...`;
      try {
        const j = await apiPost('/api/review/import', { sourceName, items: itemsToReview, includeOtherSchedule });
        closeModal('fileImportModal');
        emit('review:openWithSource', { sourceName: j.sourceName || sourceName, mode: 'pending' });
      } catch (err) {
        st.className = 'import-status err';
        st.textContent = 'Falha ao enviar para revisão: ' + err.message;
      } finally {
        btn.disabled = false;
        updateFileImportControls();
      }
      return;
    }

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
      for (const it of entries) {
        if (it.block !== 'lista' || !selectedEmissoras.has(it.canal)) continue;
        if (mode === 'merge' && !isBackup && it.isDup) continue;
        if (!chMap.has(it.canal)) {
          chMap.set(it.canal, {
            canal: it.canal,
            numero: it.numero,
            ativo: it.ativo,
            agregadorTipo: it.agregadorTipo,
            videos: []
          });
        }
        chMap.get(it.canal).videos.push(it.raw);
      }
      return [...chMap.values()];
    };

    let payloadObj = null;
    if (kind === 'lista' || kind === 'tsv') {
      payloadObj = { channels: buildFilteredChannels(), showTypes: parsed.showTypes };
    } else if (kind === 'fontes') {
      const base = Array.isArray(parsed) ? {} : { ...parsed };
      base.sources = entries.filter(it => it.block === 'fontes').map(it => it.raw);
      payloadObj = base;
    } else if (kind === 'backup') {
      payloadObj = {
        type: 'tv90-backup',
        version: parsed.version || 2,
        config: parsed.config,
        lista: parts.lista ? { ...(parsed.lista || {}), channels: buildFilteredChannels() } : undefined,
        fontes: parts.fontes ? { ...(parsed.fontes || {}), sources: entries.filter(it => it.block === 'fontes').map(it => it.raw) } : undefined,
        review: parts.review ? { items: entries.filter(it => it.block === 'review').map(it => it.raw) } : undefined,
        ignored: parts.ignored ? { items: entries.filter(it => it.block === 'ignored').map(it => it.raw) } : undefined
      };
    }

    btn.disabled = true;
    btn.textContent = 'Importando...';
    st.className = 'import-status';
    st.hidden = false;
    st.textContent = 'Processando itens selecionados...';
    try {
      const j = await apiPost('/api/lista/import-file', {
        format: 'json',
        mode,
        content: JSON.stringify(payloadObj),
        parts,
        partModes
      });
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

      await onRefreshCatalog();
      emit('fontes:refresh');
      emit('review:refresh');
    } catch (err) {
      st.className = 'import-status err';
      st.textContent = 'Falha ao importar: ' + err.message;
    } finally {
      btn.disabled = false;
      updateFileImportControls();
    }
  });

  // ---- Modal Adicionar Links/Playlists (2 etapas)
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
      const j = await apiPost('/api/lista/probe', { urls });
      if (!j.entries || !j.entries.length) {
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

  const applyImpDefaults = (onlySelected) => {
    const c = $('impDefCanal').value;
    const d = $('impDefDia').value;
    const s = $('impDefShow').value.trim();
    const hs = new Set([...$('impDefHorarios').querySelectorAll('input:checked')].map(i => i.value));
    const k = $('impDefKids').checked;
    const m = $('impDefMusica').checked;
    $('impTableBody').querySelectorAll('tr').forEach((tr) => {
      if (onlySelected && !tr.querySelector('.imp-row-chk').checked) return;
      tr.querySelector('.imp-row-canal').value = c;
      tr.querySelector('.imp-row-dia').value = d;
      tr.querySelector('.imp-row-show').value = s;
      tr.querySelectorAll('.imp-row-hr').forEach((inp) => { inp.checked = hs.has(inp.value); });
      tr.querySelector('.imp-row-kids').checked = k;
      tr.querySelector('.imp-row-mus').checked = m;
    });
  };
  $('btnApplyDefaults').addEventListener('click', () => applyImpDefaults(false));
  $('btnApplySelected').addEventListener('click', () => applyImpDefaults(true));

  $('chkImpAll').addEventListener('change', (e) => {
    const on = e.target.checked;
    $('impTableBody').querySelectorAll('.imp-row-chk').forEach((c) => { c.checked = on; });
    updateCommitButtonCount();
  });

  $('impTableBody').addEventListener('change', (e) => {
    if (e.target.classList.contains('imp-row-chk')) updateCommitButtonCount();
  });

  $('impTableBody').addEventListener('click', (e) => {
    if (!e.target.closest('.imp-play')) return;
    const tr = e.target.closest('tr[data-idx]');
    const base = tr ? state.probedEntries[Number(tr.dataset.idx)] : null;
    if (base) openPreview({ ...base, canal: tr.querySelector('.imp-row-canal')?.value || 'Novo' });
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
        musica: tr.querySelector('.imp-row-mus').checked
      });
    });
    if (!items.length) return;
    const btn = $('btnCommitImport');
    const st = $('impCommitStatus');
    btn.disabled = true;
    btn.textContent = 'Salvando...';
    st.hidden = true;
    try {
      await apiPost('/api/lista/commit', { items });
      $('importUrls').value = '';
      closeModal('importModal');
      await onRefreshCatalog();
    } catch (err) {
      st.className = 'import-status err';
      st.hidden = false;
      st.textContent = 'Erro ao adicionar: ' + err.message;
      updateCommitButtonCount();
    }
  });
}
