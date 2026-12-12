$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$frontendRoot = Join-Path $repoRoot 'frontend'

Push-Location $frontendRoot
try {
    npm run dev
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
