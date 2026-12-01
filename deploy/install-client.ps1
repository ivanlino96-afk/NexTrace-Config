# Corre esto EN EL SERVER DESTINO, dentro de la carpeta descomprimida del zip.
# Unico requisito: Docker Desktop/Engine instalado. Nada mas.

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "Docker no esta instalado en este server. Instalar Docker Desktop/Engine primero." -ForegroundColor Red
    exit 1
}

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Creado .env desde template. Completar AZURE_TENANT_ID / AZURE_CLIENT_ID / CORS_ORIGINS antes de usar SSO." -ForegroundColor Yellow
}

if (-not (Test-Path "db_config.json")) {
    Copy-Item "db_config.json.example" "db_config.json"
    Write-Host "Creado db_config.json desde template. Editar host/user/pass del SQL Server antes de iniciar." -ForegroundColor Yellow
}

Write-Host "Cargando imagenes Docker..." -ForegroundColor Cyan
docker load -i nextrace-images.tar

Write-Host "Levantando contenedores..." -ForegroundColor Cyan
docker compose -f docker-compose.client.yml up -d

Write-Host "Listo. Frontend: http://localhost:3000  Backend: http://localhost:8000" -ForegroundColor Green
