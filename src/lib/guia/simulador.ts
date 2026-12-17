// Motor del sandbox de la guía. TypeScript puro: sin React, sin Prisma, sin server actions.
// Cada acción aplica la misma regla que el servicio real (ver docs/guia/reglas-verificadas.md, R#)
// y usa el mismo mensaje de error. Todo vive en memoria: nada de esto se guarda.
import {
  CLOSED_CASE_MESSAGE,
  CLOSED_CASE_TRANSITION_MESSAGE,
  CLOSURE_TASK_NOTE,
  SUSPENDED_CASE_MESSAGE,
  TASK_STATUSES_KEPT_ON_CLOSE,
  isCaseClosed,
} from "@/lib/case-status";
import { getSequentialStepsForStage, getStepByActivityKey, getStepsForStage, type CaseStage } from "@/lib/instrument-itinerary";
import { ReglaSim, falla } from "./regla";
import { aplicarIngreso, type AccionIngreso, type IngresoSim } from "./ingreso";
import {
  ALERT_RESOLUTION_QUIET_DAYS,
  DAYS_WITHOUT_SESSION_ALERT,
  MAX_PLAN_WEEK,
  MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION,
  REQUIRE_TEXT_FIELDS,
} from "@/lib/program-config";

// ───────────────────────── Tipos ─────────────────────────

export type RolSim = "PER" | "COORDINATOR";
export type EstadoCaso = "VINCULACION" | "CONEXION" | "FINALIZACION" | "EGRESO" | "RETIRO_VOLUNTARIO" | "DESERCION" | "SUSPENDIDA";
export type EstadoActividad =
  | "PENDIENTE"
  | "EN_CURSO"
  | "ENVIADA"
  | "EN_REVISION"
  | "VALIDADA"
  | "DEVUELTA"
  | "NO_APLICA"
  | "CANCELADA"
  | "ATRASADA";
export type TipoAlerta =
  | "CASO_SIN_SESION"
  | "TAREA_ATRASADA"
  | "PER_NO_HABILITADO"
  | "INSTRUMENTO_PENDIENTE_VALIDACION"
  | "CASO_ETAPA_ESTANCADA";
export type SeveridadAlerta = "CRITICA" | "ALTA" | "MEDIA" | "INFO";
/** CERRADA = cerrada por el sistema (suspensión o cierre del caso). RESUELTA = cerrada con nota; esa sí activa el silencio (R59). */
export type EstadoAlerta = "ABIERTA" | "RESUELTA" | "CERRADA";

export interface EventoSim {
  por: "PER" | "COORDINATOR" | "SISTEMA";
  de: string;
  a: string;
  nota?: string;
  fecha: string;
}

export interface ActividadSim {
  activityKey: string;
  stage: CaseStage;
  status: EstadoActividad;
  contenido?: Record<string, unknown>;
  notaDevolucion?: string;
  /** AAAA-MM-DD */
  vence?: string;
  /** Última vez que cambió de estado (AAAA-MM-DD). */
  actualizada: string;
  /** Estuvo validada y se reabrió (R25). */
  reabierta?: boolean;
  /** CRITICA para lo obligatorio; MEDIA para lo opcional. */
  prioridad: "CRITICA" | "MEDIA";
  asignadoA: string;
  eventos: EventoSim[];
}

export interface BitacoraSim {
  id: string;
  numero: number;
  fecha: string;
  status: "ENVIADA" | "VALIDADA" | "DEVUELTA";
  ambitos: string[];
  asistencia: "REALIZADA" | "NO_REALIZADA";
  perId: string;
  notaDevolucion?: string;
}

export interface AlertaSim {
  id: string;
  type: TipoAlerta;
  severity: SeveridadAlerta;
  status: EstadoAlerta;
  detalle: string;
  /** Clave de lo que la origina (actividad, caso o PER): sirve para no repetir la alerta. */
  clave: string;
  creada: string;
  actualizada: string;
  nota?: string;
}

export interface CasoSim {
  code: string;
  alias: string;
  status: EstadoCaso;
  stage: CaseStage;
  inicio: string;
  /** Equivale a stageEnteredAt: se renueva al cambiar de etapa, suspender y retomar. */
  etapaDesde: string;
  /** Fecha de la última bitácora validada y realizada. */
  ultimaBitacora?: string;
  reanudadoEl?: string;
  cierreEl?: string;
  perActual: string;
  actividades: ActividadSim[];
  bitacoras: BitacoraSim[];
  alertas: AlertaSim[];
  historial: string[];
  casoAnterior?: string;
}

export interface PerSim {
  id: string;
  nombre: string;
  activo: boolean;
  region: string;
}

export interface MensajeSim {
  tipo: "ok" | "error";
  texto: string;
}

export interface EstadoSandbox {
  /** Quién actúa ahora. */
  rol: RolSim;
  /** Cuál de los PER simula el usuario cuando actúa como PER. */
  perUsuario: string;
  regionCaso: string;
  pers: PerSim[];
  /** AAAA-MM-DD */
  hoy: string;
  caso: CasoSim;
  /** Recorridos completos: el usuario actúa como PER y como coordinación a la vez. */
  ambosRoles?: boolean;
  /** Solo en los ejercicios de registro de ingresos. */
  ingreso?: IngresoSim;
  mensajes: MensajeSim[];
  /** Resultado de la última acción: lo usan las acciones inyectadas en los componentes reales. */
  resultado: { ok: boolean; texto?: string };
  /** Contador interno para ids. */
  contador: number;
  escenarioId: string;
}

