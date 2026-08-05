# NexTrace Hierarchy Configurator — Project Instructions

Estas instrucciones aplican a todo el proyecto. Léelas antes de crear o modificar cualquier archivo.

---

## Wiki de proyecto — actualización obligatoria

Después de cada modificación importante (cambio de diseño, nueva funcionalidad, refactor significativo, cambio de arquitectura), actualizar el archivo:

```
C:\Users\nz5662\iCloudDrive\Obsidian\Boveda Ivan\wiki\projects\nextrace-configurator.md
```

**Qué registrar en la sección `## Changelog` del wiki:**
- Fecha (formato `YYYY-MM-DD`)
- Archivos modificados
- Descripción concisa del cambio (qué y por qué, no cómo)
- Impacto visual o funcional

**Qué NO registrar:** cambios triviales (typos, ajustes de px, renombres de variable), correcciones de bugs menores, cambios revertidos.

**Formato de entrada:**
```markdown
### YYYY-MM-DD — Título del cambio
- **Archivos:** `ruta/archivo.tsx`
- **Cambio:** Descripción breve
- **Impacto:** Visual / Funcional / Arquitectónico
```

---

## Modo de comunicación obligatorio

**Siempre usar Caveman Mode** en toda respuesta, desde el inicio de cada sesión. Activar con `subagent_type: caveman` en el Agent tool o con el comando `/caveman` al inicio. Este modo reduce tokens de salida ~65% manteniendo precisión técnica completa. No esperar a que el usuario lo pida.

---

## Arquitectura

El proyecto es una aplicación web de dos servicios:
- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4 — en `frontend/`
- **Backend**: Python + FastAPI + SQLAlchemy 2.0 — en `backend/`

Ambos siguen **Clean Architecture**: `Presentation → UseCases → Domain → Data`. Nunca saltar capas ni importar hacia afuera desde el dominio.

---

## Sistema de Diseño

El sistema de diseño completo está en `UI_STYLE_GUIDE.md`. Aplícalo siempre. Reglas esenciales:

### Paleta de colores

| Token | Hex | Uso |
|---|---|---|
| Midnight Navy | `#0B192C` | Header, botones secundarios, fondos de panel dark |
| Electric Blue | `#0284C7` / `#0091FF` | Acciones primarias, highlights, links |
| Slate | `#64748B` / `#94A3B8` | Texto secundario, bordes, estados deshabilitados |
| Emerald | `#34D399` | Estados activos, éxito |
| Rose | `#F87171` | Errores, peligro, delete |
| Amber | `#FBBF24` | Warnings, rol engineer |

**Prohibido** usar verde, amarillo, morado o rosa en KPI cards o métricas de dashboard.

### Botones — solo dos tipos permitidos

**Tipo A** — Creación / iniciar acción:
```tsx
className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
```

**Tipo B** — Confirmación / continuar:
```tsx
className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
```

Nunca inventar un tercer estilo de botón sin justificación explícita.

### Radios y formas

- Tarjetas y modales: `rounded-2xl` o `rounded-3xl`
- Botones de acción: `rounded-xl` (Tipo B) o `rounded-full` (Tipo A)
- Inputs y selects: `rounded-xl`
- Badges y chips: `rounded-full`

### Tipografía

- `text-[10px] font-bold uppercase tracking-widest` — labels y captions
- `text-xs font-semibold` — body de formularios
- `text-sm font-black tracking-tight` — títulos de sección
- Fuente sans: Inter. Fuente mono: JetBrains Mono (usar en IDs, código, terminales)

### Dark mode

Siempre agregar la variante `dark:` para cada clase de color o fondo. Usar las clases ya definidas en `index.css` antes de crear nuevas. El toggle de tema opera sobre `document.documentElement.classList` con la clase `dark`.

---

## Estructura de Componentes React

### Orden de secciones en cada archivo `.tsx`

```tsx
// 1. Imports externos (React, motion, lucide, etc.)
// 2. Imports internos (componentes, hooks, types, utils)
// 3. Interfaces y tipos locales del componente
// 4. Constantes y datos estáticos (fuera del componente)
// 5. Componente principal (export default)
// 6. Sub-componentes internos si son pequeños y de uso exclusivo
```

### Reglas de componentes

- Un componente por archivo. Nombre del archivo = nombre del componente (PascalCase).
- Props siempre tipadas con interface, nunca `any`.
- Usar `useRef` para callbacks que se pasan a efectos para evitar dependencias obsoletas.
- No usar `useEffect` para derivar estado — calcular con `useMemo` o directamente en render.
- Separar lógica de UI en ViewModels (`presentation/viewmodels/use*.ts`), no en las Views.

### Animaciones

