# Desktop shortcut to the *installed* mAgent Desktop (Program Files).
# Run: powershell -ExecutionPolicy Bypass -File scripts\Create-Desktop-Shortcut.ps1
$ErrorActionPreference = "Stop"

$InstallDir = "E:\Program Files\magent-desktop"
$InstallExe = Join-Path $InstallDir "mAgent.exe"
$Root = Split-Path -Parent $PSScriptRoot
$DevLauncher = Join-Path $Root "Launch-mAgent-Desktop.cmd"

if (Test-Path $InstallExe) {
    $Target = $InstallExe
    $WorkDir = $InstallDir
    $Icon = "$InstallExe,0"
    $Desc = "mAgent Desktop (installed)"
} elseif (Test-Path $DevLauncher) {
    Write-Host "Installed app not found — using dev launcher:" $DevLauncher -ForegroundColor Yellow
    $Target = $DevLauncher
    $WorkDir = $Root
    $iconPng = Join-Path $Root "public\icon.png"
    $Icon = if (Test-Path $iconPng) { "$iconPng,0" } else { "$Target,0" }
    $Desc = "mAgent Desktop (dev)"
} else {
    throw "No mAgent Desktop found. Run first: powershell -ExecutionPolicy Bypass -File scripts\Install-Desktop.ps1"
}

$Wsh = New-Object -ComObject WScript.Shell

function New-MagentShortcut([string]$Folder) {
    if (-not (Test-Path $Folder)) { return }
    $lnk = Join-Path $Folder "mAgent Desktop.lnk"
    $Shortcut = $Wsh.CreateShortcut($lnk)
    $Shortcut.TargetPath = $Target
    $Shortcut.WorkingDirectory = $WorkDir
    $Shortcut.IconLocation = $Icon
    $Shortcut.Description = $Desc
    $Shortcut.WindowStyle = 1
    $Shortcut.Save()
    Write-Host "Created:" $lnk -ForegroundColor Green
}

New-MagentShortcut([Environment]::GetFolderPath("Desktop"))

# OneDrive-synced Desktop when redirect is enabled
$oneDriveDesk = if ($env:OneDrive) { Join-Path $env:OneDrive "Desktop" } else { $null }
if ($oneDriveDesk -and (Test-Path $oneDriveDesk)) {
    $shellDesk = [Environment]::GetFolderPath("Desktop")
    if ($oneDriveDesk -ne $shellDesk) {
        New-MagentShortcut($oneDriveDesk)
    }
}

# Start menu
$startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
New-MagentShortcut($startMenu)