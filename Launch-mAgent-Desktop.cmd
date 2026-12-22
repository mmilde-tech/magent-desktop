@echo off
REM Double-click to open mAgent Desktop (no dev server — uses built UI).
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Run first: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
  echo Then: npm install
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Building UI once...
  call npm run build:ui
  if errorlevel 1 pause & exit /b 1
)

start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0"