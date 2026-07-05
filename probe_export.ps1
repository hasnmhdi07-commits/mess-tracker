$ErrorActionPreference = 'Stop'
$base = 'http://localhost:5000'

# Login as admin
$loginBody = @{ email='shihab@test.com'; password='shihab123' } | ConvertTo-Json -Compress
try {
    $login = Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" -ContentType 'application/json' -Body $loginBody
    $token = $login.token
    Write-Host "got token"
} catch {
    Write-Host "LOGIN FAIL: $($_.Exception.Message)"
    exit 1
}

# Probe export
try {
    $resp = Invoke-WebRequest -Method Get -Uri "$base/api/export/month/2026-07" -Headers @{ Authorization = "Bearer $token" } -UseBasicParsing
    Write-Host "EXPORT status=$($resp.StatusCode) ct=$($resp.Headers['Content-Type']) bytes=$($resp.RawContentStream.Length) dispo=$($resp.Headers['Content-Disposition'])"
    # Try to actually save it
    $path = Join-Path $PSScriptRoot 'test_export.xlsx'
    [System.IO.File]::WriteAllBytes($path, $resp.Content)
    Write-Host "wrote $path ($((Get-Item $path).Length) bytes)"
} catch {
    $code = $null
    try { $code = $_.Exception.Response.StatusCode.value__ } catch {}
    $msg = $null
    try { $msg = $_.ErrorDetails.Message } catch {}
    Write-Host "EXPORT FAIL: code=$code msg=$msg"
    Write-Host "headers:"
    try { $_.Exception.Response.Headers | Out-String | Write-Host } catch {}
}