export const REGION_SIM = "Región Ejemplo";
export const PERS_SIM: PerSim[] = [
  { id: "per-a", nombre: "PER Ejemplo A", activo: true, region: REGION_SIM },
  { id: "per-b", nombre: "PER Ejemplo B", activo: true, region: REGION_SIM },
  { id: "per-c", nombre: "PER Ejemplo C (inactivo)", activo: false, region: REGION_SIM },
  { id: "per-d", nombre: "PER Ejemplo D (otra región)", activo: true, region: "Otra región" },
];

/** Plazo con el que se desbloquea una actividad (el real viene de cada instrumento; 15 es el valor por defecto del servicio). */
export const PLAZO_ACTIVIDAD_DIAS = 15;
/** Plazo del formulario de abandono (valor por defecto del servicio). */
export const PLAZO_ABANDONO_DIAS = 7;
/** Días en estado enviado sin validar antes de la alerta (R57). */
export const DIAS_VALIDACION_PENDIENTE = 5;
/** Días en la etapa sin iniciar la actividad actual antes de la alerta (R58). */
export const DIAS_ETAPA_ESTANCADA: Record<string, number> = { VINCULACION: 10, CONEXION: 14, FINALIZACION: 10 };

const ACTIVOS: EstadoCaso[] = ["VINCULACION", "CONEXION", "FINALIZACION"];
const RESUELTA_O_NO_APLICA: EstadoActividad[] = ["VALIDADA", "NO_APLICA"];
const SEVERIDAD_ORDEN: Record<string, number> = { CRITICA: 0, ALTA: 1, MEDIA: 2, INFO: 3 };

// ───────────────────────── Fechas ─────────────────────────

