/**
 * YT AdSkipper & IDM Media Grabber - Background Service Worker (Manifest V3)
 * Mendeteksi stream & file media (video/audio/HLS/DASH) per tab dan menangani proses download.
 */

const DEFAULT_SETTINGS = {
  autoSkipAds: true,
  hideAdBanners: true,
  showIdmOverlay: true,
  adsSkippedCount: 0
};

const MEDIA_EXTENSIONS = {
  // Video
  mp4: { category: 'video', format: 'MP4', ext: 'mp4' },
  webm: { category: 'video', format: 'WEBM', ext: 'webm' },
  mkv: { category: 'video', format: 'MKV', ext: 'mkv' },
  mov: { category: 'video', format: 'MOV', ext: 'mov' },
  m4v: { category: 'video', format: 'M4V', ext: 'm4v' },
  flv: { category: 'video', format: 'FLV', ext: 'flv' },
  ogv: { category: 'video', format: 'OGV', ext: 'ogv' },
  '3gp': { category: 'video', format: '3GP', ext: '3gp' },
  avi: { category: 'video', format: 'AVI', ext: 'avi' },
  // Audio
  mp3: { category: 'audio', format: 'MP3', ext: 'mp3' },
  m4a: { category: 'audio', format: 'M4A', ext: 'm4a' },
  aac: { category: 'audio', format: 'AAC', ext: 'aac' },
  ogg: { category: 'audio', format: 'OGG', ext: 'ogg' },
  wav: { category: 'audio', format: 'WAV', ext: 'wav' },
  flac: { category: 'audio', format: 'FLAC', ext: 'flac' },
  opus: { category: 'audio', format: 'OPUS', ext: 'opus' },
  // Stream manifests
  m3u8: { category: 'stream', format: 'HLS (M3U8)', ext: 'm3u8' },
  mpd: { category: 'stream', format: 'DASH (MPD)', ext: 'mpd' }
};

const MIME_MAP = [
  { match: 'video/mp4', category: 'video', format: 'MP4', ext: 'mp4' },
  { match: 'video/webm', category: 'video', format: 'WEBM', ext: 'webm' },
  { match: 'video/x-matroska', category: 'video', format: 'MKV', ext: 'mkv' },
  { match: 'video/quicktime', category: 'video', format: 'MOV', ext: 'mov' },
  { match: 'video/x-flv', category: 'video', format: 'FLV', ext: 'flv' },
  { match: 'video/ogg', category: 'video', format: 'OGV', ext: 'ogv' },
  { match: 'video/3gpp', category: 'video', format: '3GP', ext: '3gp' },
  { match: 'video/', category: 'video', format: 'VIDEO', ext: 'mp4' },
  { match: 'audio/mpeg', category: 'audio', format: 'MP3', ext: 'mp3' },
  { match: 'audio/mp4', category: 'audio', format: 'M4A', ext: 'm4a' },
  { match: 'audio/aac', category: 'audio', format: 'AAC', ext: 'aac' },
  { match: 'audio/webm', category: 'audio', format: 'WEBM Audio', ext: 'weba' },
  { match: 'audio/ogg', category: 'audio', format: 'OGG', ext: 'ogg' },
  { match: 'audio/wav', category: 'audio', format: 'WAV', ext: 'wav' },
  { match: 'audio/flac', category: 'audio', format: 'FLAC', ext: 'flac' },
  { match: 'audio/', category: 'audio', format: 'AUDIO', ext: 'mp3' },
  { match: 'application/vnd.apple.mpegurl', category: 'stream', format: 'HLS (M3U8)', ext: 'm3u8' },
  { match: 'application/x-mpegurl', category: 'stream', format: 'HLS (M3U8)', ext: 'm3u8' },
  { match: 'audio/mpegurl', category: 'stream', format: 'HLS (M3U8)', ext: 'm3u8' },
  { match: 'application/dash+xml', category: 'stream', format: 'DASH (MPD)', ext: 'mpd' }
];

const MAX_ITEMS_PER_TAB = 60;

