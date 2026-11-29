@echo off
chcp 65001 >nul
setlocal
title DarkGram - Windows Installer Builder
cd /d "%~dp0"

echo ==========================================
echo          DARKGRAM WINDOWS BUILDER
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  echo Install Node.js 20 or 22 LTS from https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js with npm.
  pause
  exit /b 1
)

echo [1/3] Checking Node.js...
node --version
echo.
echo [2/3] Installing dependencies. Internet connection is required...
call npm install
if errorlevel 1 (
  echo.
  echo [ERROR] npm install failed. Check internet connection and error above.
  pause
  exit /b 1
)

echo.
echo [3/3] Building 64-bit Windows installer...
call npm run dist:win
if errorlevel 1 (
  echo.
  echo [ERROR] Windows installer build failed. Check the error above.
  pause
  exit /b 1
)

echo.
echo ==========================================
echo BUILD COMPLETE
echo Installer should be in: release\
echo ==========================================
explorer "%~dp0release"
pause
