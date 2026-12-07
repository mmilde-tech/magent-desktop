# Remove Electron win-unpacked files that were copied into the repo root by mistake.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

$removeFiles = @(
    "mAgent.exe",
    "Uninstall mAgent.exe",
    "chrome_100_percent.pak",
    "chrome_200_percent.pak",
    "d3dcompiler_47.dll",
    "ffmpeg.dll",
    "icudtl.dat",
    "libEGL.dll",
    "libGLESv2.dll",
    "LICENSE.electron.txt",
    "LICENSES.chromium.html",
    "resources.pak",
    "snapshot_blob.bin",
    "v8_context_snapshot.bin",
    "vk_swiftshader.dll",
    "vk_swiftshader_icd.json",
    "vulkan-1.dll"
)

foreach ($name in $removeFiles) {
    $p = Join-Path $Root $name
    if (Test-Path $p) {
        Remove-Item -LiteralPath $p -Force
        Write-Host "Removed $name"
    }
}

foreach ($dir in @("locales", "resources")) {
    $p = Join-Path $Root $dir
    if (Test-Path $p) {
        # Only remove if this looks like an unpacked Electron tree, not source.
        if (Test-Path (Join-Path $p "app.asar")) {
            Remove-Item -LiteralPath $p -Recurse -Force
            Write-Host "Removed folder $dir\ (unpacked copy)"
        }
    }
}

Write-Host "Source folder cleanup done." -ForegroundColor Green