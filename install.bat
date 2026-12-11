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
echo [1b/3] Kiem tra messagix.dll da va...
node scripts\native\ensure-native.mjs || (echo [LOI] Thieu DLL da va; xem huong dan o tren. & goto :fail)
echo [2/3] Tim Python 3.11-3.13 (tuy chon, chi can cho tach nen AI/GrabCut)...
set "PYCMD="
if not defined PYTHON goto :try_launchers
call :check_python "%PYTHON%" && goto :python_found
echo [THONG BAO] Bien PYTHON khong tro toi Python 3.11-3.13, thu cac phien ban khac.
:try_launchers
for %%V in (3.13 3.12 3.11) do call :check_launcher %%V && goto :python_found
call :find_py_list && goto :python_found
call :check_python python && goto :python_found
echo [CANH BAO] Khong tim thay Python 3.11, 3.12 hoac 3.13. Cai Python 3.12 tu https://www.python.org, hoac dat bien PYTHON=duong_dan\python.exe roi chay lai.
echo [CANH BAO] Bo qua tach nen AI va GrabCut. Tao/gui sticker van hoat dong.
goto :skip_python
:python_found
echo Dung Python: %PYCMD%
if not exist bridge\.venv\Scripts\python.exe goto :make_venv
bridge\.venv\Scripts\python.exe -c "import sys;sys.exit(0 if sys.version_info[0]==3 and 11<=sys.version_info[1]<=13 else 1)" >nul 2>nul && goto :install_requirements
echo [THONG BAO] Moi truong bridge\.venv khong dung phien ban Python 3.11-3.13, tao lai...
rmdir /s /q bridge\.venv
:make_venv
%PYCMD% -m venv bridge\.venv || (echo [CANH BAO] Khong tao duoc moi truong Python. & goto :skip_python)
:install_requirements
bridge\.venv\Scripts\python.exe -m pip install -r bridge\requirements.txt || (echo [CANH BAO] Khong cai duoc goi Python; tach nen AI/GrabCut se khong dung duoc. & goto :skip_python)
set "SKIPMODEL="
goto :after_python
:skip_python
set "SKIPMODEL=--skip-model"
:after_python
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

rem --- Cac ham con: moi ham dat PYCMD neu tim thay Python 3.11-3.13 dung. ---
:check_python
"%~1" -c "import sys;sys.exit(0 if sys.version_info[0]==3 and 11<=sys.version_info[1]<=13 else 1)" >nul 2>nul || exit /b 1
set "PYCMD="%~1""
exit /b 0
:check_launcher
py -%~1 -c "import sys" >nul 2>nul || exit /b 1
set "PYCMD=py -%~1"
exit /b 0
:find_py_list
rem Python cai qua uv/Store khong co ten py -3.x: doc duong dan tu py -0p, chi nhan 3.11-3.13.
for /f "delims=" %%P in ('powershell -NoProfile -Command "py -0p 2^>$null | ForEach-Object { if ($_ -match '-V:\S*?3\.(11|12|13)\S*\s+(?:\*\s+)?(\S.*)$') { $matches[2].Trim() } }"') do if not defined PYCMD call :check_python "%%~P"
if defined PYCMD exit /b 0
exit /b 1
