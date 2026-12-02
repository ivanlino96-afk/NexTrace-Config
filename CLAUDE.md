# NexTrace Hierarchy Configurator — Project Instructions

## Respuestas
- Máxima brevedad sin perder información crítica. Respuesta más corta posible.
- Eliminar relleno, repetición, saludos, conclusiones innecesarias.
- Solo listas cortas y directas. Si cabe en una frase, una frase.
- Al reportar cambios: qué cambió + resultado final, nada más.
- Extenderse solo si el usuario usa: "Explica", "Detalla", "Profundiza", "Analiza", "versión completa".
- **≥90% de confianza antes de codificar.** Si hay ambigüedad, investigar primero. Nunca asumir requisitos.

## Caveman Mode — obligatorio
Usar siempre Caveman Mode desde el inicio de cada sesión. Reduce tokens ~65% con precisión técnica completa.


Formato de entrada en `## Changelog`:
```markdown
### YYYY-MM-DD — Título del cambio
- **Archivos:** `ruta/archivo.tsx`
- **Cambio:** Descripción breve
- **Impacto:** Visual / Funcional / Arquitectónico
```
No registrar: typos, ajustes de px, renombres, bugs menores, cambios revertidos.

---

## Arquitectura
- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4 — `frontend/`
- **Backend**: Python + FastAPI + SQLAlchemy 2.0 — `backend/`
- Clean Architecture: `Presentation → UseCases → Domain → Data`. No saltar capas.

---

## Sistema de Diseño
Ver `UI_STYLE_GUIDE.md`. Reglas esenciales:


## Componentes React

Orden de secciones en `.tsx`: imports externos → imports internos → interfaces/tipos → constantes estáticas → componente principal → sub-componentes.

- Un componente por archivo (PascalCase). Props tipadas con `interface`, nunca `any`.
- `useRef` para callbacks en efectos. No `useEffect` para derivar estado — usar `useMemo`.
- Lógica de UI en ViewModels (`presentation/viewmodels/use*.ts`), no en Views.

### Animaciones
- `import { motion, AnimatePresence } from 'motion/react'`. `AnimatePresence` obligatorio para mount/unmount condicional.
- Entrada estándar: `initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}`.
- Springs: `type: 'spring', stiffness: 400, damping: 22`.
- Solo animaciones que comunican estado o feedback — no decorativas.

### Iconos
Solo `lucide-react`. Tamaños: `w-3.5 h-3.5` (inline), `w-4 h-4` (botones), `w-5 h-5` (acciones), `w-6 h-6` (FAB/header).

---

## Convenciones de Archivos

```
presentation/components/   → Componentes reutilizables
presentation/views/        → Páginas completas (una por módulo)
presentation/viewmodels/   → Hooks de lógica UI (use*.ts)
presentation/context/      → React Context global
data/datasources/api.ts    → ÚNICO punto HTTP
domain/entities/index.ts   → Interfaces TypeScript
di.ts                      → Contenedor DI
```
No crear `.md`, configs extras ni carpetas nuevas sin necesidad arquitectónica.

---

## Acceso a Datos
- Toda llamada HTTP: `ApiService` en `data/datasources/api.ts`. URL base: `/api/v1`.
- Flujo obligatorio: componente → ViewModel → UseCase → Repository → ApiService. Nunca `fetch()` directo.
- Errores de API: campo `detail` (FastAPI) o `message` del JSON.
- **Toda mutación (INSERT)** debe pasar por modal de confirmación SQL en `App.tsx` (`setConfirmModal`). Nunca ejecutar `POST` sin revisión del usuario.

---

## Reglas de Negocio — No Alterar
- **DELETE bloqueado permanentemente** (HTTP 403). No implementar eliminación de `TA_LINE_OPERATION`.
- Queries SQL Server siempre con `WITH (NOLOCK)`.
- Palabras que excluyen estaciones de auditoría: `RECOVERY`, `RECUPERACION`, `PRUEBA`, `PRUEBAS`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`, `ANÁLISIS`.
- Assembly names: mayúsculas, espacios → `_`.

---

## Backend (FastAPI)

```python
@router.get("/recurso")
def get_recurso(use_case: RecursoUseCase = Depends(get_recurso_use_case)):
    try:
        return use_case.get_all()
    except Exception as e:
        handle_exception(e)
