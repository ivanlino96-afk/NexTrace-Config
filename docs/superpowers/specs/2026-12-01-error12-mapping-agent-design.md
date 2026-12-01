# Diseño: Agente de propuestas de mapeo para Error 12

## Intención y por qué

Ivan (ingeniero de manufactura, dueño de NHC) dedica una parte grande de su día a resolver Error 12: el SP `_TA_CreateMapping` no encuentra en `TA_LINE_OPERATION_MAP` los headers que llegan en `TA_BUFFER_TABLE`, bloqueando el drenado Buffer→Traceability de esa operación. Resolverlo hoy es manual: abrir el Fix Error Wizard, mirar qué headers faltan, decidir a ojo el tipo de dato de cada uno (numérico/string, componente, lote) y escribir el INSERT.

Objetivo: que un agente trabaje en segundo plano (de noche, o mientras Ivan hace otra cosa) detectando headers sin mapear en todas las operaciones activas y dejando **propuestas de mapeo listas para revisar en lote**, para que la parte manual de Ivan pase de "resolver cada error" a "aprobar o corregir en 2 minutos por la mañana".

## Contexto de negocio (de la conversación con Ivan)

Ivan clasifica cada header sin mapear combinando tres señales:
1. **Nombre del header** (ej. `TORQUE_1`, `ANGLE_FINAL` → valor de proceso numérico).
2. **Valores de muestra** en el Buffer (string vs. serial vs. numérico).
3. **El Trace Input**: un documento Excel externo, por operación, con la genealogía (componente padre/hijo, ensambles, lotes). Es la fuente de verdad para decidir si un header es `Component` o `Lote` y **cuál** específicamente.

Se confirmó en código (`frontend/src/presentation/views/TraceInputView.tsx`) que ese Excel **no está hoy persistido en la base de datos de la app** — es una vista de documentación/preview que no llama a ningún endpoint. Es conocimiento externo al sistema.

Esto parte la automatización en dos niveles de confianza distintos, y es la decisión central de este diseño.

## Objetivos

- Escanear periódicamente todas las operaciones activas (todas las DBs/plantas configuradas, no solo la que Ivan tiene abierta) buscando headers sin mapear, reusando la lógica ya existente de `GET /trace-audit/structure-timeline/{station_op}`.
- Clasificar automáticamente `Numeric` / `X_Axis` / `Y_Axis` por header, combinando nombre + valores de muestra (extendiendo la heurística ya existente `autoDetectNumeric`).
- Sugerir candidatos de `Component`/`Lote` (desde `TA_ASSEMBLY_DEF` y precedentes ya mapeados en el mismo `id_GROUP`), sin asignarlos nunca a ciegas.
- Presentar todo en una pantalla nueva de revisión en lote ("Mapping Proposals"), con el mismo componente de preview SQL (`SqlBox`) y el mismo modal de confirmación SQL que ya usa el resto de la app.
- Guardar las correcciones de Ivan como precedente para mejorar propuestas futuras del mismo grupo/operación (aprendizaje por corrección, no reentrenamiento de modelo).
- Dar un atajo equivalente ("Suggest mapping") dentro del Fix Error Wizard para cuando Ivan ya está trabajando una estación en vivo.

## No-objetivos

