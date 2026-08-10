# Shared helpers: find listeners on PM2 app ports and stop orphan Node processes.
# Orphans (not managed by PM2) cause EADDRINUSE when PM2 tries to restart apps.

$Script:Pm2AppPorts = [ordered]@{
  NestBackend          = 5000
  "norton-bsc-web"     = 3020
  "norton-bsc-api"     = 3021
  "arso-standards-api" = 8000
  "arso-standards-web" = 8010
}

function Get-ListenerProcessIds([int]$Port) {
  $pids = New-Object System.Collections.Generic.HashSet[int]
  $pattern = ":$Port\s"
  netstat -ano | ForEach-Object {
    if ($_ -notmatch "LISTENING") { return }
    if ($_ -notmatch $pattern) { return }
    $parts = ($_ -replace "\s+", " ").Trim().Split(" ")
    $procId = [int]$parts[-1]
    if ($procId -gt 0) { [void]$pids.Add($procId) }
  }
  @($pids)
}

function Get-Pm2AppsSummary() {
  try {
    $raw = & pm2 jlist 2>$null | Out-String
    if (-not $raw.Trim()) { return @() }
    $compact = $raw | node -e "const apps=JSON.parse(require('fs').readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(apps.map(a=>({name:a.name,pid:a.pid||0,status:(a.pm2_env&&a.pm2_env.status)||''}))))"
    if (-not $compact) { return @() }
    return @($compact | ConvertFrom-Json)
  } catch {
    return @()
  }
}

function Get-Pm2ManagedProcessIds() {
  $pids = New-Object System.Collections.Generic.HashSet[int]
  foreach ($app in (Get-Pm2AppsSummary)) {
    if ($app.pid -gt 0) { [void]$pids.Add([int]$app.pid) }
  }
  @($pids)
}

function Stop-ProcessForce([int]$ProcessId) {
  Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
  if (-not $?) {
    taskkill /F /PID $ProcessId 2>$null | Out-Null
  }
}

function Stop-OrphanPortListeners {
  param(
    [int[]]$Ports = @($Script:Pm2AppPorts.Values),
    [int[]]$KeepProcessIds = @(),
    [scriptblock]$Log = { param($m) Write-Host $m },
    [int]$MaxAttempts = 5
  )

  $keep = New-Object System.Collections.Generic.HashSet[int]
  foreach ($id in $KeepProcessIds) {
    if ($id -gt 0) { [void]$keep.Add($id) }
  }

  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    $killedAny = $false
    foreach ($port in ($Ports | Sort-Object -Unique)) {
      foreach ($procId in (Get-ListenerProcessIds -Port $port)) {
        if ($keep.Contains($procId)) { continue }
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        $name = if ($proc) { $proc.ProcessName } else { "?" }
        & $Log "  Port ${port}: stopping orphan PID $procId ($name) [attempt $attempt/$MaxAttempts]"
        Stop-ProcessForce -ProcessId $procId
        $killedAny = $true
      }
    }
    if (-not $killedAny) { return }
    Start-Sleep -Seconds 1
  }
}

function Stop-AllPortListeners {
  param(
    [int[]]$Ports = @($Script:Pm2AppPorts.Values),
    [scriptblock]$Log = { param($m) Write-Host $m },
    [int]$MaxAttempts = 5
  )

  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    $killedAny = $false
    foreach ($port in ($Ports | Sort-Object -Unique)) {
      foreach ($procId in (Get-ListenerProcessIds -Port $port)) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        $name = if ($proc) { $proc.ProcessName } else { "?" }
        & $Log "  Port ${port}: stopping PID $procId ($name) [attempt $attempt/$MaxAttempts]"
        Stop-ProcessForce -ProcessId $procId
        $killedAny = $true
      }
    }
    if (-not $killedAny) { return }
    Start-Sleep -Seconds 1
  }
}

function Wait-ForPostgresReady {
  param(
    [int]$MaxAttempts = 120,
    [scriptblock]$Log = { param($m) Write-Host $m }
  )

  $pgService = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue |
    Where-Object { $_.Status -eq "Running" -or $_.StartType -ne "Disabled" } |
    Select-Object -First 1

  if ($pgService -and $pgService.Status -ne "Running") {
    & $Log "Starting PostgreSQL service: $($pgService.Name)"
    try { Start-Service -Name $pgService.Name -ErrorAction SilentlyContinue } catch {}
  }

  for ($i = 1; $i -le $MaxAttempts; $i++) {
    $svcUp = $false
    if ($pgService) {
      $svcUp = ((Get-Service -Name $pgService.Name -ErrorAction SilentlyContinue).Status -eq "Running")
    } else {
      $svcUp = $true
    }
    $portUp = (Get-ListenerProcessIds -Port 5432).Count -gt 0
    if ($svcUp -and $portUp) {
      & $Log "PostgreSQL ready (attempt $i)"
      return $true
    }
    Start-Sleep -Seconds 2
  }

  & $Log "WARNING: PostgreSQL not ready after $MaxAttempts attempts"
  return $false
}

function Test-AllPm2PortsUp {
  foreach ($entry in $Script:Pm2AppPorts.GetEnumerator()) {
    if ((Get-ListenerProcessIds -Port $entry.Value).Count -eq 0) { return $false }
  }
  return $true
}

function Wait-ForPortListener([int]$Port, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if ((Get-ListenerProcessIds -Port $Port).Count -gt 0) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Repair-Pm2WaitingApps {
  param(
    [scriptblock]$Log = { param($m) Write-Host $m }
  )

  foreach ($app in (Get-Pm2AppsSummary)) {
    $status = [string]$app.status
    if ($status -notin @("waiting restart", "errored", "stopped")) { continue }

    $name = [string]$app.name
    & $Log "  Repairing $name (status: $status)"

    & pm2 delete $name 2>&1 | Out-Null
    Start-Sleep -Seconds 1

    $port = $Script:Pm2AppPorts[$name]
    if ($port) {
      Stop-OrphanPortListeners -Ports @($port) -KeepProcessIds (Get-Pm2ManagedProcessIds) -Log $Log -MaxAttempts 3
    }
  }

  & pm2 resurrect 2>&1 | ForEach-Object { & $Log $_ }
  Start-Sleep -Seconds 3

  foreach ($app in (Get-Pm2AppsSummary)) {
    $status = [string]$app.status
    if ($status -in @("online", "launching")) { continue }
    $name = [string]$app.name
    & $Log "  Restarting $name (status: $status)"
    & pm2 restart $name 2>&1 | ForEach-Object { & $Log $_ }
  }
}
