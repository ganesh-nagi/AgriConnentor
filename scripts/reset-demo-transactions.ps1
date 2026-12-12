[CmdletBinding()]
param(
    [switch]$UseDocker,
    [switch]$Force,
    [string]$BackupDir = (Join-Path $env:TEMP 'agriconnentor-backups'),
    [string]$ContainerName = 'agriconnentor-pg-local'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$localConfigPath = Join-Path $backendRoot 'application-local.yml'

function Resolve-YamlEnvValue {
    param([string]$Value)

    $trimmed = $Value.Trim()
    if ($trimmed.Length -ge 2 -and (
        ($trimmed[0] -eq '"' -and $trimmed[-1] -eq '"') -or
        ($trimmed[0] -eq "'" -and $trimmed[-1] -eq "'")
    )) {
        $trimmed = $trimmed.Substring(1, $trimmed.Length - 2)
    }

    $match = [regex]::Match($trimmed, '^\$\{([^}:]+)(?::([^}]*))?\}$')
    if (-not $match.Success) {
        return $trimmed
    }

    $envName = $match.Groups[1].Value
    $fallback = $match.Groups[2].Value
    if (Test-Path "Env:$envName") {
        return [Environment]::GetEnvironmentVariable($envName)
    }
    if (-not [string]::IsNullOrEmpty($fallback)) {
        return $fallback
    }
    return $null
}

function Get-LocalDatasourceSettings {
    param([string]$ConfigPath)

    $settings = @{
        Url      = 'jdbc:postgresql://localhost:5432/agriconnentor'
        Username = 'agriconnentor'
        Password = $null
    }

    if (-not (Test-Path -LiteralPath $ConfigPath -PathType Leaf)) {
        return $settings
    }

    $lines = Get-Content -LiteralPath $ConfigPath -ErrorAction Stop
    $inDatasource = $false
    $datasourceIndent = -1

    foreach ($line in $lines) {
        if ($line -match '^\s*(#.*)?$') {
            continue
        }

        $indent = ($line -replace '^(\s*).*$', '$1').Length
        if ($line -match '^\s*datasource\s*:\s*$') {
            $inDatasource = $true
            $datasourceIndent = $indent
            continue
        }

        if ($inDatasource) {
            if ($indent -le $datasourceIndent) {
                $inDatasource = $false
                continue
            }

            if ($line -match '^\s*(url|username|password)\s*:\s*(.*)$') {
                $key = $Matches[1]
                $rawValue = $Matches[2]
                $resolved = Resolve-YamlEnvValue -Value $rawValue
                switch ($key) {
                    'url'      { if (-not [string]::IsNullOrWhiteSpace($resolved)) { $settings.Url = $resolved } }
                    'username' { if (-not [string]::IsNullOrWhiteSpace($resolved)) { $settings.Username = $resolved } }
                    'password' { if (-not [string]::IsNullOrWhiteSpace($resolved)) { $settings.Password = $resolved } }
                }
            }
        }
    }

    return $settings
}

function Test-DockerContainerRunning {
    param([string]$Name)

    $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $dockerCmd) {
        return $false
    }

    $previousEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & $dockerCmd.Source ps --filter "name=^/${Name}$" --filter 'status=running' --format '{{.Names}}' 2>$null
        if ($LASTEXITCODE -ne 0) {
            return $false
        }
        $names = @($output | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -ne '' })
        return ($names -contains $Name)
    }
    finally {
        $ErrorActionPreference = $previousEap
    }
}

function Resolve-ExecutionMode {
    param(
        [switch]$ForceDocker,
        [string]$DockerContainer
    )

    $psqlCmd = Get-Command psql -ErrorAction SilentlyContinue
    $pgDumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue

    if ($ForceDocker) {
        if (-not (Test-DockerContainerRunning -Name $DockerContainer)) {
            throw "Docker container '$DockerContainer' is not running (or Docker is unavailable)."
        }
        return @{
            Mode          = 'Docker'
            ContainerName = $DockerContainer
            PsqlPath      = $null
            PgDumpPath    = $null
        }
    }

    if ($psqlCmd -and $pgDumpCmd) {
        return @{
            Mode          = 'Native'
            ContainerName = $null
            PsqlPath      = $psqlCmd.Source
            PgDumpPath    = $pgDumpCmd.Source
        }
    }

    if (Test-DockerContainerRunning -Name $DockerContainer) {
        return @{
            Mode          = 'Docker'
            ContainerName = $DockerContainer
            PsqlPath      = $null
            PgDumpPath    = $null
        }
    }

    throw "Neither native 'psql'/'pg_dump' in PATH nor a running Docker container '$DockerContainer' was found."
}

