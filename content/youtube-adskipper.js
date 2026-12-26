/**
 * YouTube Ad Skipper Content Script
 * Otomatis klik tombol "Lewati Iklan", mempercepat/mute iklan tak bisa di-skip,
 * dan menyembunyikan banner/overlay iklan di YouTube.
 */

(function () {
  'use strict';

  const BANNER_STYLE_ID = 'yt-adskipper-banner-css';
  const BANNER_CSS = `
    .ytp-ad-overlay-container,
    .ytp-ad-message-container,
    #player-ads,
    #masthead-ad,
    ytd-ad-slot-renderer,
    ytd-banner-promo-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-display-ad-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-companion-slot-renderer,
    ytd-action-companion-ad-renderer,
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"] {
      display: none !important;
    }
  `;

  let settings = {
    autoSkipAds: true,
    hideAdBanners: true
  };

  let inAdState = false;
  let savedMuted = false;
  let savedPlaybackRate = 1;
  let lastCountedAdTime = 0;

  function applyBannerCss() {
    const existing = document.getElementById(BANNER_STYLE_ID);
    if (settings.hideAdBanners) {
      if (!existing) {
        const style = document.createElement('style');
        style.id = BANNER_STYLE_ID;
        style.textContent = BANNER_CSS;
        (document.head || document.documentElement).appendChild(style);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  function recordAdSkip() {
    const now = Date.now();
    // Debounce 4 detik agar 1 iklan tidak terhitung berkali-kali
    if (now - lastCountedAdTime < 4000) return;
    lastCountedAdTime = now;
    chrome.runtime.sendMessage({ type: 'INCREMENT_AD_SKIP' }).catch(() => {});
  }

  function trySkipAds() {
    if (!settings.autoSkipAds) return;

    // 1. Tutup overlay iklan jika muncul
    const closeOverlayBtn = document.querySelector('.ytp-ad-overlay-close-button');
    if (closeOverlayBtn) {
      closeOverlayBtn.click();
    }

    // 2. Cari dan klik tombol Skip Ad (mendukung versi UI YouTube lama & baru)
    const skipSelectors = [
      '.ytp-skip-ad-button',
      '.ytp-ad-skip-button',
      '.ytp-ad-skip-button-modern',
      '.ytp-skip-ad-button__text',
      'button[id^="skip-button"]'
    ];
    for (const sel of skipSelectors) {
      const btn = document.querySelector(sel);
      if (btn && btn.offsetParent !== null) {
        btn.click();
        recordAdSkip();
        break;
      }
    }

    // 3. Tangani video iklan yang sedang berjalan (mute + percepat + lompat ke akhir)
    const player = document.querySelector('.html5-video-player');
    const video = document.querySelector('video.html5-main-video');
    if (!player || !video) return;

    const isAdShowing =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting');

    if (isAdShowing) {
      if (!inAdState) {
        inAdState = true;
        savedMuted = video.muted;
        savedPlaybackRate = video.playbackRate || 1;
      }

      // Mute & percepat iklan
      video.muted = true;
      if (video.playbackRate < 16) {
        try {
          video.playbackRate = 16;
        } catch {
          // ignore browser playbackRate limits
        }
      }

      // Lompat ke akhir durasi iklan jika durasi valid
      if (Number.isFinite(video.duration) && video.duration > 0.5 && video.currentTime < video.duration - 0.3) {
        try {
          video.currentTime = video.duration - 0.1;
          recordAdSkip();
        } catch {
          // ignore seek errors
        }
      }
    } else if (inAdState) {
      // Iklan selesai — kembalikan pengaturan suara & kecepatan asli user
      inAdState = false;
      video.muted = savedMuted;
      try {
        video.playbackRate = savedPlaybackRate || 1;
      } catch {
        // ignore
      }
    }
  }

  // Muat pengaturan awal
  chrome.storage.local.get(['autoSkipAds', 'hideAdBanners'], (res) => {
    settings.autoSkipAds = res.autoSkipAds !== false;
    settings.hideAdBanners = res.hideAdBanners !== false;
    applyBannerCss();
    trySkipAds();
  });

  // Dengarkan perubahan pengaturan real-time dari popup
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.autoSkipAds) {
      settings.autoSkipAds = changes.autoSkipAds.newValue;
    }
    if (changes.hideAdBanners) {
      settings.hideAdBanners = changes.hideAdBanners.newValue;
      applyBannerCss();
    }
  });

  // Pantau perubahan DOM YouTube
  const observer = new MutationObserver(() => {
    trySkipAds();
  });

  function startObserver() {
    applyBannerCss();
    const target = document.body || document.documentElement;
    if (target) {
      observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }

  // Fallback interval ringan
  setInterval(trySkipAds, 400);
})();
