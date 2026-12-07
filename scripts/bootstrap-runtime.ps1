# Bundled Python runtime for packaged mAgent Desktop (optional; run before npm run pack)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$MagentRoot = Resolve-Path (Join-Path $Root "..\magent")
$Runtime = Join-Path $Root "runtime"
$PyVer = "3.12.8"
$EmbedUrl = "https://www.python.org/ftp/python/$PyVer/python-$PyVer-embed-amd64.zip"
$EmbedZip = Join-Path $env:TEMP "python-embed-$PyVer.zip"

Write-Host "mAgent Desktop runtime -> $Runtime"
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null

if (-not (Test-Path (Join-Path $Runtime "python.exe"))) {
    Write-Host "Downloading Python embeddable $PyVer..."
    Invoke-WebRequest -Uri $EmbedUrl -OutFile $EmbedZip -UseBasicParsing
    Expand-Archive -Path $EmbedZip -DestinationPath $Runtime -Force
    # Enable pip in embeddable layout
    $pth = Get-ChildItem (Join-Path $Runtime "*._pth") | Select-Object -First 1
    if ($pth) {
        $txt = Get-Content $pth.FullName
        $txt = $txt -replace "#import site", "import site"
        if ($txt -notmatch "Lib\\site-packages") {
            $txt += "`nLib\site-packages"
        }
        Set-Content -Path $pth.FullName -Value $txt
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $Runtime "Lib\site-packages") | Out-Null
    $getPip = Join-Path $env:TEMP "get-pip.py"
    Invoke-WebRequest -Uri "https://bootstrap.pypa.io/get-pip.py" -OutFile $getPip -UseBasicParsing
    & (Join-Path $Runtime "python.exe") $getPip
}

$Py = Join-Path $Runtime "python.exe"
& $Py -m pip install -U pip
& $Py -m pip install -r (Join-Path $MagentRoot "requirements.txt")
& $Py -m pip install -e (Join-Path $Root "bridge")

$EnvFile = Join-Path $Root ".env.desktop.local"
@"
MAGENT_DESKTOP_PYTHON=$Py
MAGENT_CORE_PATH=$MagentRoot
"@ | Set-Content -Encoding utf8 $EnvFile

Write-Host "Runtime ready. For installers: npm run pack (includes runtime/ via extraResources)." -ForegroundColor Green