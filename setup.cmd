@echo off
REM WorldMapBuilder one-click setup for Windows (installs Node.js if missing, then runs the installer).
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Installing Node.js LTS with winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo Node.js installed. Please CLOSE this window, open a new one and run setup.cmd again.
  pause
  exit /b 0
)
where git >nul 2>nul
if errorlevel 1 (
  echo Git not found. Installing Git with winget...
  winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements
  echo.
  echo Git installed. Please CLOSE this window, open a new one and run setup.cmd again.
  pause
  exit /b 0
)
call npm install --no-audit --no-fund
node wmb.mjs setup %*
echo.
pause