```

- Schemas en `presentation/schemas/hierarchy_schemas.py`. Separar `XCreate` / `XResponse`. Usar `@field_validator`.
- Queries de lectura: `.with_hint(tabla, 'WITH (NOLOCK)', 'mssql')`. Nunca SQL con f-strings en endpoints.
- `db_config.json`: no cambiar estructura sin actualizar `DbConfigRepositoryImpl` y `DbConfig`.
- `db_relations.json`: solo vía endpoints `/config/relations`.
- `audit_cache_*.json`: invalidar solo por acción explícita del usuario.

---

## Qué NO hacer
- No librerías UI externas (no MUI, Ant Design, Shadcn). Solo Tailwind custom.
- No librerías de charts. SVG inline.
- No `any` en TypeScript.
- No duplicar estado de `DatabaseContext`.
- No lógica de negocio en componentes — pertenece a ViewModels/UseCases.
- No comentarios que explican qué hace el código. Solo comentar el **por qué** no obvio.
- No manejo de errores para escenarios imposibles.
- No `console.log` en producción.

---

## Changelog

### 2026-12-02 — Animación de dirección al abrir Login
- **Archivos:** `frontend/src/presentation/views/IntroLoginView.tsx`, `frontend/public/eps_sbw_despiece.html`.
- **Cambio:** Precarga el visor pausado y sincroniza el inicio del despiece con Get Started.
- **Impacto:** Visual / Funcional

### 2026-12-02 — Transición de Get Started a Login
- **Archivos:** `frontend/src/presentation/views/IntroLoginView.tsx`, `frontend/src/presentation/styles/index.css`.
- **Cambio:** Coordina la entrada del formulario con la salida de la portada, conserva el tema y difiere la carga del visor 3D.
- **Impacto:** Visual / Funcional

### 2026-12-01 — Avance e historial de Parse Results
- **Archivos:** `backend/sql/parse_job_progress.sql`, `backend/scripts/install_parse_job_progress.py`, `backend/scripts/_sp_definition_legacy*.sql`, `backend/app/data/repositories/parse_job_repository.py`, `frontend/src/presentation/views/TraceAuditView.tsx` y capas de integración.
- **Cambio:** Job Monitor muestra registros procesados, con error y pendientes del lote activo. SQL Server guarda el avance por ejecución.
- **Impacto:** Visual / Funcional

### 2026-12-01 — Rendimiento del SQL Server conectado
- **Archivos:** `frontend/src/presentation/views/SettingsView.tsx`, `frontend/src/presentation/views/ServerHealthView.tsx`, `frontend/src/presentation/viewmodels/useServerHealthViewModel.ts`, `backend/app/presentation/api/v1/endpoints.py`, `backend/app/data/repositories/server_health_repository.py` y capas de integración.
- **Cambio:** Configuración muestra CPU, RAM, espacio, I/O y bloqueos mediante lecturas periódicas de la conexión activa.
- **Impacto:** Visual / Funcional

### 2026-09-21 — KPI cards Monitor con tendencia real + cache backend
- **Archivos:** `backend/app/data/database.py`, `domain/repositories.py`, `data/repositories/sql_repositories.py`, `usecases/hierarchy_usecases.py`, `presentation/schemas/hierarchy_schemas.py`, `presentation/api/v1/endpoints.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `domain/repositories/index.ts`, `data/repositories/index.ts`, `domain/usecases/index.ts`, `di.ts`, `presentation/viewmodels/useDashboardKpiViewModel.ts` (nuevo), `presentation/components/KpiCard.tsx` (nuevo), `presentation/views/DashboardView.tsx`
- **Cambio:** Nuevo endpoint `POST /dashboard/kpi-snapshot` con cache JSON persistido (`dashboard_kpi_cache_<db>.json`, mismo patrón que `audit_cache_*`) para comparar snapshot actual vs anterior. Las 4 KPI cards del Monitor ahora usan componente compartido `KpiCard` con badge de tendencia (verde/rojo, única excepción de color autorizada fuera del style guide) + delta real. Fix bundled: agregados `activePctAll`/`mappedMachinesPctAll` sin filtrar (antes usaban `filteredOperations`, corrompía cache con cada tecla del buscador).
- **Impacto:** Visual / Funcional

### 2026-09-22 — Hero "Welcome back" + Header global tematizado navy/red
- **Archivos:** `frontend/src/presentation/views/DashboardView.tsx`, `frontend/src/presentation/components/Header.tsx`
- **Cambio:** Hero de saludo "Welcome back, Ivan" (hardcodeado) arriba del Monitor, fondo navy `#0B192C` / red `#DC0202` (nexteerMode) con overlap sobre mitad superior de KPI cards. Extendido el mismo fondo tematizado al `Header.tsx` global (las 8 pantallas): título, stepper, nav pills, dropdown DB, avatar, badge Active. Fix: `py-5`→`pt-0 pb-5` en section de DashboardView para eliminar franja gris entre Header y hero.
- **Impacto:** Visual

### 2026-09-23 — SSO Azure AD (Microsoft Entra ID) reemplaza login mock
- **Archivos:** `backend/app/core/config.py` (nuevo), `backend/app/core/security.py` (nuevo), `backend/app/main.py`, `backend/requirements.txt`, `backend/.env` (nuevo, gitignored); `frontend/src/config/msalConfig.ts` (nuevo), `frontend/src/config/msalInstance.ts` (nuevo), `frontend/src/presentation/context/AuthContext.tsx` (nuevo), `frontend/src/main.tsx`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/views/IntroLoginView.tsx`, `frontend/src/presentation/components/Header.tsx`, `frontend/src/App.tsx`
- **Cambio:** `nhc_session` en `localStorage` + credenciales hardcodeadas reemplazados por SSO real via MSAL (`loginPopup`, `@azure/msal-browser`, cache en `sessionStorage`). Backend valida JWT contra JWKS del tenant (`PyJWT[crypto]`, sin client secret) y protege los 4 routers con `Depends(get_current_user)`; CORS restringido a origins explicitos. `api.ts` inyecta `Authorization: Bearer` en toda llamada HTTP. Modal "Administrator Access" (admin/admin) sin cambios.
- **Impacto:** Funcional / Arquitectonico
- **Pendiente:** confirmar login real con cuenta corporativa en navegador; agregar redirect URI/CORS de produccion cuando se defina dominio.

### 2026-11-24 — Delete con doble confirmación para Record Pull Groups/Stations
- **Archivos:** `backend/app/data/database.py`, `presentation/api/v1/endpoints.py`; `frontend/src/data/datasources/api.ts`, `presentation/components/DangerConfirmModal.tsx` (nuevo), `presentation/components/RecordPullDetailModal.tsx`, `presentation/views/SettingsView.tsx`
- **Cambio:** Nuevos endpoints `DELETE /config/record-pull-groups/{id}` y `DELETE /config/record-pull-stations/{id}` (protegidos `require_admin`). Grupos con stations asociadas bloquean el delete (409, `EntityInUseError`, mismo patrón que Plant→Client). Nuevo botón trash en `RecordPullDetailModal` abre `DangerConfirmModal` (nuevo, genérico): paso 1 advertencia + paso 2 escribir "DELETE" para habilitar el borrado irreversible.
- **Impacto:** Funcional

### 2026-10-06 — Botón "View real flow" en WorkflowView (diagrama derivado de datos reales)
- **Archivos:** `backend/app/presentation/schemas/hierarchy_schemas.py`, `presentation/api/v1/trace_audit_router.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `presentation/views/WorkflowView.tsx`, `frontend/package.json` (`@dagrejs/dagre`)
- **Cambio:** Nuevo endpoint `GET /trace-audit/serial-flow/{station_id}` que muestrea N seriales vistos en esa estación con ≥30 días de antigüedad y reconstruye el flujo real estación→estación (nodos con visits, edges con frecuencia) desde `TA_BUFFER_TABLE`. En `WorkflowView.tsx`, nuevo botón "View real flow" (ícono `GitBranch`) en el menú kebab de cada OP, abre `SerialFlowModal` (función local, mismo patrón que `AssemblyPickerModal`/`ModelNumbersPickerModal`) con mini-diagrama auto-layout (`dagre`, `rankdir: LR`) de solo lectura — no compara contra el diagrama manual del proyecto.
- **Impacto:** Funcional

