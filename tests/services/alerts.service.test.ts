import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { checkAllAlertRules, getOpenAlertGroups, resolveAlert, resolveCaseAlerts } from "@/server/services/alerts.service";
import { createCoordinator, createPer, createAdHocInstrument, uid, testRegion } from "../helpers/fixtures";

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

async function createRawCase(
  regionId: string,
  perId: string,
  coordinatorId: string,
  overrides: Partial<{ status: string; stageEnteredAt: Date; lastSessionDate: Date | null; startDate: Date | null }> = {}
) {
  return prisma.pACase.create({
    data: {
      code: uid("PA-TST"),
      type: "NUEVO",
      regionId,
      perId,
      coordinatorId,
      status: overrides.status ?? "CONEXION",
      stage: overrides.status === "VINCULACION" ? "VINCULACION" : "CONEXION",
      stageEnteredAt: overrides.stageEnteredAt ?? new Date(),
      lastSessionDate: overrides.lastSessionDate,
      startDate: overrides.startDate,
      isDemo: true,
    },
  });
}

describe("alerts.service — checkAllAlertRules", () => {
  it("ALRT-01: una semana (7 días) sin bitácora genera alerta de seguimiento; 6 días no", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { profile: per } = await createPer(region);
    const { profile: per2 } = await createPer(region);
    const staleCase = await createRawCase(region, per.id, coord.id, {
      lastSessionDate: daysAgo(7),
      startDate: daysAgo(30),
    });
    const freshCase = await createRawCase(region, per2.id, coord.id, {
      lastSessionDate: daysAgo(6),
      startDate: daysAgo(20),
    });

    await checkAllAlertRules(true);

    const staleAlert = await prisma.alert.findFirst({ where: { paCaseId: staleCase.id, type: "CASO_SIN_SESION" } });
    expect(staleAlert).not.toBeNull();

    const freshAlert = await prisma.alert.findFirst({ where: { paCaseId: freshCase.id, type: "CASO_SIN_SESION" } });
    expect(freshAlert).toBeNull();
  });

  it("ALRT-03: no duplica alertas abiertas al ejecutar dos veces", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { profile: per } = await createPer(region);
    const staleCase = await createRawCase(region, per.id, coord.id, { lastSessionDate: daysAgo(20) });

    await checkAllAlertRules(true);
    await checkAllAlertRules(true);

    const alerts = await prisma.alert.findMany({ where: { paCaseId: staleCase.id, type: "CASO_SIN_SESION" } });
    expect(alerts.length).toBe(1);
  });

  it("ALRT-04: tarea vencida pasa a ATRASADA y genera alerta documental", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const admin = await createCoordinator(region); // solo para createdByUserId del instrumento ad-hoc
    const { user: perUser, profile: per } = await createPer(region);
    const paCase = await createRawCase(region, per.id, coord.id);
    const instrument = await createAdHocInstrument(admin.id);

    const overdueTask = await prisma.task.create({
      data: {
        title: "Entregable vencido",
        instrumentId: instrument.id,
        assignedToUserId: perUser.id,
        assignedByUserId: coord.id,
        regionId: region,
        perId: per.id,
        paCaseId: paCase.id,
        dueDate: daysAgo(2),
        status: "PENDIENTE",
        isDemo: true,
      },
    });

    await checkAllAlertRules(true);

    const refreshedTask = await prisma.task.findUnique({ where: { id: overdueTask.id } });
    expect(refreshedTask?.status).toBe("ATRASADA");

    const alert = await prisma.alert.findFirst({ where: { taskId: overdueTask.id, type: "TAREA_ATRASADA" } });
    expect(alert).not.toBeNull();
  });

  it("ALRT-05: PER inactivo con tarea crítica genera alerta CRITICA", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const admin = await createCoordinator(region);
    const { user: perUser } = await createPer(region, { active: false });
    const instrument = await createAdHocInstrument(admin.id, { criticalTask: true });

    const task = await prisma.task.create({
      data: {
        title: "Instrumento crítico",
        instrumentId: instrument.id,
        assignedToUserId: perUser.id,
        assignedByUserId: coord.id,
        regionId: region,
        status: "PENDIENTE",
        isDemo: true,
      },
    });

    await checkAllAlertRules(true);

    const alert = await prisma.alert.findFirst({ where: { taskId: task.id, type: "PER_NO_HABILITADO" } });
    expect(alert?.severity).toBe("CRITICA");
  });

  it("ALRT-09: las reglas respetan isDemo — no tocan casos del otro modo", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region, false);
    const { profile: per } = await createPer(region, { isDemo: false });
    const realCase = await prisma.pACase.create({
      data: {
        code: uid("PA-REAL"),
        type: "NUEVO",
        regionId: region,
        perId: per.id,
        coordinatorId: coord.id,
        status: "CONEXION",
        stage: "CONEXION",
        lastSessionDate: daysAgo(30),
        isDemo: false,
      },
    });

    await checkAllAlertRules(true); // corre en modo demo

    const alert = await prisma.alert.findFirst({ where: { paCaseId: realCase.id } });
    expect(alert).toBeNull();
  });
});

