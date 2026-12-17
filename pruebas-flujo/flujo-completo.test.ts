/**
 * Plan de pruebas de flujo completo — ver docs/PlanPruebasFlujo.md.
 *
 * Llama a las mismas server actions que usan los botones de la app, con la sesión del rol simulada
 * (pruebas-flujo/setup-mocks.ts; se elige el usuario con `como(...)`). Donde la app no tiene botón se llama
 * directo al servicio. Todo corre sobre respaldos/pruebas-flujo.db y los datos quedan ahí.
 *
 * Las pruebas "[sonda]" verifican una regla de negocio esperada que el código podría no cumplir:
 * si fallan, es un hallazgo.
 */
import { describe, expect, test, vi } from "vitest";

import { prisma } from "@/lib/db";
import * as admin from "@/app/actions/admin";
import * as coord from "@/app/actions/coordinator";
import * as itin from "@/app/actions/itinerary";
import * as per from "@/app/actions/per";
import { updateCaseAliasAction } from "@/app/actions/cases";
import { transitionCaseStatus } from "@/server/services/cases.service";
import { checkAllAlertRules } from "@/server/services/alerts.service";
import { normalizeCaseAlias } from "@/lib/nomenclatures";
import {
  CLAVE, HOY, IDLE, PENDIENTES, VALORES, type U,
  usuario, como, fd, redir, errorDe, tarea, caso, perfil, enviar, validar, enviarYValidar,
  transicion, bitacora, ultimaBitacora, registrarPersona, asignar, casoDe,
} from "./utilidades";

// ---------- estado compartido entre escenarios ----------

const A: Record<string, U> = {};
const C: Record<string, string> = {}; // candidatas por nombre
const K: Record<string, string> = {}; // casos por clave

describe("A. Fase 1 — Preparación (Admin)", () => {
  test("A00 cuentas base del bootstrap", async () => {
    A.admin = await usuario("admin@per2026.cl");
    A.coordMet = await usuario("coord.metro@per2026.cl");
    A.coordVal = await usuario("coord.valpo@per2026.cl");
    expect(await prisma.pACase.count({ where: { regionId: { in: ["Metropolitana", "Valparaíso"] } } })).toBe(0);
    expect(await prisma.instrument.count()).toBeGreaterThan(10);
  });

  test("A01 admin crea PER (activos, con perfil)", async () => {
    como(A.admin);
    for (const [username, regionId] of [
      ["per.uno", "Metropolitana"],
      ["per.dos", "Metropolitana"],
      ["per.tres", "Metropolitana"],
      ["per.val", "Valparaíso"],
      ["per.baja", "Metropolitana"],
    ]) {
      const url = await redir(admin.createPERUserAction(fd({ name: `PER ${username}`, username, regionId })));
      expect(url).toContain("success=user_created");
    }
    for (const u of ["uno", "dos", "tres", "val", "baja"]) A[`per${u}`] = await usuario(`per.${u}@per2026.cl`);
    const perfiles = await prisma.pERProfile.count({ where: { user: { email: { in: ["per.uno", "per.dos", "per.tres", "per.val", "per.baja"].map((u) => `${u}@per2026.cl`) } } } });
    expect(perfiles).toBe(5);
  });

  test("A02 usuario duplicado → rechazo", async () => {
    como(A.admin);
    const url = await redir(admin.createPERUserAction(fd({ name: "otro", username: "per.uno", regionId: "Metropolitana" })));
    expect(url).toContain("error=user_exists");
  });

  test("A03 editar PER exige clave de admin", async () => {
    como(A.admin);
    const base = { userId: A.perbaja.id, name: "PER baja editado", username: "per.baja", regionId: "Metropolitana" };
    expect(await redir(admin.updatePERUserAction(fd({ ...base, adminPassword: "mala" })))).toContain("invalid_admin_password");
    expect(await redir(admin.updatePERUserAction(fd({ ...base, adminPassword: CLAVE })))).toContain("success=user_updated");
    expect((await usuario("per.baja@per2026.cl")).name).toBe("PER baja editado");
  });

  test("A04 desactivar PER → no inicia sesión; reactivar", async () => {
    const { login } = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
    como(A.admin);
    expect(await redir(admin.toggleUserStatusAction(fd({ userId: A.pertres.id })))).toContain("success=status_updated");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: A.pertres.id } })).active).toBe(false);
    expect(await login("per.tres", CLAVE, false)).toEqual({ error: "email_not_found" });
    // B06 se prueba mientras está inactivo (ver bloque B); se reactiva en B06.
  });

  test("A05 eliminar PER sin casos → archivado", async () => {
    como(A.admin);
    expect(await redir(admin.deletePERUserAction(fd({ userId: A.perbaja.id, adminPassword: CLAVE })))).toContain("success=user_deleted");
    expect(await prisma.user.findUnique({ where: { id: A.perbaja.id } })).toBeNull();
    expect(await prisma.deletedRecordArchive.count({ where: { entityType: "User", entityId: A.perbaja.id } })).toBe(1);
  });

  test("A06 el admin principal no se puede desactivar", async () => {
    como(A.admin);
    expect(await redir(admin.toggleUserStatusAction(fd({ userId: A.admin.id })))).toContain("cannot_deactivate_admin");
  });
});

