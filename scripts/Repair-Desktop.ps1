# Fix desktop after moving folders or ENOENT on python.exe
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Magent = Join-Path (Split-Path $Root -Parent) "magent"
$MagentPy = Join-Path $Magent ".venv\Scripts\python.exe"
$BridgePy = Join-Path $Root "bridge\.venv\Scripts\python.exe"

if (-not (Test-Path (Join-Path $Magent "pyproject.toml"))) {
    Write-Host "Missing E:\work\magent — clone: git clone https://github.com/mmilde-tech/magent.git $Magent" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $MagentPy)) {
    Write-Host "Creating magent .venv..." -ForegroundColor Yellow
    Set-Location $Magent
    python -m venv .venv
    & $MagentPy -m pip install -U pip
    & $MagentPy -m pip install "openai>=1.40,<2" "rich>=14.2,<16" "prompt_toolkit>=3.0.43,<4" "textual>=8,<9"
    & $MagentPy -m pip install "pyyaml>=6,<7" "playwright>=1.49,<2"
    & $MagentPy -m pip install -e . --no-deps
}

& (Join-Path $Root "scripts\setup.ps1")

$userEnv = Join-Path $env:APPDATA "mAgent\magent-desktop.env"
if (Test-Path $userEnv) { Remove-Item $userEnv -Force }

Write-Host "Rebuilt config. Use Launch-mAgent-Desktop.cmd or dist-installer setup exe." -ForegroundColor Green