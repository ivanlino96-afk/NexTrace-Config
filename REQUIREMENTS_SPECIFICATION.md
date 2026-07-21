# NexTrace Configurator
## Software Requirements Specification (SRS)
### Versión 1.0 | Julio 2026

---

> **Clasificación del Documento:** Uso Interno — Ingeniería de Manufactura y Sistemas  
> **Sistema:** NexTrace Hierarchy Configurator  
> **Arquitectura:** Client-Server Web Application (React + FastAPI + SQL Server)  
> **Autor:** Generado con asistencia de IA a partir del código fuente activo

---

## Tabla de Contenidos

1. [Introducción](#1-introducción)
2. [User Requirements Specification (URS)](#2-user-requirements-specification-urs)
3. [System Requirements Specification (SyRS)](#3-system-requirements-specification-syrs)
4. [Software Requirements Specification (SRS)](#4-software-requirements-specification-srs)
5. [Arquitectura del Sistema](#5-arquitectura-del-sistema)
6. [Descripción Detallada de Módulos](#6-descripción-detallada-de-módulos)
7. [Restricciones y Consideraciones de Seguridad](#7-restricciones-y-consideraciones-de-seguridad)
8. [Glosario](#8-glosario)

---

## 1. Introducción

### 1.1 Propósito

Este documento establece los requerimientos completos del sistema **NexTrace Hierarchy Configurator**, una aplicación web de escritorio diseñada para la gestión, configuración y auditoría de jerarquías de estaciones de manufactura dentro de la plataforma de trazabilidad **NexTrace**.

El documento sigue una estructura tripartita:
- **URS** — Requerimientos desde la perspectiva del usuario final.
- **SyRS** — Requerimientos del sistema desde la perspectiva de integración y plataforma.
- **SRS** — Requerimientos específicos de software a nivel técnico de implementación.

### 1.2 Alcance

El sistema cubre los siguientes procesos de negocio:

| Proceso | Descripción |
|---|---|
| Configuración de jerarquía NexTrace | Alta y consulta de celdas, ensambles, grupos y operaciones |
| Auditoría de estaciones | Comparación de estaciones configuradas vs. trazabilidad activa en planta |
| Análisis de trace inputs | Procesamiento de archivos Excel para validar configuraciones de estación |
| Configuración de base de datos | Conexión y gestión de la instancia SQL Server objetivo |
| Mapeo de bases de datos | Relación entre bases de datos NexTrace y bases de datos de trazabilidad global |

### 1.3 Definición del Producto

**NexTrace Configurator** es una aplicación web interna que permite a equipos de Ingeniería de Manufactura (ME) y Controls administrar la jerarquía de producción dentro del sistema NexTrace. Actúa como interfaz de configuración centralizada, con capacidad de auditoría cruzada entre la configuración NexTrace y los datos de trazabilidad de producción en SQL Server.

### 1.4 Usuarios Objetivo

| Perfil | Rol dentro del sistema |
|---|---|
| Ingeniero de Manufactura (ME) | Consulta, análisis de trace inputs, lectura de jerarquía |
| Administrador de Sistemas / Controls | Configuración completa, alta de registros, auditoría |

---

## 2. User Requirements Specification (URS)

> Esta sección describe lo que el sistema **debe ser capaz de hacer** desde el punto de vista del usuario, sin entrar en detalles de implementación técnica.

### URS-001 — Gestión de Jerarquía de Producción

| ID | Requerimiento de Usuario |
|---|---|
| URS-001.1 | El usuario debe poder consultar la lista completa de Celdas (líneas) de producción registradas en el sistema. |
| URS-001.2 | El usuario con rol Administrador debe poder crear nuevas Celdas de producción identificadas por un nombre único. |
| URS-001.3 | El usuario debe poder consultar y crear Ensambles (AssemblyDef), que representan el tipo de componente o producto que se fabrica. |
| URS-001.4 | El usuario debe poder consultar y crear Grupos de Operación (LineGroup), asociados a una Celda y a un Ensamble, con número de operación configurable. |
| URS-001.5 | El usuario debe poder consultar y crear Operaciones de Línea (LineOperation), que representan estaciones físicas de trabajo (identificadas por StationID en formato `SDXXXXXXX`). |
| URS-001.6 | El sistema debe guiar al usuario mediante un asistente (Wizard) paso a paso para la creación de entidades, minimizando errores de configuración. |

### URS-002 — Auditoría de Estaciones

| ID | Requerimiento de Usuario |
|---|---|
| URS-002.1 | El usuario debe poder visualizar un panel de auditoría que compare las estaciones configuradas en NexTrace contra las estaciones activas en la base de datos de trazabilidad de planta. |
| URS-002.2 | El usuario debe poder identificar de forma inmediata qué estaciones están presentes en la base de datos de trazabilidad pero no han sido configuradas en NexTrace (estaciones faltantes). |
| URS-002.3 | El usuario debe poder ver el porcentaje de cobertura de configuración por cada línea de producción auditada. |
| URS-002.4 | El usuario debe poder buscar y filtrar estaciones faltantes dentro del panel de detalle de auditoría. |
| URS-002.5 | El usuario debe poder omitir (excluir de forma permanente) estaciones que no requieren configuración, especificando una razón de omisión documentada. |
| URS-002.6 | El usuario debe poder exportar la lista de estaciones faltantes a un archivo CSV para su procesamiento externo. |
| URS-002.7 | El sistema debe excluir automáticamente del reporte de auditoría aquellas estaciones cuyo nombre contenga términos asociados a ambientes no productivos (ej. RECOVERY, PRUEBAS, CALIDAD, TEST, ANÁLISIS, LANZAMIENTO). |
| URS-002.8 | El usuario debe poder re-ejecutar la auditoría de forma manual para forzar una nueva consulta a la base de datos, ignorando el caché. |

### URS-003 — Análisis de Trace Inputs

| ID | Requerimiento de Usuario |
|---|---|
| URS-003.1 | El usuario debe poder cargar un archivo Excel que contenga la configuración esperada de estaciones (Trace Input Specification). |
| URS-003.2 | El sistema debe procesar el archivo cargado y presentar una vista estructurada con todas las operaciones de línea, sus parámetros y su estado de configuración actual en NexTrace. |
| URS-003.3 | El usuario debe poder identificar discrepancias entre lo especificado en el archivo Excel y lo configurado en la base de datos NexTrace. |
| URS-003.4 | El usuario debe poder seleccionar operaciones individuales o en lote y ejecutar su configuración en NexTrace directamente desde la interfaz. |
| URS-003.5 | El sistema debe soportar tanto la revisión de estaciones ya existentes como la creación de nuevas desde el análisis del archivo. |

### URS-004 — Configuración de Conexión a Base de Datos

| ID | Requerimiento de Usuario |
|---|---|
| URS-004.1 | El usuario Administrador debe poder configurar los parámetros de conexión al SQL Server (host, puerto, base de datos, usuario, contraseña, driver ODBC). |
| URS-004.2 | El usuario debe poder probar la conectividad al servidor antes de guardar la configuración. |
| URS-004.3 | El usuario debe poder descubrir automáticamente las bases de datos disponibles en el servidor configurado. |
| URS-004.4 | El usuario debe poder definir el mapeo entre bases de datos NexTrace y bases de datos de trazabilidad global para habilitarlas en la auditoría. |
| URS-004.5 | El usuario debe poder eliminar mapeos de bases de datos existentes. |

### URS-005 — Dashboard y Métricas

| ID | Requerimiento de Usuario |
|---|---|
| URS-005.1 | El usuario debe poder ver un resumen ejecutivo de la cantidad total de Celdas, Grupos y Operaciones configuradas en NexTrace. |
| URS-005.2 | El sistema debe mostrar el estado de la conexión a la base de datos en todo momento. |
| URS-005.3 | El sistema debe mostrar información sobre el rol activo del usuario. |

---

## 3. System Requirements Specification (SyRS)

> Esta sección define los requerimientos del sistema desde el punto de vista de plataforma, infraestructura e integración.

### SyRS-001 — Plataforma e Infraestructura

| ID | Requerimiento de Sistema |
|---|---|
| SyRS-001.1 | El sistema debe ejecutarse como una aplicación web accesible localmente mediante navegador, levantada a través de un servidor de desarrollo Vite (puerto 3000) y un servidor FastAPI (puerto 8000). |
| SyRS-001.2 | El sistema debe soportar Windows como sistema operativo base de despliegue. |
| SyRS-001.3 | El sistema debe contar con un archivo de inicio (`start_services.bat`) que levante automáticamente el backend y el frontend en ventanas de terminal separadas. |
| SyRS-001.4 | El sistema debe poder ejecutarse en **modo simulación** (SQLite local) cuando no haya conexión a SQL Server disponible, preservando la funcionalidad de UI. |

### SyRS-002 — Integración con SQL Server

| ID | Requerimiento de Sistema |
|---|---|
| SyRS-002.1 | El sistema debe conectarse al servidor SQL Server mediante ODBC usando la librería SQLAlchemy con el dialect `mssql+pyodbc`. |
| SyRS-002.2 | La base de datos NexTrace principal (`NexTrace_CD6`) debe contener las tablas: `TA_LINE_CELL`, `TA_ASSEMBLY_DEF`, `TA_LINE_GROUP`, `TA_LINE_OPERATION`, y `StationBlacklist`. |
| SyRS-002.3 | Las bases de datos de trazabilidad global deben contener la tabla `_status_backup` con las columnas `StationID`, `StationName`, y `status`. |
| SyRS-002.4 | Todas las consultas a SQL Server deben incluir la cláusula `WITH (NOLOCK)` para evitar bloqueos en tablas de producción. |
| SyRS-002.5 | El sistema debe soportar auto-descubrimiento de tablas cuando `_status_backup` no esté disponible, buscando tablas alternativas con la columna `StationID`. |
| SyRS-002.6 | El sistema debe soportar un modo de tolerancia a fallos con múltiples niveles de fallback en las consultas de auditoría. |

### SyRS-003 — Caché y Rendimiento

| ID | Requerimiento de Sistema |
|---|---|
| SyRS-003.1 | Los resultados de auditoría deben ser almacenados en caché local (archivos JSON) para evitar consultas repetidas a SQL Server. |
| SyRS-003.2 | El archivo de caché debe ser único por par de bases de datos comparadas (`audit_cache_{nextrace_db}_{global_db}.json`). |
| SyRS-003.3 | El caché debe poder ser invalidado de forma explícita por el usuario mediante el botón "Re-Run Audit". |
| SyRS-003.4 | La lista de omisiones (blacklist) debe ser consultada en vivo en cada petición de auditoría, sin usar caché. |

### SyRS-004 — Seguridad y Roles

| ID | Requerimiento de Sistema |
|---|---|
| SyRS-004.1 | El sistema debe soportar dos roles de usuario: `admin` y `engineer`. |
| SyRS-004.2 | Las operaciones de eliminación (`DELETE`) deben estar deshabilitadas a nivel de API; el endpoint retornará siempre HTTP 403. |
| SyRS-004.3 | Las credenciales de base de datos deben ser almacenadas en un archivo local `db_config.json` y nunca expuestas en logs o en la interfaz de usuario (contraseñas enmascaradas). |
| SyRS-004.4 | El campo de contraseña debe ser codificado con URL encoding antes de ser incluido en la cadena de conexión SQLAlchemy. |

---

## 4. Software Requirements Specification (SRS)

> Esta sección define los requerimientos técnicos específicos del software, su arquitectura, módulos, interfaces y comportamiento esperado.

### 4.1 Arquitectura General

El sistema implementa una arquitectura **Clean Architecture / Layered Architecture** tanto en frontend como en backend:

```
┌──────────────────────────────────────────────┐
│               FRONTEND (React + Vite)        │
│  Presentation → ViewModels → Domain → Data   │
├──────────────────────────────────────────────┤
│               API REST (HTTP/JSON)           │
│              FastAPI · Port 8000             │
├──────────────────────────────────────────────┤
│               BACKEND (Python)               │
│  Presentation → UseCases → Domain → Data     │
├──────────────────────────────────────────────┤
│           SQL Server (Production)            │
│         / SQLite (Simulation Mode)           │
└──────────────────────────────────────────────┘
```

### 4.2 Backend — Requerimientos Técnicos

#### SRS-BE-001 — API REST

| ID | Requerimiento |
|---|---|
| SRS-BE-001.1 | El backend debe exponer una API REST bajo el prefijo `/api/v1/`. |
| SRS-BE-001.2 | Todos los endpoints deben retornar respuestas en formato JSON. |
| SRS-BE-001.3 | Los errores de integridad referencial (FK, UNIQUE) deben ser mapeados a códigos HTTP semánticos (409, 422). |
| SRS-BE-001.4 | Los errores de conexión deben retornar HTTP 503 con mensaje descriptivo. |

#### SRS-BE-002 — Endpoints Requeridos

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/api/v1/cells` | Obtener todas las celdas |
| POST | `/api/v1/cells` | Crear una nueva celda |
| GET | `/api/v1/assemblies` | Obtener todos los ensambles |
| POST | `/api/v1/assemblies` | Crear un nuevo ensamble |
| GET | `/api/v1/groups` | Obtener todos los grupos de operación |
| POST | `/api/v1/groups` | Crear un nuevo grupo de operación |
| GET | `/api/v1/operations` | Obtener todas las operaciones de línea |
| POST | `/api/v1/operations` | Crear una nueva operación de línea |
| DELETE | `/api/v1/operations/{id}` | Bloqueado — retorna HTTP 403 |
| GET | `/api/v1/config` | Obtener configuración de BD activa |
| POST | `/api/v1/config` | Guardar nueva configuración de BD |
| POST | `/api/v1/config/test` | Probar conectividad al servidor |
| POST | `/api/v1/config/discover-databases` | Descubrir bases de datos disponibles |
| GET | `/api/v1/config/relations` | Obtener mapeos de BD |
| POST | `/api/v1/config/relations` | Guardar mapeos de BD |
| GET | `/api/v1/audit/compare` | Ejecutar/obtener comparación de auditoría |
| POST | `/api/v1/audit/blacklist` | Agregar estaciones a la lista de omisión |
| GET | `/api/v1/dashboard/metrics` | Obtener métricas del dashboard |

#### SRS-BE-003 — Motor de Auditoría

| ID | Requerimiento |
|---|---|
| SRS-BE-003.1 | El motor de auditoría debe comparar `TA_LINE_OPERATION.StationID` contra `_status_backup.StationID` donde `status = '9999'`. |
| SRS-BE-003.2 | Solo se deben considerar estaciones cuyo `StationID` inicie con `SD` y tenga exactamente 11 caracteres. |
| SRS-BE-003.3 | El resultado de auditoría debe incluir: `nextrace_stations_count`, `global_stations_count`, `missing_in_nextrace` (lista de IDs), `missing_stations_details` (lista de objetos `{id, name}`), `percent`, y `blacklist_count`. |
| SRS-BE-003.4 | El porcentaje de cobertura se calcula como: `((configured + blacklisted_matching) * 100) / global_total`, con un máximo de 100%. |
| SRS-BE-003.5 | El sistema debe mantener un mapa `global_stations_names: {StationID: StationName}` para enriquecer los resultados de estaciones faltantes. |

#### SRS-BE-004 — Filtrado de Estaciones No Productivas

| ID | Requerimiento |
|---|---|
| SRS-BE-004.1 | Deben ser excluidas automáticamente del análisis de auditoría las estaciones cuyo `StationName` contenga (de forma insensible a mayúsculas/minúsculas) alguno de los siguientes términos: `RECOVERY`, `RECUPERACION`, `PRUEBA`, `PRUEBAS`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`, `ANÁLISIS`. |
| SRS-BE-004.2 | El filtrado se aplica convirtiendo el `StationName` a mayúsculas y verificando si alguna palabra clave está contenida en él. |
| SRS-BE-004.3 | Este filtro debe aplicarse en todos los paths de consulta (tabla principal, tabla descubierta, fallback `Tbl_Trazabilidad`, y modo simulación). |

### 4.3 Frontend — Requerimientos Técnicos

#### SRS-FE-001 — Arquitectura Frontend

| ID | Requerimiento |
|---|---|
| SRS-FE-001.1 | El frontend debe implementarse con React 18+ y TypeScript. |
| SRS-FE-001.2 | La capa de datos debe estar centralizada en `ApiService` y comunicarse con el backend vía HTTP. |
| SRS-FE-001.3 | Los tipos de dominio deben estar definidos como interfaces TypeScript en `src/domain/entities/index.ts`. |
| SRS-FE-001.4 | El estado global de la conexión de base de datos debe estar disponible a través de un contexto React (`DatabaseContext`). |
| SRS-FE-001.5 | Cada vista principal debe estar implementada como un componente React independiente en `src/presentation/views/`. |

#### SRS-FE-002 — Módulo Dashboard (DashboardView)

| ID | Requerimiento |
|---|---|
| SRS-FE-002.1 | Debe mostrar tarjetas con las métricas: Total de Celdas, Total de Grupos, Total de Operaciones. |
| SRS-FE-002.2 | Debe mostrar el estado actual de la conexión a la base de datos y el nombre de la BD activa. |
| SRS-FE-002.3 | Debe permitir navegar al Wizard de configuración y a otras vistas principales. |

#### SRS-FE-003 — Módulo Wizard (WizardView)

| ID | Requerimiento |
|---|---|
| SRS-FE-003.1 | Debe implementar un flujo de 4 pasos para la creación de entidades: Celda → Ensamble + Grupo → Estación. |
| SRS-FE-003.2 | En cada paso, el usuario debe poder seleccionar una entidad existente o crear una nueva. |
| SRS-FE-003.3 | Los campos de creación deben incluir validaciones en tiempo real (ej. formato `SD*`, longitud 11, `OP % 5 = 0`). |
| SRS-FE-003.4 | El Wizard debe mostrar confirmación de éxito y resumen al finalizar. |

#### SRS-FE-004 — Módulo de Auditoría (AuditView)

| ID | Requerimiento |
|---|---|
| SRS-FE-004.1 | Debe mostrar indicadores globales: Total de Líneas auditadas, Total Configuradas, Total Faltantes, Porcentaje Global. |
| SRS-FE-004.2 | Los indicadores deben tener un ancho fijo (`w-[230px]`) y alinearse a la izquierda, sin expandirse a todo el ancho de pantalla. |
| SRS-FE-004.3 | Debe mostrar una tarjeta por cada base de datos de trazabilidad mapeada, con su estado de auditoría, porcentaje y conteos. |
| SRS-FE-004.4 | Las tarjetas deben tener un ancho fijo (`w-[310px]`), estar alineadas a la izquierda y con espaciado compacto entre ellas. |
| SRS-FE-004.5 | Al hacer clic en una tarjeta, debe abrirse un panel de detalle con la lista completa de estaciones faltantes para esa base de datos. |
| SRS-FE-004.6 | El panel de detalle debe mostrar el `StationID` y el `StationName` de cada estación faltante. |
| SRS-FE-004.7 | El panel de detalle debe incluir una barra de búsqueda que filtre por `StationID` o `StationName`. |
| SRS-FE-004.8 | El usuario debe poder seleccionar estaciones individualmente o con "Seleccionar Todo". |
| SRS-FE-004.9 | El usuario debe poder omitir las estaciones seleccionadas, ingresando una razón documentada. |
| SRS-FE-004.10 | El sistema debe proveer un botón "Export CSV" (fondo negro, texto en una sola línea) que genere un archivo con el formato: `'StationID',` (con comilla simple y coma al final de cada fila). |
| SRS-FE-004.11 | El botón "Re-Run Audit" debe forzar una nueva consulta al SQL Server invalidando el caché. |

#### SRS-FE-005 — Módulo Análisis de Trace Inputs (TraceInputAnalizer)

| ID | Requerimiento |
|---|---|
| SRS-FE-005.1 | El módulo debe aceptar archivos `.xlsx` / `.xls` como entrada. |
| SRS-FE-005.2 | El módulo debe extraer y mostrar la información de configuración de estaciones organizada por grupos de operación. |
| SRS-FE-005.3 | Cada grupo de operación debe poder tener una descripción personalizada editable. |
| SRS-FE-005.4 | Las operaciones deben mostrarse con el prefijo `OP[N°]:` según el número de operación mapeado en el Excel. |
| SRS-FE-005.5 | El usuario debe poder seleccionar operaciones mediante checkboxes y ejecutar la configuración de las seleccionadas. |
| SRS-FE-005.6 | Al importar un nuevo archivo o limpiar la selección, los checkboxes de estaciones seleccionadas deben resetearse. |
| SRS-FE-005.7 | El módulo debe detectar y marcar discrepancias en variables críticas como "Send Results Information". |

#### SRS-FE-006 — Módulo de Configuración (SettingsView)

| ID | Requerimiento |
|---|---|
| SRS-FE-006.1 | Debe mostrar y permitir editar los parámetros de conexión al SQL Server. |
| SRS-FE-006.2 | Debe incluir un botón de "Test Connection" que valide la conectividad antes de guardar. |
| SRS-FE-006.3 | Debe incluir un botón "Discover Databases" que liste las BDs disponibles en el servidor. |
| SRS-FE-006.4 | Debe permitir agregar mapeos entre bases de datos de trazabilidad global y la base de datos NexTrace (`NexTrace_CD6`). |
| SRS-FE-006.5 | Debe permitir eliminar mapeos existentes con un botón de eliminación por fila. |
| SRS-FE-006.6 | El campo "NexTrace Database" debe estar bloqueado en modo lectura para el valor `NexTrace_CD6`. |
| SRS-FE-006.7 | Debe incluir un selector de tema (Light / Dark Mode). |

---

## 5. Arquitectura del Sistema

### 5.1 Diagrama de Capas

```
┌───────────────────────────────────────────────────────┐
│                    USUARIO FINAL                      │
│              Navegador Web (localhost:3000)           │
└────────────────────┬──────────────────────────────────┘
                     │ HTTP
┌────────────────────▼──────────────────────────────────┐
│                 FRONTEND (React/TS)                   │
│  ┌─────────┐  ┌──────────┐  ┌───────────┐            │
│  │Dashboard│  │  Wizard  │  │AuditView  │  ...        │
│  └────┬────┘  └─────┬────┘  └─────┬─────┘            │
│       └─────────────┼─────────────┘                  │
│               ┌─────▼──────┐                         │
│               │ ApiService  │ ← HTTP calls            │
│               └─────────────┘                         │
└────────────────────┬──────────────────────────────────┘
                     │ REST/JSON (port 8000)
┌────────────────────▼──────────────────────────────────┐
│                  BACKEND (FastAPI)                    │
│  ┌─────────┐  ┌──────────┐  ┌───────────┐            │
│  │Endpoints│  │ UseCases │  │Repositories│            │
│  └────┬────┘  └─────┬────┘  └─────┬─────┘            │
│       └─────────────┼─────────────┘                  │
│               ┌─────▼──────┐                         │
│               │DatabaseMgr │                         │
│               └─────┬──────┘                         │
└─────────────────────┼─────────────────────────────────┘
                      │
       ┌──────────────┼──────────────┐
       ▼                             ▼
SQL Server (Production)         SQLite (Simulation)
10.221.19.106:1433             simulation_*.db (local)
```

### 5.2 Estructura de Archivos Clave

```
NexTarce Configurator/
├── start_services.bat           ← Inicio rápido de servicios
├── db_config.json               ← Configuración de BD (generado en runtime)
├── db_relations.json            ← Mapeos de bases de datos de auditoría
├── audit_cache_*.json           ← Caché de auditoría por par de BDs
│
├── backend/
│   └── app/
│       ├── main.py              ← Punto de entrada FastAPI
│       ├── data/
│       │   ├── database.py      ← Motor de BD, auditoría, caché, blacklist
│       │   ├── models.py        ← Definición de tablas SQLAlchemy
│       │   └── repositories/    ← Implementaciones de acceso a datos
│       ├── domain/entities.py   ← Entidades de dominio (Python dataclasses)
│       ├── usecases/            ← Lógica de negocio
│       └── presentation/api/v1/
│           └── endpoints.py     ← Endpoints REST
│
└── frontend/
    └── src/
        ├── domain/entities/index.ts    ← Interfaces TypeScript de dominio
        ├── data/datasources/api.ts     ← Cliente HTTP (ApiService)
        └── presentation/
            ├── views/                  ← Vistas principales (React)
            ├── viewmodels/             ← Lógica de presentación
            ├── components/             ← Componentes reutilizables
            └── context/                ← Contextos React globales
```

---

## 6. Descripción Detallada de Módulos

### 6.1 Dashboard

El Dashboard es la pantalla de inicio del sistema. Presenta:

- **Métricas de configuración**: Total de Celdas, Grupos de Operación y Operaciones de Línea registradas en NexTrace, obtenidas en tiempo real mediante la API.
- **Estado de conexión**: Indicador visual del estado del servidor SQL Server (conectado / desconectado / modo simulación).
- **Información de sesión**: Rol del usuario activo (Administrador / Ingeniero).
- **Accesos directos**: Botones de navegación a todas las vistas principales del sistema.

### 6.2 Wizard de Configuración

El Wizard guía al usuario en la creación completa de la jerarquía NexTrace en 4 pasos secuenciales:

**Paso 1 — Celda (Line Cell)**  
El usuario selecciona una celda existente o crea una nueva. La celda es la unidad organizacional de más alto nivel, equivalente a una línea de producción completa.

**Paso 2 — Ensamble y Grupo**  
El usuario selecciona o crea un `AssemblyDef` (tipo de componente fabricado) y un `LineGroup` (grupo de operaciones dentro de la celda). El número de operación debe ser múltiplo de 5.

**Paso 3 — Operación (Estación)**  
El usuario registra la estación física con su `StationID` (formato `SD` + 9 caracteres), `StationName`, y parámetros de calidad (Complex FTQ, FTQ Result, FTQ UTT, Do Not Move).

**Paso 4 — Confirmación**  
El sistema muestra un resumen de la jerarquía completa creada y confirma el registro exitoso.

### 6.3 Auditoría de Estaciones

El módulo de auditoría realiza una **comparación cruzada** entre:
- Las estaciones configuradas en `TA_LINE_OPERATION` de la base de datos NexTrace.
- Las estaciones activas (`status = '9999'`) en `_status_backup` de la base de datos de trazabilidad global.

**Flujo de auditoría:**
1. El frontend solicita las relaciones de bases de datos configuradas (`db_relations.json`).
2. Por cada par `(NexTrace_DB, Global_DB)`, se solicita la comparación al backend.
3. El backend verifica si existe caché. Si no existe o si se fuerza la recarga, ejecuta las consultas SQL.
4. Se aplica el filtrado de estaciones no productivas por `StationName`.
5. Se calcula el porcentaje de cobertura y se construye la lista `missing_stations_details`.
6. El resultado se persiste en caché y se retorna al frontend.

**Panel de detalle de discrepancias:**
Al seleccionar una tarjeta de línea, se abre un panel con:
- Lista de estaciones faltantes con `StationID` y `StationName`.
- Buscador en tiempo real (filtra por ID o nombre).
- Selección individual o masiva para omisión.
- Exportación CSV en formato: `'StationID',`.
- Modal de razón de omisión con persistencia en `StationBlacklist`.

### 6.4 Análisis de Trace Inputs

Permite al equipo de Ingeniería cargar el documento **Trace Input Specification** en formato Excel y validar su contenido contra la configuración activa de NexTrace.

**Procesamiento:**
1. El archivo Excel es parseado en el frontend usando la librería SheetJS.
2. Los datos se organizan por grupos de operación con su número de operación prefijado (`OP[N]:  Nombre`).
3. Para cada estación en el Excel, se verifica si ya está configurada en NexTrace (comparando con los datos cargados de la API).
4. Las discrepancias son marcadas visualmente (estado, función, parámetros).
5. El usuario puede seleccionar operaciones pendientes y ejecutar su configuración en lote.

### 6.5 Configuración del Sistema

Permite la gestión completa de la conexión a la base de datos:

- **Parámetros de conexión**: Host, Puerto, Base de datos, Usuario, Contraseña, Driver ODBC.
- **Test de conectividad**: Valida ping al servidor sin cambiar la conexión activa.
- **Descubrimiento de bases de datos**: Ejecuta `sys.databases` en el servidor para listar opciones disponibles.
- **Mapeos de auditoría**: Gestión del archivo `db_relations.json` que define qué bases de datos de trazabilidad se comparan contra NexTrace_CD6.
- **Modo tema**: Selector Light / Dark para la interfaz.

---

## 7. Restricciones y Consideraciones de Seguridad

### 7.1 Restricciones Operativas

| Restricción | Descripción |
|---|---|
| Solo INSERT/SELECT | El sistema no permite operaciones DELETE ni UPDATE en la base de datos NexTrace. Está diseñado únicamente para lectura y alta de configuraciones. |
| StationID formato fijo | Solo se procesan estaciones con `StationID` que comience con `SD` y tenga exactamente 11 caracteres. |
| OP múltiplo de 5 | El número de operación de un grupo debe ser múltiplo de 5 (restricción de negocio NexTrace). |
| `WITH (NOLOCK)` obligatorio | Todas las consultas a SQL Server deben incluir `NOLOCK` para no bloquear transacciones de producción. |
| Caché de auditoría | Para reducir carga al servidor SQL de planta, los resultados de auditoría se cachean localmente. Se recomienda no forzar recarga durante horas de producción pico. |

### 7.2 Seguridad de Credenciales

- Las contraseñas se almacenan localmente en `db_config.json`. Este archivo **no debe ser versionado** ni compartido.
- La contraseña es URL-encoded antes de ser incluida en la cadena de conexión para prevenir inyecciones de caracteres especiales.
- La API nunca expone contraseñas en respuestas o logs.

### 7.3 Modos de Operación

| Modo | Descripción | Cuándo aplica |
|---|---|---|
| **Producción** | Conectado a SQL Server real. Datos en vivo. | Cuando `db_config.json` contiene credenciales válidas. |
| **Simulación** | Usa SQLite local con datos de prueba. UI completamente funcional. | Cuando no hay conexión a SQL Server disponible o en desarrollo. |

---

## 8. Glosario

| Término | Definición |
|---|---|
| **NexTrace** | Sistema de trazabilidad de manufactura utilizado en planta para registrar el historial de producción de cada unidad. |
| **TA_LINE_CELL** | Tabla que almacena las celdas (líneas) de producción configuradas en NexTrace. |
| **TA_ASSEMBLY_DEF** | Tabla que define los tipos de ensambles o componentes que se fabrican. |
| **TA_LINE_GROUP** | Tabla que agrupa operaciones bajo una celda y un ensamble, con un número de operación (OP). |
| **TA_LINE_OPERATION** | Tabla que almacena cada estación física (máquina) con su StationID y parámetros de calidad. |
| **_status_backup** | Tabla en la base de datos de trazabilidad global que contiene el estado de cada estación física registrada en planta. |
| **StationID** | Identificador único de una estación física. Formato: `SD` + 9 caracteres alfanuméricos (total 11). |
| **StationName** | Nombre descriptivo de la estación física, utilizado para filtrado y visualización. |
| **Status 9999** | Código de estado en `_status_backup` que identifica estaciones activas y válidas para auditoría. |
| **Blacklist** | Lista de estaciones omitidas de la auditoría de forma intencional (ej. estaciones en mantenimiento permanente). |
| **Caché de auditoría** | Archivo JSON local que almacena los resultados de la última auditoría para evitar consultas repetidas al servidor. |
| **Modo Simulación** | Modo de operación con base de datos SQLite local cuando no hay conexión SQL Server disponible. |
| **NOLOCK** | Hint de SQL Server que permite lectura de datos sin adquirir bloqueos compartidos, evitando interferir con transacciones activas de producción. |
| **Trace Input** | Documento Excel generado por Ingeniería de Manufactura que especifica la configuración esperada de las estaciones de una línea de producción. |
| **URS** | User Requirements Specification — Documento que describe qué debe hacer el sistema desde la perspectiva del usuario. |
| **SyRS** | System Requirements Specification — Documento que describe los requerimientos de plataforma e integración. |
| **SRS** | Software Requirements Specification — Documento que describe los requerimientos técnicos de software. |

---

*Documento generado el 15 de julio de 2026*  
*Sistema: NexTrace Hierarchy Configurator v1.0*  
*Para actualizaciones a este documento, re-ejecutar el análisis del código fuente activo.*
