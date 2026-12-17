import { prisma } from "@/lib/db";
import { CLOSED_CASE_STATUSES } from "@/lib/case-status";
import type { Prisma } from "@prisma/client";
import { recordAudit } from "./audit.service";
import { ALERT_RESOLUTION_QUIET_DAYS, DAYS_WITHOUT_SESSION_ALERT } from "@/lib/program-config";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * ¿Ya está atendida esta alerta? Sí si hay una abierta igual, o si una igual se cerró con nota hace menos de
 * ALERT_RESOLUTION_QUIET_DAYS días (así la nota de seguimiento no se pierde en la próxima carga del panel).
 */
async function alertAlreadyHandled(where: Prisma.AlertWhereInput, now: Date): Promise<boolean> {
  const open = await prisma.alert.findFirst({ where: { ...where, status: "ABIERTA" }, select: { id: true } });
  if (open) return true;
  const quietSince = new Date(now.getTime() - ALERT_RESOLUTION_QUIET_DAYS * DAY_MS);
  const recentlyResolved = await prisma.alert.findFirst({
    where: { ...where, status: "RESUELTA", updatedAt: { gte: quietSince } },
    select: { id: true },
  });
  return Boolean(recentlyResolved);
}

export async function checkAllAlertRules(isDemo: boolean) {
  let createdCount = 0;
  const now = new Date();

  // 1. Fetch settings for alert thresholds
  // Solo los umbrales: la línea base del modo demo es un JSON grande y no se necesita aquí.
  const settings = await prisma.setting.findMany({ where: { key: { startsWith: "alert_" } } });
  const alertThresholds: Record<string, number> = {
    VINCULACION: 10,
    CONEXION: 14,
    FINALIZACION: 10,
  };

  settings.forEach((s) => {
    if (s.key === "alert_days_vinculacion") alertThresholds.VINCULACION = parseInt(s.value) || 10;
    if (s.key === "alert_days_conexion") alertThresholds.CONEXION = parseInt(s.value) || 14;
    if (s.key === "alert_days_finalizacion") alertThresholds.FINALIZACION = parseInt(s.value) || 10;
  });

  // RULE 1: Cases without sessions (Inactivity)
  const activeCases = await prisma.pACase.findMany({
    where: {
      status: { in: ["VINCULACION", "CONEXION", "FINALIZACION"] },
      isDemo,
    },
  });

  const resumes = await prisma.caseStatusHistory.findMany({
    where: { fromStatus: "SUSPENDIDA", paCaseId: { in: activeCases.map((c) => c.id) } },
    select: { paCaseId: true, at: true },
  });
  const resumedAtByCase = new Map<string, Date>();
  for (const r of resumes) {
    const prev = resumedAtByCase.get(r.paCaseId);
    if (!prev || r.at > prev) resumedAtByCase.set(r.paCaseId, r.at);
  }

  for (const paCase of activeCases) {
    // Una semana sin bitácora, en cualquier etapa.
    // Si el caso se retomó tras una suspensión, los días sin bitácora se cuentan desde que se retomó.
    const lastActivity = paCase.lastSessionDate || paCase.startDate || paCase.createdAt;
    const resumedAt = resumedAtByCase.get(paCase.id);
    const baseDate = resumedAt && resumedAt > lastActivity ? resumedAt : lastActivity;
    const diffDays = Math.floor((now.getTime() - baseDate.getTime()) / DAY_MS);

    if (diffDays >= DAYS_WITHOUT_SESSION_ALERT) {
      if (!(await alertAlreadyHandled({ paCaseId: paCase.id, type: "CASO_SIN_SESION" }, now))) {
        await prisma.alert.create({
          data: {
            type: "CASO_SIN_SESION",
            severity: paCase.status === "VINCULACION" ? "ALTA" : "MEDIA",
            regionId: paCase.regionId,
            perId: paCase.perId,
            paCaseId: paCase.id,
            status: "ABIERTA",
            isDemo,
          },
        });
        createdCount++;
      }
    }
  }

  // RULE 2: Task Overdue (Atrasada)
  const overdueTasks = await prisma.task.findMany({
    where: {
      dueDate: { lt: now },
      status: { notIn: ["VALIDADA", "ENVIADA", "CANCELADA", "NO_APLICA"] },
      isDemo,
      // Un caso cerrado no genera atrasos (su trabajo pendiente se cancela al cerrar; esto cubre datos antiguos).
      NOT: { paCase: { is: { status: { in: [...CLOSED_CASE_STATUSES, "SUSPENDIDA"] } } } },
    },
  });

  for (const task of overdueTasks) {
    // 1. Transition task state to ATRASADA if it isn't already
    if (task.status !== "ATRASADA") {
      await prisma.task.update({
        where: { id: task.id },
        data: { status: "ATRASADA" },
      });

      await prisma.taskEvent.create({
        data: {
          taskId: task.id,
          fromStatus: task.status,
          toStatus: "ATRASADA",
          byUserId: "SYSTEM",
          note: "Vencimiento detectado por el sistema",
        },
      });
    }

    // 2. Generate alert
    if (!(await alertAlreadyHandled({ taskId: task.id, type: "TAREA_ATRASADA" }, now))) {
      await prisma.alert.create({
        data: {
          type: "TAREA_ATRASADA",
          severity: task.priority === "CRITICA" ? "CRITICA" : "ALTA",
          regionId: task.regionId,
          perId: task.perId,
          paCaseId: task.paCaseId,
          taskId: task.id,
          status: "ABIERTA",
          isDemo,
        },
      });
      createdCount++;
    }
  }

  // RULE 3: tarea crítica asignada a un PER inactivo (no puede iniciar sesión para completarla)
  const criticalTasksByUncertifiedPer = await prisma.task.findMany({
    where: {
      status: { notIn: ["VALIDADA", "CANCELADA", "NO_APLICA"] },
      NOT: { paCase: { is: { status: { in: [...CLOSED_CASE_STATUSES, "SUSPENDIDA"] } } } },
      instrument: {
        criticalTask: true,
      },
      assignedTo: {
        active: false,
      },
      isDemo,
    },
    include: {
      assignedTo: {
        include: {
          profile: true,
        },
      },
    },
  });

  for (const task of criticalTasksByUncertifiedPer) {
    if (!(await alertAlreadyHandled({ perId: task.assignedTo.profile?.id, type: "PER_NO_HABILITADO" }, now))) {
      await prisma.alert.create({
        data: {
          type: "PER_NO_HABILITADO",
          severity: "CRITICA",
          regionId: task.regionId,
          perId: task.assignedTo.profile?.id,
          paCaseId: task.paCaseId,
          taskId: task.id,
          status: "ABIERTA",
          isDemo,
        },
      });
      createdCount++;
    }
  }

  // RULE 4: Instrumentos del itinerario enviados y pendientes de validar hace demasiado tiempo
  const validationDaysSetting = settings.find((s) => s.key === "alert_days_validacion_pendiente");
  const validationThresholdDays = validationDaysSetting ? parseInt(validationDaysSetting.value) || 5 : 5;

  const pendingValidationTasks = await prisma.task.findMany({
    where: {
      status: "ENVIADA",
      instrument: { activityKey: { not: null } },
      isDemo,
    },
  });

  for (const task of pendingValidationTasks) {
    const diffDays = Math.ceil((now.getTime() - task.updatedAt.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > validationThresholdDays) {
      if (!(await alertAlreadyHandled({ taskId: task.id, type: "INSTRUMENTO_PENDIENTE_VALIDACION" }, now))) {
        await prisma.alert.create({
          data: {
            type: "INSTRUMENTO_PENDIENTE_VALIDACION",
            severity: "ALTA",
            regionId: task.regionId,
            perId: task.perId,
            paCaseId: task.paCaseId,
            taskId: task.id,
            status: "ABIERTA",
            isDemo,
          },
        });
        createdCount++;
      }
    }
  }

  // RULE 5: Caso cuya etapa actual está estancada (el paso actual del itinerario sigue
  // PENDIENTE, es decir, el PER ni siquiera lo inició) — distinto de CASO_SIN_SESION, que solo
  // mira sesiones registradas.
  const stalledStageCases = await prisma.pACase.findMany({
    where: {
      status: { in: ["VINCULACION", "CONEXION", "FINALIZACION"] },
      isDemo,
    },
  });

  for (const paCase of stalledStageCases) {
    const threshold = alertThresholds[paCase.status] || 14;
    const diffDays = Math.ceil((now.getTime() - paCase.stageEnteredAt.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays > threshold) {
      const currentTask = await prisma.task.findFirst({
        where: { paCaseId: paCase.id, instrument: { activityKey: { not: null } }, status: "PENDIENTE" },
        orderBy: { createdAt: "desc" },
      });

      if (currentTask) {
        if (!(await alertAlreadyHandled({ paCaseId: paCase.id, type: "CASO_ETAPA_ESTANCADA" }, now))) {
          await prisma.alert.create({
            data: {
              type: "CASO_ETAPA_ESTANCADA",
              severity: "MEDIA",
              regionId: paCase.regionId,
              perId: paCase.perId,
              paCaseId: paCase.id,
              status: "ABIERTA",
              isDemo,
            },
          });
          createdCount++;
        }
      }
    }
  }

  return createdCount;
}

/**
 * Cierra con una sola nota de seguimiento todas las alertas abiertas de un caso (o una alerta suelta sin caso,
 * si se pasa alertId). Solo coordinación de la región o administración. La nota queda en cada alerta; la
 * auditoría guarda cuántas se cerraron (la nota va como motivo, igual que al cerrar una).
 */
export async function resolveCaseAlerts(
  { caseId, alertId }: { caseId?: string | null; alertId?: string | null },
  note: string,
  actorId: string,
  isDemo: boolean
) {
  if (!caseId && !alertId) throw new Error("Falta el caso o la alerta a cerrar");
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    if (!actor || (actor.role !== "ADMIN" && actor.role !== "COORDINATOR")) throw new Error("No autorizado");

    const alerts = await tx.alert.findMany({
      where: { status: "ABIERTA", isDemo, ...(caseId ? { paCaseId: caseId } : { id: alertId! }) },
    });
    if (alerts.length === 0) throw new Error("No hay alertas abiertas para cerrar");
    if (actor.role === "COORDINATOR" && alerts.some((a) => a.regionId !== actor.regionId)) {
      throw new Error("No autorizado para cerrar alertas de otra región");
    }

    await tx.alert.updateMany({
      where: { id: { in: alerts.map((a) => a.id) } },
      data: { status: "RESUELTA", resolvedByUserId: actorId, resolutionNote: note },
    });

    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "RESOLVE_ALERT",
      entityType: caseId ? "PACase" : "Alert",
      entityId: caseId ?? alertId!,
      previousValue: "ABIERTA",
      newValue: { status: "RESUELTA", alerts: alerts.length, types: [...new Set(alerts.map((a) => a.type))] },
      reason: note,
      isDemo,
    });
    return { resolved: alerts.length };
  });
}

