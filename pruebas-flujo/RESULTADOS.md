# Resultados — Plan de pruebas de flujo completo

Fecha: 2026-12-17 (ampliado; cierre de casos y reingreso) · Base: `respaldos/pruebas-flujo.db` (desde `respaldos/pruebas-flujo-virgen.db`) · Plan: `docs/PlanPruebasFlujo.md`

**Escenarios: 111 (57 base + 32 ampliados + 22 de cierre, reingreso y alertas) · Pasan: 108 · Fallan: 3 (sondas C06, G01, G02 = hallazgos pendientes).** Unitarias: 87/87. Ninguna prueba tocó `respaldos/local-turso.db` ni Turso.

## Hallazgos

| # | Prueba | Qué pasa | Alcanzable desde la app |
|---|---|---|---|
| 1 | D09 | ✅ **CORREGIDO (2026-12-17)** en `reassignCase`: las actividades del caso y sus observaciones abiertas pasan al PER nuevo; la auditoría indica cuántas. Antes: **Reasignar no traspasa las actividades.** Las tareas pendientes siguen asignadas al PER anterior: el PER nuevo no puede enviarlas ("La tarea no está asignada al PER autenticado") y el PER anterior sí puede. En la base: `PA-MET-003` tiene Act. 1 y Act. 5 asignadas a `per.dos` aunque el caso es de `per.tres`. | Sí (Reasignar) |
| 2 | C06 | **Coordinación puede validar una actividad que el PER nunca envió** (PENDIENTE → VALIDADA) y eso desbloquea la siguiente. `validateItineraryStep` no revisa el estado. | No desde la pantalla (el botón solo aparece con ENVIADA); falta la regla en el servidor |
| 3 | F05, P01–P07 | ✅ **CORREGIDO (2026-12-17)**: al cerrar un caso, las actividades pendientes, en curso, devueltas o atrasadas pasan a CANCELADA con la nota "Cerrada por egreso/retiro/deserción"; sus observaciones abiertas se resuelven y las alertas del caso se cierran. Lo enviado se conserva para que coordinación lo valide. La regla de atrasos ignora casos cerrados (datos antiguos). Coordinación ve lo cancelado con etiqueta y en "Quedó pendiente al cerrar". Para datos existentes: `scripts/cerrar-pendientes-casos-cerrados.ts`. | Sí |
| 4 | E04, F06, P04, P05 | ✅ **CORREGIDO (2026-12-17)**: en un caso cerrado el PER no registra bitácoras ni envía, edita o sincroniza actividades ("El caso está cerrado: no admite nuevos registros"). Excepción: un borrador sin conexión con fecha hasta el día del cierre. | Sí (borradores sin conexión) |
| 5 | E05, P08 | ✅ **CORREGIDO (2026-12-17)**: un caso cerrado no vuelve a una etapa activa ni cambia de cierre, tampoco forzando ni por admin. Si la persona retoma, se registra como ingreso nuevo con vínculo opcional al caso anterior (bloque R). | No hay botón |
| 6 | G01 | **Caso SUSPENDIDO acepta bitácoras.** Existe el estado `SUSPENDIDA` pero no tiene reglas ni botón. | No hay botón |
| 7 | G02 | **"Continuar" un caso suspendido choca con la puerta de avance**: volver a su misma etapa (CONEXION) se trata como avance y exige forzar. | No hay botón |
| 8 | O01–O05 | ✅ **REGLA ACORDADA (2026-12-17), no es error**: el egreso forzado sin Ex-Post ni Encuesta es válido (p. ej. usó el programa pero no lo seguirá usando). Solo lo hace coordinación de la región o administración; el PER y coordinaciones de otra región quedan rechazados también en el servicio. La auditoría guarda quién, su rol real (antes decía siempre COORDINATOR), el motivo y lo que faltaba. | Sí, con rango |

Observaciones (no fallan, pero conviene saberlas):
- D10: retroceder etapa (Conexión → Vinculación) funciona en el servicio y retoma la primera actividad pendiente, pero la app no tiene botón para hacerlo; además las actividades que quedaron de la etapa abandonada siguen pendientes (`PA-MET-006` tiene Act. 5 Final pendiente estando en Conexión).
- Forzar el avance de etapa deja pendientes las actividades no hechas de la etapa anterior (`PA-MET-002`/`-003`). En pantalla (2026-12-17) el visor dice "complétala en el formulario de arriba", pero arriba se muestra la actividad de la etapa actual: el PER no tiene dónde completar esa actividad pendiente.
- "Congelar" hoy solo existe como snapshot de reportes (G03, funciona). Congelar/continuar un caso no está implementado en la app.

