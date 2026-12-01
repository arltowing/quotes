<#
 TCS Quote - deploy the API to Neon.
 Own function (tcsquoteapi) and own tcsq_ tables - the Marketplace is not touched.

 Usage:  .\Deploy_Neon_Quote_API.ps1 -AppOrigin https://quotes.tcstowing.co.za -GoogleClientId <paste from Google Cloud>
 (RUN_DEPLOY.bat asks for these two values and starts this script.)

 - Does not re-install the Neon CLI when it is already installed (that caused "EBUSY / resource busy or locked").
 - Checks the Neon login and asks you to sign in again when it has expired.
 - Writes the Google Client ID into web\config.js and neon-function\quote-api.ts for you.
 - Checks the finished API with /api/health.
 - Saves everything it prints to scripts\deploy_log.txt.
#>
param(
  [Parameter(Mandatory = $true)][string]$AppOrigin,
  [Parameter(Mandatory = $true)][string]$GoogleClientId,
  [string]$ProjectId = "sparkling-bread-64139319",
  [string]$BranchId = "br-fancy-fire-ayw6kkh2",
  [string]$FunctionName = "tcsquoteapi"
)

$ErrorActionPreference = "Stop"
if (Test-Path variable:PSNativeCommandUseErrorActionPreference) { $PSNativeCommandUseErrorActionPreference = $false }

$scriptsDir = $PSScriptRoot
$root = Split-Path -Parent $scriptsDir
$functionDir = Join-Path $root "neon-function"
$tsPath = Join-Path $functionDir "quote-api.ts"
$configPath = Join-Path $root "web\config.js"
$logPath = Join-Path $scriptsDir "deploy_log.txt"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Step($text) { Write-Host ""; Write-Host $text -ForegroundColor Cyan }
function Fail($text) { throw $text }
# Run a native program. Its output goes straight to the screen. Read $LASTEXITCODE afterwards.
function Native([string]$exe, [string[]]$a) {
  $ErrorActionPreference = "Continue"
  & $exe @a
}

try { Start-Transcript -Path $logPath -Force | Out-Null } catch { }

