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

### 2026-12-24 — INSERT parametrizado para las OP 1060 y 1065 de GM en copia
- **Archivos:** `backend/sql/nextrace_gm_parameterized_insert_op1060_1065_copy.sql`
- **Cambio:** Amplía la ruta parametrizada a las OP 1060 y 1065 en una copia aislada. El ensayo redujo su tiempo de parseo cerca del 50 % y conservó los 1,200 registros y sus vínculos de genealogía, incluida la OP 1045 como control.
- **Impacto:** Funcional, limitado a la copia de prueba.

### 2026-12-23 — Prueba de traslado por componente en GM
- **Archivos:** `backend/sql/nextrace_gm_scoped_component_move_copy.sql`
- **Cambio:** En copias aisladas, el parser trasladó el componente escaneado y sus descendientes confirmados. Recuperó 74 de 109 registros con error 85 y completó los 36 controles. Los otros 35 quedaron en el buffer de la OP 1015 para proteger vínculos ambiguos. Se cotejaron los 145 registros y se conservaron 760 vínculos históricos.
- **Impacto:** Funcional en la copia de prueba.

### 2026-12-23 — INSERT parametrizado para las OP 1025 y 1030 de GM
- **Archivos:** `backend/sql/nextrace_gm_parameterized_insert_op1025_1030_copy.sql`
- **Cambio:** Amplía la ruta parametrizada del parser GM a las OP 1025 y 1030. En dos copias aisladas, 1,800 registros conservaron los datos de proceso, los ensambles y la genealogía. Tras la aplicación en GM, el ritmo combinado subió de 3,660 a 5,150 registros/min sin nuevos errores 12 ni 85 en la ventana observada. Se cotejaron 200 registros y 360 vínculos de genealogía.
- **Impacto:** Funcional.

### 2026-12-22 — Corrección del error 85 de GM en copia local
- **Archivos:** `backend/sql/nextrace_gm_assembly_rework_copy.sql`
- **Cambio:** Protege la transacción de ensamble y genealogía del parser NHC, asigna IDs por secuencia y valida la identidad de cada componente al moverlo. En las OP 1000, 1005, 1010, 1015 y 1020 completó 300 de 300 registros con 0 errores 85. La genealogía coincidió con el control en serie.
- **Impacto:** Funcional, limitado a la copia de prueba.

### 2026-12-22 — Drenado real de GM en Process Monitor
- **Archivos:** `backend/app/data/repositories/process_monitor_repository.py`, `frontend/src/domain/processMonitor.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/components/ProcessThroughputChart.tsx`
- **Cambio:** Muestra los registros completados por minuto de GM con el contador SQL de `TA_BUFFER_TABLE_DONE` en la cabecera y la gráfica.
- **Impacto:** Funcional y visual

### 2026-12-21 — Opciones del Wizard según el DATA de muestra
- **Archivos:** `frontend/src/presentation/{views/TraceAuditView.tsx,viewmodels/emptyHeaderRepair.ts,components/PlcHeaderRepair.tsx}`, `backend/app/{domain/plc_header_repair,data/repositories/plc_header_history}.py`
- **Cambio:** El Wizard verifica los valores antes de ofrecer limpieza. Un header vacío con lectura se busca en el historial PLC.
- **Impacto:** Funcional

### 2026-12-22 — INSERT parametrizado para las OP 1020, 1040 y 1045 de GM
- **Archivos:** `backend/sql/nextrace_gm_parameterized_insert_op1015.sql`, `backend/scripts/validate_gm_parameterized_insert.py`
- **Cambio:** Añade la etapa `LOWER_ASSY` con vista previa y reversión. En copias locales, 4.500 filas conservaron trazabilidad y genealogía con 55,4 % menos tiempo de parseo. Aplicada en GM a las 17:20, hora SQL Server. En la ventana posterior se verificaron 24.940 vínculos de genealogía de las OP 1040 y 1045 con 0 anomalías de ensamble.
- **Impacto:** Funcional

### 2026-12-22 — Renombrar duplicados por posición en todo el buffer
- **Archivos:** `frontend/src/presentation/viewmodels/duplicateHeaderRepair.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/app/data/repositories/empty_header_buffer.py`
- **Cambio:** Tras confirmar la vista previa, extender los renombres por posición a los registros con la misma estructura en todos los estados, incluido 0.
- **Impacto:** Funcional. Renombra los encabezados compatibles y conserva los valores y estados.

### 2026-12-22 — Buscar el mismo encabezado en otros estados del buffer
- **Archivos:** `backend/app/data/repositories/empty_header_buffer.py`, `frontend/src/presentation/components/OtherBufferHeaderRepair.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** Tras ejecutar la reparación manual, el Wizard analiza por páginas la misma estructura en otros estados y permite revisar SQL para aplicar los nombres confirmados.
- **Impacto:** Funcional

### 2026-12-21 — Análisis paginado de pendientes en Fix Error Wizard
- **Archivos:** `backend/app/data/repositories/queued_empty_tokens.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/components/QueuedEmptyTokenRepair.tsx`
- **Cambio:** Recorre los pendientes por ID, muestra el progreso y conserva el error de SQL Server al perderse la conexión.
- **Impacto:** Funcional

### 2026-12-21 — Reanudar drenados desde Fix Error Wizard
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/{components/ProcessMonitor.tsx,components/ProcessTaskCard.tsx,viewmodels/drainActivity.ts,viewmodels/useDrainManager.ts,viewmodels/useWizardSessions.ts,views/TraceAuditView.tsx}`
- **Cambio:** El wizard conserva el drenado que abrió la reparación y habilita Resume drain al reencolar registros. Si se abrió por separado, ofrece reanudar cuando hay un único drenado pausado para la operación y la base.
- **Impacto:** Visual / Funcional

### 2026-12-21 — Sugerencias PLC por estructura de DATA
- **Archivos:** `backend/app/{data/repositories/plc_header_history,domain/plc_header_repair}.py`, `frontend/src/domain/{entities/index,plcHeaderEdit}.ts`, `frontend/src/presentation/{components/PlcHeaderRepair.tsx,viewmodels/usePlcHeaderRepair.ts,views/TraceAuditView.tsx}`
- **Cambio:** Fix Error Wizard sugiere nombres del historial procesado para la misma estación, operación, modelo, función y estructura, aunque cambie la lectura. Muestra la opción de reintento cuando los headers ya están mapeados.
- **Impacto:** Funcional

### 2026-12-21 — Reparación guiada de nombres PLC y preparación de reinicio
- **Archivos:** `frontend/src/presentation/components/{PlcHeaderRepair,BackendRestartPreparation}.tsx`, `frontend/src/presentation/viewmodels/{usePlcHeaderRepair,useBackendRestartPreparation}.ts`, `frontend/src/presentation/views/{TraceAuditView,SettingsView}.tsx`, `frontend/src/domain/plcHeaderEdit.ts`, `backend/app/data/repositories/plc_header_history.py`
- **Cambio:** El Wizard permite usar la sugerencia o escribir otro nombre y elegir entre la muestra y el búfer de la estación antes de revisar SQL. Configuración consulta los drenados y pide confirmar la preparación del reinicio manual.
- **Impacto:** Visual / Funcional

