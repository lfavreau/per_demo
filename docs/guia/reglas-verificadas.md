# Reglas verificadas para la guía interactiva

Cada regla sale del código (no de `Guia.md` ni `Manual.md`). Las rutas son relativas a `per_demo/`. Los mensajes van entre comillas, tal como los lanza el servicio. Si el código cambia, esta lista se actualiza primero y después la guía.

## 1. Catálogo del itinerario (`src/lib/instrument-itinerary.ts`)

- **R1.** Hay 3 etapas: `VINCULACION`, `CONEXION`, `FINALIZACION` (l. 4).
- **R2.** Vinculación, en orden (l. 74-168): Primer encuentro (reflexión del PER) → Actividad 1 (motivaciones) → Actividad 2 (antecedentes, 16 campos en 5 secciones) → Actividad 3 (mapa de recursos: una fila por cada uno de los 9 ámbitos, con prioridad) → Actividad 4 (planificación: objetivos con ámbito, recursos, actividades y semana). Todas SEQUENTIAL y cuentan para la puerta.
- **R3.** Conexión (l. 170-207): Registro de Acompañamiento (CONTINUOUS, `SESSION_LOG`, no cuenta para la puerta) → Actividad 5 intermedia (cuenta) → Reformular Actividad 4 (**opcional**, cuenta; "solo si la Evaluación Intermedia determina que el plan debe ajustarse").
- **R4.** Finalización (l. 209-248): Actividad 5 final → Actividad 6 reflexión final → Encuesta de satisfacción (`EXTERNAL_LINK`: el PER pega una URL). Las tres cuentan para la puerta.
- **R5.** Formularios de abandono (PA y PER) son `ON_WITHDRAWAL`, no cuentan para la puerta (l. 249-274). Campos: fecha y motivo obligatorios, observaciones opcionales.
- **R6.** Los 9 ámbitos (`RECOVERY_DOMAINS`, l. 40-50): Apoyo social, Ejercicio de ciudadanía, Tiempo libre, Empleo, Situación judicial, Educación y formación, Habitabilidad, Situación financiera, Física y mental (se muestra "Salud física y mental", `nomenclatures.ts` l. 94-96).
- **R7.** Prioridad de ámbito: ALTO/MEDIO/BAJO, se muestra Alta/Media/Baja, con color y texto (`src/lib/priority.ts` l. 17-39).

## 2. Parámetros (`src/lib/program-config.ts`)

- **R8.** `MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION = 5` bitácoras **validadas** desbloquean la Actividad 5 intermedia (l. 20).
- **R9.** `MAX_PLAN_WEEK = 52`: la semana meta de cada objetivo va de 1 a 52 (l. 23). Mensaje: "La semana debe ser un número entre 1 y 52" (`itinerary.service.ts` l. 407). Semana vacía es válida (N01).
- **R10.** `DAYS_WITHOUT_SESSION_ALERT = 7` (l. 26).
- **R11.** `ALERT_RESOLUTION_QUIET_DAYS = 7` (l. 32).
- **R12.** Supervisión técnica: amarillo a los 15 días, rojo a los 30 (`SUPERVISION_ALERT_DAYS`, l. 36).
- **R13.** Cupos por región: Metropolitana 20, Valparaíso 8, Tarapacá 6, Biobío 4, Los Ríos 11 (l. 7-13).
- **R14.** `REQUIRE_TEXT_FIELDS` está apagado por defecto (l. 45): ningún texto libre es obligatorio salvo lo que declare cada regla. **Consecuencia para la guía:** el motivo del avance forzado y el de la reasignación **no se exigen** por defecto (ver R32, R44). El motivo de suspender sí se exige siempre (R38).

## 3. Estados de caso (`src/lib/case-status.ts`, `src/lib/nomenclatures.ts`)

