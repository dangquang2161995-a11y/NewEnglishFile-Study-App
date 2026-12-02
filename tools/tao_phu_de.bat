@echo off
chcp 65001 >nul
title Tao phu de cho NewEnglishFile Study App
echo ===============================================
echo  Tao phu de (transcript) cho toan bo bai nghe
echo  Co the tat cua so bat ky luc nao, lan sau chay tiep.
echo ===============================================
where python >nul 2>nul
if errorlevel 1 (
  echo Chua co Python. Hay cai Python 3 tu https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^) roi chay lai.
  pause
  exit /b 1
)
echo Dang kiem tra / cai thu vien faster-whisper...
python -m pip install --quiet --upgrade faster-whisper
echo.
echo Chon mo hinh: 1 = base.en (nhanh, mac dinh)   2 = small.en (chinh xac hon, cham hon)
set /p M="Nhap 1 hoac 2 roi Enter: "
set MODEL=base.en
if "%M%"=="2" set MODEL=small.en
python "%~dp0transcribe.py" "%~dp0..\.." --model=%MODEL%
echo.
pause