const DIA_MS = 24 * 60 * 60 * 1000;
const aMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const sumarDias = (iso: string, n: number) => new Date(aMs(iso) + n * DIA_MS).toISOString().slice(0, 10);
export const diasEntre = (desde: string, hasta: string) => Math.floor((aMs(hasta) - aMs(desde)) / DIA_MS);
/** Igual que toLocaleDateString("es-CL"): día-mes-año sin ceros a la izquierda. */
export function formatoDia(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d}-${m}-${a}`;
}

// ───────────────────────── Acciones ─────────────────────────

export type AccionSim =
  // PER
  | { tipo: "enviarActividad"; activityKey: string; contenido?: Record<string, unknown> }
  | { tipo: "guardarBorrador"; activityKey: string; contenido?: Record<string, unknown> }
  | { tipo: "registrarBitacora"; fecha?: string; ambitos?: string[]; asistencia?: "REALIZADA" | "NO_REALIZADA"; borradorOffline?: boolean }
  | { tipo: "reenviarBitacora"; id: string }
  | { tipo: "completarAbandono"; kind?: "PA" | "PER"; contenido?: Record<string, unknown> }
  // Coordinación
  | { tipo: "validar"; activityKey: string; nota?: string }
  | { tipo: "devolver"; activityKey: string; nota: string }
  | { tipo: "pedirCorreccion"; activityKey: string; nota: string }
  | { tipo: "reabrirValidacion"; activityKey: string; nota: string }
  | { tipo: "marcarNoAplica"; activityKey: string; nota?: string }
  | { tipo: "validarBitacora"; id: string }
  | { tipo: "devolverBitacora"; id: string; nota: string }
  | { tipo: "habilitarIntermedia" }
  | { tipo: "avanzarEtapa"; a: "CONEXION" | "FINALIZACION" | "EGRESO"; forzar?: boolean; motivo?: string }
  | { tipo: "suspender"; motivo: string }
  | { tipo: "retomar" }
  | { tipo: "iniciarRetiro" }
  | { tipo: "cancelarRetiro" }
  | { tipo: "cerrarCaso"; estado: "EGRESO" | "RETIRO_VOLUNTARIO" | "DESERCION"; forzar?: boolean; motivo?: string }
  | { tipo: "cerrarAlertas"; nota: string }
  | { tipo: "reasignar"; perId: string; motivo?: string }
  // Mundo
  | { tipo: "avanzarDias"; n: number }
  | { tipo: "cambiarRol"; rol: RolSim }
  | { tipo: "cambiarPerUsuario"; perId: string }
  | { tipo: "ingreso"; accion: AccionIngreso }
  /** Ejecuta otra acción como si la hiciera ese rol (para "Simular que coordinación valida"). */
  | { tipo: "como"; rol: RolSim; accion: AccionSim };


const MSG_NO_AUTORIZADO = "No autorizado para operar casos de esta región";
const MSG_SOLO_PER = "Esta acción la hace el PER del caso.";

// ── utilidades de caso ──

function nuevoId(e: EstadoSandbox, prefijo: string): string {
  e.contador += 1;
  return `${prefijo}${e.contador}`;
}

function actividad(c: CasoSim, key: string): ActividadSim | undefined {
  return c.actividades.find((a) => a.activityKey === key);
}
function actividadOFalla(c: CasoSim, key: string): ActividadSim {
  return actividad(c, key) ?? falla("Tarea no encontrada");
}

function cambiarEstado(e: EstadoSandbox, a: ActividadSim, nuevo: EstadoActividad, por: EventoSim["por"], nota?: string) {
  a.eventos.push({ por, de: a.status, a: nuevo, nota, fecha: e.hoy });
  a.status = nuevo;
  a.actualizada = e.hoy;
}

function crearActividad(e: EstadoSandbox, c: CasoSim, key: string, nota: string): ActividadSim {
  const paso = getStepByActivityKey(key) ?? falla("Paso de itinerario no encontrado en el catálogo");
  const abandono = paso.triggerCondition === "ON_WITHDRAWAL";
  const nueva: ActividadSim = {
    activityKey: key,
    stage: paso.stage,
    status: "PENDIENTE",
    vence: sumarDias(e.hoy, abandono ? PLAZO_ABANDONO_DIAS : PLAZO_ACTIVIDAD_DIAS),
    actualizada: e.hoy,
    prioridad: paso.optional ? "MEDIA" : "CRITICA",
    asignadoA: c.perActual,
    eventos: [{ por: "SISTEMA", de: "NONE", a: "PENDIENTE", nota, fecha: e.hoy }],
  };
  c.actividades.push(nueva);
  return nueva;
}

/** R22: materializa solo el primer paso secuencial de la etapa que aún no está resuelto. */
function desbloquear(e: EstadoSandbox, c: CasoSim) {
  const validadas = c.bitacoras.filter((b) => b.status === "VALIDADA").length;
  for (const paso of getSequentialStepsForStage(c.stage)) {
    const existente = actividad(c, paso.activityKey);
    if (existente && RESUELTA_O_NO_APLICA.includes(existente.status)) continue;
    if (existente) return;
    if (paso.activityKey === "ACTIVIDAD_5_INTERMEDIA" && validadas < MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION) return;
    crearActividad(e, c, paso.activityKey, `Paso de itinerario desbloqueado: ${paso.activityKey}`);
    return;
  }
}

/** La Actividad 4 original no se edita cuando ya hay una reformulación enviada o validada (R28). */
function planReformulado(c: CasoSim): boolean {
  const r = actividad(c, "REFORMULAR_ACTIVIDAD_4");
  return !!r && ["ENVIADA", "EN_REVISION", "VALIDADA"].includes(r.status);
}

function exigirRol(e: EstadoSandbox, rol: RolSim) {
  // En los recorridos completos el usuario hace los dos papeles: no se exige el rol.
  if (e.rol === rol || e.ambosRoles) return;
  falla(rol === "PER" ? MSG_SOLO_PER : MSG_NO_AUTORIZADO);
}

function validarCampos(key: string, contenido: Record<string, unknown> | undefined) {
  const paso = getStepByActivityKey(key);
  if (!paso?.fields || !contenido) return;
  for (const campo of paso.fields) {
    // Los textos libres solo son obligatorios con REQUIRE_TEXT_FIELDS (R14); las fechas siempre.
    const exigido = campo.required && (campo.type === "date" || REQUIRE_TEXT_FIELDS);
    if (!exigido) continue;
    const valor = contenido[campo.key];
    if (valor === undefined || valor === null || String(valor).trim() === "") {
      falla(`El campo "${campo.label}" es obligatorio`);
    }
  }
  // Actividad 4 y su reformulación: semana de cada objetivo entre 1 y MAX_PLAN_WEEK (R9).
}

function validarSemanas(contenido: Record<string, unknown> | undefined) {
  // El formulario de la Actividad 4 envía { goals: [{ ..., targetWeek }] }.
  const objetivos = contenido?.goals;
  if (!Array.isArray(objetivos)) return;
  for (const o of objetivos as Array<{ targetWeek?: unknown }>) {
    if (o.targetWeek === undefined || o.targetWeek === null || o.targetWeek === "") continue; // semana vacía es válida
    const n = Number(o.targetWeek);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PLAN_WEEK) falla(`La semana debe ser un número entre 1 y ${MAX_PLAN_WEEK}`);
  }
}

/** Reglas comunes de caso cerrado/suspendido para lo que escribe el PER (R17, R18, R41). */
function exigirCasoAbierto(c: CasoSim, key?: string) {
  if (isCaseClosed(c.status)) falla(CLOSED_CASE_MESSAGE);
  if (c.status === "SUSPENDIDA" && key !== "FORMULARIO_ABANDONO_PA") falla(SUSPENDED_CASE_MESSAGE);
}

// ── PER ──

function enviarActividad(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "enviarActividad" }>) {
  exigirRol(e, "PER");
  const act = actividadOFalla(c, a.activityKey);
  if (act.asignadoA !== e.perUsuario) falla("La tarea no está asignada al PER autenticado");
  exigirCasoAbierto(c, a.activityKey);
  if (["CANCELADA", "NO_APLICA"].includes(act.status)) falla("Esta actividad ya no admite cambios.");
  if (a.activityKey === "ACTIVIDAD_4_PLANIFICACION" && ["ENVIADA", "VALIDADA"].includes(act.status) && planReformulado(c)) {
    falla("Esta actividad fue reformulada: la versión anterior ya no se edita.");
  }
  const contenido = { ...(act.contenido ?? {}), ...(a.contenido ?? {}) };
  validarCampos(a.activityKey, contenido);
  validarSemanas(contenido);
  if (act.status === "VALIDADA") act.reabierta = true; // el PER edita una validada: vuelve a revisión (K04)
  act.contenido = contenido;
  act.notaDevolucion = undefined;
  cambiarEstado(e, act, "ENVIADA", "PER");
  c.historial.push(`El PER envió «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
}