export async function resolveAlert(alertId: string, note: string, actorId: string, isDemo: boolean) {
  return await prisma.$transaction(async (tx) => {
    const alert = await tx.alert.findUnique({
      where: { id: alertId },
    });
    if (!alert) throw new Error("Alerta no encontrada");
    if (alert.isDemo !== isDemo) throw new Error("La alerta no pertenece al modo de trabajo actual");
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    if (!actor || !(actor.role === "ADMIN" || (actor.role === "COORDINATOR" && actor.regionId === alert.regionId))) {
      throw new Error("No autorizado para cerrar alertas de otra región");
    }

    const updated = await tx.alert.update({
      where: { id: alertId },
      data: {
        status: "RESUELTA",
        resolvedByUserId: actorId,
        resolutionNote: note,
      },
    });

    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "RESOLVE_ALERT",
      entityType: "Alert",
      entityId: alertId,
      previousValue: alert.status,
      newValue: "RESUELTA",
      reason: note,
      isDemo,
    });

    return updated;
  });
}

const SEVERITY_RANK: Record<string, number> = { CRITICA: 0, ALTA: 1, MEDIA: 2, INFO: 3 };

export interface AlertGroupItem {
  id: string;
  type: string;
  severity: string;
  /** Qué pasa y desde cuándo, para leer sin abrir el caso. */
  detail: string;
  createdAt: Date;
}

