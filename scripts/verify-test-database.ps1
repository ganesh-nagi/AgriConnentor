param(
    [string[]]$MavenArguments = @()
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$testConfigPath = Join-Path $backendRoot 'src\test\resources\application-test.yml'
$testConfig = Get-Content -LiteralPath $testConfigPath -Raw

if ($testConfig -notmatch '(?m)^\s{4}url:\s*jdbc:postgresql://localhost:5432/agriconnentor_test\s*$' -or
    $testConfig -notmatch '(?m)^\s{4}username:\s*agriconnentor_test\s*$' -or
    $testConfig -notmatch '(?m)^\s{4}password:\s*\$\{TEST_DB_PASSWORD\}\s*$') {
    throw 'Test profile must pin localhost:5432/agriconnentor_test and its dedicated user/password variable.'
}

$credentialPath = Join-Path $env:LOCALAPPDATA 'AgriConnentor\test-db-password.dpapi'
$securePassword = $null
$dpapiUnavailable = $false

if (Test-Path -LiteralPath $credentialPath -PathType Leaf) {
    try {
        $encryptedCredential = (Get-Content -LiteralPath $credentialPath -Raw -ErrorAction Stop).Trim()
        if ([string]::IsNullOrWhiteSpace($encryptedCredential)) {
            throw 'Encrypted credential file is empty.'
        }
        # ConvertTo-SecureString without -Key uses Windows DPAPI for the current user.
        $securePassword = ConvertTo-SecureString -String $encryptedCredential -ErrorAction Stop
    }
    catch {
        # Do not echo the encrypted blob or exception text; use the approved masked fallback.
        $securePassword = $null
        $dpapiUnavailable = $true
    }
}
else {
    $dpapiUnavailable = $true
}

if ($null -eq $securePassword) {
    if ($dpapiUnavailable) {
        Write-Output 'DPAPI credential was unavailable to this Windows user; using the masked password prompt.'
    }
    $securePassword = Read-Host 'Test database password for agriconnentor_test' -AsSecureString
}

if ($securePassword.Length -eq 0) {
    throw 'A test database password is required.'
}

$passwordPointer = [IntPtr]::Zero
$plainPassword = $null
$previousPgPassword = $env:PGPASSWORD
$previousTestPassword = $env:TEST_DB_PASSWORD
$previousErrorActionPreference = $ErrorActionPreference
$locationPushed = $false
$mavenOutput = $null

try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:PGPASSWORD = $plainPassword
    $env:TEST_DB_PASSWORD = $plainPassword

    $identity = & psql -X -qAt -w -h localhost -p 5432 -U agriconnentor_test -d agriconnentor_test -v ON_ERROR_STOP=1 -c "SELECT current_database() || '|' || current_user;"
    $psqlExitCode = $LASTEXITCODE
    if ($psqlExitCode -ne 0) {
        throw "Test database identity check failed with psql exit code $psqlExitCode. No migrations or tests were run."
    }
    if (($identity | Out-String).Trim() -cne 'agriconnentor_test|agriconnentor_test') {
        throw 'Connected identity did not match agriconnentor_test|agriconnentor_test. No migrations or tests were run.'
    }
    Write-Output 'Test database identity verified: agriconnentor_test / agriconnentor_test.'

    Push-Location $backendRoot
    $locationPushed = $true
    # Native stderr becomes NativeCommandError records in Windows PowerShell 5.
    # Keep those records non-terminating and capture them with stdout; the actual
    # Maven exit code below remains the verification result.
    $ErrorActionPreference = 'Continue'
    $mavenOutput = & .\mvnw.cmd -B "-Dstyle.color=never" clean verify @MavenArguments 2>&1
    $mavenExitCode = $LASTEXITCODE
    $ErrorActionPreference = $previousErrorActionPreference
    foreach ($line in $mavenOutput) {
        $summaryLine = [string]$line
        if ($summaryLine -match '^\[INFO\] (BUILD SUCCESS|BUILD FAILURE|Tests run:|Reactor Summary)') {
            Write-Output $summaryLine
        }
    }
    Write-Output "Maven clean verify exit code: $mavenExitCode"
    exit $mavenExitCode
}
finally {
    if ($locationPushed) {
        Pop-Location
    }
    if ($null -ne $previousPgPassword) {
        $env:PGPASSWORD = $previousPgPassword
    }
    else {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
    if ($null -ne $previousTestPassword) {
        $env:TEST_DB_PASSWORD = $previousTestPassword
    }
    else {
        Remove-Item Env:TEST_DB_PASSWORD -ErrorAction SilentlyContinue
    }
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    $plainPassword = $null
    $encryptedCredential = $null
    $mavenOutput = $null
    $ErrorActionPreference = $previousErrorActionPreference
    $securePassword.Dispose()
}
