$pythonExe  = "C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend\.venv\Scripts\python.exe"
$backendDir = "C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend"
$port       = 8000

$listening = netstat -ano 2>&1 | Select-String ":$port\s.*LISTENING"
if (-not $listening) {
    Start-Process $pythonExe `
        -ArgumentList "-m uvicorn app.main:app --host 0.0.0.0 --port $port" `
        -WorkingDirectory $backendDir `
        -WindowStyle Hidden
}
