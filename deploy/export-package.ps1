# Corre esto EN TU MAQUINA (donde ya tenes Docker Desktop y el codigo fuente).
# Genera deploy\nextrace-deploy-package.zip: imagenes ya buildeadas + compose + templates de config.
# El server destino NO necesita este repo, ni Python, ni Node, ni npm install: solo Docker.

$ErrorActionPreference = "Stop"
$deployDir = $PSScriptRoot
$root = Split-Path $deployDir -Parent

Set-Location $root
Write-Host "Buildeando imagenes..." -ForegroundColor Cyan
docker compose build
if ($LASTEXITCODE -ne 0) { throw "docker compose build fallo (exit $LASTEXITCODE). No se genera el paquete." }

$pkgDir = Join-Path $deployDir "package"
if (Test-Path $pkgDir) { Remove-Item $pkgDir -Recurse -Force }
New-Item -ItemType Directory -Path $pkgDir | Out-Null

Write-Host "Exportando imagenes a tar..." -ForegroundColor Cyan
docker save nextrace-backend:latest nextrace-frontend:latest -o (Join-Path $pkgDir "nextrace-images.tar")
if ($LASTEXITCODE -ne 0) { throw "docker save fallo (exit $LASTEXITCODE). No se genera el paquete." }

Copy-Item (Join-Path $deployDir "docker-compose.client.yml") $pkgDir
Copy-Item (Join-Path $deployDir ".env.example") $pkgDir
Copy-Item (Join-Path $deployDir "install-client.ps1") $pkgDir
Copy-Item (Join-Path $root "db_config.json.template") (Join-Path $pkgDir "db_config.json.example")

$zipPath = Join-Path $deployDir "nextrace-deploy-package.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path "$pkgDir\*" -DestinationPath $zipPath

Write-Host "Listo: $zipPath" -ForegroundColor Green
Write-Host "Copiar ese zip al server destino, descomprimir y correr install-client.ps1"
