# NexTrace Hierarchy Configurator (NHC) — Referencia Técnica Completa

> **Propósito de este documento**: dar a otra IA (o a un ingeniero sin contexto previo) todo lo necesario para entender, mantener y extender esta aplicación sin tener que leer el repositorio completo. Cubre stack, arquitectura, cada Stored Procedure y tabla de SQL Server, cada endpoint del backend, y cada vista/viewmodel/componente del frontend.
>
> ⚠️ **Nota de seguridad**: este documento NO contiene credenciales, IPs de servidor, usuarios ni passwords reales. `backend/db_config.json` contiene un host/usuario/password reales en texto plano — **nunca** incluir su contenido real en este documento ni en ningún otro compartido externamente.
>
> Generado por exploración exhaustiva del código fuente (backend + frontend) el 2026-11-30.

---

## Tabla de contenidos

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Arquitectura general](#3-arquitectura-general)
4. [Reglas de negocio transversales](#4-reglas-de-negocio-transversales)
5. [Backend — Capa de Datos (SQL Server, Stored Procedures, tablas, cache)](#5-backend--capa-de-datos)
6. [Backend — Capa de API, UseCases, Schemas y Core](#6-backend--capa-de-api-usecases-schemas-y-core)
7. [Frontend — Capa Domain + Data (entidades, ApiService, DI, auth)](#7-frontend--capa-domain--data)
8. [Frontend — Vistas y ViewModels](#8-frontend--vistas-y-viewmodels)
9. [Frontend — Componentes reutilizables](#9-frontend--componentes-reutilizables)
10. [Sistema de diseño](#10-sistema-de-diseño)
11. [Historial evolutivo (resumen de changelog)](#11-historial-evolutivo-resumen-de-changelog)

---

## 1. Resumen ejecutivo

**NexTrace Hierarchy Configurator (NHC)** es una aplicación web interna de **Nexteer Automotive** que gestiona, audita y diagnostica la plataforma de trazabilidad de manufactura **NexTrace**, instalada en múltiples plantas (P61, P68, ...) y líneas de distintos clientes OEM (Ford, BMW, GM, Stellantis).

NHC resuelve tres problemas relacionados pero distintos:

1. **Configuración de jerarquía** (Wizard): dar de alta la jerarquía física `Cell → Assembly → Group → Operation (Station)` que SQL Server usa para interpretar los datos que llegan desde los PLCs de planta.
2. **Diagnóstico y reparación de datos** (Trace Audit / Fix Error Wizard): cuando el motor de parseo de NexTrace (`_TA_PARSE_RESULT_NHC`) falla en convertir un registro crudo del buffer en trazabilidad, NHC permite clasificar el error, entender su causa raíz (un string `DATA` malformado, un mapeo de columnas faltante, un serial inválido, etc.) y generar/ejecutar el SQL de reparación correcto, todo con confirmación explícita del usuario.
3. **Seguimiento ejecutivo de proyectos** (Report / Time Plan): gestión de proyectos de implementación de trazabilidad por línea, con Gantt de cronograma, KPIs de avance y exportación a PowerPoint para presentar a gerencia.

Además incluye: un editor visual de flujo de proceso (Workflow/Area Flow, basado en React Flow), un motor de ingesta automática desde servidores externos (Record Pull), monitoreo de salud de índices SQL Server, un Lookup Tool genérico de solo lectura, y un asistente conversacional (JARVIS) y un asistente de IA para sugerir arreglos de errores (Fix Advisor), ambos basados en LLM (Claude/Gemini).

---

## 2. Stack tecnológico

### Frontend (`frontend/`)
- **React** 19.0.1 + **React-DOM** 19.0.1
- **TypeScript** ~5.8.2
- **Vite** ^6.2.3 (dev server puerto 3000)
- **Tailwind CSS** ^4.1.14 (vía plugin `@tailwindcss/vite`, sin `tailwind.config` clásico) — **sin librerías de componentes UI** (no MUI/Ant Design/Shadcn), todo hecho a mano
- **Motion** (Framer Motion) ^12.23.24 — animaciones
- **lucide-react** ^0.546.0 — único set de iconos permitido
- **@azure/msal-browser** ^5.22.0 — SSO Azure AD / Microsoft Entra ID
- **@xyflow/react** (React Flow) ^12.11.2 — editor visual Workflow / Area Flow
- **@dagrejs/dagre** ^3.1.1 — auto-layout de diagramas derivados (Serial Flow)
- **@tanstack/react-virtual** ^3.14.10 — virtualización de tablas grandes
- **pptxgenjs** ^4.0.1 — exportación de Report a PowerPoint
- **xlsx** (SheetJS) ^0.18.5 — import/parse de Excel/CSV
- **@google/genai** ^2.4.0 — cliente Gemini (Fix Advisor Agent)
- **express** + **dotenv** — servidor de producción que sirve el build estático
- **@playwright/test** — tests E2E
- Sin librerías de charts: todos los gráficos son **SVG inline** hechos a mano.

### Backend (`backend/`)
- **Python** + **FastAPI** 0.141.1 + **uvicorn[standard]**
- **SQLAlchemy** ≥2.0.36 (Core, no ORM declarativo salvo tablas mínimas de metadata)
- **pyodbc** ≥5.1.0 (driver ODBC 17 hacia SQL Server)
- **Pydantic** ≥2.9.0
- **PyJWT[crypto]** — validación de JWT de Azure AD (SSO, sin client secret)
- **anthropic** SDK ≥0.30.0 — Claude (JARVIS, Fix Advisor)
- **PyYAML**, **python-dotenv**

### Bases de datos
- **Producción**: SQL Server (vía pyodbc), múltiples bases por planta/línea (ej. `NexTrace_CD6`, `CD6_Actuators`) + una base fija `NexTrace` (esquema `NHC_*` de metadata propia + tablas de Record Pull/Blacklist).
- **Simulación (fallback automático)**: SQLite local (`simulation_<database>.db`, `simulation_nhc.db`), autocreada con seed de datos mock si la conexión a SQL Server falla al iniciar.

### Despliegue
- Docker Compose: backend puerto 8000, frontend servido vía Nginx/Express puerto 3000.
- Health-check automático del backend vía Windows Task Scheduler (`NHC-Backend-HealthCheck`, cada 60s).

---

## 3. Arquitectura general

Ambos lados siguen **Clean Architecture**: `Presentation → UseCases → Domain → Data`. No se saltan capas (aunque, ver nota en §7.4, varios módulos nuevos del frontend llaman `ApiService` directo desde el ViewModel, sin pasar por UseCase/Repository).

```
┌─────────────────────────────────────────────────────────────┐
│ FRONTEND (React + TS)                                       │
│  Views ── ViewModels (hooks use*.ts) ── UseCases ── Repos    │
│                                           └── ApiService (único punto HTTP, /api/v1) │
└───────────────────────────┬───────────────────────────────────┘
                             │ HTTPS + Bearer JWT (Azure AD)
┌───────────────────────────▼───────────────────────────────────┐
│ BACKEND (FastAPI)                                              │
│  Routers (presentation/api/v1) ── UseCases ── Repositories     │
│                                                 └── DatabaseManager (SQLAlchemy/pyodbc) │
└───────────────────────────┬───────────────────────────────────┘
                             │
         ┌───────────────────┴───────────────────┐
         ▼                                        ▼
   SQL Server (producción,                  SQLite (simulación,
   múltiples DBs por planta/línea)          fallback automático)
```

Archivos clave de cada lado:

**Frontend**
- `frontend/src/di.ts` — contenedor de Inyección de Dependencias manual (singletons).
- `frontend/src/data/datasources/api.ts` — `ApiService`, único punto HTTP de toda la app (~150 métodos).
- `frontend/src/presentation/viewmodels/` — hooks de lógica de UI (uno por feature).
- `frontend/src/presentation/views/` — 12 vistas (pantallas completas).
- `frontend/src/presentation/components/` — ~45 componentes reutilizables (modales, cards, UI genérica).

**Backend**
- `backend/app/main.py` — entrypoint FastAPI, registra 8 routers, todos protegidos por JWT de Azure AD.
- `backend/app/data/database.py` — `DatabaseManager`, singleton que centraliza TODO el acceso a datos (~1940 líneas).
- `backend/app/presentation/api/v1/*.py` — 8 routers REST.
- `backend/app/data/models.py` + `backend/app/data/nhc_models.py` — tablas SQLAlchemy Core.
- `backend/scripts/*.sql` — definiciones reales de los Stored Procedures del motor de parseo.

---

## 4. Reglas de negocio transversales

Estas reglas aplican en **todo** el sistema (frontend y backend) y no deben romperse al extender la app:

- **`StationID`**: debe empezar con `SD` y tener exactamente 11 caracteres. Se fuerza `toUpperCase()` en todos los puntos de alta.
- **`OP number`**: debe ser múltiplo de 5.
- **DELETE de `TA_LINE_OPERATION` bloqueado permanentemente** — el endpoint `DELETE /operations/{id}` devuelve HTTP 403 siempre, sin excepción (ni frontend ni backend permiten bypass). Distinto de Record Pull Groups/Stations, que sí permiten borrado real con doble confirmación admin (escribir "DELETE").
- **Toda query de lectura sobre tablas de producción usa `WITH (NOLOCK)`** — evita bloqueos sobre tablas de alta frecuencia de escritura.
- **Assembly names**: se auto-convierten a mayúsculas y los espacios se reemplazan por `_` (máx. 5 caracteres en algunos contextos).
- **Palabras clave que excluyen estaciones de auditoría**: `RECOVERY`, `RECUPERACION`, `PRUEBA`, `PRUEBAS`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`, `ANÁLISIS`.
- **Toda mutación (INSERT) pasa por un modal de confirmación SQL** visible al usuario antes de ejecutarse — nunca hay un POST que dispare directo sin que el usuario vea el statement exacto.
- **Autenticación 100% Azure AD (SSO)**: toda la API exige JWT válido (`Depends(get_current_user)` global en `main.py`); toda mutación exige además el rol `rol.admin` (`Depends(require_admin)`). No hay cuentas de autenticación propias de la app.
- **SQL dinámico nunca se arma con f-strings sin escapar** en los endpoints — o se parametriza (`sp_executesql`, bind params) o, cuando debe mostrarse al usuario antes de ejecutar (confirmación SQL), se escapan comillas simples manualmente (`'` → `''`).
- Un modal "Administrator Access" con credenciales hardcodeadas (`admin`/`admin`) coexiste intencionalmente con el SSO real — es una capa adicional de confirmación para acciones sensibles, no el mecanismo de autenticación principal.

---

## 5. Backend — Capa de Datos

### 5.1 `DatabaseManager` (`backend/app/data/database.py`, ~1940 líneas)

Singleton (`db_manager`) que centraliza TODO el acceso a datos del backend. Dos engines SQLAlchemy independientes:

- **`self.engine` / `self.SessionLocal`** — apunta a la "DB activa" seleccionada en Settings (ej. `NexTrace_CD6`, `CD6_Actuators`). Modo dual:
  - **Producción**: `mssql+pyodbc://user:pass@host:port/db?driver=...` vía `create_engine` con `pool_pre_ping=True, pool_recycle=3600`.
  - **Simulación (fallback)**: SQLite local `simulation_<database>.db`, autocreada con `metadata.create_all()` + seed de datos mock. El fallback ocurre automáticamente si la conexión a SQL Server falla en `initialize()`.
- **`self.nhc_engine` / `self.NHCSessionLocal`** — engine FIJO a la base `NexTrace` (esquema `dbo.NHC_*`), independiente de cuál sea la DB activa.
- **`self._nexttrace_engine_cache`** — engine cacheado y reutilizado (pool persistente) para llamadas repetidas a `[NexTrace]` (Record Pull, SQL Agent jobs).

#### Métodos clave y qué tabla/SP tocan

| Método | Tabla(s) / SP | Notas |
|---|---|---|
| `initialize(config)` | — | Conecta a SQL Server o cae a SQLite. |
| `test_connection(config)` | `SELECT 1` | Timeout 5s. |
| `discover_databases(config)` | `sys.databases` | `WHERE name NOT IN (...) AND HAS_DBACCESS(name)=1`. |
| `discover_remote_databases/tables/name_columns` | `sys.databases`, `INFORMATION_SCHEMA.TABLES/COLUMNS` | Usado por wizards de Record Pull. `discover_name_columns` busca columnas `NAME[0-9][0-9][0-9]`. |
| `get_record_pull_sources/groups/stations/models/destinations` | `[NexTrace].dbo.RecordPullSources/Groups/Stations/Models/Destinations` | Todas con `WITH (NOLOCK)`. |
| `insert_record_pull_*` | ídem | `INSERT ... OUTPUT INSERTED.ID` vía `raw_connection()` + cursor crudo (pyodbc no expone `lastrowid` confiable). |
| `delete_record_pull_group` | `RecordPullStations` (check), `RecordPullGroups` (delete) | Bloquea el delete si hay estaciones asociadas → `EntityInUseError`. |
| `execute_sp_record_pull_debug(group_id, debug)` | `EXEC sp_Pre_Proc_Pull_Recs_By_RecID` | `SET ARITHABORT ON` antes del EXEC (iguala session setting de SSMS para reusar plan cache). |
| `get_record_pull_pending_counts` | `COUNT_BIG` en la tabla fuente configurada | Cuenta pendientes por estación después de `LastRecID`. Mapping Audit solicita también el total elegible en la misma consulta para calcular el avance. |
| `execute_sp_record_pull_manual` | `EXEC sp_Pre_Proc_Pull_Recs_By_Station_Manual` | Pull manual de una sola estación. |
| `commit_record_pull_group_cursor` | `RecordPullGroups` | Valida `last_rec_id >= LastRecID` actual antes de `UPDATE`. |
| `create_sql_agent_job(...)` | `msdb.dbo.sysjobs/sysjobsteps/sysjobschedules/sysjobservers` | Transacción T-SQL vía `sp_add_job/sp_add_jobstep/sp_add_jobschedule/sp_add_jobserver`. |
| `get_record_pull_groups_job_status()` | `msdb.dbo.sysjobsteps` | Regex Python `Input_RecordPullGroupsID\s*=\s*(\d+)` sobre `s.command` para mapear Job↔Grupo. |
| `execute_quick_query` | `[<db>].dbo._status_backup` | CTE `ROW_NUMBER() OVER (PARTITION BY StationID ORDER BY Timestamp DESC)`. |
| `get_audit_comparison` | `TA_LINE_OPERATION` (nextrace), `_status_backup`/`Tbl_Trazabilidad` (global), `StationBlacklist` | Cache JSON `audit_cache_<nextrace_db>_<global_db>.json`. |
| `get_index_fragmentation()` | `sys.indexes`, `sys.tables`, `sys.dm_db_index_physical_stats` | `SET LOCK_TIMEOUT 60000`. |
| `save_mapping_rows` | `[<target_db>].dbo.TA_LINE_OPERATION_MAP` | Bulk INSERT por concatenación de strings con escape manual — **intencional**, para poder mostrar el SQL en el modal de confirmación. |
| `fetch_schema_variants` | `[<db>].dbo._status_backup` | Agrupa últimas N filas por "firma" de columnas no vacías → detecta variantes históricas de schema. |

**Patrón transversal**: casi todas las SELECT usan `WITH (NOLOCK)`. Los INSERT que necesitan el ID autogenerado usan `raw_connection()` + cursor crudo con `OUTPUT INSERTED.ID` en vez del ORM.

### 5.2 Modelos SQLAlchemy Core

#### `backend/app/data/models.py` — esquema de negocio NexTrace (tablas reales de planta)

| Tabla | Columnas | Rol |
|---|---|---|
| `TA_LINE_CELL` | `ID` (PK), `NAME` | Nivel más alto de la jerarquía: célula de producción. |
| `TA_ASSEMBLY_DEF` | `id` (PK), `Name` (unique), `Description`, `Parent`, `MainSerial`, `SerialLength` | Definición de tipo de ensamble/componente. `Parent` referencia a otro `Name` (árbol de componentes). |
| `TA_LINE_GROUP` | `id` (PK), `id_CELL` (FK), `OP`, `Description`, `AssemblyName`, `isAsmOP_or_FTC`, `Force_UTT_Check`, `Force_EmptySerials`, `PLC_PassValue` | Grupo de operación dentro de una célula. |
| `TA_LINE_OPERATION` | `ID` (PK), `id_GROUP` (FK), `StationOP`, `StationID` (unique), `StationName`, `Deleted`, `Complex_FTQ`, `FTQ_DATA_Result`, `FTQ_DATA_UTT`, `DoNotMove` | La **estación física** real — unidad mínima configurable en NHC. |
| `StationBlacklist` | `StationID` (PK), `DatabaseContext`, `Reason`, `CreatedBy`, `CreatedAt` | Excepciones de auditoría. |
| `TA_LINE_OPERATION_MAP` | (definición SQLAlchemy mínima; ver columnas reales en §5.3) | Mapeo de headers del DATA string a columnas lógicas. |
| `TA_BUFFER_TABLE` | (definición SQLAlchemy mínima; ver columnas reales en §5.3) | Cola de entrada de registros crudos del PLC. |

#### `backend/app/data/nhc_models.py` — esquema propio de NHC (metadata de la app, prefijo `NHC_`)

Vive en la base `NexTrace` vía `nhc_engine`, independiente de la DB activa:

| Tabla | Columnas | Rol |
|---|---|---|
| `NHC_Plant` | `id`, `name` (unique), timestamps | Planta física (P61, P68). |
| `NHC_Client` | `id`, `plant_id` (FK), `name` | Cliente/OEM dentro de una planta. |
| `NHC_Area` | `id`, `client_id` (FK), `name`, `database_name` | Área/línea ligada a una DB NexTrace física. |
| `NHC_Workflow_Project` | `id` (uuid), `name`, `cell_id`, `cell_name`, `area_id`, `theme` | Proyecto de diagrama de flujo (WorkflowView). |
| `NHC_Workflow_Node` / `NHC_Workflow_Edge` | nodos/edges React Flow | Diagrama editable. |
| `NHC_Workflow_Node_Model` | `node_id` (FK), `model_number` | Modelos asociados a un nodo. |
| `NHC_Area_Flow_Node` / `NHC_Area_Flow_Edge` | análogo pero a nivel `client_id` | Diagrama "por área" (zoom superior a Workflow). |

### 5.3 Tablas reales de SQL Server de producción (usadas vía SQL crudo, no declaradas en SQLAlchemy)

- **`TA_BUFFER_TABLE`** — cola de entrada. Columnas reales: `ID, Timestamp, PLCID, StationOP, StationID, DataFunction, Serial, Status, PLC_Status, Model, PN, Counter, Data, GUID, PROCESSING_ERROR`.
- **`TA_BUFFER_TABLE_DONE`** — espejo de registros ya procesados (patrón "mover": se inserta ahí y se borra del buffer original).
- **`_TRACEABILITY`** — tabla final de trazabilidad. Columnas `Data001`-`Data050` (hasta 50 valores mapeados) + metadatos (`Timestamp, PLCID, StationOP, StationID, DataFunction, Serial, Status, PLC_Status, Model, PN, StationName, FTQ_Result, FTQ_ErrorGroup, FTQ_UTT, MasterPart, OrigSerial`).
- **`_TRACEABILITY_EXT`** — extensión 1:1 con `_TRACEABILITY` para datos fuera de las 50 columnas Data.
- **`_ASSEMBLY_TABLE`** — nodos de genealogía: `Assembly_ID, Assembly_Name, Assembly_Data` (serial), `Timestamp`.
- **`_GEN_ASSEMBLY`** — relación padre-hijo de genealogía: `Data_ID, Parent_Data_ID, MainSerial`.
- **`_GEN_TRACEABILITY`** — vincula una genealogía con el registro de trazabilidad que la generó.
- **`GUID_TRACEABILITY_CROSS_REFERENCE`** — mapea `GUID` externo (NexTrace Lite) a `Traceability_ID`/`Buffer_ID`. Tuvo un bug de 9 años donde el INSERT fallaba siempre (ahora bypasseado con `IF @GUID IS NOT NULL`).
- **`TA_LINE_OPERATION_MAP`** — columnas reales completas: `ID, id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, TYPE, FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder, Report, AssemblyName, Numeric, Multiplier, UOMCode, Y_Axis, X_Axis`.
- **`TA_LINE_OPERATION_MAPPING`** — variante/alias histórico usado en validación UTT: `LINE_OPERATION, NAME_IN_HEADER, NAME_IN_TABLE`.
- **`NexTrace_summary`** — una fila por `StationID` con `LastUpdate, LastRecordTimestamp, NexTraceProject, StationName` (heartbeat por estación, UPSERT manual).
- **`Pre_Proc_Asm_Messages`** — log de errores de inserción en `GUID_TRACEABILITY_CROSS_REFERENCE`: `Server, DBName, TableName, StationID, Serial, TimeStamp, Severity, Error_Message, Error_MSG_Date`.
- **`_status_backup`** — tabla "Global DB" (fuera de NexTrace) usada para auditoría. Columnas dinámicas tipo "status-table" (`Name000..Name999`/`Data000..Data999`).
- **`Tbl_Trazabilidad`** — tabla alternativa de fallback cuando `_status_backup` no existe.
- **`RecordPullSources/Groups/Stations/Models/Destinations`** (en `[NexTrace].dbo`) — configuración del motor "Record Pull".
- **`RecordPullMessages`** — log de ejecución de `sp_Pre_Proc_Pull_Recs_By_RecID`.
- **`msdb.dbo.sysjobs/sysjobsteps/sysjobschedules/sysjobservers/sysjobhistory`** — tablas de sistema de SQL Server Agent.
- **`sys.dm_db_index_physical_stats`, `sys.indexes`, `sys.tables`, `sys.databases`, `INFORMATION_SCHEMA.*`** — vistas de sistema para introspección.

### 5.4 Stored Procedures de SQL Server (`backend/scripts/*.sql`)

#### 5.4.1 `[dbo].[_TA_PARSE_RESULTS_NHC]` (wrapper activo)

```sql
EXEC _TA_PARSE_RESULTS_NHC @TOP=500, @StatOP=NULL, @Debug=0, @ReturnDetails=1, @DateFrom=NULL, @DateTo=NULL
```

Itera el buffer y llama al SP hijo por cada fila:
1. Lee hasta `@TOP` filas de `TA_BUFFER_TABLE` con `PROCESSING_ERROR=0`, opcionalmente filtradas por `@StatOP` y rango de fecha.
2. Si `@ReturnDetails=1`, emite snapshot inicial + conteo (si `@Debug=1`).
3. `WHILE` sobre cada fila (tabla temporal con `IDENTITY`): extrae columnas y llama `EXEC dbo._TA_PARSE_RESULT_NHC @ID, @TIMESTAMP, ..., @Debug`.
4. Mide `DurationMs` por iteración.
5. Si `@ReturnDetails=1`, emite timings + resumen.
6. `@ReturnDetails=0` se usa en drenados masivos para evitar transmitir por red miles de filas descartadas (causa histórica de waits `ASYNC_NETWORK_IO`).

#### 5.4.2 `[dbo].[_TA_PARSE_RESULT_NHC]` — el corazón del sistema (~2025 líneas)

```sql
_TA_PARSE_RESULT_NHC @ID, @TIMESTAMP, @PLCID, @StationOP, @StationID, @DataFunction,
                      @Serial, @Status, @PLC_Status, @Model, @PN, @COUNTER, @DATA, @GUID, @Debug=0
```

Parsea **un registro individual** del buffer y lo convierte en trazabilidad + genealogía. Pipeline de 15 etapas (loggeadas en `@StepLog`):

| # | Etapa | Qué hace |
|---|---|---|
| 0 | Parámetros entrada | Valida/loggea los parámetros recibidos. |
| 1 | RFID handling | Si `@DATA` empieza con `'RFID,'`, decodifica vía `_TA_PARSE_RFID`. Error → sev 20 "RFID CONVERSION ERROR". |
| 2 | Data parsing | `_TA_RemoveControlChars` → `tvf_explodeString` (TVF recursiva) parte el DATA en pares Name/Value. Si `@COUNTER*2 != @REAL_COUNTER` → sev 11 "WRONG DATA AMOUNT" (bug histórico "error 12": DATA con número impar de tokens). |
| 3 | Station resolution | Resuelve `@LineOpId`, `@GroupID`, `@mainSN`, flags de `TA_LINE_OPERATION`/`GROUP`/`ASSEMBLY_DEF`. Sin match → sev 10 "UNDEFINED OPERATION". |
| 4 | Serial validation | `isValidSerial`. Inválido: según config puede sustituir por "Empty serial", marcar "Invalid serial" y continuar, insertar registro UTT directo y `RETURN -79`, o sev 60 "Wrong serial length". |
| 5-6 | FTQ Step 1/2 | Compara con run anterior; determina Pass/Fail contra `PLC_PassValue`. |
| 7 | Data Mapping | Mapea cada par Name/Value contra `TA_LINE_OPERATION_MAP` hacia `@p001`..`@p0XX` (hasta 50). |
| 8 | FTC check | Ejecuta query de First Time Complete si aplica. |
| 9 | Traceability INSERT | **INSERT estático parametrizado** a `_TRACEABILITY` (reemplazó un `EXEC(@strsql)` dinámico que causaba plan cache churn). Luego INSERT a `_TRACEABILITY_EXT` si corresponde. |
| 10-11 | Genealogy | Inserta/actualiza `_ASSEMBLY_TABLE` y construye el árbol padre-hijo en `_GEN_ASSEMBLY` + resumen en `_GEN_TRACEABILITY` (soporta ensambles multi-componente). |
| 12 | Buffer move | Mueve la fila a `TA_BUFFER_TABLE_DONE`, borra del buffer original, actualiza `NexTrace_summary`, inserta en `GUID_TRACEABILITY_CROSS_REFERENCE` si `@GUID IS NOT NULL`. |
| 13-14 | PSM / Simple Alerts | Chequeos estadísticos adicionales post-insert. |

**Modo Debug** (`@Debug=1`): transacción externa `_DEBUG_WRAP`, siempre revertida — usado por el Fix Error Wizard para "probar" un registro sin alterar datos reales.

**Catálogo de severidades** (`RAISERROR(msg, sev, N)`, `N` = código de error que clasifica el frontend):
`10` Undefined operation · `11` Wrong data amount ("error 12") · `12`/`21`/`22` FTQ step 1 · `20` RFID conversion error · `40` Missing UTT description · `41` Unknown FTQ status · `60` Wrong serial length · `80` Error moviendo a buffer done · `81` Error FTC query · `84` Error crítico insert `_TRACEABILITY_EXT` · `85` Error función de ensamble · `126` Error insert `GUID_TRACEABILITY_CROSS_REFERENCE` (logueado sin abortar).

#### 5.4.3 `[dbo].[_TA_PARSE_RESULTS]` + `[dbo].[_TA_PARSE_RESULT]` (versión LEGACY)

Predecesor del wrapper NHC, mismo patrón pero sin `@StatOP`/`@DateFrom`/`@DateTo` ni propagación de `@Debug`. Sigue en uso en instalaciones que no pasaron por el refactor NHC.

#### 5.4.4 `[dbo].[sp_Pre_Proc_Pull_Recs_By_RecID]` (vive en `[NexTrace]`)

```sql
sp_Pre_Proc_Pull_Recs_By_RecID @Input_RecordPullGroupsID INT, @Input_Debug BIT = 0
```

Motor de "Record Pull": trae registros nuevos desde una tabla EXTERNA hacia `TA_BUFFER_TABLE` de la DB destino.
1. Lee config del grupo (`RecordPullGroups` JOIN `Sources`/`Destinations`).
2. Arma lista de estaciones desde `RecordPullStations`.
3. Construye `WHERE ID > @LastRecID` + filtros opcionales (DataFunction, StationID, Model).
4. Según configuración, arma uno de 3 SELECT dinámicos (mismo servidor Name/Data, status-columns, o servidor externo vía `OPENROWSET`).
5. Cursor sobre el resultado; INSERT parametrizado a `TA_BUFFER_TABLE` por fila.
6. Al final: actualiza `RecordPullGroups.LastRecID`/`LastRunTime`, loguea en `RecordPullMessages`.
7. `@Input_Debug=1`: devuelve resultado como SELECT, no persiste nada.

#### 5.4.5 Otros SPs/funciones referenciadas (definiciones viven solo en SQL Server, no en el repo)
`sp_Pre_Proc_Count_Pending_By_Station`, `sp_Pre_Proc_Pull_Recs_By_Station_Manual`, `_TA_Parameter(name, default)`, `_TA_RemoveControlChars`, `tvf_explodeString`, `isValidSerial`, `_TA_GetStationName`, `_TA_PARSE_RFID`, `udf_AddQuotesBeforeAndAfterComma`, `udf_SplitStrings`.

#### 5.4.6 `_TA_CreateMapping` (invocado desde Python)

Analiza el `DATA` string de una estación y genera/propone el mapeo hacia `TA_LINE_OPERATION_MAP` (`@display_only=1` para preview sin persistir). Bug conocido: aborta y reporta "no mapping" si el DATA string tiene número impar de tokens (mismo root cause que el "error 12").

### 5.5 Archivos de configuración / cache JSON (runtime, en `backend/`)

| Archivo | Escrito por | Esquema | Propósito |
|---|---|---|---|
| `db_config.json` | `DbConfigRepositoryImpl` | `{host, port, database, user, pass, driver, status, is_simulation, available_databases}` | Credenciales activas (⚠️ password en texto plano — nunca exponer). |
| `db_relations.json` | Endpoints `/config/relations` | Mapeo Global DB ↔ NexTrace DB | Usado por Audit View. |
| `audit_cache_<nextrace_db>_<global_db>.json` | `get_audit_comparison` | `{nextrace_stations, global_stations, global_stations_names, nextrace_sql, global_sql}` | Evita re-ejecutar queries pesadas en cada carga; solo se refresca con `force_refresh=true` explícito. |
| `dashboard_kpi_cache_<db>.json` | `get_dashboard_kpi_snapshot` | `{cellsCount, groupsCount, machinesCount, activePct, mappedPct, capturedAt}` | Snapshot anterior vs actual (tendencia de KPIs). |
| `station_ready_cache_<db>.json` | `set_station_ready` | `{readyOperationIds: [int]}` | Flag manual "X-Trace Up to Date" — no toca `TA_LINE_OPERATION`. |
| `mapping_audit_cache_<db>.json` | `set_mapping_audit_key` | `{mappedStationKeys: [string]}` (clave `StationOP_StationID`) | Flag manual "Mapped" en Mapping Audit. |
| `variant_cache_<op>_<code>.json` | Fix Error Wizard | IDs + timestamps por variante | Cache incremental de clasificación de errores (solo reclasifica filas nuevas). |
| `index_health_cache_<db>.json` | `index_health_usecases.py` | Snapshot de fragmentación | Resultado del loop periódico de salud de índices. |
| `simulation_<database>.db` / `simulation_nhc.db` | SQLAlchemy `metadata.create_all()` | Esquema espejo de `models.py`/`nhc_models.py` | SQLite fallback cuando no hay SQL Server disponible. |

---

## 6. Backend — Capa de API, UseCases, Schemas y Core

### 6.1 Entrypoint — `backend/app/main.py`

FastAPI app `"NexTrace Hierarchy Configurator (NHC) API"` v1.0.0.

- **Exception handler global**: excepción no capturada → HTTP 500 `{"detail": str(exc)}` + log de traceback.
- **CORS**: `CORSMiddleware`, orígenes desde `.env` (default `http://localhost:3000`).
- **Routers registrados** (todos bajo `/api/v1/*`, todos protegidos globalmente por JWT de Azure AD):

  | Prefix | Router | Archivo |
  |---|---|---|
  | `/api/v1` | `api_router` | `endpoints.py` |
  | `/api/v1/trace-audit` | `trace_audit_router` | `trace_audit_router.py` |
  | `/api/v1/users` | `users_router` | `users_router.py` |
  | `/api/v1/lookup` | `lookup_router` | `lookup_router.py` |
  | `/api/v1/workflow` | `workflow_router` | `workflow_router.py` |
  | `/api/v1/nhc` | `nhc_hierarchy_router` | `nhc_hierarchy_router.py` |
  | `/api/v1/area-flow` | `area_flow_router` | `area_flow_router.py` |
  | `/api/v1/fix-advisor` | `fix_advisor_router` | `fix_advisor_router.py` |

- **Startup**: carga `db_config.json` e inicializa `db_manager` (o simulación si falla); lanza `index_health_loop` (chequeo periódico de fragmentación, default cada 6h).
- **Shutdown**: cancela la tarea del index health loop.
- `GET /` (sin auth): healthcheck.

### 6.2 Autenticación — SSO Azure AD (Microsoft Entra ID)

- **`backend/app/core/config.py`**: carga `.env` (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `CORS_ORIGINS`, `VAULT_PATH`, `ANTHROPIC_API_KEY`, `FIX_ADVISOR_MODEL`, `INDEX_CHECK_INTERVAL_HOURS`).
- **`backend/app/core/security.py`**:
  - Valida JWT **sin client secret**, contra el JWKS del tenant (`PyJWKClient`).
  - Acepta issuers v1.0 y v2.0.
  - `get_current_user()` → `AuthenticatedUser(oid, name, email, is_admin)`; `is_admin` = `"rol.admin" in claims["roles"]`.
  - `require_admin()` → 403 si no es admin.
  - Sin token válido → 401.

**Regla de negocio**: toda mutación de datos requiere rol Admin de Azure AD; las lecturas solo requieren estar autenticado.

### 6.3 Router `endpoints.py` (prefix `/api/v1`)

**Exception handling centralizado**: `EntityInUseError`→409, `ValueError`→400, `IntegrityError` unique→409/FK→422, `OperationalError`/timeout→503.

- **Dashboard**: `GET /dashboard/metrics`, `POST /dashboard/kpi-snapshot` (admin), `GET/POST /dashboard/station-ready` (POST admin).
- **Cells/Assemblies/Groups/Operations**: CRUD con validaciones de negocio (anti-ciclo en Assembly.Parent, auto-seed "NONE", unicidad StationID). `DELETE /operations/{id}` → **siempre 403**. `PATCH /operations/{id}/fields` (admin) actualiza StationName/StationID y propaga OP al grupo si cambia.
- **Config SQL Server**: `GET/POST /config`, `/config/test`, `/config/discover-databases`, `POST /config/create-database` (admin, SSE de progreso humanizado).
- **Record Pull**: discovery remoto, CRUD de sources/groups/stations/models/destinations, test/manual-pull/cursor/job-status/job-history.
- **SQL Agent Jobs**: crear/listar/toggle jobs genéricos.
- **Relaciones DB / Auditoría / Blacklist**: `/config/relations`, `/audit/compare`, `/audit/blacklist`.
- **Mapping**: `/mapping/save-map`, `/mapping/last-record`, `/mapping/schema-variants`, delete/update de filas.
- **Quick Query y JARVIS**: `/query/quick`; `POST /assistant/query` (admin) — asistente conversacional Claude Haiku con acceso a navegación de la app y ejecución de SELECT acotado (máx. 20 filas).
- **Parse Results Executor** (`/parse/run`, admin): ejecuta `_TA_PARSE_RESULTS_NHC` vía pyodbc directo, parsea mensajes `PRINT` con regex para extraer steps/detalle/records.
- **Drenado por estación** (`/parse/drain-station`): procesa pendientes por lotes, consulta progreso por `snapshot` o SSE y rechaza (409) si el Job de producción está activo. Stop da prioridad a la solicitud de control, guarda la orden e interrumpe el lote con ODBC. El drenado revierte transacciones abiertas y actualiza el avance confirmado. Force Kill sigue disponible como acción administrativa. Ante un corte SQL espera 2 segundos para el primer intento y 5 para el segundo. Verifica que la sesión anterior terminó y vuelve a contar el buffer dentro del mismo alcance. Si no recupera conexión, deja el drenado disponible para reanudar desde Process Monitor.

### 6.4 Router `lookup_router.py` (prefix `/api/v1/lookup`)

Explorador SQL genérico read-only: `/databases`, `/tables`, `/distinct` (TOP 500, regex anti-injection), `POST /query` (filtros tipados, whitelist de operadores, identificadores siempre validados por regex antes de interpolar).

### 6.5 Router `trace_audit_router.py` (prefix `/api/v1/trace-audit`, 2384 líneas — el más grande)

Motor de auditoría/diagnóstico sobre `TA_BUFFER_TABLE` y el **Fix Error Wizard**.

- **Lecturas agregadas** (cache in-memory 15-30s, invalidado durante drenados activos): `/buffer-records`, `/traceability-count`, `/totals`, `/by-station`, `/error-codes`, `/active-errors/{station_op}`.
- **Mapping Audit**: `GET/POST /mapping-audit-ready`.
- **Serial Flow** (`GET /serial-flow/{station_id}`): samplea seriales ≥N días de antigüedad, reconstruye flujo real estación→estación.
- **Data Structure Timeline** (`GET /structure-timeline/{station_op}`): pre-escanea todo el buffer agrupando por mes+firma de headers, detecta schema drift histórico.
- **Fix Error Wizard** (núcleo del motor de diagnóstico):
  - Funciones puras de parsing (`_repair_glued_tokens`, `_parse_data_string`, `_detect_variant_from_rows`, `_classify_error_variants`) — replicadas idénticas en `variant_parse_worker.py` (multiprocessing) y en TypeScript (frontend).
  - Filtro SQL por estación, fechas e IDs clasificados (`_build_group_time_or_id_filter`). Si se solapan variantes de la misma estación, excluye los registros ajenos con rangos o una lista acotada de IDs.
  - Cache incremental por variante (`variant_cache_<op>_<code>.json`), con auto-validación por `COUNT(*)`.
  - Paralelización (>50k registros): hasta 4 `ProcessPoolExecutor` workers.
  - Endpoints: `/error-variants(-stream)/{op}/{code}`, `/error-signature`, `/validate-empty-tokens`, `/validate-fix`, `/analyze-mapping` (`_TA_CreateMapping @display_only=1`), `/data-raw/{id}`, `/buffer-record/{id}`, `/error-samples(-data)`, `POST /run-sql` (admin, restringido por regex a solo INSERT/UPDATE).
- **Mapping/Groups**: `/mapping/{group_id}`, `/groups`, `/next-position/{group_id}`.
- **Job Monitor**: historial del job "Parse Results", `POST /create-job` (admin).
- **Index Health**: `/rebuild-index`, `/reorganize-index`, `/create-index-maintenance-job` (umbrales REBUILD≥50%/REORGANIZE≥30%), `/index-fragmentation`, `/index-health/alerts`.
- **Diagnóstico de bloqueos**: `/station-info`, `/blocking-sessions`, `/session-detail/{id}`, `/sp-who2`, `POST /kill-session` (admin).

### 6.6 Otros routers

- **`users_router.py`** (`/api/v1/users`): CRUD simple de perfiles de planta (NO son cuentas de auth — eso es 100% Azure AD), persistido en `users.json`.
- **`workflow_router.py`** (`/api/v1/workflow`): CRUD de `WorkflowProject` (diagramas React Flow), `/model-numbers` (part numbers desde `_status_backup`).
- **`area_flow_router.py`** (`/api/v1/area-flow`): diagrama de flujo a nivel Área/Cliente.
- **`nhc_hierarchy_router.py`** (`/api/v1/nhc`): CRUD de jerarquía organizacional `Plant → Client → Area` (namespace multi-planta de NHC como producto, independiente de la jerarquía Cell/Group/Operation dentro de cada DB NexTrace).
- **`fix_advisor_router.py`** (`/api/v1/fix-advisor`): `POST /recommend` — busca entrada en catálogo de fixes (Markdown en `VAULT_PATH`); si existe y hay LLM, Claude redacta recomendación contextualizada; si no existe, genera desde cero y la aprende; sin LLM, cae a extracción regex del catálogo. `POST /record-success`, `GET /status`.

### 6.7 UseCases

`hierarchy_usecases.py`: `CellsUseCase`, `AssembliesUseCase` (anti-ciclo), `GroupsUseCase` (auto-seed, fix MainSerial), `OperationsUseCase` (unicidad StationID), `GroupComponentsUseCase`, `UpdateStationFieldsUseCase`, `DbConfigUseCase`, `TraceAuditUseCase`, `DashboardKpiUseCase`, `StationReadyUseCase`, `MappingAuditUseCase`.

Adicionales: `nhc_hierarchy_usecases.py`, `workflow_usecases.py`, `area_flow_usecases.py`, `fix_advisor_usecases.py`, `index_health_usecases.py` (umbrales `CRITICAL_FRAG_PCT=50`, `WARNING_FRAG_PCT=30`, `MIN_PAGE_COUNT=1000`).

### 6.8 Core — `variant_parse_worker.py`

Módulo liviano para workers `ProcessPoolExecutor` del Fix Error Wizard. Deliberadamente sin dependencias de FastAPI/SQLAlchemy (en Windows cada proceso hijo reimporta el módulo vía `spawn`). Duplica (debe mantenerse idéntico a) la lógica de `trace_audit_router.py` §6.5.

### 6.9 Schemas Pydantic (`hierarchy_schemas.py`)

Validators `@field_validator`: nombres no vacíos (trim), `AssemblyCreate/Update.name` → uppercase + `_` (máx 5 chars), `StationID` → trim+uppercase, `dbName` no vacío.

Grupos: Cell, Assembly, Group, Operation, `DbConfigSchema`, `GroupComponentItem/Response`, `DashboardMetrics/Kpi*`, `StationReady*`, `MappingAudit*`, `AssistantQuery*`, `RunParse*`/`ParseStep`/`TraceabilityInsertInfo`/`GenealogyInfo`/`BufferMoveInfo`, `StationFieldsUpdateRequest`, `TraceBufferRecord`, `SchemaVariantResponse`, `SerialFlow*`, `MappingRowRename`. Adicionales en `fix_advisor_schemas.py` y `nhc_hierarchy_schemas.py`.

---

## 7. Frontend — Capa Domain + Data

### 7.1 Entidades de dominio (`frontend/src/domain/entities/index.ts`)

~140 interfaces TypeScript, contrato de datos de toda la app (espejo de los schemas Pydantic del backend). Grupos principales:

- **Jerarquía NHC core**: `LineCell`, `AssemblyDef`, `LineGroup`, `LineOperation`, `GroupComponents`.
- **Config de conexión**: `DbConfig`.
- **Parse/Run/Drain**: `ParseStep`, `TraceabilityInsertInfo`, `GenealogyInfo`, `BufferMoveInfo`, `ExecutionDetail`, `RunParseRecord`, `RunParseResult`, `ErrorBreakdownEntry`, `StationLiveStats`, `DrainDateRange`, `ActiveDrain`, `DrainProgressEvent`.
- **Record Pull**: `RecordPullDestination/Source/Group(Update)/Station/Model`, `RecordPullJobHistoryEntry`, `SpResultSet`, `SpDebugResult`, `PendingCountByStation`, `ManualPullResult`.
- **Wizard de creación**: `GroupEntry`, `MachineEntry`, `WizardState`.
- **Dashboard/KPIs**: `DashboardMetrics`, `DashboardKpiMetrics/Snapshot(Diff)`, `StationReadyState`, `MappingAuditState`, `KpiTrend(Direction)`.
- **Auditoría**: `AuditComparisonResult`.
- **NHC Hierarchy y Workflow visual**: `HierarchyPlant/Client/Area`, `WorkflowNode(Data)/Edge/Project`, `AreaFlowNode(Data)/Edge/Response`, `SerialFlowNode/Edge/Response`, `StructureTimelineSegment/Response`.
- **Report/Time Plan**: `NHCPlant` (scaffold legacy "Progress by Plant", resucitado como selector de planta — **distinta** de `HierarchyPlant`).
- **TraceInput Wizard**: `ComponentInfoRow`, `LotInfoRow`, `ToolLifeRow`, `FileStorageRow`, `TraceInputWizardState`.
- **SQL Agent Jobs / Voz**: `SqlAgentJob`, `AssistantResponse`.
- **Trace Audit** (módulo más grande): `TraceBufferTotals`, `TraceabilityCount`, `TraceBufferByStation`, `ErrorVariantDetail`, `ErrorVariantProgressEvent`, `TraceActiveError`, `TraceStationInfo`, `TraceMappingDiff/Analysis`, `TraceDataRow`, `TraceErrorSample`, `TraceBufferDataSample/FullRecord`, `TraceMappingRow`, `TraceAuditGroup`, `TraceErrorCodeSummary`, `TraceBufferRecord`, `SchemaVariant`, `JobHistoryRecord`, `JobStepHistoryRecord`, `IndexFragmentationRecord`, `IndexHealthAlertRecord/Snapshot`.
- **Lookup Tool**: `LookupOperator`, `LookupFilter`, `LookupTableInfo`, `LookupQueryResult`.
- **Fix Advisor Agent**: `FixRecommendationRequest`, `FixRecommendation`, `FixAdvisorStatus`.
- **Usuarios de planta**: `PlantUser`.

### 7.2 `ApiService` (`frontend/src/data/datasources/api.ts`) — ÚNICO punto HTTP

Clase estática con método privado central `request<T>(path, options)`:
- Prefijo fijo `API_BASE_URL = '/api/v1'`.
- Antes de cada llamada: `acquireAccessToken()` (MSAL) → header `Authorization: Bearer <token>`.
- Maneja errores leyendo `detail`/`message` del JSON, y 204 No Content.
- `drainStation` y `streamErrorVariants` hacen fetch manual (streams NDJSON vía `ReadableStream`+`TextDecoder`) para progreso en tiempo real.

~150 métodos agrupados por área: Dashboard, Cells/Assemblies/Groups/Operations, Config DB, Mapping, Relations/Audit, Workflow, Area Flow, NHC Hierarchy, Record Pull, SQL Agent Jobs, Quick Query/Assistant, Parse/Drain, Trace Audit (~30 endpoints), Fix Advisor, Users, Lookup Tool, SQL Blocking Analyzer.

> **Nota arquitectónica**: muchos métodos nuevos (Record Pull, Trace Audit, Workflow, Area Flow, Hierarchy, Fix Advisor) se llaman **directamente desde los ViewModels**, sin pasar por UseCase/Repository. El flujo estricto Component→ViewModel→UseCase→Repository→ApiService solo se mantiene completo para el núcleo original (ver §7.3).

### 7.3 UseCases + Repositories (flujo DI completo, solo núcleo original)

`domain/repositories/index.ts` define 5 interfaces: `IHierarchyRepository`, `IDbConfigRepository`, `ITraceAuditRepository`, `IIndexHealthRepository`, `IFixAdvisorRepository`.

`data/repositories/index.ts` las implementa delegando 1:1 en `ApiService`.

`domain/usecases/index.ts` define ~30 clases UseCase (constructor `(repo)` + `execute(...)`).

`di.ts` — DI manual: instancia 5 repos singleton + ~30 UseCases ya cableados.

Flujo completo: **Componente → ViewModel (hook) → UseCase.execute() → Repository → RepositoryImpl → ApiService.method() → fetch `/api/v1/...`**.

### 7.4 Autenticación SSO (Azure AD)

- `config/msalConfig.ts`: `AZURE_TENANT_ID`/`AZURE_CLIENT_ID`, `API_SCOPE`, `cacheLocation: 'sessionStorage'`.
- `config/msalInstance.ts`: instancia única `PublicClientApplication`; `acquireAccessToken()` (silent → redirect fallback si `InteractionRequiredAuthError`); `fetchUserPhotoUrl()` (MS Graph).
- `config/auth.ts`: constantes legacy del login mock pre-SSO (vestigio, el modal "Administrator Access" admin/admin sigue usándolas aparte del SSO).
- `AuthContext.tsx`: `account, isAuthenticated, isInitializing, isAdmin` (claim `roles` conteniendo `'rol.admin'`), `login/logout`, `getAccessToken`.
- `DatabaseContext.tsx` (no es auth): `targetDb`, `dbConfig`, catálogos cargados al montar, `handleSwitchDatabase`, tema claro/oscuro, `nexteerMode` (paleta navy/rojo Nexteer).

### 7.5 Helpers de dominio

- **`dataStringParser.ts`** — reparación de tokens del DATA string, espejo exacto de `_repair_glued_tokens` del backend (misma clasificación en ambos lados): `GLUED_TOKEN_RE`, `repairGluedTokens`, `mergeKnownSplitHeaders`.
- **`traceErrorCatalog.ts`** (866 líneas) — catálogo estático de códigos de error (`code`, `severity`, `messageTemplate`, `condition`, `category`, `troubleshooting[]`, `variants[]`) — base de conocimiento del Fix Error Wizard y fallback del Fix Advisor Agent.
- **`excelHelper.ts`** — `validateExcelSchema`/`validateCsvSchema` para import de roadmaps.
- **`voiceCommands.ts`** — comandos de navegación por voz (ES/EN).

---

## 8. Frontend — Vistas y ViewModels

### Convenciones generales
- **Patrón**: `Views → ViewModels (hooks) → UseCases → Repositories → ApiService`.
- **DI manual** vía `di.ts`.
- **Animaciones**: `motion/react`, entrada estándar `opacity:0,y:15 → opacity:1,y:0`, springs `stiffness:400, damping:22`.
- Toda vista "pesada" soporta `DatabaseContext` (reemplaza catálogos por los de la DB seleccionada).
- **Toda mutación pasa por el modal de confirmación SQL global** (`confirmModal` en `App.tsx`).
- **DELETE bloqueado permanentemente** (`handleDeleteOperation` solo muestra error).

### `App.tsx` — Shell principal
Componente raíz: instancia `useAppViewModel()` + contexts; decide pantalla según `activeView` (`dashboard|trace_analyzer|trace_input|audit|trace_audit|workflow|area_flow|lookup_tool|settings`); dos modos split-screen especiales (Wizard de Hierarchy 4 pasos, Mapping Wizard 4 pasos); sidebar + Header + FAB + TaskTray + modales globales (`QuickCreateModal`, `QuickQueryModal`, `StringReadModal`, `LookIdModal`, `SqlBlockingAnalyzerModal`, `RunParseModal`, `DrainProgressModal`, `MappingEditModal`, `ConfettiOverlay`, `Toast`); mantiene estado compartido entre vistas (cache de Audit, `useDrainManager`, `useWizardSessions`); construye a mano cada SQL que se muestra en confirmación.

### Vistas (`presentation/views/`)

| Vista | Líneas | Propósito |
|---|---|---|
| **`DashboardView.tsx`** ("Monitor") | 2127 | Panel operativo en vivo: hero + 5 KPI cards (con tendencia), tabla jerárquica Cell→Group→Station con acciones (Run Parse, Mapping Wizard, editar), checkbox "X-Trace Up to Date", chart SVG "Job Duration by SP", ranking "Top Stations with Errors", equipo de planta, carpetas 3D (mock local). |
| **`TraceAuditView.tsx`** ("Trace Audit") | 8211 | **El módulo más grande**. Tabs: Dashboard (totales buffer), Audit/Mapping Audit (Fix Error Wizard, checkbox "Mapped", Structure Timeline, Fix Advisor Agent), Mapping (config `TA_LINE_OPERATION_MAP`), Job Monitor (SQL Agent Job + fragmentación de índices), Lookup. Genera SQL de reparación en cliente (`buildInsertSql`, `buildResetSql`, `buildGluedTokenFixSql`, etc.). |
| **`TraceInputAnalizer.tsx`** ("Report") | 5311 | Gestión de proyectos de implementación por línea/cliente: selector multi-planta, Time Plan Gantt (días hábiles, actividades arrastrables, cada línea con `planStartDate` independiente), Mapping Wizard de proyecto (6 fases), export a PPTX, panel de Findings agregado, import Excel/CSV de roadmaps. |
| **`WorkflowView.tsx`** | 2524 | Editor visual de flujo (React Flow) por proyecto: nodos de Operación/Label/Note, "View real flow" (Serial Flow real vía dagre), picker de assembly/modelos, autosave con debounce. |
| **`AreaFlowView.tsx`** | 521 | Canvas de nivel superior a Workflow: mapea Áreas (agrupaciones de Workflow Projects) dentro de un Client/Plant. |
| **`AuditView.tsx`** ("Audit") | 906 | Compara estaciones NexTrace vs "Global DB" física; cards por línea con % cobertura, modal de detalle con blacklist (motivo obligatorio). |
| **`SettingsView.tsx`** ("DB Settings") | 2353 | Conexión SQL Server/SQLite, usuarios de planta, relaciones Global↔NexTrace, Record Pull Groups/Stations/Destinations/Models, creación de BD simulada. |
| **`MappingWizardView.tsx`** | 771 | 4 pasos: selección DB → detección de esquema → tabla de mapeo editable → confirmación. |
| **`WizardView.tsx`** | 1110 | 4 pasos de jerarquía (Cell→Assembly→Group→Station), soporta alta batch de múltiples máquinas. |
| **`TraceInputView.tsx`** | 819 | Wizard de documentación (no ejecuta SQL): 5 pasos (Product Info, Components, Lot Info, Tool Life, File Storage). |
| **`LookupToolView.tsx`** | 871 | Query builder visual read-only sobre `_TRACEABILITY`. |
| **`IntroView.tsx` / `IntroLoginView.tsx` / `LoginView.tsx`** | 116 / 667 / 524 | Pantallas de entrada; `IntroLoginView` es la actual (SSO vía MSAL `loginPopup`); `LoginView` es legacy (credenciales hardcodeadas). |

### ViewModels (`presentation/viewmodels/`)

| Hook | Responsabilidad |
|---|---|
| `useAppViewModel` | Estado raíz: catálogos, dbConfig, navegación, estado de wizards, toasts, auto-reconexión (poll 5s), DELETE siempre rechazado. |
| `useAreaFlowViewModel` | Carga/guarda lienzo de Area Flow por `clientId`. |
| `useDashboardKpiViewModel` | Snapshot de KPIs + cálculo de tendencia. |
| `useDrainManager` | Orquesta drenados en paralelo (streaming SSE), gatea por Job activo, soporta stop/force-kill, redescubre huérfanos. |
| `useFixAdvisorViewModel` | Recomendación de fix vía LLM, chat de seguimiento. |
| `useGroupComponentsViewModel` | Componentes lote/ensamblados de un grupo. |
| `useHierarchyViewModel` | CRUD Plants/Clients/Areas. |
| `useIndexHealthViewModel` | Poll cada 5min de alertas de fragmentación. |
| `useMappingEditViewModel` | Edición de filas de `TA_LINE_OPERATION_MAP` existentes. |
| `useMappingWizardViewModel` | Todo el estado del Mapping Wizard (discovery, detección de variantes, generación de INSERT). |
| `useSettingsViewModel` | Config de conexión temporal, test + auto-discovery. |
| `useTaskTray` | Bandeja de tareas en background (drenados + wizards), warning `beforeunload`. |
| `useTraceInputViewModel` | Estado del wizard de documentación de 5 pasos. |
| `useWizardSessions` | Múltiples sesiones simultáneas del Fix Error Wizard. |
| `useWizardViewModel` | Flujo completo del Wizard de jerarquía, incluye terminal simulado tipo `sqlcmd`. |
| `useWorkflowViewModel` | CRUD de `WorkflowProject`. |
| `reportPptxExport.ts` | Módulo (no hook) de export a PowerPoint con `pptxgenjs`. |

### Notas de negocio observadas
- `StationID` se fuerza `toUpperCase()` en todos los puntos de alta.
- `OP` debe ser entero; no se permite StationID duplicado (ni contra DB ni contra el batch en memoria).
- Nunca se genera SQL con f-strings sin escapar comillas simples en el frontend.

---

## 9. Frontend — Componentes reutilizables

~45 componentes en `presentation/components/`. Ninguno usa librerías de UI externas — todo Tailwind + Motion + lucide-react.

### 9.1 Shell de aplicación (siempre montados)
- **`Header.tsx`** — barra superior sticky; modo wizard stepper o nav normal (pills, selector DB, badge Active, NotificationCenter, menú usuario).
- **`FloatingActionButton.tsx`** — FAB con acciones rápidas; color dinámico según `nexteerMode` (excepción cromática).
- **`ProcessMonitor.tsx`** — muestra drenados, clasificación de errores y análisis. Cada proceso fallido muestra «Retry» junto a su estado. Al reintentar un drenado, el backend conserva su alcance y conteos y verifica que la sesión SQL anterior terminó.
- **`NotificationCenter.tsx`** — alertas de fragmentación de índices.
- **`Toast.tsx`** — notificación flotante (success/error/info).
- **`ConfettiOverlay.tsx`** — celebración al completar un wizard.

### 9.2 Login / Auth
- **`LoginCard.tsx`** — botón SSO Microsoft, sin inputs propios.

### 9.3 Wizard de jerarquía
`QuickCreateModal`, `AssemblyGenealogyTree` (árbol editable de ensambles), `AssemblyReassignModal`, `QuickQueryModal`, `EditStationModal`, `ManageHierarchyModal` (Plantas→Clientes), `ManualStationPullWizardModal`, `CodePreview` (panel SQL/JSON/env en vivo).

### 9.4 Modales de Record Pull
`CreateRecordPullDestinationWizardModal`, `CreateRecordPullGroupWizardModal`, `CreateRecordPullModelWizardModal`, `CreateRecordPullStationWizardModal`, `LinkSourceWizardModal`, `RecordPullGroupEditModal`, `RecordPullGroupHistoryModal`, `RecordPullDetailModal` (genérico, base visual), `CreateAgentJobModal`, `SpRecordPullTestModal`, `DangerConfirmModal` (borrado de 2 pasos, escribir "DELETE").

### 9.5 Drenado / Parse
`DrainProgressModal` (minimizable, force-kill, "Fix now"), `RunParseModal` (confirmación previa, exige Job deshabilitado).

### 9.6 Diagnóstico / SQL
`SqlBlockingAnalyzerModal`, `LookIdModal`, `StringReadModal` (parser interactivo de DATA string), `SqlPreviewEditor`.

### 9.7 Dashboard / Monitor
`KpiCard` (genérico, compartido por las 5 KPI cards), `MachinesByCellModal`, `Plt68MachinesByAreaModal` (snapshot estático hardcodeado para P68).

### 9.8 Report — Proyectos y Time Plan
`ProjectCard`, `ProjectDetailModal` (6 fases, Findings), `CreateProjectModal` (import CSV/XLSX), `ReportSettingsModal`, `OwnerPicker`.

### 9.9 UI genérica
`CustomDropdown` (select con búsqueda, base de casi todos los selects), `TabSelector` (pills).

### 9.10 Sistema de diseño — notas adicionales
- 2 tipos de botón: Tipo A sky-blue rounded-full / Tipo B midnight-navy rounded-xl.
- Excepción #1: badges de estado (KpiCard trend, Toast, NotificationCenter, STATUS_MAP de historial) usan semántica semáforo verde/rojo/ámbar/azul.
- Excepción #2: FAB cambia a rojo Nexteer (`#DC0202`/`#AA0202`) cuando `nexteerMode` está activo.
- Dropdowns: `useRef` + listener `mousedown` para click-outside, `AnimatePresence` + spring estándar.
- Z-index escalonado: Header `z-50` → CustomDropdown `z-9200` → FAB `z-9000` → TaskTray `z-8500` → ConfettiOverlay `z-9990` → Toast `z-9999`.

---

## 10. Sistema de diseño

- **Paleta**: `#0B192C` Navy, `#64748B` Slate, `#0284C7` Electric Blue (modo normal); rojo `#DC0202`/navy `#0B192C` en modo Nexteer.
- Solo 2 tipos de botón (ver §9.10); estética "Bento Grid industrial premium".
- Dark mode completo vía clase `dark` en `document.documentElement`.
- Iconos: solo `lucide-react` (`w-3.5 h-3.5` inline, `w-4 h-4` botones, `w-5 h-5` acciones, `w-6 h-6` FAB/header).
- Animaciones: `motion/react`, `AnimatePresence` obligatorio en mount/unmount condicional, springs `stiffness:400, damping:22`.
- Documento de referencia completo: `NHC_DESIGN_SYSTEM.html` en la raíz del proyecto (actualizar tras cambios de stack/paleta/arquitectura).

---

## 11. Historial evolutivo (resumen de changelog)

Hitos principales documentados en `CLAUDE.md` del proyecto (ver ese archivo para el detalle completo fecha por fecha):

- **KPI cards con tendencia real** + cache backend por DB.
- **Hero "Welcome back"** + tematización navy/red global del Header.
- **SSO Azure AD** reemplazó el login mock (`nhc_session` en localStorage).
- **Delete con doble confirmación** para Record Pull Groups/Stations (único delete real permitido en el sistema).
- **"View real flow"** derivado de datos reales del buffer (WorkflowView).
- **Checkbox "X-Trace Up to Date"** por OP (Monitor) y **"Mapped"** (Mapping Audit) — flags manuales persistidos en cache JSON, sin tocar tablas reales.
- **Fix de performance crítico** en `_TA_PARSE_RESULT_NHC`: INSERT dinámico sin parametrizar → estático parametrizado (plan cache churn), bug de 9 años en `GUID_TRACEABILITY_CROSS_REFERENCE` bypasseado, mapeo faltante "Rundown Angle" agregado. Medido: ~39% + ~51% más rápido.
- **Data Structure Timeline** — pre-scan de schema drift antes de drenar.
- **Backoff + umbral de "stalled" más tolerante** en el drenado (contención transitoria entre jobs del servidor compartido).
- **Time Plan**: fechas por actividad desalineadas en líneas no-primeras (fix de origen de días compartido), línea "Today", cada línea con Start Date independiente, actividades movibles sin restricción de bloque.
- **Export a PowerPoint** completo (global + por línea + slide "Time Plan" fiel al Gantt de pantalla).

Para el detalle completo con fechas, archivos exactos modificados e impacto de cada cambio, consultar la sección `## Changelog` de `CLAUDE.md` en la raíz del repositorio.

---

*Fin del documento. Generado por exploración automatizada y exhaustiva del código fuente del proyecto NexTrace Hierarchy Configurator.*