describe("B. Fase 2 — Ingreso (Coordinación)", () => {
  test("B01 registrar persona Seleccionada y en Lista de espera", async () => {
    for (const n of ["Ana", "Caro", "Dani", "Eli", "Fede", "Gabi"]) C[n] = (await registrarPersona(A.coordMet, n, "SELECCIONADA")).id;
    C.Beto = (await registrarPersona(A.coordMet, "Beto", "EN_ESPERA")).id;
    C.Vale = (await registrarPersona(A.coordVal, "Vale", "SELECCIONADA")).id;
    expect((await prisma.pACandidate.findUniqueOrThrow({ where: { id: C.Beto } })).status).toBe("EN_ESPERA");
    expect((await prisma.pACandidate.findUniqueOrThrow({ where: { id: C.Vale } })).regionId).toBe("Valparaíso");
  });

  test("B03 asignar PER a persona en espera → rechazo", async () => {
    const r = await asignar(A.coordMet, C.Beto, "per.dos@per2026.cl");
    expect(r.status).toBe("error");
  });

  test("B02 cambiar estado de ingreso ida y vuelta", async () => {
    como(A.coordMet);
    expect((await coord.updateCandidateStatusAction(C.Fede, "EN_ESPERA")).ok).toBe(true);
    expect((await coord.updateCandidateStatusAction(C.Fede, "SELECCIONADA")).ok).toBe(true);
    expect((await coord.updateCandidateStatusAction(C.Beto, "SELECCIONADA")).ok).toBe(true);
    expect((await coord.updateCandidateStatusAction(C.Beto, "INVENTADO")).ok).toBe(false);
  });

  test("B04 asignar PER a Seleccionada → caso en Vinculación con IAP y primer paso", async () => {
    const r = await asignar(A.coordMet, C.Ana, "per.uno@per2026.cl");
    expect(r.status).toBe("success");
    const c = await casoDe(C.Ana);
    K.ana = c.id;
    expect(c.code).toBe("PA-MET-001");
    expect(c.status).toBe("VINCULACION");
    expect(c.matchStatus).toBe("FORMALIZADO");
    expect(await prisma.iAPRecord.count({ where: { paCaseId: c.id } })).toBe(1);
    expect((await tarea(c.id, "PRIMER_ENCUENTRO_REFLEXION"))?.status).toBe("PENDIENTE");
    expect(await prisma.notification.count({ where: { userId: A.peruno.id } })).toBeGreaterThan(0);
  });

  test("B05 asignar dos veces → rechazo", async () => {
    const r = await asignar(A.coordMet, C.Ana, "per.dos@per2026.cl");
    expect(r.status).toBe("error");
    expect(await prisma.pACase.count({ where: { candidateId: C.Ana } })).toBe(1);
  });

  test("B06 asignar a PER inactivo → rechazo (luego se reactiva)", async () => {
    const r = await asignar(A.coordMet, C.Gabi, "per.tres@per2026.cl");
    expect(r.status).toBe("error");
    expect((await prisma.pACandidate.findUniqueOrThrow({ where: { id: C.Gabi } })).convertedToCaseId).toBeNull();
    como(A.admin);
    await redir(admin.toggleUserStatusAction(fd({ userId: A.pertres.id })));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: A.pertres.id } })).active).toBe(true);
  });

  test("B07 coordinación de otra región no opera la nómina", async () => {
    const r = await asignar(A.coordMet, C.Vale, "per.uno@per2026.cl");
    expect(r.status).toBe("error");
    como(A.coordMet);
    expect((await coord.updateCandidateStatusAction(C.Vale, "EN_ESPERA")).ok).toBe(false);
    const ed = await coord.updatePersonaAction(IDLE, fd({ candidateId: C.Vale, sourceCenter: "X", notes: "" }));
    expect(ed.status).toBe("error");
    // Valparaíso asigna su propia persona
    expect((await asignar(A.coordVal, C.Vale, "per.val@per2026.cl")).status).toBe("success");
    K.vale = (await casoDe(C.Vale)).id;
    expect((await caso(K.vale)).code).toBe("PA-VAL-001");
  });

  test("B08 cambiar estado de ingreso de persona con caso → rechazo", async () => {
    como(A.coordMet);
    expect((await coord.updateCandidateStatusAction(C.Ana, "EN_ESPERA")).ok).toBe(false);
  });

  test("B09 editar nombre/alias de la persona → se copia al caso", async () => {
    como(A.coordMet);
    const r = await coord.updatePersonaAction(IDLE, fd({ candidateId: C.Ana, sourceCenter: "Ana P", notes: "n" }));
    expect(r.status).toBe("success");
    expect((await caso(K.ana)).alias).toBe(normalizeCaseAlias("Ana P"));
  });

  test("B10 ingreso directo de continuidad", async () => {
    como(A.coordMet);
    const p = await perfil("per.dos@per2026.cl");
    const url = await redir(
      coord.createDirectContinuityCaseAction(
        fd({ perId: p.id, matchRationale: "", gender: "MASCULINO", ageRange: "40-49", educationLevel: "MEDIA", employmentStatus: "CESANTE" })
      )
    );
    expect(errorDe(url)).toBeNull();
    const c = await prisma.pACase.findFirstOrThrow({ where: { type: "CONTINUIDAD", regionId: "Metropolitana" } });
    K.cont = c.id;
    expect(c.status).toBe("VINCULACION");
  });

  test("B11 borrar persona sin caso; con caso exige el código", async () => {
    como(A.coordMet);
    expect((await coord.deletePersonaAction(IDLE, fd({ candidateId: C.Fede }))).status).toBe("success");
    expect((await asignar(A.coordMet, C.Gabi, "per.tres@per2026.cl")).status).toBe("success");
    const g = await casoDe(C.Gabi);
    como(A.coordMet);
    expect((await coord.deletePersonaAction(IDLE, fd({ candidateId: C.Gabi, confirmCode: "PA-MET-999" }))).status).toBe("error");
    expect((await coord.deletePersonaAction(IDLE, fd({ candidateId: C.Gabi, confirmCode: g.code }))).status).toBe("success");
    expect(await prisma.pACase.findUnique({ where: { id: g.id } })).toBeNull();
    expect(await prisma.task.count({ where: { paCaseId: g.id } })).toBe(0);
  });

  test("B12 asignar el resto de los casos de prueba", async () => {
    for (const [n, p, k] of [
      ["Beto", "per.dos", "beto"],
      ["Caro", "per.uno", "caro"],
      ["Dani", "per.dos", "dani"],
      ["Eli", "per.tres", "eli"],
    ]) {
      expect((await asignar(A.coordMet, C[n], `${p}@per2026.cl`)).status).toBe("success");
      K[k] = (await casoDe(C[n])).id;
    }
  });
});

