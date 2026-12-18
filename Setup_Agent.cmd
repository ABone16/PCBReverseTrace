@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python -B setup_agent.py
) else (
  py -3 -B setup_agent.py
)
pause
