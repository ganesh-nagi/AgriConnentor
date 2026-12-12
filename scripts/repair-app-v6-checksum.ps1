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
    throw 'Repair is pinned to localhost:5432/agriconnentor as agriconnentor.'
}

$checksumSource = @'
using System;
using System.IO;
using System.Text;
public static class AgriFlywayChecksum {
    public static int Calculate(string text) {
        uint crc=0xffffffff;
        using (var reader=new StringReader(text)) {
            string line; bool first=true;
            while ((line=reader.ReadLine())!=null) {
                if (first) { line=line.TrimStart('\uFEFF'); first=false; }
                foreach (byte value in Encoding.UTF8.GetBytes(line)) {
                    crc ^= value;
                    for (int i=0;i<8;i++) crc=(crc & 1)!=0 ? (crc >> 1)^0xedb88320u : crc >> 1;
                }
            }
        }
        return unchecked((int)(crc ^ 0xffffffff));
    }
}
'@
Add-Type -TypeDefinition $checksumSource
$migrationPath = Join-Path $backendRoot 'src\main\resources\db\migration\V6__mvp_notifications_finance_and_demo_preferences.sql'
$localChecksum = [AgriFlywayChecksum]::Calculate([IO.File]::ReadAllText($migrationPath,[Text.Encoding]::UTF8))

$oldPgPassword = $env:PGPASSWORD
$oldRepairPassword = $env:AGRICONNENTOR_REPAIR_DB_PASSWORD
$oldLocation = Get-Location
$passwordPointer = [IntPtr]::Zero
$plainPassword = $null
try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR((ConvertTo-SecureString -String $dbPassword -AsPlainText -Force))
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:PGPASSWORD = $plainPassword
    $env:AGRICONNENTOR_REPAIR_DB_PASSWORD = $plainPassword
    $preflightSql = "SELECT current_database()||'|'||current_user||'|'||(SELECT checksum::text FROM flyway_schema_history WHERE version='6')||'|'||(SELECT success::text FROM flyway_schema_history WHERE version='6')||'|'||(to_regclass('public.payment_obligations') IS NOT NULL AND to_regclass('public.payment_transactions') IS NOT NULL AND to_regclass('public.idempotency_keys') IS NOT NULL AND to_regclass('public.audit_events') IS NOT NULL AND to_regclass('public.buyer_crop_preferences') IS NOT NULL AND to_regclass('public.listing_images') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='notifications' AND column_name='reference_type'))::text;"
    $identity = & psql.exe -X -qAt -w -h localhost -p 5432 -U agriconnentor -d agriconnentor -v ON_ERROR_STOP=1 -c $preflightSql
    if ($LASTEXITCODE -ne 0) { throw 'Read-only application database preflight failed; no repair was run.' }
    if (($identity | Out-String).Trim() -cne "agriconnentor|agriconnentor|519869021|true|true") { throw 'Application database identity, V6 history or required V6 tables did not match the reviewed repair preflight.' }
    Write-Output 'Application database identity and applied V6 objects verified.'

    Push-Location $backendRoot
    $mavenOutput = & .\mvnw.cmd -B "-Dstyle.color=never" "-Dflyway.url=$dbUrl" "-Dflyway.user=$dbUser" '-Dflyway.password=${env.AGRICONNENTOR_REPAIR_DB_PASSWORD}' "-Dflyway.locations=filesystem:src/main/resources/db/migration" 'org.flywaydb:flyway-maven-plugin:12.11.0:repair' 2>&1
    $mavenExitCode = $LASTEXITCODE
    foreach ($line in $mavenOutput) {
        $textLine = [string]$line
        if ($textLine -match '^\[INFO\] (Repairing schema|Successfully repaired|BUILD SUCCESS|BUILD FAILURE)') { Write-Output $textLine }
        if ($textLine -match '^\[ERROR\]') { Write-Output $textLine }
    }
    Pop-Location
    if ($mavenExitCode -ne 0) { throw "Flyway repair command failed with exit code $mavenExitCode." }

    $verifySql = "SELECT current_database()||'|'||current_user||'|'||(SELECT checksum::text FROM flyway_schema_history WHERE version='6')||'|'||(SELECT success::text FROM flyway_schema_history WHERE version='6');"
    $verified = & psql.exe -X -qAt -w -h localhost -p 5432 -U agriconnentor -d agriconnentor -v ON_ERROR_STOP=1 -c $verifySql
    if ($LASTEXITCODE -ne 0 -or ($verified | Out-String).Trim() -cne "agriconnentor|agriconnentor|$localChecksum|true") { throw 'Flyway repair result did not match the local V6 checksum.' }
    Write-Output "V6 checksum metadata now matches local migration checksum $localChecksum; no table or application rows were changed."
}
finally {
    if ((Get-Location).Path -ne $oldLocation.Path) { Set-Location $oldLocation }
    if ($null -eq $oldPgPassword) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue } else { $env:PGPASSWORD = $oldPgPassword }
    if ($null -eq $oldRepairPassword) { Remove-Item Env:AGRICONNENTOR_REPAIR_DB_PASSWORD -ErrorAction SilentlyContinue } else { $env:AGRICONNENTOR_REPAIR_DB_PASSWORD = $oldRepairPassword }
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $dbPassword = $null; $plainPassword = $null; $config = $null; $mavenOutput = $null
}