describe("C. Vinculación", () => {
  test("C01 primer encuentro: enviar → devolver → reenviar → validar", async () => {
    const id = await enviar(A.peruno, K.ana, "PRIMER_ENCUENTRO_REFLEXION");
    como(A.coordMet);
    expect(await redir(itin.returnItineraryStepAction(fd({ taskId: id, feedback: "falta" })))).toBeNull();
    expect((await prisma.task.findUniqueOrThrow({ where: { id } })).status).toBe("DEVUELTA");
    expect(await prisma.feedback.count({ where: { taskId: id } })).toBe(1);
    await enviar(A.peruno, K.ana, "PRIMER_ENCUENTRO_REFLEXION", { date: HOY, reflection: "ok2" });
    await validar(A.coordMet, K.ana, "PRIMER_ENCUENTRO_REFLEXION");
    expect((await tarea(K.ana, "ACTIVIDAD_1_MOTIVACIONES"))?.status).toBe("PENDIENTE");
  });

  test("C02 actividades 1 a 4", async () => {
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_1_MOTIVACIONES");
    await enviar(A.peruno, K.ana, "ACTIVIDAD_2_ANTECEDENTES", { ...VALORES.ACTIVIDAD_2_ANTECEDENTES, alias: "Anita" });
    expect((await caso(K.ana)).alias).toBe("Anita");
    await validar(A.coordMet, K.ana, "ACTIVIDAD_2_ANTECEDENTES");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_3_MAPA_RECURSOS");
    expect(await prisma.iAPDomainMap.count({ where: { iapRecord: { paCaseId: K.ana } } })).toBe(1);
  });

  test("C03 semana fuera de rango en Actividad 4 → rechazo; luego válida", async () => {
    const t = await tarea(K.ana, "ACTIVIDAD_4_PLANIFICACION");
    como(A.peruno);
    const r = await itin.submitItineraryStepAction(t!.id, {
      date: HOY,
      goals: [{ recoveryDomainId: "Empleo", objective: "o", targetWeek: 60 }],
    });
    expect(r).toHaveProperty("error");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_4_PLANIFICACION");
    expect(await prisma.iAPGoal.count({ where: { iapRecord: { paCaseId: K.ana }, isCurrent: true } })).toBe(1);
    expect((await caso(K.ana)).exAnteTaskId).toBeTruthy();
  });

  test("C04 registros de acompañamiento: enviar, validar, devolver", async () => {
    expect(await bitacora(A.peruno, K.ana)).toEqual({ success: true });
    const s1 = await ultimaBitacora(K.ana);
    como(A.coordMet);
    expect(await redir(coord.validateSessionAction(s1.id))).toBeNull();
    expect(await bitacora(A.peruno, K.ana)).toEqual({ success: true });
    const s2 = await ultimaBitacora(K.ana);
    como(A.coordMet);
    await redir(coord.returnSessionAction(fd({ sessionId: s2.id, feedback: "corregir" })));
    expect((await prisma.sessionLog.findUniqueOrThrow({ where: { id: s2.id } })).status).toBe("DEVUELTA");
    expect(await bitacora(A.peruno, K.ana)).toEqual({ success: true }); // reenvío corregido
    const s3 = await ultimaBitacora(K.ana);
    como(A.coordMet);
    await redir(coord.validateSessionAction(s3.id));
    expect(await prisma.sessionLog.count({ where: { paCaseId: K.ana, status: "VALIDADA" } })).toBe(2);
    expect((await caso(K.ana)).lastSessionDate).toBeTruthy();
  });

  test("C05 PER ajeno no registra en el caso", async () => {
    expect(await bitacora(A.perdos, K.ana)).toHaveProperty("error");
    const t = await tarea(K.beto, "PRIMER_ENCUENTRO_REFLEXION");
    como(A.peruno);
    expect(await itin.submitItineraryStepAction(t!.id, VALORES.PRIMER_ENCUENTRO_REFLEXION)).toHaveProperty("error");
  });

  test("C06 validar una actividad que el PER aún no envió se rechaza (corregido)", async () => {
    const t = await tarea(K.eli, "PRIMER_ENCUENTRO_REFLEXION");
    expect(t!.status).toBe("PENDIENTE");
    como(A.coordMet);
    expect(errorDe(await redir(itin.validateItineraryStepAction(t!.id)))).toContain("enviada");
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t!.id } })).status).toBe("PENDIENTE");
  });

  test("C07 avanzar a Conexión con faltantes → bloqueo; forzar con motivo → auditado", async () => {
    await enviarYValidar(A.perdos, A.coordMet, K.beto, "PRIMER_ENCUENTRO_REFLEXION");
    const err = await transicion(A.coordMet, K.beto, "CONEXION", "");
    expect(err).toContain("Bloqueo de avance");
    expect((await caso(K.beto)).status).toBe("VINCULACION");
    expect(await transicion(A.coordMet, K.beto, "CONEXION", "acuerdo de equipo", true)).toBeNull();
    expect((await caso(K.beto)).stage).toBe("CONEXION");
    expect(await prisma.auditLog.count({ where: { action: "FORCE_STAGE_ADVANCE", entityId: K.beto } })).toBe(1);
  });

  test("C08 coordinación marca una actividad como No aplica", async () => {
    const t = await tarea(K.cont, "PRIMER_ENCUENTRO_REFLEXION");
    como(A.coordMet);
    await redir(itin.markStepNotApplicableAction(t!.id, "continuidad"));
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t!.id } })).status).toBe("NO_APLICA");
    expect((await tarea(K.cont, "ACTIVIDAD_1_MOTIVACIONES"))?.status).toBe("PENDIENTE");
    como(A.peruno);
    // El PER no puede marcar No aplica
    await expect(itin.markStepNotApplicableAction(t!.id, "x")).rejects.toThrow("No autorizado");
  });
});