### 2026-11-24 — Checkbox "X-Trace Up to Date" por OP en Monitor + KPI en Report
- **Archivos:** `backend/app/data/database.py`, `domain/repositories.py`, `data/repositories/sql_repositories.py`, `usecases/hierarchy_usecases.py`, `presentation/schemas/hierarchy_schemas.py`, `presentation/api/v1/endpoints.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `domain/repositories/index.ts`, `data/repositories/index.ts`, `domain/usecases/index.ts`, `di.ts`, `presentation/views/DashboardView.tsx`, `presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** Nuevos endpoints `GET`/`POST /dashboard/station-ready` (POST protegido `require_admin`) con cache JSON (`station_ready_cache_<db>.json`, mismo patrón que `dashboard_kpi_cache`) guardando el set de OP IDs marcados manualmente — no toca `TA_LINE_OPERATION`. Nueva columna checkbox "X-Trace Up to Date" por fila de OP en la tabla de estaciones del Monitor + 5ta KPI card con % y conteo. En Report, nueva card independiente con el mismo % calculado sobre el total de OPs vivos (`operations`), desacoplada del roadmap de proyectos/`totalMachines` target existente.
- **Impacto:** Funcional

### 2026-11-25 — Checkbox "Mapped" en Mapping Audit + fase "Information Mapping" auto-calculada
- **Archivos:** `backend/app/data/database.py`, `domain/repositories.py`, `data/repositories/sql_repositories.py`, `usecases/hierarchy_usecases.py`, `presentation/schemas/hierarchy_schemas.py`, `presentation/api/v1/trace_audit_router.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `domain/repositories/index.ts`, `data/repositories/index.ts`, `domain/usecases/index.ts`, `di.ts`, `presentation/views/TraceAuditView.tsx`, `presentation/views/TraceInputAnalizer.tsx`, `presentation/components/ProjectDetailModal.tsx`
- **Cambio:** Nuevos endpoints `GET`/`POST /trace-audit/mapping-audit-ready` (POST protegido `require_admin`) con cache JSON (`mapping_audit_cache_<db>.json`) guardando el set de estaciones (`StationOP_StationID`) marcadas manualmente como "mapeadas" en el tab Mapping Audit de Trace Audit — no toca ninguna tabla real. `GET /trace-audit/by-station` ahora acepta `dbName` opcional para consultar la db de cualquier proyecto sin cambiar la conexión activa global (mismo server, credenciales actuales, solo cambia `DATABASE=` en la cadena de conexión). Nueva columna checkbox "Mapped" por fila en la tabla de Mapping Audit. En `TraceInputAnalizer.tsx`, la fase "Information Mapping" de GM/BMW/Ford ahora se recalcula y persiste automáticamente al entrar a Report (recorre cada proyecto contra su propia `targetDb`, sin esperar a abrir el modal), quedando pre-llenada pero editable igual que "Genealogy Configuration". Las 2 KPI cards de readiness ("X-Trace Up to Date"/"Mapping Audit Coverage") se agregaron y luego se quitaron de Report a pedido del usuario — el cálculo interno sigue activo.
- **Impacto:** Funcional

### 2026-11-25 — Quitado "Progress by Plant" de Report + tiempo/promedio en Drain
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `presentation/components/DrainProgressModal.tsx`
- **Cambio:** Quitada la sección "Progress by Plant" (cards Ford/BMW/GM + estado vacío "Create your first plant") de Report a pedido del usuario — Labels y el resto de la pantalla sin cambios. En `DrainProgressModal`, mientras un drenado está corriendo ahora se muestra tiempo transcurrido + promedio de registros/min, calculado del timestamp embebido en el `runId` (`${op}_${Date.now()}`, ya existente en `useDrainManager`) — sin cambios de backend. Se agregó además un ETA estimado (`remaining / rec-por-min`).
- **Impacto:** Visual / Funcional

### 2026-11-25 — Fix: Fix Error Wizard se veía "colgado" al 100% tras clasificar
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`; `frontend/src/domain/entities/index.ts`, `presentation/views/TraceAuditView.tsx`
- **Cambio:** `_fetch_and_group_incremental` reescribía el cache JSON de variantes (`variant_cache_<op>_<code>.json`, con IDs+timestamps de todos los registros) en cada apertura del wizard aunque nada hubiera cambiado — esa serialización/escritura sin progreso visible era lo que se veía "colgado" en 100% por varios minutos. Ahora se omite el guardado cuando el cache ya está al día, y cuando sí hace falta guardar se emite una fase `cache` nueva ("Saving classification cache…") antes de escribir, para que el wizard nunca quede sin feedback.
- **Impacto:** Funcional