// In-memory cache mirrored to chrome.storage.session
const tabMediaMap = new Map();

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const toSet = {};
  for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
    if (existing[key] === undefined) {
      toSet[key] = val;
    }
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
});

async function getTabMedia(tabId) {
  if (tabMediaMap.has(tabId)) {
    return tabMediaMap.get(tabId);
  }
  const key = `media_${tabId}`;
  const stored = await chrome.storage.session.get(key);
  const list = Array.isArray(stored[key]) ? stored[key] : [];
  tabMediaMap.set(tabId, list);
  return list;
}

async function saveTabMedia(tabId, list) {
  tabMediaMap.set(tabId, list);
  await chrome.storage.session.set({ [`media_${tabId}`]: list });
  updateBadge(tabId, list.length);
}

function updateBadge(tabId, count) {
  if (tabId < 0) return;
  const text = count > 0 ? String(Math.min(count, 99)) : '';
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  if (count > 0) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#ef4444' }).catch(() => {});
  }
}

function normalizeUrlForDedup(rawUrl) {
  try {
    const u = new URL(rawUrl);
    // Strip volatile range/tracking params so adaptive chunks don't spam the list
    const volatileParams = ['range', 'rn', 'rbuf', 'ump', 'srfvp', 'alr', 'cpn'];
    for (const p of volatileParams) {
      u.searchParams.delete(p);
    }
    return u.origin + u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '');
  } catch {
    return rawUrl;
  }
}

function detectMediaMeta(url, contentType = '') {
  const ct = (contentType || '').toLowerCase().split(';')[0].trim();

  // Check Content-Type first
  for (const entry of MIME_MAP) {
    if (ct.startsWith(entry.match)) {
      return { ...entry, mime: ct };
    }
  }

  // Fallback to URL extension
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.([a-z0-9]{2,5})$/);
    if (match && MEDIA_EXTENSIONS[match[1]]) {
      return { ...MEDIA_EXTENSIONS[match[1]], mime: ct || 'unknown' };
    }
  } catch {
    // ignore invalid URL
  }

  return null;
}

function extractFilenameFromUrl(url, fallbackExt = 'mp4') {
  try {
    const u = new URL(url);
    const segments = u.pathname.split('/').filter(Boolean);
    let last = segments[segments.length - 1] || 'media';
    last = decodeURIComponent(last).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    if (last.length > 80) last = last.slice(0, 80);
    if (!last.includes('.')) {
      last = `${last}.${fallbackExt}`;
    }
    return last;
  } catch {
    return `video.${fallbackExt}`;
  }
}

function sanitizeFilename(name, ext) {
  const clean = (name || 'video')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const base = clean || 'video';
  if (ext && !base.toLowerCase().endsWith(`.${ext.toLowerCase()}`)) {
    return `${base}.${ext}`;
  }
  return base;
}

async function recordMediaItem(tabId, item) {
  if (tabId < 0 || !item || !item.url || item.url.startsWith('blob:') || item.url.startsWith('data:')) {
    return;
  }

  const list = await getTabMedia(tabId);
  const dedupKey = normalizeUrlForDedup(item.url);

  const existingIdx = list.findIndex((x) => x.dedupKey === dedupKey);
  if (existingIdx !== -1) {
    // Update size if new item has a larger/valid content length
    if (item.size && (!list[existingIdx].size || item.size > list[existingIdx].size)) {
      list[existingIdx].size = item.size;
      list[existingIdx].url = item.url;
      await saveTabMedia(tabId, list);
    }
    return;
  }

  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    dedupKey,
    url: item.url,
    filename: item.filename || extractFilenameFromUrl(item.url, item.ext),
    format: item.format || 'MEDIA',
    category: item.category || 'video',
    ext: item.ext || 'mp4',
    size: item.size || 0,
    isAdaptiveStream: Boolean(item.isAdaptiveStream),
    source: item.source || 'network',
    timestamp: Date.now()
  };

  list.unshift(entry);
  if (list.length > MAX_ITEMS_PER_TAB) {
    list.length = MAX_ITEMS_PER_TAB;
  }

  await saveTabMedia(tabId, list);

  // Notify content script in that tab so floating IDM bar can update
  chrome.tabs.sendMessage(tabId, {
    type: 'MEDIA_LIST_UPDATED',
    count: list.length,
    items: list
  }).catch(() => {});
}

