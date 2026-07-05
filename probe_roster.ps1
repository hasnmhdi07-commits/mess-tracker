$ErrorActionPreference = 'Stop'
try {
    $users = Invoke-RestMethod -Method Get -Uri 'http://localhost:5000/api/users' -UseBasicParsing
    $users | Select-Object name, role, _id | Format-Table -AutoSize | Out-String | Write-Host
}
catch {
    Write-Host ('FAIL ' + $_.Exception.Message)
    exit 1
}