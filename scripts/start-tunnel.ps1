$ErrorActionPreference = 'Stop'
$configPath = Join-Path $HOME '.cloudflared\agriconnentor-config.yml'
if (-not (Test-Path $configPath)) {
    throw "Cloudflare Tunnel config not found at $configPath. Copy cloudflare/tunnel-config.example.yml and configure your tunnel ID."
}
$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) {
    $fallback = Join-Path $env:LOCALAPPDATA 'Programs\cloudflared\cloudflared.exe'
    if (Test-Path $fallback) { $cloudflared = $fallback }
}
if (-not $cloudflared) {
    throw 'cloudflared executable was not found in PATH or %LOCALAPPDATA%\Programs\cloudflared.'
}
& $cloudflared tunnel --config $configPath run agriconnentor-origin
exit $LASTEXITCODE
