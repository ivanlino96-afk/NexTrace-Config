@echo off
title NHC Launcher
echo.
echo  Iniciando NexTrace Hierarchy Configurator...
echo.

cd /d "%~dp0"

start "NHC Backend" powershell -NoExit -ExecutionPolicy Bypass -File "%~dp0start_backend.ps1"

timeout /t 3 /nobreak > nul

start "NHC Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo.
echo  Servicios iniciados.
echo  Backend:  http://localhost:8000
echo  Frontend: http://localhost:3000
echo.
pause