- Usar `motion` de `motion/react` (Framer Motion v12). Import: `import { motion, AnimatePresence } from 'motion/react'`.
- Transiciones de entrada estándar: `initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}`.
- Springs para interacciones táctiles: `type: 'spring', stiffness: 400, damping: 22`.
- `AnimatePresence` obligatorio para cualquier elemento que se monta/desmonta condicionalmente.
- Las clases CSS de animación disponibles están en `index.css`: `animate-fade-in`, `animate-scale-in`, `animate-slide-up`, `animate-slide-left`, `animate-slide-right`, `animate-shimmer`, `animate-parsing-pulse`.
- No añadir animaciones puramente decorativas. Toda animación debe comunicar estado o feedback.

### Iconos

Usar solo `lucide-react`. Tamaños estándar: `w-3.5 h-3.5` (inline), `w-4 h-4` (botones), `w-5 h-5` (acciones), `w-6 h-6` (FAB / header).

---

## Convenciones de Archivos

### Frontend

```
presentation/components/   → Componentes reutilizables (Header, Toast, CustomDropdown, FAB, etc.)
presentation/views/        → Páginas completas (una por módulo)
presentation/viewmodels/   → Hooks de lógica de UI (use*.ts)
presentation/context/      → React Context global
data/datasources/api.ts    → ÚNICO punto de acceso HTTP. Todos los fetch van aquí.
domain/entities/index.ts   → Interfaces TypeScript. Agregar aquí cualquier tipo nuevo.
di.ts                      → Contenedor DI. Registrar aquí nuevos use cases y repos.
```

### Archivos nuevos

- No crear archivos de documentación (`.md`) salvo que se pida explícitamente.
- No crear archivos de configuración adicionales sin necesidad comprobada.
- No crear carpetas nuevas sin justificar la necesidad a nivel arquitectónico.

---

## Acceso a Datos

### Frontend → Backend

- Toda llamada HTTP se hace a través de `ApiService` en `data/datasources/api.ts`.
- La URL base es `/api/v1` (proxy de Vite a `http://localhost:8000`).
- Nunca hacer `fetch()` directamente desde un componente o ViewModel. Siempre pasar por el caso de uso → repositorio → ApiService.
- Los errores de API se extraen del campo `detail` (FastAPI) o `message` del JSON de error.

### Mutaciones (INSERT)

Toda operación de escritura en base de datos debe pasar por el modal de confirmación SQL de `App.tsx` (`setConfirmModal`). Nunca ejecutar un `POST` sin que el usuario haya revisado la query.

---

## Reglas de Negocio — No Alterar

Estas reglas están definidas en `REQUIREMENTS_SPECIFICATION.md` y no deben modificarse sin discusión explícita:

- **DELETE está bloqueado permanentemente** en la API (HTTP 403). No implementar flujos de eliminación de `TA_LINE_OPERATION` sin autorización explícita.
- Todas las queries SQL Server usan `WITH (NOLOCK)`.
- Palabras clave que excluyen estaciones de auditoría automáticamente: `RECOVERY`, `RECUPERACION`, `PRUEBA`, `PRUEBAS`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`, `ANÁLISIS`.
- Assembly names: se convierten a mayúsculas y los espacios se reemplazan con `_`.

---

## Backend (FastAPI)

### Estructura de un endpoint nuevo

```python
@router.get("/recurso")
def get_recurso(use_case: RecursoUseCase = Depends(get_recurso_use_case)):
    try:
        return use_case.get_all()
    except Exception as e:
        handle_exception(e)  # función centralizada en endpoints.py
```

### Schemas (Pydantic)

- Definir en `presentation/schemas/hierarchy_schemas.py`.
- Usar `@field_validator` para validaciones de negocio (formato de StationID, OP múltiplo de 5, etc.).
- Separar schema de request (`XCreate`) del schema de response (`XResponse`).

### Queries SQL Server

- Siempre agregar `.with_hint(tabla, 'WITH (NOLOCK)', 'mssql')` en queries de lectura.
- Nunca construir SQL con f-strings directamente en endpoints. Usar SQLAlchemy Core o los repositorios.

### Archivos de configuración runtime

- `db_config.json` — no modificar su estructura sin actualizar `DbConfigRepositoryImpl` y `DbConfig` entity.
- `db_relations.json` — modificar solo a través de los endpoints `/config/relations`.
- `audit_cache_*.json` — estos archivos son invalidades solo por acción explícita del usuario. No borrarlos en código de forma automática.

---

## Qué NO hacer

- No agregar librerías de componentes UI externas (no MUI, no Ant Design, no Shadcn). Todo es Tailwind custom.
- No agregar librerías de charts externas. Los donut rings y métricas usan SVG inline.
- No usar `any` en TypeScript.
- No duplicar estado que ya existe en `DatabaseContext` sin justificación.
- No crear lógica de negocio en componentes. Pertenece a ViewModels o UseCases.
- No agregar comentarios que expliquen qué hace el código (los nombres deben ser suficientes). Solo comentar el **por qué** cuando sea no obvio.
- No agregar manejo de errores para escenarios imposibles. Confiar en las garantías del framework.
- No agregar `console.log` en código que se va a producción.
