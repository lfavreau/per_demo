/**
 * Plan de pruebas de flujo — parte ampliada (docs/PlanPruebasFlujo.md, bloques J a N).
 *
 * - J: recorrido completo de ingreso a egreso llenando TODOS los campos de cada actividad y bitácora.
 * - K: idas y vueltas de corrección (enviar → devolver → reenviar → pedir corrección → ... → validar),
 *      ediciones repetidas por el PER y por coordinación, objetivos editados varias veces.
 * - L: reasignaciones (corrección del traspaso de actividades) en distintos momentos.
 * - M: sincronización de borradores sin conexión.
 *
 * Usa sus propias regiones (Los Ríos y Biobío) para no depender del orden con flujo-completo.test.ts.
 */
import { describe, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import * as coord from "@/app/actions/coordinator";
import * as itin from "@/app/actions/itinerary";
import * as per from "@/app/actions/per";
import { getCaseActivityHistory } from "@/server/services/itinerary.service";
import { computeKpis } from "@/server/services/reports.service";
import { transitionCaseStatus } from "@/server/services/cases.service";
import { RECOVERY_DOMAINS } from "@/lib/instrument-itinerary";
import {
  HOY, VALORES, type U,
  usuario, como, fd, redir, tarea, estadoTarea, caso, perfil, enviar, validar, devolver, enviarYValidar,
  transicion, bitacora, ultimaBitacora, validarBitacora, devolverBitacora, crearPer, registrarPersona, asignar,
  casoDe, nuevoCaso, reasignar, eventos, avisos,
} from "./utilidades";

const A: Record<string, U> = {};
const K: Record<string, string> = {};

// ---------- valores completos (todos los campos) ----------

const EVALUACION_COMPLETA = {
  date: HOY,
  advances: "avance",
  difficulties: "dificultad",
  keyResources: "recurso",
  skillsLearned: "habilidad",
  autonomyReadiness: "preparado",
  futureActions: "accion",
  adjustmentsNeeded: "ninguno",
  jointComments: "comentario",
};
const COMPLETO: Record<string, Record<string, unknown>> = {
  PRIMER_ENCUENTRO_REFLEXION: { date: "2026-10-01", reflection: "reflexion" },
  ACTIVIDAD_1_MOTIVACIONES: { date: "2026-10-03", motivations: "motivacion", expectations: "expectativa" },
  ACTIVIDAD_2_ANTECEDENTES: {
    date: "2026-10-06",
    alias: "Lu",
    talksAboutSelf: "si",
    freeTimeActivities: "caminar",
    hobbies: "musica",
    wantToLearn: "ingles",
    currentWork: "no",
    proudMoment: "titulo",
    groupOrAlone: "grupo",
    favoriteConversations: "deporte",
    comfortFactors: "cafe",
    mediaPreferences: "series",
    favoritePlace: "playa",
    anythingElse: "nada",
    howDidYouFeel: "bien",
    extraQuestions: "ninguna",
  },
  ACTIVIDAD_3_MAPA_RECURSOS: {
    date: "2026-10-10",
    domains: RECOVERY_DOMAINS.map((d, i) => ({
      recoveryDomainId: d,
      needs: `n${i}`,
      strengths: `f${i}`,
      importance: ["ALTO", "MEDIO", "BAJO"][i % 3],
    })),
  },
  ACTIVIDAD_4_PLANIFICACION: {
    date: "2026-10-13",
    goals: [
      { recoveryDomainId: "Empleo", objective: "trabajo", resources: "omil", activities: "cv", targetWeek: 8 },
      { recoveryDomainId: "Apoyo social", objective: "red", resources: "familia", activities: "visitas", targetWeek: 12 },
      { recoveryDomainId: "Física y mental", objective: "salud", resources: "cesfam", activities: "control", targetWeek: 20 },
    ],
  },
  ACTIVIDAD_5_INTERMEDIA: { ...EVALUACION_COMPLETA },
  REFORMULAR_ACTIVIDAD_4: {
    date: HOY,
    goals: [
      { recoveryDomainId: "Empleo", objective: "trabajo formal", resources: "omil", activities: "entrevistas", targetWeek: 24 },
      { recoveryDomainId: "Educación y formación", objective: "curso", resources: "sence", activities: "inscripcion", targetWeek: 30 },
    ],
  },
  ACTIVIDAD_5_FINAL: { ...EVALUACION_COMPLETA, advances: "avance final" },
  ACTIVIDAD_6_REFLEXION_FINAL: { date: HOY, personalReflections: "cierre" },
  FORMULARIO_ABANDONO_PA: { date: HOY, reason: "motivo", observations: "obs" },
};

const MODALIDADES = ["PRESENCIAL", "TELEFONICA", "VIDEOLLAMADA", "MENSAJERIA", "OTRA"];
const EMOCIONES = ["BIEN", "NEUTRO", "TRISTE", "MOLESTO"];

/** Bitácora con todos los campos, ligada a un objetivo vigente del caso. */
async function bitacoraCompleta(perU: U, caseId: string, i: number, attendance = "REALIZADA") {
  const goal = await prisma.iAPGoal.findFirst({ where: { iapRecord: { paCaseId: caseId }, isCurrent: true }, orderBy: { createdAt: "asc" } });
  const r = await bitacora(perU, caseId, {
    date: HOY,
    modality: MODALIDADES[i % MODALIDADES.length],
    durationMinutes: 45 + i,
    recoveryDomainId: goal?.recoveryDomainId ?? "Empleo",
    iapGoalId: goal?.id,
    summary: `sesion ${i}`,
    agreements: "acuerdo",
    difficulties: "dificultad",
    nextAction: "proxima",
    perEmotion: EMOCIONES[i % EMOCIONES.length],
    perReflection: "reflexion",
    attendance,
  });
  expect(r).toEqual({ success: true });
  return ultimaBitacora(caseId);
}

/** Envía con todos los campos y compara lo guardado con lo enviado. */
async function enviarCompleto(perU: U, coordU: U, caseId: string, key: string) {
  const id = await enviar(perU, caseId, key, COMPLETO[key]);
  const guardado = JSON.parse((await prisma.task.findUniqueOrThrow({ where: { id } })).contentJson!);
  for (const [campo, valor] of Object.entries(COMPLETO[key])) {
    if (campo === "goals") {
      expect(guardado.goals.map((g: any) => g.objective)).toEqual((valor as any[]).map((g) => g.objective));
      expect(guardado.goals.every((g: any) => g.id)).toBe(true);
    } else {
      expect(guardado[campo], `${key}.${campo}`).toEqual(valor);
    }
  }
  await validar(coordU, caseId, key);
  return id;
}

describe("J. Recorrido completo con todos los campos (Los Ríos)", () => {
  test("J00 actores: admin crea PER en Los Ríos y Biobío", async () => {
    A.admin = await usuario("admin@per2026.cl");
    A.coordLos = await usuario("coord.losrios@per2026.cl");
    A.coordBio = await usuario("coord.biobio@per2026.cl");
    A.cuatro = await crearPer(A.admin, "per.cuatro", "Los Ríos");
    A.cinco = await crearPer(A.admin, "per.cinco", "Los Ríos");
    A.bio1 = await crearPer(A.admin, "per.bio1", "Biobío");
    A.bio2 = await crearPer(A.admin, "per.bio2", "Biobío");
  });

  test("J01 registro de la persona con todos los datos y asignación", async () => {
    const cand = await registrarPersona(A.coordLos, "Lucía", "SELECCIONADA", {
      notes: "derivada por cesfam",
      gender: "FEMENINO",
      ageRange: "18-29",
    });
    expect(cand.notes).toBe("derivada por cesfam");
    expect((await asignar(A.coordLos, cand.id, "per.cuatro@per2026.cl")).status).toBe("success");
    const c = await casoDe(cand.id);
    K.lu = c.id;
    expect(c.code).toBe("PA-LOS-001");
    expect(c.genderSelfId).toBe("FEMENINO");
    expect(c.ageRange).toBe("18-29");
  });

  test("J02 Vinculación: todas las actividades con todos sus campos", async () => {
    for (const key of ["PRIMER_ENCUENTRO_REFLEXION", "ACTIVIDAD_1_MOTIVACIONES", "ACTIVIDAD_2_ANTECEDENTES", "ACTIVIDAD_3_MAPA_RECURSOS", "ACTIVIDAD_4_PLANIFICACION"]) {
      await enviarCompleto(A.cuatro, A.coordLos, K.lu, key);
    }
    expect((await caso(K.lu)).alias).toBe("Lu");
    const mapas = await prisma.iAPDomainMap.findMany({ where: { iapRecord: { paCaseId: K.lu } } });
    expect(mapas.length).toBe(9);
    expect(new Set(mapas.map((m) => m.recoveryDomainId))).toEqual(new Set(RECOVERY_DOMAINS));
    expect(mapas.every((m) => m.needs && m.strengths && m.importance)).toBe(true);
    const goals = await prisma.iAPGoal.findMany({ where: { iapRecord: { paCaseId: K.lu } }, orderBy: { createdAt: "asc" } });
    expect(goals.map((g) => g.targetWeek)).toEqual([8, 12, 20]);
    expect(goals.every((g) => g.version === 1 && g.isCurrent)).toBe(true);
  });

  test("J03 bitácoras completas en Vinculación (todas las modalidades, emociones y una inasistencia)", async () => {
    for (let i = 0; i < 2; i++) await validarBitacora(A.coordLos, (await bitacoraCompleta(A.cuatro, K.lu, i)).id);
    const falta = await bitacoraCompleta(A.cuatro, K.lu, 2, "NO_ASISTE_PA");
    await validarBitacora(A.coordLos, falta.id);
    const s = await prisma.sessionLog.findUniqueOrThrow({ where: { id: falta.id } });
    expect(s.stage).toBe("VINCULACION");
    expect(s.iapGoalId).toBeTruthy();
    expect(s.durationMinutes).toBe(47);
    expect(s.perEmotion).toBe("TRISTE");
    expect([s.agreements, s.difficulties, s.nextAction, s.perReflection].every(Boolean)).toBe(true);
    expect(await transicion(A.coordLos, K.lu, "CONEXION", "")).toBeNull();
  });

  test("J04 Conexión: bitácoras hasta desbloquear la intermedia, evaluación completa y reformulación", async () => {
    // Ya hay 3 validadas (incluida la inasistencia): faltan 2 para llegar a 5.
    for (let i = 3; i < 5; i++) {
      expect(await tarea(K.lu, "ACTIVIDAD_5_INTERMEDIA")).toBeNull();
      const s = await bitacoraCompleta(A.cuatro, K.lu, i);
      expect(s.stage).toBe("CONEXION");
      await validarBitacora(A.coordLos, s.id);
    }
    await enviarCompleto(A.cuatro, A.coordLos, K.lu, "ACTIVIDAD_5_INTERMEDIA");
    await enviarCompleto(A.cuatro, A.coordLos, K.lu, "REFORMULAR_ACTIVIDAD_4");
    const vigentes = await prisma.iAPGoal.findMany({ where: { iapRecord: { paCaseId: K.lu }, isCurrent: true } });
    expect(vigentes.map((g) => g.version)).toEqual([2, 2]);
    // Las bitácoras nuevas se ligan a los objetivos reformulados
    const s = await bitacoraCompleta(A.cuatro, K.lu, 5);
    expect(vigentes.map((g) => g.id)).toContain(s.iapGoalId);
    await validarBitacora(A.coordLos, s.id);
    expect(await transicion(A.coordLos, K.lu, "FINALIZACION", "")).toBeNull();
  });

  test("J05 Finalización: evaluación final, reflexión, encuesta y egreso", async () => {
    await validarBitacora(A.coordLos, (await bitacoraCompleta(A.cuatro, K.lu, 6)).id);
    await enviarCompleto(A.cuatro, A.coordLos, K.lu, "ACTIVIDAD_5_FINAL");
    await enviarCompleto(A.cuatro, A.coordLos, K.lu, "ACTIVIDAD_6_REFLEXION_FINAL");
    const enc = await tarea(K.lu, "ENCUESTA_SATISFACCION");
    como(A.cuatro);
    expect(await per.submitTaskAction(enc!.id, "https://forms.example/encuesta-lu")).toEqual({ success: true });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: enc!.id } })).externalUrl).toBe("https://forms.example/encuesta-lu");
    await validar(A.coordLos, K.lu, "ENCUESTA_SATISFACCION");
    expect(await transicion(A.coordLos, K.lu, "EGRESO", "objetivos cumplidos")).toBeNull();
  });

  test("J06 el caso egresado queda coherente (historiales, requisitos, sin pendientes)", async () => {
    const c = await caso(K.lu);
    expect(c.status).toBe("EGRESO");
    expect(c.exAnteTaskId && c.exPostTaskId && c.satisfactionTaskId).toBeTruthy();
    const etapas = await prisma.caseStageHistory.findMany({ where: { paCaseId: K.lu }, orderBy: { enteredAt: "asc" } });
    expect(etapas.map((e) => e.stage)).toEqual(["VINCULACION", "CONEXION", "FINALIZACION"]);
    expect(etapas.every((e) => e.exitedAt)).toBe(true);
    const estados = await prisma.caseStatusHistory.findMany({ where: { paCaseId: K.lu }, orderBy: { at: "asc" } });
    expect(estados.map((e) => e.toStatus)).toEqual(["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO"]);
    const pendientes = await prisma.task.count({ where: { paCaseId: K.lu, status: { notIn: ["VALIDADA", "NO_APLICA"] } } });
    expect(pendientes).toBe(0);
    expect(await prisma.sessionLog.count({ where: { paCaseId: K.lu, status: "VALIDADA" } })).toBe(7);
    // lastSessionDate solo cuenta sesiones realizadas
    expect(c.lastSessionDate).toBeTruthy();
  });

  test("J07 historial de actividades completo y en orden", async () => {
    const h = await getCaseActivityHistory(K.lu, false);
    expect(h.map((x) => x.activityKey)).toEqual([
      "PRIMER_ENCUENTRO_REFLEXION",
      "ACTIVIDAD_1_MOTIVACIONES",
      "ACTIVIDAD_2_ANTECEDENTES",
      "ACTIVIDAD_3_MAPA_RECURSOS",
      "ACTIVIDAD_4_PLANIFICACION",
      "ACTIVIDAD_5_INTERMEDIA",
      "REFORMULAR_ACTIVIDAD_4",
      "ACTIVIDAD_5_FINAL",
      "ACTIVIDAD_6_REFLEXION_FINAL",
      "ENCUESTA_SATISFACCION",
    ]);
    expect(h.every((x) => x.status === "VALIDADA")).toBe(true);
    expect(h.find((x) => x.activityKey === "ACTIVIDAD_4_PLANIFICACION")!.superseded).toBe(true);
  });

  test("J08 el caso aparece en los indicadores SENDA de la región", async () => {
    const casos = await prisma.pACase.findMany({
      where: { regionId: "Los Ríos", isDemo: false, id: K.lu },
      include: {
        per: { include: { user: true } },
        candidate: true,
        iapRecords: { include: { domainMaps: true, goals: true } },
        sessionLogs: true,
        tasks: { include: { instrument: true } },
      },
    });
    const kpi = computeKpis({ cases: casos, supervisions: [] });
    expect(kpi.totalCasesCount).toBe(1);
    expect(kpi.closedCount).toBe(1);
    expect(kpi.closedWithSatisfaction).toBe(1);
    expect(kpi.satisfactionPercent).toBe(100);
    expect(kpi.intermediateEvaluationsCount).toBe(1);
    expect(kpi.newCases).toBe(1);
  });
});

