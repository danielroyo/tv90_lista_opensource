'use strict';

const { HttpError } = require('../http/body');
const { formatDuration, isAllowedYouTubeUrl } = require('../config/constants');

function normFonteKey(uStr) {
  const s = String(uStr || '').trim();
  if (!s) return '';
  const listM = s.match(/[?&]list=([A-Za-z0-9_-]+)/i);
  if (listM) return 'list:' + listM[1];
  const chM = s.match(/youtube\.com\/(channel\/[^/?#]+|@[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)/i);
  if (chM) return 'ch:' + chM[1].toLowerCase().replace(/\/+$/, '');
  return s.toLowerCase().replace(/\/+$/, '');
}

function createSearchService({ listaRepo, fontesRepo, ytdlpService }) {
  async function searchYouTube(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const query = String(d.query || '').trim();
    if (!query) throw new HttpError(400, 'Informe um termo de busca');

    const rawType = String(d.type || 'video').trim().toLowerCase();
    const type = ['video', 'playlist', 'video_playlist', 'channel', 'all'].includes(rawType) ? rawType : 'video';
    const limit = Math.max(1, Math.min(150, Number(d.limit) || 50));

    const spMap = {
      video: 'EgIQAQ%3D%3D',
      playlist: 'EgIQAw%3D%3D',
      channel: 'EgIQAg%3D%3D'
    };
    let searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    if (spMap[type]) searchUrl += `&sp=${spMap[type]}`;

    const fetchLimit = type === 'video_playlist' ? Math.min(180, Math.ceil(limit * 1.3)) : limit;
    let rawEntries = [];
    try {
      rawEntries = await ytdlpService.runYtDlp(searchUrl, fetchLimit);
    } catch (err) {
      throw new HttpError(502, (err && err.message) || 'Falha na busca via yt-dlp');
    }

    const gradeIds = new Set();
    const lista = listaRepo.getData();
    for (const ch of (lista.channels || [])) {
      for (const v of (ch.videos || [])) {
        if (v && v.id) gradeIds.add(String(v.id));
      }
    }
    const revIds = new Set((fontesRepo.getReview().items || []).map(x => String((x && x.id) || '')).filter(Boolean));
    const ignIds = new Set((fontesRepo.getIgnored().items || []).map(x => String((x && x.id) || '')).filter(Boolean));

    const fonteKeys = new Set();
    for (const src of (fontesRepo.getFontes().sources || [])) {
      const k = normFonteKey(src && src.url);
      if (k) fonteKeys.add(k);
    }

    const seen = new Set();
    const items = [];
    for (const e of rawEntries) {
      if (!e || typeof e !== 'object') continue;
      const rawUrl = String(e.url || e.webpage_url || '').trim();
      const id = String(e.id || '').trim();
      if (!id && !rawUrl) continue;

      let itemType = 'video';
      if (/[?&]list=/i.test(rawUrl) || (type === 'playlist' && !/watch\?v=/i.test(rawUrl))) {
        itemType = 'playlist';
      } else if (/youtube\.com\/(channel\/|@|c\/|user\/)/i.test(rawUrl) || (type === 'channel' && !/watch\?v=/i.test(rawUrl) && !/[?&]list=/i.test(rawUrl))) {
        itemType = 'channel';
      } else if (e._type === 'playlist' && !/watch\?v=/i.test(rawUrl)) {
        itemType = 'playlist';
      }

      if (type === 'video_playlist') {
        if (itemType !== 'video' && itemType !== 'playlist') continue;
      } else if (type !== 'all' && itemType !== type) {
        continue;
      }

      let canonicalUrl = rawUrl;
      if (itemType === 'video') {
        canonicalUrl = id ? `https://www.youtube.com/watch?v=${id}` : rawUrl;
      } else if (itemType === 'playlist') {
        if (!/^https?:\/\//i.test(canonicalUrl) && id) canonicalUrl = `https://www.youtube.com/playlist?list=${id}`;
      } else if (itemType === 'channel') {
        if (!/^https?:\/\//i.test(canonicalUrl) && id) {
          canonicalUrl = id.startsWith('@') ? `https://www.youtube.com/${id}` : `https://www.youtube.com/channel/${id}`;
        }
      }

      const dedupKey = itemType + ':' + (id || canonicalUrl);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const dur = itemType === 'video' ? (Number(e.duration) || 0) : 0;
      const durStr = itemType === 'video' ? String(e.duration_string || (dur > 0 ? formatDuration(dur) : '')) : '';
      const followerCount = itemType === 'channel' ? (Number(e.channel_follower_count || e.follower_count || 0) || 0) : 0;

      let localStatus = 'novo';
      if (itemType === 'video') {
        if (gradeIds.has(id)) localStatus = 'grade';
        else if (revIds.has(id)) localStatus = 'revisao';
        else if (ignIds.has(id)) localStatus = 'ignorado';
      } else {
        const fk = normFonteKey(canonicalUrl) || (itemType === 'playlist' && id ? 'list:' + id : '');
        if (fk && fonteKeys.has(fk)) localStatus = 'fonte';
      }

      items.push({
        id: id || canonicalUrl,
        type: itemType,
        title: String(e.title || e.channel || e.uploader || id || canonicalUrl).trim(),
        url: canonicalUrl,
        duration: dur,
        duration_string: durStr,
        playlist_count: 0,
        follower_count: followerCount,
        channel: String(e.channel || e.uploader || (itemType === 'channel' ? (e.title || '') : '')).trim(),
        channel_url: String(e.channel_url || e.uploader_url || '').trim(),
        view_count: Number(e.view_count) || 0,
        is_live: !!(e.is_live || e.live_status === 'is_live'),
        localStatus
      });
      if (items.length >= limit) break;
    }

    return { ok: true, query, type, limit, count: items.length, items };
  }

  async function checkEmbedBatch(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map(x => String(x || '').trim()).filter(Boolean))].slice(0, 150);
    if (!ids.length) return { ok: true, results: {} };

    const results = {};
    let idx = 0;
    const concurrency = 10;
    async function worker() {
      while (idx < ids.length) {
        const vid = ids[idx++];
        const probe = await ytdlpService.fetchYouTubeOEmbedStatus(vid, 8000);
        if (probe.status === 'OFFLINE') results[vid] = 'OFFLINE';
        else if (probe.status === 'EMBED_BLOCKED') results[vid] = 'EMBED_BLOCKED';
        else results[vid] = 'OK';
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, () => worker()));
    return { ok: true, results };
  }

  async function fetchPlaylistCounts(payload) {
    const d = payload && typeof payload === 'object' ? payload : {};
    const playlists = (Array.isArray(d.playlists) ? d.playlists : [])
      .filter(x => x && x.id && x.url && isAllowedYouTubeUrl(x.url))
      .slice(0, 60);
    if (!playlists.length) return { ok: true, counts: {} };

    const counts = {};
    let idx = 0;
    const concurrency = 4;
    async function worker() {
      while (idx < playlists.length) {
        const pl = playlists[idx++];
        try {
          const meta = await ytdlpService.runYtDlpMeta(pl.url);
          if (meta && meta.playlistCount > 0) counts[pl.id] = meta.playlistCount;
        } catch (e) {}
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, playlists.length) }, () => worker()));
    return { ok: true, counts };
  }

  return {
    searchYouTube,
    checkEmbedBatch,
    fetchPlaylistCounts
  };
}

module.exports = { createSearchService };
