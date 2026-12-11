@echo off
setlocal enableextensions
chcp 65001 >nul
cd /d "%~dp0"
echo === Cai dat Sticker Nha Lam ===
where node >nul 2>nul || (echo [LOI] Chua co Node.js. Cai Node.js 22.12 tro len tu https://nodejs.org roi chay lai. & goto :fail)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)" || (echo [LOI] Can Node.js 22.12 tro len. & goto :fail)
netstat -ano | findstr /R /C:"127.0.0.1:17839 .*LISTENING" >nul && (echo [LOI] Cau noi dang chay. Dong cua so start.bat truoc khi cai dat. & goto :fail)
echo [1/3] Cai thu vien Node...
call npm.cmd ci --prefix bridge || (echo [LOI] Khong cai duoc thu vien Node. & goto :fail)
set "SKIPMODEL=--skip-model"
echo [2/3] Kiem tra Python 3.11 (tuy chon, chi can cho tach nen AI/GrabCut)...
py -3.11 --version >nul 2>nul
if errorlevel 1 (
  echo [CANH BAO] Khong thay Python 3.11. Bo qua tach nen AI va GrabCut. Tao/gui sticker van hoat dong.
) else (
  if not exist bridge\.venv\Scripts\python.exe py -3.11 -m venv bridge\.venv
  bridge\.venv\Scripts\python.exe -m pip install -r bridge\requirements.txt
  if errorlevel 1 (echo [CANH BAO] Khong cai duoc goi Python; tach nen AI/GrabCut se khong dung duoc.) else set "SKIPMODEL="
)
echo [3/3] Tao khoa ghep cap rieng cho may nay...
node scripts\setup.mjs %SKIPMODEL% || (echo [LOI] Khong tao duoc cau hinh cuc bo. & goto :fail)
echo.
echo Xong. Tiep theo:
echo   1. Chay start.bat va giu cua so do mo.
echo   2. Mo edge://extensions hoac chrome://extensions, bat Developer mode, chon Load unpacked va chon thu muc nay.
echo   3. Mo Messenger/Facebook, bam bieu tuong sticker canh o nhap tin nhan.
pause
exit /b 0
:fail
pause
exit /b 1
