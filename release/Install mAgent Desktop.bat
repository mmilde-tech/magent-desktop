@echo off
title mAgent Desktop Setup
cd /d "%~dp0"
set "SETUP="
for %%F in ("%~dp0mAgent-Desktop-Setup-*.exe") do set "SETUP=%%~fF"
if not defined SETUP ( echo No mAgent-Desktop-Setup-*.exe in this folder. & pause & exit /b 1 )
start "" /wait "%SETUP%"
exit /b 0
