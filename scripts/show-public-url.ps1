Write-Host "Norton BSC — official access only"
Write-Host ""
Write-Host "Login: https://reports.arso-oran.org/login"
Write-Host ""
Write-Host "Port 8090: closed (see IP-ACCESS.txt)"
Write-Host ""

$dns = nslookup reports.arso-oran.org 8.8.8.8 2>&1 | Select-String "Address:"
Write-Host "DNS: $dns"