function guardarBorrador(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "guardarBorrador" }>) {
  exigirRol(e, "PER");
  const act = actividadOFalla(c, a.activityKey);
  if (act.asignadoA !== e.perUsuario) falla("La tarea no está asignada al PER autenticado");
  exigirCasoAbierto(c, a.activityKey);
  if (["CANCELADA", "NO_APLICA"].includes(act.status)) falla("Esta actividad ya no admite cambios.");
  // Texto propio del sandbox: el servicio real no tiene "borrador en el servidor" (vive en el celular del PER).
  if (["ENVIADA", "EN_REVISION", "VALIDADA"].includes(act.status)) falla("Esta actividad ya fue enviada.");
  act.contenido = { ...(act.contenido ?? {}), ...(a.contenido ?? {}) };
  if (["PENDIENTE", "ATRASADA"].includes(act.status)) cambiarEstado(e, act, "EN_CURSO", "PER", "Borrador guardado");
  c.historial.push(`El PER guardó un borrador de «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
}

function registrarBitacora(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "registrarBitacora" }>) {
  exigirRol(e, "PER");
  if (e.perUsuario !== c.perActual) falla("El caso no está asignado al PER autenticado");
  const fecha = a.fecha ?? e.hoy;
  // R48: un borrador hecho sin conexión entra si la sesión fue hasta el día del cierre.
  if (isCaseClosed(c.status)) {
    if (!a.borradorOffline || fecha > (c.cierreEl ?? e.hoy)) falla(CLOSED_CASE_MESSAGE);
  }
  if (c.status === "SUSPENDIDA") falla(SUSPENDED_CASE_MESSAGE);
  const numero = c.bitacoras.length + 1;
  c.bitacoras.push({
    id: nuevoId(e, "b"),
    numero,
    fecha,
    status: "ENVIADA",
    ambitos: a.ambitos ?? [],
    asistencia: a.asistencia ?? "REALIZADA",
    perId: c.perActual,
  });
  c.historial.push(`El PER registró la bitácora #${numero}.`);
}

function reenviarBitacora(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "reenviarBitacora" }>) {
  exigirRol(e, "PER");
  const b = c.bitacoras.find((x) => x.id === a.id) ?? falla("Registro de sesión no encontrado");
  exigirCasoAbierto(c);
  if (b.perId !== e.perUsuario && c.perActual !== e.perUsuario) falla("El caso no está asignado al PER autenticado");
  b.status = "ENVIADA";
  b.notaDevolucion = undefined;
  c.historial.push(`El PER reenvió la bitácora #${b.numero}.`);
}

function completarAbandono(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "completarAbandono" }>) {
  const key = a.kind === "PER" ? "FORMULARIO_ABANDONO_PER" : "FORMULARIO_ABANDONO_PA";
  enviarActividad(e, c, { tipo: "enviarActividad", activityKey: key, contenido: a.contenido });
}

// ── Coordinación: revisión ──

function validar(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "validar" }>) {
  exigirRol(e, "COORDINATOR");
  const act = actividadOFalla(c, a.activityKey);
  if (!["ENVIADA", "EN_REVISION"].includes(act.status)) falla("Solo se puede validar una actividad enviada por el PER.");
  cambiarEstado(e, act, "VALIDADA", "COORDINATOR", a.nota);
  c.historial.push(`Coordinación validó «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
  desbloquear(e, c);
}

function devolver(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "devolver" }>) {
  exigirRol(e, "COORDINATOR");
  const act = actividadOFalla(c, a.activityKey);
  // La pantalla de validación solo ofrece «Devolver» sobre una actividad enviada.
  if (!["ENVIADA", "EN_REVISION"].includes(act.status)) falla("Solo se puede devolver una actividad enviada por el PER.");
  act.notaDevolucion = a.nota.trim() || "Devuelto para correcciones";
  cambiarEstado(e, act, "DEVUELTA", "COORDINATOR", act.notaDevolucion);
  c.historial.push(`Coordinación devolvió «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
}

function pedirCorreccion(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "pedirCorreccion" }>) {
  exigirRol(e, "COORDINATOR");
  const texto = a.nota.trim();
  if (!texto) falla("Escribe qué hay que corregir.");
  const act = actividadOFalla(c, a.activityKey);
  if (a.activityKey === "ACTIVIDAD_4_PLANIFICACION" && planReformulado(c)) {
    falla("Esta actividad fue reformulada: la versión anterior ya no se edita.");
  }
  if (act.status === "VALIDADA") {
    act.reabierta = true;
    act.notaDevolucion = `Edición solicitada tras validar: ${texto}`;
    cambiarEstado(e, act, "DEVUELTA", "COORDINATOR", act.notaDevolucion);
  } else if (act.status === "ENVIADA") {
    act.notaDevolucion = texto;
    cambiarEstado(e, act, "DEVUELTA", "COORDINATOR", texto);
  } else {
    falla("Solo se puede pedir una corrección de una actividad enviada o validada.");
  }
  c.historial.push(`Coordinación pidió una corrección en «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
}

function reabrirValidacion(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "reabrirValidacion" }>) {
  exigirRol(e, "COORDINATOR");
  const texto = a.nota.trim();
  if (!texto) falla("Escribe el motivo de la corrección.");
  const act = actividadOFalla(c, a.activityKey);
  if (act.status !== "VALIDADA") falla("Solo se puede corregir una actividad validada.");
  if (a.activityKey === "ACTIVIDAD_4_PLANIFICACION" && planReformulado(c)) {
    falla("Esta actividad fue reformulada: la versión anterior ya no se edita.");
  }
  act.reabierta = true;
  cambiarEstado(e, act, "ENVIADA", "COORDINATOR", `Validación revertida: ${texto}`);
  c.historial.push(`Coordinación volvió a revisión «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}».`);
}

function marcarNoAplica(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "marcarNoAplica" }>) {
  exigirRol(e, "COORDINATOR");
  const act = actividadOFalla(c, a.activityKey);
  // El servicio no valida el estado de origen; el sandbox no deja pisar lo ya resuelto.
  if (["CANCELADA", "NO_APLICA", "VALIDADA"].includes(act.status)) falla("Esta actividad ya no admite cambios.");
  cambiarEstado(e, act, "NO_APLICA", "COORDINATOR", a.nota);
  c.historial.push(`Coordinación marcó «${getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}» como No aplica.`);
  desbloquear(e, c);
}

function validarBitacora(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "validarBitacora" }>) {
  exigirRol(e, "COORDINATOR");
  const b = c.bitacoras.find((x) => x.id === a.id) ?? falla("Registro de sesión no encontrado");
  b.status = "VALIDADA";
  if (b.asistencia === "REALIZADA" && (!c.ultimaBitacora || b.fecha > c.ultimaBitacora)) c.ultimaBitacora = b.fecha;
  c.historial.push(`Coordinación validó la bitácora #${b.numero}.`);
  desbloquear(e, c); // la 5.ª validada desbloquea la evaluación intermedia (R52)
}

