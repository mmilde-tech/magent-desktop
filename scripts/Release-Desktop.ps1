# Full release: build installer → archive old exes → sync .gitignore → commit → push.
param(
    [switch]$SkipBuild,
    [switch]$SkipPush,
    [string]$Message = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not $SkipBuild) {
    & (Join-Path $Root "scripts\Build-Installer.ps1")
} else {
    Write-Host "SkipBuild — using existing release\ installer." -ForegroundColor Yellow
}

& (Join-Path $Root "scripts\Archive-Old-Installers.ps1")

$publishArgs = @()
if ($Message) { $publishArgs += "-Message", $Message }
if ($SkipPush) { $publishArgs += "-SkipPush" }
& (Join-Path $Root "scripts\Publish-GitHub.ps1") @publishArgs

Write-Host ""
Write-Host "Release pipeline finished." -ForegroundColor Cyan