### 2026-12-21 — Búsqueda de headers PLC en el buffer
- **Archivos:** `backend/app/data/repositories/plc_header_history.py`, `backend/app/domain/plc_header_repair.py`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`
- **Cambio:** Cuando el histórico no devuelve coincidencias, el Wizard compara la estructura y lectura con registros del buffer de la estación y muestra el nombre sugerido aunque falte el mapeo.
- **Impacto:** Visual / Funcional

### 2026-12-19 — Reparación guiada de headers PLC
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`, `frontend/src/presentation/viewmodels/{emptyHeaderRepair,usePlcHeaderEdit,usePlcHeaderRepair}.ts`
- **Cambio:** El paso 3 busca primero el header original. Después permite revisar el SQL del error seleccionado o comprobar toda la estación, incluidos los pendientes y otros errores.
- **Impacto:** Visual / Funcional

### 2026-12-18 — Filtros por base en Process Monitor
- **Archivos:** `frontend/src/domain/processMonitor.ts`, `frontend/src/presentation/components/{ProcessMonitor,ProcessMonitorOverview,ProcessTaskCard,ProcessDatabaseBadges}.tsx`, `frontend/src/presentation/viewmodels/useProcessMonitor.ts`
- **Cambio:** Los filtros Todas, XRS, CD6, GM y BMW agrupan las tareas por su base y los jobs Record Pull por su destino. Las tarjetas muestran la base junto con sus métricas y acciones.
- **Impacto:** Visual / Funcional

### 2026-12-18 — Tarjetas panorámicas con acciones visibles
- **Archivos:** `frontend/src/presentation/components/{ProcessMonitor,ProcessMonitorOverview,ProcessTaskCard}.tsx`, `frontend/src/presentation/viewmodels/useProcessMonitor.ts`
- **Cambio:** Cada proceso muestra avance, métricas, errores por código y acciones en una fila de ancho completo. La paginación aprovecha la altura disponible y la gráfica abre en una vista separada.
- **Impacto:** Visual / Funcional

### 2026-12-18 — Vistas de procesos y gráfica en Process Monitor
- **Archivos:** `frontend/src/presentation/components/{ProcessMonitor,ProcessMonitorOverview,ProcessTaskCard,ProcessThroughputChart}.tsx`
- **Cambio:** El monitor abre en una cuadrícula compacta priorizada por parseo. Ajusta las tarjetas por página a la pantalla y ofrece una vista separada para la gráfica.
- **Impacto:** Visual

### 2026-12-18 — Gráfica y tarjetas en Process Monitor
- **Archivos:** `frontend/src/presentation/components/{ProcessMonitor,ProcessMonitorOverview,ProcessTaskCard,ProcessThroughputChart}.tsx`
- **Cambio:** La gráfica y las tarjetas de tareas y jobs SQL aparecen en una sola vista. Las acciones están visibles en cada tarjeta y la gráfica muestra todas las series disponibles.
- **Impacto:** Visual / Funcional

### 2026-12-18 — Búsqueda y reparación de headers PLC en todo el buffer
- **Archivos:** `frontend/src/domain/plcHeaderMatch.ts`, `frontend/src/domain/plcHeaderEdit.ts`, `frontend/src/presentation/components/PlcHeaderEditPanel.tsx`, `backend/app/data/repositories/plc_header_history.py`, `backend/app/presentation/api/v1/trace_audit_router.py`
- **Cambio:** El paso 3 compara los headers del buffer completo de la estación y propone nombres por estructura y función de DATA. La reparación SQL cubre las estructuras revisadas en todos los estados y conserva las lecturas.
- **Impacto:** Funcional

### 2026-12-17 — Edición de marcadores PLC desde Fix Error Wizard
- **Archivos:** `frontend/src/domain/plcHeaderEdit.ts`, `frontend/src/presentation/components/PlcHeaderEditPanel.tsx`, `frontend/src/presentation/viewmodels/usePlcHeaderEdit.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El paso 3 detecta marcadores PLC en posiciones de header y permite editar su nombre o su valor por estación, con revisión SQL. El renombre omite filas con el nuevo nombre duplicado.
- **Impacto:** Funcional

### 2026-12-17 — Limpieza de DATA en lote desde Fix Error Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`, `backend/app/data/repositories/plc_header_history.py`, `backend/app/presentation/api/v1/trace_audit_router.py`
- **Cambio:** El paso 3 permite revisar la limpieza de la variante o analizar todo el buffer de la OP para detectar dos campos sin nombre con valores vacíos o cero. Una confirmación SQL aplica el lote y conserva los códigos de error distintos de 12. Si el backend aún no publica la ruta nueva, el Wizard consulta el buffer paginado por Lookup.
- **Impacto:** Funcional

### 2026-12-17 — Asignación de roles por correo (User Access)
- **Archivos:** `backend/app/data/user_roles_store.py`, `backend/app/core/security.py`, `backend/app/presentation/api/v1/access_router.py`, `backend/app/main.py`, `backend/tests/test_user_roles.py`, `frontend/src/presentation/{context/AuthContext.tsx,views/AccessPendingView.tsx,views/SettingsView.tsx,components/UserAccessSection.tsx,viewmodels/useUserAccess.ts}`, `frontend/src/{App.tsx,data/datasources/api.ts,domain/entities/index.ts}`
- **Cambio:** Tras el SSO el backend busca el correo en `user_roles.json` (DATA_DIR). Sin rol → 403 y pantalla "No user role assigned yet". `rol.admin` de Entra sigue siendo admin siempre. Settings › User Access (solo admin) da de alta, cambia y quita correos (admin/viewer); no permite quitarse el propio acceso.
- **Impacto:** Funcional / Arquitectónico

### 2026-12-17 — Rol Viewer con pantallas restringidas
- **Archivos:** `frontend/src/presentation/viewmodels/useAppViewModel.ts`, `frontend/src/presentation/components/Header.tsx`, `frontend/src/presentation/views/{TraceAuditView,SettingsView,DashboardView}.tsx`, `frontend/src/App.tsx`, `backend/app/presentation/api/v1/{endpoints,trace_audit_router}.py`
- **Cambio:** Quien no tenga `rol.admin` es Viewer: solo Monitor, Report, Lookup y Trace Audit (solo Buffer Dashboard). Sin Audit, TraceInput, Workflow, Area Flow, Settings ni botón de acciones rápidas. Quick Query y los POST del Fix Wizard exigen admin en el backend.
- **Impacto:** Funcional

