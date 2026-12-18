import { normStr, ptCollator } from '../utils/dom.js';

export const state = {
  activeTab: 'grade',
  items: [],
  itemsByKey: new Map(),
  channels: [],
  showTypes: {},
  programas: [],
  catalogProgramas: [],
  ytChannels: [],
  filtered: [],
  selected: new Set(),
  filters: {
    search: '',
    searchRegex: false,
    durations: [],
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    tipos: [],
    programas: [],
    ytChannels: [],
    sources: [],
    deadOnly: false
  },
  deadIds: new Set(),
  deadReasons: {},
  sort: { key: 'canal', dir: 'asc' },
  page: 1,
  pageSize: 100,
  editKeys: [],
  deleteKeys: [],
  probedEntries: [],
  previewRevHandlers: null,
  fontesSnapshot: { sources: [], reviewCounts: { pendingTotal: 0, ignoredTotal: 0, bySource: {} } }
};

const listeners = new Map();

export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function emit(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(payload);
    } catch (err) {
      console.error(`[event:${event}]`, err);
    }
  }
}

export function indexCatalogItems(items) {
  const byKey = new Map();
  const progSet = new Set();
  const ytSet = new Set();

  for (const it of items) {
    if (!it) continue;
    it._search = normStr(`${it.title || ''} ${it.show_name || ''} ${it.channel || ''} ${it.id || ''} ${it.effectiveTipo || ''} ${it.canal || ''}`);
    byKey.set(it.key, it);

    const prog = String(it.show_name || '').trim();
    if (prog) progSet.add(prog);
    const yt = String(it.channel || '').trim();
    if (yt) ytSet.add(yt);
  }

  state.items = items;
  state.itemsByKey = byKey;
  state.programas = [...progSet].sort((a, b) => ptCollator.compare(a, b));
  state.ytChannels = [...ytSet].sort((a, b) => ptCollator.compare(a, b));
}

export function getItemByKey(key) {
  return state.itemsByKey.get(key) || null;
}

export function getAllProgramNames() {
  const set = new Set(state.programas || []);
  for (const p of (state.catalogProgramas || [])) {
    if (p && p.nome) set.add(p.nome);
  }
  return [...set].sort((a, b) => ptCollator.compare(a, b));
}

export function findCatalogProgram(showName, canal = '') {
  const sn = normStr(showName);
  if (!sn) return null;
  const cn = normStr(canal);
  const list = state.catalogProgramas || [];
  if (cn && cn !== 'unknown' && cn !== 'comercial') {
    const exact = list.find(p => normStr(p.nome) === sn && normStr(p.emissora) === cn);
    if (exact) return exact;
  }
  const matches = list.filter(p => normStr(p.nome) === sn);
  return matches.length ? matches[0] : null;
}

export function clearGradeFilters() {
  state.filters = {
    search: '',
    searchRegex: state.filters.searchRegex,
    durations: [],
    canais: [],
    dias: [],
    horarios: [],
    flags: [],
    tipos: [],
    programas: [],
    ytChannels: [],
    sources: [],
    deadOnly: false
  };
}
