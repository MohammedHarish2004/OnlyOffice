@echo off
echo ============================================
echo   Office Drive (Local OneDrive) - Installer
echo ============================================
echo.

cd /d "%~dp0"

echo Checking prerequisites...
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo ERROR: npm is not installed.
  pause
  exit /b 1
)
where docker >nul 2>&1
if errorlevel 1 (
  echo WARNING: Docker CLI not found. Install Docker Desktop for ONLYOFFICE support.
)
wsl --status >nul 2>&1
if errorlevel 1 (
  echo WARNING: WSL2 status check returned an error. Docker Desktop requires WSL2 on Windows.
)

if not exist "server\.env" (
  copy "server\.env.example" "server\.env" >nul
  echo Created server\.env from server\.env.example
)

echo.
echo [1/4] Installing backend dependencies...
cd server
call npm install
if errorlevel 1 (
  echo Backend install failed!
  pause
  exit /b 1
)

echo.
echo [2/4] Installing frontend dependencies...
cd ..\client
call npm install
if errorlevel 1 (
  echo Frontend install failed!
  pause
  exit /b 1
)

echo.
echo [3/4] Building frontend for production...
call npm run build
if errorlevel 1 (
  echo Frontend build failed!
  pause
  exit /b 1
)

echo.
echo [4/4] Installing Electron control panel dependencies...
cd ..\electron
call npm install
if errorlevel 1 (
  echo Electron install failed!
  pause
  exit /b 1
)

cd ..
echo.
echo ============================================
echo   Installation Complete!
echo   Run start-office-drive.bat to launch the
echo   Office Drive Server Control Panel.
echo ============================================
pause
