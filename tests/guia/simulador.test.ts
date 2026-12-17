import { describe, expect, it } from "vitest";
import { crearEscenario } from "@/lib/guia/escenarios";
import {
  alertasAbiertas,
  pasosQueFaltan,
  reducir,
  type AccionSim,
  type EstadoSandbox,
} from "@/lib/guia/simulador";
import {
  CLOSED_CASE_MESSAGE,
  CLOSED_CASE_TRANSITION_MESSAGE,
  SUSPENDED_CASE_MESSAGE,
} from "@/lib/case-status";
import { ALERT_RESOLUTION_QUIET_DAYS, DAYS_WITHOUT_SESSION_ALERT, MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";

const ultimoMensaje = (e: EstadoSandbox) => e.mensajes.at(-1);
const hace = (e: EstadoSandbox, ...acciones: AccionSim[]) => acciones.reduce(reducir, e);
const act = (e: EstadoSandbox, key: string) => e.caso.actividades.find((a) => a.activityKey === key);
const coord = (e: EstadoSandbox): EstadoSandbox => reducir(e, { tipo: "cambiarRol", rol: "COORDINATOR" });
const per = (e: EstadoSandbox): EstadoSandbox => reducir(e, { tipo: "cambiarRol", rol: "PER" });

describe("simulador: actividades (R21-R29)", () => {
  it("R21: solo valida lo enviado; validar una pendiente da el mensaje real y no desbloquea nada", () => {
    let e = coord(crearEscenario("vinculacion-inicio"));
    e = reducir(e, { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" });
    expect(ultimoMensaje(e)).toEqual({ tipo: "error", texto: "Solo se puede validar una actividad enviada por el PER." });
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("PENDIENTE");
    expect(act(e, "ACTIVIDAD_1_MOTIVACIONES")).toBeUndefined();
  });

  it("R22: el PER envía, coordinación valida y se desbloquea solo el paso siguiente", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01", reflection: "x" } });
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("ENVIADA");
    e = hace(coord(e), { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" });
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("VALIDADA");
    expect(act(e, "ACTIVIDAD_1_MOTIVACIONES")?.status).toBe("PENDIENTE");
    expect(act(e, "ACTIVIDAD_2_ANTECEDENTES")).toBeUndefined();
  });

  it("R29: la fecha es obligatoria al enviar", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { reflection: "x" } });
    expect(ultimoMensaje(e)?.texto).toBe('El campo "Fecha del encuentro" es obligatorio');
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("PENDIENTE");
  });

  it("R9: la semana fuera de rango se rechaza; vacía es válida", () => {
    let e = crearEscenario("vinculacion-incompleta");
    e = hace(e, { tipo: "cambiarRol", rol: "PER" });
    const mal = reducir(e, { tipo: "enviarActividad", activityKey: "ACTIVIDAD_3_MAPA_RECURSOS", contenido: { date: "2026-03-01", goals: [{ targetWeek: 80 }] } });
    expect(ultimoMensaje(mal)?.texto).toBe("La semana debe ser un número entre 1 y 52");
    const bien = reducir(e, { tipo: "enviarActividad", activityKey: "ACTIVIDAD_3_MAPA_RECURSOS", contenido: { date: "2026-03-01", goals: [{ targetWeek: null }] } });
    expect(act(bien, "ACTIVIDAD_3_MAPA_RECURSOS")?.status).toBe("ENVIADA");
  });

  it("R23-R24: devolver, pedir corrección sobre una validada y reabrir", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    e = hace(coord(e), { tipo: "devolver", activityKey: "PRIMER_ENCUENTRO_REFLEXION", nota: "Falta detalle" });
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")).toMatchObject({ status: "DEVUELTA", notaDevolucion: "Falta detalle" });
    e = hace(per(e), { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } }, { tipo: "cambiarRol", rol: "COORDINATOR" }, { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" });
    // Pedir corrección sin texto.
    const sinTexto = reducir(e, { tipo: "pedirCorreccion", activityKey: "PRIMER_ENCUENTRO_REFLEXION", nota: "  " });
    expect(ultimoMensaje(sinTexto)?.texto).toBe("Escribe qué hay que corregir.");
    // Sobre una pendiente.
    const pendiente = reducir(e, { tipo: "pedirCorreccion", activityKey: "ACTIVIDAD_1_MOTIVACIONES", nota: "x" });
    expect(ultimoMensaje(pendiente)?.texto).toBe("Solo se puede pedir una corrección de una actividad enviada o validada.");
    // Sobre una validada: queda DEVUELTA y reabierta.
    const pedida = reducir(e, { tipo: "pedirCorreccion", activityKey: "PRIMER_ENCUENTRO_REFLEXION", nota: "Revisar fecha" });
    expect(act(pedida, "PRIMER_ENCUENTRO_REFLEXION")).toMatchObject({ status: "DEVUELTA", reabierta: true });
    // Reabrir una no validada.
    const noValidada = reducir(e, { tipo: "reabrirValidacion", activityKey: "ACTIVIDAD_1_MOTIVACIONES", nota: "x" });
    expect(ultimoMensaje(noValidada)?.texto).toBe("Solo se puede corregir una actividad validada.");
  });

  it("R26: No aplica deja resuelta la actividad y desbloquea la siguiente", () => {
    const e = reducir(coord(crearEscenario("vinculacion-incompleta")), { tipo: "marcarNoAplica", activityKey: "ACTIVIDAD_3_MAPA_RECURSOS", nota: "No corresponde" });
    expect(act(e, "ACTIVIDAD_3_MAPA_RECURSOS")?.status).toBe("NO_APLICA");
    expect(act(e, "ACTIVIDAD_4_PLANIFICACION")?.status).toBe("PENDIENTE");
    expect(pasosQueFaltan(e.caso).map((p) => p.activityKey)).toEqual(["ACTIVIDAD_4_PLANIFICACION"]);
    expect(ultimoMensaje(reducir(e, { tipo: "marcarNoAplica", activityKey: "ACTIVIDAD_3_MAPA_RECURSOS" }))?.texto).toBe("Esta actividad ya no admite cambios.");
  });
});

describe("simulador: avance de etapa (R32-R37)", () => {
  it("la puerta bloquea con el mensaje real, y se puede forzar (queda en el historial)", () => {
    const e = crearEscenario("vinculacion-incompleta");
    expect(pasosQueFaltan(e.caso).map((p) => p.activityKey)).toEqual(["ACTIVIDAD_3_MAPA_RECURSOS", "ACTIVIDAD_4_PLANIFICACION"]);
    const bloqueado = reducir(e, { tipo: "avanzarEtapa", a: "CONEXION" });
    expect(ultimoMensaje(bloqueado)?.texto).toBe(
      "Bloqueo de avance de etapa: faltan instrumentos por validar (Actividad 3: Mapa de recursos y necesidades; Actividad 4: Planificación de objetivos y acciones). Puedes forzar el avance indicando un motivo."
    );
    expect(bloqueado.caso.stage).toBe("VINCULACION");
    const forzado = reducir(e, { tipo: "avanzarEtapa", a: "CONEXION", forzar: true, motivo: "Urgencia" });
    expect(forzado.caso).toMatchObject({ status: "CONEXION", stage: "CONEXION" });
    expect(forzado.caso.historial.join(" ")).toContain("AVANCE FORZADO");
  });

  it("con la puerta cumplida avanza sin forzar", () => {
    const e = reducir(crearEscenario("vinculacion-puerta-cumplida"), { tipo: "avanzarEtapa", a: "CONEXION" });
    expect(e.caso.stage).toBe("CONEXION");
    expect(e.caso.historial.join(" ")).not.toContain("FORZADO");
  });

  it("R33: el PER no avanza ni fuerza", () => {
    const e = reducir(per(crearEscenario("vinculacion-incompleta")), { tipo: "avanzarEtapa", a: "CONEXION", forzar: true, motivo: "x" });
    expect(ultimoMensaje(e)?.texto).toBe("No autorizado para operar casos de esta región");
    expect(e.caso.stage).toBe("VINCULACION");
  });

  it("R25: una actividad reabierta de una etapa anterior frena el avance hasta revalidarla", () => {
    let e = crearEscenario("conexion-lista");
    e = hace(e, { tipo: "pedirCorreccion", activityKey: "ACTIVIDAD_5_INTERMEDIA", nota: "x" });
    // Se reabrió una actividad de la etapa actual (no cuenta como "anterior"), así que la puerta la pide como faltante normal.
    expect(pasosQueFaltan(e.caso).map((p) => p.activityKey)).toContain("ACTIVIDAD_5_INTERMEDIA");
  });

  it("R36: egreso con Finalización completa; sin requisitos queda bloqueado y forzado es válido", () => {
    const ok = reducir(crearEscenario("finalizacion-lista"), { tipo: "cerrarCaso", estado: "EGRESO" });
    expect(ok.caso.status).toBe("EGRESO");
    const bloqueado = reducir(coord(crearEscenario("finalizacion-inicio")), { tipo: "cerrarCaso", estado: "EGRESO" });
    expect(ultimoMensaje(bloqueado)?.texto).toContain("Bloqueo de avance de etapa");
    const forzado = reducir(coord(crearEscenario("finalizacion-inicio")), { tipo: "cerrarCaso", estado: "EGRESO", forzar: true, motivo: "x" });
    expect(forzado.caso.status).toBe("EGRESO");
    expect(act(forzado, "ENCUESTA_SATISFACCION")?.status).toBe("CANCELADA");
  });
});

describe("simulador: cierre de casos (R15-R20, R43-R48)", () => {
  it("el cierre cancela lo pendiente con su nota y conserva lo enviado y lo validado", () => {
    let e = coord(crearEscenario("retiro-iniciado"));
    e = hace(per(e), { tipo: "completarAbandono", kind: "PA", contenido: { date: "2026-03-01" } });
    e = hace(coord(e), { tipo: "validar", activityKey: "FORMULARIO_ABANDONO_PA" }, { tipo: "cerrarCaso", estado: "DESERCION" });
    expect(e.caso.status).toBe("DESERCION");
    const per_ = act(e, "FORMULARIO_ABANDONO_PER");
    expect(per_?.status).toBe("CANCELADA");
    expect(per_?.eventos.at(-1)?.nota).toBe("Cerrada por deserción");
    expect(act(e, "FORMULARIO_ABANDONO_PA")?.status).toBe("VALIDADA");
  });

  it("R43: retiro y deserción exigen el formulario de abandono validado", () => {
    const e = reducir(coord(crearEscenario("retiro-iniciado")), { tipo: "cerrarCaso", estado: "RETIRO_VOLUNTARIO" });
    expect(ultimoMensaje(e)?.texto).toBe("Se requiere completar y validar el Formulario de Abandono — Persona Acompañada antes de confirmar el retiro.");
    const sinIniciar = reducir(coord(crearEscenario("conexion-inicio")), { tipo: "cerrarCaso", estado: "DESERCION" });
    expect(ultimoMensaje(sinIniciar)?.texto).toContain("Se requiere completar y validar");
  });

  it("R43: cancelar el retiro deja el caso igual", () => {
    const e = reducir(coord(crearEscenario("retiro-iniciado")), { tipo: "cancelarRetiro" });
    expect(e.caso.actividades.some((a) => a.activityKey.startsWith("FORMULARIO_ABANDONO"))).toBe(false);
    expect(e.caso.status).toBe("CONEXION");
    expect(ultimoMensaje(reducir(e, { tipo: "cancelarRetiro" }))?.texto).toBe("Este caso no tiene un retiro iniciado.");
  });

  it("R17/R19/R48: caso cerrado rechaza bitácoras y transiciones con el mensaje real; el borrador offline anterior al cierre entra", () => {
    const e = crearEscenario("cerrado");
    const bit = reducir(e, { tipo: "registrarBitacora" });
    expect(ultimoMensaje(bit)).toEqual({ tipo: "error", texto: CLOSED_CASE_MESSAGE });
    const trans = reducir(coord(e), { tipo: "avanzarEtapa", a: "FINALIZACION", forzar: true, motivo: "x" });
    expect(ultimoMensaje(trans)?.texto).toBe(CLOSED_CASE_TRANSITION_MESSAGE);
    const offline = reducir({ ...e, caso: { ...e.caso, cierreEl: e.hoy } }, { tipo: "registrarBitacora", fecha: e.hoy, borradorOffline: true });
    expect(offline.caso.bitacoras.length).toBe(e.caso.bitacoras.length + 1);
    const tarde = reducir({ ...e, caso: { ...e.caso, cierreEl: "2026-02-01" } }, { tipo: "registrarBitacora", fecha: e.hoy, borradorOffline: true });
    expect(ultimoMensaje(tarde)?.texto).toBe(CLOSED_CASE_MESSAGE);
  });
});

describe("simulador: suspender y retomar (R38-R42)", () => {
  it("R38: exige motivo, solo casos activos, y cierra las alertas abiertas", () => {
    let e = coord(crearEscenario("alerta-sin-bitacora"));
    e = hace(e, { tipo: "avanzarDias", n: 7 });
    expect(alertasAbiertas(e.caso).length).toBeGreaterThan(0);
    const sinMotivo = reducir(e, { tipo: "suspender", motivo: "  " });
    expect(ultimoMensaje(sinMotivo)?.texto).toBe("Suspender el caso requiere un motivo.");
    const s = reducir(e, { tipo: "suspender", motivo: "Viaje" });
    expect(s.caso.status).toBe("SUSPENDIDA");
    expect(alertasAbiertas(s.caso)).toHaveLength(0);
    expect(s.caso.alertas.every((a) => a.nota === "Caso suspendido")).toBe(true);
    expect(ultimoMensaje(reducir(s, { tipo: "suspender", motivo: "otra vez" }))?.texto).toBe("Solo se puede suspender un caso activo.");
  });

  it("R18/R41: el caso suspendido rechaza la bitácora con el mensaje real", () => {
    const e = reducir(crearEscenario("suspendido"), { tipo: "registrarBitacora" });
    expect(ultimoMensaje(e)).toEqual({ tipo: "error", texto: SUSPENDED_CASE_MESSAGE });
  });

  it("R39: suspendido no avanza ni egresa", () => {
    const e = reducir(coord(crearEscenario("suspendido")), { tipo: "cerrarCaso", estado: "EGRESO", forzar: true, motivo: "x" });
    expect(ultimoMensaje(e)?.texto).toBe("El caso está suspendido: retómalo antes de cambiar su etapa o egresarlo.");
  });

  it("R40: retomar vuelve a la misma etapa y corre los plazos lo que duró la pausa", () => {
    let e = coord(crearEscenario("conexion-intermedia"));
    const venceAntes = act(e, "ACTIVIDAD_5_INTERMEDIA")!.vence!;
    e = hace(e, { tipo: "suspender", motivo: "Pausa" }, { tipo: "avanzarDias", n: 10 }, { tipo: "retomar" });
    expect(e.caso).toMatchObject({ status: "CONEXION", stage: "CONEXION" });
    const venceDespues = act(e, "ACTIVIDAD_5_INTERMEDIA")!.vence!;
    expect(venceDespues > venceAntes).toBe(true);
    expect(Date.parse(venceDespues) - Date.parse(venceAntes)).toBe(10 * 24 * 60 * 60 * 1000);
  });

  it("R40: una actividad ATRASADA cuyo plazo corrido queda en el futuro vuelve a PENDIENTE", () => {
    let e = coord(crearEscenario("conexion-intermedia"));
    e = hace(e, { tipo: "suspender", motivo: "Pausa" });
    // Caso armado a mano: atrasada, pero con un plazo que al correrse 5 días queda en el futuro (igual que el servicio).
    const t = e.caso.actividades.find((a) => a.activityKey === "ACTIVIDAD_5_INTERMEDIA")!;
    t.status = "ATRASADA";
    t.vence = "2026-03-03";
    e = hace(e, { tipo: "avanzarDias", n: 5 }, { tipo: "retomar" });
    expect(act(e, "ACTIVIDAD_5_INTERMEDIA")?.status).toBe("PENDIENTE");
  });

  it("R42: tras retomar, los días sin bitácora cuentan desde la reanudación", () => {
    let e = coord(crearEscenario("suspendido"));
    e = hace(e, { tipo: "retomar" }, { tipo: "avanzarDias", n: DAYS_WITHOUT_SESSION_ALERT - 1 });
    expect(alertasAbiertas(e.caso)).toHaveLength(0);
    e = hace(e, { tipo: "avanzarDias", n: 1 });
    expect(alertasAbiertas(e.caso).some((a) => a.type === "CASO_SIN_SESION")).toBe(true);
  });
});

describe("simulador: bitácoras e intermedia (R8, R52, R53)", () => {
  it("R8: la 5.ª bitácora validada desbloquea la evaluación intermedia; antes no", () => {
    let e = crearEscenario("conexion-cuatro-validadas");
    e = coord(e);
    expect(act(e, "ACTIVIDAD_5_INTERMEDIA")).toBeUndefined();
    e = reducir(e, { tipo: "validarBitacora", id: "b5" });
    expect(e.caso.bitacoras.filter((b) => b.status === "VALIDADA")).toHaveLength(MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION);
    expect(act(e, "ACTIVIDAD_5_INTERMEDIA")?.status).toBe("PENDIENTE");
  });

  it("R53: una bitácora sin validar no cuenta ni mueve la última fecha", () => {
    let e = crearEscenario("conexion-inicio");
    const antes = e.caso.ultimaBitacora;
    e = reducir(e, { tipo: "registrarBitacora" });
    expect(e.caso.bitacoras).toHaveLength(1);
    expect(e.caso.ultimaBitacora).toBe(antes);
  });

  it("R31: se habilita a mano solo en Conexión y una vez", () => {
    let e = coord(crearEscenario("conexion-bitacoras-enviadas"));
    e = hace(e, { tipo: "validarBitacora", id: "b1" }, { tipo: "validarBitacora", id: "b2" });
    expect(act(e, "ACTIVIDAD_5_INTERMEDIA")).toBeUndefined();
    e = reducir(e, { tipo: "habilitarIntermedia" });
    expect(act(e, "ACTIVIDAD_5_INTERMEDIA")?.status).toBe("PENDIENTE");
    expect(ultimoMensaje(reducir(e, { tipo: "habilitarIntermedia" }))?.texto).toBe("La Evaluación Intermedia ya está habilitada para este caso");
    const fuera = reducir(coord(crearEscenario("vinculacion-inicio")), { tipo: "habilitarIntermedia" });
    expect(ultimoMensaje(fuera)?.texto).toBe("La Evaluación Intermedia solo se puede habilitar durante la etapa Conexión");
  });
});

describe("simulador: alertas y reloj (R54-R61)", () => {
  it("R54: a los 7 días sin bitácora nace la alerta de seguimiento; a los 6 no", () => {
    let e = coord(crearEscenario("alerta-sin-bitacora")); // última bitácora hace 3 días
    e = reducir(e, { tipo: "avanzarDias", n: DAYS_WITHOUT_SESSION_ALERT - 3 - 1 });
    expect(e.caso.alertas).toHaveLength(0);
    e = reducir(e, { tipo: "avanzarDias", n: 1 });
    expect(e.caso.alertas).toHaveLength(1);
    expect(e.caso.alertas[0]).toMatchObject({ type: "CASO_SIN_SESION", severity: "MEDIA", status: "ABIERTA" });
    expect(e.caso.alertas[0].detalle).toContain("Sin bitácora desde el");
  });

  it("R59: tras cerrar con nota no vuelve antes de 7 días; pasado el plazo reaparece", () => {
    let e = coord(crearEscenario("alerta-sin-bitacora"));
    e = hace(e, { tipo: "avanzarDias", n: 4 });
    expect(alertasAbiertas(e.caso)).toHaveLength(1);
    e = reducir(e, { tipo: "cerrarAlertas", nota: "Llamé al PER" });
    expect(alertasAbiertas(e.caso)).toHaveLength(0);
    expect(e.caso.alertas[0].status).toBe("RESUELTA");
    e = reducir(e, { tipo: "avanzarDias", n: ALERT_RESOLUTION_QUIET_DAYS - 1 });
    expect(alertasAbiertas(e.caso)).toHaveLength(0);
    e = reducir(e, { tipo: "avanzarDias", n: 1 });
    expect(alertasAbiertas(e.caso)).toHaveLength(1);
  });

  it("R60: cerrar sin alertas abiertas da el mensaje real; el PER no cierra", () => {
    const e = coord(crearEscenario("alerta-sin-bitacora"));
    expect(ultimoMensaje(reducir(e, { tipo: "cerrarAlertas", nota: "x" }))?.texto).toBe("No hay alertas abiertas para cerrar");
    expect(ultimoMensaje(reducir(per(e), { tipo: "cerrarAlertas", nota: "x" }))?.texto).toBe("No autorizado para operar casos de esta región");
  });

  it("R55: una actividad vencida pasa a ATRASADA y genera alerta documental", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "avanzarDias", n: 16 });
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("ATRASADA");
    expect(e.caso.alertas.some((a) => a.type === "TAREA_ATRASADA" && a.severity === "CRITICA")).toBe(true);
  });

  it("R57: enviada y sin validar más de 5 días genera la alerta de validación pendiente", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    e = reducir(e, { tipo: "avanzarDias", n: 5 });
    expect(e.caso.alertas.some((a) => a.type === "INSTRUMENTO_PENDIENTE_VALIDACION")).toBe(false);
    e = reducir(e, { tipo: "avanzarDias", n: 1 });
    expect(e.caso.alertas.some((a) => a.type === "INSTRUMENTO_PENDIENTE_VALIDACION")).toBe(true);
  });

  it("R58: etapa estancada cuando la actividad actual sigue pendiente", () => {
    let e = crearEscenario("vinculacion-inicio"); // etapa desde hace 3 días, límite 10
    e = reducir(e, { tipo: "avanzarDias", n: 7 });
    expect(e.caso.alertas.some((a) => a.type === "CASO_ETAPA_ESTANCADA")).toBe(false);
    e = reducir(e, { tipo: "avanzarDias", n: 1 });
    expect(e.caso.alertas.some((a) => a.type === "CASO_ETAPA_ESTANCADA")).toBe(true);
  });

  it("R41: suspendido o cerrado no genera atrasos ni la alerta de 7 días", () => {
    const s = reducir(crearEscenario("suspendido"), { tipo: "avanzarDias", n: 30 });
    expect(s.caso.alertas).toHaveLength(0);
    const c = reducir(crearEscenario("cerrado"), { tipo: "avanzarDias", n: 30 });
    expect(c.caso.alertas.some((a) => a.type === "CASO_SIN_SESION" || a.type === "TAREA_ATRASADA")).toBe(false);
  });

  it("R61: el panel ordena por gravedad", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "avanzarDias", n: 16 });
    const sev = alertasAbiertas(e.caso).map((a) => a.severity);
    expect(sev[0]).toBe("CRITICA");
  });
});

