# Setup unattended PM2 boot (weekend-safe, no login required) + logon backup.
# Run from elevated PowerShell: npm run pm2:setup-startup
$ErrorActionPreference = "Continue"

$RepoRoot = "C:\inetpub\wwwroot\NortonBSC"
$BootScript = Join-Path $RepoRoot "scripts\pm2-boot-resurrect.ps1"
$TaskUnattended = "NortonBSC-PM2-Boot"
$TaskLogon = "NortonBSC-PM2-Boot-Logon"
$Pm2Home = "C:\Users\Administrator\.pm2"

Write-Host "Saving current PM2 process list..."
& pm2 save

Write-Host "Removing pm2-windows-startup registry hook (prevents duplicate starts on login)..."
& pm2-startup uninstall 2>&1 | Out-Host

foreach ($legacy in @("PM2 resurrect", "PM2 StartupBSC")) {
  $task = Get-ScheduledTask -TaskName $legacy -ErrorAction SilentlyContinue
  if ($task) {
    Disable-ScheduledTask -TaskName $legacy | Out-Null
    Write-Host "Disabled legacy task: $legacy"
  }
}

$pm2Service = Get-Service -Name "pm2.exe" -ErrorAction SilentlyContinue
if ($pm2Service -and $pm2Service.StartType -ne "Disabled") {
  if ($pm2Service.Status -eq "Running") { Stop-Service -Name "pm2.exe" -Force -ErrorAction SilentlyContinue }
  Set-Service -Name "pm2.exe" -StartupType Manual
  Write-Host "Set pm2.exe Windows service to Manual"
}

Write-Host "Granting SYSTEM access to PM2 home ($Pm2Home)..."
if (Test-Path $Pm2Home) {
  & icacls $Pm2Home /grant "SYSTEM:(OI)(CI)F" /T 2>&1 | Out-Null
  & icacls $Pm2Home /grant "Administrators:(OI)(CI)F" /T 2>&1 | Out-Null
}

$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$BootScript`""

$bootTrigger = New-ScheduledTaskTrigger -AtStartup
$bootTrigger.Delay = "PT2M"

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 2) `
  -ExecutionTimeLimit ([TimeSpan]::Zero)

$systemPrincipal = New-ScheduledTaskPrincipal `
  -UserId "SYSTEM" `
  -LogonType ServiceAccount `
  -RunLevel Highest

Register-ScheduledTask `
  -TaskName $TaskUnattended `
  -Action $action `
  -Trigger $bootTrigger `
  -Settings $settings `
  -Principal $systemPrincipal `
  -Force | Out-Null

Write-Host "Registered: $TaskUnattended (SYSTEM, at startup +2min, retries on failure)"

$logonTrigger = New-ScheduledTaskTrigger -AtLogOn
$logonPrincipal = New-ScheduledTaskPrincipal `
  -UserId "Administrator" `
  -LogonType Interactive `
  -RunLevel Highest

Register-ScheduledTask `
  -TaskName $TaskLogon `
  -Action $action `
  -Trigger $logonTrigger `
  -Settings $settings `
  -Principal $logonPrincipal `
  -Force | Out-Null

Write-Host "Registered: $TaskLogon (Administrator logon backup, skips if ports already up)"

Write-Host ""
Write-Host "Unattended boot is configured. After any reboot (including weekends):"
Write-Host "  - PostgreSQL is waited for before apps start"
Write-Host "  - Port conflicts (EADDRINUSE) are cleared automatically"
Write-Host "  - All 5 PM2 apps resurrect from dump.pm2"
Write-Host "  - Log: $Pm2Home\logs\boot-resurrect.log"
Write-Host ""
Write-Host "Manual recovery: npm run pm2:restart:safe"
