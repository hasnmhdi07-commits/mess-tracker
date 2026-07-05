$ErrorActionPreference = 'Stop'
$base = 'http://localhost:5000'
try {
    $users = Invoke-RestMethod -Method Get -Uri "$base/api/users"
    $member = $users | Where-Object { $_.role -ne 'admin' } | Select-Object -First 1
    if (-not $member) {
        Write-Host "no non-admin user found in roster"
        exit 1
    }
    $mid = $member._id
    Write-Host "Posting as: $($member.name) ($mid)"

    $body = @{ date='2025-01-15'; breakfast=1; lunch=1; dinner=1; onBehalfOf=$mid } | ConvertTo-Json -Compress

    $resp = Invoke-WebRequest -Method Post -Uri "$base/api/meals" `
        -Headers @{ 'X-Actor-Id' = $mid } `
        -ContentType 'application/json' -Body $body -UseBasicParsing

    Write-Host "MEALS status=$($resp.StatusCode)"

    $depBody = @{ amount=500; date='2025-01-15'; note='test deposit'; onBehalfOf=$mid } | ConvertTo-Json -Compress
    $resp2 = Invoke-WebRequest -Method Post -Uri "$base/api/deposits" `
        -Headers @{ 'X-Actor-Id' = $mid } `
        -ContentType 'application/json' -Body $depBody -UseBasicParsing
    Write-Host "DEPOSITS status=$($resp2.StatusCode)"

    $expBody = @{ amount=250; date='2025-01-15'; description='onion'; onBehalfOf=$mid } | ConvertTo-Json -Compress
    $resp3 = Invoke-WebRequest -Method Post -Uri "$base/api/expenses" `
        -Headers @{ 'X-Actor-Id' = $mid } `
        -ContentType 'application/json' -Body $expBody -UseBasicParsing
    Write-Host "EXPENSES status=$($resp3.StatusCode)"
}
catch {
    $code = $null
    try { $code = $_.Exception.Response.StatusCode.value__ } catch {}
    $msg  = $null
    try { $msg = $_.ErrorDetails.Message } catch {}
    Write-Host "FAIL code=$code msg=$msg"
    exit 1
}