### 2026-12-16 — Verificación de headers por StationID entre distintas estructuras
- **Archivos:** `backend/app/domain/{plc_header_repair,repositories}.py`, `backend/app/data/repositories/{plc_header_history,sql_repositories}.py`, `backend/app/usecases/hierarchy_usecases.py`, `backend/app/presentation/{api/v1/trace_audit_router,schemas/hierarchy_schemas}.py`, `backend/tests/test_plc_header_repair.py`, `frontend/src/presentation/components/{PlcHeaderRepair,StationHeaderSearch}.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/usePlcHeaderRepair.ts`, `frontend/src/domain/{entities,repositories,usecases}/index.ts`, `frontend/src/data/{repositories/index,datasources/api}.ts`
- **Cambio:** El Wizard busca muestras incluso sin error 12. Verifica el buffer de la estación por lectura y campo, distingue estructuras de distinta longitud y descarta posiciones ambiguas. El SQL vuelve a validar los IDs, los headers y el valor de cada grupo antes de rellenar el nombre.
- **Impacto:** Funcional

### 2026-12-16 — Verificación de headers en todo el buffer
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`, `frontend/src/presentation/viewmodels/{usePlcHeaderRepair,emptyHeaderRepair}.ts`, `frontend/src/domain/{entities,repositories,usecases}/index.ts`, `frontend/src/data/{repositories/index,datasources/api}.ts`, `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/app/usecases/hierarchy_usecases.py`, `backend/app/domain/{repositories,plc_header_repair}.py`, `backend/app/data/repositories/{sql_repositories,plc_header_history}.py`, `backend/tests/test_plc_header_repair.py`
- **Cambio:** Find original header pasa al paso Fix. Verify all buffer records incluye todos los modelos y estados de la estación para la misma función, estructura y lectura. El Wizard bloquea nombres contradictorios y permite revisar el SQL por IDs antes de aplicar cambios. Solo se reinicia el error 12 correspondiente.
- **Impacto:** Funcional

### 2026-12-16 — Búsqueda de headers por valor del PLC
- **Archivos:** `backend/app/data/repositories/plc_header_history.py`, `backend/app/domain/plc_header_repair.py`, `backend/tests/test_plc_header_repair.py`, `frontend/src/domain/entities/index.ts`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/viewmodels/usePlcHeaderRepair.ts`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`
- **Cambio:** El Fixer Wizard consulta muestras acotadas del histórico por ID, separa los valores del PLC y exige coincidencia de estructura, valor y mapeo para proponer SQL. Los nombres sin lectura quedan como referencia.
- **Impacto:** Funcional

### 2026-12-15 — Reintento de errores con mapeo vigente
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/mappingVariant.ts`, `frontend/src/presentation/viewmodels/duplicateHeaderRepair.ts`, `frontend/tests/mappingVariant.test.ts`, `frontend/tests/duplicateHeaderRepair.test.ts`
- **Cambio:** El wizard separa estructuras con el mismo error 12 y permite revisar el reintento cuando ya existe el mapeo. La consulta excluye valores incompatibles con el mapeo numérico y requiere confirmación SQL.
- **Impacto:** Funcional

### 2026-12-15 — Reparación de encabezados duplicados en el Fix Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/duplicateHeaderRepair.ts`, `frontend/src/presentation/viewmodels/emptyHeaderRepair.ts`, `frontend/tests/duplicateHeaderRepair.test.ts`
- **Cambio:** Aísla variantes intercaladas por estación, IDs y encabezados en orden. Permite revisar mapeos de texto y reparar por posición antes de volver a procesar los registros seleccionados.
- **Impacto:** Funcional

### 2026-12-14 — Limpieza de DATA en Step 2 del asistente
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/emptyHeaderRepair.ts`
- **Cambio:** El usuario selecciona la variante en Step 1 y revisa la limpieza de DATA o la reparación del encabezado en Step 2. La ejecución sigue pasando por la confirmación SQL.
- **Impacto:** Funcional

### 2026-12-14 — Detalle interactivo y disponibilidad en Process Monitor
- **Archivos:** `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/components/ProcessMonitorOverview.tsx`, `frontend/src/presentation/components/ProcessThroughputChart.tsx`, `frontend/src/presentation/viewmodels/processThroughputChart.ts`, `frontend/src/presentation/viewmodels/useProcessMonitor.ts`, `frontend/src/data/datasources/api.ts`, `frontend/src/domain/entities/index.ts`, `backend/app/domain/entities.py`, `backend/app/data/repositories/process_monitor_repository.py`
- **Cambio:** La gráfica usa el ancho del monitor y muestra OP, velocidad y detalle de cada lectura. Los jobs aparecen debajo. Las instancias anteriores muestran Record Pull mediante la ruta de estado existente.
- **Impacto:** Funcional

### 2026-12-14 — Actividad y velocidad en Process Monitor
- **Archivos:** `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/components/ProcessMonitorOverview.tsx`, `frontend/src/presentation/components/ProcessThroughputChart.tsx`, `frontend/src/presentation/viewmodels/useProcessMonitor.ts`, `backend/app/data/repositories/process_monitor_repository.py`, `backend/app/presentation/api/v1/endpoints.py`
- **Cambio:** El monitor muestra los jobs activos del servidor y la velocidad de Record Pull y drenados en registros por minuto durante la última hora.
- **Impacto:** Funcional

### 2026-12-14 — Acceso directo a la limpieza de DATA en Error 12
- **Archivos:** `frontend/src/domain/zeroDataCleanup.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`
- **Cambio:** El resumen muestra la limpieza de DATA para los errores con dos campos sin nombre. El validador existente confirma el alcance antes de presentar el SQL.
- **Impacto:** Funcional

### 2026-12-14 — Limpieza de dos valores cero sin encabezado
- **Archivos:** `backend/app/domain/plc_header_repair.py`, `backend/app/data/repositories/plc_header_history.py`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El asistente ofrece limpiar DATA y reencolar los registros de Error 12 con exactamente dos campos sin nombre y valores cero, previa confirmación SQL.
- **Impacto:** Funcional

### 2026-12-14 — Históricos para encabezados vacíos en DATA
- **Archivos:** `backend/app/domain/plc_header_repair.py`, `backend/app/data/repositories/plc_header_history.py`, `frontend/src/presentation/viewmodels/emptyHeaderRepair.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El asistente ofrece búsqueda en históricos para encabezados vacíos y marcadores PLC, con reparación disponible cuando la estructura y el mapping confirman un nombre.
- **Impacto:** Funcional

