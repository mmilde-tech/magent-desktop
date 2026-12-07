# Stage, commit (if needed), and push magent-desktop to origin.
param(
    [string]$Message = "",
    [switch]$SkipPush,
    [switch]$SourceOnly
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not (Test-Path (Join-Path $Root ".git"))) {
    throw "Not a git repository — run from magent-desktop root."
}

$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = $pkg.version
$setupRel = "release/mAgent-Desktop-Setup-$Version.exe"
$setupPath = Join-Path $Root $setupRel.Replace("/", "\")

if ($SourceOnly) {
    Write-Host "SourceOnly — skipping installer check and .gitignore release sync." -ForegroundColor Yellow
} else {
    & (Join-Path $Root "scripts\Sync-Release-Gitignore.ps1")
    $any = Get-ChildItem (Join-Path $Root "release") -Filter "mAgent-Desktop-Setup-*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $any) {
        throw "No installer in release\ — run npm run release:build or npm run release first."
    }
}

& (Join-Path $Root "scripts\Clean-Accidental-Unpacked.ps1") | Out-Null

git add -A

$staged = git diff --cached --name-only
if (-not $staged) {
    Write-Host "Nothing to commit; working tree matches index." -ForegroundColor Yellow
} else {
    if (-not $Message) {
        $Message = "Release mAgent Desktop v$Version"
    }
    git commit -m $Message
    Write-Host "Committed: $Message" -ForegroundColor Green
}

if ($SkipPush) {
    Write-Host "SkipPush — not pushing to origin."
    exit 0
}

$remotes = git remote
if ($remotes -notcontains "origin") {
    git remote add origin "https://github.com/mmilde-tech/magent-desktop.git"
    Write-Host "Added origin remote."
}

git push -u origin HEAD
Write-Host "Pushed to origin." -ForegroundColor Green