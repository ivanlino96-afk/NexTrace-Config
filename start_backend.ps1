try { $host.UI.RawUI.WindowTitle = "NHC Backend (watchdog)" } catch {}

$pythonExe  = "C:\Python314\python.exe"
$backendDir = "$PSScriptRoot\backend"
$port       = 8000
$restarts   = 0

function Clear-Port ([int]$p) {
    $lines = netstat -ano 2>&1 | Select-String ":$p\s"
    foreach ($line in $lines) {
        $pid = ($line.ToString().Trim() -split '\s+')[-1]
        if ($pid -match '^\d+$' -and [int]$pid -gt 4) {
            Stop-Process -Id ([int]$pid) -Force -ErrorAction SilentlyContinue
        }
    }
    if ($lines) { Start-Sleep -Milliseconds 800 }
}

while ($true) {
    $restarts++
    if ($restarts -gt 1) {
        try { Write-Host "[WATCHDOG] Reinicio $restarts - esperando 3s..." -ForegroundColor Yellow } catch {}
        Start-Sleep -Seconds 3
    }

    Clear-Port $port

    try { Write-Host "[WATCHDOG] Iniciando uvicorn intento $restarts..." -ForegroundColor Cyan } catch {}
    Set-Location $backendDir
    & $pythonExe -m uvicorn app.main:app --host 0.0.0.0 --port $port

    try { Write-Host "[WATCHDOG] Backend termino exit=$LASTEXITCODE. Reiniciando..." -ForegroundColor Yellow } catch {}
}