describe("K. Correcciones de ida y vuelta (Los Ríos)", () => {
  test("K01 enviar → devolver → reenviar → pedir corrección → reenviar → validar", async () => {
    K.mo = (await nuevoCaso(A.coordLos, "Mora", "per.cinco@per2026.cl")).id;
    const key = "PRIMER_ENCUENTRO_REFLEXION";
    const id = await enviar(A.cinco, K.mo, key, { date: HOY, reflection: "v1" });
    await devolver(A.coordLos, id, "falta fecha real");
    await enviar(A.cinco, K.mo, key, { date: HOY, reflection: "v2" });
    como(A.coordLos);
    expect((await itin.requestCorrectionAction(id, "aun falta detalle")).ok).toBe(true);
    expect(await estadoTarea(id)).toBe("DEVUELTA");
    await enviar(A.cinco, K.mo, key, { date: HOY, reflection: "v3" });
    await validar(A.coordLos, K.mo, key);

    expect(await eventos(id)).toEqual([
      "NONE>PENDIENTE",
      "PENDIENTE>ENVIADA",
      "ENVIADA>DEVUELTA",
      "DEVUELTA>ENVIADA",
      "ENVIADA>DEVUELTA",
      "DEVUELTA>ENVIADA",
      "ENVIADA>VALIDADA",
    ]);
    expect(await prisma.feedback.count({ where: { taskId: id } })).toBe(2);
    const versiones = await prisma.entityVersionHistory.findMany({ where: { entityId: id }, orderBy: { versionNumber: "asc" } });
    expect(versiones.map((v) => v.versionNumber)).toEqual([1, 2]);
    expect(JSON.parse(versiones[1].newContentJson).reflection).toBe("v3");
    expect(await avisos(A.cinco.id, "devuelta para corregir")).toBe(1);
    expect(JSON.parse((await prisma.task.findUniqueOrThrow({ where: { id } })).contentJson!).reflection).toBe("v3");
  });

  test("K02 ya validada: pedir corrección dos veces seguidas (con reenvío entre medio)", async () => {
    const key = "PRIMER_ENCUENTRO_REFLEXION";
    const t = await tarea(K.mo, key);
    for (const v of ["v4", "v5"]) {
      como(A.coordLos);
      expect((await itin.requestCorrectionAction(t!.id, `corregir para ${v}`)).ok).toBe(true);
      expect(await estadoTarea(t!.id)).toBe("DEVUELTA");
      await enviar(A.cinco, K.mo, key, { date: HOY, reflection: v });
      await validar(A.coordLos, K.mo, key);
    }
    expect(await prisma.auditLog.count({ where: { action: "REOPEN_VALIDATION", entityId: t!.id } })).toBe(2);
    expect(await avisos(A.cinco.id, "Edición solicitada")).toBe(2);
    const v = await prisma.entityVersionHistory.findMany({ where: { entityId: t!.id }, orderBy: { versionNumber: "asc" } });
    expect(v.map((x) => x.versionNumber)).toEqual([1, 2, 3, 4]);
    // La Actividad 1 ya estaba desbloqueada y no se duplicó con las revalidaciones
    expect(await prisma.task.count({ where: { paCaseId: K.mo, instrument: { activityKey: "ACTIVIDAD_1_MOTIVACIONES" } } })).toBe(1);
  });

  test("K03 el PER modifica dos veces una actividad antes de que la revisen", async () => {
    const key = "ACTIVIDAD_1_MOTIVACIONES";
    const antes = await avisos(A.coordLos.id, "modificada antes de revisar");
    const id = await enviar(A.cinco, K.mo, key, { date: HOY, motivations: "a", expectations: "a" });
    await enviar(A.cinco, K.mo, key, { date: HOY, motivations: "b", expectations: "a" });
    await enviar(A.cinco, K.mo, key, { date: HOY, motivations: "c", expectations: "a" });
    expect(await estadoTarea(id)).toBe("ENVIADA");
    expect(await avisos(A.coordLos.id, "modificada antes de revisar")).toBe(antes + 2);
    const audits = await prisma.auditLog.findMany({ where: { action: "EDIT_ITINERARY_STEP", entityId: id } });
    expect(audits.length).toBe(2);
    expect(audits.every((a) => a.newValue?.includes("motivations"))).toBe(true);
    expect(audits.some((a) => a.newValue?.includes('"c"'))).toBe(false); // la auditoría guarda claves, no textos
    await validar(A.coordLos, K.mo, key);
  });

  test("K04 el PER edita por su cuenta una actividad ya validada → vuelve a revisión", async () => {
    const key = "ACTIVIDAD_1_MOTIVACIONES";
    const antes = await avisos(A.coordLos.id, "editada tras validarse");
    const id = await enviar(A.cinco, K.mo, key, { date: HOY, motivations: "d", expectations: "a" });
    expect(await estadoTarea(id)).toBe("ENVIADA");
    expect(await avisos(A.coordLos.id, "editada tras validarse")).toBe(antes + 1);
    expect((await eventos(id)).slice(-1)).toEqual(["VALIDADA>ENVIADA"]);
    await validar(A.coordLos, K.mo, key);
  });

  test("K05 coordinación edita dos veces (enviada y validada); el PER recibe aviso cada vez", async () => {
    await enviar(A.cinco, K.mo, "ACTIVIDAD_2_ANTECEDENTES", { ...VALORES.ACTIVIDAD_2_ANTECEDENTES, alias: "Mo" });
    const t = await tarea(K.mo, "ACTIVIDAD_2_ANTECEDENTES");
    const antes = await avisos(A.cinco.id, "Coordinación modificó");
    como(A.coordLos);
    expect(await itin.editItineraryStepAsStaffAction(t!.id, { ...VALORES.ACTIVIDAD_2_ANTECEDENTES, alias: "Mo", hobbies: "x" })).toEqual({ success: true });
    await validar(A.coordLos, K.mo, "ACTIVIDAD_2_ANTECEDENTES");
    como(A.coordLos);
    expect(await itin.editItineraryStepAsStaffAction(t!.id, { ...VALORES.ACTIVIDAD_2_ANTECEDENTES, alias: "Mo", hobbies: "y" })).toEqual({ success: true });
    expect(await avisos(A.cinco.id, "Coordinación modificó")).toBe(antes + 2);
    expect(await estadoTarea(t!.id)).toBe("ENVIADA");
    // Coordinación no puede editar una actividad pendiente
    await validar(A.coordLos, K.mo, "ACTIVIDAD_2_ANTECEDENTES");
    const t3 = await tarea(K.mo, "ACTIVIDAD_3_MAPA_RECURSOS");
    como(A.coordLos);
    expect(await itin.editItineraryStepAsStaffAction(t3!.id, VALORES.ACTIVIDAD_3_MAPA_RECURSOS)).toHaveProperty("error");
  });

  test("K06 mapa de recursos reenviado varias veces no duplica filas", async () => {
    const key = "ACTIVIDAD_3_MAPA_RECURSOS";
    const id = await enviar(A.cinco, K.mo, key, COMPLETO[key]);
    await devolver(A.coordLos, id);
    const tres = { date: HOY, domains: (COMPLETO[key].domains as any[]).slice(0, 3) };
    await enviar(A.cinco, K.mo, key, tres);
    expect(await prisma.iAPDomainMap.count({ where: { taskId: id } })).toBe(3);
    await devolver(A.coordLos, id);
    await enviar(A.cinco, K.mo, key, COMPLETO[key]);
    expect(await prisma.iAPDomainMap.count({ where: { taskId: id } })).toBe(9);
    await validar(A.coordLos, K.mo, key);
  });

  test("K07 objetivos (Act. 4) editados varias veces: conservan id, se agregan y se quitan", async () => {
    const key = "ACTIVIDAD_4_PLANIFICACION";
    const id = await enviar(A.cinco, K.mo, key, {
      date: HOY,
      goals: [
        { recoveryDomainId: "Empleo", objective: "g1", targetWeek: 4 },
        { recoveryDomainId: "Tiempo libre", objective: "g2", targetWeek: 6 },
      ],
    });
    const leer = async () => JSON.parse((await prisma.task.findUniqueOrThrow({ where: { id } })).contentJson!).goals as any[];
    const v1 = await leer();
    await devolver(A.coordLos, id, "ajustar semanas");
    // modifica g1, mantiene g2 y agrega g3
    await enviar(A.cinco, K.mo, key, {
      date: HOY,
      goals: [{ ...v1[0], targetWeek: 5 }, v1[1], { recoveryDomainId: "Habitabilidad", objective: "g3", targetWeek: 9 }],
    });
    const v2 = await leer();
    expect(v2[0].id).toBe(v1[0].id);
    expect(v2[1].id).toBe(v1[1].id);
    expect(await prisma.iAPGoal.count({ where: { taskId: id } })).toBe(3);
    expect((await prisma.iAPGoal.findUniqueOrThrow({ where: { id: v1[0].id } })).targetWeek).toBe(5);
    await validar(A.coordLos, K.mo, key);
    // Bitácora ligada a g2 y luego se pide corrección quitando g2 → g2 se retira (no se borra)
    const s = await bitacora(A.cinco, K.mo, { iapGoalId: v1[1].id, recoveryDomainId: "Tiempo libre" });
    expect(s).toEqual({ success: true });
    como(A.coordLos);
    expect((await itin.requestCorrectionAction(id, "quitar g2 y g3")).ok).toBe(true);
    await enviar(A.cinco, K.mo, key, { date: HOY, goals: [v2[0]] });
    const g2 = await prisma.iAPGoal.findUnique({ where: { id: v1[1].id } });
    expect(g2?.isCurrent).toBe(false); // se conserva por la bitácora
    expect(await prisma.iAPGoal.findUnique({ where: { id: v2[2].id } })).toBeNull(); // g3 sin bitácoras: se borra
    await validar(A.coordLos, K.mo, key);
  });

  test("K08 bitácora devuelta dos veces y luego validada", async () => {
    const pend = await ultimaBitacora(K.mo); // la de K07, enviada
    await devolverBitacora(A.coordLos, pend.id, "primera");
    await bitacora(A.cinco, K.mo, { summary: "corregida 1" });
    const s2 = await ultimaBitacora(K.mo);
    await devolverBitacora(A.coordLos, s2.id, "segunda");
    await bitacora(A.cinco, K.mo, { summary: "corregida 2" });
    const s3 = await ultimaBitacora(K.mo);
    await validarBitacora(A.coordLos, s3.id);
    expect(s3.sessionNumber).toBe(pend.sessionNumber + 2);
    expect(await prisma.feedback.count({ where: { entityType: "SessionLog", entityId: { in: [pend.id, s2.id] } } })).toBe(2);
    expect(await avisos(A.cinco.id, "Registro de Acompañamiento devuelto")).toBe(2);
  });

  test("K09 correcciones inválidas se rechazan", async () => {
    const t1 = await tarea(K.mo, "ACTIVIDAD_1_MOTIVACIONES"); // validada
    como(A.coordLos);
    expect((await itin.requestCorrectionAction(t1!.id, "   ")).ok).toBe(false); // sin texto
    expect((await itin.reopenValidationAction(t1!.id, "REVIEW", "")).ok).toBe(false);
    // Volver a revisión y luego pedir corrección sobre la enviada
    expect((await itin.reopenValidationAction(t1!.id, "REVIEW", "revisar")).ok).toBe(true);
    expect((await itin.reopenValidationAction(t1!.id, "REVIEW", "otra vez")).ok).toBe(false); // ya no está validada
    expect((await itin.requestCorrectionAction(t1!.id, "detalle")).ok).toBe(true);
    expect(await estadoTarea(t1!.id)).toBe("DEVUELTA");
    expect((await itin.requestCorrectionAction(t1!.id, "otra")).ok).toBe(false); // devuelta: no se pide de nuevo
    await enviarYValidar(A.cinco, A.coordLos, K.mo, "ACTIVIDAD_1_MOTIVACIONES", VALORES.ACTIVIDAD_1_MOTIVACIONES);
    // El PER no puede pedir correcciones ni corregir validaciones
    como(A.cinco);
    expect((await itin.requestCorrectionAction(t1!.id, "x")).ok).toBe(false);
  });

  test("K10 formulario de abandono devuelto dos veces y luego retiro", async () => {
    como(A.coordLos);
    await redir(coord.ensureWithdrawalStepAction(K.mo));
    const key = "FORMULARIO_ABANDONO_PA";
    const id = await enviar(A.cinco, K.mo, key, { date: HOY, reason: "r1" });
    await devolver(A.coordLos, id, "detallar");
    await enviar(A.cinco, K.mo, key, { date: HOY, reason: "r2" });
    await devolver(A.coordLos, id, "observaciones");
    expect(await transicion(A.coordLos, K.mo, "RETIRO_VOLUNTARIO", "decide salir")).toContain("Formulario de Abandono");
    await enviar(A.cinco, K.mo, key, COMPLETO[key]);
    await validar(A.coordLos, K.mo, key);
    expect(await transicion(A.coordLos, K.mo, "RETIRO_VOLUNTARIO", "decide salir")).toBeNull();
    expect(await prisma.feedback.count({ where: { taskId: id } })).toBe(2);
  });
});

