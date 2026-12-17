# Plan de pruebas de flujo completo (base virgen)

Recorre todo lo que pueden hacer Administración, Coordinación y PER, desde el ingreso de una persona hasta su
egreso, retiro o deserción, incluyendo reasignaciones, vueltas a etapas anteriores, suspensión ("congelar") y
reanudación ("continuar"). Los textos de las pruebas son mínimos a propósito.

## Base de datos

| Archivo | Para qué |
|---|---|
| `respaldos/pruebas-flujo-virgen.db` | Base vacía con la estructura vigente + catálogo de instrumentos, settings, 5 coordinaciones y 1 admin. No se toca. |
| `respaldos/pruebas-flujo.db` | Copia de la virgen donde corren las pruebas. Al terminar quedan ahí todos los casos de prueba. La app local apunta aquí. |
| `respaldos/local-turso.db` | Copia de los datos reales. **No se usa en estas pruebas.** |

- Crear la base virgen: `npx tsx pruebas-flujo/crear-base-virgen.ts`
- Correr el plan: `npm run probar:flujo` (reinicia `pruebas-flujo.db` desde la virgen y corre todo).
- La app local usa la base de pruebas por `LOCAL_SQLITE_URL` en `.env.local`. Para volver a los datos reales:
  `LOCAL_SQLITE_URL=file:respaldos/local-turso.db`.
- Las pruebas vacían las variables de Turso: no pueden escribir en producción.

## Cómo se prueba

Las pruebas llaman a las mismas **server actions** que usan los botones de la app (con la sesión del rol
simulada) y, donde la app no tiene botón, directo al servicio. Cada escenario deja sus datos en la base.
Las pruebas marcadas **[sonda]** verifican una regla esperada que el código podría no cumplir: si fallan, es un
hallazgo, no un error de la prueba.

## Actores

| Rol | Cuenta |
|---|---|
| Admin | admin del bootstrap |
| Coord. Metropolitana / Coord. Valparaíso | coordinaciones del bootstrap |
| PER | `per.uno`, `per.dos`, `per.tres` (Metropolitana), `per.val` (Valparaíso), `per.baja` (para eliminar) |

## Escenarios

### A. Fase 1 — Preparación (Admin)
- A01 Crear PER (quedan activos con perfil).
- A02 Usuario duplicado → rechazo.
- A03 Editar PER: clave de admin errada → rechazo; correcta → cambia.
- A04 Desactivar PER → no inicia sesión ni recibe casos; reactivar.
- A05 Eliminar PER sin casos → archivado; con casos → rechazo.
- A06 El admin principal no se puede desactivar.

### B. Fase 2 — Ingreso (Coordinación)
- B01 Registrar persona Seleccionada y otra en Lista de espera.
- B02 Cambiar estado de ingreso ida y vuelta.
- B03 Asignar PER a persona en espera → rechazo.
- B04 Asignar PER a Seleccionada → caso `PA-MET-001` en Vinculación con IAP y primer paso.
- B05 Asignar dos veces → rechazo.
- B06 Asignar a PER inactivo → rechazo.
- B07 Coordinación de otra región no opera la nómina.
- B08 Cambiar estado de ingreso de persona con caso → rechazo.
- B09 Editar alias de la persona → se copia al caso.
- B10 Ingreso directo de continuidad.
- B11 Borrar persona sin caso; con caso exige el código.

### C. Fase 4 — Vinculación
- C01 Primer encuentro: enviar → devolver → reenviar → validar (desbloquea Actividad 1).
- C02 Actividades 1 a 4 (alias en Act. 2, mapa de ámbitos en Act. 3, objetivos con semana en Act. 4).
- C03 Semana fuera de rango en Act. 4 → rechazo.
- C04 Registros de acompañamiento: enviar, validar, devolver.
- C05 PER ajeno no registra en el caso.
- C06 Validar una actividad que el PER aún no envió → debería rechazarse. (corregido)
- C07 Avanzar a Conexión con faltantes → bloqueo; forzar con motivo → queda auditado.
- C08 Coordinación marca una actividad como No aplica.

### D. Conexión, reasignación y vueltas atrás
- D01 Avance normal a Conexión con todo validado.
- D02 5 bitácoras validadas desbloquean la Evaluación intermedia; en otro caso se habilita a mano.
- D03 Reformular Actividad 4 → objetivos versión 2; la Act. 4 original ya no se edita.
- D04 Volver a etapa anterior: reabrir Act. 3 (Vinculación) estando en Conexión → bloquea el avance; PER corrige; se revalida → desbloquea.
- D05 Corregir validación en modo "volver a revisión".
- D06 Coordinación edita una actividad validada → vuelve a revisión, aviso al PER, versión guardada.
- D07 Reasignar a PER de otra región / inactivo / el mismo → rechazo.
- D08 Reasignar caso a mitad de Conexión → el nuevo PER registra bitácoras.
- D09 Tras reasignar, las actividades pendientes pasan al nuevo PER y este puede enviarlas; el anterior ya no (corregido).
- D10 [sonda] Retroceder etapa (Conexión → Vinculación) desde el servicio (la app no tiene botón).