function Invoke-PsqlQuery {
    param(
        [hashtable]$Target,
        [string]$DbHost,
        [string]$DbPort,
        [string]$DbUser,
        [string]$DbName,
        [string]$Sql,
        [switch]$TuplesOnly
    )

    $psqlArgs = @('-X', '-w', '-v', 'ON_ERROR_STOP=1')
    if ($TuplesOnly) {
        $psqlArgs += @('-q', '-A', '-t')
    }
    else {
        $psqlArgs += @('-q')
    }

    $previousEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        if ($Target.Mode -eq 'Native') {
            $fullArgs = @('-h', $DbHost, '-p', $DbPort, '-U', $DbUser, '-d', $DbName) + $psqlArgs
            $result = $Sql | & $Target.PsqlPath @fullArgs 2>&1
        }
        else {
            $fullArgs = @('exec', '-i', '-e', 'PGPASSWORD', $Target.ContainerName, 'psql', '-U', $DbUser, '-d', $DbName) + $psqlArgs
            $result = $Sql | & docker @fullArgs 2>&1
        }
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousEap
    }

    if ($exitCode -ne 0) {
        $errText = ($result | ForEach-Object { [string]$_ }) -join [Environment]::NewLine
        throw "psql command failed with exit code $exitCode.`n$errText"
    }

    return @($result | ForEach-Object { [string]$_ })
}

function Invoke-DatabaseBackup {
    param(
        [hashtable]$Target,
        [string]$DbHost,
        [string]$DbPort,
        [string]$DbUser,
        [string]$DbName,
        [string]$OutputFile
    )

    if ($Target.Mode -eq 'Native') {
        $previousEap = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $output = & $Target.PgDumpPath -h $DbHost -p $DbPort -U $DbUser -d $DbName --encoding=UTF8 --no-owner --no-privileges --file="$OutputFile" 2>&1
            $exitCode = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $previousEap
        }
        if ($exitCode -ne 0) {
            $errText = ($output | ForEach-Object { [string]$_ }) -join [Environment]::NewLine
            throw "pg_dump failed with exit code $exitCode.`n$errText"
        }
        return
    }

    # Stream raw UTF-8 bytes directly from docker exec stdout so Windows PowerShell 5.1
    # redirection does not rewrite the SQL backup as UTF-16LE.
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = (Get-Command docker -ErrorAction Stop).Source
    $psi.Arguments = "exec -e PGPASSWORD `"$($Target.ContainerName)`" pg_dump -U $DbUser -d $DbName --encoding=UTF8 --no-owner --no-privileges"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    [void]$proc.Start()

    $fileStream = $null
    try {
        $fileStream = [System.IO.File]::Create($OutputFile)
        $proc.StandardOutput.BaseStream.CopyTo($fileStream)
    }
    finally {
        if ($fileStream) { $fileStream.Dispose() }
    }

    $stderrText = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()
    $exitCode = $proc.ExitCode
    $proc.Dispose()

    if ($exitCode -ne 0) {
        if (Test-Path -LiteralPath $OutputFile) {
            Remove-Item -LiteralPath $OutputFile -Force -ErrorAction SilentlyContinue
        }
        throw "Docker pg_dump failed with exit code $exitCode.`n$stderrText"
    }
}

$ds = Get-LocalDatasourceSettings -ConfigPath $localConfigPath
$urlMatch = [regex]::Match($ds.Url, '^jdbc:postgresql://([^:/]+)(?::(\d+))?/([^?]+)')
if (-not $urlMatch.Success) {
    throw "Unsupported datasource URL format in configuration: $($ds.Url)"
}

$dbHost = $urlMatch.Groups[1].Value
$dbPort = if ($urlMatch.Groups[2].Success) { $urlMatch.Groups[2].Value } else { '5432' }
$dbName = $urlMatch.Groups[3].Value
$dbUser = $ds.Username