### 2026-11-25 — Botón "Fix now" en Drain: abre el Fix Error Wizard sin frenar el drenado
- **Archivos:** `frontend/src/presentation/viewmodels/useWizardSessions.ts`, `presentation/components/DrainProgressModal.tsx`, `presentation/views/TraceAuditView.tsx` (`FixErrorWizardModal`), `App.tsx`
- **Cambio:** `WizardSession`/`openWizard` ahora aceptan `initialErrorCode`. En el popup de Drain, cada fila del "Live error breakdown" tiene un botón "Fix now" que minimiza el drain (sigue corriendo en el backend) y abre el Fix Error Wizard para esa OP+código. `FixErrorWizardModal`, al recibir `initialErrorCode`, auto-carga los errores de esa OP y simula el click en el grupo del código (mismo flujo que un click manual: clasifica variantes vía streaming y selecciona/expande según corresponda) — sin tocar la lógica de clasificación existente.
- **Impacto:** Funcional

### 2026-11-25 — Fix: Fix Error Wizard seguía "colgado" al 100% (merge de workers paralelos)
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`; `frontend/src/domain/entities/index.ts`, `presentation/views/TraceAuditView.tsx`
- **Cambio:** Con backlogs >50k registros, `_fetch_and_group_parallel` reparte la lectura en hasta 4 procesos — el fetch en sí se reportaba bien, pero traer de vuelta el resultado de cada worker (`f.result()`, pickle de IDs/timestamps de todo su rango a través del IPC) no emitía ningún progreso, viéndose igual de "colgado" en 100% que el guardado de cache ya arreglado antes. Nueva fase `merge` ("Merging worker results…") emitida antes de ese paso.
- **Impacto:** Funcional

### 2026-11-25 — Drain: "With Error" ya no queda contando errores ya resueltos
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `presentation/viewmodels/useDrainManager.ts`, `presentation/components/DrainProgressModal.tsx`, `App.tsx`
- **Cambio:** `errors_total` en `/parse/drain-station` era un contador acumulado (nunca bajaba aunque se resetearan errores desde el Fix Wizard vía "Fix now"). Ahora se recalcula en vivo cada iteración (`total_after - remaining`, sin query extra). Nuevo endpoint `GET /parse/station-live-stats/{station_op}` (conexión propia, no la del drain) para refrescar "With Error"/"Remaining" bajo demanda; `useDrainManager` lo pollea cada 5s mientras hay drains corriendo, y `DrainProgressModal` suma un botón de refresh manual junto a "Station status".
- **Impacto:** Funcional

### 2026-11-26 — Mapping Audit: agregados en Report por línea + fase "Plant Preparation" (phase0)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `presentation/components/ProjectDetailModal.tsx`, `presentation/components/CreateProjectModal.tsx`
- **Cambio:** "Progress by Label" (Ford/GM/BMW) ahora es clicable (filtra la lista de proyectos) y muestra el agregado real de Mapping Audit (mapped/total ops., deduplicado por `targetDb`); nuevo tile "Info. Mapping" en el resumen de Report. Fetch fallido ya no se traga en silencio: se muestra ⚠ con el mensaje real del backend. Nueva fase 0 "Plant Preparation" en el tracker de 5 fases (ahora 6), fija en 100% por default — migración automática para los proyectos ya guardados.
- **Impacto:** Visual / Funcional

### 2026-11-26 — Record Pull Groups: badge de estado del SQL Agent Job por grupo
- **Archivos:** `backend/app/data/database.py`, `presentation/api/v1/endpoints.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `presentation/views/SettingsView.tsx`
- **Cambio:** Nuevo endpoint `GET /config/record-pull-groups/job-status` que mapea cada `RecordPullGroups.ID` al job de SQL Agent que lo ejecuta (match por `sysjobsteps.command LIKE '%Input_RecordPullGroupsID%'`, regex en Python) + su `enabled`. En el card de cada grupo (Settings → Record Pull Groups), nuevo badge "No Job" / "Job Active" / "Job Inactive" junto al badge existente de Active/Inactive del grupo.
- **Impacto:** Visual / Funcional

