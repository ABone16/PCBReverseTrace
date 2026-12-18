@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python -B serve.py
) else (
  py -3 -B serve.py
)
if errorlevel 1 pause
