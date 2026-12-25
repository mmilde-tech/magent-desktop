# Build mAgent-Desktop-Setup-<version>.exe into release\ (no install).
#
# The installer is self-contained: it ships runtime\ (embeddable Python with magent-agent + bridge
# pip-installed, see Build-Runtime.ps1). -SkipRuntime reuses an existing runtime\ (faster rebuilds of UI-only
# changes; core changes need a fresh runtime).
param(
    [switch]$SkipRuntime,
    [string]$MagentRoot = ""
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$runtimePy = Join-Path $Root "runtime\python.exe"
$packagedEnv = Join-Path $Root "build\magent-desktop.env"
if (-not $SkipRuntime -or -not (Test-Path $runtimePy) -or -not (Test-Path $packagedEnv)) {
    $rtArgs = @{}
    if ($MagentRoot) { $rtArgs.MagentRoot = $MagentRoot }
    & (Join-Path $Root "scripts\Build-Runtime.ps1") @rtArgs
}
if (-not (Test-Path $runtimePy)) { throw "runtime\python.exe missing after Build-Runtime" }
Write-Host ("Bundled runtime: " + (Get-Content (Join-Path $Root "runtime\magent-runtime.json") -Raw).Trim()) -ForegroundColor DarkGray

if (-not (Test-Path "node_modules")) {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
}

$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = $pkg.version
$releaseDir = Join-Path $Root "release"
$setupPath = Join-Path $releaseDir "mAgent-Desktop-Setup-$Version.exe"

Write-Host "Building UI + installer v$Version ..." -ForegroundColor Cyan
npm run build:ui
if ($LASTEXITCODE -ne 0) { throw "build:ui failed" }
npm run build:icon
if ($LASTEXITCODE -ne 0) { throw "build:icon failed" }

$distOut = "dist-release"
foreach ($candidate in @("dist-release", "dist-release-fresh")) {
    Write-Host "electron-builder -> $candidate" -ForegroundColor DarkGray
    npx electron-builder --win "-c.directories.output=$candidate"
    if ($LASTEXITCODE -eq 0) {
        $distOut = $candidate
        break
    }
    if ($candidate -eq "dist-release-fresh") { throw "electron-builder failed" }
    Write-Host "dist-release locked (close mAgent Desktop) — retrying in dist-release-fresh ..." -ForegroundColor Yellow
}

$built = Get-ChildItem (Join-Path $Root $distOut) -Filter "mAgent-Desktop-Setup*.exe" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $built) { throw "No installer in $distOut" }

New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null
Copy-Item -LiteralPath $built.FullName -Destination $setupPath -Force

# Refresh user-facing launchers (no PowerShell required for install)
$bat = @"
@echo off
title mAgent Desktop Setup
cd /d "%~dp0"
set "SETUP="
for %%F in ("%~dp0mAgent-Desktop-Setup-*.exe") do set "SETUP=%%~fF"
if not defined SETUP ( echo No mAgent-Desktop-Setup-*.exe in this folder. & pause & exit /b 1 )
start "" /wait "%SETUP%"
exit /b 0
"@
Set-Content -LiteralPath (Join-Path $releaseDir "Install mAgent Desktop.bat") -Value $bat -Encoding ASCII

Write-Host ""
Write-Host "Give users this folder (double-click, no commands):" -ForegroundColor Green
Write-Host "  $releaseDir"
Write-Host "    Install mAgent Desktop.bat"
Write-Host "    mAgent-Desktop-Setup-$Version.exe"
Write-Host ""
Write-Host "Or from repo root:  Install mAgent Desktop.bat"

& (Join-Path $Root "scripts\Archive-Old-Installers.ps1")
& (Join-Path $Root "scripts\Sync-Release-Gitignore.ps1")
Write-Host "Git: npm run release:publish  (or npm run release for build + push)" -ForegroundColor DarkGray