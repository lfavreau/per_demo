import type { Prisma } from "@prisma/client";
import { CLOSURE_TASK_NOTE, TASK_STATUSES_KEPT_ON_CLOSE } from "@/lib/case-status";

export interface CaseClosureResult {
  cancelledTasks: Array<{ id: string; fromStatus: string }>;
  resolvedFeedback: number;
  closedAlerts: number;
}

/**
 * Al cerrar un caso (egreso, retiro o deserción) cierra el trabajo que quedó abierto:
 *  - las actividades que el PER aún tenía por hacer pasan a CANCELADA (no se borran; cada una
 *    guarda en su historial "Cerrada por …");
 *  - las observaciones abiertas de esas actividades pasan a RESUELTA;
 *  - las alertas abiertas del caso pasan a CERRADA.
 * Lo enviado (ENVIADA / EN_REVISION) se conserva para que coordinación lo valide o devuelva.
 * Debe correr dentro de la misma transacción que cambia el estado del caso.
 */
export async function closeOpenWorkForCase(
  tx: Prisma.TransactionClient,
  { caseId, toStatus, actorId }: { caseId: string; toStatus: string; actorId: string }
): Promise<CaseClosureResult> {
  const note = CLOSURE_TASK_NOTE[toStatus] ?? "Cerrada por cierre del caso";

  const openTasks = await tx.task.findMany({
    where: { paCaseId: caseId, status: { notIn: TASK_STATUSES_KEPT_ON_CLOSE } },
    select: { id: true, status: true },
  });

  for (const task of openTasks) {
    await tx.task.update({ where: { id: task.id }, data: { status: "CANCELADA" } });
    await tx.taskEvent.create({
      data: { taskId: task.id, fromStatus: task.status, toStatus: "CANCELADA", byUserId: actorId, note },
    });
  }

  const taskIds = openTasks.map((t) => t.id);
  const resolvedFeedback = taskIds.length
    ? (
        await tx.feedback.updateMany({
          where: { taskId: { in: taskIds }, status: { not: "RESUELTA" } },
          data: { status: "RESUELTA" },
        })
      ).count
    : 0;

  const closedAlerts = (
    await tx.alert.updateMany({
      where: { paCaseId: caseId, status: { in: ["ABIERTA", "EN_REVISION"] } },
      data: { status: "CERRADA", resolvedByUserId: actorId, resolutionNote: `Caso cerrado: ${note.toLowerCase()}` },
    })
  ).count;

  return {
    cancelledTasks: openTasks.map((t) => ({ id: t.id, fromStatus: t.status })),
    resolvedFeedback,
    closedAlerts,
  };
}
