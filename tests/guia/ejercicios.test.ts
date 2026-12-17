// Cada ejercicio de la guía debe poder lograrse: se resuelve con acciones del simulador y se comprueba su meta.
import { describe, expect, it } from "vitest";
import { EJERCICIOS, getEjercicio, type EjercicioDef } from "@/lib/guia/ejercicios";
import { contenidoDeEjemplo } from "@/lib/guia/ejemplos";
import { crearEscenario, ESCENARIOS } from "@/lib/guia/escenarios";
import { reducir, type AccionSim, type EstadoSandbox } from "@/lib/guia/simulador";

const SIN_SENALES = new Set<string>();
const como = (rol: "PER" | "COORDINATOR", accion: AccionSim): AccionSim => ({ tipo: "como", rol, accion });
const enviar = (e: EstadoSandbox, key: string): AccionSim => como("PER", { tipo: "enviarActividad", activityKey: key, contenido: contenidoDeEjemplo(key, e.hoy) });
const val = (key: string): AccionSim => como("COORDINATOR", { tipo: "validar", activityKey: key });

function aplicar(e: EstadoSandbox, ...acciones: Array<AccionSim | ((e: EstadoSandbox) => AccionSim)>) {
  return acciones.reduce((est, a) => reducir(est, typeof a === "function" ? a(est) : a), e);
}

