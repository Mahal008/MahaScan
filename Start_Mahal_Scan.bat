@echo off
title Mahal Scan Local Server Launcher
cd /d "%~dp0"
echo ========================================================
echo   MAHAL SCAN - DOCUMENT PLATFORM LAUNCHER
echo   Opening http://127.0.0.1:4173 in your web browser...
echo ========================================================
start "" "http://127.0.0.1:4173/"
npx vite preview --port 4173 --host 127.0.0.1
pause
