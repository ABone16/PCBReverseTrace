@echo off
setlocal
if not exist "%~dp0.agent_venv\Scripts\python.exe" (
  >&2 echo Run Setup_Agent.cmd first.
  exit /b 1
)
"%~dp0.agent_venv\Scripts\python.exe" -B "%~dp0agent_cli.py" %*
exit /b %errorlevel%