- **R15.** Estados cerrados: `EGRESO`, `RETIRO_VOLUNTARIO`, `DESERCION` (case-status l. 7).
- **R16.** Etiquetas oficiales (nomenclatures l. 4-23): VINCULACION/CONEXION/FINALIZACION → "Al día"; EGRESO → "Egreso"; RETIRO_VOLUNTARIO → "Retiro voluntario"; DESERCION → "Deserción"; SUSPENDIDA → "Suspendido"; REGISTRADA → "Pendiente". Etapas: "Vinculación", "Conexión", "Finalización" (l. 28-39).
- **R17.** Mensaje caso cerrado: `"El caso está cerrado: no admite nuevos registros."` (`CLOSED_CASE_MESSAGE`, l. 13).
- **R18.** Mensaje caso suspendido: `"El caso está suspendido: no admite nuevos registros hasta que coordinación lo retome."` (`SUSPENDED_CASE_MESSAGE`, l. 15).
- **R19.** Mensaje de transición desde cerrado: `"El caso está cerrado y no puede volver a una etapa activa. Si la persona retoma, regístrala como un nuevo ingreso y vincúlala a este caso."` (l. 18).
- **R20.** Al cerrar, la nota de cada actividad cancelada es "Cerrada por egreso" / "Cerrada por retiro" / "Cerrada por deserción" (l. 22-26). Se conservan ENVIADA, EN_REVISION, VALIDADA, CANCELADA, NO_APLICA; se cancela el resto (pendiente, en curso, devuelta, atrasada) (l. 34).

## 4. Tareas y actividades (`tasks.service.ts`, `itinerary.service.ts`)

- **R21.** Validar solo lo enviado: `"Solo se puede validar una actividad enviada por el PER."` (itinerary l. 833-838; estados admitidos ENVIADA o EN_REVISION). Prueba C06.
- **R22.** Al validar, se desbloquea el siguiente paso secuencial (`ensureCurrentStageTasks`, l. 116-157): se materializa un solo paso por llamada y los VALIDADA/NO_APLICA se saltan.
- **R23.** Devolver crea una observación (`Feedback`) con el texto de la nota; sin nota queda "Devuelto para correcciones" (tasks l. 70-82). La actividad queda DEVUELTA.
- **R24.** Pedir corrección: solo sobre ENVIADA o VALIDADA, con texto: `"Solo se puede pedir una corrección de una actividad enviada o validada."` / `"Escribe qué hay que corregir."` (itinerary l. 776-805).
- **R25.** Reabrir una validada: `"Solo se puede corregir una actividad validada."` / `"Escribe el motivo de la corrección."` (l. 710-735). Reabrir una actividad de una etapa anterior frena el avance hasta revalidarla (l. 877-892, prueba D04).
- **R26.** No aplica: `markStepNotApplicable` pasa la tarea a NO_APLICA y desbloquea el siguiente paso (l. 851-859). Cuenta como resuelta para la puerta (l. 873).
- **R27.** Una actividad CANCELADA o NO_APLICA: `"Esta actividad ya no admite cambios."` (l. 561).
- **R28.** Reformulada la Actividad 4: `"Esta actividad fue reformulada: la versión anterior ya no se edita."` (l. 51).
- **R29.** Enviar solo exige los campos `required` **del formulario enviado**: `El campo "<label>" es obligatorio` (l. 577). Los campos de texto obligatorios dependen de R14.
- **R30.** PER solo opera lo asignado a él: `"La tarea no está asignada al PER autenticado"` (l. 544). Coordinación solo edita una actividad enviada o validada: `"Coordinación solo puede editar una actividad enviada o validada."` (l. 555).
- **R31.** Habilitar la intermedia a mano (`triggerIntermediateEvaluation`, l. 166-185): solo en Conexión (`"La Evaluación Intermedia solo se puede habilitar durante la etapa Conexión"`) y una sola vez (`"La Evaluación Intermedia ya está habilitada para este caso"`).

## 5. Avance de etapa (`cases.service.ts` `transitionCaseStatus`, l. 514+)