### 2026-12-14 — Reparación de encabezados PLC con históricos
- **Archivos:** `backend/app/domain/plc_header_repair.py`, `backend/app/data/repositories/plc_header_history.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/components/PlcHeaderRepair.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El Fix Error Wizard cruza variantes de Error 12 con históricos de la estación, muestra las fechas y el nombre encontrado, y prepara la reparación de DATA para confirmación SQL.
- **Impacto:** Funcional

### 2026-12-14 — Sites con servidores SQL distintos
- **Archivos:** `backend/app/data/site_store.py`, `backend/app/data/repositories/sql_repositories.py`, `backend/app/presentation/api/v1/endpoints.py`, `backend/app/main.py`, `frontend/src/presentation/components/Header.tsx`, `frontend/src/App.tsx`, `deploy/portainer-stack.yml`, `backend/tests/test_site_store.py`
- **Cambio:** `NHC_SITES_JSON` precarga los sites con sus credenciales. El Header suma un selector de site que cambia de servidor antes de elegir la base. El backend conserva las credenciales y prueba la conexión antes de cambiar.
- **Impacto:** Funcional

### 2026-12-14 — Interfaz responsiva en todas las pantallas
- **Archivos:** `frontend/src/presentation/components/Header.tsx`, `frontend/src/presentation/styles/index.css`, `frontend/src/presentation/views/DashboardView.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `frontend/src/presentation/views/WorkflowView.tsx`, `frontend/src/presentation/views/AreaFlowView.tsx`, `frontend/src/presentation/views/SettingsView.tsx`, `frontend/src/presentation/components/KpiCard.tsx`, `frontend/src/presentation/components/ManageHierarchyModal.tsx`
- **Cambio:** El Header usa iconos con menú desplazable bajo 1536 px y conserva el selector de base desde tablet. Los modales se centran y se desplazan si exceden la pantalla. Tablas, KPI, paneles laterales y rejillas se adaptan al ancho sin desbordar ni encimarse. El Fix Error Wizard, su ventana de progreso, Process Monitor y el detalle del Monitor limitan su altura a la pantalla y desplazan el cuerpo por dentro.
- **Impacto:** Visual

### 2026-12-13 — Limpieza preventiva de tokens vacíos
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/QueuedEmptyTokenRepair.tsx`, `backend/app/data/repositories/queued_empty_tokens.py`
- **Cambio:** El paso 3 del Fix Error Wizard analiza el buffer con código 0 y permite revisar y aplicar la limpieza de tokens vacíos al final de DATA.
- **Impacto:** Funcional

### 2026-12-11 — Habilitar y deshabilitar desde la lista de Record Pull
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`, `frontend/src/presentation/components/IndividualRecordPullJobEditModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** Agrega Enable job y Disable job por fuente y actualiza el estado confirmado en la lista. Cambia el icono de edición a una base de datos.
- **Impacto:** Visual y funcional

### 2026-12-11 — Actualización automática del dashboard individual de Record Pull
- **Archivos:** `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `frontend/src/presentation/viewmodels/useIndividualRecordPullJobEditor.ts`, `frontend/src/presentation/components/IndividualRecordPullJobEditModal.tsx`, `backend/app/data/database.py`
- **Cambio:** La lista consulta los grupos recién guardados. El editor habilita o deshabilita el job directamente y muestra si aún está terminando una corrida.
- **Impacto:** Funcional

### 2026-12-11 — Estado de carga al confirmar SQL
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/components/SqlConfirmationModal.tsx`
- **Cambio:** El botón de confirmación muestra el progreso y bloquea envíos repetidos mientras el servidor procesa la transacción.
- **Impacto:** Visual y funcional

### 2026-12-11 — Alta de grupos individuales compatible con triggers
- **Archivos:** `backend/app/data/database.py`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `backend/tests/test_individual_record_pull_job.py`
- **Cambio:** El alta usa OUTPUT INTO y deja sin paso de carga el job automático que necesita el trigger. El job individual conserva el nombre y horario elegidos.
- **Impacto:** Funcional

### 2026-12-11 — Nombre de grupo individual con área y estación
- **Archivos:** `backend/app/data/database.py`, `frontend/src/domain/recordPull.ts`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`
- **Cambio:** Los grupos individuales se muestran y se guardan como área y Station ID. Los grupos creados con el formato anterior se siguen reconociendo.
- **Impacto:** Visual y funcional

### 2026-12-11 — Nombre de jobs individuales basado en el área
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/app/data/database.py`
- **Cambio:** Job setup sugiere el área de la celda y genera el nombre del job con el área y el Station ID. Los filtros se configuran en Fuente y el tamaño del lote en Horario.
- **Impacto:** Visual y funcional

### 2026-12-11 — Configuración guiada de jobs individuales
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `backend/app/data/database.py`, `backend/app/presentation/schemas/hierarchy_schemas.py`
- **Cambio:** El asistente separa fuente, parámetros, horario y revisión. Permite nombrar el job y ver la tasa configurada antes de confirmar el SQL.
- **Impacto:** Visual y funcional

### 2026-12-11 — Jobs de Record Pull por fuente
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullSetup.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/app/data/database.py`, `backend/app/presentation/api/v1/endpoints.py`
- **Cambio:** El asistente crea un grupo individual por estación y fuente, conserva o migra la asignación global y muestra el estado de SQL Agent por job.
- **Impacto:** Funcional

### 2026-12-10 — Desglose de errores permanente en Process Monitor
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/viewmodels/drainActivity.ts`, `backend/tests/test_drain_recovery.py`, `backend/tests/test_process_reconnect.py`, `frontend/tests/drainActivity.test.ts`
- **Cambio:** Cada lote guarda el total y los códigos juntos. El Monitor consulta también los drenados pausados y muestra los códigos con Fix now o el estado sin errores.
- **Impacto:** Funcional

### 2026-12-10 — Pausa automática por error 12
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `backend/tests/test_drain_recovery.py`, `backend/tests/test_process_reconnect.py`
- **Cambio:** Pausa el drenado si el alcance supera 5,000 registros con error 12, al inicio o al cerrar un lote. Process Monitor muestra el motivo y el conteo.
- **Impacto:** Funcional

### 2026-12-10 — Lectura comprimida de variantes en Fix Error Wizard
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/viewmodels/wizardErrorProgress.ts`, `backend/tests/test_variant_classification.py`
- **Cambio:** Lee bloques de 2,000 registros en el análisis secuencial, comprime el traslado desde SQL Server compatible y publica progreso por bloque. La pantalla identifica la primera lectura de SQL Server.
- **Impacto:** Funcional

### 2026-12-10 — Ritmo visible durante la actualización del backend
- **Archivos:** `frontend/src/presentation/viewmodels/drainActivity.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/tests/drainActivity.test.ts`
- **Cambio:** Si el backend activo aún no envía la tasa por lote, Process Monitor la estima con avances recientes del contador y vuelve a medir después de un corte de conexión.
- **Impacto:** Funcional

### 2026-12-10 — Ritmo reciente en Process Monitor
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `backend/tests/test_process_reconnect.py`
- **Cambio:** Calcula registros/min y ETA con hasta cinco lotes completados. Reinicia la muestra al perder la conexión y al reanudar el drenado.
- **Impacto:** Funcional

### 2026-12-10 — Aislamiento de variantes intercaladas en Fix Error Wizard
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/tests/test_variant_classification.py`
- **Cambio:** Si los rangos de ID exceden el límite, aísla la variante por estación, rango de ID y mensaje exacto cuando ese mensaje identifica una sola estructura.
- **Impacto:** Funcional

### 2026-12-09 — Cambio de fuente en Edit Individual Record Pull
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullJobEditModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullJobEditor.ts`, `backend/app/data/database.py`, `backend/app/presentation/api/v1/endpoints.py`
- **Cambio:** Permite cambiar a una fuente registrada y elegir si se reinicia `LastRecID` al guardar. Valida que el job esté libre antes de modificar el grupo.
- **Impacto:** Funcional

