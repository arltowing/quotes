<#
 TCS Quote - deploy the API to Neon (own function, own tcsq_ tables - the Marketplace is not touched).
 Usage (PowerShell, from this scripts folder):
   .\Deploy_Neon_Quote_API.ps1 -AppOrigin https://quotes.tcstowing.co.za
 -AppOrigin is the address where the web app (the web folder) will be published. No trailing slash.
#>
param(
  [Parameter(Mandatory = $true)][string]$AppOrigin,
  [string]$ProjectId = "sparkling-bread-64139319",
  [string]$BranchId = "br-fancy-fire-ayw6kkh2",
  [string]$FunctionName = "tcsquoteapi"
)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
if (Test-Path variable:PSNativeCommandUseErrorActionPreference) { $PSNativeCommandUseErrorActionPreference = $false }
$AppOrigin = $AppOrigin.Trim().TrimEnd('/')
if ($AppOrigin -notmatch '^https://[A-Za-z0-9.-]+(:\d+)?$') { throw "AppOrigin must look like https://quotes.tcstowing.co.za" }

$root = Split-Path -Parent $PSScriptRoot
$functionDir = Join-Path $root "neon-function"
$tsPath = Join-Path $functionDir "quote-api.ts"
$configPath = Join-Path $root "web\config.js"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js 20 or later is required." }

Write-Host "1/6 Setting the allowed web address to $AppOrigin" -ForegroundColor Cyan
$src = Get-Content -LiteralPath $tsPath -Raw
$new = [regex]::Replace($src, "const DEFAULT_APP_ORIGIN = '[^']*';", "const DEFAULT_APP_ORIGIN = '$AppOrigin';")
Set-Content -LiteralPath $tsPath -Value $new -Encoding UTF8

Write-Host "2/6 Installing the Neon CLI..." -ForegroundColor Cyan
npm install -g neon@latest
if ($LASTEXITCODE -ne 0) { throw "Neon CLI installation failed." }
try { neon projects list | Out-Null } catch { neon login }

Push-Location $functionDir
try {
  Write-Host "3/6 Installing packages..." -ForegroundColor Cyan
  npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

  Write-Host "4/6 Linking the Neon project and creating the tcsq_ tables..." -ForegroundColor Cyan
  neon link --project-id $ProjectId --branch-id $BranchId
  if ($LASTEXITCODE -ne 0) { throw "neon link failed." }
  node .\run-migration.mjs
  if ($LASTEXITCODE -ne 0) { throw "Database setup failed." }

  Write-Host "5/6 Deploying function '$FunctionName'..." -ForegroundColor Cyan
  neon function deploy $FunctionName --src .\quote-api.ts
  if ($LASTEXITCODE -ne 0) { throw "Function deployment failed." }

  Write-Host "6/6 Reading the function address..." -ForegroundColor Cyan
  $details = (neon functions get $FunctionName -o yaml 2>&1 | Out-String)
  $m = [regex]::Match($details, 'https://[^\s"'']+')
  $url = if ($m.Success) { $m.Value.TrimEnd('/') } else { Read-Host "Paste the invocation URL shown by Neon" }
  if ($url -notmatch '^https://') { throw "A valid function URL was not supplied." }

  $cfg = Get-Content -LiteralPath $configPath -Raw
  $cfg = [regex]::Replace($cfg, "apiBase:\s*'[^']*'", "apiBase: '$url'")
  Set-Content -LiteralPath $configPath -Value $cfg -Encoding UTF8
  Write-Host ""
  Write-Host "SUCCESS" -ForegroundColor Green
  Write-Host "API address : $url"
  Write-Host "web\config.js was updated. Next: add $AppOrigin to the Google OAuth client, publish the web folder, then run Test_Quote_API.ps1."
}
finally { Pop-Location }
Read-Host "Press Enter to close"