## Alertas del panel de coordinación (S): 4/4 pasan

- Corregido (2026-12-17): las alertas cerradas con nota reaparecían en la siguiente carga del resumen regional (la regla solo miraba alertas abiertas). Ahora una alerta cerrada no vuelve antes de 7 días.
- "Alerta de seguimiento" a los 7 días sin bitácora, en cualquier etapa (antes 10 o 14 según la etapa).
- Panel compacto: un desplegable con un renglón por caso (código, PER, gravedad); al tocarlo muestra cada alerta con qué pasa y desde cuándo, y una nota cierra todas las del caso.
- Cerrar alertas exige ser coordinación de la región o administración (antes cualquier coordinación podía cerrar una alerta de otra región).

## Cierre de casos y reingreso (P, R): 18/18 pasan

- Cierre (`PA-TAR-001` a `-003`): lo pendiente se cancela con su motivo, lo enviado se valida después, el PER no registra nada y el caso no se reabre.
- Reingreso: caso NUEVO vinculado a un caso cerrado de la app o a una referencia externa; cadena `externo → PA-TAR-001 → PA-TAR-005 → PA-TAR-006` visible desde cualquiera de los casos; rechazos de caso activo, ya vinculado, de otra región, con RUN o que cierre un ciclo.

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
| PA-MET-006 | Eli | per.tres | EGRESO | Sondas: validar sin envío, retroceso, egreso forzado; la reapertura se rechaza |
| PA-VAL-001 | Vale | per.val | VINCULACION | Región Valparaíso, validación por admin |
| PA-LOS-001 | Lucía (alias Lu) | per.cuatro | EGRESO | Recorrido completo con todos los campos |
| PA-LOS-002 | Mora (alias Mo) | per.cinco | RETIRO_VOLUNTARIO | Correcciones repetidas, ediciones, objetivos, retiro |
| PA-LOS-003 | Olga | per.cuatro | VINCULACION | Sin conexión y errores de entrada |
| PA-BIO-001 | Bruno | per.bio1 ⇄ per.bio2 | DESERCION | Reasignaciones de ida y vuelta, deserción |
| PA-BIO-002 | Berta | per.bio1 → per.bio2 | EGRESO | Reasignado en Conexión y egresado |
| PA-BIO-003 | Rita | per.bio1 | EGRESO | Egreso forzado por coordinación (rechazado al PER y a otra región) |
| PA-BIO-004 | Rosa | per.bio2 | EGRESO | Egreso forzado por admin |
| PA-TAR-001 | Pía-T | per.tara1 | DESERCION | Deserción con actividad devuelta y alerta; tiene referencia externa previa |
| PA-TAR-002 | Quena-T | per.tara1 | RETIRO_VOLUNTARIO | Actividad enviada validada después del cierre; borradores sin conexión |
| PA-TAR-004 | Sol-T | per.tara2 | VINCULACION | Ingreso sin vínculo |
| PA-TAR-005 | Pía-T 2 | per.tara1 | DESERCION | Reingreso de PA-TAR-001 |
| PA-TAR-006 | Pía-T 3 | per.tara1 | RETIRO_VOLUNTARIO | Reingreso de PA-TAR-005 |

Cuentas: `admin@per2026.cl`, `coord.metro@per2026.cl`, `coord.valpo@per2026.cl`, `per.uno`, `per.dos`, `per.tres`,
`per.val`, `per.cuatro`, `per.cinco`, `per.bio1`, `per.bio2`, `per.tara1`, `per.tara2` (`@per2026.cl`); coordinaciones `coord.losrios`, `coord.biobio` y `coord.tarapaca`. Clave de modo real local: la de `REAL_MODE_PASSWORD` (sin configurar en `.env.local`, usa la
clave por defecto del código).

## Batería de pantallas (I01) y recorrido manual (I02)

- I01 `npx tsx scripts/probar-todo.ts --db respaldos/pruebas-flujo.db`: **16/16 OK** (tipos, lint 0 errores, 81 unitarias,
  esquema 28 modelos, build, rutas protegidas, recorrido Admin/Coordinación/PER en modo real). Log: `pruebas-flujo/probar-todo.log`.
- I02 App local (`npm run dev`) contra la base de pruebas: coordinación ve los casos y su línea de tiempo
  (`PA-MET-003` con suspendido/retomado). Como `per.tres`, el caso reasignado muestra la Evaluación intermedia, pero
  al enviarla la pantalla responde "La tarea no está asignada al PER autenticado" → hallazgo 1 confirmado en la UI. Tras la corrección (2026-12-17) la misma pantalla muestra la Evaluación intermedia "Enviado a coordinación, esperando validación", enviada por `per.tres`.