describe("D. Conexión, reasignación y vueltas atrás", () => {
  test("D01 avance normal a Conexión con todo validado", async () => {
    expect(await transicion(A.coordMet, K.ana, "CONEXION", "")).toBeNull();
    const c = await caso(K.ana);
    expect(c.status).toBe("CONEXION");
    const hist = await prisma.caseStageHistory.findMany({ where: { paCaseId: K.ana }, orderBy: { enteredAt: "asc" } });
    expect(hist.map((h) => h.stage)).toEqual(["VINCULACION", "CONEXION"]);
    expect(hist[0].exitedAt).toBeTruthy();
    expect(hist[1].exitedAt).toBeNull();
  });

  test("D02 5 bitácoras validadas desbloquean la Evaluación intermedia; en otro caso se habilita a mano", async () => {
    expect(await tarea(K.ana, "ACTIVIDAD_5_INTERMEDIA")).toBeNull();
    for (let i = 0; i < 3; i++) {
      await bitacora(A.peruno, K.ana);
      const s = await ultimaBitacora(K.ana);
      como(A.coordMet);
      await redir(coord.validateSessionAction(s.id));
    }
    expect((await tarea(K.ana, "ACTIVIDAD_5_INTERMEDIA"))?.status).toBe("PENDIENTE");
    // Beto (Conexión forzada, sin sesiones): habilitación manual; segunda vez → error
    como(A.coordMet);
    expect(errorDe(await redir(itin.triggerIntermediateEvaluationAction(K.beto)))).toBeNull();
    expect((await tarea(K.beto, "ACTIVIDAD_5_INTERMEDIA"))?.status).toBe("PENDIENTE");
    expect(errorDe(await redir(itin.triggerIntermediateEvaluationAction(K.beto)))).toContain("ya está habilitada");
  });

  test("D03 reformular Actividad 4 → objetivos versión 2; la original ya no se edita", async () => {
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_5_INTERMEDIA");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "REFORMULAR_ACTIVIDAD_4");
    const goals = await prisma.iAPGoal.findMany({ where: { iapRecord: { paCaseId: K.ana } } });
    expect(goals.filter((g) => g.isCurrent).map((g) => g.version)).toEqual([2]);
    expect(goals.filter((g) => !g.isCurrent).length).toBe(1);
    const t4 = await tarea(K.ana, "ACTIVIDAD_4_PLANIFICACION");
    como(A.peruno);
    expect(await itin.submitItineraryStepAction(t4!.id, VALORES.ACTIVIDAD_4_PLANIFICACION)).toHaveProperty("error");
  });

  test("D04 volver a etapa anterior: reabrir Act. 3 en Conexión bloquea el avance hasta revalidar", async () => {
    const t3 = await tarea(K.ana, "ACTIVIDAD_3_MAPA_RECURSOS");
    como(A.coordMet);
    expect((await itin.reopenValidationAction(t3!.id, "REQUEST_EDIT", "ajustar mapa")).ok).toBe(true);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t3!.id } })).status).toBe("DEVUELTA");
    const err = await transicion(A.coordMet, K.ana, "FINALIZACION", "");
    expect(err).toContain("Mapa");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_3_MAPA_RECURSOS");
  });

  test("D05 corregir validación en modo 'volver a revisión'", async () => {
    const t1 = await tarea(K.ana, "ACTIVIDAD_1_MOTIVACIONES");
    como(A.coordMet);
    expect((await itin.reopenValidationAction(t1!.id, "REVIEW", "revisar de nuevo")).ok).toBe(true);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t1!.id } })).status).toBe("ENVIADA");
    await validar(A.coordMet, K.ana, "ACTIVIDAD_1_MOTIVACIONES");
  });

  test("D06 coordinación edita una actividad validada → vuelve a revisión con aviso y versión", async () => {
    const t2 = await tarea(K.ana, "ACTIVIDAD_2_ANTECEDENTES");
    const avisosAntes = await prisma.notification.count({ where: { userId: A.peruno.id } });
    como(A.coordMet);
    const r = await itin.editItineraryStepAsStaffAction(t2!.id, { ...VALORES.ACTIVIDAD_2_ANTECEDENTES, alias: "Anita", hobbies: "x" });
    expect(r).toEqual({ success: true });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t2!.id } })).status).toBe("ENVIADA");
    expect(await prisma.notification.count({ where: { userId: A.peruno.id } })).toBe(avisosAntes + 1);
    expect(await prisma.entityVersionHistory.count({ where: { entityId: t2!.id } })).toBeGreaterThan(0);
    await validar(A.coordMet, K.ana, "ACTIVIDAD_2_ANTECEDENTES");
  });

  test("D07 reasignar a PER de otra región / el mismo → rechazo", async () => {
    como(A.coordMet);
    const base = { caseId: K.beto, caseCode: "PA-MET-002" };
    const pVal = await perfil("per.val@per2026.cl");
    const pDos = await perfil("per.dos@per2026.cl");
    expect(errorDe(await redir(coord.reassignCaseAction(fd({ ...base, newPerId: pVal.id, reason: "x" }))))).toContain("región");
    expect(errorDe(await redir(coord.reassignCaseAction(fd({ ...base, newPerId: pDos.id, reason: "x" }))))).toContain("ya está asignado");
  });

  test("D08 reasignar caso en Conexión → el nuevo PER registra bitácoras", async () => {
    como(A.coordMet);
    const pTres = await perfil("per.tres@per2026.cl");
    expect(errorDe(await redir(coord.reassignCaseAction(fd({ caseId: K.beto, caseCode: "PA-MET-002", newPerId: pTres.id, reason: "cambio" }))))).toBeNull();
    expect((await caso(K.beto)).perId).toBe(pTres.id);
    expect(await bitacora(A.pertres, K.beto)).toEqual({ success: true });
    expect(await bitacora(A.perdos, K.beto)).toHaveProperty("error");
  });

  test("D09 tras reasignar, las actividades pendientes pasan al nuevo PER (corregido)", async () => {
    const t = await tarea(K.beto, "ACTIVIDAD_5_INTERMEDIA");
    expect(t!.assignedToUserId).toBe(A.pertres.id);
    como(A.pertres);
    expect(await itin.submitItineraryStepAction(t!.id, VALORES.ACTIVIDAD_5_INTERMEDIA)).toEqual({ success: true });
    // El PER anterior ya no puede enviar actividades del caso
    const t1 = await tarea(K.beto, "ACTIVIDAD_1_MOTIVACIONES");
    como(A.perdos);
    expect(await itin.submitItineraryStepAction(t1!.id, VALORES.ACTIVIDAD_1_MOTIVACIONES)).toHaveProperty("error");
  });

  test("D10 [sonda] retroceder etapa Conexión → Vinculación (servicio; la app no tiene botón)", async () => {
    expect(await transicion(A.coordMet, K.eli, "CONEXION", "prueba", true)).toBeNull();
    expect(await transicion(A.coordMet, K.eli, "VINCULACION", "volver")).toBeNull();
    const c = await caso(K.eli);
    expect(c.stage).toBe("VINCULACION");
    const abiertas = await prisma.caseStageHistory.count({ where: { paCaseId: K.eli, exitedAt: null } });
    expect(abiertas).toBe(1);
    // El itinerario debe retomar en la primera actividad de Vinculación sin resolver
    const pend = await prisma.task.findMany({ where: { paCaseId: K.eli, status: { in: PENDIENTES } }, include: { instrument: true } });
    expect(pend.length).toBeGreaterThan(0);
  });
});

