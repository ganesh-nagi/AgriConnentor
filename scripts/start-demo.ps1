$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$oldProfile = $env:SPRING_PROFILES_ACTIVE
$oldEnabled = $env:AGRICONNENTOR_DEMO_SEED_ENABLED
$oldPassword = $env:AGRI_DEMO_PASSWORD
$oldRotate = $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE
$oldSeedOnly = $env:AGRICONNENTOR_DEMO_SEED_ONLY
$secureDemoPassword = Read-Host 'Choose a local demo password (10-72 UTF-8 bytes)' -AsSecureString
$passwordPointer = [IntPtr]::Zero
$demoPasswordText = $null
try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureDemoPassword)
    $demoPasswordText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    if ([Text.Encoding]::UTF8.GetByteCount($demoPasswordText) -lt 10 -or [Text.Encoding]::UTF8.GetByteCount($demoPasswordText) -gt 72) {
        throw 'The demo password must be between 10 and 72 UTF-8 bytes.'
    }
    $env:SPRING_PROFILES_ACTIVE = 'local,demo'
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = 'true'
    Remove-Item Env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE -ErrorAction SilentlyContinue
    Remove-Item Env:AGRICONNENTOR_DEMO_SEED_ONLY -ErrorAction SilentlyContinue
    $env:AGRI_DEMO_PASSWORD = $demoPasswordText
    Push-Location $backendRoot
    try { & .\mvnw.cmd clean spring-boot:run; exit $LASTEXITCODE }
    finally { Pop-Location }
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $demoPasswordText = $null
    $env:SPRING_PROFILES_ACTIVE = $oldProfile
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = $oldEnabled
    $env:AGRI_DEMO_PASSWORD = $oldPassword
    $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE = $oldRotate
    $env:AGRICONNENTOR_DEMO_SEED_ONLY = $oldSeedOnly
    if ($secureDemoPassword) { $secureDemoPassword.Dispose() }
}
