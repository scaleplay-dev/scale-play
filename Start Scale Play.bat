@echo off
title Scale Play - Local Launcher
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo [Scale Play] Node.js 18+ was not found on your computer.
  echo Please install the free LTS version from https://nodejs.org/
  echo Then double-click "Start Scale Play.bat" again!
  echo.
  pause
  exit /b 1
)
node launcher.js
pause