describe("E. Finalización y egreso", () => {
  test("E01 avanzar a Finalización y completar sus actividades", async () => {
    expect(await transicion(A.coordMet, K.ana, "FINALIZACION", "")).toBeNull();
    expect((await caso(K.ana)).stage).toBe("FINALIZACION");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_5_FINAL");
  });

  test("E02 egreso sin requisitos → bloqueo; con requisitos → EGRESO", async () => {
    expect(await transicion(A.coordMet, K.ana, "EGRESO", "")).toContain("Bloqueo de avance");
    await enviarYValidar(A.peruno, A.coordMet, K.ana, "ACTIVIDAD_6_REFLEXION_FINAL");
    const enc = await tarea(K.ana, "ENCUESTA_SATISFACCION");
    como(A.peruno);
    expect(await per.submitTaskAction(enc!.id, "https://forms.example/encuesta")).toEqual({ success: true });
    await validar(A.coordMet, K.ana, "ENCUESTA_SATISFACCION");
    expect(await transicion(A.coordMet, K.ana, "EGRESO", "cierre")).toBeNull();
    const c = await caso(K.ana);
    expect(c.status).toBe("EGRESO");
    expect(c.exPostTaskId && c.satisfactionTaskId).toBeTruthy();
    expect(await prisma.caseStageHistory.count({ where: { paCaseId: K.ana, exitedAt: null } })).toBe(0);
  });

  test("E03 caso egresado: no se reasigna ni se cancela retiro", async () => {
    como(A.coordMet);
    const pDos = await perfil("per.dos@per2026.cl");
    expect(errorDe(await redir(coord.reassignCaseAction(fd({ caseId: K.ana, caseCode: "PA-MET-001", newPerId: pDos.id, reason: "x" }))))).toContain("cerrado");
    expect((await coord.cancelWithdrawalAction(K.ana)).ok).toBe(false);
  });

  test("E04 caso egresado: el PER no registra bitácoras (corregido)", async () => {
    expect((await bitacora(A.peruno, K.ana)) as any).toMatchObject({ error: expect.stringContaining("cerrado") });
  });

  test("E05 caso egresado no vuelve a una etapa activa ni cambia de cierre (corregido)", async () => {
    for (const s of ["FINALIZACION", "EGRESO"]) await transicion(A.coordMet, K.eli, s, "prueba", true);
    expect((await caso(K.eli)).status).toBe("EGRESO");
    expect(await transicion(A.coordMet, K.eli, "CONEXION", "reabrir", true)).toContain("nuevo ingreso");
    expect(await transicion(A.admin, K.eli, "VINCULACION", "reabrir", true)).toContain("nuevo ingreso");
    expect(await transicion(A.coordMet, K.eli, "DESERCION", "cambiar cierre")).toContain("nuevo ingreso");
    expect((await caso(K.eli)).status).toBe("EGRESO");
  });
});