### 2026-12-09 — Fuente visible en Edit Individual Record Pull
- **Archivos:** `frontend/src/presentation/components/IndividualRecordPullJobEditModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullJobEditor.ts`, `frontend/src/domain/usecases/index.ts`
- **Cambio:** Al abrir el modal se consulta el grupo actual y se muestra su fuente con base, esquema, tabla e identificador.
- **Impacto:** Visual

### 2026-12-09 — Análisis del Fix Error Wizard por código de error
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useWizardErrorAnalysis.ts`, `frontend/src/presentation/viewmodels/wizardErrorProgress.ts`, `frontend/src/data/datasources/api.ts`
- **Cambio:** El resumen lista todos los errores. Solo se clasifica el código seleccionado y su ventana muestra el porcentaje y los registros o grupos pendientes.
- **Impacto:** Funcional

### 2026-12-09 — Progreso por error y actualización al volver en Fix Error Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useWizardErrorAnalysis.ts`, `frontend/src/presentation/viewmodels/wizardErrorProgress.ts`, `frontend/src/data/datasources/api.ts`
- **Cambio:** El Wizard muestra el porcentaje general y, por grupo, la etapa, los registros revisados y el porcentaje de lectura. Al volver después de ejecutar una corrección se consulta el buffer y se vuelve a clasificar el alcance actualizado.
- **Impacto:** Funcional

### 2026-12-09 — Resumen SQL y análisis reanudable del Fix Error Wizard
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useWizardErrorAnalysis.ts`
- **Cambio:** Muestra los conteos de SQL por código, estación y mensaje antes de la clasificación. El backend continúa en segundo plano y permite reconectar al mismo análisis.
- **Impacto:** Funcional

### 2026-12-09 — Mapping y genealogía históricos de GM 1005 y 1015
- **Archivos:** `backend/sql/nextrace_gm_op1005_1015_historical_repair.sql`
- **Cambio:** El parser distingue por mayúsculas los dos encabezados Part to Part de la OP 1005 antes de tratar duplicados y resuelve la genealogía de ambas operaciones dentro de su propio alcance.
- **Impacto:** Funcional

### 2026-12-08 — Reparación de variantes con IDs ajenos dispersos
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`
- **Cambio:** Fix Error Wizard delimita la variante principal con una lista acotada de IDs excluidos cuando las variantes de la misma estación se solapan y los IDs ajenos forman demasiados rangos.
- **Impacto:** Funcional

### 2026-12-08 — Edición desde Quick Register de componentes
- **Archivos:** `frontend/src/presentation/components/QuickCreateModal.tsx`, `frontend/src/presentation/components/AssemblyGenealogyTree.tsx`, `frontend/src/App.tsx`
- **Cambio:** Cada fila de Assembly Definition Components abre el formulario de edición con sus valores actuales. La confirmación SQL queda sobre Quick Register y, al guardar, se vuelve a la tabla actualizada.
- **Impacto:** Funcional

### 2026-12-08 — Confirmación del INSERT de mapping en Fix Error Wizard
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/app/presentation/api/v1/trace_audit_router.py`
- **Cambio:** El asistente filtra catálogos de `Assembly` y `TYPE` según `MainSerial` y muestra el resultado real del SQL al confirmar.
- **Impacto:** Funcional

### 2026-12-08 — Reparación de variantes por estación en Trace Audit
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El asistente separa variantes históricas por `StationID`, resuelve el grupo desde el registro de muestra y permite revisar el mapping antes de encolar el reproceso.
- **Impacto:** Funcional

### 2026-12-08 — Cancelación del lote activo desde Process Monitor
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`
- **Cambio:** Stop libera conexiones de progreso, guarda la orden e interrumpe el lote activo mediante ODBC. El drenado revierte transacciones abiertas y actualiza el avance confirmado.
- **Impacto:** Funcional

### 2026-12-08 — Índice StationOP+Timestamp para stats en vivo de drain
- **Archivos:** `backend/sql/nextrace_buffer_stationop_timestamp_index.sql`, `backend/scripts/apply_buffer_stationop_timestamp_index.py`
- **Cambio:** Recomendación de SolarWinds DPA (Table Tuning Advisor), SQL 4202092052, warning "Predicate - partial index". Se creó `IX_TA_BUF_StationOP_Timestamp_ProcError` (StationOP, Timestamp) INCLUDE (PROCESSING_ERROR) en `TA_BUFFER_TABLE` de NexTrace_CD6, NexTrace_GM y NexTrace_BMW. El índice previo (`IX_TA_BUF_StationOP_StationID_ProcError`) solo incluye Timestamp, sin poder usarlo como seek key; la query de live stats de drain (`station-live-stats`, progreso de drain) filtra StationOP + rango de Timestamp y caía a filtro residual sobre todas las filas de la estación.
- **Impacto:** Funcional

### 2026-12-08 — Índice de cobertura para scans de TA_BUFFER_TABLE por StationOP
- **Archivos:** `backend/sql/nextrace_buffer_stationop_data_index.sql`, `backend/scripts/apply_buffer_stationop_data_index.py`
- **Cambio:** Recomendación de SolarWinds DPA (Table Tuning Advisor). Se creó `IX_TA_BUF_StationOP_Timestamp_Data` (StationOP) INCLUDE (Timestamp, DATA) en `TA_BUFFER_TABLE` de NexTrace_CD6, NexTrace_GM y NexTrace_BMW. Cubre los scans completos por estación sin filtro de PROCESSING_ERROR (Structure Timeline, mapping agent) que antes caían a Clustered Index Scan.
- **Impacto:** Funcional

### 2026-12-08 — INSERT parametrizado para las OP validadas de GM
- **Archivos:** `backend/sql/nextrace_gm_parameterized_insert_op1015.sql`, `backend/scripts/validate_gm_parameterized_insert.py`
- **Cambio:** Se añadieron las OP 1000, 1005, 1010, 1050 y 1055 a la ruta parametrizada. La comparación local verificó los datos y vínculos de genealogía de 432 registros históricos de las ocho OP con mapeo.
- **Impacto:** Funcional

### 2026-12-08 — INSERT parametrizado para la OP 1015 de GM
- **Archivos:** `backend/sql/nextrace_gm_parameterized_insert_op1015.sql`, `backend/scripts/validate_gm_parameterized_insert.py`
- **Cambio:** Se activó la ruta parametrizada para la OP 1015. La comparación local cubrió 144 registros históricos de las ocho operaciones con mapeo, sus vínculos de genealogía y cinco casos de borde.
- **Impacto:** Funcional

### 2026-12-08 — Índice de validación de trazabilidad en GM
- **Archivos:** `CLAUDE.md` (registro operativo)
- **Cambio:** Se creó `IX__GEN_TRACEABILITY_Traceability_ID` en `NexTrace_GM.dbo._GEN_TRACEABILITY`. El parser usa una búsqueda indexada para comprobar la clave foránea al revertir una inserción.
- **Impacto:** Funcional

