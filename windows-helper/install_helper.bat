@echo off
title Instalasi YT-IDM Helper (Windows)
echo ============================================================
echo   Instalasi YT-IDM Helper untuk Ekstensi Chrome / Edge
echo ============================================================
echo.

set "HELPER_DIR=%~dp0"
set "PS_SCRIPT=%HELPER_DIR%yt_idm_downloader.ps1"

if not exist "%PS_SCRIPT%" (
  echo [ERROR] File yt_idm_downloader.ps1 tidak ditemukan di folder ini!
  pause
  exit /b 1
)

echo [1/3] Memeriksa yt-dlp...
where yt-dlp >nul 2>nul
if %errorlevel% neq 0 (
  echo yt-dlp belum terpasang. Memasang yt-dlp lewat winget...
  winget install --id yt-dlp.yt-dlp -e --accept-source-agreements --accept-package-agreements
) else (
  echo yt-dlp sudah terpasang.
)

echo.
echo [2/3] Memeriksa ffmpeg (untuk gabung video HD + audio)...
where ffmpeg >nul 2>nul
if %errorlevel% neq 0 (
  echo ffmpeg belum terpasang. Memasang ffmpeg lewat winget...
  winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
) else (
  echo ffmpeg sudah terpasang.
)

echo.
echo [3/3] Mendaftarkan protokol ytidm:// ke Windows (tanpa butuh Admin)...
reg add "HKCU\Software\Classes\ytidm" /ve /d "URL:YT-IDM Downloader Protocol" /f >nul
reg add "HKCU\Software\Classes\ytidm" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\ytidm\shell\open\command" /ve /d "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%PS_SCRIPT%\" \"%%1\"" /f >nul

echo.
echo ============================================================
echo   SELESAI! YT-IDM Helper siap digunakan.
echo   Sekarang kamu bisa klik tombol "Unduh Video" di ekstensi!
echo   File hasil download otomatis masuk ke folder Downloads.
echo ============================================================
echo.
pause