describe("F. Retiro voluntario y deserción", () => {
  test("F01 retiro sin formulario → rechazo", async () => {
    expect(await transicion(A.coordMet, K.caro, "CONEXION", "prueba", true)).toBeNull();
    expect(await transicion(A.coordMet, K.caro, "RETIRO_VOLUNTARIO", "se va")).toContain("Formulario de Abandono");
  });

  test("F02 iniciar formulario de abandono y cancelar el retiro → el caso queda igual", async () => {
    como(A.coordMet);
    expect(await redir(coord.ensureWithdrawalStepAction(K.caro))).toBeNull();
    expect((await tarea(K.caro, "FORMULARIO_ABANDONO_PA"))?.status).toBe("PENDIENTE");
    expect((await coord.cancelWithdrawalAction(K.caro)).ok).toBe(true);
    expect(await tarea(K.caro, "FORMULARIO_ABANDONO_PA")).toBeNull();
    expect((await caso(K.caro)).status).toBe("CONEXION");
  });

  test("F03 retiro voluntario completo (devolver y reenviar el formulario)", async () => {
    como(A.coordMet);
    await redir(coord.ensureWithdrawalStepAction(K.caro));
    const id = await enviar(A.peruno, K.caro, "FORMULARIO_ABANDONO_PA");
    como(A.coordMet);
    await redir(itin.returnItineraryStepAction(fd({ taskId: id, feedback: "completar" })));
    expect((await prisma.task.findUniqueOrThrow({ where: { id } })).status).toBe("DEVUELTA");
    await enviar(A.peruno, K.caro, "FORMULARIO_ABANDONO_PA");
    await validar(A.coordMet, K.caro, "FORMULARIO_ABANDONO_PA");
    expect(await transicion(A.coordMet, K.caro, "RETIRO_VOLUNTARIO", "decisión de la PA")).toBeNull();
    expect((await caso(K.caro)).status).toBe("RETIRO_VOLUNTARIO");
  });

  test("F04 deserción en Vinculación; cupo liberado auditado", async () => {
    como(A.coordMet);
    await redir(coord.ensureWithdrawalStepAction(K.dani));
    await enviarYValidar(A.perdos, A.coordMet, K.dani, "FORMULARIO_ABANDONO_PA");
    expect(await transicion(A.coordMet, K.dani, "DESERCION", "sin respuesta")).toBeNull();
    expect((await caso(K.dani)).status).toBe("DESERCION");
    expect(await prisma.auditLog.count({ where: { action: "CASE_WITHDRAWAL_NOTIFICATION", entityId: K.dani } })).toBe(1);
    expect(await prisma.caseStageHistory.count({ where: { paCaseId: K.dani, exitedAt: null } })).toBe(0);
  });

  test("F05 al cerrar por retiro/deserción lo pendiente queda cancelado con su motivo (corregido)", async () => {
    const abiertas = await prisma.task.count({
      where: { paCaseId: { in: [K.caro, K.dani] }, status: { in: ["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"] } },
    });
    expect(abiertas).toBe(0);
    const canceladas = await prisma.task.findMany({ where: { paCaseId: { in: [K.caro, K.dani] }, status: "CANCELADA" }, include: { events: true } });
    expect(canceladas.length).toBeGreaterThan(0);
    for (const t of canceladas) {
      const nota = t.events.find((e) => e.toStatus === "CANCELADA")?.note;
      expect(nota).toBe(t.paCaseId === K.caro ? "Cerrada por retiro" : "Cerrada por deserción");
    }
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "CLOSE_CASE_PENDING_WORK", entityId: K.dani } });
    expect(JSON.parse(audit.newValue!).cancelledTasks).toBeGreaterThan(0);
  });

  test("F06 caso cerrado por deserción: el PER no registra bitácoras (corregido)", async () => {
    expect((await bitacora(A.perdos, K.dani)) as any).toMatchObject({ error: expect.stringContaining("cerrado") });
  });
});