### 2026-12-08 — Fragmentación de índices sin job de parseo
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/data/datasources/api.ts`, `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/app/data/database.py`
- **Cambio:** Job Monitor muestra la fragmentación aunque falte el job Parse Results o su historial. Verifica la base seleccionada en SQL Server y descarta lecturas anteriores al cambiar de base.
- **Impacto:** Funcional

### 2026-12-07 — Reanudación de drenados tras una desconexión SQL
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `backend/tests/test_drain_recovery.py`
- **Cambio:** La verificación de reanudación permite conexiones ociosas del pool y sigue bloqueando sesiones con solicitudes o transacciones activas.
- **Impacto:** Funcional

### 2026-12-07 — Stop y Force Kill del monitor de drenados
- **Archivos:** `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `backend/app/presentation/api/v1/endpoints.py`
- **Cambio:** El monitor consulta el avance con peticiones breves y conserva la solicitud de detención. Force Kill verifica la sesión SQL del drenado antes de terminarla.
- **Impacto:** Funcional

### 2026-12-07 — Compatibilidad y selector indexado desplegados en BMW
- **Archivos:** `backend/sql/nextrace_bmw_drain_monitor_compat.sql`, `backend/sql/nextrace_indexed_drain_batch.sql`
- **Cambio:** BMW acepta los parámetros del Monitor y conserva las llamadas posicionales anteriores. El drenado por operación sin fechas usa el índice del buffer. Ambas migraciones se aplicaron entre ejecuciones del job y se verificaron con `@TOP = 0`.
- **Impacto:** Funcional

### 2026-12-07 — Selector indexado desplegado en CD6 y GM
- **Archivos:** `backend/sql/nextrace_indexed_drain_batch.sql`
- **Cambio:** La búsqueda por operación sin fechas usa el índice del buffer en CD6 y GM. Se aplicó primero en CD6 y luego en GM tras la pausa por lote. Ambas versiones se verificaron con `@TOP = 0`.
- **Impacto:** Funcional

### 2026-12-06 — Genealogía histórica de la OP 1915 en CD6
- **Archivos:** `backend/sql/nextrace_cd6_op1915_genealogy.sql`, `backend/sql/nextrace_cd6_gen_traceability_index.sql`
- **Cambio:** El parser conserva el valor de Housing Barcode y reutiliza el vínculo activo LDSCH–MOTSN cuando es único y corresponde al serial registrado. El índice de Traceability_ID acelera la validación de la llave foránea en la limpieza.
- **Impacto:** Funcional

### 2026-12-06 — Reanudación de drenados al cerrar el stream
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `backend/tests/test_process_reconnect.py`
- **Cambio:** La respuesta espera el cierre del lote antes de anunciar la pausa. Desconectar el stream conserva la tarea de cierre. Al reanudar en el mismo backend, distingue las conexiones inactivas del pool de las sesiones con consultas o transacciones.
- **Impacto:** Funcional

### 2026-12-05 — Pausa y reanudación en Process Monitor
- **Archivos:** `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/viewmodels/useTaskTray.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/app/presentation/api/v1/endpoints.py`, `backend/app/presentation/api/v1/trace_audit_router.py`
- **Cambio:** Agrega «Pause» y «Resume» a drenados, clasificación, análisis y Structure Timeline. El drenado guarda su avance al terminar el lote. Los análisis retoman el mismo proceso entre consultas o lotes.
- **Impacto:** Funcional / Visual

### 2026-12-05 — Clasificación por sesión en Fix Error Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useWizardSessions.ts`, `frontend/src/App.tsx`
- **Cambio:** Conserva las variantes por base y operación al reparar, volver a la lista o reabrir un grupo. «Done» vuelve a la lista de errores y «Fix now» recupera la sesión abierta de la OP. Al cerrar el Wizard termina la sesión de clasificación.
- **Impacto:** Funcional

### 2026-12-05 — Reproceso sin mediciones para OP 1920
- **Archivos:** `backend/app/core/empty_measurement_repair.py`, `backend/app/core/variant_parse_worker.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El Fix Error Wizard separa las cuatro variantes aprobadas del grupo 151 con valor vacío. Valida el alcance y pide confirmación SQL para limpiar `DATA`, ajustar `Counter` y encolar el reproceso.
- **Impacto:** Funcional / Visual

### 2026-12-04 — Guía visual interactiva de NexTrace
- **Archivos:** `NHC_DESIGN_SYSTEM.html`
- **Cambio:** Documenta la interfaz vigente con medidas, variantes de tema, ejemplos interactivos y tokens CSS para replicarla en otra app.
- **Impacto:** Visual

### 2026-12-04 — Fix: build de `backend/Dockerfile` roto (`apt-key` removido en Debian trixie)
- **Archivos:** `backend/Dockerfile`, `deploy/export-package.ps1`
- **Cambio:** `python:3.11-slim` ahora resuelve a Debian 13 (trixie), que eliminó el binario `apt-key` — el paso que importaba la key de Microsoft para el repo de `msodbcsql17` fallaba con `apt-key: not found` (exit 127). Reemplazado por el método moderno: `gpg --dearmor` a un keyring en `/usr/share/keyrings/` + `signed-by=` en el `.list` del repo (vía `sed`), compatible con cualquier versión de Debian. De paso, `export-package.ps1` ahora revisa `$LASTEXITCODE` tras `docker compose build` y `docker save` y aborta si alguno falla — antes seguía de largo y generaba un zip de deploy "exitoso" con la imagen del backend rota adentro.
- **Impacto:** Funcional

### 2026-12-04 — Fix: volumen Docker tapaba el código en redeploys
- **Archivos:** `backend/app/core/config.py`, `backend/app/data/database.py`, `backend/app/data/repositories/sql_repositories.py`, `backend/app/presentation/api/v1/endpoints.py`, `backend/app/presentation/api/v1/users_router.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/app/usecases/index_health_usecases.py`, `backend/app/usecases/mapping_agent_usecases.py`, `backend/.dockerignore`, `docker-compose.yml`, `deploy/docker-compose.client.yml`, `deploy/.env.example`
- **Cambio:** `docker-compose.yml` montaba un volumen nombrado sobre TODO `/app` (código + cache JSON juntos) — un rebuild de imagen con código nuevo seguía sirviendo el código viejo persistido en el volumen. Nuevo `DATA_DIR` (`backend/app/core/config.py`, env `NHC_DATA_DIR`, default = carpeta `backend/` si no está seteada → sin cambio de comportamiento local) centraliza dónde viven `db_config.json`, `db_relations.json`, `users.json`, `mapping_scan_targets.json`, `drain_state.db` y todos los `*_cache_*.json` dinámicos (antes relativos al cwd del proceso). El volumen ahora monta solo `/app/data` (`NHC_DATA_DIR=/app/data` en ambos compose), dejando el código servido por la imagen. `.dockerignore` ampliado para no hornear datos locales (`*.db`, `db_relations.json`, `users.json`, etc.) dentro de la imagen.
- **Impacto:** Funcional / Arquitectónico

### 2026-12-04 — Avance de clasificación en Fix Error Wizard
- **Archivos:** `backend/app/core/variant_parse_worker.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** El 100% confirma el resultado completo. El análisis abre con la variante clasificada y el conteo de validación continúa en segundo plano con tiempo límite y reintento.
- **Impacto:** Funcional / Visual

