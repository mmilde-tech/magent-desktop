# Re-point mAgent Desktop shortcuts at the installed exe icon (clears stale Windows cache).
$ErrorActionPreference = "Stop"
$InstallExe = "E:\Program Files\magent-desktop\mAgent.exe"
if (-not (Test-Path $InstallExe)) {
    throw "Installed app not found: $InstallExe"
}
$Icon = "$InstallExe,0"
$Wsh = New-Object -ComObject WScript.Shell

function Update-Lnk([string]$Path) {
    if (-not (Test-Path $Path)) { return }
    $sc = $Wsh.CreateShortcut($Path)
    if ($sc.TargetPath -notmatch 'mAgent\.exe|Launch-mAgent') { return }
    $sc.IconLocation = $Icon
  if ($sc.TargetPath -match 'mAgent\.exe$') {
        $sc.TargetPath = $InstallExe
        $sc.WorkingDirectory = Split-Path $InstallExe
    }
    $sc.Save()
    Write-Host "Updated:" $Path
}

@(
    [Environment]::GetFolderPath("Desktop"),
    "$env:PUBLIC\Desktop",
    "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\mAgent Desktop",
    "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\mAgent Desktop"
) | ForEach-Object {
    if ($_) { Update-Lnk (Join-Path $_ "mAgent Desktop.lnk") }
}

& ie4uinit.exe -show 2>$null
Write-Host "Icon cache refresh requested (ie4uinit)." -ForegroundColor Green