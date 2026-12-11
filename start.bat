@echo off
setlocal enableextensions
chcp 65001 >nul
cd /d "%~dp0"
if not exist bridge-config.js (echo [LOI] Chua cai dat. Chay install.bat truoc. & pause & exit /b 1)
if not exist bridge\node_modules (echo [LOI] Thieu thu vien. Chay install.bat truoc. & pause & exit /b 1)
netstat -ano | findstr /R /C:"127.0.0.1:17839 .*LISTENING" >nul
if not errorlevel 1 (
  node scripts\stale-bridge.mjs
  if errorlevel 2 (
    timeout /t 2 /nobreak >nul
  ) else (
    if errorlevel 1 (
      echo [LOI] Khong the khoi dong: cong 17839 dang bi chiem hoac cau noi khong dung duoc.
      pause
      exit /b 1
    )
    echo Cau noi dung phien ban da chay san; khong can mo them.
    pause
    exit /b 0
  )
)
node scripts\native\ensure-native.mjs || (pause & exit /b 1)
title Sticker Nha Lam - cau noi (giu cua so nay mo)
echo Thu muc extension can nap trong edge://extensions: %CD%
if not exist bridge\private\first-run-ok.txt start "" /b node scripts\first-run-check.mjs
echo Cau noi chi nghe tren 127.0.0.1. Nhan Ctrl+C de dung.
node bridge\server.mjs
echo.
echo Cau noi da dung.
pause