function devolverBitacora(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "devolverBitacora" }>) {
  exigirRol(e, "COORDINATOR");
  const b = c.bitacoras.find((x) => x.id === a.id) ?? falla("Registro de sesión no encontrado");
  b.status = "DEVUELTA";
  b.notaDevolucion = a.nota;
  c.historial.push(`Coordinación devolvió la bitácora #${b.numero}.`);
}

function habilitarIntermedia(e: EstadoSandbox, c: CasoSim) {
  exigirRol(e, "COORDINATOR");
  if (c.stage !== "CONEXION") falla("La Evaluación Intermedia solo se puede habilitar durante la etapa Conexión");
  if (actividad(c, "ACTIVIDAD_5_INTERMEDIA")) falla("La Evaluación Intermedia ya está habilitada para este caso");
  crearActividad(e, c, "ACTIVIDAD_5_INTERMEDIA", "Paso de itinerario desbloqueado: ACTIVIDAD_5_INTERMEDIA");
  c.historial.push("Coordinación habilitó la Evaluación Intermedia antes de tiempo.");
}

// ── Coordinación: etapas y estado del caso ──

/** R32: pasos de la etapa actual que faltan para avanzar, más lo reabierto de etapas anteriores. */
export function pasosQueFaltan(c: CasoSim) {
  const faltan = getStepsForStage(c.stage)
    .filter((s) => s.countsTowardStageGate)
    .filter((s) => {
      const t = actividad(c, s.activityKey);
      return !(t && RESUELTA_O_NO_APLICA.includes(t.status));
    });
  for (const t of c.actividades) {
    if (!t.reabierta || ["VALIDADA", "NO_APLICA", "CANCELADA"].includes(t.status)) continue;
    const paso = getStepByActivityKey(t.activityKey);
    if (paso && paso.stage !== c.stage && paso.triggerCondition === "SEQUENTIAL" && !faltan.some((f) => f.activityKey === paso.activityKey)) {
      faltan.push(paso);
    }
  }
  return faltan;
}

function cerrarTrabajoPendiente(e: EstadoSandbox, c: CasoSim, estado: string, por: EventoSim["por"]) {
  const nota = CLOSURE_TASK_NOTE[estado] ?? "Cerrada por cierre del caso";
  for (const t of c.actividades) {
    if (TASK_STATUSES_KEPT_ON_CLOSE.includes(t.status)) continue;
    cambiarEstado(e, t, "CANCELADA", por, nota);
  }
  for (const al of c.alertas) {
    if (al.status !== "ABIERTA") continue;
    al.status = "CERRADA";
    al.nota = `Caso cerrado: ${nota.toLowerCase()}`;
    al.actualizada = e.hoy;
  }
  c.cierreEl = e.hoy;
}

const ORDEN_ESTADO: Record<string, number> = { VINCULACION: 0, CONEXION: 1, FINALIZACION: 2, EGRESO: 3 };

function transicion(e: EstadoSandbox, c: CasoSim, hacia: EstadoCaso, motivo: string, forzar: boolean) {
  exigirRol(e, "COORDINATOR");
  if (isCaseClosed(c.status)) falla(CLOSED_CASE_TRANSITION_MESSAGE);
  if (c.status === "SUSPENDIDA" && ![c.stage, "RETIRO_VOLUNTARIO", "DESERCION"].includes(hacia)) {
    falla("El caso está suspendido: retómalo antes de cambiar su etapa o egresarlo.");
  }
  const retomando = c.status === "SUSPENDIDA" && hacia === c.stage;
  if (!retomando && ["CONEXION", "FINALIZACION", "EGRESO"].includes(hacia)) {
    // Avanzar es ir a un estado posterior (el servicio real no lo exige; la pantalla solo ofrece el siguiente).
    if ((ORDEN_ESTADO[hacia] ?? 0) <= (ORDEN_ESTADO[c.status] ?? 0)) falla("Solo se puede avanzar a una etapa posterior.");
    const faltan = pasosQueFaltan(c);
    if (faltan.length > 0) {
      if (!forzar) {
        falla(
          `Bloqueo de avance de etapa: faltan instrumentos por validar (${faltan.map((s) => s.title).join("; ")}). Puedes forzar el avance indicando un motivo.`
        );
      }
      if (REQUIRE_TEXT_FIELDS && !motivo.trim()) falla("Forzar el avance de etapa requiere un motivo.");
      c.historial.push(
        `AVANCE FORZADO a ${hacia} (queda en auditoría)${motivo.trim() ? `. Motivo: ${motivo.trim()}` : ""}. Faltaban: ${faltan.map((s) => s.activityKey).join(", ")}.`
      );
    }
  }
  if (["RETIRO_VOLUNTARIO", "DESERCION"].includes(hacia)) {
    const pa = actividad(c, "FORMULARIO_ABANDONO_PA");
    if (!pa || pa.status !== "VALIDADA") {
      falla("Se requiere completar y validar el Formulario de Abandono — Persona Acompañada antes de confirmar el retiro.");
    }
  }

  const etapaAnterior = c.stage;
  const eraSuspendida = c.status === "SUSPENDIDA";
  const pausaDias = eraSuspendida ? diasEntre(c.etapaDesde, e.hoy) : 0;
  const estadoAnterior = c.status;
  c.status = hacia;
  if (["VINCULACION", "CONEXION", "FINALIZACION"].includes(hacia)) c.stage = hacia as CaseStage;
  c.etapaDesde = e.hoy;
  c.historial.push(`Estado del caso: ${estadoAnterior} → ${hacia}.`);

  if (c.stage !== etapaAnterior && ACTIVOS.includes(hacia)) desbloquear(e, c);

  if (hacia === "SUSPENDIDA") {
    for (const al of c.alertas) {
      if (al.status === "ABIERTA") Object.assign(al, { status: "CERRADA", nota: "Caso suspendido", actualizada: e.hoy });
    }
  }
  if (retomando) {
    c.reanudadoEl = e.hoy;
    for (const t of c.actividades) {
      if (!["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"].includes(t.status) || !t.vence) continue;
      t.vence = sumarDias(t.vence, pausaDias);
      if (t.status === "ATRASADA" && t.vence > e.hoy) cambiarEstado(e, t, "PENDIENTE", "COORDINATOR", "Plazo recalculado al retomar el caso");
    }
  }
  if (isCaseClosed(hacia)) cerrarTrabajoPendiente(e, c, hacia, "COORDINATOR");
}