describe("L. Reasignaciones (traspaso de actividades)", () => {
  test("L01 reasignar con una actividad devuelta: el PER nuevo ve la observación y la reenvía", async () => {
    K.bi = (await nuevoCaso(A.coordBio, "Bruno", "per.bio1@per2026.cl")).id;
    const id = await enviar(A.bio1, K.bi, "PRIMER_ENCUENTRO_REFLEXION");
    await devolver(A.coordBio, id, "completar");
    expect(await reasignar(A.coordBio, K.bi, "per.bio2@per2026.cl")).toBeNull();
    const fb = await prisma.feedback.findFirstOrThrow({ where: { taskId: id } });
    expect(fb.perId).toBe(A.bio2.id);
    como(A.bio1);
    expect(await itin.submitItineraryStepAction(id, VALORES.PRIMER_ENCUENTRO_REFLEXION)).toHaveProperty("error");
    await enviar(A.bio2, K.bi, "PRIMER_ENCUENTRO_REFLEXION");
    await validar(A.coordBio, K.bi, "PRIMER_ENCUENTRO_REFLEXION");
    // El paso siguiente nace asignado al PER actual
    expect((await tarea(K.bi, "ACTIVIDAD_1_MOTIVACIONES"))!.assignedToUserId).toBe(A.bio2.id);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "REASSIGN_CASE", entityId: K.bi } });
    expect(audit.newValue).toContain("actividades traspasadas");
  });

  test("L02 corrección pedida después de reasignar le llega al PER nuevo", async () => {
    const t = await tarea(K.bi, "PRIMER_ENCUENTRO_REFLEXION");
    const antes1 = await avisos(A.bio1.id, "Edición solicitada");
    como(A.coordBio);
    expect((await itin.requestCorrectionAction(t!.id, "falta algo")).ok).toBe(true);
    expect(await avisos(A.bio1.id, "Edición solicitada")).toBe(antes1);
    expect(await avisos(A.bio2.id, "Edición solicitada")).toBe(1);
    await enviarYValidar(A.bio2, A.coordBio, K.bi, "PRIMER_ENCUENTRO_REFLEXION");
  });

  test("L03 reasignar de vuelta al PER original (ida y vuelta)", async () => {
    await bitacora(A.bio2, K.bi);
    const deBio2 = await ultimaBitacora(K.bi);
    expect(await reasignar(A.coordBio, K.bi, "per.bio1@per2026.cl", "vuelve")).toBeNull();
    await enviarYValidar(A.bio1, A.coordBio, K.bi, "ACTIVIDAD_1_MOTIVACIONES");
    expect(await bitacora(A.bio2, K.bi)).toHaveProperty("error");
    expect(await bitacora(A.bio1, K.bi)).toEqual({ success: true });
    // Las bitácoras ya hechas conservan su autor
    expect((await prisma.sessionLog.findUniqueOrThrow({ where: { id: deBio2.id } })).perId).toBe((await perfil("per.bio2@per2026.cl")).id);
    // La bitácora enviada por bio2 se puede validar igual
    await validarBitacora(A.coordBio, deBio2.id);
    expect(await prisma.auditLog.count({ where: { action: "REASSIGN_CASE", entityId: K.bi } })).toBe(2);
  });

  test("L04 reasignar con el formulario de abandono iniciado: lo completa el PER nuevo y se registra la deserción", async () => {
    como(A.coordBio);
    await redir(coord.ensureWithdrawalStepAction(K.bi));
    expect(await reasignar(A.coordBio, K.bi, "per.bio2@per2026.cl")).toBeNull();
    await enviarYValidar(A.bio2, A.coordBio, K.bi, "FORMULARIO_ABANDONO_PA", COMPLETO.FORMULARIO_ABANDONO_PA);
    expect(await transicion(A.coordBio, K.bi, "DESERCION", "sin contacto")).toBeNull();
    expect(await reasignar(A.coordBio, K.bi, "per.bio1@per2026.cl")).toContain("cerrado");
  });

  test("L05 reasignar en Conexión con evaluación intermedia pendiente y avanzar hasta egreso con el PER nuevo", async () => {
    K.bz = (await nuevoCaso(A.coordBio, "Berta", "per.bio1@per2026.cl")).id;
    for (const key of ["PRIMER_ENCUENTRO_REFLEXION", "ACTIVIDAD_1_MOTIVACIONES", "ACTIVIDAD_2_ANTECEDENTES", "ACTIVIDAD_3_MAPA_RECURSOS", "ACTIVIDAD_4_PLANIFICACION"]) {
      await enviarYValidar(A.bio1, A.coordBio, K.bz, key);
    }
    expect(await transicion(A.coordBio, K.bz, "CONEXION", "")).toBeNull();
    como(A.coordBio);
    await redir(itin.triggerIntermediateEvaluationAction(K.bz));
    expect(await reasignar(A.coordBio, K.bz, "per.bio2@per2026.cl")).toBeNull();
    for (const key of ["ACTIVIDAD_5_INTERMEDIA", "REFORMULAR_ACTIVIDAD_4"]) await enviarYValidar(A.bio2, A.coordBio, K.bz, key);
    expect(await transicion(A.coordBio, K.bz, "FINALIZACION", "")).toBeNull();
    for (const key of ["ACTIVIDAD_5_FINAL", "ACTIVIDAD_6_REFLEXION_FINAL"]) await enviarYValidar(A.bio2, A.coordBio, K.bz, key);
    const enc = await tarea(K.bz, "ENCUESTA_SATISFACCION");
    como(A.bio2);
    expect(await per.submitTaskAction(enc!.id, "https://forms.example/b")).toEqual({ success: true });
    await validar(A.coordBio, K.bz, "ENCUESTA_SATISFACCION");
    expect(await transicion(A.coordBio, K.bz, "EGRESO", "")).toBeNull();
  });
});

