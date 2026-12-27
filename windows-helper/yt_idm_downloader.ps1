param(
  [Parameter(Mandatory = $true)]
  [string]$ProtocolUri
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  YT-IDM Downloader Helper" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# Pastikan PATH menyertakan lokasi winget links
$wingetLinks = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links"
if ((Test-Path $wingetLinks) -and ($env:Path -notlike "*$wingetLinks*")) {
  $env:Path = "$wingetLinks;$env:Path"
}

# Parse parameter dari ytidm://download?format=... atau ytidm://download/?format=... (Chrome menambahkan '/')
$cleanUri = $ProtocolUri.Trim()
if ($cleanUri -notmatch '^ytidm://download/?\?(.+)$') {
  Write-Host "[ERROR] Format URI tidak valid: $cleanUri" -ForegroundColor Red
  Read-Host "Tekan Enter untuk menutup"
  exit 1
}

$queryString = $Matches[1]
$params = @{}
foreach ($pair in $queryString.Split('&')) {
  $kv = $pair.Split('=', 2)
  if ($kv.Count -eq 2) {
    $k = [System.Uri]::UnescapeDataString($kv[0])
    $v = [System.Uri]::UnescapeDataString($kv[1])
    $params[$k] = $v
  }
}

$format = $params["format"]
$targetUrl = $params["url"]

# Validasi ketat URL (hanya http/https)
$parsedUri = $null
if ([string]::IsNullOrWhiteSpace($targetUrl) -or -not [System.Uri]::TryCreate($targetUrl, [System.UriKind]::Absolute, [ref]$parsedUri)) {
  Write-Host "[ERROR] URL video tidak valid." -ForegroundColor Red
  Read-Host "Tekan Enter untuk menutup"
  exit 1
}
if ($parsedUri.Scheme -ne "https" -and $parsedUri.Scheme -ne "http") {
  Write-Host "[ERROR] Hanya URL http/https yang diizinkan." -ForegroundColor Red
  Read-Host "Tekan Enter untuk menutup"
  exit 1
}

# Pastikan yt-dlp tersedia
$ytdlpCmd = Get-Command yt-dlp -ErrorAction SilentlyContinue
if (-not $ytdlpCmd) {
  Write-Host "[ERROR] yt-dlp belum ditemukan. Jalankan install_helper.bat terlebih dahulu." -ForegroundColor Red
  Read-Host "Tekan Enter untuk menutup"
  exit 1
}

$downloadsDir = Join-Path $env:USERPROFILE "Downloads"
if (-not (Test-Path $downloadsDir)) {
  New-Item -ItemType Directory -Path $downloadsDir | Out-Null
}
$outputTemplate = Join-Path $downloadsDir "%(title)s.%(ext)s"

# Whitelist format secara ketat
$ytdlpArgs = @("--no-playlist", "-o", $outputTemplate)
switch ($format) {
  "mp4_1080" {
    Write-Host "Format : MP4 1080p (Video + Audio)" -ForegroundColor Yellow
    $ytdlpArgs += @("-f", "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b", "--merge-output-format", "mp4")
  }
  "mp4_720" {
    Write-Host "Format : MP4 720p (Video + Audio)" -ForegroundColor Yellow
    $ytdlpArgs += @("-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b", "--merge-output-format", "mp4")
  }
  "mp3" {
    Write-Host "Format : MP3 Audio Terbaik" -ForegroundColor Yellow
    $ytdlpArgs += @("-x", "--audio-format", "mp3", "--audio-quality", "0")
  }
  "webm_best" {
    Write-Host "Format : MKV Kualitas Tertinggi (4K)" -ForegroundColor Yellow
    $ytdlpArgs += @("-f", "bv*+ba/b", "--merge-output-format", "mkv")
  }
  default {
    Write-Host "Format : MP4 Terbaik (Video + Audio)" -ForegroundColor Yellow
    $ytdlpArgs += @("-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b", "--merge-output-format", "mp4")
  }
}

$ytdlpArgs += @("--", $parsedUri.AbsoluteUri)

Write-Host "URL    : $($parsedUri.AbsoluteUri)" -ForegroundColor Gray
Write-Host "Simpan : $downloadsDir" -ForegroundColor Gray
Write-Host ""
Write-Host "Sedang mengunduh..." -ForegroundColor Green

& $ytdlpCmd.Source @ytdlpArgs

if ($LASTEXITCODE -eq 0) {
  Write-Host ""
  Write-Host "[SUKSES] Download selesai! File tersimpan di: $downloadsDir" -ForegroundColor Green
  Start-Sleep -Seconds 3
} else {
  Write-Host ""
  Write-Host "[GAGAL] Proses download gagal (kode: $LASTEXITCODE)." -ForegroundColor Red
  Read-Host "Tekan Enter untuk menutup"
}