describe("alerts.service — resolveAlert", () => {
  it("ALRT-08: resolver una alerta la cierra y la audita", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { profile: per } = await createPer(region);
    const staleCase = await createRawCase(region, per.id, coord.id, { lastSessionDate: daysAgo(20) });
    await checkAllAlertRules(true);
    const alert = await prisma.alert.findFirstOrThrow({ where: { paCaseId: staleCase.id } });

    const resolved = await resolveAlert(alert.id, "Se contactó al PER, retomó la próxima semana", coord.id, true);
    expect(resolved.status).toBe("RESUELTA");
    expect(resolved.resolutionNote).toBe("Se contactó al PER, retomó la próxima semana");

    const audit = await prisma.auditLog.findFirst({ where: { entityId: alert.id, action: "RESOLVE_ALERT" } });
    expect(audit).not.toBeNull();
  });

  it("ALRT-10: cerrada con nota no reaparece por 7 días aunque el problema siga; después sí", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { profile: per } = await createPer(region);
    const staleCase = await createRawCase(region, per.id, coord.id, { lastSessionDate: daysAgo(20) });
    await checkAllAlertRules(true);
    const alert = await prisma.alert.findFirstOrThrow({ where: { paCaseId: staleCase.id, type: "CASO_SIN_SESION" } });
    await resolveAlert(alert.id, "hablé con el PER", coord.id, true);

    await checkAllAlertRules(true);
    expect(await prisma.alert.count({ where: { paCaseId: staleCase.id, type: "CASO_SIN_SESION", status: "ABIERTA" } })).toBe(0);

    // Pasan 8 días desde la nota y sigue sin bitácora: vuelve.
    await prisma.$executeRawUnsafe(`UPDATE "Alert" SET "updatedAt" = ? WHERE "id" = ?`, daysAgo(8).toISOString(), alert.id);
    await checkAllAlertRules(true);
    expect(await prisma.alert.count({ where: { paCaseId: staleCase.id, type: "CASO_SIN_SESION", status: "ABIERTA" } })).toBe(1);
  });

  it("ALRT-11: una nota cierra todas las alertas del caso; otra región no puede", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const outsider = await createCoordinator(testRegion());
    const { profile: per } = await createPer(region);
    const paCase = await createRawCase(region, per.id, coord.id, { lastSessionDate: daysAgo(20) });
    await prisma.alert.create({ data: { type: "TAREA_ATRASADA", severity: "CRITICA", regionId: region, paCaseId: paCase.id, isDemo: true } });
    await checkAllAlertRules(true);
    expect(await prisma.alert.count({ where: { paCaseId: paCase.id, status: "ABIERTA" } })).toBe(2);

    const groups = await getOpenAlertGroups(region, true);
    const g = groups.find((x) => x.caseId === paCase.id)!;
    expect(g.alerts.length).toBe(2);
    expect(g.worstSeverity).toBe("CRITICA");
    expect(g.alerts.find((a) => a.type === "CASO_SIN_SESION")!.detail).toMatch(/Sin bitácora desde el .* \(20 días\)/);

    await expect(resolveCaseAlerts({ caseId: paCase.id }, "x", outsider.id, true)).rejects.toThrow(/otra región/);
    const alert = await prisma.alert.findFirstOrThrow({ where: { paCaseId: paCase.id } });
    await expect(resolveAlert(alert.id, "x", outsider.id, true)).rejects.toThrow(/otra región/);

    expect(await resolveCaseAlerts({ caseId: paCase.id }, "seguimiento hecho", coord.id, true)).toEqual({ resolved: 2 });
    const after = await prisma.alert.findMany({ where: { paCaseId: paCase.id } });
    expect(after.every((a) => a.status === "RESUELTA" && a.resolutionNote === "seguimiento hecho")).toBe(true);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: paCase.id, action: "RESOLVE_ALERT" } });
    expect(audit.role).toBe("COORDINATOR");
    expect(JSON.parse(audit.newValue!).alerts).toBe(2);
  });
});