function avanzarEtapa(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "avanzarEtapa" }>) {
  transicion(e, c, a.a, a.motivo ?? "", !!a.forzar);
}

function suspender(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "suspender" }>) {
  exigirRol(e, "COORDINATOR");
  if (isCaseClosed(c.status)) falla(CLOSED_CASE_TRANSITION_MESSAGE);
  if (!ACTIVOS.includes(c.status)) falla("Solo se puede suspender un caso activo.");
  if (!a.motivo.trim()) falla("Suspender el caso requiere un motivo.");
  transicion(e, c, "SUSPENDIDA", a.motivo, false);
  c.historial.push(`Motivo de la suspensión: ${a.motivo.trim()}.`);
}

function retomar(e: EstadoSandbox, c: CasoSim) {
  exigirRol(e, "COORDINATOR");
  if (c.status !== "SUSPENDIDA") {
    if (isCaseClosed(c.status)) falla(CLOSED_CASE_TRANSITION_MESSAGE);
    falla("El caso no está suspendido."); // texto propio del sandbox: la pantalla solo muestra «Retomar» en casos suspendidos
  }
  transicion(e, c, c.stage, "", false);
}

function iniciarRetiro(e: EstadoSandbox, c: CasoSim) {
  exigirRol(e, "COORDINATOR");
  if (isCaseClosed(c.status)) falla(CLOSED_CASE_MESSAGE);
  for (const key of ["FORMULARIO_ABANDONO_PA", "FORMULARIO_ABANDONO_PER"]) {
    if (!actividad(c, key)) crearActividad(e, c, key, `Paso de itinerario desbloqueado: ${key}`);
  }
  c.historial.push("Coordinación inició el retiro: el PER debe completar el formulario de abandono.");
}

function cancelarRetiro(e: EstadoSandbox, c: CasoSim) {
  exigirRol(e, "COORDINATOR");
  if (isCaseClosed(c.status)) falla("El retiro ya fue registrado; no se puede cancelar desde aquí.");
  const antes = c.actividades.length;
  c.actividades = c.actividades.filter((t) => getStepByActivityKey(t.activityKey)?.triggerCondition !== "ON_WITHDRAWAL");
  if (c.actividades.length === antes) falla("Este caso no tiene un retiro iniciado.");
  c.historial.push("Coordinación canceló el inicio del retiro: el caso queda como estaba.");
}

function cerrarCaso(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "cerrarCaso" }>) {
  transicion(e, c, a.estado, a.motivo ?? "", !!a.forzar);
}

function cerrarAlertas(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "cerrarAlertas" }>) {
  exigirRol(e, "COORDINATOR");
  const abiertas = c.alertas.filter((x) => x.status === "ABIERTA");
  if (abiertas.length === 0) falla("No hay alertas abiertas para cerrar");
  for (const al of abiertas) Object.assign(al, { status: "RESUELTA", nota: a.nota, actualizada: e.hoy });
  c.historial.push(`Coordinación cerró ${abiertas.length} alerta(s) con una nota de seguimiento.`);
}

function reasignar(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "reasignar" }>) {
  exigirRol(e, "COORDINATOR");
  if (isCaseClosed(c.status)) falla("No se puede reasignar un caso ya cerrado");
  if (a.perId === c.perActual) falla("El caso ya está asignado a ese PER");
  if (REQUIRE_TEXT_FIELDS && !(a.motivo ?? "").trim()) falla("La reasignación requiere un motivo");
  const nuevo = e.pers.find((p) => p.id === a.perId) ?? falla("PER de destino no encontrado");
  if (nuevo.region !== e.regionCaso) falla("El PER de destino no pertenece a la región del caso");
  if (!nuevo.activo) falla("No se puede reasignar a un PER inactivo");
  const anterior = c.perActual;
  c.perActual = nuevo.id;
  // Las actividades siguen al caso; las bitácoras conservan a su autor (R64).
  for (const t of c.actividades) if (t.asignadoA === anterior) t.asignadoA = nuevo.id;
  c.historial.push(`Caso reasignado de ${nombrePer(e, anterior)} a ${nuevo.nombre}.`);
}