- **R32.** Puerta: todas las actividades de la etapa **actual** con `countsTowardStageGate` deben estar VALIDADA o NO_APLICA (`assertStageAdvanceAllowed`, itinerary l. 861-894). Si faltan: `"Bloqueo de avance de etapa: faltan instrumentos por validar (<títulos>). Puedes forzar el avance indicando un motivo."` (cases l. 565). Aplica a CONEXION, FINALIZACION y EGRESO (l. 560). Forzar queda auditado (`FORCE_STAGE_ADVANCE`, l. 572). El motivo solo es obligatorio si `REQUIRE_TEXT_FIELDS` (l. 569, R14).
- **R33.** Quién cambia etapa o cierra: coordinación **de la región del caso** o administración, nunca el PER: `"No autorizado para operar casos de esta región"` (l. 539). Incluye el avance forzado y el egreso forzado (pruebas O01-O05).
- **R34.** Caso cerrado: `CLOSED_CASE_TRANSITION_MESSAGE` para cualquier transición, aunque se fuerce o sea admin (l. 543, R19).
- **R35.** El Registro de Acompañamiento (CONTINUOUS) no cuenta para la puerta (R3), por eso se puede avanzar sin "terminar" las bitácoras.
- **R36.** Egreso con la Finalización completa pasa la puerta; sin requisitos queda bloqueado; forzado es válido solo con rango (pruebas E02, O03-O05). Al egresar, lo pendiente queda "Cerrada por egreso" (R20, P06).
- **R37.** Cada cambio de estado deja historial de etapa y de estado (`caseStageHistory`, `caseStatusHistory`, l. 608-653) y, al entrar a una etapa nueva, se desbloquea su primer paso (l. 641).

## 6. Suspender y retomar

- **R38.** Suspender: solo un caso activo (`"Solo se puede suspender un caso activo."`), motivo siempre obligatorio (`"Suspender el caso requiere un motivo."`) (cases l. 550-553). Cierra las alertas abiertas con nota "Caso suspendido" (l. 656-661).
- **R39.** Suspendido solo admite volver a su misma etapa, retiro voluntario o deserción: `"El caso está suspendido: retómalo antes de cambiar su etapa o egresarlo."` (l. 555-557).
- **R40.** Retomar en la misma etapa no pasa por la puerta (l. 559-560) y corre los plazos de lo pendiente lo que duró la pausa; una ATRASADA cuyo plazo corrido queda en el futuro vuelve a PENDIENTE con la nota "Plazo recalculado al retomar el caso" (l. 663-678).
- **R41.** Suspendido, el PER no envía actividades salvo el Formulario de Abandono PA (itinerary l. 547-550) ni registra bitácoras (sessions l. 48). No se generan atrasos ni alertas de PER inactivo (alerts l. 94, 139) y la regla de 7 días solo mira casos activos (alerts l. 44-47).
- **R42.** Tras retomar, los días sin bitácora cuentan desde que se retomó, si eso es posterior a la última bitácora (alerts l. 51-67).

## 7. Retiro, deserción y cierre

- **R43.** Retiro voluntario o deserción exigen el Formulario de Abandono PA **validado**: `"Se requiere completar y validar el Formulario de Abandono — Persona Acompañada antes de confirmar el retiro."` (cases l. 588-598). Se puede iniciar el formulario (`ensureWithdrawalStep`, itinerary l. 1002) y cancelar el retiro mientras el caso siga activo: `cancelWithdrawal` borra los formularios y deja el caso igual (l. 1054-1099); `"El retiro ya fue registrado; no se puede cancelar desde aquí."` / `"Este caso no tiene un retiro iniciado."`
- **R44.** Retiro y deserción se pueden registrar desde cualquier etapa activa o suspendida (R39).
- **R45.** Al cerrar (EGRESO, RETIRO_VOLUNTARIO, DESERCION) se cancela lo pendiente (R20), se resuelven las observaciones de esas actividades y se cierran las alertas con la nota `Caso cerrado: cerrada por <motivo>` en minúscula (`case-closure.service.ts` l. 19-59; cases l. 682-699). Lo enviado se conserva y coordinación puede validarlo después (prueba P03).
- **R46.** Retiro o deserción libera el cupo del PER y deja una auditoría con el conteo de personas seleccionadas esperando (cases l. 701-723).

## 8. Bitácoras (`sessions.service.ts`)