### 2026-11-26 — Job Monitor: columna "Auto Job" para reorg/rebuild automático de índices
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`; `frontend/src/data/datasources/api.ts`, `presentation/views/TraceAuditView.tsx`
- **Cambio:** Nuevo endpoint `POST /trace-audit/create-index-maintenance-job` (protegido `require_admin`) que crea un SQL Server Agent Job real (mismo patrón que `/create-job` para Parse Results) por índice: step T-SQL que lee la fragmentación en vivo vía `sys.dm_db_index_physical_stats` al momento de ejecutarse y corre `REBUILD` (≥50%) o `REORGANIZE` (≥30%) — mismos umbrales que `index_health_usecases.py`. Nueva columna "Auto Job" en la tabla de Index Fragmentation (tab Job Monitor): botón "Create Job" abre modal con selector de horario (`<input type="time">`, default 00:00); tras crear, la celda muestra una palomita (✓) — detectado reusando `GET /config/agent-jobs` (sin endpoint nuevo de "exists"), comparando nombres `"{db} - Index Maintenance - {tabla}.{indice}"`.
- **Impacto:** Funcional

### 2026-11-26 — Report: selector de Planta (multi-planta) + rediseño de indicadores
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `presentation/components/CreateProjectModal.tsx`
- **Cambio:** Resucitado el scaffold muerto de `plants`/`NHCPlant`/`CreatePlantModal` (dejado tras quitar "Progress by Plant") como selector real de planta junto a "New Project": dropdown con "Planta 1" (namespace legacy sin sufijo, 100% compatible con datos existentes de Ford/BMW/GM) + "Planta 6.8" (sembrada automáticamente, dbs ya existen pero sin líneas/estaciones mapeadas) + "+ New plant…". Toda key de localStorage de Report (`projects`, `areaLabels`, `execReport`, `timePlanConfig`, `lineOrder`) ahora se sufija por `activePlantId` vía helper `keyFor()`, con un efecto que recarga todas las slices al cambiar de planta — cada planta tiene sus propias líneas/proyectos, totalmente aislados. Fix bundled: el grid de líneas (incl. botón "+ New Label") estaba oculto cuando `projects.length === 0`, dejando sin salida a una planta nueva sin líneas ni proyectos (candado: no podías crear el primer label para poder crear el primer proyecto) — ahora el filtro de línea siempre se renderiza, solo los indicadores dependen de `areaLabels.length > 0`. Además: tarjetas Overall Progress/Project Status con segundo renglón (fases completadas + fecha, "Last updated") y Project Status con el select movido a un botón de lápiz (antes dropdown suelto); Machines Mapped simplificado a "% complete" centrado (se quitó el sub-dato de errores, no le gustó al usuario). Nuevo campo `updatedAt` en `NHCProject` (stamped en `handleUpdateProject`) y `statusUpdatedAt` en `ExecReportState`.
- **Impacto:** Funcional / Arquitectónico

### 2026-11-26 — P68: Time Plan sembrado (Ford/BMW/GM/Stellantis, 12 semanas)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** Nombres de planta cambiados a "P61"/"P68" (antes "Planta 1"/"Planta 6.8"). P68 ahora se auto-siembra (una sola vez, solo si está vacía) con el Time Plan real compartido por el usuario: 4 líneas (Ford/BMW/GM/Stellantis) en serie de 3 semanas c/u arrancando lunes 21-dic-2026 (termina vie 12-mar-2027), cada una con 5 actividades (`Phases 0-2: Plant prep & validation`, `Phase 3: Genealogy configuration`, `Phase 4: Data transaction & header mapping`, `Error-free transactions in NexTrace` con `isErrorFree`, `NexTrace app configuration`) — "Continuous load active" se agrega solo vía `withContinuousActivity` como en cualquier línea. Proyectos creados con `manualMachines.enabled: true` (dbs de P68 aún no configuradas/mapeadas).
- **Impacto:** Funcional

### 2026-11-27 — Time Plan: arrastrar barras a otra fecha + editar por fecha (no por día relativo)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** Las barras del Gantt ahora son `draggable` (nuevo estado `draggedBar`, separado del drag-reorder existente por `GripVertical`): soltar la barra en otra posición horizontal de su misma línea llama a `moveActivityToDay`, que recalcula `startDay` a partir del pixel de drop (`grabOffsetDays` conserva el punto exacto donde se agarró la barra, para que no "salte"). El pop-up de editar actividad (click en la barra) cambió sus inputs numéricos "Starts on day"/"Duration (days)" por `<input type="date">` reales de Start date/End date, convertidos con `addBusinessDays`/nueva función inversa `businessDaysBetween` contra el `planStartDate` de esa línea. Fix bundled: nuevo helper `getEffectiveActivities` — antes, editar o arrastrar la barra "Continuous load active" la primera vez (antes de que existiera en `project.timePlanActivities`) no guardaba nada porque el id `continuous-load` no existía aún en el array crudo; ahora todas las mutaciones parten de la lista ya materializada (con el continuous incluido).
- **Impacto:** Funcional

### 2026-11-27 — Filtro "All" en Report + export a PowerPoint (global + 1 slide por línea)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `presentation/viewmodels/reportPptxExport.ts` (nuevo), `frontend/package.json` (`pptxgenjs`)
- **Cambio:** El filtro de Line ahora tiene un chip "All" (antes forzaba siempre una línea real); con "All" seleccionado, Overall Progress/Machines Mapped muestran el promedio/total agregado ya calculado (`avgImplAll`/`mappingAllAgg`) y Start/Duration/End muestran "—". Nuevo botón "Export to PPT" junto a "New Project": genera un .pptx (vía `pptxgenjs`, cliente-side) con 1 slide global (KPIs promedio, tabla comparativa por línea, Working Today/Completed/Decisions/Risks) + 1 slide por línea (progreso, phase breakdown de 6 fases, machines mapped, status, start/duration/end, y los mismos Working Today/Completed/Decisions/Risks compartidos, con el owner de cada ítem en negritas), reusando paleta navy/rojo `#DC0202` de la app. Header de cada slide incluye "CHAMPION: Iván Lino" (hardcodeado, mismo patrón que el "Welcome back, Ivan" del Dashboard). Footer estándar Nexteer en cada slide: `public/nexteer-footer-band.png` (recortado de `slideMaster2`/`image12.jpeg` del template real — línea roja/gris + logo + "a leader in intuitive motion control", ancho completo igual que en el master original, no solo una tira a la derecha) + número de página simple superpuesto. 3ra KPI card del slide global reemplazada por card "Timeline" (ícono de estado On Track/At Risk/Behind Schedule según el peor status entre líneas, ensanchada a costa de las otras 2 KPI cards), con mini-Gantt real: reusa `ganttData` tal cual (header navy con bandas WEEK, barras ámbar/navy/gris por línea idénticas en color al Gantt on-screen, colapsadas a 1 fila por línea en vez de 1 fila por actividad por espacio). Título de card "Decisions Needed" → "Decisions Needed & Next Steps" en todos los slides. Fix: "Machines Mapped" podía exportar 0/0 (global y por línea) si se exportaba justo tras cambiar de planta, antes de que terminara el fetch async de Mapping Audit por línea (`mappingCounts`) — botón "Export to PPT" ahora se deshabilita ("Loading…") hasta que `mappingDataReady` confirma que todas las líneas ya tienen sus counts. Indicadores de status unificados en toda la PPT a 3 íconos glossy (`public/status-on-track.png`/`status-delayed.png`/`status-stop.png`, generados con PIL replicando el estilo de referencia del usuario — esfera con brillo, anillo blanco, relleno interior pastel, glyph blanco) en vez del texto/color 4-estado OK/Contained/Warning/Risk de pantalla: usados en la card Timeline, la nueva card "Project Status" por línea (antes texto plano) y la columna STATUS de la tabla comparativa. Mapeo OK/Contained→On Track, Warning→Delayed, Risk→Stop (`PptxStatusKey` en `reportPptxExport.ts`, `PPTX_STATUS_KEY_MAP` en la vista). Nuevo panel "Time Plan" en cada slide de línea (Ford/BMW/GM): mismo header navy de semanas + barras ámbar/navy/gris que la card Timeline del global, sobre el mismo `input.timeline` (un solo eje de días compartido) — ya no puede haber desacuerdo entre el Gantt global y el de cada línea. `addGanttSegments`/`addWeekHeaderBand` extraídos como helpers compartidos. Para hacer espacio sin overflow: KPI cards de línea 1.1"→1.0", phase bars 0.4"→0.34", date boxes 0.62"→0.56".
- **Impacto:** Visual / Funcional

