$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$previousProfile = $env:SPRING_PROFILES_ACTIVE

try {
    $env:SPRING_PROFILES_ACTIVE = 'local'
    Push-Location $backendRoot
    try {
        & .\mvnw.cmd spring-boot:run
        exit $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
}
finally {
    $env:SPRING_PROFILES_ACTIVE = $previousProfile
}