### E. Finalización y egreso
- E01 Avanzar a Finalización; Act. 5 final, Act. 6 y Encuesta (enlace) validadas.
- E02 Egreso sin requisitos → bloqueo; con requisitos → EGRESO.
- E03 Caso egresado: no se reasigna ni se cancela retiro.
- E04 Caso egresado: el PER no registra bitácoras (corregido).
- E05 Caso egresado: no vuelve a una etapa activa ni cambia de cierre, ni forzando ni por admin (corregido).

### F. Retiro voluntario y deserción
- F01 Retiro sin formulario → rechazo.
- F02 Iniciar formulario de abandono → cancelar retiro → el caso queda igual.
- F03 Reiniciar, PER completa, coordinación devuelve, PER reenvía, coordinación valida, se registra RETIRO_VOLUNTARIO.
- F04 Deserción en Vinculación con el mismo circuito; cupo liberado auditado.
- F05 Al cerrar por retiro/deserción lo pendiente queda CANCELADA con la nota "Cerrada por …" y auditado (corregido).
- F06 Caso cerrado por deserción: el PER no registra bitácoras (corregido).

### G. Congelar y continuar
- G01 Suspender caso (SUSPENDIDA): no entran bitácoras ni actividades (corregido).
- G02 Continuar el caso suspendido en su misma etapa sin que lo frene la puerta de avance (corregido).
- G03 Admin congela snapshot de reporte; coordinación no puede.

### H. Supervisión, alertas, alias y auditoría
- H01 Coordinación agenda supervisión → aviso al PER.
- H02 Evaluar alertas y resolver una.
- H03 PER edita alias de su caso; no el de otro.
- H04 Auditoría registra las acciones críticas y no guarda alias.
- H05 Admin opera casos de cualquier región.

### J. Recorrido completo con todos los campos (Los Ríos, `flujo-ampliado.test.ts`)
- J01 Registro con todos los datos y asignación (`PA-LOS-001`).
- J02 Vinculación con todos los campos: Act. 2 con sus 16 preguntas, Act. 3 con los 9 ámbitos, Act. 4 con 3 objetivos; se compara lo guardado con lo enviado.
- J03 Bitácoras completas (todas las modalidades y emociones, duración, ámbito, objetivo, acuerdos…) e inasistencia.
- J04 Conexión: bitácoras hasta desbloquear la intermedia, evaluación con todas sus preguntas y reformulación con objetivos nuevos.
- J05 Finalización: evaluación final, reflexión, encuesta con enlace y egreso.
- J06 Caso egresado coherente: historial de etapas y estados, requisitos, sin pendientes.
- J07 Historial de actividades completo y en orden.
- J08 El caso cuenta en los indicadores SENDA (cerrado con encuesta, evaluación intermedia, caso nuevo).

### K. Correcciones de ida y vuelta
- K01 Enviar → devolver → reenviar → pedir corrección → reenviar → validar (eventos, observaciones, versiones, avisos).
- K02 Ya validada: pedir corrección dos veces con reenvío entre medio; no duplica el paso siguiente.
- K03 El PER modifica dos veces antes de la revisión (aviso a coordinación; auditoría solo con claves).
- K04 El PER edita por su cuenta una validada → vuelve a revisión.
- K05 Coordinación edita dos veces (enviada y validada); no puede editar una pendiente.
- K06 Mapa de recursos reenviado varias veces no duplica filas.
- K07 Objetivos editados varias veces: conservan id, se agregan, se quitan; el que tiene bitácora se retira, no se borra.
- K08 Bitácora devuelta dos veces y luego validada.
- K09 Correcciones inválidas (sin texto, sobre devuelta, por el PER) se rechazan.
- K10 Formulario de abandono devuelto dos veces y luego retiro.

### L. Reasignaciones (Biobío)
- L01 Con una actividad devuelta: el PER nuevo ve la observación y la reenvía; el anterior no puede.
- L02 Corrección pedida después de reasignar le llega al PER nuevo.
- L03 Ida y vuelta al PER original; las bitácoras hechas conservan su autor.
- L04 Con el formulario de abandono iniciado: lo completa el PER nuevo y se registra la deserción.
- L05 En Conexión con intermedia pendiente, el PER nuevo lleva el caso hasta el egreso.

### M. Sin conexión
- M01 El mismo borrador de bitácora sincronizado dos veces no se duplica.
- M02 Actividad guardada sin conexión se sincroniza; un PER ajeno no puede.

### N. Errores de entrada
- N01 Fecha obligatoria y semanas fuera de rango no guardan nada; semana vacía es válida.