describe("G. Congelar y continuar", () => {
  test("G01 suspender (congelar) un caso en Conexión: no entran bitácoras (corregido)", async () => {
    // La app no tiene botón: se usa el servicio directo con la coordinación como actor.
    await transitionCaseStatus(K.beto, "SUSPENDIDA", "pausa por salud", A.coordMet.id, false);
    const c = await caso(K.beto);
    expect(c.status).toBe("SUSPENDIDA");
    expect(c.stage).toBe("CONEXION");
    // Mientras está suspendido no deberían entrar bitácoras
    expect(await bitacora(A.pertres, K.beto)).toHaveProperty("error");
  });

  test("G02 continuar el caso suspendido en su misma etapa sin forzar (corregido)", async () => {
    let error: string | null = null;
    try {
      await transitionCaseStatus(K.beto, "CONEXION", "retoma", A.coordMet.id, false);
    } catch (e) {
      error = (e as Error).message;
    }
    if (error) {
      // Para no dejar el caso congelado, se retoma forzando (queda registrado como hallazgo).
      await transitionCaseStatus(K.beto, "CONEXION", "retoma (forzado por prueba)", A.coordMet.id, false, true);
    }
    expect((await caso(K.beto)).status).toBe("CONEXION");
    expect(error).toBeNull();
  });

  test("G03 admin congela snapshot de reporte; coordinación no puede", async () => {
    const datos = { periodKey: "INFORME_4", regionId: "NACIONAL", kpisJson: "{}", cutOffDate: "2027-01-20" };
    como(A.coordMet);
    await expect(coord.freezeSnapshotAction(fd(datos))).rejects.toThrow();
    como(A.admin);
    await coord.freezeSnapshotAction(fd(datos));
    await coord.freezeSnapshotAction(fd(datos)); // recongelar reemplaza, no duplica
    expect(await prisma.reportSnapshot.count({ where: { periodKey: "INFORME_4" } })).toBe(1);
  });
});

