# Remove mAgent Desktop from this PC (does not touch terminal mAgent in your magent clone).
param(
    [string]$InstallDir = "E:\Program Files\magent-desktop"
)

$ErrorActionPreference = "Stop"

Write-Host "=== Uninstall mAgent Desktop ===" -ForegroundColor Cyan
Write-Host "  (Terminal mAgent in your magent clone is NOT removed.)" -ForegroundColor DarkGray
Write-Host ""

Get-Process -Name "mAgent" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$uninstallers = @(
    (Join-Path $InstallDir "Uninstall mAgent Desktop.exe"),
    (Join-Path $InstallDir "Uninstall mAgent.exe")
)
$uninst = $uninstallers | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($uninst) {
    Write-Host "Running uninstaller:" $uninst -ForegroundColor Yellow
    $proc = Start-Process -FilePath $uninst -ArgumentList "/S" -Wait -PassThru -Verb RunAs
    if ($proc.ExitCode -ne 0) {
        Write-Host "Uninstaller exit code $($proc.ExitCode) — you can also use Settings -> Apps -> mAgent Desktop" -ForegroundColor Yellow
    }
} elseif (Test-Path $InstallDir) {
    Write-Host "No NSIS uninstaller found; removing $InstallDir (UAC)..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList @(
        "-NoProfile", "-Command",
        "Remove-Item -LiteralPath '$InstallDir' -Recurse -Force"
    ) -Wait -Verb RunAs
}

$Wsh = New-Object -ComObject WScript.Shell
foreach ($folder in @(
    [Environment]::GetFolderPath("Desktop"),
    $(if ($env:OneDrive) { Join-Path $env:OneDrive "Desktop" }),
    (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs")
)) {
    if (-not $folder -or -not (Test-Path $folder)) { continue }
    $lnk = Join-Path $folder "mAgent Desktop.lnk"
    if (Test-Path $lnk) {
        Remove-Item -LiteralPath $lnk -Force
        Write-Host "Removed shortcut:" $lnk -ForegroundColor Green
    }
}

Write-Host ""
Write-Host "Done. Use terminal mAgent anytime: run magent from your project folder" -ForegroundColor Green