### 2026-11-27 — Fix performance SP de drenado `_TA_PARSE_RESULT_NHC` (ad-hoc plan cache) + mapping Rundown Angle
- **Archivos:** `backend/scripts/_sp_definition_child.sql`, `backend/scripts/sp_backups/_TA_PARSE_RESULT_NHC.before_guid_null_fix.2026-11-26.sql` (nuevo), `backend/scripts/sp_backups/_TA_PARSE_RESULT_NHC.before_parametrized_insert_fix.2026-11-27.sql` (nuevo). Aplicado directo en SQL Server de producción (no vía deploy del repo): `dbo._TA_PARSE_RESULT_NHC` y `dbo.TA_LINE_OPERATION_MAP`.
- **Cambio:** Root cause de lentitud del drenado buffer→traceability: `EXEC(@strsql)` dinámico sin parametrizar generaba miles de query plans ad-hoc de un solo uso (plan cache churn). (1) Insert final a `_TRACEABILITY` reemplazado por INSERT estático parametrizado (columnas fijas Data001-050 + `OUTPUT inserted.ID`) — mismo resultado, plan reusable. (2) Bug de 9 años en `GUID_TRACEABILITY_CROSS_REFERENCE` (insert fallaba siempre, solo aplica a NexTrace Lite) ahora bypasseado con `IF @GUID IS NOT NULL`. (3) Agregado mapeo faltante `Rundown Angle`→`Data004` en `TA_LINE_OPERATION_MAP` (id_GROUP=134, estación 1835) que bloqueaba el parseo de esos registros. Validado con datos reales vía tablas clon `_VALTEST` (sin tocar producción): mapeo Data001-050 sin mismatches, genealogía de ensamble simple y multi-componente (SHFLB+CAMLB, árbol padre-hijo) correctas. Medido: ~39% más rápido (fix GUID) + ~51% adicional (insert estático) por fila.
- **Impacto:** Funcional / Arquitectónico

### 2026-11-28 — Data Structure Timeline en Mapping Audit (pre-scan de schema drift) + mapeo directo desde el timeline
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`; `frontend/src/domain/entities/index.ts`, `data/datasources/api.ts`, `presentation/views/TraceAuditView.tsx`
- **Cambio:** Nuevo endpoint `GET /trace-audit/structure-timeline/{station_op}` que escanea `TA_BUFFER_TABLE` completo de una OP (no solo registros en error) agrupando por mes + firma de headers (reusa `_extract_signature` del Fix Error Wizard) en segmentos de rango de fechas, marcando `unmapped_headers`/`new_headers_vs_previous` contra `TA_LINE_OPERATION_MAP` actual — detecta schema drift histórico (ej. columnas de torque/ángulo agregadas en cierto año) antes de correr Parse Results/drenar. Nuevo botón "Analyze DATA structure" (ícono `Layers`) por fila en Mapping Audit abre `StructureTimelineModal` con los segmentos. Cada segmento con headers sin mapear tiene botón "Map these columns" que abre el Fix Error Wizard directo en el paso de mapeo (nuevo prop `initialRecordId` en `FixErrorWizardModal`, dispara `runAnalysisPipeline` vía `analyze-mapping`/`_TA_CreateMapping @display_only=1` apenas se setea `activeOp`, sin esperar un error real en buffer — a diferencia de `initialErrorCode` que sí requiere uno). Al cerrar el wizard, el timeline se remonta con datos frescos (segmento recién mapeado pasa a verde).
- **Impacto:** Funcional

### 2026-11-28 — Drain: backoff + umbral de "stalled" más tolerante (contención transitoria entre jobs)
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py` (`drain_station`), `frontend/src/presentation/components/DrainProgressModal.tsx`
- **Cambio:** Diagnosticado en vivo (OP 1840 y 1850, ambos ensamble SHFLB): el SP `_TA_PARSE_RESULTS_NHC` no está roto (validado con `@Debug=1`, 500/500 registros OK, sin deadlocks, `_ASSEMBLY_TABLE`/`_GEN_ASSEMBLY` bien indexadas) — el "no progress in 3 batches" era contención transitoria del servidor compartido (~30 bases, cada una con su propio job de Parse Results corriendo cada minuto). Umbral de `stalled` subido de 3 a 20 intentos, con backoff creciente (1-5s) entre reintentos sin avance antes de rendirse — deja que la contención puntual se libere sola en vez de requerir que el usuario reintente manualmente cada vez.
- **Impacto:** Funcional

