# Restores all PM2 processes after server reboot — no login required (weekend-safe).
# Waits for PostgreSQL, clears port conflicts, clean PM2 resurrect, verifies all 5 apps.
$ErrorActionPreference = "Continue"

$Pm2Home = "C:\Users\Administrator\.pm2"
$RepoRoot = "C:\inetpub\wwwroot\NortonBSC"
$LogDir = Join-Path $Pm2Home "logs"
$LogFile = Join-Path $LogDir "boot-resurrect.log"
$Utils = Join-Path $PSScriptRoot "pm2-port-utils.ps1"

. $Utils

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Write-BootLog([string]$Message) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Message"
  Add-Content -Path $LogFile -Value $line
}

function Wait-ForTcpPort([int]$Port, [int]$MaxAttempts = 90, [string]$Label = "service") {
  for ($i = 1; $i -le $MaxAttempts; $i++) {
    if ((Get-ListenerProcessIds -Port $Port).Count -gt 0) {
      Write-BootLog "$Label ready on port $Port (attempt $i)"
      return $true
    }
    Start-Sleep -Seconds 2
  }
  Write-BootLog "WARNING: $Label not ready on port $Port after $MaxAttempts attempts"
  return $false
}

$env:PM2_HOME = $Pm2Home
$env:PATH = "C:\Program Files\nodejs;C:\Users\Administrator\AppData\Roaming\npm;$env:PATH"

Write-BootLog "Boot resurrect started (user: $env:USERNAME, computer: $env:COMPUTERNAME)"

if (Test-AllPm2PortsUp) {
  Write-BootLog "All 5 PM2 ports already listening - skipping startup"
  & pm2 save 2>&1 | ForEach-Object { Write-BootLog $_ }
  Write-BootLog "Boot resurrect finished (exit 0)"
  exit 0
}

Wait-ForPostgresReady -MaxAttempts 120 -Log { param($m) Write-BootLog $m } | Out-Null

for ($i = 1; $i -le 60; $i++) {
  $nodeOk = $false
  try {
    $null = & node -v 2>$null
    $nodeOk = $true
  } catch {}
  if ($nodeOk) {
    Write-BootLog "Node.js ready (attempt $i)"
    break
  }
  if ($i -eq 60) {
    Write-BootLog "ERROR: Node.js not available after 60 attempts"
    exit 1
  }
  Start-Sleep -Seconds 2
}

Start-Sleep -Seconds 10

Write-BootLog "Stopping PM2 daemon and clearing all app ports before resurrect"
& pm2 kill 2>&1 | ForEach-Object { Write-BootLog $_ }
Start-Sleep -Seconds 3
Stop-AllPortListeners -Log { param($m) Write-BootLog $m } -MaxAttempts 5
Start-Sleep -Seconds 2

& pm2 ping 2>&1 | ForEach-Object { Write-BootLog $_ }

Write-BootLog "Resurrecting all apps from dump.pm2"
& pm2 resurrect 2>&1 | ForEach-Object { Write-BootLog $_ }

if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $Pm2Home "dump.pm2"))) {
  Write-BootLog "Resurrect failed or no dump - starting Norton BSC ecosystem"
  Set-Location $RepoRoot
  & pm2 start ecosystem.config.cjs 2>&1 | ForEach-Object { Write-BootLog $_ }
}

Start-Sleep -Seconds 15
Write-BootLog "Repairing stuck apps"
Repair-Pm2WaitingApps -Log { param($m) Write-BootLog $m }

Write-BootLog "Waiting for all app ports (NestBackend may take up to 3 min)"
$allUp = $true
foreach ($entry in $Script:Pm2AppPorts.GetEnumerator()) {
  $attempts = if ($entry.Key -eq "NestBackend") { 90 } else { 45 }
  $up = Wait-ForTcpPort -Port $entry.Value -MaxAttempts $attempts -Label $entry.Key
  if (-not $up) { $allUp = $false }
}

if (-not $allUp) {
  Write-BootLog "Some ports still down - running full safe restart"
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "pm2-restart-all-safe.ps1") 2>&1 |
    ForEach-Object { Write-BootLog $_ }
  $allUp = Test-AllPm2PortsUp
}

& pm2 save 2>&1 | ForEach-Object { Write-BootLog $_ }
Write-BootLog ("Boot resurrect finished (all ports up: {0})" -f $allUp)

if (-not $allUp) { exit 1 }
