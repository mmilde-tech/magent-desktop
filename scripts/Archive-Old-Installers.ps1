# Move older release/*.exe into release/archive/ (keeps locals; repo ignores archive via .gitignore).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$releaseDir = Join-Path $Root "release"
$archiveDir = Join-Path $releaseDir "archive"

$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$keepName = "mAgent-Desktop-Setup-$($pkg.version).exe"

New-Item -ItemType Directory -Path $archiveDir -Force | Out-Null

$moved = 0
Get-ChildItem -LiteralPath $releaseDir -Filter "mAgent-Desktop-Setup-*.exe" -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne $keepName } |
    ForEach-Object {
        $dest = Join-Path $archiveDir $_.Name
        Move-Item -LiteralPath $_.FullName -Destination $dest -Force
        Write-Host "Archived $($_.Name)"
        $moved++
    }

if ($moved -eq 0) {
    Write-Host "No old installers to archive in release\ (keeping $keepName)."
} else {
    Write-Host "Archived $moved installer(s) under release\archive\" -ForegroundColor Green
}