### 2026-11-30 — Fix: fecha de actividades del Time Plan desalineada en líneas que no son la primera + línea punteada "Today"
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `presentation/viewmodels/reportPptxExport.ts`
- **Cambio:** Root cause del bug reportado en GM (y cualquier línea que no sea la primera en `lineOrder`): su posición real en el Gantt compartido es *secuencial/acumulada* desde la línea anterior (`ganttData.dayStart`), pero el modal de editar actividad, la card Start/Duration/End del Report y las fechas por línea del PPTX calculaban la fecha usando el campo crudo `project.planStartDate` de esa línea — dos orígenes de día distintos y normalmente desalineados. Nuevo `effectiveLineStartDate` (memo derivado de `ganttData`, un solo origen de verdad) reemplaza el campo crudo en los 3 lugares — ahora escribir una fecha en el editor de actividad sí la coloca en la semana/columna correcta. El popup "Start Date" de una línea ya no permite editar la fecha si esa línea no es la primera en orden (antes guardaba un valor que el Gantt ignoraba en silencio) — queda de solo lectura mostrando la fecha real, con nota de que hay que reordenar líneas en Time Plan para cambiarla. Agregada línea punteada roja "Today" (día actual, business-day-aware) en el Gantt on-screen y replicada en la card Timeline + panel Time Plan por línea del PPTX (`addTodayMarker`, nuevo helper compartido); además corregido el header de semanas de la card Timeline del PPTX, que estaba desalineado con las barras por no restar el ancho de la columna de etiqueta de línea.
- **Impacto:** Funcional

### 2026-11-30 — Fix: barras del Gantt podían mostrar/arrastrarse con duración distinta a la realmente dibujada
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** `ganttData` calcula `start`/`span` recortados (para que la actividad quepa dentro de los días de su línea) y los usa para dibujar la barra (`col`), pero le devolvía al resto del código el `startDay`/`durationDays` CRUDOS sin recortar — si una línea se había acortado (menos `planWeeks`) después de posicionar una actividad, el modal de editar actividad y el cálculo de ancho de día en el drag (`dayWidth = rect.width / act.durationDays`) quedaban trabajando sobre un número que no coincidía con el ancho real en pantalla de la barra, y el drop recalculaba sobre una base equivocada — visualmente "se arrastra pero vuelve a su posición". Ahora `ganttData` devuelve los valores ya recortados (`start`/`span`), iguales a los que se dibujan — editar o arrastrar una actividad usa la misma referencia que el Gantt realmente pinta.
- **Impacto:** Funcional

### 2026-11-30 — Time Plan: cada línea ancla su propio Start Date (ya no es secuencial por orden)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** Rediseño de `ganttData`: antes las líneas se colocaban una tras otra en `lineOrder` ("sequential/cumulative days"), y solo la primera línea del orden anclaba el calendario real — editar el Start Date de cualquier otra línea (ej. GM) no tenía ningún efecto visible en el Gantt, lo cual se había parcheado la vuelta anterior deshabilitando ese campo para líneas no-primeras. A pedido del usuario, ahora cada línea se posiciona de forma independiente según su propio `planStartDate` (día 0 del eje compartido = la fecha más temprana entre todas las líneas); `lineOrder` pasa a controlar solo el orden de las filas en pantalla, no las fechas. Quitada la restricción de "solo la primera línea" en el popup de Start Date — las 3 cajas Start/Duration/End y el popup ahora son editables para cualquier línea seleccionada (Ford, BMW o GM) sin afectar a las demás. Verificado con un script standalone (Node) que reproduce el algoritmo: el epoch se recalcula correctamente aunque la línea con la fecha más temprana no sea la primera en `lineOrder`, y mover una línea no cambia el `dayStart` de las demás.
- **Impacto:** Funcional / Arquitectónico

### 2026-11-30 — Time Plan: actividades movibles sin restricción (ya no quedan atadas al bloque de semanas de su línea)
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** Tanto el drag (`moveActivityToDay`) como el renderizado (`ganttData`) recortaban el `startDay`/`durationDays` de una actividad para que cupiera dentro de `planWeeks*5` días de su propia línea — arrastrar o escribir una fecha que cayera fuera de ese bloque (ej. mover "Error-free transactions" de GM a la semana 2 cuando GM solo tiene 1 semana configurada) se recortaba en silencio de vuelta al límite, viéndose como que "no deja moverlo". Quitado el límite superior en ambos lados — una actividad ahora puede moverse libremente más allá del bloque nominal de su línea; `ganttData.totalDays` (el eje de días compartido) se recalcula dinámicamente para estirarse hasta donde la actividad más lejana de cualquier línea realmente llegue, en vez de depender solo de `planWeeks`. Verificado con script standalone (Node): arrastrar una actividad de un bloque de 5 días a partir del día 5 expande `totalDays` de 5 a 10 y la actividad aterriza exactamente donde se soltó.
- **Impacto:** Funcional

### 2026-11-30 — PPTX: nuevo slide "Time Plan" con el Gantt completo fiel al diseño de pantalla
- **Archivos:** `frontend/src/presentation/viewmodels/reportPptxExport.ts`, `presentation/views/TraceInputAnalizer.tsx`
- **Cambio:** La card "Timeline" condensada (1 fila por línea, barras fusionadas) no se parecía al Gantt real de la app (1 fila POR ACTIVIDAD, header de línea propio en rosa/rojo). Nuevo slide dedicado `buildTimePlanSlide` (slide 2, entre el Global Summary y los slides por línea): header navy con bandas WEEK, columna "ACTIVITY", y por cada línea una fila rosa con su nombre + week tag seguida de una fila por actividad (barra ámbar/navy/gris igual que `addGanttSegments`), más la línea punteada roja "today" y el mismo texto de leyenda que usa la pantalla. Altura de fila dinámica (0.14"-0.34") según cuántas filas totales (líneas × actividades) quepan antes del footer — probado con el caso normal (3 líneas × 3 actividades) y un caso extremo P68 (4 líneas × 6 actividades, 28 filas) sin overflow. Agregado campo `name` a `PptxTimelineActivity` (antes solo tenía posición/color, no el nombre de la actividad).
- **Impacto:** Visual / Funcional

