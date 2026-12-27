# Keep .gitignore in sync: only the current shipped installer is tracked on GitHub.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$pkgVersion = $pkg.version
$releaseDir = Join-Path $Root "release"
$trackVersion = $pkgVersion
$setupPath = Join-Path $releaseDir "mAgent-Desktop-Setup-$trackVersion.exe"

if (-not (Test-Path $setupPath)) {
    $latest = Get-ChildItem -LiteralPath $releaseDir -Filter "mAgent-Desktop-Setup-*.exe" -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $latest) {
        throw "No installer in release\ — build with npm run release:build first."
    }
    if ($latest.Name -notmatch '^mAgent-Desktop-Setup-(.+)\.exe$') {
        throw "Unexpected installer name: $($latest.Name)"
    }
    $trackVersion = $matches[1]
    if ($trackVersion -ne $pkgVersion) {
        Write-Host "package.json is v$pkgVersion; tracking latest built installer v$trackVersion until you build." -ForegroundColor Yellow
    }
}

$exception = "!release/mAgent-Desktop-Setup-$trackVersion.exe"

# GitHub rejects files over 100 MB: keep such installers out of git
# (exception line written commented out) and ship them as a GitHub Release asset instead.
$githubLimit = 100MB
$trackedSetup = Join-Path $releaseDir "mAgent-Desktop-Setup-$trackVersion.exe"
if ((Test-Path $trackedSetup) -and ((Get-Item $trackedSetup).Length -ge $githubLimit)) {
    $sizeMb = [math]::Round((Get-Item $trackedSetup).Length / 1MB, 1)
    Write-Host "Installer v$trackVersion is $sizeMb MB (GitHub limit 100 MB) - not tracking it in git." -ForegroundColor Yellow
    $exception = "#$exception"
}

$gitignorePath = Join-Path $Root ".gitignore"
$lines = Get-Content $gitignorePath
$updated = $false
$newLines = foreach ($line in $lines) {
    if ($line -match '^#?!release/mAgent-Desktop-Setup-') {
        $updated = $true
        $exception
    } else {
        $line
    }
}

if (-not $updated) {
    throw ".gitignore missing '!release/mAgent-Desktop-Setup-...' exception line"
}

if (($lines -join "`n") -ne ($newLines -join "`n")) {
    Set-Content -LiteralPath $gitignorePath -Value $newLines -Encoding utf8
    Write-Host "Updated .gitignore → track $exception" -ForegroundColor Green
} else {
    Write-Host ".gitignore already tracks $exception"
}