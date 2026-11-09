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