const nombrePer = (e: EstadoSandbox, id: string) => e.pers.find((p) => p.id === id)?.nombre ?? id;

// ───────────────────────── Reloj y alertas ─────────────────────────

/** R59: ¿ya está atendida? Hay una abierta igual, o una igual se resolvió con nota hace menos de ALERT_RESOLUTION_QUIET_DAYS días. */
function yaAtendida(c: CasoSim, type: TipoAlerta, clave: string, hoy: string): boolean {
  return c.alertas.some(
    (al) =>
      al.type === type &&
      al.clave === clave &&
      (al.status === "ABIERTA" || (al.status === "RESUELTA" && diasEntre(al.actualizada, hoy) < ALERT_RESOLUTION_QUIET_DAYS))
  );
}

function crearAlerta(e: EstadoSandbox, c: CasoSim, type: TipoAlerta, severity: SeveridadAlerta, clave: string, detalle: string) {
  c.alertas.push({ id: nuevoId(e, "a"), type, severity, status: "ABIERTA", detalle, clave, creada: e.hoy, actualizada: e.hoy });
}

/** Las 5 reglas de `checkAllAlertRules` (R54-R58) sobre el caso del sandbox. */
export function evaluarAlertas(e: EstadoSandbox, c: CasoSim) {
  const hoy = e.hoy;
  const titulo = (key: string) => getStepByActivityKey(key)?.title ?? key;

  // Regla 1: días sin bitácora (R54).
  if (ACTIVOS.includes(c.status)) {
    const ultima = c.ultimaBitacora ?? c.inicio;
    const base = c.reanudadoEl && c.reanudadoEl > ultima ? c.reanudadoEl : ultima;
    const dias = diasEntre(base, hoy);
    if (dias >= DAYS_WITHOUT_SESSION_ALERT && !yaAtendida(c, "CASO_SIN_SESION", c.code, hoy)) {
      const detalle = c.ultimaBitacora
        ? `Sin bitácora desde el ${formatoDia(base)} (${dias} días)`
        : `Sin ninguna bitácora desde el inicio, ${formatoDia(base)} (${dias} días)`;
      crearAlerta(e, c, "CASO_SIN_SESION", c.status === "VINCULACION" ? "ALTA" : "MEDIA", c.code, detalle);
    }
  }

  // Regla 2: actividades vencidas (R55). No aplica a casos cerrados ni suspendidos.
  const sinAtrasos = isCaseClosed(c.status) || c.status === "SUSPENDIDA";
  if (!sinAtrasos) {
    for (const t of c.actividades) {
      if (!t.vence || t.vence >= hoy || ["VALIDADA", "ENVIADA", "CANCELADA", "NO_APLICA"].includes(t.status)) continue;
      if (t.status !== "ATRASADA") cambiarEstado(e, t, "ATRASADA", "SISTEMA", "Vencimiento detectado por el sistema");
      if (!yaAtendida(c, "TAREA_ATRASADA", t.activityKey, hoy)) {
        crearAlerta(e, c, "TAREA_ATRASADA", t.prioridad === "CRITICA" ? "CRITICA" : "ALTA", t.activityKey, `"${titulo(t.activityKey)}" vencida desde el ${formatoDia(t.vence)}`);
      }
    }
  }

  // Regla 3: actividad crítica pendiente con el PER inactivo (R56).
  if (!sinAtrasos) {
    for (const t of c.actividades) {
      const per = e.pers.find((p) => p.id === t.asignadoA);
      if (!per || per.activo || t.prioridad !== "CRITICA" || ["VALIDADA", "CANCELADA", "NO_APLICA"].includes(t.status)) continue;
      if (!yaAtendida(c, "PER_NO_HABILITADO", per.id, hoy)) {
        crearAlerta(e, c, "PER_NO_HABILITADO", "CRITICA", per.id, `PER inactivo con "${titulo(t.activityKey)}" pendiente`);
      }
    }
  }

  // Regla 4: enviada y sin validar hace demasiado (R57). El servicio no filtra por estado del caso.
  for (const t of c.actividades) {
    if (t.status !== "ENVIADA" || diasEntre(t.actualizada, hoy) <= DIAS_VALIDACION_PENDIENTE) continue;
    if (!yaAtendida(c, "INSTRUMENTO_PENDIENTE_VALIDACION", t.activityKey, hoy)) {
      crearAlerta(e, c, "INSTRUMENTO_PENDIENTE_VALIDACION", "ALTA", t.activityKey, `"${titulo(t.activityKey)}" enviada el ${formatoDia(t.actualizada)} y sin validar`);
    }
  }

  // Regla 5: etapa estancada, con la actividad actual aún PENDIENTE (R58).
  if (ACTIVOS.includes(c.status)) {
    const limite = DIAS_ETAPA_ESTANCADA[c.status] ?? 14;
    if (diasEntre(c.etapaDesde, hoy) > limite && c.actividades.some((t) => t.status === "PENDIENTE") && !yaAtendida(c, "CASO_ETAPA_ESTANCADA", c.code, hoy)) {
      const etapa = { VINCULACION: "Vinculación", CONEXION: "Conexión", FINALIZACION: "Finalización" }[c.stage];
      crearAlerta(e, c, "CASO_ETAPA_ESTANCADA", "MEDIA", c.code, `En ${etapa} desde el ${formatoDia(c.etapaDesde)} sin iniciar la actividad actual`);
    }
  }
}

