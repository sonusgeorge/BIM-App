@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
  echo Install the project dependencies with npm install first.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Keep this window open while using the viewer. Press Ctrl+C to stop.
call npm run preview -- --host 127.0.0.1 --open
if errorlevel 1 pause
