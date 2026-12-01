@echo off
setlocal

start "Backend" /D "%~dp0backend" cmd /k npm run dev
start "Frontend" /D "%~dp0frontend" cmd /k npm run dev

endlocal