### 2026-12-04 — Retry en procesos fallidos
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`
- **Cambio:** Botón «Retry» junto al error de cada proceso. Los drenados fallidos o detenidos con pendientes conservan su alcance y avance al reintentar.
- **Impacto:** Funcional / Visual

### 2026-12-04 — Reconexión en Process Monitor
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** Dos reintentos ante cortes de conexión y botón manual para drenado, clasificación y análisis. El drenado recupera su alcance y comprueba los pendientes antes de continuar.
- **Impacto:** Funcional / Visual

### 2026-12-04 — Actualización del parser de NexTrace_GM
- **Archivos:** `backend/sql/nextrace_gm_parser_upgrade.sql`
- **Cambio:** Parametriza el INSERT a `_TRACEABILITY` para las OP 1100 y 1105. Actualiza `NexTrace_summary` por lote con índice único por estación y omite la referencia cruzada de GUID nulo.
- **Impacto:** Funcional / Arquitectónico

### 2026-12-03 — Avance de transferencia en Mapping Audit
- **Archivos:** `backend/app/data/database.py`, `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/domain/recordPull.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** La columna «Transfer progress» sustituye a «Oldest». Calcula el avance por estación y grupo con el total elegible y los pendientes de la fuente. Muestra 100% con cero pendientes.
- **Impacto:** Funcional / Visual

### 2026-12-03 — Pendientes de Record Pull en Mapping Audit
- **Archivos:** `backend/app/data/database.py`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useRecordPullPendingByStation.ts`, `frontend/src/domain/usecases/index.ts`
- **Cambio:** Columna «Pending in source» junto a «No errors». Captura el conteo del grupo al crear su job de Record Pull, guarda la lectura en el navegador y actualiza los conteos solo con el botón manual.
- **Impacto:** Funcional / Visual

### 2026-12-03 — Edición de Record Pull individual desde Mapping Audit
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/IndividualRecordPullJobEditModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullJobEditor.ts`, `frontend/src/domain/usecases/index.ts`
- **Cambio:** El botón azul abre la edición del tamaño del lote y del estado del job de SQL Agent para la estación seleccionada.
- **Impacto:** Funcional / Visual

### 2026-12-03 — Structure Timeline conserva el escaneo al regresar del mapeo
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useStructureSegments.ts`, `frontend/src/presentation/components/DrainChoiceModal.tsx`, `frontend/src/data/datasources/api.ts`
- **Cambio:** Mantiene montado el timeline durante el Fix Error Wizard y actualiza las columnas mapeadas al volver, usando los segmentos en memoria.
- **Impacto:** Funcional

### 2026-12-03 — Avance real de drenados fallidos
- **Archivos:** `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`
- **Cambio:** El monitor conserva el último avance confirmado de un drenado fallido y muestra su estado como `Failed`.
- **Impacto:** Visual / Funcional

### 2026-12-03 — Confirmación del drenado y notificaciones centradas
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/components/DrainChoiceModal.tsx`, `frontend/src/presentation/components/RunParseModal.tsx`, `frontend/src/presentation/components/Toast.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/viewmodels/useAppViewModel.ts`
- **Cambio:** Bloquea la confirmación repetida del drenado y avisa al recibir su estado inicial del servidor. Las notificaciones flotantes se muestran al centro con icono, título y detalle, en rojo, verde o cian según el estado.
- **Impacto:** Visual / Funcional

### 2026-12-03 — Drenado por estación y por fechas en NexTrace_GM
- **Archivos:** `backend/sql/nextrace_gm_parse_results_date_range.sql`
- **Cambio:** Aplica a NexTrace_GM los parámetros `@ReturnDetails`, `@DateFrom` y `@DateTo` del drenado. Las fechas nulas seleccionan la estación completa. Un rango incluye el inicio y excluye el fin.
- **Impacto:** Funcional

### 2026-12-03 — Indicador de Record Pull individual en Mapping Audit
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`, `frontend/src/presentation/viewmodels/useIndividualRecordPullJobs.ts`, `frontend/src/domain/recordPull.ts`, `frontend/src/domain/usecases/index.ts`, `frontend/src/domain/repositories/index.ts`, `frontend/src/data/repositories/index.ts`, `frontend/src/di.ts`
- **Cambio:** Resalta el icono cuando la estación tiene un grupo individual en la base activa con un job de SQL Agent. Actualiza el estado al crear el job.
- **Impacto:** Visual / Funcional

### 2026-12-03 — Confirmación de headers vacíos en Fix Error Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/emptyHeaderRepair.ts`
- **Cambio:** Conserva el filtro de una variante única y limita la reparación al ID analizado cuando la variante carece de filtro. La vista previa usa la misma estructura que la reparación e indica por qué se bloquea la confirmación.
- **Impacto:** Funcional

### 2026-12-03 — Subtítulo del saludo en Monitor
- **Archivos:** `frontend/src/presentation/views/DashboardView.tsx`
- **Cambio:** Amplía el saludo y muestra debajo el día, la fecha local y Ciudad Juárez, México.
- **Impacto:** Visual

### 2026-12-03 — Indicador de drenado activo en Mapping Audit
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/drainActivity.ts`, `frontend/src/App.tsx`, `frontend/tests/drainActivity.test.ts`
- **Cambio:** Las filas de Mapping Audit muestran un rayo dorado con pulso junto al StationID cuando esa OP tiene drenados corriendo en la base activa (con contador si hay varios y tooltip con los registros restantes). No cuenta los encolados ni los de otra base.
- **Impacto:** Visual

### 2026-12-03 — Alcance y paralelismo del drenado
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/presentation/components/DrainChoiceModal.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/viewmodels/drainPlan.ts`, `frontend/src/presentation/viewmodels/useStructureSegments.ts`, `frontend/src/presentation/viewmodels/structureTimelineRange.ts`, `frontend/src/presentation/viewmodels/useWizardSessions.ts`, `frontend/src/presentation/components/StructureSegmentCard.tsx`, `backend/app/presentation/api/v1/trace_audit_router.py`, `backend/tests/test_drain_parallel.py`, `frontend/tests/drainPlan.test.ts`, `frontend/tests/structureTimelineRange.test.ts`
- **Cambio:** El modal de drenado permite elegir estación completa, rango de timestamp o segmentos por cambio de estructura (como Data Structure Timeline), y lanzarlos uno tras otro o en paralelo (máx. 4 rangos por envío). El backend bloquea solo arranques inmediatos de la misma OP y base con rangos que se traslapan; una corrida encolada espera a que termine cualquier otra de esa OP y base. Sin cambios al SP. Con "By structure change" el modal muestra las mismas tarjetas del Data Structure Timeline (componente compartido `StructureSegmentCard`) con "Map these columns", "Parse this range" y multi-selección; el mapeo abre el Fix Error Wizard desde `App` (el modal se oculta) y al cerrarlo las tarjetas se actualizan con `GET /trace-audit/mapped-headers/{op}` sin reescanear el buffer. Al iniciar ("Start now", "Add to queue" o "Parse this range") la ventana sigue abierta hasta que el usuario la cierre: limpia la selección y marca las tarjetas con "Draining"/"Queued" (no se pueden volver a elegir). Pendiente: medir rec/min y errores con 2 rangos en paralelo en una OP real.
- **Impacto:** Funcional / Visual

