$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendScript = Join-Path $repoRoot 'scripts\start-backend-deployed.ps1'
$tunnelScript = Join-Path $repoRoot 'scripts\start-tunnel.ps1'

if (-not (Test-Path $backendScript)) { throw "Missing $backendScript" }
if (-not (Test-Path $tunnelScript)) { throw "Missing $tunnelScript" }

$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Hours 0)
$trigger = New-ScheduledTaskTrigger -AtLogOn

$backendAction = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$backendScript`"" -WorkingDirectory $repoRoot
$tunnelAction = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$tunnelScript`"" -WorkingDirectory $repoRoot

Register-ScheduledTask -TaskName 'AgriConnentor-Backend' -Action $backendAction -Trigger $trigger -Settings $settings -Description 'Starts AgriConnentor Spring Boot backend for hybrid Cloudflare deployment' -Force | Out-Null
Register-ScheduledTask -TaskName 'AgriConnentor-CloudflareTunnel' -Action $tunnelAction -Trigger $trigger -Settings $settings -Description 'Starts persistent Cloudflare Tunnel for AgriConnentor origin' -Force | Out-Null

Write-Output 'Registered Windows logon startup tasks: AgriConnentor-Backend and AgriConnentor-CloudflareTunnel.'