try {
  $AppOrigin = $AppOrigin.Trim().TrimEnd('/')
  if ($AppOrigin -notmatch '^https?://[A-Za-z0-9.-]+(:\d+)?$') { Fail "The web address must look like https://quotes.tcstowing.co.za" }
  $GoogleClientId = $GoogleClientId.Trim()
  if ($GoogleClientId -notmatch '^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$') {
    Fail "The Google Client ID does not look right. It must look like 123456789012-abcdef...xyz.apps.googleusercontent.com. Copy it from Google Cloud (use the copy icon) - do not type it."
  }
  if (-not (Test-Path -LiteralPath $tsPath)) { Fail "Cannot find $tsPath. Run this script from the scripts folder of the unzipped pack." }
  if (-not (Test-Path -LiteralPath $configPath)) { Fail "Cannot find $configPath." }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Node.js 20 or later is required but was not found." }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail "npm was not found. Re-install Node.js." }

  Step "1/6 Writing the web address and Google Client ID into the app files"
  $src = [System.IO.File]::ReadAllText($tsPath)
  $n1 = [regex]::Replace($src, "const DEFAULT_APP_ORIGIN = '[^']*';", "const DEFAULT_APP_ORIGIN = '$AppOrigin';")
  $n2 = [regex]::Replace($n1, "const GOOGLE_CLIENT_ID = '[^']*';", "const GOOGLE_CLIENT_ID = '$GoogleClientId';")
  if ($n2 -notmatch [regex]::Escape("const GOOGLE_CLIENT_ID = '$GoogleClientId';")) { Fail "Could not find the GOOGLE_CLIENT_ID line in quote-api.ts." }
  if ($n2 -notmatch [regex]::Escape("const DEFAULT_APP_ORIGIN = '$AppOrigin';")) { Fail "Could not find the DEFAULT_APP_ORIGIN line in quote-api.ts." }
  [System.IO.File]::WriteAllText($tsPath, $n2, $utf8NoBom)

  $cfg = [System.IO.File]::ReadAllText($configPath)
  $c2 = [regex]::Replace($cfg, "googleClientId:\s*'[^']*'", "googleClientId: '$GoogleClientId'")
  if ($c2 -notmatch [regex]::Escape("googleClientId: '$GoogleClientId'")) { Fail "Could not find the googleClientId line in web\config.js." }
  [System.IO.File]::WriteAllText($configPath, $c2, $utf8NoBom)
  Write-Host "Done. Client ID: $GoogleClientId" -ForegroundColor Green

  Step "2/6 Checking the Neon CLI"
  if (-not (Get-Command neon -ErrorAction SilentlyContinue)) {
    Write-Host "Neon CLI not found - installing it (once)..."
    Native "npm" @("install", "-g", "neon@latest")
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "Neon CLI installation failed. Close every PowerShell/CMD window, restart the PC and run this again." }
    if (-not (Get-Command neon -ErrorAction SilentlyContinue)) { Fail "The Neon CLI was installed but is not found. Close this window, open a new one and run again." }
  } else { Write-Host "Neon CLI is already installed - not touching it." -ForegroundColor Green }

  Native "neon" @("projects", "list")
  $code = $LASTEXITCODE
  if ($code -ne 0) {
    Write-Host ""
    Write-Host "Your Neon login has expired. A browser will open - sign in and press Authorize." -ForegroundColor Yellow
    Native "neon" @("login", "--profile", "DEFAULT")
    if ($LASTEXITCODE -ne 0) { Native "neon" @("login") }
    Native "neon" @("projects", "list")
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "Still not signed in to Neon. Run:  neon login --profile DEFAULT   then run this script again." }
  }
  Write-Host "Neon login OK." -ForegroundColor Green

  Push-Location $functionDir
  try {
    Step "3/6 Installing packages (1-2 minutes)"
    Native "npm" @("install", "--no-audit", "--no-fund")
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "npm install failed (see the red text above)." }

    Step "4/6 Linking the Neon project and creating the tcsq_ tables"
    Native "neon" @("link", "--project-id", $ProjectId, "--branch-id", $BranchId)
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "neon link failed. If it mentions login, run:  neon login --profile DEFAULT   and try again." }
    Native "node" @(".\run-migration.mjs")
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "The database setup failed (see the red text above)." }

    Step "5/6 Deploying the function '$FunctionName'"
    Native "neon" @("function", "deploy", $FunctionName, "--src", ".\quote-api.ts")
    $code = $LASTEXITCODE
    if ($code -ne 0) { Fail "Function deployment failed (see the red text above)." }

    Step "6/6 Reading the API address"
    $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    try { $details = (& neon functions get $FunctionName -o yaml 2>&1 | Out-String) } finally { $ErrorActionPreference = $old }
    Write-Host $details
    $m = [regex]::Match($details, 'https://[^\s"'']+')
    $url = if ($m.Success) { $m.Value.TrimEnd('/') } else { (Read-Host "Paste the invocation URL shown by Neon").Trim().TrimEnd('/') }
    if ($url -notmatch '^https://') { Fail "A valid function URL was not supplied." }

    $cfg = [System.IO.File]::ReadAllText($configPath)
    $c3 = [regex]::Replace($cfg, "apiBase:\s*'[^']*'", "apiBase: '$url'")
    if ($c3 -notmatch [regex]::Escape("apiBase: '$url'")) { Fail "Could not find the apiBase line in web\config.js." }
    [System.IO.File]::WriteAllText($configPath, $c3, $utf8NoBom)
  }
  finally { Pop-Location }

  Step "Checking that the API answers"
  $healthOk = $false
  for ($i = 1; $i -le 4 -and -not $healthOk; $i++) {
    try {
      $h = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 30
      if ($h.ok -and $h.database.ok) { $healthOk = $true }
    } catch { Start-Sleep -Seconds 5 }
  }

  Write-Host ""
  if ($healthOk) { Write-Host "SUCCESS - the API is running and the database answers." -ForegroundColor Green }
  else {
    Write-Host "The function was deployed but /api/health did not answer yet. Wait 1 minute and open this in a browser:" -ForegroundColor Yellow
    Write-Host "$url/api/health"
  }
  Write-Host "API address : $url"
  Write-Host ""
  Write-Host "NEXT: upload the contents of the web folder (at least config.js) to the GitHub repo 'quotes', wait for the green tick under Actions, then press Ctrl+F5 on $AppOrigin." -ForegroundColor Cyan
}
catch {
  Write-Host ""
  Write-Host "STOPPED: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "A copy of everything on this screen is in: $logPath" -ForegroundColor Yellow
}
finally {
  try { Stop-Transcript | Out-Null } catch { }
}
Read-Host "Press Enter to close"