### 2026-12-01 — Fix performance: índice faltante causaba full scan en `/trace-audit/by-station`
- **Archivos:** ninguno en el repo. Aplicado directo en SQL Server de producción (no vía deploy): nuevo índice `IX_TA_BUF_StationOP_StationID_ProcError` en `dbo.TA_BUFFER_TABLE`.
- **Cambio:** Root cause medido en vivo (`NexTrace_CD6`, 4.9M filas): `GET /trace-audit/by-station` (dashboard Monitor, refresca en cada carga, caché de 30s) agrupa por `StationOP + StationID`, pero ningún índice existente cubría ambas columnas a la vez — SQL Server caía al scan del clustered index completo (2.49GB) en vez de uno angosto, 5.26s por llamada. `/totals` (2.21s) y `/error-codes` (1.06s) ya usaban índices angostos correctos y no se tocaron. Agregado `CREATE INDEX IX_TA_BUF_StationOP_StationID_ProcError ON dbo.TA_BUFFER_TABLE (StationOP, StationID) INCLUDE (PROCESSING_ERROR, Timestamp)` — verificado por plan de ejecución que `by-station` ya lo usa, 5.26s → 2.83s. Server es Standard Edition (sin `ONLINE=ON`): la creación bloqueó brevemente escrituras a la tabla.
- **Impacto:** Funcional

### 2026-12-01 — Fix performance: NexTrace_summary dejó de ser cuello de botella de paralelismo entre drains
- **Archivos:** `backend/scripts/_sp_definition_child.sql` (`_TA_PARSE_RESULT_NHC`), `backend/scripts/_sp_definition.sql` (`_TA_PARSE_RESULTS_NHC`), `backend/scripts/sp_backups/_TA_PARSE_RESULT_NHC.before_summary_batch_fix.2026-12-01.sql` (nuevo), `backend/scripts/sp_backups/_TA_PARSE_RESULTS_NHC.before_summary_batch_fix.2026-12-01.sql` (nuevo). Aplicado directo en SQL Server de producción (no vía deploy del repo): `dbo._TA_PARSE_RESULT_NHC`, `dbo._TA_PARSE_RESULTS_NHC`, nuevo índice `IX_NexTrace_summary_StationID` en `dbo.NexTrace_summary`.
- **Cambio:** Diagnosticado en vivo (`sys.dm_tran_locks`) por qué un drenado caía de ~3000 a ~650 rec/min al correr en paralelo con otros: `_TA_PARSE_RESULT_NHC` escribía `dbo.NexTrace_summary` (heap, 105 filas, compartida por TODAS las estaciones) una vez POR FILA — con chunk de 500, 500 escrituras/chunk peleando lock contra cualquier otro drain/job corriendo a la vez. `_TA_PARSE_RESULT_NHC` ahora devuelve StationID/StationName/Timestamp por 4 parámetros OUTPUT nuevos en vez de escribir inline; `_TA_PARSE_RESULTS_NHC` (wrapper) acumula esos valores por fila y hace 1 solo `MERGE` agrupado por estación distinta (tomando el timestamp máximo) al final del chunk — reduce las escrituras a esa tabla de ~500x a 1x por estación por chunk. Agregado también índice clustered único en `StationID` (antes heap). Validado antes de tocar producción: compilación de ambos SPs bajo nombres descartables, y test aislado (tablas temp, sin tocar datos reales) del wiring OUTPUT + agrupación por MAX(timestamp), incluyendo el caso de una fila que no llega a la rama de éxito. Verificado post-deploy en vivo contra un drenado real en curso: `NexTrace_summary` se actualizó correctamente, sin bloqueos ni errores.
- **Impacto:** Funcional

### 2026-12-01 — Agente de mapeo (backend): escaneo nocturno + clasificación LLM de headers sin mapear
- **Archivos:** `backend/app/core/config.py`, `backend/app/data/llm/anthropic_client.py`, `backend/app/usecases/mapping_agent_usecases.py` (nuevo), `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/app/main.py`, `backend/.gitignore`
- **Cambio:** Nuevo job en proceso (`mapping_scan_loop`, mismo patrón que `index_health_loop`) que corre una vez por día a hora configurable (`MAPPING_SCAN_HOUR`) escaneando las DBs listadas en `mapping_scan_targets.json`: detecta headers sin mapear por operación (reusa la lógica de `structure-timeline`, restringida a los últimos 90 días), clasifica cada uno vía Anthropic (`classify_mapping_header`, Numeric/X/Y automático; Component/Lote solo como candidato sugerido, nunca auto-asignado) y guarda el resultado en `mapping_proposals_<db>.json` — sin tocar `TA_LINE_OPERATION_MAP`. Dos endpoints de solo lectura/descarte: `GET /trace-audit/mapping-proposals`, `POST /trace-audit/mapping-proposals/dismiss` (un header descartado no vuelve a proponerse). Merge incremental entre corridas (no reclasifica lo ya resuelto), lock contra condición de carrera con los endpoints, y se salta la corrida completa si no hay `ANTHROPIC_API_KEY`. Pantalla de revisión y flujo de aprobación quedan para un plan aparte.
- **Impacto:** Funcional / Arquitectónico

### 2026-12-02 — Fix: Data Structure Timeline mostraba valores numéricos como headers sin mapear (OP 1810)
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/app/core/variant_parse_worker.py`, `frontend/src/domain/dataStringParser.ts`
- **Cambio:** `_GLUED_TOKEN_RE`/`GLUED_TOKEN_RE` partía headers reales tipo `Pos_Robot_X P1` (letra+dígito sin espacio, puntos de robot P1-P4) como si fueran header+valor pegados, aunque el DATA ya viniera bien separado por comas — el guard existente solo evitaba probar la regex en posición de VALOR, no verificaba que realmente faltara una coma. Agregado guard de paridad total: una coma faltante siempre vuelve impar el conteo de tokens, así que si ya es par no hay nada que reparar y se omite la regex.
- **Impacto:** Funcional
