@echo off
setlocal enableextensions
chcp 65001 >nul
cd /d "%~dp0"
echo === Build Sticker Nha Lam ===
where node >nul 2>nul || (echo [LOI] Chua co Node.js. & pause & exit /b 1)
if not exist bridge\node_modules (echo [LOI] Chay install.bat truoc. & pause & exit /b 1)
echo [1/3] Kiem thu tu dong (khong gui tin nhan that)...
call npm.cmd test || (echo [LOI] Kiem thu goc that bai. & pause & exit /b 1)
call npm.cmd test --prefix bridge || (echo [LOI] Kiem thu cau noi that bai. & pause & exit /b 1)
echo [2/3] Dong goi extension va ma nguon vao dist\...
node scripts\build-extension.mjs || (echo [LOI] Khong dong goi duoc. & pause & exit /b 1)
echo [3/3] Ban portable (exe + Node + model) can PyInstaller; tuy chon:
echo       powershell -ExecutionPolicy Bypass -File scripts\build-portable.ps1
echo.
echo Xong. Ket qua trong thu muc dist\.
pause