export interface AlertGroup {
  /** Caso de las alertas; null si la alerta no tiene caso (se agrupa sola). */
  caseId: string | null;
  caseCode: string | null;
  alias: string | null;
  perName: string | null;
  stage: string | null;
  alerts: AlertGroupItem[];
  worstSeverity: string;
  oldestAt: Date;
}

const fmtDay = (d: Date) => d.toLocaleDateString("es-CL", { timeZone: "America/Santiago" });
const daysSince = (d: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY_MS));
const STAGE_LABEL: Record<string, string> = { VINCULACION: "Vinculación", CONEXION: "Conexión", FINALIZACION: "Finalización" };

/**
 * Alertas abiertas agrupadas por caso, con el detalle de cada una (qué pasa y desde cuándo), para el panel de
 * coordinación. Orden: primero los casos con la alerta más grave y, a igual gravedad, los más antiguos.
 */
export async function getOpenAlertGroups(regionId: string | null, isDemo: boolean): Promise<AlertGroup[]> {
  const now = new Date();
  const alerts = await prisma.alert.findMany({
    where: { status: "ABIERTA", isDemo, ...(regionId ? { regionId } : {}) },
    orderBy: { createdAt: "asc" },
  });
  if (alerts.length === 0) return [];

  const caseIds = [...new Set(alerts.map((a) => a.paCaseId).filter(Boolean) as string[])];
  const taskIds = [...new Set(alerts.map((a) => a.taskId).filter(Boolean) as string[])];
  const [cases, tasks] = await Promise.all([
    prisma.pACase.findMany({ where: { id: { in: caseIds } }, include: { per: { include: { user: true } } } }),
    prisma.task.findMany({ where: { id: { in: taskIds } }, select: { id: true, title: true, dueDate: true, updatedAt: true } }),
  ]);
  const caseById = new Map(cases.map((c) => [c.id, c]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  const describe = (a: (typeof alerts)[number]): string => {
    const c = a.paCaseId ? caseById.get(a.paCaseId) : undefined;
    const t = a.taskId ? taskById.get(a.taskId) : undefined;
    switch (a.type) {
      case "CASO_SIN_SESION": {
        if (!c) return "Sin bitácora reciente";
        const base = c.lastSessionDate ?? c.startDate ?? c.createdAt;
        return c.lastSessionDate
          ? `Sin bitácora desde el ${fmtDay(base)} (${daysSince(base, now)} días)`
          : `Sin ninguna bitácora desde el inicio, ${fmtDay(base)} (${daysSince(base, now)} días)`;
      }
      case "TAREA_ATRASADA":
        return t ? `"${t.title}" vencida${t.dueDate ? ` desde el ${fmtDay(t.dueDate)}` : ""}` : "Actividad vencida";
      case "PER_NO_HABILITADO":
        return t ? `PER inactivo con "${t.title}" pendiente` : "PER inactivo con una actividad pendiente";
      case "INSTRUMENTO_PENDIENTE_VALIDACION":
        return t ? `"${t.title}" enviada el ${fmtDay(t.updatedAt)} y sin validar` : "Actividad enviada sin validar";
      case "CASO_ETAPA_ESTANCADA":
        return c
          ? `En ${STAGE_LABEL[c.stage] ?? c.stage} desde el ${fmtDay(c.stageEnteredAt)} sin iniciar la actividad actual`
          : "Etapa sin avance";
      default:
        return `Abierta desde el ${fmtDay(a.createdAt)}`;
    }
  };

  const groups = new Map<string, AlertGroup>();
  for (const a of alerts) {
    const key = a.paCaseId ?? `alerta:${a.id}`;
    const c = a.paCaseId ? caseById.get(a.paCaseId) : undefined;
    if (!groups.has(key)) {
      groups.set(key, {
        caseId: a.paCaseId,
        caseCode: c?.code ?? null,
        alias: c?.alias ?? null,
        perName: c?.per?.user?.name ?? null,
        stage: c?.stage ?? null,
        alerts: [],
        worstSeverity: a.severity,
        oldestAt: a.createdAt,
      });
    }
    const g = groups.get(key)!;
    g.alerts.push({ id: a.id, type: a.type, severity: a.severity, detail: describe(a), createdAt: a.createdAt });
    if ((SEVERITY_RANK[a.severity] ?? 9) < (SEVERITY_RANK[g.worstSeverity] ?? 9)) g.worstSeverity = a.severity;
    if (a.createdAt < g.oldestAt) g.oldestAt = a.createdAt;
  }
  return [...groups.values()].sort(
    (x, y) =>
      (SEVERITY_RANK[x.worstSeverity] ?? 9) - (SEVERITY_RANK[y.worstSeverity] ?? 9) ||
      x.oldestAt.getTime() - y.oldestAt.getTime() ||
      (x.caseCode ?? "").localeCompare(y.caseCode ?? "")
  );
}
