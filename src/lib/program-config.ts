/**
 * Parámetros operativos del programa que cambian por convenio, no por código.
 * Un solo lugar para editarlos en vez de literales repetidos por la app —
 * sin pantalla de configuración: esto se toca una vez por temporada, a mano.
 */

export const REGIONS = [
  { name: "Metropolitana", quota: 20 },
  { name: "Valparaíso", quota: 8 },
  { name: "Tarapacá", quota: 6 },
  { name: "Biobío", quota: 4 },
  { name: "Los Ríos", quota: 11 },
] as const;

export const REGION_NAMES = REGIONS.map((r) => r.name);

// Sesiones de Registro de Acompañamiento validadas antes de que la Evaluación Intermedia
// (Actividad 5) se desbloquee sola en Conexión. El coordinador puede habilitarla antes a mano
// si a su criterio ya corresponde — ver triggerIntermediateEvaluation en itinerary.service.ts.
export const MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION = 5;

// Actividad 4: la meta de cada objetivo se expresa como semana del acompañamiento (1 = primera).
export const MAX_PLAN_WEEK = 52;

/** Días sin bitácora registrada para que un caso activo genere una "Alerta de seguimiento" (cualquier etapa). */
export const DAYS_WITHOUT_SESSION_ALERT = 7;

/**
 * Tras cerrar una alerta con una nota de seguimiento, la misma alerta (mismo tipo y caso o actividad) no se vuelve
 * a crear antes de estos días aunque el problema siga. Pasado el plazo, si sigue, reaparece.
 */
export const ALERT_RESOLUTION_QUIET_DAYS = 7;

// Días sin supervisión técnica antes de que la dotación PER pase a amarillo/rojo
// en /coordinacion/supervisiones.
export const SUPERVISION_ALERT_DAYS = {
  YELLOW: 15,
  RED: 30,
} as const;

// Interruptor de los campos de texto obligatorios (textareas, motivos, enlaces, nombres libres).
// Apagado por defecto: ningún texto libre es obligatorio, ni en el formulario ni en el servidor.
// Para volver a exigirlos: NEXT_PUBLIC_REQUIRE_TEXT_FIELDS=true (se lee al construir la app).
// No afecta credenciales (login, alta de usuarios) ni selects, fechas, radios o números.
export const REQUIRE_TEXT_FIELDS = process.env.NEXT_PUBLIC_REQUIRE_TEXT_FIELDS === "true";
