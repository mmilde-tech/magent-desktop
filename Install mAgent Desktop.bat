@echo off
REM User-friendly launcher — opens the setup wizard in release\
cd /d "%~dp0release"
if not exist "Install mAgent Desktop.bat" (
    echo Missing release\Install mAgent Desktop.bat — build the installer first.
    pause
    exit /b 1
)
call "Install mAgent Desktop.bat"