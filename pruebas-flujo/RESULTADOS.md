# Resultados — Plan de pruebas de flujo completo

Fecha: 2026-12-17 (ampliado) · Base: `respaldos/pruebas-flujo.db` (desde `respaldos/pruebas-flujo-virgen.db`) · Plan: `docs/PlanPruebasFlujo.md`

**Escenarios: 89 (57 base + 32 ampliados) · Pasan: 82 · Fallan: 7 (todas sondas = hallazgos pendientes).** Unitarias: 83/83. Ninguna prueba tocó `respaldos/local-turso.db` ni Turso.

## Hallazgos

| # | Prueba | Qué pasa | Alcanzable desde la app |
|---|---|---|---|
| 1 | D09 | ✅ **CORREGIDO (2026-12-17)** en `reassignCase`: las actividades del caso y sus observaciones abiertas pasan al PER nuevo; la auditoría indica cuántas. Antes: **Reasignar no traspasa las actividades.** Las tareas pendientes siguen asignadas al PER anterior: el PER nuevo no puede enviarlas ("La tarea no está asignada al PER autenticado") y el PER anterior sí puede. En la base: `PA-MET-003` tiene Act. 1 y Act. 5 asignadas a `per.dos` aunque el caso es de `per.tres`. | Sí (Reasignar) |
| 2 | C06 | **Coordinación puede validar una actividad que el PER nunca envió** (PENDIENTE → VALIDADA) y eso desbloquea la siguiente. `validateItineraryStep` no revisa el estado. | No desde la pantalla (el botón solo aparece con ENVIADA); falta la regla en el servidor |
| 3 | F05 | **Retiro/deserción no cierra las actividades pendientes.** `PA-MET-004` (retiro) y `PA-MET-005` (deserción) quedan con "Primer encuentro" PENDIENTE para su PER. El PER ya no ve el caso, pero esas tareas siguen contando como pendientes/atrasadas. | Sí |
| 4 | E04 / F06 | **El PER puede registrar bitácoras en casos cerrados** (egreso, deserción). `logSession` no revisa el estado del caso. | El selector del PER oculta casos cerrados, pero la sincronización de borradores offline sí los acepta |
| 5 | E05 | **Un caso egresado puede volver a una etapa activa** (EGRESO → CONEXION) vía la acción de transición. `PA-MET-006` quedó así. | No hay botón (solo llamando la acción) |
| 6 | G01 | **Caso SUSPENDIDO acepta bitácoras.** Existe el estado `SUSPENDIDA` pero no tiene reglas ni botón. | No hay botón |
| 7 | G02 | **"Continuar" un caso suspendido choca con la puerta de avance**: volver a su misma etapa (CONEXION) se trata como avance y exige forzar. | No hay botón |
| 8 | O01–O05 | ✅ **REGLA ACORDADA (2026-12-17), no es error**: el egreso forzado sin Ex-Post ni Encuesta es válido (p. ej. usó el programa pero no lo seguirá usando). Solo lo hace coordinación de la región o administración; el PER y coordinaciones de otra región quedan rechazados también en el servicio. La auditoría guarda quién, su rol real (antes decía siempre COORDINATOR), el motivo y lo que faltaba. | Sí, con rango |

Observaciones (no fallan, pero conviene saberlas):
- D10: retroceder etapa (Conexión → Vinculación) funciona en el servicio y retoma la primera actividad pendiente, pero la app no tiene botón para hacerlo; además las actividades que quedaron de la etapa abandonada siguen pendientes (`PA-MET-006` tiene Act. 5 Final pendiente estando en Conexión).
- Forzar el avance de etapa deja pendientes las actividades no hechas de la etapa anterior (`PA-MET-002`/`-003`). En pantalla (2026-12-17) el visor dice "complétala en el formulario de arriba", pero arriba se muestra la actividad de la etapa actual: el PER no tiene dónde completar esa actividad pendiente.
- "Congelar" hoy solo existe como snapshot de reportes (G03, funciona). Congelar/continuar un caso no está implementado en la app.

## Ampliación (J–O): 32/32 pasan

- Recorrido completo `PA-LOS-001` llenando todos los campos hasta egreso; lo guardado coincide con lo enviado y el caso cuenta en los KPIs.
- Idas y vueltas de corrección (`PA-LOS-002`): hasta 4 versiones de una misma actividad, eventos en orden, observaciones y avisos correctos, sin duplicar pasos.
- Reasignaciones (`PA-BIO-001`, `PA-BIO-002`): con actividad devuelta, ida y vuelta, con retiro iniciado y hasta el egreso con el PER nuevo.
- Sin conexión (`PA-LOS-003`): no duplica borradores.
- Egreso forzado por rango (`PA-BIO-003` por coordinación, `PA-BIO-004` por admin): el PER y otra región quedan rechazados.

