@echo off
cd /d "%~dp0"
title Calendar Widget setup

where node >nul 2>nul
if errorlevel 1 goto nonode

if exist node_modules goto run

echo Setting up for the first time. This takes a few minutes, please wait...
call npm install
if errorlevel 1 goto failed

:run
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
exit

:nonode
echo Node.js is not installed on this computer.
echo A download page will open. Install the "LTS" version, then run this file again.
start https://nodejs.org
pause
exit /b

:failed
echo.
echo The setup did not finish. Check your internet connection and run this file again.
pause
exit /b
