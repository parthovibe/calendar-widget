@echo off
cd /d "%~dp0"
title Calendar Widget installer builder

where node >nul 2>nul
if errorlevel 1 goto nonode

echo Building the installer. This takes a few minutes, please wait...
call npm install
if errorlevel 1 goto failed
call npm run dist
if errorlevel 1 goto failed

echo.
echo Done. Opening the folder with your installer...
start "" "%~dp0dist"
pause
exit /b

:nonode
echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
start https://nodejs.org
pause
exit /b

:failed
echo.
echo Something went wrong. Check your internet connection and try again.
pause
exit /b
