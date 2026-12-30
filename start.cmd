@echo off
rem Double-click this to start the control room. The first time, it also installs what it needs.
setlocal
title Control room
cd /d "%~dp0"
if not defined PORT set PORT=3000

where node >nul 2>nul
if errorlevel 1 (
  echo The control room needs Node.js, a free program from nodejs.org.
  choice /m "Install it now"
  if errorlevel 2 goto stop
  winget install --id OpenJS.NodeJS.LTS -e
  echo.
  echo When Node.js has finished installing, close this window and double-click start.cmd again.
  goto stop
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>20||(a===20&&b>=9)?0:1)"
if errorlevel 1 (
  echo Your Node.js is too old. Install the LTS version from https://nodejs.org, then try again.
  goto stop
)

if not exist .env.local copy .env.example .env.local >nul
if not exist node_modules\next (
  echo Installing. This happens once and takes a few minutes.
  call npm ci --no-audit --no-fund --loglevel=error
  if errorlevel 1 goto failed
)
echo Getting ready...
call npm run build >build.log 2>&1
if errorlevel 1 (
  type build.log
  goto failed
)

rem Speech recognition needs Chrome or Edge.
set BROWSER=msedge
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" >nul 2>nul && set BROWSER=chrome
reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" >nul 2>nul && set BROWSER=chrome
if not defined NO_BROWSER start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start %BROWSER% http://localhost:%PORT%"
echo.
echo The control room is at http://localhost:%PORT%
echo Keep this window open while you use it. Close it to stop.
echo.
call npm start
:failed
echo.
echo Something went wrong. The lines above say what. If the port is in use, the control room may already be running.
:stop
pause
