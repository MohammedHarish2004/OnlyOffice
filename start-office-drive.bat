@echo off
echo ============================================
echo   Starting Office Drive Server Control Panel
echo ============================================
echo.

cd /d "%~dp0"

if not exist "server\.env" (
  copy "server\.env.example" "server\.env" >nul
)

set ELECTRON_RUN_AS_NODE=
cd electron
start "" npm start
