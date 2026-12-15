@echo off
cd /d "%~dp0"
rem Safe mode: the widget stays behind your windows and does not attach to the desktop.
if not exist node_modules goto missing
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." --behind
exit
:missing
echo Please run "Install and Run.bat" once first.
pause
