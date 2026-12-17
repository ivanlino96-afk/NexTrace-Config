import asyncio
import traceback
from fastapi import FastAPI, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .presentation.api.v1.endpoints import router as api_router
from .presentation.api.v1.trace_audit_router import router as trace_audit_router
from .presentation.api.v1.users_router import router as users_router
from .presentation.api.v1.lookup_router import router as lookup_router
from .presentation.api.v1.workflow_router import router as workflow_router
from .presentation.api.v1.nhc_hierarchy_router import router as nhc_hierarchy_router
from .presentation.api.v1.area_flow_router import router as area_flow_router
from .presentation.api.v1.fix_advisor_router import router as fix_advisor_router
from .presentation.api.v1.access_router import router as access_router
from .data.database import db_manager
from .data.repositories.sql_repositories import DbConfigRepositoryImpl
from .data.site_store import seed_sites_from_env
from .core.config import CORS_ORIGINS, INDEX_CHECK_INTERVAL_HOURS, MAPPING_SCAN_HOUR, MAPPING_SCAN_INTERVAL_HOURS
from .core.security import get_current_user
from .usecases.index_health_usecases import index_health_loop
from .usecases.mapping_agent_usecases import mapping_scan_loop

app = FastAPI(
    title="NexTrace Hierarchy Configurator (NHC) API",
    description="Backend de abstracción RESTful para la jerarquía NexTrace_CD6",
    version="1.0.0"
)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exc()
    print(f"[500] {request.method} {request.url.path}\n{tb}")
    return JSONResponse(
        status_code=500,
        content={"detail": str(exc) or "Internal server error"},
    )

# Enable CORS for React local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routes (protected by Azure AD bearer token)
app.include_router(api_router, prefix="/api/v1", dependencies=[Depends(get_current_user)])
app.include_router(trace_audit_router, prefix="/api/v1/trace-audit", dependencies=[Depends(get_current_user)])
app.include_router(users_router, prefix="/api/v1/users", dependencies=[Depends(get_current_user)])
app.include_router(lookup_router, prefix="/api/v1/lookup", dependencies=[Depends(get_current_user)])
app.include_router(workflow_router, prefix="/api/v1/workflow", dependencies=[Depends(get_current_user)])
app.include_router(nhc_hierarchy_router, prefix="/api/v1/nhc", dependencies=[Depends(get_current_user)])
app.include_router(area_flow_router, prefix="/api/v1/area-flow", dependencies=[Depends(get_current_user)])
app.include_router(fix_advisor_router, prefix="/api/v1/fix-advisor", dependencies=[Depends(get_current_user)])
# /access/me solo exige token válido (la pantalla "sin rol" la necesita); el resto exige admin por ruta.
app.include_router(access_router, prefix="/api/v1/access")

@app.on_event("startup")
def startup_event():
    print("Starting NexTrace Hierarchy Configurator API...")
    # Load previously saved configuration if available, otherwise initialize default simulation
    config_repo = DbConfigRepositoryImpl()
    try:
        seed_sites_from_env()
    except Exception as e:
        print(f"Error seeding sites from NHC_SITES_JSON: {e}")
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

@app.on_event("startup")
async def start_index_health_loop():
    app.state.index_health_task = asyncio.create_task(index_health_loop(INDEX_CHECK_INTERVAL_HOURS))

@app.on_event("shutdown")
async def stop_index_health_loop():
    task = getattr(app.state, "index_health_task", None)
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

@app.on_event("startup")
async def start_mapping_scan_loop():
    app.state.mapping_scan_task = asyncio.create_task(mapping_scan_loop(MAPPING_SCAN_HOUR, MAPPING_SCAN_INTERVAL_HOURS))

@app.on_event("shutdown")
async def stop_mapping_scan_loop():
    task = getattr(app.state, "mapping_scan_task", None)
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

@app.get("/")
def read_root():
    return {
        "status": "online",
        "system": "NexTrace Hierarchy Configurator (NHC)",
        "database_mode": "Simulation (SQLite)" if db_manager.is_simulation else "Production (SQL Server)"
    }
