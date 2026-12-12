$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$configPath = Join-Path $backendRoot 'application-local.yml'
if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) { throw 'Ignored backend/application-local.yml is required.' }

$config = Get-Content -LiteralPath $configPath -Raw
function Get-YamlScalar([string]$name) {
    $line = ($config -split "`r?`n" | Where-Object { $_ -match "^\s*$name\s*:" } | Select-Object -First 1)
    if (-not $line) { throw "The local datasource $name setting is absent." }
    $value = ($line -replace "^\s*$name\s*:\s*", '').Trim()
    if ($value.Length -ge 2 -and (($value[0] -eq '"' -and $value[-1] -eq '"') -or ($value[0] -eq "'" -and $value[-1] -eq "'"))) { $value = $value.Substring(1,$value.Length-2) }
    $reference = [regex]::Match($value,'^\$\{([^}:]+)(?::([^}]*))?\}$')
    if ($reference.Success) {
        $envName = $reference.Groups[1].Value
        $fallback = $reference.Groups[2].Value
        if (Test-Path "Env:$envName") { return [Environment]::GetEnvironmentVariable($envName) }
        if ($fallback) { return $fallback }
        throw "The local datasource $name setting references an unavailable environment variable."
    }
    return $value
}

$dbUrl = Get-YamlScalar 'url'
$dbUser = Get-YamlScalar 'username'
$dbPassword = Get-YamlScalar 'password'
if ($dbUrl -cne 'jdbc:postgresql://localhost:5432/agriconnentor' -or $dbUser -cne 'agriconnentor') {
    throw 'Demo seeding is pinned to localhost:5432/agriconnentor as agriconnentor.'
}

$oldPgPassword = $env:PGPASSWORD
$oldProfile = $env:SPRING_PROFILES_ACTIVE
$oldEnabled = $env:AGRICONNENTOR_DEMO_SEED_ENABLED
$oldDemoPassword = $env:AGRI_DEMO_PASSWORD
$oldRotate = $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE
$oldSeedOnly = $env:AGRICONNENTOR_DEMO_SEED_ONLY
$oldServerPort = $env:SERVER_PORT
$securePassword = $null
$passwordPointer = [IntPtr]::Zero
$demoPassword = $null
$mavenOutput = $null
$httpClients = @()
$httpHandlers = @()
$exitCode = 1

try {
    $env:PGPASSWORD = $dbPassword
    $identitySql = @"
SELECT current_database()||'|'||current_user||'|'||
 (SELECT count(*) FROM users WHERE email LIKE '%@demo.agriconnentor.local')||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='SELLER'))||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='BUYER'))||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='TRANSPORTER'));
"@
    $before = & psql.exe -X -qAt -w -h localhost -p 5432 -U $dbUser -d agriconnentor -v ON_ERROR_STOP=1 -c $identitySql
    if ($LASTEXITCODE -ne 0 -or ($before | Out-String).Trim() -cne 'agriconnentor|agriconnentor|40|20|20|10') {
        throw 'Application database identity or the existing 40-account role distribution did not match. No seeding or login requests were run.'
    }
    Write-Output 'Application database identity verified; 40 existing demo accounts and their role distribution are intact.'

    Add-Type -AssemblyName System.Net.Http
    $healthClient = [System.Net.Http.HttpClient]::new()
    $healthClient.Timeout = [TimeSpan]::FromSeconds(8)
    foreach ($url in @('http://127.0.0.1:8080/actuator/health','http://127.0.0.1:5173/api/health','http://127.0.0.1:5173/api/health?utm_source=chatgpt.com')) {
        $response = $healthClient.GetAsync($url).GetAwaiter().GetResult()
        $content = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $health = $content | ConvertFrom-Json
        if ([int]$response.StatusCode -ne 200 -or $health.status -ne 'UP') { throw "Required health request was not UP: $url (HTTP $([int]$response.StatusCode))." }
    }
    $healthClient.Dispose()
    Write-Output 'Backend, Vite proxy health, and query-parameter proxy health all returned HTTP 200 / UP.'

    $securePassword = Read-Host 'Current demo account password (hidden; this script does not rotate it)' -AsSecureString
    if ($securePassword.Length -eq 0) { throw 'A demo password is required.' }
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $demoPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $byteCount = [Text.Encoding]::UTF8.GetByteCount($demoPassword)
    if ($byteCount -lt 10 -or $byteCount -gt 72) { throw 'The demo password must be between 10 and 72 UTF-8 bytes.' }

    $env:SPRING_PROFILES_ACTIVE = 'local,demo'
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = 'true'
    $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE = 'false'
    $env:AGRICONNENTOR_DEMO_SEED_ONLY = 'true'
    $env:SERVER_PORT = '0'
    $env:AGRI_DEMO_PASSWORD = $demoPassword
    Push-Location $backendRoot
    try {
        $mavenOutput = & .\mvnw.cmd -B "-Dstyle.color=never" spring-boot:run 2>&1
        $exitCode = $LASTEXITCODE
        foreach ($line in $mavenOutput) {
            $safeLine = [string]$line
            if ($safeLine.Contains($demoPassword)) { continue }
            if ($safeLine -match 'Successfully validated [0-9]+ migrations|Successfully applied [0-9]+ migration|Started AgriConnentor|BUILD SUCCESS|BUILD FAILURE|^\[ERROR\]| ERROR ') { Write-Output $safeLine }
        }
    }
    finally { Pop-Location }
    if ($exitCode -ne 0) { throw "Idempotent demo-profile seeding failed with Maven exit code $exitCode. No account password rotation was requested." }
    Write-Output 'Demo profile seeding completed without rotating account passwords.'

    $afterSql = @"