function avanzarDias(e: EstadoSandbox, c: CasoSim, a: Extract<AccionSim, { tipo: "avanzarDias" }>) {
  if (!Number.isInteger(a.n) || a.n < 1) falla("Elige cuántos días quieres avanzar (1 o más).");
  e.hoy = sumarDias(e.hoy, a.n);
  const antes = c.alertas.length;
  evaluarAlertas(e, c);
  const nuevas = c.alertas.length - antes;
  c.historial.push(`Pasaron ${a.n} día(s): hoy es ${formatoDia(e.hoy)}${nuevas ? ` y nacieron ${nuevas} alerta(s)` : ""}.`);
}

/** Alertas abiertas del caso, de la más grave a la menos grave (R61). */
export function alertasAbiertas(c: CasoSim): AlertaSim[] {
  return c.alertas.filter((a) => a.status === "ABIERTA").sort((x, y) => (SEVERIDAD_ORDEN[x.severity] ?? 9) - (SEVERIDAD_ORDEN[y.severity] ?? 9));
}

// ───────────────────────── Reducer ─────────────────────────

const TEXTO_OK: Partial<Record<AccionSim["tipo"], string>> = {
  enviarActividad: "Actividad enviada a coordinación.",
  guardarBorrador: "Borrador guardado.",
  registrarBitacora: "Bitácora registrada.",
  reenviarBitacora: "Bitácora reenviada.",
  completarAbandono: "Formulario de abandono enviado.",
  validar: "Actividad validada.",
  devolver: "Actividad devuelta al PER.",
  pedirCorreccion: "Corrección pedida al PER.",
  reabrirValidacion: "Validación revertida: la actividad vuelve a revisión.",
  marcarNoAplica: "Actividad marcada como No aplica.",
  validarBitacora: "Bitácora validada.",
  devolverBitacora: "Bitácora devuelta al PER.",
  habilitarIntermedia: "Evaluación Intermedia habilitada.",
  avanzarEtapa: "Estado del caso actualizado.",
  suspender: "Caso suspendido.",
  retomar: "Caso retomado en su misma etapa.",
  iniciarRetiro: "Retiro iniciado.",
  cancelarRetiro: "Retiro cancelado.",
  cerrarCaso: "Caso cerrado.",
  cerrarAlertas: "Alertas cerradas con tu nota.",
  reasignar: "Caso reasignado.",
  avanzarDias: "El reloj avanzó.",
};

function aplicar(e: EstadoSandbox, a: AccionSim): string | void {
  const c = e.caso;
  switch (a.tipo) {
    case "enviarActividad": return enviarActividad(e, c, a);
    case "guardarBorrador": return guardarBorrador(e, c, a);
    case "registrarBitacora": return registrarBitacora(e, c, a);
    case "reenviarBitacora": return reenviarBitacora(e, c, a);
    case "completarAbandono": return completarAbandono(e, c, a);
    case "validar": return validar(e, c, a);
    case "devolver": return devolver(e, c, a);
    case "pedirCorreccion": return pedirCorreccion(e, c, a);
    case "reabrirValidacion": return reabrirValidacion(e, c, a);
    case "marcarNoAplica": return marcarNoAplica(e, c, a);
    case "validarBitacora": return validarBitacora(e, c, a);
    case "devolverBitacora": return devolverBitacora(e, c, a);
    case "habilitarIntermedia": return habilitarIntermedia(e, c);
    case "avanzarEtapa": return avanzarEtapa(e, c, a);
    case "suspender": return suspender(e, c, a);
    case "retomar": return retomar(e, c);
    case "iniciarRetiro": return iniciarRetiro(e, c);
    case "cancelarRetiro": return cancelarRetiro(e, c);
    case "cerrarCaso": return cerrarCaso(e, c, a);
    case "cerrarAlertas": return cerrarAlertas(e, c, a);
    case "reasignar": return reasignar(e, c, a);
    case "avanzarDias": return avanzarDias(e, c, a);
    case "cambiarRol": e.rol = a.rol; return;
    case "cambiarPerUsuario": e.perUsuario = a.perId; return;
    case "ingreso": {
      if (e.rol !== "COORDINATOR") falla(MSG_NO_AUTORIZADO);
      if (!e.ingreso) falla("Este ejercicio no tiene registro de ingresos.");
      return aplicarIngreso(e.ingreso!, a.accion, e.pers, e.regionCaso);
    }
    case "como": {
      const rolOriginal = e.rol;
      e.rol = a.rol;
      try {
        aplicar(e, a.accion);
      } finally {
        e.rol = rolOriginal;
      }
      return;
    }
  }
}

const MAX_MENSAJES = 5;

/** Aplica una acción. Si una regla la rechaza, el caso queda igual y el mensaje de error es el del servicio real. */
export function reducir(estado: EstadoSandbox, accion: AccionSim): EstadoSandbox {
  const copia = structuredClone(estado);
  try {
    const resultadoAccion = aplicar(copia, accion);
    const texto = typeof resultadoAccion === "string" ? resultadoAccion : TEXTO_OK[accion.tipo === "como" ? accion.accion.tipo : accion.tipo];
    if (texto) copia.mensajes = [...copia.mensajes, { tipo: "ok" as const, texto }].slice(-MAX_MENSAJES);
    copia.resultado = { ok: true, texto };
    return copia;
  } catch (err) {
    if (!(err instanceof ReglaSim)) throw err;
    return {
      ...estado,
      mensajes: [...estado.mensajes, { tipo: "error" as const, texto: err.message }].slice(-MAX_MENSAJES),
      resultado: { ok: false, texto: err.message },
    };
  }
}

