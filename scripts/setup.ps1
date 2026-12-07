# mAgent Desktop — one-time setup (does not modify ../magent)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$MagentRoot = Resolve-Path (Join-Path $Root "..\magent")
$Bridge = Join-Path $Root "bridge"

Write-Host "mAgent core:" $MagentRoot
if (-not (Test-Path (Join-Path $MagentRoot "pyproject.toml"))) {
    throw "Expected magent repo at $MagentRoot — clone magent next to magent-desktop."
}

$MagentPy = Join-Path $MagentRoot ".venv\Scripts\python.exe"
$BridgeVenvPy = Join-Path $Bridge ".venv\Scripts\python.exe"

if (Test-Path $MagentPy) {
    Write-Host "Using mAgent venv (shared with terminal):" $MagentPy
    & $MagentPy -m pip install -U pip
    & $MagentPy -m pip install -e $Bridge
    $PythonForDesktop = $MagentPy
} else {
    Write-Host "No magent\.venv — creating bridge-only venv"
    Set-Location $Bridge
    if (-not (Test-Path ".venv")) {
        python -m venv .venv
    }
    & $BridgeVenvPy -m pip install -U pip
    & $BridgeVenvPy -m pip install -r (Join-Path $MagentRoot "requirements.txt")
    & $BridgeVenvPy -m pip install -e $Bridge
    $PythonForDesktop = $BridgeVenvPy
}

$EnvFile = Join-Path $Root ".env.desktop.local"
@"
MAGENT_DESKTOP_PYTHON=$PythonForDesktop
MAGENT_CORE_PATH=$MagentRoot
"@ | Set-Content -Encoding utf8 $EnvFile

Set-Location $Root
if (-not (Test-Path "node_modules")) {
    npm install
}

Write-Host ""
Write-Host "Done. Dev:" -ForegroundColor Green
Write-Host "  cd $Root"
Write-Host "  npm run dev"
Write-Host ""
Write-Host "Terminal mAgent is unchanged — still run 'magent' from any project folder."