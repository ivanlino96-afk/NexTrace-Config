@echo off
title NexTrace - Iniciando Servicios

echo.
echo  =====================================================
echo   NexTrace Configurator - Iniciando Servicios...
echo  =====================================================
echo.

REM --- Backend (FastAPI + Uvicorn) ---
echo  [1/2] Sincronizando dependencias del Backend...
"C:\Users\nz5662\AppData\Local\Python\bin\python.exe" -m pip install -q -r "C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend\requirements.txt"

echo  [1/2] Levantando Backend en puerto 8000...
start "NexTrace Backend" cmd /k "cd /d "C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend" && "C:\Users\nz5662\AppData\Local\Python\bin\python.exe" -m uvicorn app.main:app --port 8000 --reload || pause"

REM Espera 2 segundos para que el backend inicie primero
timeout /t 2 /nobreak > nul

REM --- Frontend (Vite + React) ---
echo  [2/2] Levantando Frontend en puerto 3000...
start "NexTrace Frontend" cmd /k "cd /d "C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\frontend" && npm run dev"

echo.
echo  =====================================================
echo   Servicios iniciados correctamente!
echo   - Backend:  http://localhost:8000
echo   - Frontend: http://localhost:3000
echo  =====================================================
echo.

REM Espera 4 segundos y abre el navegador
timeout /t 4 /nobreak > nul
start "" "http://localhost:3000"

exit
