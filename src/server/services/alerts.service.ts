import { prisma } from "@/lib/db";
import { CLOSED_CASE_STATUSES } from "@/lib/case-status";
import { recordAudit } from "./audit.service";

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

  for (const paCase of activeCases) {
    const threshold = alertThresholds[paCase.status] || 14;
    const baseDate = paCase.lastSessionDate || paCase.startDate || paCase.createdAt;
    const diffTime = Math.abs(now.getTime() - baseDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays > threshold) {
      // Check if alert already exists for this case
      const existingAlert = await prisma.alert.findFirst({
        where: {
          paCaseId: paCase.id,
          type: "CASO_SIN_SESION",
          status: "ABIERTA",
        },
      });

      if (!existingAlert) {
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
      NOT: { paCase: { is: { status: { in: [...CLOSED_CASE_STATUSES] } } } },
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
    const existingAlert = await prisma.alert.findFirst({
      where: {
        taskId: task.id,
        type: "TAREA_ATRASADA",
        status: "ABIERTA",
      },
    });

    if (!existingAlert) {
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
      NOT: { paCase: { is: { status: { in: [...CLOSED_CASE_STATUSES] } } } },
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
    const existingAlert = await prisma.alert.findFirst({
      where: {
        perId: task.assignedTo.profile?.id,
        type: "PER_NO_HABILITADO",
        status: "ABIERTA",
      },
    });

    if (!existingAlert) {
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
      const existingAlert = await prisma.alert.findFirst({
        where: { taskId: task.id, type: "INSTRUMENTO_PENDIENTE_VALIDACION", status: "ABIERTA" },
      });

      if (!existingAlert) {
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
        const existingAlert = await prisma.alert.findFirst({
          where: { paCaseId: paCase.id, type: "CASO_ETAPA_ESTANCADA", status: "ABIERTA" },
        });

        if (!existingAlert) {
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

export async function resolveAlert(alertId: string, note: string, actorId: string, isDemo: boolean) {
  return await prisma.$transaction(async (tx) => {
    const alert = await tx.alert.findUnique({
      where: { id: alertId },
    });
    if (!alert) throw new Error("Alerta no encontrada");
    if (alert.isDemo !== isDemo) throw new Error("La alerta no pertenece al modo de trabajo actual");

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
      role: "USER",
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
