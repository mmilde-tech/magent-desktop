# Build the self-contained Python runtime that ships inside the mAgent Desktop installer.
#
# mAgent core 0.3+ is a pip package (magent-agent, import name `magent`). The installer therefore bundles an
# embeddable CPython with magent-agent + magent-desktop-bridge pip-installed (not editable), so the installed
# app never depends on a source checkout or a dev .venv.
#
#   runtime\python.exe            embeddable CPython (PYTHONPATH is ignored because of python*._pth)
#   runtime\Lib\site-packages     magent-agent[web], magent-desktop-bridge and dependencies that need real files
#   runtime\Lib\site-packages.zip pure-Python dependencies (scripts\pack_runtime.py; fewer files = faster install)
#   runtime\magent-runtime.json   versions baked into this runtime (diagnostics)
#   build\magent-desktop.env      env file shipped as resources\magent-desktop.env (no machine paths)
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\Build-Runtime.ps1 [-MagentRoot ..\magent]
param(
    [string]$MagentRoot = "",
    [string]$PythonVersion = "3.12.10"
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is very slow with the progress bar

$Root = Split-Path -Parent $PSScriptRoot
if (-not $MagentRoot) { $MagentRoot = Join-Path $Root "..\magent" }
$MagentRoot = (Resolve-Path $MagentRoot).Path
$BridgeRoot = Join-Path $Root "bridge"
$Runtime = Join-Path $Root "runtime"
$Cache = Join-Path $Root "build\cache"
$Stage = Join-Path $Cache "stage"

if (-not (Test-Path (Join-Path $MagentRoot "magent\__about__.py"))) {
    throw "mAgent core 0.3+ not found at $MagentRoot (expected magent\__about__.py)."
}

function Invoke-Checked([string]$what, [scriptblock]$block) {
    & $block
    if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" }
}

# Copy a source tree for building without touching the original (setuptools writes build/ and *.egg-info
# into the source folder).
function Copy-Source([string]$src, [string]$dst, [string[]]$items) {
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    foreach ($item in $items) {
        $from = Join-Path $src $item
        if (-not (Test-Path $from)) { continue }
        if ((Get-Item $from).PSIsContainer) {
            robocopy $from (Join-Path $dst $item) /E /NFL /NDL /NJH /NJS /NP `
                /XD __pycache__ .venv build baselines /XF *.pyc | Out-Null
            if ($LASTEXITCODE -ge 8) { throw "robocopy $from failed ($LASTEXITCODE)" }
            $global:LASTEXITCODE = 0
        } else {
            Copy-Item -LiteralPath $from -Destination (Join-Path $dst $item)
        }
    }
}

New-Item -ItemType Directory -Force -Path $Cache | Out-Null

# The bridge reports its version on /health and Electron restarts a bridge whose version differs from
# package.json, so stamp the version before the bridge is installed into the runtime.
Invoke-Checked "sync-desktop-version" { node (Join-Path $Root "scripts\sync-desktop-version.mjs") }

# 1. Fresh embeddable CPython ------------------------------------------------------------------------------
$EmbedZip = Join-Path $Cache "python-$PythonVersion-embed-amd64.zip"
if (-not (Test-Path $EmbedZip)) {
    $url = "https://www.python.org/ftp/python/$PythonVersion/python-$PythonVersion-embed-amd64.zip"
    Write-Host "Downloading $url" -ForegroundColor Cyan
    Invoke-WebRequest -Uri $url -OutFile $EmbedZip -UseBasicParsing
}
$GetPip = Join-Path $Cache "get-pip.py"
if (-not (Test-Path $GetPip)) {
    Write-Host "Downloading get-pip.py" -ForegroundColor Cyan
    Invoke-WebRequest -Uri "https://bootstrap.pypa.io/get-pip.py" -OutFile $GetPip -UseBasicParsing
}

Write-Host "Recreating $Runtime" -ForegroundColor Cyan
if (Test-Path $Runtime) { Remove-Item -Recurse -Force $Runtime }
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
Expand-Archive -Path $EmbedZip -DestinationPath $Runtime -Force
Set-Content -Path (Join-Path $Runtime ".keep") -Value "" -Encoding ascii

$pth = Get-ChildItem (Join-Path $Runtime "python*._pth") | Select-Object -First 1
if (-not $pth) { throw "No python*._pth in embeddable zip" }
$lines = Get-Content $pth.FullName | ForEach-Object { if ($_ -match '^\s*#\s*import site') { 'import site' } else { $_ } }
if ($lines -notcontains 'Lib\site-packages') { $lines = @($lines[0..($lines.Count - 2)]) + 'Lib\site-packages' + $lines[-1] }
if ($lines -notcontains 'import site') { $lines += 'import site' }
Set-Content -Path $pth.FullName -Value $lines -Encoding ascii
New-Item -ItemType Directory -Force -Path (Join-Path $Runtime "Lib\site-packages") | Out-Null

$Py = Join-Path $Runtime "python.exe"
$env:PYTHONPATH = ""
$env:PIP_DISABLE_PIP_VERSION_CHECK = "1"
Invoke-Checked "get-pip" { & $Py -s $GetPip --no-warn-script-location --quiet }

# 2. Stage sources and pip-install core + bridge (non-editable) -------------------------------------------
Write-Host "Staging mAgent core from $MagentRoot" -ForegroundColor Cyan
$StageCore = Join-Path $Stage "magent"
$StageBridge = Join-Path $Stage "bridge"
Copy-Source $MagentRoot $StageCore @("magent", "pyproject.toml", "README.md", "LICENSE", "NOTICE")
Copy-Source $BridgeRoot $StageBridge @("magent_desktop_bridge", "pyproject.toml")

Write-Host "pip install magent-agent[web] + magent-desktop-bridge" -ForegroundColor Cyan
# Build isolation does not work in embeddable Python (python*._pth hides the isolated env's setuptools), so
# install the build backend into the runtime and build in place.
Invoke-Checked "pip install setuptools" {
    & $Py -s -m pip install --no-warn-script-location --no-cache-dir --quiet "setuptools>=77" wheel
}
Invoke-Checked "pip install" {
    & $Py -s -m pip install --no-warn-script-location --no-cache-dir --no-build-isolation "$StageCore[web]" $StageBridge
}

# 3. Pack pure-Python packages into Lib\site-packages.zip and drop pip/setuptools ---------------------------
# ~17k loose files made the installer slow (every file is written and virus-scanned one by one); the zip
# brings that down to ~4k. Packages that use __file__ or ship binaries stay as folders.
Write-Host "Packing runtime" -ForegroundColor Cyan
Invoke-Checked "pack_runtime" { & $Py -s (Join-Path $Root "scripts\pack_runtime.py") $Runtime }

# 3b. Smoke test: imports must resolve from site-packages only (no source checkout on sys.path) -------------
Write-Host "Smoke test" -ForegroundColor Cyan
$smoke = @'
import json, os, sys
runtime = os.path.dirname(os.path.abspath(sys.executable)).lower()
leaks = [p for p in sys.path if p and not os.path.abspath(p).lower().startswith(runtime)]
assert not leaks, f"sys.path reaches outside the runtime (user site?): {leaks}"
import magent, magent.config, magent.core.execution_loop
import anthropic, openai, httpx, pydantic             # packed into Lib\\site-packages.zip
assert ".zip" in anthropic.__file__, f"anthropic should load from the zip: {anthropic.__file__}"
import magent_desktop_bridge, magent_desktop_bridge.server
from core.user_settings import load_and_apply          # legacy names via the bridge's shim
import config
from core import llama_server
assert config is magent.config, "legacy 'config' must be the same module object as magent.config"
for mod in (magent, magent_desktop_bridge):
    assert "site-packages" in (mod.__file__ or ""), f"{mod.__name__} not from site-packages: {mod.__file__}"
from magent_desktop_bridge.version_info import BRIDGE_PACKAGE_VERSION
print(json.dumps({
    "python": sys.version.split()[0],
    "magent": magent.__version__,
    "magent_api": magent.__api_version__,
    "bridge": BRIDGE_PACKAGE_VERSION,
}))
'@
$smokeFile = Join-Path $Cache "runtime_smoke.py"
Set-Content -Path $smokeFile -Value $smoke -Encoding utf8
Push-Location $Cache
try {
    $info = & $Py -s $smokeFile
    if ($LASTEXITCODE -ne 0) { throw "Runtime smoke test failed" }
} finally { Pop-Location }
$info = ($info | Select-Object -Last 1)
Write-Host "  $info"
Set-Content -Path (Join-Path $Runtime "magent-runtime.json") -Value $info -Encoding utf8

# 4. Precompile (Program Files is read-only for the user, so .pyc could not be written on first start) -----
Invoke-Checked "compileall" { & $Py -s -m compileall -q -j 0 (Join-Path $Runtime "Lib\site-packages") | Out-Null }
Remove-Item -Recurse -Force $Stage

# 5. Env file shipped with the installer: no machine-specific paths -> Electron uses runtime\python.exe -----
$EnvOut = Join-Path $Root "build\magent-desktop.env"
@"
# Generated by scripts/Build-Runtime.ps1. Packaged builds use resources\runtime\python.exe with
# magent-agent pip-installed. To run against a source checkout instead, set MAGENT_DESKTOP_PYTHON and
# MAGENT_CORE_PATH in %APPDATA%\mAgent Desktop\magent-desktop.env and delete this file.
MAGENT_DESKTOP_RUNTIME=bundled
"@ | Set-Content -Path $EnvOut -Encoding utf8

$size = (Get-ChildItem $Runtime -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Runtime ready: {0} ({1:N0} MB)" -f $Runtime, $size) -ForegroundColor Green
