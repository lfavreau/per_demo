import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import {
  recordAudit,
  recordAuthEvent,
  recordEntityVersion,
  recordReadAccess,
} from "@/server/services/audit.service";
import { createCaseFromCandidate, deletePersona } from "@/server/services/cases.service";
import { submitItineraryStep } from "@/server/services/itinerary.service";
import { createAdmin, createCandidate, createCoordinator, createPer, testRegion } from "../helpers/fixtures";

describe("audit.service — trazabilidad, privacidad e historial forense", () => {
  it("AUD-01: recordAudit inyecta IP/dispositivo y sanitiza claves prohibidas", async () => {
    const admin = await createAdmin();
    const log = await recordAudit(prisma, {
      userId: admin.id,
      role: "ADMIN",
      action: "TEST_SANITIZE",
      entityType: "User",
      entityId: admin.id,
      newValue: { email: admin.email, password: "secreto", token: "abc123" },
      isDemo: true,
    });

    expect(log.ip).toBe("system");
    expect(log.deviceSummary).toBe("Sistema/Test");
    expect(log.isDemo).toBe(true);
    expect(log.newValue).not.toContain("secreto");
    expect(log.newValue).not.toContain("abc123");
    expect(log.newValue).toContain(admin.email);
  });

  it("AUD-02: recordAuthEvent guarda LOGIN_SUCCESS y LOGIN_FAILED aislados por isDemo", async () => {
    const admin = await createAdmin();
    await recordAuthEvent({
      eventType: "LOGIN_SUCCESS",
      userId: admin.id,
      emailAttempted: admin.email,
      role: "ADMIN",
      isDemo: true,
    });
    await recordAuthEvent({
      eventType: "LOGIN_FAILED",
      emailAttempted: "intruso@per2026.cl",
      failureReason: "invalid_password",
      isDemo: false,
    });

    const demoRows = await prisma.authAccessLog.findMany({
      where: { isDemo: true, userId: admin.id },
    });
    const realRows = await prisma.authAccessLog.findMany({
      where: { isDemo: false, emailAttempted: "intruso@per2026.cl" },
    });

    expect(demoRows.length).toBeGreaterThanOrEqual(1);
    expect(realRows.length).toBeGreaterThanOrEqual(1);
    expect(realRows[0].failureReason).toBe("invalid_password");
  });

  it("AUD-03: recordReadAccess deduplica en ventana de 15 min pero registra cada EXPORT_CSV", async () => {
    const admin = await createAdmin();
    const resId = `case-${Date.now()}`;

    const first = await recordReadAccess({
      userId: admin.id,
      role: "ADMIN",
      resourceType: "CASE_DETAIL",
      resourceId: resId,
      isDemo: true,
    });
    const duplicate = await recordReadAccess({
      userId: admin.id,
      role: "ADMIN",
      resourceType: "CASE_DETAIL",
      resourceId: resId,
      isDemo: true,
    });

    expect(first).not.toBeNull();
    expect(duplicate).toBeNull();

    const csv1 = await recordReadAccess({
      userId: admin.id,
      role: "ADMIN",
      resourceType: "EXPORT_CSV",
      resourceId: "AUDIT_EXPORT",
      isDemo: true,
    });
    const csv2 = await recordReadAccess({
      userId: admin.id,
      role: "ADMIN",
      resourceType: "EXPORT_CSV",
      resourceId: "AUDIT_EXPORT",
      isDemo: true,
    });

    expect(csv1).not.toBeNull();
    expect(csv2).not.toBeNull();
  });

  it("AUD-04: submitItineraryStep guarda versión previa en EntityVersionHistory al sobrescribir", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { user: perUser, profile: per } = await createPer(region);
    const candidate = await createCandidate(region);
    const createdCase = await createCaseFromCandidate(candidate.id, per.id, "asignación", "NUEVO", coord.id, true);

    const task = await prisma.task.findFirstOrThrow({
      where: { paCaseId: createdCase.id },
      orderBy: { createdAt: "asc" },
    });

    await submitItineraryStep({
      taskId: task.id,
      actorId: perUser.id,
      isDemo: true,
      fieldValues: { date: "2026-12-01", reflection: "Versión 1" },
    });

    await submitItineraryStep({
      taskId: task.id,
      actorId: perUser.id,
      isDemo: true,
      fieldValues: { date: "2026-12-02", reflection: "Versión 2" },
    });

    const versions = await prisma.entityVersionHistory.findMany({
      where: { entityType: "TASK_FORM", entityId: task.id },
      orderBy: { versionNumber: "asc" },
    });

    expect(versions).toHaveLength(1);
    expect(versions[0].versionNumber).toBe(1);
    expect(versions[0].previousContentJson).toContain("Versión 1");
    expect(versions[0].newContentJson).toContain("Versión 2");

    // Si no hay cambio real, no crea versión nueva
    const noChange = await recordEntityVersion(prisma, {
      entityType: "TASK_FORM",
      entityId: task.id,
      paCaseId: createdCase.id,
      previousContent: { acuerdos: "Igual" },
      newContent: { acuerdos: "Igual" },
      editedByUserId: perUser.id,
      editedByRole: "PER",
      isDemo: true,
    });
    expect(noChange).toBeNull();
  });

  it("AUD-05: deletePersona archiva snapshot completo en DeletedRecordArchive y deja resumen sin PII en AuditLog", async () => {
    const region = testRegion();
    const coord = await createCoordinator(region);
    const { profile: per } = await createPer(region);
    const candidate = await createCandidate(region);
    await prisma.pACandidate.update({
      where: { id: candidate.id },
      data: { sourceCenter: "Nombre Privado Test" },
    });
    const createdCase = await createCaseFromCandidate(candidate.id, per.id, "asignación", "NUEVO", coord.id, true);

    await deletePersona(candidate.id, coord.id, true, createdCase.code);

    const archive = await prisma.deletedRecordArchive.findFirst({
      where: { entityType: "PACandidate", entityId: candidate.id },
    });
    expect(archive).not.toBeNull();
    expect(archive!.snapshotJson).toContain(createdCase.code);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "DELETE_PERSONA", entityId: candidate.id },
    });
    expect(audit).not.toBeNull();
    expect(audit!.newValue).toContain(archive!.id);
    expect(audit!.previousValue).not.toContain("Nombre Privado Test");
    expect(audit!.newValue).not.toContain("Nombre Privado Test");
  });
});
