$ErrorActionPreference = 'Stop'
$baseUri = 'http://127.0.0.1:5173'
$accounts = @(
    @{ Email = 'seller01@demo.agriconnentor.local'; Roles = @('SELLER') },
    @{ Email = 'buyer01@demo.agriconnentor.local'; Roles = @('BUYER') },
    @{ Email = 'both01@demo.agriconnentor.local'; Roles = @('BUYER','SELLER') },
    @{ Email = 'transporter01@demo.agriconnentor.local'; Roles = @('TRANSPORTER') }
)
$securePassword = Read-Host 'Demo account password (hidden)' -AsSecureString
$passwordPointer = [IntPtr]::Zero
$password = $null
$passed = 0

try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    foreach ($account in $accounts) {
        $session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
        try {
            $csrfResponse = Invoke-WebRequest -Uri "$baseUri/api/v1/auth/csrf" -Method Get -WebSession $session -UseBasicParsing
            if ([int]$csrfResponse.StatusCode -ne 200) { throw "CSRF bootstrap returned HTTP $([int]$csrfResponse.StatusCode)" }
            $token = ($csrfResponse.Content | ConvertFrom-Json).token
            $body = @{ email = $account.Email; password = $password } | ConvertTo-Json -Compress
            $null = Invoke-WebRequest -Uri "$baseUri/api/v1/auth/login" -Method Post -WebSession $session `
                -Headers @{ 'X-XSRF-TOKEN' = $token } -ContentType 'application/json' -Body $body -UseBasicParsing
            $current = Invoke-RestMethod -Uri "$baseUri/api/v1/auth/me" -Method Get -WebSession $session -UseBasicParsing
            $actual = @($current.roles | Sort-Object)
            $expected = @($account.Roles | Sort-Object)
            if (($actual -join ',') -cne ($expected -join ',')) { throw 'Authenticated roles did not match the expected account type.' }
            $passed++
            Write-Output "PASS $($account.Email): authenticated; roles $($actual -join ',')."
        }
        catch {
            $status = 'unknown'
            $code = 'HTTP_WORKFLOW_FAILED'
            if ($_.Exception.Response) {
                try { $status = [int]$_.Exception.Response.StatusCode } catch { }
                if ($_.ErrorDetails.Message) {
                    try { $apiError = $_.ErrorDetails.Message | ConvertFrom-Json; if ($apiError.code) { $code = $apiError.code } } catch { }
                }
            }
            Write-Output "FAIL $($account.Email): HTTP $status ($code)."
        }
        finally {
            $body = $null
            $token = $null
            $session = $null
        }
    }
    Write-Output "Demo login verification: $passed/4 account types passed."
    if ($passed -ne 4) { exit 1 }
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $password = $null
    if ($securePassword) { $securePassword.Dispose() }
}
