@echo off
setlocal enableextensions
chcp 65001 >nul
cd /d "%~dp0"
if not exist bridge-config.js (echo [LOI] Chua cai dat. Chay install.bat truoc. & pause & exit /b 1)
if not exist bridge\node_modules (echo [LOI] Thieu thu vien. Chay install.bat truoc. & pause & exit /b 1)
node scripts\native\ensure-native.mjs || (pause & exit /b 1)
netstat -ano | findstr /R /C:"127.0.0.1:17839 .*LISTENING" >nul && (node scripts\stale-bridge.mjs & if errorlevel 2 (timeout /t 2 /nobreak >nul) else (pause & exit /b 0))
title Sticker Nha Lam - cau noi (giu cua so nay mo)
echo Thu muc extension can nap trong edge://extensions: %CD%
if not exist bridge\private\first-run-ok.txt start "" /b node scripts\first-run-check.mjs
echo Cau noi chi nghe tren 127.0.0.1. Nhan Ctrl+C de dung.
node bridge\server.mjs
echo.
echo Cau noi da dung.
pause
