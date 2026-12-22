# Confirm the installed app contains the latest built UI.
$InstallAsar = "E:\Program Files\magent-desktop\resources\app.asar"
$SourceDist = "E:\work\magent-desktop\dist\index.html"
$Root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$expectedLabel = "Desktop $($pkg.version)"

if (-not (Test-Path $InstallAsar)) {
    Write-Host "Not installed at E:\Program Files\magent-desktop" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $SourceDist)) {
    Write-Host "Run npm run build:ui first." -ForegroundColor Yellow
    exit 1
}

$srcHtml = Get-Content $SourceDist -Raw
$srcJs = if ($srcHtml -match 'assets/(index-[^"]+\.js)') { $Matches[1] } else { $null }
$srcCss = if ($srcHtml -match 'assets/(index-[^"]+\.css)') { $Matches[1] } else { $null }

Write-Host "Source build (from repo dist/):" -ForegroundColor Cyan
Write-Host "  JS  $srcJs"
Write-Host "  CSS $srcCss"
Write-Host "  Expected sidebar badge: $expectedLabel"
Write-Host ""
Write-Host "Installed asar dist/assets..."
$list = & npx --yes asar list $InstallAsar 2>&1 | Select-String "dist\\assets\\index-"
$list | ForEach-Object { Write-Host "  $_" }

if ($srcJs -and ($list -match [regex]::Escape($srcJs))) {
    Write-Host ""
    Write-Host "OK — installed app matches latest dist ($srcJs)." -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "MISMATCH — run: powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1 (do NOT use an old Setup.exe alone)" -ForegroundColor Red
    exit 1
}