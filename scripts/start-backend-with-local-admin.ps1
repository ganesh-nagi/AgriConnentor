$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$oldProvision = $env:AGRI_ADMIN_PROVISION
$oldEmail = $env:AGRI_ADMIN_EMAIL
$oldPassword = $env:AGRI_ADMIN_PASSWORD
$adminEmail = Read-Host 'Administrator email'
$secureAdminPassword = Read-Host 'Choose a local administrator password (10–72 UTF-8 bytes)' -AsSecureString
$passwordPointer = [IntPtr]::Zero
$adminPasswordText = $null
try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureAdminPassword)
    $adminPasswordText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $passwordBytes = [Text.Encoding]::UTF8.GetByteCount($adminPasswordText)
    if ($passwordBytes -lt 10 -or $passwordBytes -gt 72) { throw 'The administrator password must be between 10 and 72 UTF-8 bytes.' }
    $env:AGRI_ADMIN_PROVISION = 'true'
    $env:AGRI_ADMIN_EMAIL = $adminEmail
    $env:AGRI_ADMIN_PASSWORD = $adminPasswordText
    & (Join-Path $PSScriptRoot 'start-backend.ps1')
    exit $LASTEXITCODE
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $adminPasswordText = $null
    $env:AGRI_ADMIN_PROVISION = $oldProvision
    $env:AGRI_ADMIN_EMAIL = $oldEmail
    $env:AGRI_ADMIN_PASSWORD = $oldPassword
    if ($secureAdminPassword) { $secureAdminPassword.Dispose() }
}
