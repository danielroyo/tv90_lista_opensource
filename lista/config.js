(() => {
  const $ = id => document.getElementById(id);

  const SLIDER_PAIRS = [
    ['rngEpChance', 'cfgEpChance'],
    ['rngEpMaxDur', 'cfgEpMaxDur'],
    ['rngEpMin', 'cfgEpMin'],
    ['rngEpMax', 'cfgEpMax'],
    ['rngMpDurMin', 'cfgMpDurMin'],
    ['rngMpMargem', 'cfgMpMargem'],
    ['rngMpIntMin', 'cfgMpIntMin'],
    ['rngMpIntMax', 'cfgMpIntMax'],
    ['rngMpMin', 'cfgMpMin'],
    ['rngMpMax', 'cfgMpMax'],
    ['rngMpMaxDur', 'cfgMpMaxDur']
  ];

  let epAtivo = true;
  let lastSavedJson = '';

  function setStatus(msg, cls) {
    const el = $('cfgStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'config-status' + (cls ? ' ' + cls : '');
  }

  function updateEpActiveUI() {
    const btn = $('btnEpAtivo');
    const wrap = $('epFieldsWrap');
    if (btn) {
      btn.classList.toggle('active', epAtivo);
      btn.setAttribute('aria-pressed', String(epAtivo));
      btn.textContent = epAtivo ? 'Ativado' : 'Desativado';
    }
    if (wrap) {
      wrap.classList.toggle('is-disabled', !epAtivo);
      wrap.querySelectorAll('input').forEach(inp => { inp.disabled = !epAtivo; });
    }
  }

  function syncSlidersFromNumbers() {
    for (const [rngId, numId] of SLIDER_PAIRS) {
      const rng = $(rngId), num = $(numId);
      if (rng && num) {
        const v = Number(num.value);
        if (Number.isFinite(v)) {
          rng.value = Math.max(Number(rng.min), Math.min(Number(rng.max), v));
        }
      }
    }
  }

  function updateDirtyState() {
    const btn = $('btnSaveConfig');
    if (!btn || !lastSavedJson) return;
    const isDirty = JSON.stringify(readForm()) !== lastSavedJson;
    btn.classList.toggle('btn-pri', isDirty);
    btn.classList.toggle('btn-sec', !isDirty);
    if (isDirty) setStatus('Alterações não salvas', 'dirty');
    else setStatus('');
  }

  function fillForm(cfg) {
    if (!cfg) return;
    const c = cfg.comerciais || {};
    const ep = c.entreProgramas || {};
    const mp = c.meioPrograma || {};
    const g = cfg.geral || {};

    $('cfgHistoricoNaoRepetir').value = c.historicoNaoRepetir ?? 10;

    epAtivo = ep.ativo !== false;
    $('cfgEpChance').value = ep.chancePercent ?? 70;
    $('cfgEpMin').value = ep.minComerciais ?? 1;
    $('cfgEpMax').value = ep.maxComerciais ?? 3;
    $('cfgEpMaxDur').value = ep.maxDuracaoBlocoSeg ?? 120;
    $('cfgEpVinhetaRandom').checked = ep.incluirVinhetaNoRandom !== false;

    $('cfgMpDurMin').value = mp.duracaoMinimaProgramaMin ?? 25;
    $('cfgMpMargem').value = mp.margemSegurancaMin ?? 3;
    $('cfgMpIntMin').value = mp.intervaloMinutosMin ?? 12;
    $('cfgMpIntMax').value = mp.intervaloMinutosMax ?? 18;
    $('cfgMpMin').value = mp.minComerciais ?? 2;
    $('cfgMpMax').value = mp.maxComerciais ?? 4;
    $('cfgMpMaxDur').value = mp.maxDuracaoBlocoSeg ?? 150;
    $('cfgMpVinhetaSaida').checked = mp.usarVinhetaSaida !== false;
    $('cfgMpVinhetaVolta').checked = mp.usarVinhetaVolta !== false;

    $('cfgOsdMostrarTitulo').checked = g.osdMostrarTituloAoTrocarCanal !== false;

    syncSlidersFromNumbers();
    updateEpActiveUI();
    lastSavedJson = JSON.stringify(readForm());
    updateDirtyState();
  }

  function readForm() {
    return {
      comerciais: {
        historicoNaoRepetir: Number($('cfgHistoricoNaoRepetir').value),
        entreProgramas: {
          ativo: epAtivo,
          chancePercent: Number($('cfgEpChance').value),
          minComerciais: Number($('cfgEpMin').value),
          maxComerciais: Number($('cfgEpMax').value),
          maxDuracaoBlocoSeg: Number($('cfgEpMaxDur').value),
          incluirVinhetaNoRandom: $('cfgEpVinhetaRandom').checked
        },
        meioPrograma: {
          duracaoMinimaProgramaMin: Number($('cfgMpDurMin').value),
          margemSegurancaMin: Number($('cfgMpMargem').value),
          intervaloMinutosMin: Number($('cfgMpIntMin').value),
          intervaloMinutosMax: Number($('cfgMpIntMax').value),
          minComerciais: Number($('cfgMpMin').value),
          maxComerciais: Number($('cfgMpMax').value),
          maxDuracaoBlocoSeg: Number($('cfgMpMaxDur').value),
          usarVinhetaSaida: $('cfgMpVinhetaSaida').checked,
          usarVinhetaVolta: $('cfgMpVinhetaVolta').checked
        }
      },
      geral: {
        osdMostrarTituloAoTrocarCanal: $('cfgOsdMostrarTitulo').checked
      }
    };
  }

  async function loadConfig() {
    setStatus('Carregando...');
    try {
      const r = await fetch('/api/config', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
      fillForm(j.config);
      setStatus('');
    } catch (e) {
      setStatus('Erro ao carregar: ' + e.message, 'err');
    }
  }

  async function saveConfig() {
    const btn = $('btnSaveConfig');
    if (btn) btn.disabled = true;
    setStatus('Salvando...');
    try {
      const r = await fetch('/api/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readForm())
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
      fillForm(j.config);
      setStatus('Salvo!');
      setTimeout(() => { if (JSON.stringify(readForm()) === lastSavedJson) setStatus(''); }, 2500);
    } catch (e) {
      setStatus('Erro ao salvar: ' + e.message, 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const btn = $('btnSaveConfig');
    if (btn) btn.addEventListener('click', saveConfig);

    const btnEp = $('btnEpAtivo');
    if (btnEp) {
      btnEp.addEventListener('click', () => {
        epAtivo = !epAtivo;
        updateEpActiveUI();
        updateDirtyState();
      });
    }

    for (const [rngId, numId] of SLIDER_PAIRS) {
      const rng = $(rngId), num = $(numId);
      if (rng && num) {
        rng.addEventListener('input', () => {
          num.value = rng.value;
          updateDirtyState();
        });
        num.addEventListener('input', () => {
          const v = Number(num.value);
          if (Number.isFinite(v)) {
            rng.value = Math.max(Number(rng.min), Math.min(Number(rng.max), v));
          }
          updateDirtyState();
        });
      }
    }

    const tab = $('tabConfig');
    if (tab) {
      tab.addEventListener('input', updateDirtyState);
      tab.addEventListener('change', updateDirtyState);
    }
  });

  window.TV90_CONFIG = { load: loadConfig, save: saveConfig };
})();