SELECT current_database()||'|'||current_user||'|'||
 (SELECT count(*) FROM users WHERE email LIKE '%@demo.agriconnentor.local')||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='SELLER'))||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='BUYER'))||'|'||
 (SELECT count(*) FROM users u WHERE email LIKE '%@demo.agriconnentor.local' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='TRANSPORTER'))||'|'||
 (SELECT count(*) FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.email LIKE '%@demo.agriconnentor.local' AND p.business_name IS NOT NULL)||'|'||
 (SELECT count(*) FROM buyer_crop_preferences p JOIN users u ON u.id=p.user_id WHERE u.email LIKE '%@demo.agriconnentor.local')||'|'||
 (SELECT count(*) FROM vehicles v JOIN users u ON u.id=v.transporter_user_id WHERE u.email IN ('transporter01@demo.agriconnentor.local','transporter02@demo.agriconnentor.local','transporter03@demo.agriconnentor.local','transporter04@demo.agriconnentor.local','transporter05@demo.agriconnentor.local'))||'|'||
 (SELECT count(*) FROM produce_listings WHERE title LIKE 'DEMO FIXTURE%' AND status='PUBLISHED')||'|'||
 (SELECT count(*) FROM market_price_records r JOIN market_data_sources s ON s.id=r.source_id WHERE s.code='SYNTHETIC_DEMO' AND r.observation_date>=current_date-interval '60 days');
