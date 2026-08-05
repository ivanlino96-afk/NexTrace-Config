from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .presentation.api.v1.endpoints import router as api_router
from .presentation.api.v1.trace_audit_router import router as trace_audit_router
from .presentation.api.v1.users_router import router as users_router
from .data.database import db_manager
from .data.repositories.sql_repositories import DbConfigRepositoryImpl

app = FastAPI(
    title="NexTrace Hierarchy Configurator (NHC) API",
    description="Backend de abstracción RESTful para la jerarquía NexTrace_CD6",
    version="1.0.0"
)

# Enable CORS for React local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict to intranet domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routes
app.include_router(api_router, prefix="/api/v1")
app.include_router(trace_audit_router, prefix="/api/v1/trace-audit")
app.include_router(users_router, prefix="/api/v1/users")

@app.on_event("startup")
def startup_event():
    print("Starting NexTrace Hierarchy Configurator API...")
    # Load previously saved configuration if available, otherwise initialize default simulation
    config_repo = DbConfigRepositoryImpl()
    try:
        saved_cfg = config_repo.get_config()
        config_data = {
            "host": saved_cfg.host,
            "port": saved_cfg.port,
            "database": saved_cfg.database,
            "user": saved_cfg.user,
            "pass": saved_cfg.pass_,
            "driver": saved_cfg.driver,
            "status": saved_cfg.status
        }
        db_manager.initialize(config_data)
    except Exception as e:
        print(f"Error loading saved connection config: {e}. Starting in simulation mode.")
        db_manager.initialize()

@app.get("/")
def read_root():
    return {
        "status": "online",
        "system": "NexTrace Hierarchy Configurator (NHC)",
        "database_mode": "Simulation (SQLite)" if db_manager.is_simulation else "Production (SQL Server)"
    }