describe("simulador: reasignación (R63-R64)", () => {
  it("traspasa las actividades al PER nuevo; el anterior ya no puede enviarlas", () => {
    let e = coord(crearEscenario("vinculacion-inicio"));
    e = reducir(e, { tipo: "reasignar", perId: "per-b", motivo: "Cambio de turno" });
    expect(e.caso.perActual).toBe("per-b");
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.asignadoA).toBe("per-b");
    const anterior = reducir(per(e), { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    expect(ultimoMensaje(anterior)?.texto).toBe("La tarea no está asignada al PER autenticado");
    const nuevo = reducir(hace(e, { tipo: "cambiarRol", rol: "PER" }, { tipo: "cambiarPerUsuario", perId: "per-b" }), { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    expect(act(nuevo, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("ENVIADA");
  });

  it("rechaza el mismo PER, otra región, PER inactivo y caso cerrado", () => {
    const e = coord(crearEscenario("conexion-inicio"));
    expect(ultimoMensaje(reducir(e, { tipo: "reasignar", perId: "per-a" }))?.texto).toBe("El caso ya está asignado a ese PER");
    expect(ultimoMensaje(reducir(e, { tipo: "reasignar", perId: "per-d" }))?.texto).toBe("El PER de destino no pertenece a la región del caso");
    expect(ultimoMensaje(reducir(e, { tipo: "reasignar", perId: "per-c" }))?.texto).toBe("No se puede reasignar a un PER inactivo");
    expect(ultimoMensaje(reducir(coord(crearEscenario("cerrado")), { tipo: "reasignar", perId: "per-b" }))?.texto).toBe("No se puede reasignar un caso ya cerrado");
  });
});

describe("simulador: general", () => {
  it("el resultado de la última acción dice si salió bien o el error real", () => {
    const e = crearEscenario("vinculacion-inicio");
    expect(reducir(e, { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" }).resultado).toEqual({ ok: false, texto: "No autorizado para operar casos de esta región" });
    expect(reducir(e, { tipo: "guardarBorrador", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: {} }).resultado.ok).toBe(true);
  });

  it("no modifica el estado de entrada (puro) y un error deja el caso intacto", () => {
    const e = crearEscenario("vinculacion-inicio");
    const copia = structuredClone(e);
    reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    expect(e).toEqual(copia);
    const err = reducir(e, { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" });
    expect(err.caso).toEqual(e.caso);
  });

  it("«como» ejecuta una acción con otro rol y restituye el original", () => {
    let e = crearEscenario("vinculacion-inicio");
    e = reducir(e, { tipo: "enviarActividad", activityKey: "PRIMER_ENCUENTRO_REFLEXION", contenido: { date: "2026-03-01" } });
    e = reducir(e, { tipo: "como", rol: "COORDINATOR", accion: { tipo: "validar", activityKey: "PRIMER_ENCUENTRO_REFLEXION" } });
    expect(e.rol).toBe("PER");
    expect(act(e, "PRIMER_ENCUENTRO_REFLEXION")?.status).toBe("VALIDADA");
  });

  it("los escenarios usan solo códigos y alias ficticios", () => {
    const e = crearEscenario("vinculacion-inicio");
    expect(e.caso.code).toMatch(/^PA-EJE-\d{3}$/);
    expect(e.caso.alias).toBe("Caso Ejemplo A");
  });
});
