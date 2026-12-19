@echo off
setlocal
chcp 65001 >nul
set PYTHONDONTWRITEBYTECODE=1
python -X utf8 "%~dp0scripts\preview_local.py" --tracking
set "result=%ERRORLEVEL%"
if not "%result%"=="0" pause
exit /b %result%
