@echo off
cd /d "%~dp0api"
echo Close the server window first (Ctrl+C), then continue.
echo.
node src/reset-owner.js
echo.
pause
