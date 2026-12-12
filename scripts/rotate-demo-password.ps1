$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$oldProfile = $env:SPRING_PROFILES_ACTIVE
$oldEnabled = $env:AGRICONNENTOR_DEMO_SEED_ENABLED
$oldPassword = $env:AGRI_DEMO_PASSWORD
$oldRotate = $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE
$oldServerPort = $env:SERVER_PORT
$previousErrorActionPreference = $ErrorActionPreference
$securePassword = Read-Host 'Choose a new local demo password (10-72 UTF-8 bytes)' -AsSecureString
$passwordPointer = [IntPtr]::Zero
$passwordText = $null
$locationPushed = $false

try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $passwordText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $passwordBytes = [Text.Encoding]::UTF8.GetByteCount($passwordText)
    if ($passwordBytes -lt 10 -or $passwordBytes -gt 72) {
        throw 'The demo password must be between 10 and 72 UTF-8 bytes.'
    }

    $env:SPRING_PROFILES_ACTIVE = 'local,demo'
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = 'true'
    $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE = 'true'
    $env:AGRI_DEMO_PASSWORD = $passwordText
    $env:SERVER_PORT = '0'
    Push-Location $backendRoot
    $locationPushed = $true
    # The demo runner closes the context after the one-time update; port 0 avoids
    # colliding with an already-running local demo backend.
    $ErrorActionPreference = 'Continue'
    # Remove stale/incomplete incremental output before starting the application.
    & .\mvnw.cmd -B "-Dstyle.color=never" "-Dspring-boot.run.fork=true" clean spring-boot:run
    $mavenExitCode = $LASTEXITCODE
    $ErrorActionPreference = $previousErrorActionPreference
    if ($mavenExitCode -ne 0) {
        throw "Demo password rotation failed with Maven exit code $mavenExitCode."
    }
    Write-Output 'The 40 seeded demo account passwords were rotated.'
}
finally {
    if ($locationPushed) { Pop-Location }
    $ErrorActionPreference = $previousErrorActionPreference
    $env:SPRING_PROFILES_ACTIVE = $oldProfile
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = $oldEnabled
    $env:AGRI_DEMO_PASSWORD = $oldPassword
    $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE = $oldRotate
    $env:SERVER_PORT = $oldServerPort
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $passwordText = $null
    if ($securePassword) { $securePassword.Dispose() }
}