"@
    $after = & psql.exe -X -qAt -w -h localhost -p 5432 -U $dbUser -d agriconnentor -v ON_ERROR_STOP=1 -c $afterSql
    if ($LASTEXITCODE -ne 0) { throw 'Post-seed application database verification failed.' }
    $summary = ($after | Out-String).Trim()
    $parts = $summary -split '\|'
    Write-Output "Post-seed database counts: accounts=$($parts[2]); sellerRoles=$($parts[3]); buyerRoles=$($parts[4]); transporterRoles=$($parts[5]); detailedProfiles=$($parts[6]); cropPreferences=$($parts[7]); firstFiveTransporterVehicles=$($parts[8]); publishedFixtureListings=$($parts[9]); recentSyntheticPrices=$($parts[10])."
    if ($parts.Count -ne 11 -or $parts[0] -cne 'agriconnentor' -or $parts[1] -cne 'agriconnentor' -or
        [int]$parts[2] -ne 40 -or [int]$parts[3] -ne 20 -or [int]$parts[4] -ne 20 -or [int]$parts[5] -ne 10 -or
        [int]$parts[6] -lt 20 -or [int]$parts[7] -lt 15 -or [int]$parts[8] -lt 5 -or [int]$parts[9] -lt 12 -or [int]$parts[10] -lt 60) {
        throw 'Post-seed profile, vehicle, listing, synthetic-price, or account counts did not meet the acceptance checks.'
    }
    Write-Output "Seeded-data verification: 40 accounts (20 seller-role, 20 buyer-role, 10 transporter-role); detailed business profiles $($parts[6]); crop preferences $($parts[7]); first-five transporter vehicles $($parts[8]); published synthetic listings $($parts[9]); dated synthetic price records $($parts[10])."

    $baseUri = [Uri]'http://127.0.0.1:5173/'
    $accounts = @()
    foreach ($kind in @('seller','buyer','both','transporter')) {
        for ($n=1; $n -le 10; $n++) {
            $roles = switch ($kind) {
                'seller' { @('SELLER') }
                'buyer' { @('BUYER') }
                'both' { @('BUYER','SELLER') }
                'transporter' { @('TRANSPORTER') }
            }
            $accounts += [pscustomobject]@{ Email = ($kind + ('{0:D2}' -f $n) + '@demo.agriconnentor.local'); ExpectedRoles = @($roles | Sort-Object) }
        }
    }
    $successfulClients = @()
    $loginFailures = 0
    foreach ($account in $accounts) {
        $handler = [System.Net.Http.HttpClientHandler]::new()
        $handler.CookieContainer = [System.Net.CookieContainer]::new()
        $client = [System.Net.Http.HttpClient]::new($handler)
        $client.BaseAddress = $baseUri
        $client.Timeout = [TimeSpan]::FromSeconds(30)
        $csrfResponse = $client.GetAsync('/api/v1/auth/csrf').GetAwaiter().GetResult()
        if ([int]$csrfResponse.StatusCode -ne 200) { $loginFailures++; Write-Output "FAIL $($account.Email): csrf HTTP $([int]$csrfResponse.StatusCode)."; $client.Dispose(); $handler.Dispose(); continue }
        $csrfBody = $csrfResponse.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
        $loginBody = @{ email = $account.Email; password = $demoPassword } | ConvertTo-Json -Compress
        $content = [System.Net.Http.StringContent]::new($loginBody,[Text.Encoding]::UTF8,'application/json')
        $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post,'/api/v1/auth/login')
        $request.Headers.Add('X-XSRF-TOKEN',[string]$csrfBody.token)
        $request.Content = $content
        $loginResponse = $client.SendAsync($request).GetAwaiter().GetResult()
        if ([int]$loginResponse.StatusCode -ne 200) {
            $loginFailures++
            $errorText = $loginResponse.Content.ReadAsStringAsync().GetAwaiter().GetResult()
            $errorCode = 'LOGIN_FAILED'
            try { $parsedError = $errorText | ConvertFrom-Json; if ($parsedError.code) { $errorCode = [string]$parsedError.code } } catch { }
            Write-Output "FAIL $($account.Email): login HTTP $([int]$loginResponse.StatusCode) ($errorCode)."
            $client.Dispose(); $handler.Dispose(); $request.Dispose(); $content.Dispose(); continue
        }
        $successfulClients += [pscustomobject]@{ Email = $account.Email; Roles = $account.ExpectedRoles; Client = $client; Handler = $handler; LoginResponse = $loginResponse; Request = $request; Content = $content }
    }

    $meTasks = @()
    $timers = @()
    foreach ($entry in $successfulClients) {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $timers += $timer
        $meTasks += $entry.Client.GetAsync('/api/v1/auth/me')
    }
    if ($meTasks.Count -gt 0) { [System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]$meTasks) }
    $verified = 0
    $sessionIds = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $latencies = @()
    for ($i=0; $i -lt $successfulClients.Count; $i++) {
        $entry = $successfulClients[$i]
        $timers[$i].Stop(); $latencies += $timers[$i].Elapsed.TotalMilliseconds
        $response = $meTasks[$i].Result
        if ([int]$response.StatusCode -ne 200) { $loginFailures++; Write-Output "FAIL $($entry.Email): session HTTP $([int]$response.StatusCode)."; continue }
        $meText = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $me = $meText | ConvertFrom-Json
        $actualRoles = @($me.roles | Sort-Object)
        if (($actualRoles -join ',') -cne ($entry.Roles -join ',')) { $loginFailures++; Write-Output "FAIL $($entry.Email): authenticated role set did not match."; continue }
        $cookies = $entry.Handler.CookieContainer.GetCookies($baseUri)
        $sessionCookie = $cookies | Where-Object { $_.Name -eq 'JSESSIONID' } | Select-Object -First 1
        if ($sessionCookie) { [void]$sessionIds.Add($sessionCookie.Value) }
        $verified++
        Write-Output "PASS $($entry.Email): authenticated; roles $($actualRoles -join ',')."
    }
    if ($latencies.Count -gt 0) {
        $sorted = @($latencies | Sort-Object)
        $median = ($sorted[19] + $sorted[20]) / 2
        $p95 = $sorted[[Math]::Min($sorted.Count-1,[int][Math]::Ceiling($sorted.Count*0.95)-1)]
        Write-Output ('Concurrent authenticated /me requests: count={0}; min={1:N0}ms; median={2:N0}ms; p95={3:N0}ms; max={4:N0}ms; distinct session cookies={5}.' -f $latencies.Count,$sorted[0],$median,$p95,$sorted[-1],$sessionIds.Count)
    }
    Write-Output "Demo login acceptance: $verified/40 passed ($loginFailures failures)."
    if ($verified -ne 40 -or $loginFailures -ne 0 -or $sessionIds.Count -ne 40) { throw 'All 40 demo logins must succeed through 40 distinct authenticated sessions.' }
}
finally {
    foreach ($entry in $successfulClients) {
        $entry.Request.Dispose(); $entry.Content.Dispose(); $entry.LoginResponse.Dispose(); $entry.Client.Dispose(); $entry.Handler.Dispose()
    }
    if ($healthClient) { $healthClient.Dispose() }
    if ($null -eq $oldPgPassword) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue } else { $env:PGPASSWORD = $oldPgPassword }
    $env:SPRING_PROFILES_ACTIVE = $oldProfile
    $env:AGRICONNENTOR_DEMO_SEED_ENABLED = $oldEnabled
    $env:AGRI_DEMO_PASSWORD = $oldDemoPassword
    $env:AGRICONNENTOR_DEMO_PASSWORD_ROTATE = $oldRotate
    $env:AGRICONNENTOR_DEMO_SEED_ONLY = $oldSeedOnly
    $env:SERVER_PORT = $oldServerPort
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $demoPassword = $null; $dbPassword = $null; $config = $null; $mavenOutput = $null
    if ($securePassword) { $securePassword.Dispose() }
}
