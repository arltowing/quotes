# Quick check that the deployed API answers and the database is reachable.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$config = Get-Content -LiteralPath (Join-Path $root "web\config.js") -Raw
$m = [regex]::Match($config, "apiBase:\s*'(https://[^']+)'")
if (-not $m.Success) { throw "web\config.js has no apiBase yet. Run Deploy_Neon_Quote_API.ps1 first." }
$base = $m.Groups[1].Value.TrimEnd('/')
Write-Host "Testing $base" -ForegroundColor Cyan
$health = Invoke-RestMethod "$base/api/health"
$health | ConvertTo-Json -Depth 5
if (-not $health.ok -or -not $health.database.ok) { throw "Health check failed - the database is not reachable." }
try { Invoke-RestMethod "$base/api/quotes" | Out-Null; throw "SECURITY PROBLEM: /api/quotes answered without a login." }
catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) { Write-Host "Protected routes refuse anonymous requests (401) - good." -ForegroundColor Green } else { throw } }
Write-Host "API checks passed." -ForegroundColor Green
Read-Host "Press Enter to close"