- **R47.** El PER solo registra en sus casos: `"El caso no está asignado al PER autenticado"` (l. 33-35).
- **R48.** Caso cerrado: `CLOSED_CASE_MESSAGE`, salvo un borrador sin conexión cuya fecha de sesión sea el día del cierre o anterior (l. 39-45, pruebas P05, F06, E04).
- **R49.** Caso suspendido: `SUSPENDED_CASE_MESSAGE` (l. 48).
- **R50.** El mismo borrador sin conexión (`offlineDraftId`) sincronizado dos veces no se duplica (l. 50-60, M01).
- **R51.** La sesión toma número correlativo (`count + 1`) y queda ENVIADA o el estado indicado (l. 62-86).
- **R52.** Validar una bitácora REALIZADA actualiza `lastSessionDate` si es más reciente, y vuelve a evaluar el itinerario: la 5.ª validada desbloquea la intermedia (l. 117-140). Devolver crea observación y deja la bitácora DEVUELTA (l. 172-200).
- **R53.** Una bitácora no validada **no** cuenta para el contador de 5 ni para `lastSessionDate` (l. 128, itinerary l. 146-148).

## 9. Alertas (`alerts.service.ts`, `nomenclatures.ts`)

- **R54.** Regla 1, `CASO_SIN_SESION` → "Alerta de seguimiento": caso activo con 7 o más días (entero, `floor`) desde su última bitácora validada REALIZADA, o desde el inicio si no hay; severidad ALTA en Vinculación, MEDIA en el resto (l. 61-85).
- **R55.** Regla 2, `TAREA_ATRASADA` → "Alerta documental": actividad con plazo vencido que no está VALIDADA/ENVIADA/CANCELADA/NO_APLICA; pasa a ATRASADA; severidad CRITICA si la prioridad es crítica, si no ALTA. No aplica a casos cerrados ni suspendidos (l. 87-133).
- **R56.** Regla 3, `PER_NO_HABILITADO` → "Alerta documental": actividad crítica pendiente asignada a un PER inactivo; severidad CRITICA (l. 135-173).
- **R57.** Regla 4, `INSTRUMENTO_PENDIENTE_VALIDACION` → "Alerta de validación pendiente": actividad ENVIADA hace más de 5 días (ajuste `alert_days_validacion_pendiente`); severidad ALTA (l. 175-206).
- **R58.** Regla 5, `CASO_ETAPA_ESTANCADA` → "Alerta de itinerario estancado": más de 10 días en Vinculación, 14 en Conexión o 10 en Finalización (ajustes `alert_days_*`) con la actividad actual aún PENDIENTE; severidad MEDIA (l. 28-41, 208-245).
- **R59.** Silencio: no se crea una alerta si ya hay una ABIERTA igual, ni si una igual se **resolvió con nota** (`RESUELTA`) hace menos de 7 días (l. 9-22). Las alertas cerradas por suspensión o por cierre de caso quedan `CERRADA`, **no** `RESUELTA`, así que no activan el silencio.
- **R60.** Cerrar con nota: una nota cierra todas las alertas abiertas del caso (`resolveCaseAlerts`, l. 255-292) o una suelta (`resolveAlert`, l. 294-329). Solo coordinación de la región o administración: `"No autorizado para cerrar alertas de otra región"`; sin alertas: `"No hay alertas abiertas para cerrar"`; falta objetivo: `"Falta el caso o la alerta a cerrar"`.
- **R61.** Panel: un renglón por caso, ordenado por gravedad (CRITICA, ALTA, MEDIA, INFO) y luego por antigüedad (l. 331-431). Los textos de detalle son los de `describe` (l. 379-403), p. ej. `Sin bitácora desde el <fecha> (<n> días)`.
- **R62.** Etiquetas oficiales de alerta (nomenclatures l. 64-88): CASO_SIN_SESION "Alerta de seguimiento"; TAREA_ATRASADA y PER_NO_HABILITADO "Alerta documental"; INSTRUMENTO_PENDIENTE_VALIDACION "Alerta de validación pendiente"; CASO_ETAPA_ESTANCADA "Alerta de itinerario estancado". Existen otras etiquetas (adherencia, supervisión, cierre incompleto) cuyas reglas no están en `checkAllAlertRules`: la guía **no** las presenta como alertas automáticas.

## 10. Reasignación (`cases.service.ts` l. 386-474)

- **R63.** Solo coordinación de la región o admin; no se reasigna un caso cerrado (`"No se puede reasignar un caso ya cerrado"`), ni al mismo PER (`"El caso ya está asignado a ese PER"`), ni a un PER de otra región (`"El PER de destino no pertenece a la región del caso"`) o inactivo (`"No se puede reasignar a un PER inactivo"`). Motivo obligatorio solo con `REQUIRE_TEXT_FIELDS` (R14).
- **R64.** Todas las actividades del caso (también las validadas) y las observaciones pendientes pasan al PER nuevo; las bitácoras conservan su autor; el historial conserva quién hizo cada cosa (l. 428-442, pruebas D09, L01-L05).

