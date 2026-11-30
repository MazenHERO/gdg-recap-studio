@echo off
cd /d "%~dp0"
where python >nul 2>&1
if errorlevel 1 (
  echo Python is required. Open README.md for the local start command.
  pause
  exit /b 1
)
start "" "http://localhost:8000"
python -m http.server 8000 --bind 127.0.0.1 --directory public
pause
