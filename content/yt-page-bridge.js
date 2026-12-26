/**
 * YouTube Page Bridge (MAIN world)
 * Membaca daftar format video/audio langsung (non-DRM) yang sudah tersedia di player YouTube
 * lalu mengirimkannya ke content script media-grabber.
 */

(function () {
  'use strict';

  let lastVideoId = '';

  function collectFormats() {
    let pr = null;
    try {
      const player = document.getElementById('movie_player');
      if (player && typeof player.getPlayerResponse === 'function') {
        pr = player.getPlayerResponse();
      }
    } catch {
      // ignore
    }

    if (!pr || !pr.streamingData) {
      pr = window.ytInitialPlayerResponse || null;
    }

    if (!pr || !pr.streamingData) return;

    const videoId = pr.videoDetails?.videoId || location.href;
    const title = pr.videoDetails?.title || document.title.replace(/\s*-\s*YouTube$/i, '').trim();

    const rawFormats = [
      ...(Array.isArray(pr.streamingData.formats) ? pr.streamingData.formats : []),
      ...(Array.isArray(pr.streamingData.adaptiveFormats) ? pr.streamingData.adaptiveFormats : [])
    ];

    const items = [];
    for (const f of rawFormats) {
      // Hanya ambil stream langsung yang memiliki URL publik (tanpa DRM/cipher)
      if (!f || !f.url) continue;

      const mime = (f.mimeType || '').split(';')[0].trim().toLowerCase();
      const isAudio = mime.startsWith('audio/');
      const isProgressive = !isAudio && Boolean(f.audioQuality || f.audioChannels);
      const ext = mime.includes('webm') ? 'webm' : isAudio ? 'm4a' : 'mp4';

      let formatLabel = '';
      if (isAudio) {
        const kbps = f.bitrate ? `${Math.round(f.bitrate / 1000)}k` : '';
        formatLabel = `${ext.toUpperCase()} Audio${kbps ? ` ${kbps}` : ''}`;
      } else {
        const quality = f.qualityLabel || (f.height ? `${f.height}p` : 'Video');
        formatLabel = `${ext.toUpperCase()} ${quality}${isProgressive ? ' (Video+Audio)' : ' (Video)'}`;
      }

      const size = parseInt(f.contentLength || '0', 10) || 0;
      items.push({
        url: f.url,
        filename: `${title} - ${formatLabel}.${ext}`,
        format: formatLabel,
        category: isAudio ? 'audio' : 'video',
        ext,
        mime,
        size
      });
    }

    if (items.length > 0 && videoId !== lastVideoId) {
      lastVideoId = videoId;
      window.postMessage({ source: 'YT_IDM_BRIDGE', items }, '*');
    }
  }

  // Jalankan saat halaman dimuat dan saat navigasi SPA YouTube
  setTimeout(collectFormats, 1200);
  setInterval(() => {
    const currentId = new URLSearchParams(location.search).get('v') || location.pathname;
    if (currentId !== lastVideoId) {
      collectFormats();
    }
  }, 2000);

  window.addEventListener('yt-navigate-finish', () => {
    lastVideoId = '';
    setTimeout(collectFormats, 1000);
  });
})();
