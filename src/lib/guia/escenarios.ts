// Estados iniciales de los ejercicios: un caso ficticio en la etapa que cada ejercicio necesita.
// Códigos y alias inventados (nunca datos de una base real).
import { crearIngresoInicial } from "./ingreso";
import { getStepByActivityKey, type CaseStage } from "@/lib/instrument-itinerary";
import { PERS_SIM, REGION_SIM, reducir, sumarDias, type ActividadSim, type BitacoraSim, type CasoSim, type EstadoActividad, type EstadoCaso, type EstadoSandbox, type RolSim } from "./simulador";

/** Fecha ficticia fija: así los escenarios y las pruebas no dependen del día en que se abran. */
export const HOY_INICIAL = "2026-03-02";

export type EscenarioId =
  | "vinculacion-inicio"
  | "vinculacion-devuelta"
  | "vinculacion-puerta-cumplida"
  | "vinculacion-incompleta"
  | "conexion-inicio"
  | "conexion-bitacoras-enviadas"
  | "conexion-cuatro-validadas"
  | "conexion-intermedia"
  | "conexion-lista"
  | "finalizacion-inicio"
  | "finalizacion-lista"
  | "retiro-iniciado"
  | "suspendido"
  | "cerrado"
  | "alerta-sin-bitacora"
  | "ingreso-inicial"
  | "vinculacion-mapa"
  | "vinculacion-plan"
  | "alerta-abierta"
  | "recorrido-final"
  | "conexion-intermedia-validada"
  | "conexion-inicio-coord";

interface Opciones {
  rol: RolSim;
  stage: CaseStage;
  status?: EstadoCaso;
  /** Estado por activityKey. Lo que no figure no existe aún (el itinerario lo va desbloqueando). */
  actividades?: Record<string, EstadoActividad>;
  bitacoras?: Array<BitacoraSim["status"]>;
  notas?: Record<string, string>;
  etapaHaceDias?: number;
  ultimaBitacoraHaceDias?: number;
  casoAnterior?: string;
}

function actividad(key: string, stage: CaseStage, status: EstadoActividad, hoy: string, nota?: string): ActividadSim {
  return {
    activityKey: key,
    stage,
    status,
    vence: sumarDias(hoy, 15),
    actualizada: hoy,
    prioridad: key === "REFORMULAR_ACTIVIDAD_4" ? "MEDIA" : "CRITICA",
    asignadoA: "per-a",
    notaDevolucion: nota,
    eventos: [{ por: "SISTEMA", de: "NONE", a: status, fecha: hoy }],
  };
}

function construir(id: EscenarioId, o: Opciones): EstadoSandbox {
  const hoy = HOY_INICIAL;
  const actividades = Object.entries(o.actividades ?? {}).map(([key, status]) => {
    const paso = getStepByActivityKey(key);
    const act = actividad(key, paso?.stage ?? "FINALIZACION", status, hoy, o.notas?.[key]);
    // Los formularios de abandono tienen plazo corto (valor por defecto del servicio).
    if (paso?.triggerCondition === "ON_WITHDRAWAL") act.vence = sumarDias(hoy, 7);
    return act;
  });
  const bitacoras: BitacoraSim[] = (o.bitacoras ?? []).map((status, i) => ({
    id: `b${i + 1}`,
    numero: i + 1,
    fecha: sumarDias(hoy, -(((o.bitacoras?.length ?? 0) - i) * 7)),
    status,
    ambitos: ["Apoyo social"],
    asistencia: "REALIZADA",
    perId: "per-a",
  }));
  const validadas = bitacoras.filter((b) => b.status === "VALIDADA");
  const ultima = o.ultimaBitacoraHaceDias !== undefined ? sumarDias(hoy, -o.ultimaBitacoraHaceDias) : validadas.at(-1)?.fecha;
  const caso: CasoSim = {
    code: "PA-EJE-001",
    alias: "Caso Ejemplo A",
    status: o.status ?? o.stage,
    stage: o.stage,
    inicio: sumarDias(hoy, -60),
    etapaDesde: sumarDias(hoy, -(o.etapaHaceDias ?? 3)),
    ultimaBitacora: ultima,
    perActual: "per-a",
    actividades,
    bitacoras,
    alertas: [],
    historial: [],
    casoAnterior: o.casoAnterior,
  };
  return { rol: o.rol, perUsuario: "per-a", regionCaso: REGION_SIM, pers: structuredClone(PERS_SIM), hoy, caso, mensajes: [], resultado: { ok: true }, contador: 100, escenarioId: id };
}

