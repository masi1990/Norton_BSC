# Safe restart for all 5 PM2 apps on this server.
# Stops apps, kills orphan port listeners, resurrects from dump.pm2, repairs failures.
param(
  [int]$WaitSeconds = 120
)

$ErrorActionPreference = "Continue"
$Utils = Join-Path $PSScriptRoot "pm2-port-utils.ps1"
. $Utils

function Write-Step([string]$Message) {
  Write-Host ""
  Write-Host "==> $Message" -ForegroundColor Cyan
}

if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
  throw "pm2 not found on PATH"
}

Write-Step "Removing all PM2 apps from daemon (dump.pm2 preserved)"
& pm2 delete all 2>&1 | Out-Host
Start-Sleep -Seconds 2

Write-Step "Freeing PM2 ports (orphan listeners)"
Stop-OrphanPortListeners -Log { param($m) Write-Host $m }

foreach ($port in ($Script:Pm2AppPorts.Values | Sort-Object -Unique)) {
  $left = Get-ListenerProcessIds -Port $port
  if ($left.Count -gt 0) {
    Write-Host "  Port $port still held by PID(s): $($left -join ', ') - force killing" -ForegroundColor Yellow
    foreach ($procId in $left) { Stop-ProcessForce -ProcessId $procId }
    Start-Sleep -Seconds 1
  }
}

Write-Step "Resurrecting all apps from dump.pm2"
& pm2 resurrect 2>&1 | Out-Host
Start-Sleep -Seconds 5

Write-Step "Repairing failed / waiting apps"
Repair-Pm2WaitingApps -Log { param($m) Write-Host $m }

Write-Step "Waiting for listeners (up to ${WaitSeconds}s)"
foreach ($entry in $Script:Pm2AppPorts.GetEnumerator()) {
  $up = Wait-ForPortListener -Port $entry.Value -TimeoutSec $WaitSeconds
  $color = if ($up) { "Green" } else { "Red" }
  $state = if ($up) { "listening" } else { "NOT listening" }
  Write-Host "  $($entry.Key) :$($entry.Value) -> $state" -ForegroundColor $color
}

Write-Step "PM2 status"
& pm2 list 2>&1 | Out-Host

Write-Step "Saving process list"
& pm2 save 2>&1 | Out-Host

Write-Host ""
Write-Host "Safe restart complete. If any app is still down, check: pm2 logs <name> --lines 50" -ForegroundColor Green