if ($dbName -cne 'agriconnentor' -or $dbUser -cne 'agriconnentor') {
    throw "Refusing to run: target datasource must be database 'agriconnentor' as user 'agriconnentor' (got '$dbName' / '$dbUser')."
}

$resolvedBackupDir = [System.IO.Path]::GetFullPath($BackupDir)
$resolvedRepoRoot = [System.IO.Path]::GetFullPath($repoRoot)
if ($resolvedBackupDir.StartsWith($resolvedRepoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Backup directory '$resolvedBackupDir' must be outside the repository root '$resolvedRepoRoot'."
}

$target = Resolve-ExecutionMode -ForceDocker:$UseDocker -DockerContainer $ContainerName
Write-Output "Execution mode: $($target.Mode)$(if ($target.Mode -eq 'Docker') { " (container: $($target.ContainerName))" } else { " ($($target.PsqlPath))" })"

$securePassword = $null
$passwordPointer = [IntPtr]::Zero
$plainPassword = $null
$previousPgPassword = $env:PGPASSWORD

try {
    if (-not [string]::IsNullOrEmpty($ds.Password)) {
        $securePassword = ConvertTo-SecureString -String $ds.Password -AsPlainText -Force
        Write-Output 'Using database password from gitignored backend/application-local.yml.'
    }
    else {
        $securePassword = Read-Host "PostgreSQL password for $dbUser@$dbName" -AsSecureString
    }

    if ($null -eq $securePassword -or $securePassword.Length -eq 0) {
        throw 'A non-empty database password is required.'
    }

    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:PGPASSWORD = $plainPassword

    # 1. Verify live DB identity before touching anything.
    $identitySql = "SELECT current_database() || '|' || current_user;"
    $identityResult = (Invoke-PsqlQuery -Target $target -DbHost $dbHost -DbPort $dbPort -DbUser $dbUser -DbName $dbName -Sql $identitySql -TuplesOnly) -join ''
    if ($identityResult.Trim() -cne 'agriconnentor|agriconnentor') {
        throw "Database identity verification failed: expected 'agriconnentor|agriconnentor', got '$identityResult'. Refusing to proceed."
    }
    Write-Output 'Verified live database identity: agriconnentor|agriconnentor.'

    # 2. Preview affected demo transaction rows, reconciliations, and preserved tables.
    $previewSql = @'
WITH demo_users AS (
    SELECT id FROM users WHERE email LIKE '%@demo.agriconnentor.local'
),
demo_listings AS (
    SELECT id FROM produce_listings WHERE seller_id IN (SELECT id FROM demo_users)
),
demo_vehicles AS (
    SELECT id FROM vehicles WHERE transporter_user_id IN (SELECT id FROM demo_users)
),
demo_offers AS (
    SELECT id FROM offers WHERE buyer_id IN (SELECT id FROM demo_users) OR listing_id IN (SELECT id FROM demo_listings)
),
demo_agreements AS (
    SELECT id FROM agreements
    WHERE seller_id IN (SELECT id FROM demo_users)
       OR buyer_id IN (SELECT id FROM demo_users)
       OR listing_id IN (SELECT id FROM demo_listings)
       OR offer_id IN (SELECT id FROM demo_offers)
),
demo_orders AS (
    SELECT id FROM orders
    WHERE seller_id IN (SELECT id FROM demo_users)
       OR buyer_id IN (SELECT id FROM demo_users)
       OR listing_id IN (SELECT id FROM demo_listings)
       OR agreement_id IN (SELECT id FROM demo_agreements)
),
demo_transport_assignments AS (
    SELECT id FROM transport_assignments
    WHERE order_id IN (SELECT id FROM demo_orders)
       OR transporter_user_id IN (SELECT id FROM demo_users)
       OR vehicle_id IN (SELECT id FROM demo_vehicles)
),
demo_shipments AS (
    SELECT id FROM shipments
    WHERE order_id IN (SELECT id FROM demo_orders)
       OR transport_assignment_id IN (SELECT id FROM demo_transport_assignments)
),
demo_obligations AS (
    SELECT id FROM payment_obligations
    WHERE order_id IN (SELECT id FROM demo_orders)
       OR transport_assignment_id IN (SELECT id FROM demo_transport_assignments)
       OR payer_user_id IN (SELECT id FROM demo_users)
       OR payee_user_id IN (SELECT id FROM demo_users)
)
SELECT 'DELETE|notifications|' || count(*) FROM notifications WHERE user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|audit_events|' || count(*) FROM audit_events WHERE actor_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|idempotency_keys|' || count(*) FROM idempotency_keys WHERE user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|payment_transactions|' || count(*) FROM payment_transactions WHERE obligation_id IN (SELECT id FROM demo_obligations) OR created_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|payment_obligations|' || count(*) FROM payment_obligations WHERE id IN (SELECT id FROM demo_obligations)
UNION ALL SELECT 'DELETE|location_pings|' || count(*) FROM location_pings WHERE shipment_id IN (SELECT id FROM demo_shipments) OR recorded_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|shipment_status_history|' || count(*) FROM shipment_status_history WHERE shipment_id IN (SELECT id FROM demo_shipments) OR changed_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|otp_challenges|' || count(*) FROM otp_challenges WHERE shipment_id IN (SELECT id FROM demo_shipments) OR issued_by_user_id IN (SELECT id FROM demo_users) OR consumed_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|shipments|' || count(*) FROM shipments WHERE id IN (SELECT id FROM demo_shipments)
UNION ALL SELECT 'DELETE|transport_assignments|' || count(*) FROM transport_assignments WHERE id IN (SELECT id FROM demo_transport_assignments)
UNION ALL SELECT 'DELETE|order_cancel_consents|' || count(*) FROM order_cancel_consents WHERE order_id IN (SELECT id FROM demo_orders) OR consented_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|order_status_history|' || count(*) FROM order_status_history WHERE order_id IN (SELECT id FROM demo_orders) OR changed_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|orders|' || count(*) FROM orders WHERE id IN (SELECT id FROM demo_orders)
UNION ALL SELECT 'DELETE|agreement_confirmations|' || count(*) FROM agreement_confirmations WHERE agreement_id IN (SELECT id FROM demo_agreements) OR confirmed_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|agreement_revisions|' || count(*) FROM agreement_revisions WHERE agreement_id IN (SELECT id FROM demo_agreements) OR revised_by_user_id IN (SELECT id FROM demo_users)
UNION ALL SELECT 'DELETE|agreements|' || count(*) FROM agreements WHERE id IN (SELECT id FROM demo_agreements)
UNION ALL SELECT 'DELETE|inventory_reservations|' || count(*) FROM inventory_reservations WHERE offer_id IN (SELECT id FROM demo_offers) OR listing_id IN (SELECT id FROM demo_listings)
UNION ALL SELECT 'DELETE|offers|' || count(*) FROM offers WHERE id IN (SELECT id FROM demo_offers)
UNION ALL SELECT 'DELETE|farmer_price_alerts|' || count(*) FROM farmer_price_alerts WHERE seller_user_id IN (SELECT id FROM demo_users) OR listing_id IN (SELECT id FROM demo_listings)
UNION ALL SELECT 'RECONCILE|produce_listings|' || count(*) FROM produce_listings WHERE id IN (SELECT id FROM demo_listings) AND (reserved_quantity <> 0 OR committed_quantity <> 0 OR unavailable_quantity <> 0 OR available_quantity <> total_quantity OR status IN ('PARTIALLY_SOLD','SOLD_OUT'))
UNION ALL SELECT 'RECONCILE|vehicles|' || count(*) FROM vehicles WHERE transporter_user_id IN (SELECT id FROM demo_users) AND active = TRUE AND availability_status <> 'AVAILABLE'
UNION ALL SELECT 'RECONCILE|transporter_profiles|' || count(*) FROM transporter_profiles WHERE user_id IN (SELECT id FROM demo_users) AND availability_status <> 'AVAILABLE'
UNION ALL SELECT 'PRESERVE|users (total)|' || count(*) FROM users
UNION ALL SELECT 'PRESERVE|users (@demo.agriconnentor.local)|' || count(*) FROM demo_users
UNION ALL SELECT 'PRESERVE|user_profiles|' || count(*) FROM user_profiles
UNION ALL SELECT 'PRESERVE|transporter_profiles|' || count(*) FROM transporter_profiles
UNION ALL SELECT 'PRESERVE|vehicles|' || count(*) FROM vehicles
UNION ALL SELECT 'PRESERVE|transporter_operating_areas|' || count(*) FROM transporter_operating_areas
UNION ALL SELECT 'PRESERVE|buyer_crop_preferences|' || count(*) FROM buyer_crop_preferences
UNION ALL SELECT 'PRESERVE|market_price_records|' || count(*) FROM market_price_records
UNION ALL SELECT 'PRESERVE|produce_listings (total)|' || count(*) FROM produce_listings
UNION ALL SELECT 'PRESERVE|produce_listings (demo)|' || count(*) FROM demo_listings
UNION ALL SELECT 'PRESERVE|flyway_schema_history (success)|' || count(*) FROM flyway_schema_history WHERE success = TRUE;
'@

    $previewLines = Invoke-PsqlQuery -Target $target -DbHost $dbHost -DbPort $dbPort -DbUser $dbUser -DbName $dbName -Sql $previewSql -TuplesOnly
    Write-Output ''
    Write-Output '=== Demo Transaction Reset Preview ==='
    foreach ($line in $previewLines) {
        $parts = $line -split '\|', 3
        if ($parts.Count -eq 3) {
            Write-Output ("  [{0,-9}] {1,-36} {2}" -f $parts[0], $parts[1], $parts[2])
        }
    }
    Write-Output ''

    if (-not $Force) {
        $confirmation = Read-Host 'Type RESET to continue'
        if ($confirmation -cne 'RESET') {
            Write-Output 'Reset cancelled; no backup or database changes were performed.'
            exit 0
        }
    }

    # 3. Create recoverable SQL backup outside the repository before any mutation.
    if (-not (Test-Path -LiteralPath $resolvedBackupDir)) {
        New-Item -ItemType Directory -Path $resolvedBackupDir -Force | Out-Null
    }
    $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = Join-Path $resolvedBackupDir "agriconnentor-pre-reset-$timestamp.sql"

    Write-Output "Creating pre-reset SQL backup at: $backupPath"
    Invoke-DatabaseBackup -Target $target -DbHost $dbHost -DbPort $dbPort -DbUser $dbUser -DbName $dbName -OutputFile $backupPath
    if (-not (Test-Path -LiteralPath $backupPath -PathType Leaf) -or (Get-Item -LiteralPath $backupPath).Length -le 0) {
        throw "Backup verification failed: '$backupPath' is missing or empty. Aborting before any database changes."
    }
    $backupSizeKb = [Math]::Round((Get-Item -LiteralPath $backupPath).Length / 1KB, 2)
    Write-Output "Backup verified ($backupSizeKb KB)."

    # 4. Execute all deletions and reconciliations inside a single atomic transaction.
    $resetSql = @'
BEGIN;

CREATE TEMP TABLE _demo_users ON COMMIT DROP AS
SELECT id FROM users WHERE email LIKE '%@demo.agriconnentor.local';

CREATE TEMP TABLE _demo_listings ON COMMIT DROP AS
SELECT id FROM produce_listings WHERE seller_id IN (SELECT id FROM _demo_users);

CREATE TEMP TABLE _demo_vehicles ON COMMIT DROP AS
SELECT id FROM vehicles WHERE transporter_user_id IN (SELECT id FROM _demo_users);

CREATE TEMP TABLE _demo_offers ON COMMIT DROP AS
SELECT id FROM offers
WHERE buyer_id IN (SELECT id FROM _demo_users)
   OR listing_id IN (SELECT id FROM _demo_listings);

CREATE TEMP TABLE _demo_agreements ON COMMIT DROP AS
SELECT id FROM agreements
WHERE seller_id IN (SELECT id FROM _demo_users)
   OR buyer_id IN (SELECT id FROM _demo_users)
   OR listing_id IN (SELECT id FROM _demo_listings)
   OR offer_id IN (SELECT id FROM _demo_offers);

CREATE TEMP TABLE _demo_orders ON COMMIT DROP AS
SELECT id FROM orders
WHERE seller_id IN (SELECT id FROM _demo_users)
   OR buyer_id IN (SELECT id FROM _demo_users)
   OR listing_id IN (SELECT id FROM _demo_listings)
   OR agreement_id IN (SELECT id FROM _demo_agreements);

CREATE TEMP TABLE _demo_transport_assignments ON COMMIT DROP AS
SELECT id FROM transport_assignments
WHERE order_id IN (SELECT id FROM _demo_orders)
   OR transporter_user_id IN (SELECT id FROM _demo_users)
   OR vehicle_id IN (SELECT id FROM _demo_vehicles);

CREATE TEMP TABLE _demo_shipments ON COMMIT DROP AS
SELECT id FROM shipments
WHERE order_id IN (SELECT id FROM _demo_orders)
   OR transport_assignment_id IN (SELECT id FROM _demo_transport_assignments);

CREATE TEMP TABLE _demo_obligations ON COMMIT DROP AS
SELECT id FROM payment_obligations
WHERE order_id IN (SELECT id FROM _demo_orders)
   OR transport_assignment_id IN (SELECT id FROM _demo_transport_assignments)
   OR payer_user_id IN (SELECT id FROM _demo_users)
   OR payee_user_id IN (SELECT id FROM _demo_users);

CREATE TEMP TABLE _reset_log (
    seq INT NOT NULL,
    category TEXT NOT NULL,
    item_name TEXT NOT NULL,
    row_count BIGINT NOT NULL
) ON COMMIT DROP;

WITH d AS (
    DELETE FROM notifications
    WHERE user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (1, 'DELETED', 'notifications', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM audit_events
    WHERE actor_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (2, 'DELETED', 'audit_events', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM idempotency_keys
    WHERE user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (3, 'DELETED', 'idempotency_keys', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM payment_transactions
    WHERE obligation_id IN (SELECT id FROM _demo_obligations)
       OR created_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (4, 'DELETED', 'payment_transactions', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM payment_obligations
    WHERE id IN (SELECT id FROM _demo_obligations)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (5, 'DELETED', 'payment_obligations', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM location_pings
    WHERE shipment_id IN (SELECT id FROM _demo_shipments)
       OR recorded_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (6, 'DELETED', 'location_pings', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM shipment_status_history
    WHERE shipment_id IN (SELECT id FROM _demo_shipments)
       OR changed_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (7, 'DELETED', 'shipment_status_history', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM otp_challenges
    WHERE shipment_id IN (SELECT id FROM _demo_shipments)
       OR issued_by_user_id IN (SELECT id FROM _demo_users)
       OR consumed_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (8, 'DELETED', 'otp_challenges', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM shipments
    WHERE id IN (SELECT id FROM _demo_shipments)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (9, 'DELETED', 'shipments', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM transport_assignments
    WHERE id IN (SELECT id FROM _demo_transport_assignments)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (10, 'DELETED', 'transport_assignments', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM order_cancel_consents
    WHERE order_id IN (SELECT id FROM _demo_orders)
       OR consented_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (11, 'DELETED', 'order_cancel_consents', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM order_status_history
    WHERE order_id IN (SELECT id FROM _demo_orders)
       OR changed_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (12, 'DELETED', 'order_status_history', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM orders
    WHERE id IN (SELECT id FROM _demo_orders)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (13, 'DELETED', 'orders', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM agreement_confirmations
    WHERE agreement_id IN (SELECT id FROM _demo_agreements)
       OR confirmed_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (14, 'DELETED', 'agreement_confirmations', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM agreement_revisions
    WHERE agreement_id IN (SELECT id FROM _demo_agreements)
       OR revised_by_user_id IN (SELECT id FROM _demo_users)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (15, 'DELETED', 'agreement_revisions', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM agreements
    WHERE id IN (SELECT id FROM _demo_agreements)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (16, 'DELETED', 'agreements', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM inventory_reservations
    WHERE offer_id IN (SELECT id FROM _demo_offers)
       OR listing_id IN (SELECT id FROM _demo_listings)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (17, 'DELETED', 'inventory_reservations', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM offers
    WHERE id IN (SELECT id FROM _demo_offers)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (18, 'DELETED', 'offers', (SELECT count(*) FROM d));

WITH d AS (
    DELETE FROM farmer_price_alerts
    WHERE seller_user_id IN (SELECT id FROM _demo_users)
       OR listing_id IN (SELECT id FROM _demo_listings)
    RETURNING 1
)
INSERT INTO _reset_log VALUES (19, 'DELETED', 'farmer_price_alerts', (SELECT count(*) FROM d));

WITH u AS (
    UPDATE produce_listings
    SET reserved_quantity = 0,
        committed_quantity = 0,
        unavailable_quantity = 0,
        available_quantity = total_quantity,
        status = CASE
            WHEN status IN ('PARTIALLY_SOLD', 'SOLD_OUT') THEN 'PUBLISHED'
            ELSE status
        END,
        updated_at = now(),
        version = version + 1
    WHERE id IN (SELECT id FROM _demo_listings)
      AND (
          reserved_quantity <> 0
          OR committed_quantity <> 0
          OR unavailable_quantity <> 0
          OR available_quantity <> total_quantity
          OR status IN ('PARTIALLY_SOLD', 'SOLD_OUT')
      )
    RETURNING 1
)
INSERT INTO _reset_log VALUES (20, 'RECONCILED', 'produce_listings', (SELECT count(*) FROM u));

WITH u AS (
    UPDATE vehicles
    SET availability_status = 'AVAILABLE',
        updated_at = now(),
        version = version + 1
    WHERE transporter_user_id IN (SELECT id FROM _demo_users)
      AND active = TRUE
      AND availability_status <> 'AVAILABLE'
    RETURNING 1
)
INSERT INTO _reset_log VALUES (21, 'RECONCILED', 'vehicles', (SELECT count(*) FROM u));

WITH u AS (
    UPDATE transporter_profiles
    SET availability_status = 'AVAILABLE',
        updated_at = now(),
        version = version + 1
    WHERE user_id IN (SELECT id FROM _demo_users)
      AND availability_status <> 'AVAILABLE'
    RETURNING 1
)
INSERT INTO _reset_log VALUES (22, 'RECONCILED', 'transporter_profiles', (SELECT count(*) FROM u));

INSERT INTO _reset_log VALUES (30, 'PRESERVED', 'users (total)', (SELECT count(*) FROM users));
INSERT INTO _reset_log VALUES (31, 'PRESERVED', 'users (@demo.agriconnentor.local)', (SELECT count(*) FROM _demo_users));
INSERT INTO _reset_log VALUES (32, 'PRESERVED', 'user_profiles', (SELECT count(*) FROM user_profiles));
INSERT INTO _reset_log VALUES (33, 'PRESERVED', 'transporter_profiles', (SELECT count(*) FROM transporter_profiles));
INSERT INTO _reset_log VALUES (34, 'PRESERVED', 'vehicles', (SELECT count(*) FROM vehicles));
INSERT INTO _reset_log VALUES (35, 'PRESERVED', 'transporter_operating_areas', (SELECT count(*) FROM transporter_operating_areas));
INSERT INTO _reset_log VALUES (36, 'PRESERVED', 'buyer_crop_preferences', (SELECT count(*) FROM buyer_crop_preferences));
INSERT INTO _reset_log VALUES (37, 'PRESERVED', 'market_price_records', (SELECT count(*) FROM market_price_records));
INSERT INTO _reset_log VALUES (38, 'PRESERVED', 'produce_listings (total)', (SELECT count(*) FROM produce_listings));
INSERT INTO _reset_log VALUES (39, 'PRESERVED', 'produce_listings (demo)', (SELECT count(*) FROM _demo_listings));
INSERT INTO _reset_log VALUES (40, 'PRESERVED', 'flyway_schema_history (success)', (SELECT count(*) FROM flyway_schema_history WHERE success = TRUE));

SELECT category || '|' || item_name || '|' || row_count
FROM _reset_log
ORDER BY seq;

COMMIT;
'@

    $resetLines = Invoke-PsqlQuery -Target $target -DbHost $dbHost -DbPort $dbPort -DbUser $dbUser -DbName $dbName -Sql $resetSql -TuplesOnly
    Write-Output ''
    Write-Output '=== Post-Reset Summary ==='
    foreach ($line in $resetLines) {
        $parts = $line -split '\|', 3
        if ($parts.Count -eq 3) {
            Write-Output ("  [{0,-10}] {1,-36} {2}" -f $parts[0], $parts[1], $parts[2])
        }
    }
    Write-Output ''
    Write-Output "Demo transaction reset committed cleanly. Backup retained at: $backupPath"
}
finally {
    if ($null -eq $previousPgPassword) {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
    else {
        $env:PGPASSWORD = $previousPgPassword
    }
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    $plainPassword = $null
    $ds.Password = $null
    if ($securePassword) {
        $securePassword.Dispose()
    }
}