describe("M. Sin conexión", () => {
  test("M01 sincronizar el mismo borrador de bitácora dos veces no lo duplica", async () => {
    K.of = (await nuevoCaso(A.coordLos, "Olga", "per.cuatro@per2026.cl")).id;
    const borrador = { id: "borrador-1", paCaseId: K.of, date: HOY, modality: "PRESENCIAL", summary: "offline", attendance: "REALIZADA" };
    como(A.cuatro);
    expect(await per.syncOfflineSessionsAction([borrador])).toMatchObject({ success: true, syncedCount: 1 });
    expect(await per.syncOfflineSessionsAction([borrador])).toMatchObject({ success: true });
    expect(await prisma.sessionLog.count({ where: { paCaseId: K.of } })).toBe(1);
  });

  test("M02 sincronizar una actividad guardada sin conexión", async () => {
    const t = await tarea(K.of, "PRIMER_ENCUENTRO_REFLEXION");
    como(A.cuatro);
    const r = await itin.syncOfflineItineraryStepsAction([{ id: "b-2", taskId: t!.id, fieldValues: VALORES.PRIMER_ENCUENTRO_REFLEXION }]);
    expect(r).toMatchObject({ success: true, syncedCount: 1 });
    expect(await estadoTarea(t!.id)).toBe("ENVIADA");
    // Un PER ajeno no puede sincronizar sobre ese caso
    como(A.cinco);
    const r2 = await itin.syncOfflineItineraryStepsAction([{ id: "b-3", taskId: t!.id, fieldValues: VALORES.PRIMER_ENCUENTRO_REFLEXION }]);
    expect((r2 as any).errors.length).toBe(1);
  });
});