const YT_ITAG_MAP = {
  '18': { label: 'MP4 360p (Video+Audio)', category: 'video', ext: 'mp4' },
  '22': { label: 'MP4 720p (Video+Audio)', category: 'video', ext: 'mp4' },
  '137': { label: 'MP4 1080p (Video)', category: 'video', ext: 'mp4' },
  '136': { label: 'MP4 720p (Video)', category: 'video', ext: 'mp4' },
  '135': { label: 'MP4 480p (Video)', category: 'video', ext: 'mp4' },
  '134': { label: 'MP4 360p (Video)', category: 'video', ext: 'mp4' },
  '133': { label: 'MP4 240p (Video)', category: 'video', ext: 'mp4' },
  '399': { label: 'MP4 AV1 1080p (Video)', category: 'video', ext: 'mp4' },
  '398': { label: 'MP4 AV1 720p (Video)', category: 'video', ext: 'mp4' },
  '397': { label: 'MP4 AV1 480p (Video)', category: 'video', ext: 'mp4' },
  '313': { label: 'WEBM 4K 2160p (Video)', category: 'video', ext: 'webm' },
  '271': { label: 'WEBM 1440p (Video)', category: 'video', ext: 'webm' },
  '248': { label: 'WEBM 1080p (Video)', category: 'video', ext: 'webm' },
  '247': { label: 'WEBM 720p (Video)', category: 'video', ext: 'webm' },
  '244': { label: 'WEBM 480p (Video)', category: 'video', ext: 'webm' },
  '243': { label: 'WEBM 360p (Video)', category: 'video', ext: 'webm' },
  '140': { label: 'M4A Audio 128k', category: 'audio', ext: 'm4a' },
  '139': { label: 'M4A Audio 48k', category: 'audio', ext: 'm4a' },
  '251': { label: 'WEBM Audio 160k', category: 'audio', ext: 'webm' },
  '250': { label: 'WEBM Audio 70k', category: 'audio', ext: 'webm' },
  '249': { label: 'WEBM Audio 50k', category: 'audio', ext: 'webm' }
};

function cleanGoogleVideoUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    for (const p of ['range', 'rn', 'rbuf', 'ump', 'srfvp', 'alr']) {
      u.searchParams.delete(p);
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

// Intercept network media responses (IDM-style sniffer)
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0 || details.statusCode < 200 || details.statusCode >= 400) {
      return;
    }

    const headers = details.responseHeaders || [];
    let contentType = '';
    let contentLength = 0;

    for (const h of headers) {
      const name = h.name.toLowerCase();
      if (name === 'content-type') contentType = h.value || '';
      if (name === 'content-length') contentLength = parseInt(h.value || '0', 10) || 0;
    }

    const isGoogleVideo = details.url.includes('googlevideo.com/videoplayback');

    // Khusus YouTube googlevideo.com
    if (isGoogleVideo) {
      // Abaikan request POST / SABR / UMP karena tidak bisa diunduh lewat GET biasa (hanya menghasilkan file 31 bytes)
      if (details.method !== 'GET' || details.url.includes('sabr=1') || details.url.includes('ump=1')) {
        return;
      }
      try {
        const u = new URL(details.url);
        const itag = u.searchParams.get('itag') || '';
        const mimeParam = (u.searchParams.get('mime') || '').toLowerCase();
        const clen = parseInt(u.searchParams.get('clen') || '0', 10) || 0;
        const mapped = YT_ITAG_MAP[itag];

        // Abaikan jika tidak ada itag atau bukan stream yang jelas
        if (!itag && !mimeParam) return;

        let category = mapped?.category || (mimeParam.startsWith('audio/') ? 'audio' : 'video');
        let ext = mapped?.ext || (mimeParam.includes('webm') ? 'webm' : category === 'audio' ? 'm4a' : 'mp4');
        let formatLabel = mapped?.label || `YT ${category === 'audio' ? 'Audio' : 'Video'}${itag ? ` (${itag})` : ''}`;

        const fullUrl = cleanGoogleVideoUrl(details.url);
        const fileSize = clen > 0 ? clen : contentLength;

        recordMediaItem(details.tabId, {
          url: fullUrl,
          filename: `youtube_${itag || category}.${ext}`,
          format: formatLabel,
          category,
          ext,
          size: fileSize,
          isAdaptiveStream: true,
          source: 'network'
        });
      } catch {
        // ignore parse errors
      }
      return;
    }

    const meta = detectMediaMeta(details.url, contentType);
    if (!meta) return;

    // Ignore tiny non-stream media snippets (like < 15KB UI sound effects) unless it's a manifest
    if (meta.category !== 'stream' && contentLength > 0 && contentLength < 15360) {
      return;
    }

    recordMediaItem(details.tabId, {
      url: details.url,
      filename: extractFilenameFromUrl(details.url, meta.ext),
      format: meta.format,
      category: meta.category,
      ext: meta.ext,
      size: contentLength,
      isAdaptiveStream: false,
      source: 'network'
    });
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