/** Soluciones: lo que haría una persona en el sandbox, como acciones del simulador. */
const SOLUCIONES: Record<string, { acciones?: Array<AccionSim | ((e: EstadoSandbox) => AccionSim)>; senales?: string[] }> = {
  "per/p2-abrir-devuelto": { senales: ["abrio-caso-devuelto"] },
  "per/p3-etapas": { senales: ["estado:VINCULACION", "estado:CONEXION", "estado:FINALIZACION"] },
  "per/p4-enviar-primer-encuentro": { acciones: [(e) => enviar(e, "PRIMER_ENCUENTRO_REFLEXION")] },
  "per/p5-borrador-y-enviar": {
    acciones: [{ tipo: "guardarBorrador", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: {} }, (e) => enviar(e, "PRIMER_ENCUENTRO_REFLEXION")],
  },
  "per/p6-mapa-de-ambitos": { acciones: [(e) => enviar(e, "ACTIVIDAD_3_MAPA_RECURSOS")] },
  "per/p6-plan-con-semana": { acciones: [(e) => enviar(e, "ACTIVIDAD_4_PLANIFICACION")] },
  "per/p7-corregir-y-reenviar": { acciones: [(e) => enviar(e, "ACTIVIDAD_1_MOTIVACIONES")] },
  "per/p8-registrar-bitacora": { acciones: [{ tipo: "registrarBitacora" }] },
  "per/p9-evaluacion-intermedia": { acciones: [(e) => enviar(e, "ACTIVIDAD_5_INTERMEDIA")] },
  "per/p10-encuesta": { acciones: [(e) => enviar(e, "ENCUESTA_SATISFACCION")] },
  "per/p11-formulario-abandono": { acciones: [(e) => como("PER", { tipo: "completarAbandono", kind: "PER", contenido: contenidoDeEjemplo("FORMULARIO_ABANDONO_PER", e.hoy) })] },
  "per/p12-caso-suspendido": { acciones: [{ tipo: "registrarBitacora" }] },
  "per/p12-caso-cerrado": { acciones: [{ tipo: "registrarBitacora" }] },
  "per/p13-historial": { senales: ["abrio-historial"] },
  "per/p14-ver-nacer-alerta": { acciones: [{ tipo: "avanzarDias", n: 7 }] },
  "per/p15-recorrido": {
    acciones: [
      { tipo: "avanzarEtapa", a: "FINALIZACION" },
      (e) => enviar(e, "ACTIVIDAD_5_FINAL"),
      val("ACTIVIDAD_5_FINAL"),
      (e) => enviar(e, "ACTIVIDAD_6_REFLEXION_FINAL"),
      val("ACTIVIDAD_6_REFLEXION_FINAL"),
      (e) => enviar(e, "ENCUESTA_SATISFACCION"),
      val("ENCUESTA_SATISFACCION"),
      { tipo: "avanzarEtapa", a: "EGRESO" },
    ],
  },
  "coord/c1-cerrar-alertas": { acciones: [{ tipo: "cerrarAlertas", nota: "Revisado con el PER" }] },
  "coord/c2-silencio-tras-cerrar": {
    acciones: [{ tipo: "avanzarDias", n: 7 }, { tipo: "cerrarAlertas", nota: "Hablé con el PER" }, { tipo: "avanzarDias", n: 3 }],
  },
  "coord/c3-asignar-per": {
    acciones: [
      { tipo: "ingreso", accion: { tipo: "cambiarEstado", id: "c1", estado: "SELECCIONADA" } },
      { tipo: "ingreso", accion: { tipo: "asignarPer", candidataId: "c1", perId: "per-a" } },
    ],
  },
  "coord/c4-reingreso": { acciones: [{ tipo: "ingreso", accion: { tipo: "registrarPersona", alias: "Persona Ejemplo 9", estado: "SELECCIONADA", casoAnteriorId: "x1" } }] },
  "coord/c6a-validar": { acciones: [(e) => enviar(e, "ACTIVIDAD_3_MAPA_RECURSOS"), val("ACTIVIDAD_3_MAPA_RECURSOS")] },
  "coord/c6b-validar-pendiente": { acciones: [val("ACTIVIDAD_3_MAPA_RECURSOS")] },
  "coord/c6c-devolver": {
    acciones: [(e) => enviar(e, "ACTIVIDAD_3_MAPA_RECURSOS"), como("COORDINATOR", { tipo: "devolver", activityKey: "ACTIVIDAD_3_MAPA_RECURSOS", nota: "Falta detallar" })],
  },
  "coord/c6d-reabrir-validada": { acciones: [{ tipo: "pedirCorreccion", activityKey: "ACTIVIDAD_1_MOTIVACIONES", nota: "Corregir motivaciones" }] },
  "coord/c7-bitacoras-e-intermedia": { acciones: [{ tipo: "validarBitacora", id: "b1" }, { tipo: "validarBitacora", id: "b2" }, { tipo: "habilitarIntermedia" }] },
  "coord/c8-no-aplica": { acciones: [{ tipo: "marcarNoAplica", activityKey: "REFORMULAR_ACTIVIDAD_4", nota: "No hizo falta" }] },
  "coord/c9a-avanzar": { acciones: [{ tipo: "avanzarEtapa", a: "CONEXION" }] },
  "coord/c9b-avance-forzado": { acciones: [{ tipo: "avanzarEtapa", a: "CONEXION", forzar: true, motivo: "Se completa en Conexión" }] },
  "coord/c10-suspender-y-retomar": { acciones: [{ tipo: "suspender", motivo: "Viaje de la persona" }, { tipo: "avanzarDias", n: 10 }, { tipo: "retomar" }] },
  "coord/c11-retiro": {
    acciones: [
      { tipo: "iniciarRetiro" },
      (e) => como("PER", { tipo: "completarAbandono", kind: "PA", contenido: contenidoDeEjemplo("FORMULARIO_ABANDONO_PA", e.hoy) }),
      val("FORMULARIO_ABANDONO_PA"),
      { tipo: "cerrarCaso", estado: "DESERCION" },
    ],
  },
  "coord/c12-egreso": { acciones: [{ tipo: "cerrarCaso", estado: "EGRESO" }] },
  "coord/c13-reasignar": { acciones: [{ tipo: "reasignar", perId: "per-b", motivo: "Carga de trabajo" }] },
  "coord/c14-supervision": { senales: ["supervision:per-a"] },
  "coord/c15-mapa": { senales: ["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO", "RETIRO_VOLUNTARIO", "DESERCION", "SUSPENDIDA"].map((x) => `estado:${x}`) },
  "coord/c16-recorrido": {
    acciones: [
      { tipo: "avanzarEtapa", a: "FINALIZACION" },
      (e) => enviar(e, "ACTIVIDAD_5_FINAL"),
      val("ACTIVIDAD_5_FINAL"),
      (e) => enviar(e, "ACTIVIDAD_6_REFLEXION_FINAL"),
      val("ACTIVIDAD_6_REFLEXION_FINAL"),
      (e) => enviar(e, "ENCUESTA_SATISFACCION"),
      val("ENCUESTA_SATISFACCION"),
      { tipo: "avanzarEtapa", a: "EGRESO" },
    ],
  },
};

describe("ejercicios de la guía", () => {
  it("todos los ejercicios tienen escenario válido, meta y solución probada", () => {
    for (const ej of EJERCICIOS) {
      expect(Object.keys(ESCENARIOS), ej.id).toContain(ej.escenario);
      expect(typeof ej.meta, ej.id).toBe("function");
      expect(SOLUCIONES[ej.id], `falta solución de ${ej.id}`).toBeDefined();
    }
    expect(new Set(EJERCICIOS.map((e) => e.id)).size).toBe(EJERCICIOS.length);
  });

  describe.each(EJERCICIOS.map((e): [string, EjercicioDef] => [e.id, e]))("%s", (id, ej) => {
    it("no está logrado al empezar", () => {
      expect(ej.meta(crearEscenario(ej.escenario), SIN_SENALES)).toBe(false);
    });
    it("se logra con su solución", () => {
      const sol = SOLUCIONES[id];
      const fin = aplicar(crearEscenario(ej.escenario), ...(sol.acciones ?? []));
      expect(ej.meta(fin, new Set(sol.senales ?? []))).toBe(true);
    });
  });

  it("getEjercicio encuentra por id", () => {
    expect(getEjercicio("per/p8-registrar-bitacora")?.capituloId).toBe("bitacora");
  });
});
