# Superseded by Build-Runtime.ps1 (bundles magent-agent as a pip package for core 0.3+). Kept as an alias.
& (Join-Path $PSScriptRoot "Build-Runtime.ps1") @args
exit $LASTEXITCODE
