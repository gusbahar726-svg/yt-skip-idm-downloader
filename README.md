# YT AdSkipper & IDM Media Grabber (Chrome / Edge Extension)

Ekstensi browser (Manifest V3) untuk **otomatis skip iklan YouTube** sekaligus **mendeteksi & mengunduh berbagai format video/audio** di halaman web layaknya **IDM (Internet Download Manager)**.

## Fitur Utama

1. **YouTube Auto-Skip Iklan**
   - Otomatis klik tombol **Lewati Iklan (Skip Ad)** saat muncul.
   - Otomatis mute & mempercepat iklan yang tidak bisa di-skip, lalu mengembalikan volume dan kecepatan normal setelah iklan selesai.
   - Menyembunyikan banner iklan, overlay, dan slot iklan di beranda/sidebar YouTube.
   - Menghitung total iklan yang berhasil dilewati.

2. **Deteksi & Download Media Gaya IDM**
   - Mendeteksi otomatis berbagai jenis media melalui network sniffer (`webRequest`) & pemindaian DOM (`<video>`, `<audio>`, `<source>`):
     - **Video:** `MP4`, `WEBM`, `MKV`, `MOV`, `M4V`, `FLV`, `OGV`, `3GP`, `AVI`
     - **Audio:** `MP3`, `M4A`, `AAC`, `OGG`, `WAV`, `FLAC`, `OPUS`
     - **Stream Manifest:** `HLS (.m3u8)` & `DASH (.mpd)`
   - Menampilkan **tombol melayang ("Download Video")** di sudut kanan bawah halaman saat media terdeteksi, lengkap dengan ukuran file, badge format, tombol **Unduh**, dan **Salin URL**.
   - Dilengkapi filter kategori (`Semua`, `Video`, `Audio`, `Stream`) di popup ekstensi.
   - **Khusus YouTube Full HD / 4K / MP3:** Karena YouTube memisahkan stream video & audio resolusi tinggi (adaptive DASH), tersedia generator 1-klik perintah `yt-dlp` untuk langsung mengunduh & menggabungkan MP4 1080p, 720p, MKV 4K, atau MP3 Audio.

> **Catatan:** Ekstensi ini hanya mendeteksi media standar/non-DRM dan tidak melewati proteksi DRM (seperti Widevine pada konten berbayar).

## Cara Instalasi (Chrome / Edge / Brave)

1. Buka browser berbasis Chromium (Chrome, Edge, atau Brave).
2. Ketik `chrome://extensions/` di address bar lalu tekan **Enter**.
3. Aktifkan **Developer mode** (Mode pengembang) di pojok kanan atas.
4. Klik tombol **Load unpacked** (Muat yang belum dibuka paketnya).
5. Pilih folder `yt-skip-idm-downloader`.
6. Ekstensi siap digunakan! Sematkan (Pin) ikon ekstensi di toolbar agar mudah diakses.
