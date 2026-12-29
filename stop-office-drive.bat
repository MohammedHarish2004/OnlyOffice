@echo off
echo Stopping Office Drive Server and ONLYOFFICE container...
cd /d "%~dp0"

taskkill /F /IM electron.exe >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000 " ^| findstr "LISTENING"') do (
  taskkill /F /PID %%a >nul 2>&1
)

docker info >nul 2>&1
if not errorlevel 1 (
  docker compose stop
)

echo Office Drive stopped.
pause