const V: EstadoActividad = "VALIDADA";
const VINC_VALIDADAS_HASTA_3 = {
  PRIMER_ENCUENTRO_REFLEXION: V,
  ACTIVIDAD_1_MOTIVACIONES: V,
  ACTIVIDAD_2_ANTECEDENTES: V,
};
const VINC_TODAS: Record<string, EstadoActividad> = {
  ...VINC_VALIDADAS_HASTA_3,
  ACTIVIDAD_3_MAPA_RECURSOS: V,
  ACTIVIDAD_4_PLANIFICACION: V,
};

export const ESCENARIOS: Record<EscenarioId, () => EstadoSandbox> = {
  "vinculacion-inicio": () => construir("vinculacion-inicio", { rol: "PER", stage: "VINCULACION", actividades: { PRIMER_ENCUENTRO_REFLEXION: "PENDIENTE" } }),
  "vinculacion-devuelta": () =>
    construir("vinculacion-devuelta", {
      rol: "PER",
      stage: "VINCULACION",
      actividades: { PRIMER_ENCUENTRO_REFLEXION: V, ACTIVIDAD_1_MOTIVACIONES: "DEVUELTA" },
      notas: { ACTIVIDAD_1_MOTIVACIONES: "Falta escribir las expectativas frente al proceso." },
    }),
  "vinculacion-puerta-cumplida": () => construir("vinculacion-puerta-cumplida", { rol: "COORDINATOR", stage: "VINCULACION", actividades: VINC_TODAS }),
  "vinculacion-incompleta": () =>
    construir("vinculacion-incompleta", {
      rol: "COORDINATOR",
      stage: "VINCULACION",
      actividades: { ...VINC_VALIDADAS_HASTA_3, ACTIVIDAD_3_MAPA_RECURSOS: "PENDIENTE" },
    }),
  "conexion-inicio": () => construir("conexion-inicio", { rol: "PER", stage: "CONEXION", actividades: {}, ultimaBitacoraHaceDias: 3 }),
  "conexion-bitacoras-enviadas": () =>
    construir("conexion-bitacoras-enviadas", { rol: "COORDINATOR", stage: "CONEXION", bitacoras: ["ENVIADA", "ENVIADA"], ultimaBitacoraHaceDias: 3 }),
  "conexion-cuatro-validadas": () =>
    construir("conexion-cuatro-validadas", { rol: "COORDINATOR", stage: "CONEXION", bitacoras: ["VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA", "ENVIADA"] }),
  "conexion-intermedia": () =>
    construir("conexion-intermedia", {
      rol: "PER",
      stage: "CONEXION",
      bitacoras: ["VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA"],
      actividades: { ACTIVIDAD_5_INTERMEDIA: "PENDIENTE" },
    }),
  "conexion-lista": () =>
    construir("conexion-lista", {
      rol: "COORDINATOR",
      stage: "CONEXION",
      bitacoras: ["VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA"],
      actividades: { ACTIVIDAD_5_INTERMEDIA: V, REFORMULAR_ACTIVIDAD_4: "NO_APLICA" },
    }),
  "finalizacion-inicio": () =>
    construir("finalizacion-inicio", {
      rol: "PER",
      stage: "FINALIZACION",
      actividades: { ACTIVIDAD_5_FINAL: V, ACTIVIDAD_6_REFLEXION_FINAL: V, ENCUESTA_SATISFACCION: "PENDIENTE" },
      ultimaBitacoraHaceDias: 3,
    }),
  "finalizacion-lista": () =>
    construir("finalizacion-lista", {
      rol: "COORDINATOR",
      stage: "FINALIZACION",
      actividades: { ACTIVIDAD_5_FINAL: V, ACTIVIDAD_6_REFLEXION_FINAL: V, ENCUESTA_SATISFACCION: V },
      ultimaBitacoraHaceDias: 3,
    }),
  "retiro-iniciado": () =>
    construir("retiro-iniciado", {
      rol: "PER",
      stage: "CONEXION",
      bitacoras: ["VALIDADA", "VALIDADA"],
      actividades: { FORMULARIO_ABANDONO_PA: "PENDIENTE", FORMULARIO_ABANDONO_PER: "PENDIENTE" },
      ultimaBitacoraHaceDias: 3,
    }),
  suspendido: () => construir("suspendido", { rol: "PER", stage: "CONEXION", status: "SUSPENDIDA", bitacoras: ["VALIDADA"], etapaHaceDias: 10, ultimaBitacoraHaceDias: 12 }),
  cerrado: () =>
    construir("cerrado", {
      rol: "PER",
      stage: "CONEXION",
      status: "DESERCION",
      actividades: { ACTIVIDAD_5_INTERMEDIA: "CANCELADA", FORMULARIO_ABANDONO_PA: V, FORMULARIO_ABANDONO_PER: "ENVIADA" },
      bitacoras: ["VALIDADA"],
    }),
  "alerta-sin-bitacora": () => construir("alerta-sin-bitacora", { rol: "COORDINATOR", stage: "CONEXION", bitacoras: ["VALIDADA", "VALIDADA"], ultimaBitacoraHaceDias: 3 }),
  "vinculacion-mapa": () =>
    construir("vinculacion-mapa", { rol: "PER", stage: "VINCULACION", actividades: { PRIMER_ENCUENTRO_REFLEXION: V, ACTIVIDAD_1_MOTIVACIONES: V, ACTIVIDAD_2_ANTECEDENTES: V, ACTIVIDAD_3_MAPA_RECURSOS: "PENDIENTE" } }),
  "vinculacion-plan": () =>
    construir("vinculacion-plan", { rol: "PER", stage: "VINCULACION", actividades: { ...VINC_VALIDADAS_HASTA_3, ACTIVIDAD_3_MAPA_RECURSOS: V, ACTIVIDAD_4_PLANIFICACION: "PENDIENTE" } }),
  // Una alerta ya abierta: pasaron 7 días desde la última bitácora.
  "alerta-abierta": () => ({
    ...reducir(construir("alerta-abierta", { rol: "COORDINATOR", stage: "CONEXION", bitacoras: ["VALIDADA", "VALIDADA"], ultimaBitacoraHaceDias: 3 }), { tipo: "avanzarDias", n: 7 }),
    mensajes: [],
  }),
  // Conexión completa: lo que falta es pasar a Finalización y egresar. El usuario hace los dos papeles.
  "recorrido-final": () => ({
    ...construir("recorrido-final", {
      rol: "COORDINATOR",
      stage: "CONEXION",
      bitacoras: ["VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA"],
      actividades: { ACTIVIDAD_5_INTERMEDIA: V, REFORMULAR_ACTIVIDAD_4: "NO_APLICA" },
      ultimaBitacoraHaceDias: 3,
    }),
    ambosRoles: true,
  }),
  "conexion-intermedia-validada": () =>
    construir("conexion-intermedia-validada", {
      rol: "COORDINATOR",
      stage: "CONEXION",
      bitacoras: ["VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA", "VALIDADA"],
      actividades: { ACTIVIDAD_5_INTERMEDIA: V, REFORMULAR_ACTIVIDAD_4: "PENDIENTE" },
    }),
  "conexion-inicio-coord": () =>
    construir("conexion-inicio-coord", { rol: "COORDINATOR", stage: "CONEXION", bitacoras: ["VALIDADA", "VALIDADA"], actividades: { ACTIVIDAD_5_INTERMEDIA: "PENDIENTE" }, ultimaBitacoraHaceDias: 3 }),
  // Registro de ingresos: el caso de la estructura no se usa; lo que importa es `ingreso`.
  "ingreso-inicial": () => ({
    ...construir("ingreso-inicial", { rol: "COORDINATOR", stage: "VINCULACION", actividades: {} }),
    ingreso: crearIngresoInicial(),
  }),
};

export function crearEscenario(id: EscenarioId): EstadoSandbox {
  return ESCENARIOS[id]();
}
