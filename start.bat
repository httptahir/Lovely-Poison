@echo off
setlocal
cd /d "%~dp0"
title Lovely Poison
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Download the LTS version from https://nodejs.org , install it, then run this file again.
  pause & exit /b 1
)
echo Node version: & node -v

if not exist api\node_modules (
  echo Installing server packages ^(first time only, 1-2 minutes^)...
  pushd api & call npm install --no-audit --no-fund & popd
)
if not exist web\node_modules (
  echo Installing website packages ^(first time only, 1-2 minutes^)...
  pushd web & call npm install --no-audit --no-fund & popd
)

rem Always build the website so you never run an old copy (takes a few seconds)
rem Links in emails must open this same site (the old .env example pointed them at port 5173, where nothing runs)
set PUBLIC_URL=http://localhost:4000
set CLIENT_ORIGIN=http://localhost:4000

echo Building the website...
pushd web
call npm run build
if errorlevel 1 goto buildfail
popd

rem Stop an old copy of the server that is still holding port 4000
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":4000 " ^| findstr LISTENING') do (
  echo Stopping the old server ^(PID %%p^)...
  taskkill /PID %%p /F >nul 2>nul
)
timeout /t 2 /nobreak >nul

echo.
echo ============================================================
echo  Lovely Poison is starting.  Open:  http://localhost:4000
echo  Admin: http://localhost:4000/admin  - login with SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from api\.env
echo  Until SMTP is set in api\.env, sign-up codes are printed in this window.
echo  Close this window to stop the server.
echo ============================================================
start "" cmd /c "timeout /t 4 >nul & start http://localhost:4000"
pushd api
node src/server.js
popd
echo.
echo The server stopped. Scroll up to read the error, then send it to me.
pause
exit /b 0

:buildfail
echo.
echo [ERROR] The website could not be built. Scroll up, read the error above and send it to me.
pause
exit /b 1