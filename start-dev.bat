@echo off
cd /d "%~dp0"
if not exist node_modules call npm run setup
call npm run dev
pause
