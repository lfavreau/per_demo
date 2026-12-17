// Ejercicios de la guía. Cada uno declara su escenario inicial, el sandbox que se muestra y una meta
// verificable sobre el estado del simulador (más, a veces, señales de interfaz). Datos puros: sin React.
import { CLOSED_CASE_MESSAGE, SUSPENDED_CASE_MESSAGE } from "@/lib/case-status";
import { DAYS_WITHOUT_SESSION_ALERT, MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";
import { HOY_INICIAL, type EscenarioId } from "./escenarios";
import { alertasAbiertas, diasEntre, type ActividadSim, type EstadoSandbox } from "./simulador";
import type { RolGuia } from "./tipos";

export type SandboxId =
  | "etapa-per"
  | "agenda"
  | "historial"
  | "validacion"
  | "fase-etapa"
  | "fase-suspension"
  | "fase-retiro"
  | "fase-reasignar"
  | "alertas"
  | "ingreso-nomina"
  | "ingreso-registro"
  | "linea-estados"
  | "supervisiones"
  | "recorrido-per"
  | "recorrido-coord";

export type Senales = ReadonlySet<string>;

export interface EjercicioDef {
  /** Se guarda tal cual en el progreso: no lo cambies una vez publicado. */
  id: string;
  rol: RolGuia;
  capituloId: string;
  titulo: string;
  /** Qué hay que lograr, en segunda persona. */
  enunciado: string;
  pistas: string[];
  escenario: EscenarioId;
  sandbox: SandboxId;
  meta: (estado: EstadoSandbox, senales: Senales) => boolean;
}

const act = (e: EstadoSandbox, key: string): ActividadSim | undefined => e.caso.actividades.find((a) => a.activityKey === key);
const estaEn = (e: EstadoSandbox, key: string, ...estados: string[]) => estados.includes(act(e, key)?.status ?? "");
const huboError = (e: EstadoSandbox, texto: string) => e.mensajes.some((m) => m.tipo === "error" && m.texto === texto);
const eventosDe = (e: EstadoSandbox, key: string) => act(e, key)?.eventos ?? [];

const ETAPAS_LINEA = ["VINCULACION", "CONEXION", "FINALIZACION"];

export const EJERCICIOS: EjercicioDef[] = [
  // ───────── PER ─────────
  {
    id: "per/p2-abrir-devuelto",
    rol: "per",
    capituloId: "mi-agenda",
    titulo: "Encuentra el caso con una devolución",
    enunciado: "Entra al caso que tiene una actividad devuelta por coordinación y lee la nota.",
    pistas: ["Fíjate en la etiqueta roja «Devuelta» y en el aviso de arriba."],
    escenario: "vinculacion-inicio",
    sandbox: "agenda",
    meta: (_e, s) => s.has("abrio-caso-devuelto"),
  },
  {
    id: "per/p3-etapas",
    rol: "per",
    capituloId: "etapas",
    titulo: "Recorre las tres etapas",
    enunciado: "Toca cada una de las tres etapas del diagrama (Vinculación, Conexión y Finalización) y lee qué se hace en ellas.",
    pistas: ["Cada estado del diagrama es un botón."],
    escenario: "vinculacion-inicio",
    sandbox: "linea-estados",
    meta: (_e, s) => ETAPAS_LINEA.every((id) => s.has(`estado:${id}`)),
  },
  {
    id: "per/p4-enviar-primer-encuentro",
    rol: "per",
    capituloId: "completar-actividad",
    titulo: "Envía el Primer encuentro",
    enunciado: "Completa y envía a coordinación el formulario «Primer encuentro. Reflexión personal del PER».",
    pistas: ["Pon la fecha del encuentro y escribe la reflexión.", "Cuando el formulario esté completo, pulsa «Enviar a Coordinación»."],
    escenario: "vinculacion-inicio",
    sandbox: "etapa-per",
    meta: (e) => estaEn(e, "PRIMER_ENCUENTRO_REFLEXION", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p5-borrador-y-enviar",
    rol: "per",
    capituloId: "borrador-o-enviar",
    titulo: "Guarda un borrador y luego envía",
    enunciado: "Guarda el Primer encuentro como borrador, y después complétalo y envíalo.",
    pistas: ["«Guardar borrador» no avisa a coordinación; «Enviar» sí.", "Si te equivocas, usa «Reiniciar ejercicio»."],
    escenario: "vinculacion-inicio",
    sandbox: "etapa-per",
    meta: (e) => eventosDe(e, "PRIMER_ENCUENTRO_REFLEXION").some((ev) => ev.a === "EN_CURSO") && estaEn(e, "PRIMER_ENCUENTRO_REFLEXION", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p6-mapa-de-ambitos",
    rol: "per",
    capituloId: "mapa-y-plan",
    titulo: "Actividad 3: marca la importancia de los ámbitos",
    enunciado: "Completa el mapa de recursos y necesidades: marca al menos 2 ámbitos con su prioridad y envíalo.",
    pistas: ["Cada ámbito tiene una prioridad (importancia).", "La Actividad 4 solo se abre cuando coordinación valida la 3."],
    escenario: "vinculacion-mapa",
    sandbox: "etapa-per",
    meta: (e) => {
      const dominios = (act(e, "ACTIVIDAD_3_MAPA_RECURSOS")?.contenido?.domains as Array<{ importance?: string }> | undefined) ?? [];
      return estaEn(e, "ACTIVIDAD_3_MAPA_RECURSOS", "ENVIADA", "EN_REVISION", "VALIDADA") && dominios.filter((d) => d.importance).length >= 2;
    },
  },
  {
    id: "per/p6-plan-con-semana",
    rol: "per",
    capituloId: "mapa-y-plan",
    titulo: "Actividad 4: un objetivo con semana meta",
    enunciado: "Planifica al menos un objetivo, indica la semana meta y envía la Actividad 4.",
    pistas: ["La semana meta es un número entre 1 y 52 (o déjala vacía si aún no la sabes)."],
    escenario: "vinculacion-plan",
    sandbox: "etapa-per",
    meta: (e) => {
      const metas = (act(e, "ACTIVIDAD_4_PLANIFICACION")?.contenido?.goals as Array<{ targetWeek?: unknown }> | undefined) ?? [];
      return estaEn(e, "ACTIVIDAD_4_PLANIFICACION", "ENVIADA", "EN_REVISION", "VALIDADA") && metas.some((g) => Number(g.targetWeek) >= 1);
    },
  },
  {
    id: "per/p7-corregir-y-reenviar",
    rol: "per",
    capituloId: "devoluciones",
    titulo: "Corrige una actividad devuelta",
    enunciado: "Coordinación devolvió la Actividad 1. Lee la nota, corrige y vuelve a enviarla.",
    pistas: ["La nota de coordinación aparece sobre el formulario.", "Al reenviar, la actividad vuelve a estar «Enviada»."],
    escenario: "vinculacion-devuelta",
    sandbox: "etapa-per",
    meta: (e) => estaEn(e, "ACTIVIDAD_1_MOTIVACIONES", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p8-registrar-bitacora",
    rol: "per",
    capituloId: "bitacora",
    titulo: "Registra una bitácora",
    enunciado: "Registra un contacto de acompañamiento con el formulario de Registro de Acompañamiento.",
    pistas: ["Completa la fecha y lo que se pide, y envía el registro.", `Con ${MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION} bitácoras validadas se habilita la evaluación intermedia.`],
    escenario: "conexion-inicio",
    sandbox: "etapa-per",
    meta: (e) => e.caso.bitacoras.length >= 1,
  },
  {
    id: "per/p9-evaluacion-intermedia",
    rol: "per",
    capituloId: "evaluacion-intermedia",
    titulo: "Completa la evaluación intermedia",
    enunciado: "Ya tienes bitácoras validadas: completa y envía la evaluación intermedia.",
    pistas: ["Aparece en la lista de actividades de la etapa de Conexión."],
    escenario: "conexion-intermedia",
    sandbox: "etapa-per",
    meta: (e) => estaEn(e, "ACTIVIDAD_5_INTERMEDIA", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p10-encuesta",
    rol: "per",
    capituloId: "finalizacion",
    titulo: "Entrega el enlace de la encuesta",
    enunciado: "Pega un enlace en la Encuesta de satisfacción y envíala.",
    pistas: ["Para esta práctica sirve cualquier enlace que empiece con https://."],
    escenario: "finalizacion-inicio",
    sandbox: "etapa-per",
    meta: (e) => estaEn(e, "ENCUESTA_SATISFACCION", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p11-formulario-abandono",
    rol: "per",
    capituloId: "abandono",
    titulo: "Completa el formulario de abandono",
    enunciado: "Coordinación inició el retiro de la persona. Completa y envía el formulario de abandono.",
    pistas: ["El aviso amarillo de arriba tiene el botón que abre el formulario."],
    escenario: "retiro-iniciado",
    sandbox: "etapa-per",
    meta: (e) => estaEn(e, "FORMULARIO_ABANDONO_PER", "ENVIADA", "EN_REVISION", "VALIDADA") || estaEn(e, "FORMULARIO_ABANDONO_PA", "ENVIADA", "EN_REVISION", "VALIDADA"),
  },
  {
    id: "per/p12-caso-suspendido",
    rol: "per",
    capituloId: "suspendido-o-cerrado",
    titulo: "Caso suspendido: lee el mensaje",
    enunciado: "El caso está suspendido. Intenta registrar una bitácora y lee el mensaje que te da el sistema.",
    pistas: ["Usa el botón de la «Zona de práctica»."],
    escenario: "suspendido",
    sandbox: "etapa-per",
    meta: (e) => huboError(e, SUSPENDED_CASE_MESSAGE),
  },
  {
    id: "per/p12-caso-cerrado",
    rol: "per",
    capituloId: "suspendido-o-cerrado",
    titulo: "Caso cerrado: lee el mensaje",
    enunciado: "El caso ya está cerrado. Intenta registrar una bitácora y lee el mensaje.",
    pistas: ["Un caso cerrado no se reabre."],
    escenario: "cerrado",
    sandbox: "etapa-per",
    meta: (e) => huboError(e, CLOSED_CASE_MESSAGE),
  },
  {
    id: "per/p13-historial",
    rol: "per",
    capituloId: "historial",
    titulo: "Revisa el historial de una actividad",
    enunciado: "Abre una actividad del historial y lee quién hizo cada cambio y cuándo. Fíjate en las que quedaron canceladas al cerrar.",
    pistas: ["Pulsa «Ver» en cualquiera de las actividades."],
    escenario: "cerrado",
    sandbox: "historial",
    meta: (_e, s) => s.has("abrio-historial"),
  },
  {
    id: "per/p14-ver-nacer-alerta",
    rol: "per",
    capituloId: "alertas",
    titulo: `Mira nacer una alerta (${DAYS_WITHOUT_SESSION_ALERT} días sin bitácora)`,
    enunciado: "Haz pasar el tiempo sin registrar bitácoras hasta que coordinación vea la alerta «sin bitácora».",
    pistas: ["Usa los botones «+N días» del reloj.", "Si registras una bitácora a tiempo, la alerta no nace."],
    escenario: "alerta-sin-bitacora",
    sandbox: "alertas",
    meta: (e) => alertasAbiertas(e.caso).some((a) => a.type === "CASO_SIN_SESION"),
  },
  {
    id: "per/p15-recorrido",
    rol: "per",
    capituloId: "recorrido-completo",
    titulo: "De Conexión al egreso",
    enunciado: "Lleva el caso hasta el egreso: pasa a Finalización, completa y valida cada actividad y egresa.",
    pistas: ["Coordinación la simula el sistema con los botones «Simular que coordinación valida».", "Las actividades de Finalización van en orden."],
    escenario: "recorrido-final",
    sandbox: "recorrido-per",
    meta: (e) => e.caso.status === "EGRESO",
  },

  // ───────── Coordinación ─────────
  {
    id: "coord/c1-cerrar-alertas",
    rol: "coordinacion",
    capituloId: "resumen-regional",
    titulo: "Despliega un caso y cierra sus alertas",
    enunciado: "Abre el caso con alertas en el panel y ciérralas con una nota.",
    pistas: ["La nota queda guardada con la alerta."],
    escenario: "alerta-abierta",
    sandbox: "alertas",
    meta: (e) => e.caso.alertas.some((a) => a.status === "RESUELTA"),
  },
  {
    id: "coord/c2-silencio-tras-cerrar",
    rol: "coordinacion",
    capituloId: "las-alertas",
    titulo: "Cierra una alerta y comprueba el silencio",
    enunciado: "Haz nacer la alerta «sin bitácora», ciérrala con una nota y avanza el tiempo: no debe volver antes de que pase el silencio.",
    pistas: ["Primero avanza el reloj hasta que aparezca la alerta.", "Después de cerrarla, avanza unos días y mira que no reaparece."],
    escenario: "alerta-sin-bitacora",
    sandbox: "alertas",
    meta: (e) => {
      const cerrada = e.caso.alertas.find((a) => a.type === "CASO_SIN_SESION" && a.status === "RESUELTA");
      return !!cerrada && alertasAbiertas(e.caso).length === 0 && diasEntre(cerrada.actualizada, e.hoy) >= 1;
    },
  },
  {
    id: "coord/c3-asignar-per",
    rol: "coordinacion",
    capituloId: "registro-de-ingresos",
    titulo: "Selecciona a una persona y asígnale un PER",
    enunciado: "«Persona Ejemplo 1» está en lista de espera. Pásala a «Seleccionada» y asígnale un PER.",
    pistas: ["El estado de ingreso se cambia en la lista desplegable de la nómina.", "Solo las personas seleccionadas reciben PER."],
    escenario: "ingreso-inicial",
    sandbox: "ingreso-nomina",
    meta: (e) => !!e.ingreso?.candidatas.find((c) => c.id === "c1")?.casoCode,
  },
  {
    id: "coord/c4-reingreso",
    rol: "coordinacion",
    capituloId: "reingreso",
    titulo: "Registra un ingreso vinculado a un caso cerrado",
    enunciado: "Registra a una persona nueva que retoma el programa y vincúlala al caso cerrado ficticio.",
    pistas: ["El caso cerrado no se reabre: se crea un ingreso nuevo y se enlaza."],
    escenario: "ingreso-inicial",
    sandbox: "ingreso-registro",
    meta: (e) => !!e.ingreso?.candidatas.some((c) => c.casoAnteriorId),
  },
  {
    id: "coord/c6a-validar",
    rol: "coordinacion",
    capituloId: "validar-y-devolver",
    titulo: "Valida una actividad enviada",
    enunciado: "El PER envió una actividad. Valídala.",
    pistas: ["Usa «Simular que el PER la envía» en la zona de práctica y luego «Validar»."],
    escenario: "vinculacion-incompleta",
    sandbox: "validacion",
    meta: (e) => estaEn(e, "ACTIVIDAD_3_MAPA_RECURSOS", "VALIDADA"),
  },
  {
    id: "coord/c6b-validar-pendiente",
    rol: "coordinacion",
    capituloId: "validar-y-devolver",
    titulo: "Intenta validar algo que el PER no envió",
    enunciado: "Prueba a validar una actividad pendiente y lee el error.",
    pistas: ["Usa «Probar Validar aunque el PER no la haya enviado»."],
    escenario: "vinculacion-incompleta",
    sandbox: "validacion",
    meta: (e) => huboError(e, "Solo se puede validar una actividad enviada por el PER."),
  },
  {
    id: "coord/c6c-devolver",
    rol: "coordinacion",
    capituloId: "validar-y-devolver",
    titulo: "Devuelve una actividad con una nota",
    enunciado: "El PER envió una actividad con algo por mejorar. Devuélvela con una nota.",
    pistas: ["La nota es lo que lee el PER para corregir."],
    escenario: "vinculacion-incompleta",
    sandbox: "validacion",
    meta: (e) => estaEn(e, "ACTIVIDAD_3_MAPA_RECURSOS", "DEVUELTA"),
  },
  {
    id: "coord/c6d-reabrir-validada",
    rol: "coordinacion",
    capituloId: "validar-y-devolver",
    titulo: "Reabre algo que validaste por error",
    enunciado: "Corrige una actividad ya validada: pídele al PER que la edite, con un motivo.",
    pistas: ["Abre «Corregir algo que ya validaste»."],
    escenario: "vinculacion-incompleta",
    sandbox: "validacion",
    meta: (e) => e.caso.actividades.some((a) => a.reabierta),
  },
  {
    id: "coord/c7-bitacoras-e-intermedia",
    rol: "coordinacion",
    capituloId: "validar-bitacoras",
    titulo: "Valida 2 bitácoras y habilita la intermedia a mano",
    enunciado: `Valida las dos bitácoras enviadas y habilita la evaluación intermedia sin esperar a las ${MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION}.`,
    pistas: ["El panel de validación tiene un botón para habilitar la intermedia."],
    escenario: "conexion-bitacoras-enviadas",
    sandbox: "validacion",
    meta: (e) => e.caso.bitacoras.filter((b) => b.status === "VALIDADA").length >= 2 && !!act(e, "ACTIVIDAD_5_INTERMEDIA"),
  },
  {
    id: "coord/c8-no-aplica",
    rol: "coordinacion",
    capituloId: "no-aplica",
    titulo: "Marca una actividad opcional como «No aplica»",
    enunciado: "Reformular la Actividad 4 es opcional. Márcala «No aplica» con una nota.",
    pistas: ["Solo las actividades opcionales admiten «No aplica»."],
    escenario: "conexion-intermedia-validada",
    sandbox: "validacion",
    meta: (e) => estaEn(e, "REFORMULAR_ACTIVIDAD_4", "NO_APLICA"),
  },
  {
    id: "coord/c9a-avanzar",
    rol: "coordinacion",
    capituloId: "avanzar-etapa",
    titulo: "Avanza de etapa con la puerta cumplida",
    enunciado: "Todo lo de Vinculación está validado. Pasa el caso a Conexión.",
    pistas: ["El botón se habilita cuando la puerta está cumplida."],
    escenario: "vinculacion-puerta-cumplida",
    sandbox: "fase-etapa",
    meta: (e) => e.caso.stage === "CONEXION",
  },
  {
    id: "coord/c9b-avance-forzado",
    rol: "coordinacion",
    capituloId: "avanzar-etapa",
    titulo: "Avance forzado con motivo",
    enunciado: "Falta la Actividad 4, pero igual debes pasar a Conexión. Fuerza el avance con un motivo.",
    pistas: ["Queda en auditoría con lo que faltaba."],
    escenario: "vinculacion-incompleta",
    sandbox: "fase-etapa",
    meta: (e) => e.caso.stage === "CONEXION",
  },
  {
    id: "coord/c10-suspender-y-retomar",
    rol: "coordinacion",
    capituloId: "suspender-y-retomar",
    titulo: "Suspende, deja pasar 10 días y retoma",
    enunciado: "Suspende el caso con un motivo, avanza el reloj 10 días y retómalo.",
    pistas: ["Al retomar, los plazos se corren lo que duró la pausa."],
    escenario: "conexion-lista",
    sandbox: "fase-suspension",
    meta: (e) => !!e.caso.reanudadoEl && e.caso.status === "CONEXION" && diasEntre(HOY_INICIAL, e.hoy) >= 10,
  },
  {
    id: "coord/c11-retiro",
    rol: "coordinacion",
    capituloId: "retiro-y-desercion",
    titulo: "Cierra un caso por deserción",
    enunciado: "Inicia el retiro, simula que el PER envía el formulario de abandono, valídalo y cierra el caso por deserción.",
    pistas: ["Sin el formulario de abandono validado, el cierre no se permite."],
    escenario: "conexion-inicio-coord",
    sandbox: "fase-retiro",
    meta: (e) => e.caso.status === "DESERCION",
  },
  {
    id: "coord/c12-egreso",
    rol: "coordinacion",
    capituloId: "egreso",
    titulo: "Egresa un caso",
    enunciado: "Finalización está completa. Egresa el caso.",
    pistas: ["El egreso cancela con nota lo que quedara pendiente."],
    escenario: "finalizacion-lista",
    sandbox: "fase-etapa",
    meta: (e) => e.caso.status === "EGRESO",
  },
  {
    id: "coord/c13-reasignar",
    rol: "coordinacion",
    capituloId: "reasignar",
    titulo: "Reasigna el caso a otro PER",
    enunciado: "Pasa el caso a «PER Ejemplo B».",
    pistas: ["Un PER inactivo o de otra región no se puede elegir."],
    escenario: "conexion-inicio-coord",
    sandbox: "fase-reasignar",
    meta: (e) => e.caso.perActual === "per-b" && e.caso.actividades.every((a) => a.asignadoA === "per-b" || ["VALIDADA", "CANCELADA", "NO_APLICA"].includes(a.status)),
  },
  {
    id: "coord/c14-supervision",
    rol: "coordinacion",
    capituloId: "supervisiones",
    titulo: "Registra una supervisión y mira el color",
    enunciado: "El PER Ejemplo A está en rojo. Registra su supervisión de hoy y observa cómo cambia.",
    pistas: ["El semáforo se calcula con los días desde la última supervisión."],
    escenario: "ingreso-inicial",
    sandbox: "supervisiones",
    meta: (_e, s) => s.has("supervision:per-a"),
  },
  {
    id: "coord/c15-mapa",
    rol: "coordinacion",
    capituloId: "mapa-de-casos",
    titulo: "Explora todos los estados",
    enunciado: "Toca los siete estados del diagrama y lee qué permite y qué prohíbe cada uno.",
    pistas: ["Pasa el mouse (o toca) las flechas tachadas para ver el mensaje real de la app."],
    escenario: "vinculacion-inicio",
    sandbox: "linea-estados",
    meta: (_e, s) => ["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO", "RETIRO_VOLUNTARIO", "DESERCION", "SUSPENDIDA"].every((id) => s.has(`estado:${id}`)),
  },
  {
    id: "coord/c16-recorrido",
    rol: "coordinacion",
    capituloId: "recorrido-completo",
    titulo: "De Conexión al egreso",
    enunciado: "Pasa a Finalización, simula lo que hace el PER, valida cada actividad y egresa el caso.",
    pistas: ["Las actividades de Finalización se habilitan una tras otra, a medida que validas."],
    escenario: "recorrido-final",
    sandbox: "recorrido-coord",
    meta: (e) => e.caso.status === "EGRESO",
  },
];

export const ejerciciosDeCapitulo = (rol: RolGuia, capituloId: string) => EJERCICIOS.filter((x) => x.rol === rol && x.capituloId === capituloId);
export const getEjercicio = (id: string) => EJERCICIOS.find((x) => x.id === id);