- No escribir nunca directo a `TA_LINE_OPERATION_MAP` sin pasar por el modal de confirmación SQL existente (regla de negocio dura — CLAUDE.md: "Nunca ejecutar POST sin revisión del usuario").
- No ingerir el Trace Input Excel en esta fase (no hay acceso programático ni formato validado todavía). Queda como posible fase futura, no parte de este diseño.
- No reemplazar el Fix Error Wizard existente — el agente lo complementa.
- No tocar la lógica de `_TA_CreateMapping` / `_TA_PARSE_RESULTS_NHC` ni otros SPs.
- No operar sobre estaciones cuyo nombre contenga las palabras ya excluidas de auditoría (`RECOVERY`, `RECUPERACION`, `PRUEBA(S)`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`/`ANÁLISIS`) — reusar el mismo filtro que ya existe en Audit.

## Anti-objetivos (qué sería un fracaso aunque funcione técnicamente)

- Que una propuesta mal clasificada se apruebe en lote sin que Ivan lo note, por mostrarse con falsa confianza. Mitigación: cada propuesta siempre muestra el SQL real a ejecutar y la evidencia usada (muestras, precedentes), nunca solo un resultado.
- Que el agente genere más ruido de revisión que el que ahorra (si la tasa de error es alta, Ivan vuelve a revisar todo desde cero).
- Que auto-asigne silenciosamente un componente/lote equivocado — eso corrompe genealogía real de producción corriente abajo (`_TRACEABILITY`, GM/BMW/Ford).

## Restricciones

- Regla de negocio: toda mutación INSERT pasa por el modal de confirmación SQL de `App.tsx` (`setConfirmModal`).
- Lecturas SQL Server siempre con `WITH (NOLOCK)`.
- Clean Architecture en ambos lados (`Presentation → UseCases → Domain → Data`), sin saltar capas.
- Frontend: sin librerías UI externas (solo Tailwind custom), iconos `lucide-react`, animaciones `motion/react` solo si comunican estado.
- Backend: FastAPI + SQLAlchemy Core, schemas `XCreate`/`XResponse` separados, sin SQL con f-strings en endpoints.
- Reusar el componente `SqlBox` para cualquier preview de SQL/código (no `<pre>` genérico).
- Todo texto nuevo de UI en inglés, aunque el resto de la conversación/documentación esté en español.
- Multi-planta/multi-DB: cada proyecto puede apuntar a una DB distinta (ya existe `dbName` opcional en `/trace-audit/by-station`); el escaneo nocturno debe iterar todas las DBs activas, no asumir una sola.
- Servidor SQL compartido (~30 bases, jobs de SQL Agent corriendo en paralelo). Ya se observó contención transitoria en el Drain (memoria `project_...drain` 2026-11-28, fix de backoff). El escaneo nocturno debe ser liviano y tolerante a esa contención (mismo patrón de backoff).

## Approaches considerados

**A — Agente batch nocturno (elegido).** Job programado que recorre todas las OPs activas de todas las DBs, reusa `structure-timeline` para encontrar headers sin mapear + muestras, arma el contexto (nombre, muestras, `isAsmOP_or_FTC`, precedentes del mismo `id_GROUP`), clasifica y guarda propuestas en staging JSON (mismo patrón que `audit_cache_*`). Nunca escribe a la tabla real. Ivan revisa y aprueba en lote por la mañana.
*Por qué:* es literalmente "trabajar mientras Ivan duerme" y respeta la regla de no-INSERT-sin-revisión sin fricción adicional.

**B — Agente continuo (polling cada N minutos), descartado.** Misma lógica que A pero casi en tiempo real, con notificación push. Requiere más infraestructura (worker en background) sin beneficio claro: Error 12 no es urgente en minutos, y un ciclo nocturno ya cubre el caso de uso real.

**C — Asistente dentro del wizard (elegido, como complemento).** Botón "Suggest mapping" en el Fix Error Wizard que corre el mismo motor de clasificación para un solo header, bajo demanda, cuando Ivan ya está trabajando una estación en vivo.

**Decisión:** A como motor principal + C como atajo en vivo. B no aporta valor suficiente para su costo.

## Decisiones ya tomadas (de la conversación con Ivan)

- Nivel de autonomía: semi-supervisado. El agente nunca ejecuta el INSERT por su cuenta.
- Señal de clasificación: nombre de header + valores de muestra + contexto de la operación vía precedentes en `TA_LINE_OPERATION_MAP` del mismo grupo y candidatos de `TA_ASSEMBLY_DEF`. El Trace Input Excel queda fuera de alcance (no accesible programáticamente hoy).
- `Component`/`Lote`: siempre sugerido como candidato, nunca auto-asignado — sigue siendo la pieza que depende del conocimiento tribal/documento externo de Ivan.
- Motor principal batch nocturno + atajo en vivo en el wizard.
- Aprendizaje por corrección (guardar precedentes en cache), no reentrenamiento de modelo.

## Resolución de huecos detectados en revisión (calls del diseñador, no de Ivan)

Una revisión técnica del doc encontró 5 huecos reales antes de poder planear implementación. Ninguno requería un criterio de negocio de Ivan — se resolvieron con precedentes ya existentes en el repo:

1. **¿De dónde saca el job la lista de DBs a escanear?** Hoy no existe ningún registro backend de "plantas/proyectos activos" (`db_config.json` tiene una sola conexión activa + un `available_databases` crudo de ~44 nombres del server compartido, mezclado con DBs no-NHC; `db_relations.json` está vacío). *Call:* nuevo archivo de config explícito y editable a mano, `mapping_scan_targets.json` (mismo espíritu que `db_config.json`/`db_relations.json`), con la lista de DB names que Ivan quiere escanear. Arranca con solo la DB activa actual; Ivan agrega/quita plantas ahí cuando haga falta. Evita tener que sincronizar con el `localStorage` del Report (que es un feature distinto, de proyectos/Time Plan, no de escaneo de mapeo).
2. **¿Cómo se autentica el job contra su propia API?** Todos los routers están protegidos con JWT de Entra ID (`Depends(get_current_user)`), sin client-credentials. *Call:* el job corre **in-process** dentro del propio backend (mismo patrón que `index_health_loop`, que ya llama funciones Python internas sin pasar por HTTP/auth) — nunca se auto-llama por HTTP. No hace falta diseñar un mecanismo de auth nuevo.
3. **Criterio de "operación activa" para el escaneo.** *Call:* solo operaciones con `id_GROUP` ya configurado en `TA_LINE_GROUP` (si no hay grupo, no hay nada que proponer) y que no matcheen las palabras ya excluidas de auditoría (`RECOVERY`, `TEST`, etc. — mismo filtro que Audit).
4. **¿Los precedentes de `id_GROUP` son comparables entre DBs distintas?** *Call:* no — el cache de precedentes/propuestas se particiona por DB desde el inicio (`mapping_proposals_<db>.json`), nunca se cruza entre plantas.
5. **¿Qué pasa con propuestas de ayer no resueltas cuando corre el job de hoy?** *Call:* merge incremental, no regenerar desde cero — una propuesta ya aprobada o descartada por Ivan no vuelve a aparecer; solo se agregan headers nuevos detectados en la corrida actual.

## Lo que queda a cargo de quien construya (builder)

- Mecanismo de scheduling concreto: Windows Task Scheduler (ya hay precedente, `NHC-Backend-HealthCheck`) vs. SQL Agent Job (patrón ya usado para Parse Results / Index Maintenance) vs. proceso propio del backend — elegir el que mejor encaje con cómo corre hoy el backend y documentarlo.
- Diseño técnico del motor de clasificación: qué contexto exacto se arma por header (cuántas muestras, cuántos precedentes, cómo se decide "alta" vs "baja confianza") y cómo se invoca (API de Claude u otro mecanismo).
- Esquema exacto del JSON de staging `mapping_proposals_<db>.json` (mismo patrón que `audit_cache_*` / `dashboard_kpi_cache_*`), incluyendo cómo se versiona/limpia tras aprobación.
- Diseño detallado de la pantalla "Mapping Proposals" (componente, ViewModel `useMappingProposalsViewModel.ts`, UseCase, endpoint), siguiendo las convenciones del UI_STYLE_GUIDE.md.
- Nuevos endpoints necesarios (ej. `GET /trace-audit/mapping-proposals`, `POST /trace-audit/mapping-proposals/approve`) con sus schemas `Create`/`Response` separados.
- Definir umbral de confianza y comportamiento ante baja confianza (¿se oculta hasta tener más muestras, o se muestra marcado como incierto?).
- Métrica de éxito a instrumentar: tasa de aceptación de propuestas sin edición, para validar si el agente realmente ahorra tiempo.
