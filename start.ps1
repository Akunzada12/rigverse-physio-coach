# Starts RigVerse at http://localhost:8000. Press Ctrl+C to stop it.
# Usage: powershell -ExecutionPolicy Bypass -File .\start.ps1
$ErrorActionPreference = "Stop"
$port = 8000
$url = "http://localhost:$port"
$frontend = Join-Path $PSScriptRoot "frontend"
$backend = Join-Path $PSScriptRoot "backend"
$python = Join-Path $backend ".venv\Scripts\python.exe"

# Rebuild the interface when it is missing or older than its source files.
$built = Get-Item (Join-Path $frontend "dist\index.html") -ErrorAction SilentlyContinue
$sources = @(Get-ChildItem (Join-Path $frontend "src"), (Join-Path $frontend "public") -Recurse -File)
$sources += "index.html", "package.json", "vite.config.js", "tailwind.config.js", "postcss.config.js" |
    ForEach-Object { Get-Item (Join-Path $frontend $_) }
$newer = $sources | Where-Object { -not $built -or $_.LastWriteTime -gt $built.LastWriteTime } | Select-Object -First 1
if ($newer) {
    Write-Host "Building the interface..."
    Push-Location $frontend
    try {
        if (-not (Test-Path "node_modules")) {
            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
        }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "The interface build failed." }
    } finally { Pop-Location }
}

# Leave a server that is already running alone.
$listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $title = ""
    try { $title = (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 10).Content } catch { }
    if ($title -match "<title>RigVerse</title>") {
        Write-Host "RigVerse is already running at $url (process $($listener.OwningProcess))."
        exit 0
    }
    Write-Host "Port $port is in use by another program (process $($listener.OwningProcess))."
    exit 1
}

if (-not (Test-Path $python)) {
    Write-Host "Backend is not installed. Follow step 2 of the Quick start in README.md."
    exit 1
}

Write-Host "Starting RigVerse at $url (Ctrl+C to stop)"
$env:PYTHONPATH = $PSScriptRoot
Push-Location $backend
try { & $python -m uvicorn app.main:app --host 127.0.0.1 --port $port } finally { Pop-Location }
exit $LASTEXITCODE
