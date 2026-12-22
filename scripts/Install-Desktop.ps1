# Build a FRESH Windows installer and install mAgent Desktop (default: E:\Program Files\magent-desktop).
# Does NOT modify terminal mAgent (your magent clone).
#
# Important: double-clicking an OLD Setup.exe without running this script first reinstalls an OLD UI.
#
# Run: powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1
param(
    [string]$InstallDir = "E:\Program Files\magent-desktop",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = $pkg.version

Write-Host "=== mAgent Desktop install (v$Version) ===" -ForegroundColor Cyan
Write-Host "  Build from:" $Root
Write-Host "  Agent core:" (Resolve-Path (Join-Path $Root "..\magent")).Path "(terminal CLI — unchanged)"
Write-Host "  Install to:" $InstallDir
Write-Host ""

Get-Process -Name "mAgent" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

& (Join-Path $Root "scripts\Clean-Accidental-Unpacked.ps1")

if (-not (Test-Path ".env.desktop.local")) {
    & (Join-Path $Root "scripts\setup.ps1")
}

$releaseDir = Join-Path $Root "release"
$setupName = "mAgent-Desktop-Setup-$Version.exe"
$setupPath = Join-Path $releaseDir $setupName

if (-not $SkipBuild) {
    Write-Host "Building latest UI + installer (required for correct version badge)..." -ForegroundColor Cyan
    npm run build:ui
    if ($LASTEXITCODE -ne 0) { throw "UI build failed" }
    npm run build:icon
    npx electron-builder --win
    if ($LASTEXITCODE -ne 0) { throw "electron-builder failed" }

    $built = Get-ChildItem (Join-Path $Root "dist-release") -Filter "mAgent-Desktop-Setup*.exe" |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $built) {
        throw "Installer not found in dist-release\ after build."
    }
    New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null
    Copy-Item -LiteralPath $built.FullName -Destination $setupPath -Force
    Write-Host "Release copy:" $setupPath -ForegroundColor Green
} else {
    if (-not (Test-Path $setupPath)) {
        $built = Get-ChildItem (Join-Path $Root "dist-release") -Filter "mAgent-Desktop-Setup*.exe" |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
        if ($built) { $setupPath = $built.FullName }
        else { throw "No installer. Run without -SkipBuild or build release\$setupName" }
    }
}

Write-Host "Installing:" $setupPath -ForegroundColor Cyan
$proc = Start-Process -FilePath $setupPath -ArgumentList @("/S", "/D=$InstallDir") -Wait -PassThru -Verb RunAs
if ($proc.ExitCode -ne 0) {
    throw "Installer exited with code $($proc.ExitCode). Quit mAgent and retry, or run the setup exe with the GUI."
}

& (Join-Path $Root "scripts\Create-Desktop-Shortcut.ps1")
& (Join-Path $Root "scripts\Verify-Installed-UI.ps1")

Write-Host ""
Write-Host "Launch: Start menu -> mAgent Desktop" -ForegroundColor Green
Write-Host "Terminal mAgent: unchanged — use magent in your magent folder" -ForegroundColor DarkGray