describe("H. Supervisión, alertas, alias, auditoría y admin", () => {
  test("H01 coordinación agenda supervisión → aviso al PER", async () => {
    como(A.coordMet);
    const p = await perfil("per.uno@per2026.cl");
    await coord.logSupervisionAction(fd({ perId: p.id, date: HOY, durationMinutes: "60", topic: "t" }));
    expect(await prisma.supervision.count({ where: { perId: p.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: A.peruno.id, title: { contains: "Supervisión" } } })).toBe(1);
  });

  test("H02 evaluar alertas y resolver una", async () => {
    // Se simula inactividad corriendo la fecha de inicio del caso de continuidad 40 días atrás.
    const hace40 = new Date(Date.now() - 40 * 86400000);
    await prisma.pACase.update({ where: { id: K.cont }, data: { startDate: hace40, createdAt: hace40 } });
    await checkAllAlertRules(false);
    const alerta = await prisma.alert.findFirst({ where: { paCaseId: K.cont, status: "ABIERTA" } });
    expect(alerta).toBeTruthy();
    await checkAllAlertRules(false);
    expect(await prisma.alert.count({ where: { paCaseId: K.cont, status: "ABIERTA" } })).toBe(1); // no duplica
    como(A.coordMet);
    await redir(coord.resolveAlertAction(fd({ alertId: alerta!.id, note: "contactado" })));
    expect((await prisma.alert.findUniqueOrThrow({ where: { id: alerta!.id } })).status).toBe("RESUELTA");
  });

  test("H03 PER edita alias de su caso; no el de otro", async () => {
    como(A.peruno);
    expect(await updateCaseAliasAction(K.caro, "Caro R")).toEqual({ success: true });
    expect(await updateCaseAliasAction(K.beto, "X")).toHaveProperty("error");
  });

  test("H04 auditoría registra las acciones críticas y no guarda alias", async () => {
    const acciones = (await prisma.auditLog.findMany({ select: { action: true }, distinct: ["action"] })).map((a) => a.action);
    for (const a of [
      "CREACION_USUARIO_PER",
      "ELIMINACION_USUARIO_PER",
      "CREATE_CANDIDATE",
      "CREATE_CASE",
      "CREATE_CONTINUITY_CASE",
      "DELETE_PERSONA",
      "TRANSITION_STATUS",
      "FORCE_STAGE_ADVANCE",
      "REASSIGN_CASE",
      "VALIDATE_SESSION",
      "RETURN_SESSION",
      "REOPEN_VALIDATION",
      "EDIT_ITINERARY_STEP",
      "INITIATE_WITHDRAWAL",
      "CANCEL_WITHDRAWAL",
      "FREEZE_REPORT_SNAPSHOT",
    ]) {
      expect(acciones, a).toContain(a);
    }
    const textos = await prisma.auditLog.findMany({ select: { previousValue: true, newValue: true, reason: true } });
    const todo = JSON.stringify(textos);
    for (const alias of ["Anita", "Ana P", "Caro R"]) expect(todo, `alias '${alias}' en auditoría`).not.toContain(alias);
    const avisos = JSON.stringify(await prisma.notification.findMany({ select: { title: true, message: true } }));
    for (const alias of ["Anita", "Ana P", "Caro R"]) expect(avisos, `alias '${alias}' en avisos`).not.toContain(alias);
  });

  test("H05 admin opera casos de cualquier región", async () => {
    await enviar(A.perval, K.vale, "PRIMER_ENCUENTRO_REFLEXION");
    await validar(A.admin, K.vale, "PRIMER_ENCUENTRO_REFLEXION");
    const t = await tarea(K.vale, "ACTIVIDAD_1_MOTIVACIONES");
    await enviar(A.perval, K.vale, "ACTIVIDAD_1_MOTIVACIONES");
    como(A.coordMet);
    const url = await redir(itin.validateItineraryStepAction(t!.id));
    expect(errorDe(url)).toBeTruthy(); // coordinación de otra región no valida
  });

  test("H06 eliminar PER con casos → rechazo", async () => {
    como(A.admin);
    expect(await redir(admin.deletePERUserAction(fd({ userId: A.peruno.id, adminPassword: CLAVE })))).toContain("per_has_cases");
  });
});