### O. Egreso forzado: solo con rango
Regla: el egreso forzado (sin Ex-Post ni Encuesta) es válido; solo lo hacen coordinación de la región o administración.
- O01 El PER no puede forzarlo (ni por la acción ni por el servicio).
- O02 Coordinación de otra región no puede.
- O03 Sin marcar "forzar", el egreso sigue bloqueado.
- O04 Coordinación de la región lo fuerza: auditoría con quién, rol, motivo y faltantes.
- O05 Administración lo fuerza en cualquier región; la auditoría dice ADMIN.

### P. Cierre de casos (Tarapacá, `flujo-final-cierre-reingreso.test.ts`)
Regla: un caso cerrado (egreso, retiro, deserción) no admite registros nuevos del PER y no vuelve a una etapa activa.
Al cerrarlo, lo que el PER tenía por hacer pasa a CANCELADA (no se borra); lo enviado se conserva para validar.
- P01 Deserción con una actividad devuelta y una alerta abierta: actividad cancelada "Cerrada por deserción", observación resuelta, alerta cerrada, lo validado intacto, auditoría con conteos y sin alias.
- P02 El historial de coordinación muestra lo cancelado con su etiqueta y conserva lo que escribió el PER.
- P03 Retiro con una actividad enviada: queda ENVIADA y coordinación la valida después del cierre.
- P04 El PER no envía, no edita, no sincroniza ni entrega enlaces en un caso cerrado.
- P05 Bitácoras: en línea se rechazan; un borrador sin conexión entra si la sesión fue hasta el día del cierre y se rechaza si es posterior.
- P06 Egreso forzado: lo pendiente queda "Cerrada por egreso".
- P07 Datos antiguos: una actividad vencida de un caso cerrado no se marca atrasada ni genera alerta.
- P08 Un caso cerrado no vuelve a una etapa activa (coordinación ni admin, aun forzando).

### R. Reingreso con vínculo opcional al caso anterior
Regla: quien retoma entra como caso NUEVO (no "continuidad": esa es la de PER de años anteriores en los indicadores
SENDA). Al registrarlo se puede indicar, opcionalmente, su caso anterior: un caso cerrado de la app o una referencia
a un caso fuera de la app o anterior a ella (sin nombre ni RUN).
- R01 Sin vínculo (lo normal).
- R02 Desde un caso cerrado de la app: caso NUEVO y la cadena se ve desde ambos casos.
- R03 Rechazos: caso activo, caso ya vinculado, caso de otra región (nada queda creado).
- R04 Referencia externa: se guarda; con RUN o con ambos campos se rechaza.
- R05 La referencia externa no llega a auditoría ni avisos; el código del caso anterior sí a la auditoría.
- R06 Cadena larga: referencia externa → Pía → Pía 2 → Pía 3, con vínculos agregados al editar.
- R07 Editar sin la sección de reingreso conserva el vínculo; con la sección vacía lo quita.
- R08 No se puede vincular un caso de la misma persona (evita ciclos).
- R09 Si se borra el caso anterior, el vínculo queda como referencia con su código.

### S. Alertas del panel de coordinación
Regla: una semana (7 días) sin bitácora genera "Alerta de seguimiento" en cualquier etapa. El panel muestra un
renglón por caso (desplegable) con el detalle de cada alerta; una nota de seguimiento cierra todas las del caso y no
reaparecen hasta 7 días después si el problema sigue. Solo coordinación de la región o administración las cierra.
- S01 Caso con 8 días sin bitácora y una actividad vencida: un grupo con sus 2 alertas, PER y desde cuándo; los casos cerrados no aparecen.
- S02 Coordinación de otra región no puede cerrarlas.
- S03 Una nota cierra las dos y no reaparecen al recargar el panel.
- S04 Una bitácora nueva saca al caso de la regla de 7 días; la actividad vencida vuelve a alertar pasada la semana.

### T. Suspender y retomar (pausa temporal)
Regla: coordinación de la región o administración suspende un caso activo con motivo obligatorio (botón "Suspender
caso"). Mientras dure, el PER no registra nada salvo el formulario de abandono, y no se generan alertas. Se retoma en
su misma etapa sin forzar ("Retomar caso"); los plazos de lo pendiente se corren lo que duró la pausa.
- T01 Sin motivo se rechaza; el PER no puede suspender; al suspender se cierran las alertas abiertas.
- T02 Suspendido: el PER no registra bitácoras ni actividades; no se generan alertas.
- T03 Suspendido no avanza ni egresa.
- T04 Retomar: misma etapa sin forzar, plazo corrido (ATRASADA vuelve a PENDIENTE) y días sin bitácora desde la reanudación.
- T05 Pausa que termina en deserción: el PER completa el formulario de abandono estando suspendido.

### I. Revisión de pantallas
- I01 Batería `scripts/probar-todo.ts --db respaldos/pruebas-flujo.db` (tipos, lint, unitarias, build y todas las pantallas por rol) sobre una copia.
- I02 Recorrido manual en el navegador como Admin, Coordinación y PER sobre la base con los casos de prueba.
