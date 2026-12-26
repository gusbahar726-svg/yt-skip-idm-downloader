/**
 * IDM-Style Media Grabber & Floating Download Bar Content Script
 * Memindai elemen <video>, <audio>, <source> di halaman web dan menampilkan
 * tombol download melayang seperti IDM.
 */

(function () {
  'use strict';

  // Hanya jalankan di top-level frame agar tidak muncul tombol ganda di iframe
  if (window.top !== window.self) return;

  let showOverlay = true;
  let overlayDismissed = false;
  let detectedMedia = [];
  let rootEl = null;
  let panelOpen = false;

  function isYouTubeVideoPage() {
    return (
      location.hostname.includes('youtube.com') &&
      (location.pathname === '/watch' || location.pathname.startsWith('/shorts/'))
    );
  }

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

  function getPageTitle() {
    return (document.title || 'video')
      .replace(/\s*-\s*YouTube$/i, '')
      .trim();
  }

  function scanDomMedia() {
    const found = [];
    const seen = new Set();

    const addUrl = (url, category, mime) => {
      if (!url || url.startsWith('blob:') || url.startsWith('data:') || seen.has(url)) return;
      try {
        const abs = new URL(url, location.href).href;
        seen.add(abs);
        found.push({
          url: abs,
          filename: getPageTitle(),
          category,
          mime: mime || ''
        });
      } catch {
        // ignore invalid URL
      }
    };

    document.querySelectorAll('video').forEach((v) => {
      if (v.currentSrc) addUrl(v.currentSrc, 'video', '');
      if (v.src) addUrl(v.src, 'video', '');
      v.querySelectorAll('source').forEach((s) => {
        if (s.src) addUrl(s.src, 'video', s.type || '');
      });
    });

    document.querySelectorAll('audio').forEach((a) => {
      if (a.currentSrc) addUrl(a.currentSrc, 'audio', '');
      if (a.src) addUrl(a.src, 'audio', '');
      a.querySelectorAll('source').forEach((s) => {
        if (s.src) addUrl(s.src, 'audio', s.type || '');
      });
    });

    if (found.length > 0) {
      chrome.runtime.sendMessage({ type: 'ADD_DOM_MEDIA', items: found }).catch(() => {});
    }
  }

  function buildYtDlpCommand(preset) {
    const url = location.href;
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

  function copyToClipboard(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      if (btn) {
        const prev = btn.textContent;
        btn.textContent = 'Tersalin!';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1500);
      }
    }).catch(() => {});
  }

  function renderOverlay() {
    const shouldShow = showOverlay && !overlayDismissed && (detectedMedia.length > 0 || isYouTubeVideoPage());

    if (!shouldShow) {
      if (rootEl) {
        rootEl.remove();
        rootEl = null;
      }
      return;
    }

    if (!rootEl) {
      rootEl = document.createElement('div');
      rootEl.id = 'yt-idm-root';
      document.body.appendChild(rootEl);
    }

    const ytMode = isYouTubeVideoPage();
    const count = detectedMedia.length;

    rootEl.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = `yt-idm-panel${panelOpen ? '' : ' hidden'}`;

    // Header
    const header = document.createElement('div');
    header.className = 'yt-idm-header';
    header.innerHTML = `<span>Media Terdeteksi (${count})</span>`;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'yt-idm-close';
    closeBtn.title = 'Sembunyikan di halaman ini';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      overlayDismissed = true;
      renderOverlay();
    });
    header.appendChild(closeBtn);
    panel.appendChild(header);

    // Media list
    const listEl = document.createElement('div');
    listEl.className = 'yt-idm-list';

    if (detectedMedia.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'yt-idm-empty';
      empty.textContent = ytMode
        ? 'Putar video untuk mendeteksi stream, atau gunakan opsi format YouTube di bawah.'
        : 'Belum ada media terdeteksi.';
      listEl.appendChild(empty);
    } else {
      detectedMedia.slice(0, 15).forEach((item) => {
        const row = document.createElement('div');
        row.className = 'yt-idm-item';

        const info = document.createElement('div');
        info.className = 'yt-idm-info';

        const title = document.createElement('div');
        title.className = 'yt-idm-title';
        title.title = item.url;
        title.textContent = item.filename || getPageTitle();

        const meta = document.createElement('div');
        meta.className = 'yt-idm-meta';

        const tag = document.createElement('span');
        tag.className = `yt-idm-tag ${item.category || 'video'}`;
        tag.textContent = item.format || 'MEDIA';

        const size = document.createElement('span');
        size.textContent = formatBytes(item.size);

        meta.appendChild(tag);
        meta.appendChild(size);
        info.appendChild(title);
        info.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'yt-idm-actions';

        const dlBtn = document.createElement('button');
        dlBtn.className = 'yt-idm-btn';
        dlBtn.textContent = 'Unduh';
        dlBtn.addEventListener('click', () => {
          chrome.runtime.sendMessage({
            type: 'DOWNLOAD_MEDIA',
            url: item.url,
            suggestedName: getPageTitle(),
            ext: item.ext || 'mp4'
          });
        });

        const copyBtn = document.createElement('button');
        copyBtn.className = 'yt-idm-btn secondary';
        copyBtn.textContent = 'URL';
        copyBtn.title = 'Salin link media';
        copyBtn.addEventListener('click', () => copyToClipboard(item.url, copyBtn));

        actions.appendChild(dlBtn);
        actions.appendChild(copyBtn);

        row.appendChild(info);
        row.appendChild(actions);
        listEl.appendChild(row);
      });
    }
    panel.appendChild(listEl);

    // YouTube Download (via YT-IDM Helper)
    if (ytMode) {
      const ytBox = document.createElement('div');
      ytBox.className = 'yt-idm-ytdlp';

      const ytTitle = document.createElement('div');
      ytTitle.className = 'yt-idm-ytdlp-title';
      ytTitle.textContent = 'Download YouTube (MP4 / MP3):';

      const ytRow = document.createElement('div');
      ytRow.className = 'yt-idm-ytdlp-row';

      const select = document.createElement('select');
      select.className = 'yt-idm-select';
      select.innerHTML = `
        <option value="mp4_1080">MP4 1080p (Video + Audio)</option>
        <option value="mp4_720">MP4 720p (Video + Audio)</option>
        <option value="mp3">MP3 Audio Terbaik</option>
        <option value="webm_best">MKV Kualitas Tertinggi (4K)</option>
      `;

      const dlYtBtn = document.createElement('button');
      dlYtBtn.className = 'yt-idm-btn';
      dlYtBtn.textContent = 'Unduh';
      dlYtBtn.addEventListener('click', () => {
        const protocolUrl = `ytidm://download?format=${encodeURIComponent(select.value)}&url=${encodeURIComponent(location.href)}`;
        window.location.href = protocolUrl;
      });

      const copyCmdBtn = document.createElement('button');
      copyCmdBtn.className = 'yt-idm-btn secondary';
      copyCmdBtn.textContent = 'Salin';
      copyCmdBtn.title = 'Salin perintah yt-dlp manual';
      copyCmdBtn.addEventListener('click', () => {
        copyToClipboard(buildYtDlpCommand(select.value), copyCmdBtn);
      });

      ytRow.appendChild(select);
      ytRow.appendChild(dlYtBtn);
      ytRow.appendChild(copyCmdBtn);
      ytBox.appendChild(ytTitle);
      ytBox.appendChild(ytRow);
      panel.appendChild(ytBox);
    }

    // Floating Action Button
    const fab = document.createElement('button');
    fab.className = 'yt-idm-fab';
    fab.innerHTML = `<span>⬇ Download Video</span><span class="yt-idm-badge">${count}</span>`;
    fab.addEventListener('click', () => {
      panelOpen = !panelOpen;
      panel.classList.toggle('hidden', !panelOpen);
    });

    rootEl.appendChild(panel);
    rootEl.appendChild(fab);
  }

  function refreshFromBackground() {
    chrome.runtime.sendMessage({ type: 'GET_MEDIA_LIST' }, (res) => {
      if (chrome.runtime.lastError) return;
      if (res && Array.isArray(res.items)) {
        detectedMedia = res.items;
        renderOverlay();
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'MEDIA_LIST_UPDATED') {
      detectedMedia = msg.items || [];
      renderOverlay();
    }
  });

  // Terima daftar format langsung dari yt-page-bridge.js (MAIN world)
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'YT_IDM_BRIDGE') return;
    if (Array.isArray(event.data.items) && event.data.items.length > 0) {
      chrome.runtime.sendMessage({ type: 'ADD_DOM_MEDIA', items: event.data.items }).catch(() => {});
    }
  });

  chrome.storage.local.get(['showIdmOverlay'], (res) => {
    showOverlay = res.showIdmOverlay !== false;
    scanDomMedia();
    refreshFromBackground();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.showIdmOverlay) {
      showOverlay = changes.showIdmOverlay.newValue;
      overlayDismissed = false;
      renderOverlay();
    }
  });

  // Pindai ulang DOM secara berkala (untuk SPA seperti YouTube atau lazy-loaded video)
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      overlayDismissed = false;
      panelOpen = false;
      scanDomMedia();
      refreshFromBackground();
    } else {
      scanDomMedia();
    }
  }, 2500);
})();