## Lo que funciona (base)

Alta, edición con clave, desactivación/reactivación, borrado de PER y protección del admin; registro de personas,
estados de ingreso, asignación con todos sus rechazos, región, alias, continuidad y borrado con código; itinerario
completo de Vinculación con devoluciones, reenvíos, No aplica y validación de semana; bitácoras con
validación/devolución; avance bloqueado y forzado auditado; Evaluación intermedia automática (5 bitácoras) y manual;
reformulación de Act. 4 con versiones; reabrir actividades de etapas anteriores (bloquea el avance hasta revalidar);
edición por coordinación con aviso y versión; reasignación con sus rechazos; egreso con requisitos; retiro con
cancelar/devolver/reenviar; deserción con cupo auditado; snapshot de reportes; supervisión; alertas sin duplicar;
alias por PER; auditoría completa sin alias; admin opera cualquier región; coordinación no opera otra región.

## Casos que quedan en la base

| Código | Persona | PER | Estado final | Recorrido |
|---|---|---|---|---|
| PA-MET-001 | Ana (alias Anita) | per.uno | EGRESO | Flujo completo feliz + devoluciones, reapertura, reformulación |
| PA-MET-002 | (continuidad) | per.dos | VINCULACION | Ingreso directo, No aplica, alerta resuelta |
| PA-MET-003 | Beto | per.dos → per.tres | CONEXION | Lista de espera → seleccionada, avance forzado, reasignación, suspendido y retomado |
| PA-MET-004 | Caro | per.uno | RETIRO_VOLUNTARIO | Retiro cancelado y luego completado |
| PA-MET-005 | Dani | per.dos | DESERCION | Deserción en Vinculación |
| PA-MET-006 | Eli | per.tres | CONEXION | Sondas: validar sin envío, retroceso, egreso forzado y reapertura |
| PA-VAL-001 | Vale | per.val | VINCULACION | Región Valparaíso, validación por admin |
| PA-LOS-001 | Lucía (alias Lu) | per.cuatro | EGRESO | Recorrido completo con todos los campos |
| PA-LOS-002 | Mora (alias Mo) | per.cinco | RETIRO_VOLUNTARIO | Correcciones repetidas, ediciones, objetivos, retiro |
| PA-LOS-003 | Olga | per.cuatro | VINCULACION | Sin conexión y errores de entrada |
| PA-BIO-001 | Bruno | per.bio1 ⇄ per.bio2 | DESERCION | Reasignaciones de ida y vuelta, deserción |
| PA-BIO-002 | Berta | per.bio1 → per.bio2 | EGRESO | Reasignado en Conexión y egresado |
| PA-BIO-003 | Rita | per.bio1 | EGRESO | Egreso forzado por coordinación (rechazado al PER y a otra región) |
| PA-BIO-004 | Rosa | per.bio2 | EGRESO | Egreso forzado por admin |

Cuentas: `admin@per2026.cl`, `coord.metro@per2026.cl`, `coord.valpo@per2026.cl`, `per.uno`, `per.dos`, `per.tres`,
`per.val`, `per.cuatro`, `per.cinco`, `per.bio1`, `per.bio2` (`@per2026.cl`); coordinaciones `coord.losrios` y `coord.biobio`. Clave de modo real local: la de `REAL_MODE_PASSWORD` (sin configurar en `.env.local`, usa la
clave por defecto del código).

## Batería de pantallas (I01) y recorrido manual (I02)

- I01 `npx tsx scripts/probar-todo.ts --db respaldos/pruebas-flujo.db`: **16/16 OK** (tipos, lint 0 errores, 81 unitarias,
  esquema 28 modelos, build, rutas protegidas, recorrido Admin/Coordinación/PER en modo real). Log: `pruebas-flujo/probar-todo.log`.
- I02 App local (`npm run dev`) contra la base de pruebas: coordinación ve los casos y su línea de tiempo
  (`PA-MET-003` con suspendido/retomado). Como `per.tres`, el caso reasignado muestra la Evaluación intermedia, pero
  al enviarla la pantalla responde "La tarea no está asignada al PER autenticado" → hallazgo 1 confirmado en la UI. Tras la corrección (2026-12-17) la misma pantalla muestra la Evaluación intermedia "Enviado a coordinación, esperando validación", enviada por `per.tres`.