## 11. Ingreso y reingreso (`cases.service.ts`, `reentry.service.ts`)

- **R65.** Asignar PER: solo a una persona SELECCIONADA (no en espera), una sola vez (`"Esta persona ya tiene un PER asignado."`), a un PER activo (`"No se puede asignar acompañamiento a un PER inactivo"`) de la región (cases l. 141-173; pruebas B03-B06). Crea el caso `PA-<REGIÓN>-NNN` en Vinculación con su primer paso (B04).
- **R66.** Reingreso: quien retoma entra como caso **nuevo**, nunca se reabre el cerrado (R19). El vínculo es opcional y es un caso cerrado de la app o una referencia externa, no ambos: `"Para el reingreso elige un caso de la app o escribe una referencia externa, no ambos."` (reentry l. 36-50).
- **R67.** Rechazos de vínculo: referencia con RUN (`"La referencia del caso anterior no puede incluir un RUN. Usa un código o el año y el programa."`); caso de otra región (`"El caso anterior debe ser de la misma región."`); activo (`"El caso <código> sigue activo: solo se vincula un caso cerrado (egreso, retiro o deserción)."`); ya vinculado (`"El caso <código> ya tiene un reingreso registrado."`); misma persona (`"El caso anterior no puede ser un caso de esta misma persona."`) (l. 54-81).

## 12. Cobertura de `docs/PlanPruebasFlujo.md`

| Bloque | Reglas | Nota |
|---|---|---|
| A (admin: PER) | — | No aplica a la guía: Administración queda fuera. |
| B (ingreso) | R65 | B07-B11 (alcance regional, borrar personas) se mencionan solo en el capítulo C3. |
| C (Vinculación) | R2, R21, R26, R29, R32, R33 | C03 → R9. |
| D (Conexión, reasignación, vueltas) | R8, R25, R31, R63, R64 | D10 (retroceder) es una sonda: la app no tiene botón; la guía no la enseña. |
| E (Finalización y egreso) | R4, R32, R34, R36, R48 | |
| F (retiro y deserción) | R43, R44, R45, R46, R48 | |
| G (suspender) | R38-R42, R49 | G03 (snapshot de reporte): no aplica. |
| H (supervisión, alertas, alias) | R12, R54-R62 | H04 (auditoría): no aplica; solo se menciona que queda registro. |
| J (recorrido completo) | R2-R4, R52 | Base del capítulo P15/C16. |
| K (correcciones de ida y vuelta) | R23-R25, R28, R30 | |
| L (reasignaciones) | R63, R64 | |
| M (sin conexión) | R48, R50 | |
| N (errores de entrada) | R9, R29 | |
| O (egreso forzado) | R32, R33, R36 | |
| P (cierre de casos) | R17, R20, R45, R48 | P07 → R55. |
| R (reingreso) | R66, R67 | R05, R09 (auditoría y borrado): no aplica. |
| S (alertas del panel) | R54, R59-R61 | |
| T (suspender y retomar) | R38-R42, R43 | T05 → R41 + R43. |
| I (revisión de pantallas) | — | No aplica a la guía. |

## 13. Diferencias entre el plan de la guía y el código (decisiones)

1. El plan §3.5 nombra el estado de alerta cerrada `CERRADA`. En el código existen dos: `RESUELTA` (cerrada con nota, activa el silencio de 7 días) y `CERRADA` (por suspensión o cierre, no activa el silencio). El simulador usa los dos (R59).
2. El plan §4.2 dice "avance forzado con motivo". Por defecto el motivo no es obligatorio (R14, R32). El simulador sigue el código; la guía dice "se recomienda indicar el motivo, queda en auditoría".
3. El plan C2 habla de "las 5 alertas". Son 5 reglas automáticas (R54-R58) y se explican como tales.
4. `Retiro` (retiro voluntario) y `Deserción` usan el mismo circuito; coordinación elige el estado final al confirmarlo (R43).
