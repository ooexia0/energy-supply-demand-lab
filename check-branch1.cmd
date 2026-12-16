@echo off
setlocal
chcp 65001 >nul
set PYTHONDONTWRITEBYTECODE=1
python -X utf8 "%~dp0scripts\check_branch1.py"
set "result=%ERRORLEVEL%"
pause
exit /b %result%