// Clean up when tab closes or navigates to a new page
chrome.tabs.onRemoved.addListener((tabId) => {
  tabMediaMap.delete(tabId);
  chrome.storage.session.remove(`media_${tabId}`).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    saveTabMedia(tabId, []);
  }
});

// Message router for popup & content scripts
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'GET_MEDIA_LIST') {
    const tabId = msg.tabId ?? sender.tab?.id;
    if (tabId === undefined) {
      sendResponse({ items: [] });
      return false;
    }
    getTabMedia(tabId).then((items) => sendResponse({ items }));
    return true;
  }

  if (msg.type === 'CLEAR_MEDIA_LIST') {
    const tabId = msg.tabId ?? sender.tab?.id;
    if (tabId !== undefined) {
      saveTabMedia(tabId, []).then(() => sendResponse({ ok: true }));
      return true;
    }
    sendResponse({ ok: false });
    return false;
  }

  if (msg.type === 'ADD_DOM_MEDIA') {
    const tabId = sender.tab?.id;
    if (tabId !== undefined && Array.isArray(msg.items)) {
      Promise.all(
        msg.items.map((raw) => {
          const meta = detectMediaMeta(raw.url, raw.mime) || {
            category: raw.category || 'video',
            format: raw.format || 'MP4',
            ext: raw.ext || 'mp4'
          };
          return recordMediaItem(tabId, {
            url: raw.url,
            filename: raw.filename || extractFilenameFromUrl(raw.url, raw.ext || meta.ext),
            format: raw.format || meta.format,
            category: raw.category || meta.category,
            ext: raw.ext || meta.ext,
            size: raw.size || 0,
            isAdaptiveStream: false,
            source: 'dom'
          });
        })
      ).then(() => sendResponse({ ok: true }));
      return true;
    }
    sendResponse({ ok: false });
    return false;
  }

  if (msg.type === 'DOWNLOAD_MEDIA') {
    const { url, suggestedName, ext } = msg;
    if (!url) {
      sendResponse({ ok: false, error: 'URL kosong' });
      return false;
    }
    const filename = sanitizeFilename(suggestedName || 'video', ext || 'mp4');
    chrome.downloads.download(
      {
        url,
        filename,
        saveAs: true
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      }
    );
    return true;
  }

  if (msg.type === 'INCREMENT_AD_SKIP') {
    chrome.storage.local.get(['adsSkippedCount']).then((res) => {
      const next = (res.adsSkippedCount || 0) + 1;
      chrome.storage.local.set({ adsSkippedCount: next }).then(() => {
        sendResponse({ count: next });
      });
    });
    return true;
  }

  return false;
});
