import { on, state } from './core/state.js';
import { $, initAutocomplete } from './utils/dom.js';
import { initColumnResizers } from './utils/table.js';
import { closeModal, initCommonModals } from './modals/commonModals.js';
import { initImportModals } from './modals/importModal.js';
import { initConfigTab, loadConfigTab } from './tabs/config.js';
import { initCanaisTab, loadCanaisTab } from './tabs/canais.js';
import { initProgramasTab, loadProgramasTab, renderProgramasBulkBar } from './tabs/programas.js';
import { fetchCatalog, initGradeTab, pollDeadCheck, renderGradeBulkBar } from './tabs/grade.js';
import { initFontesTab, loadFontesTab, renderFontesBulkBar } from './tabs/fontes.js';
import { initRevisaoTab, loadReviewTab, renderRevBulkBar } from './tabs/revisao.js';
import { initBuscarTab, renderBuscarBulkBar } from './tabs/buscar.js';

const MODAL_IDS = [
  'sourceModal',
  'globalRulesModal',
  'syncLogModal',
  'fileImportModal',
  'importModal',
  'previewModal',
  'editModal',
  'deleteModal',
  'programaModal',
  'sanitizeModal'
];

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  if ($('tabConfig')) $('tabConfig').hidden = tab !== 'config';
  if ($('tabCanais')) $('tabCanais').hidden = tab !== 'canais';
  if ($('tabProgramas')) $('tabProgramas').hidden = tab !== 'programas';
  if ($('tabGrade')) $('tabGrade').hidden = tab !== 'grade';
  if ($('tabFontes')) $('tabFontes').hidden = tab !== 'fontes';
  if ($('tabRevisao')) $('tabRevisao').hidden = tab !== 'revisao';
  if ($('tabBuscar')) $('tabBuscar').hidden = tab !== 'buscar';

  if (tab === 'grade') renderGradeBulkBar();
  else if ($('bulkBar')) $('bulkBar').hidden = true;

  if (tab === 'revisao') renderRevBulkBar();
  else if ($('revBulkBar')) $('revBulkBar').hidden = true;

  if (tab === 'fontes') renderFontesBulkBar();
  else if ($('fontesBulkBar')) $('fontesBulkBar').hidden = true;

  if (tab === 'buscar') renderBuscarBulkBar();
  else if ($('ytBulkBar')) $('ytBulkBar').hidden = true;

  if (tab === 'programas') renderProgramasBulkBar();
  else if ($('progBulkBar')) $('progBulkBar').hidden = true;

  if (tab === 'config') loadConfigTab().catch(err => console.error('loadConfig:', err));
  if (tab === 'canais') loadCanaisTab().catch(err => console.error('loadCanais:', err));
  if (tab === 'programas') loadProgramasTab().catch(err => console.error('loadProgramas:', err));
  if (tab === 'fontes') loadFontesTab().catch(err => console.error('loadFontes:', err));
  if (tab === 'revisao') loadReviewTab().catch(err => console.error('loadReview:', err));
}

function bootstrap() {
  initAutocomplete();
  initColumnResizers();

  initCommonModals({
    onRefreshCatalog: fetchCatalog,
    onPollDeadCheck: pollDeadCheck
  });
  initImportModals({ onRefreshCatalog: fetchCatalog });

  initConfigTab();
  initCanaisTab({ onRefreshCatalog: fetchCatalog });
  initProgramasTab();
  initGradeTab();
  initFontesTab();
  initRevisaoTab({ onRefreshCatalog: fetchCatalog });
  initBuscarTab();

  on('tab:switch', switchTab);
  on('catalog:reload', () => fetchCatalog().catch(err => console.error('fetchCatalog:', err)));
  on('review:reload', () => loadReviewTab().catch(err => console.error('loadReview:', err)));

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const expMenu = $('exportMenu');
    const expBtn = $('btnExportMenu');
    if (expMenu && !expMenu.hidden) {
      expMenu.hidden = true;
      if (expBtn) expBtn.setAttribute('aria-expanded', 'false');
    }
    for (const id of MODAL_IDS) {
      const el = $(id);
      if (el && !el.hidden) closeModal(id);
    }
  });

  // Boot inicial: carrega grade + metadados leves de fontes (que já trazem o contador de revisão)
  fetchCatalog().catch(err => console.error('fetchCatalog:', err));
  loadFontesTab().catch(err => console.error('loadFontes:', err));
  loadProgramasTab().catch(err => console.error('loadProgramas:', err));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