describe("N. Errores de entrada", () => {
  test("N01 fecha obligatoria y semanas fuera de rango no guardan nada", async () => {
    await validar(A.coordLos, K.of, "PRIMER_ENCUENTRO_REFLEXION");
    const t1 = await tarea(K.of, "ACTIVIDAD_1_MOTIVACIONES");
    como(A.cuatro);
    expect(await itin.submitItineraryStepAction(t1!.id, { motivations: "sin fecha" })).toHaveProperty("error");
    expect(await estadoTarea(t1!.id)).toBe("PENDIENTE");
    for (const key of ["ACTIVIDAD_1_MOTIVACIONES", "ACTIVIDAD_2_ANTECEDENTES", "ACTIVIDAD_3_MAPA_RECURSOS"]) {
      await enviarYValidar(A.cuatro, A.coordLos, K.of, key);
    }
    const t4 = await tarea(K.of, "ACTIVIDAD_4_PLANIFICACION");
    for (const semana of [0, 53, 2.5, "x"]) {
      como(A.cuatro);
      const r = await itin.submitItineraryStepAction(t4!.id, {
        date: HOY,
        goals: [{ recoveryDomainId: "Empleo", objective: "o", targetWeek: semana }],
      });
      expect(r, `semana ${semana}`).toHaveProperty("error");
    }
    expect(await estadoTarea(t4!.id)).toBe("PENDIENTE");
    expect(await prisma.iAPGoal.count({ where: { taskId: t4!.id } })).toBe(0);
    // Semana vacía es válida (sin meta)
    await enviar(A.cuatro, K.of, "ACTIVIDAD_4_PLANIFICACION", { date: HOY, goals: [{ recoveryDomainId: "Empleo", objective: "o", targetWeek: "" }] });
  });
});

