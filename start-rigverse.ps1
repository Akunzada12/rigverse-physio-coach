# Save this file in the main ANIMATED folder (the one that contains "backend" and "frontend").
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

if (-not (Test-Path "$root\backend\requirements.txt")) {
    Write-Host "Put start.ps1 in the main project folder, next to 'backend' and 'frontend'." -ForegroundColor Red
    exit 1
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Host "Python is missing. Install Python 3.11 or newer, then reopen VS Code." -ForegroundColor Red
    exit 1
}

$code = Read-Host "Choose your physiotherapist invitation code"
if ([string]::IsNullOrWhiteSpace($code)) { Write-Host "The code cannot be empty." -ForegroundColor Red; exit 1 }

# Build the website only if it is not built yet (needs Node.js 20+)
if (-not (Test-Path "$root\frontend\dist\index.html")) {
    Set-Location "$root\frontend"
    npm ci
    if ($LASTEXITCODE -ne 0) { Write-Host "npm ci failed." -ForegroundColor Red; exit 1 }
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Host "Website build failed." -ForegroundColor Red; exit 1 }
}

Set-Location "$root\backend"
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { python -m venv .venv }
& $py -m pip install -q -r requirements.txt
if ($LASTEXITCODE -ne 0) { Write-Host "Package install failed. Check your internet connection." -ForegroundColor Red; exit 1 }

$env:PYTHONPATH = ".."
$env:THERAPIST_INVITE_CODE = $code
$env:SEED_DEMO = "false"                               # no demo accounts
$env:DATABASE_URL = "sqlite:///./data/patient.db"      # separate database without demo users

# Public https link for the patient, in a second window
if (Get-Command cloudflared -ErrorAction SilentlyContinue) {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cloudflared tunnel --url http://localhost:8000"
    Write-Host "Your patient link is in the new window: https://....trycloudflare.com" -ForegroundColor Green
} else {
    Write-Host "cloudflared is not installed, so there is no patient link yet." -ForegroundColor Yellow
    Write-Host "Install it: winget install --id Cloudflare.cloudflared  (then reopen VS Code)" -ForegroundColor Yellow
}

Write-Host "Your own address: http://localhost:8000   (press Ctrl+C to stop)" -ForegroundColor Green
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers
