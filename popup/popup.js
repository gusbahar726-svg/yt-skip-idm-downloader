/**
 * Popup Controller - YT AdSkipper & IDM Media Grabber
 */

let currentTab = null;
let allMedia = [];
let activeFilter = 'all';

const els = {
  adsCount: document.getElementById('adsCount'),
  toggleAutoSkip: document.getElementById('toggleAutoSkip'),
  toggleHideBanners: document.getElementById('toggleHideBanners'),
  toggleOverlay: document.getElementById('toggleOverlay'),
  ytPresetCard: document.getElementById('ytPresetCard'),
  ytFormatSelect: document.getElementById('ytFormatSelect'),
  downloadYtHelperBtn: document.getElementById('downloadYtHelperBtn'),
  copyYtDlpBtn: document.getElementById('copyYtDlpBtn'),
  mediaCount: document.getElementById('mediaCount'),
  clearListBtn: document.getElementById('clearListBtn'),
  filterTabs: document.getElementById('filterTabs'),
  mediaList: document.getElementById('mediaList')
};

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return 'Stream';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function getCleanTabTitle() {
  return ((currentTab && currentTab.title) || 'video')
    .replace(/\s*-\s*YouTube$/i, '')
    .trim();
}

function buildYtDlpCommand(url, preset) {
  switch (preset) {
    case 'mp4_1080':
      return `yt-dlp -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b" --merge-output-format mp4 "${url}"`;
    case 'mp4_720':
      return `yt-dlp -f "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b" --merge-output-format mp4 "${url}"`;
    case 'mp3':
      return `yt-dlp -x --audio-format mp3 --audio-quality 0 "${url}"`;
    case 'webm_best':
      return `yt-dlp -f "bv*+ba/b" --merge-output-format mkv "${url}"`;
    default:
      return `yt-dlp -f "bv*+ba/b" --merge-output-format mp4 "${url}"`;
  }
}

function renderMediaList() {
  const filtered =
    activeFilter === 'all'
      ? allMedia
      : allMedia.filter((item) => item.category === activeFilter);

  els.mediaCount.textContent = String(allMedia.length);
  els.mediaList.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent =
      allMedia.length === 0
        ? 'Putar video/audio di halaman ini untuk mendeteksi file media (MP4, WebM, MP3, M3U8, dll).'
        : `Tidak ada media dengan kategori "${activeFilter}".`;
    els.mediaList.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'media-item';

    const info = document.createElement('div');
    info.className = 'media-info';

    const name = document.createElement('div');
    name.className = 'media-name';
    name.title = item.url;
    name.textContent = item.filename || getCleanTabTitle();

    const meta = document.createElement('div');
    meta.className = 'media-meta';

    const badge = document.createElement('span');
    badge.className = `badge ${item.category || 'video'}`;
    badge.textContent = item.format || 'MEDIA';

    const size = document.createElement('span');
    size.textContent = formatBytes(item.size);

    meta.appendChild(badge);
    meta.appendChild(size);

    info.appendChild(name);
    info.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'media-actions';

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn primary';
    dlBtn.textContent = 'Unduh';
    dlBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage(
        {
          type: 'DOWNLOAD_MEDIA',
          url: item.url,
          suggestedName: getCleanTabTitle(),
          ext: item.ext || 'mp4'
        },
        (res) => {
          if (res && res.ok) {
            dlBtn.textContent = 'Dimulai';
            setTimeout(() => (dlBtn.textContent = 'Unduh'), 1500);
          }
        }
      );
    });

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn';
    copyBtn.textContent = 'URL';
    copyBtn.title = 'Salin link media';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(item.url).then(() => {
        copyBtn.textContent = 'OK!';
        setTimeout(() => (copyBtn.textContent = 'URL'), 1200);
      });
    });

    actions.appendChild(dlBtn);
    actions.appendChild(copyBtn);

    row.appendChild(info);
    row.appendChild(actions);
    els.mediaList.appendChild(row);
  });
}

async function init() {
  // 1. Muat pengaturan & statistik
  const stored = await chrome.storage.local.get([
    'autoSkipAds',
    'hideAdBanners',
    'showIdmOverlay',
    'adsSkippedCount'
  ]);

  els.toggleAutoSkip.checked = stored.autoSkipAds !== false;
  els.toggleHideBanners.checked = stored.hideAdBanners !== false;
  els.toggleOverlay.checked = stored.showIdmOverlay !== false;
  els.adsCount.textContent = String(stored.adsSkippedCount || 0);

  // 2. Event listener untuk toggle
  els.toggleAutoSkip.addEventListener('change', () => {
    chrome.storage.local.set({ autoSkipAds: els.toggleAutoSkip.checked });
  });
  els.toggleHideBanners.addEventListener('change', () => {
    chrome.storage.local.set({ hideAdBanners: els.toggleHideBanners.checked });
  });
  els.toggleOverlay.addEventListener('change', () => {
    chrome.storage.local.set({ showIdmOverlay: els.toggleOverlay.checked });
  });

  // 3. Filter tabs
  els.filterTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    els.filterTabs.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    btn.classList.add('active');
    activeFilter = btn.dataset.filter;
    renderMediaList();
  });

  // 4. Ambil tab aktif & daftar media
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab || null;

  if (currentTab && currentTab.url) {
    const isYtVideo =
      currentTab.url.includes('youtube.com/watch') ||
      currentTab.url.includes('youtube.com/shorts/');
    if (isYtVideo) {
      els.ytPresetCard.classList.remove('hidden');
      els.downloadYtHelperBtn.addEventListener('click', () => {
        const format = els.ytFormatSelect.value;
        const protocolUrl = `ytidm://download?format=${encodeURIComponent(format)}&url=${encodeURIComponent(currentTab.url)}`;
        chrome.tabs.update(currentTab.id, { url: protocolUrl }).catch(() => {
          window.open(protocolUrl, '_self');
        });
      });
      els.copyYtDlpBtn.addEventListener('click', () => {
        const cmd = buildYtDlpCommand(currentTab.url, els.ytFormatSelect.value);
        navigator.clipboard.writeText(cmd).then(() => {
          els.copyYtDlpBtn.textContent = 'OK!';
          setTimeout(() => (els.copyYtDlpBtn.textContent = 'Salin'), 1500);
        });
      });
    }

    chrome.runtime.sendMessage({ type: 'GET_MEDIA_LIST', tabId: currentTab.id }, (res) => {
      if (res && Array.isArray(res.items)) {
        allMedia = res.items;
        renderMediaList();
      }
    });
  }

  // 5. Tombol bersihkan
  els.clearListBtn.addEventListener('click', () => {
    if (!currentTab) return;
    chrome.runtime.sendMessage({ type: 'CLEAR_MEDIA_LIST', tabId: currentTab.id }, () => {
      allMedia = [];
      renderMediaList();
    });
  });
}

init();