### 2026-12-03 — Uso de CPU en Monitor
- **Archivos:** `frontend/src/presentation/views/DashboardView.tsx`, `frontend/src/presentation/views/ServerHealthView.tsx`, `frontend/src/presentation/components/KpiCard.tsx`, `frontend/src/presentation/components/ServerCpuKpi.tsx`, `frontend/src/presentation/components/CpuChart.tsx`
- **Cambio:** Reemplaza la tarjeta X-Trace Up to Date por el porcentaje de CPU del servidor y una gráfica compacta con el historial de Rendimiento.
- **Impacto:** Funcional

### 2026-12-03 — Monitor con selección de procesos
- **Archivos:** `frontend/src/presentation/components/ProcessMonitor.tsx`
- **Cambio:** Muestra una lista de procesos y un panel de detalle amplio para el proceso seleccionado, incluso si solo hay uno.
- **Impacto:** Visual

### 2026-12-03 — Recuperación de drenados interrumpidos
- **Archivos:** `backend/app/data/drain_state_store.py`, `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/App.tsx`, `backend/tests/test_drain_recovery.py`, `backend/tests/test_process_reconnect.py`
- **Cambio:** Guarda el avance localmente y permite reanudar drenados interrumpidos tras verificar que la sesión SQL anterior terminó.
- **Impacto:** Funcional

### 2026-12-03 — Inicio estable durante drenados
- **Archivos:** `start_services.bat`
- **Cambio:** Desactiva la recarga automática del backend para evitar reinicios al modificar código durante drenados.
- **Impacto:** Funcional

### 2026-12-03 — Clasificación precisa de errores
- **Archivos:** `backend/app/core/variant_parse_worker.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/tests/test_variant_classification.py`
- **Cambio:** Agrupa por estructura completa, distingue mapping vacío y reclasifica DATA actualizado; bloquea variantes sin filtro seguro.
- **Impacto:** Funcional

### 2026-12-03 — Indicador de ensamble durante el mapeo
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`
- **Cambio:** Mantiene visible el indicador de estaciones de ensamble en Analyze y Fix, incluso al desplazar el mapeo.
- **Impacto:** Visual

### 2026-12-03 — Reparación de headers vacíos en Fix Error Wizard
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/emptyHeaderRepair.ts`, `frontend/tests/emptyHeaderRepair.test.ts`
- **Cambio:** Recupera muestras en la base seleccionada y permite reparar headers vacíos por posición conservando valores y validando la estructura.
- **Impacto:** Funcional

### 2026-12-02 — Rangos precisos en Data Structure Timeline
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/presentation/viewmodels/structureTimelineRange.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/domain/entities/index.ts`, `backend/tests/test_drain_range.py`, `frontend/tests/structureTimelineRange.test.ts`
- **Cambio:** Permite drenar estructuras por intervalos de milisegundos y limita los indicadores al intervalo seleccionado.
- **Impacto:** Funcional

### 2026-12-02 — Indicador de ensamble en Fix Error Wizard
- **Archivos:** `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/viewmodels/useAssemblyStations.ts`
- **Cambio:** Muestra en Analyze las estaciones cuyo grupo está configurado como operación de ensamble.
- **Impacto:** Visual

### 2026-12-02 — Monitor de procesos compacto
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/components/TaskTray.tsx`, `frontend/src/presentation/components/DrainProgressModal.tsx`, `frontend/src/presentation/viewmodels/useDrainManager.ts`
- **Cambio:** Centraliza los procesos y controles en tarjetas individuales sobre fondo oscuro, con indicadores de trazabilidad y errores diferenciados por color.
- **Impacto:** Visual / Funcional

### 2026-12-02 — Cola de drenados
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `frontend/src/App.tsx`, `frontend/src/data/datasources/api.ts`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/viewmodels/useTaskTray.ts`, `frontend/src/presentation/components/DrainChoiceModal.tsx`, `frontend/src/presentation/components/DrainProgressModal.tsx`, `frontend/src/presentation/components/ProcessMonitor.tsx`, `frontend/src/presentation/components/RunParseModal.tsx`, `frontend/src/presentation/components/TaskTray.tsx`, `backend/tests/test_process_reconnect.py`
- **Cambio:** Permite encolar drenados, iniciarlos cuando se libera capacidad y cancelarlos desde el monitor.
- **Impacto:** Funcional

### 2026-12-02 — Reconexión de procesos en curso
- **Archivos:** `backend/app/presentation/api/v1/endpoints.py`, `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/data/datasources/api.ts`, `frontend/src/presentation/viewmodels/useDrainManager.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `frontend/src/presentation/components/DrainProgressModal.tsx`, `frontend/src/domain/entities/index.ts`, `backend/tests/test_process_reconnect.py`
- **Cambio:** Reintenta fallas de conexión dos veces y recupera drenados, clasificación y análisis mediante identificadores de ejecución.
- **Impacto:** Funcional

### 2026-12-02 — Monitor de procesos en paralelo
- **Archivos:** `frontend/src/App.tsx`, `frontend/src/presentation/components/ProcessMonitor.tsx`
- **Cambio:** Reúne procesos de drenado, clasificación y análisis en una ventana con progreso e indicadores en vivo.
- **Impacto:** Visual / Funcional

### 2026-12-02 — Segmentación de estructuras por cambios de columnas
- **Archivos:** `backend/app/presentation/api/v1/trace_audit_router.py`, `frontend/src/domain/entities/index.ts`, `frontend/src/presentation/views/TraceAuditView.tsx`, `backend/tests/test_structure_timeline.py`
- **Cambio:** Detecta cambios consecutivos de cabeceras y limita el parseo cuando los segmentos comparten fecha.
- **Impacto:** Funcional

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

### 2026-12-02 — Carga de máquinas mapeadas en Report
- **Archivos:** `frontend/src/presentation/views/TraceInputAnalizer.tsx`, `frontend/src/presentation/viewmodels/useReportMapping.ts`
- **Cambio:** Una carga por base de datos. Cada línea muestra su conteo al recibirlo y la tarjeta indica carga o error cuando corresponde.
- **Impacto:** Visual / Funcional
