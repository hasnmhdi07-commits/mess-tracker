$ErrorActionPreference = 'Stop'
Start-Sleep -Seconds 2
try {
    $users = Invoke-RestMethod -Method Get -Uri 'http://localhost:5000/api/users' -UseBasicParsing
    Write-Host ("GET /api/users returned " + $users.Count + " rows:")
    $users | Select-Object name, role | Format-Table -AutoSize | Out-String | Write-Host
}
catch {
    Write-Host ('FAIL ' + $_.Exception.Message)
    exit 1
}