describe("O. Egreso forzado: solo con rango", () => {
  // Regla acordada: el egreso forzado (sin Ex-Post ni Encuesta) es válido, por ejemplo cuando la persona
  // usó el programa pero no completará los instrumentos. Solo lo hace coordinación de la región o administración,
  // y queda auditado con quién, su rol, el motivo y lo que faltaba.
  test("O01 el PER no puede forzar el egreso de su caso (ni por la acción ni por el servicio)", async () => {
    K.ri = (await nuevoCaso(A.coordBio, "Rita", "per.bio1@per2026.cl")).id;
    expect(await transicion(A.coordBio, K.ri, "FINALIZACION", "usó el programa", true)).toBeNull();
    como(A.bio1);
    await expect(
      coord.transitionCaseStatusAction(fd({ caseId: K.ri, toStatus: "EGRESO", reason: "x", forceAdvance: "on" }))
    ).rejects.toThrow("No autorizado");
    await expect(transitionCaseStatus(K.ri, "EGRESO", "x", A.bio1.id, false, true)).rejects.toThrow("No autorizado");
    expect((await caso(K.ri)).status).toBe("FINALIZACION");
  });

  test("O02 coordinación de otra región no puede forzarlo", async () => {
    expect(await transicion(A.coordLos, K.ri, "EGRESO", "x", true)).toContain("No autorizado");
    expect((await caso(K.ri)).status).toBe("FINALIZACION");
  });

  test("O03 sin marcar 'forzar' el egreso sigue bloqueado aunque lo pida coordinación", async () => {
    expect(await transicion(A.coordBio, K.ri, "EGRESO", "x")).toContain("Bloqueo de avance");
  });

  test("O04 coordinación de la región fuerza el egreso: queda auditado con rol, motivo y faltantes", async () => {
    expect(await transicion(A.coordBio, K.ri, "EGRESO", "no seguirá usando el programa", true)).toBeNull();
    const c = await caso(K.ri);
    expect(c.status).toBe("EGRESO");
    expect(c.exPostTaskId).toBeNull();
    const a = await prisma.auditLog.findFirstOrThrow({ where: { action: "FORCE_STAGE_ADVANCE", entityId: K.ri, newValue: { contains: "EGRESO" } } });
    expect(a.userId).toBe(A.coordBio.id);
    expect(a.role).toBe("COORDINATOR");
    expect(a.reason).toBe("no seguirá usando el programa");
    expect(a.newValue).toContain("ACTIVIDAD_5_FINAL");
    expect(a.newValue).toContain("ENCUESTA_SATISFACCION");
  });

  test("O05 administración fuerza el egreso en cualquier región y la auditoría dice ADMIN", async () => {
    const id = (await nuevoCaso(A.coordBio, "Rosa", "per.bio2@per2026.cl")).id;
    expect(await transicion(A.admin, id, "FINALIZACION", "cierre anticipado", true)).toBeNull();
    expect(await transicion(A.admin, id, "EGRESO", "cierre anticipado", true)).toBeNull();
    const t = await prisma.auditLog.findFirstOrThrow({ where: { action: "TRANSITION_STATUS", entityId: id, newValue: { contains: "EGRESO" } } });
    expect(t.role).toBe("ADMIN");
    expect(await prisma.auditLog.count({ where: { action: "FORCE_STAGE_ADVANCE", entityId: id, role: "ADMIN" } })).toBe(2);
  });
});
