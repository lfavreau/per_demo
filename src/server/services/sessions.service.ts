import { prisma } from "@/lib/db";
import { createNotificationWithPush } from "@/server/services/push.service";
import { ensureCurrentStageTasks } from "@/server/services/itinerary.service";
import { recordAudit } from "./audit.service";
import { CLOSED_CASE_MESSAGE, SUSPENDED_CASE_MESSAGE, chileDay, isCaseClosed } from "@/lib/case-status";

export interface CreateSessionLogInput {
  paCaseId: string;
  perId: string;
  date: Date;
  modality: string;
  durationMinutes?: number;
  recoveryDomainId?: string;
  iapGoalId?: string;
  summary: string;
  agreements?: string;
  difficulties?: string;
  nextAction?: string;
  perEmotion?: string;
  perReflection?: string;
  attendance: string;
  status: "BORRADOR" | "ENVIADA";
  offlineDraftId?: string;
}

export async function logSession(input: CreateSessionLogInput, actorId: string, isDemo: boolean) {
  return prisma.$transaction(async (tx) => {
    const paCase = await tx.pACase.findUnique({ where: { id: input.paCaseId } });
    if (!paCase) throw new Error("Caso no encontrado");
    if (paCase.isDemo !== isDemo) throw new Error("El caso no pertenece al modo de trabajo actual");

    const perProfile = await tx.pERProfile.findUnique({ where: { userId: actorId } });
    if (!perProfile || paCase.perId !== perProfile.id) {
      throw new Error("El caso no está asignado al PER autenticado");
    }

    // Caso cerrado: no admite bitácoras nuevas. Excepción: un borrador hecho sin conexión cuya sesión
    // ocurrió el día del cierre o antes (el caso seguía activo; solo se sincronizó tarde).
    if (isCaseClosed(paCase.status)) {
      const sessionDay = input.date.toISOString().slice(0, 10); // el formulario envía AAAA-MM-DD (medianoche UTC)
      const closedDay = chileDay(paCase.stageEnteredAt);
      if (!input.offlineDraftId || sessionDay > closedDay) {
        throw new Error(CLOSED_CASE_MESSAGE);
      }
    }

    // Caso suspendido (congelado): no entran bitácoras hasta que coordinación lo retome.
    if (paCase.status === "SUSPENDIDA") throw new Error(SUSPENDED_CASE_MESSAGE);

    if (input.offlineDraftId) {
      const existing = await tx.sessionLog.findFirst({
        where: {
          offlineDraftId: input.offlineDraftId,
          paCaseId: input.paCaseId,
          perId: perProfile.id,
          isDemo,
        },
      });
      if (existing) return existing;
    }

    const sessionNumber =
      (await tx.sessionLog.count({ where: { paCaseId: input.paCaseId } })) + 1;

    const session = await tx.sessionLog.create({
      data: {
        paCaseId: input.paCaseId,
        perId: perProfile.id,
        regionId: paCase.regionId,
        sessionNumber,
        date: input.date,
        modality: input.modality,
        durationMinutes: input.durationMinutes,
        recoveryDomainId: input.recoveryDomainId,
        iapGoalId: input.iapGoalId,
        summary: input.summary,
        agreements: input.agreements,
        difficulties: input.difficulties,
        nextAction: input.nextAction,
        perEmotion: input.perEmotion,
        perReflection: input.perReflection,
        attendance: input.attendance,
        stage: paCase.stage,
        status: input.status,
        offlineDraftId: input.offlineDraftId,
        isDemo,
      },
    });

    await recordAudit(tx, {
      userId: actorId,
      role: "PER",
      action: "LOG_SESSION",
      entityType: "SessionLog",
      entityId: session.id,
      newValue: { sessionNumber, status: input.status },
      isDemo,
    });

    if (input.status === "ENVIADA") {
      await createNotificationWithPush(
        {
          userId: paCase.coordinatorId,
          title: "Nuevo Registro de Acompañamiento por validar",
          message: `El acompañante PER envió la sesión #${sessionNumber} del caso ${paCase.code} para su validación.`,
          link: `/coordinacion/alertas?highlightSessionId=${session.id}`,
          isDemo,
        },
        tx
      );
    }

    return session;
  });
}

export async function validateSession(sessionId: string, actorId: string, isDemo: boolean) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.sessionLog.findUnique({ where: { id: sessionId } });
    if (!session) throw new Error("Registro de sesión no encontrado");
    if (session.isDemo !== isDemo) throw new Error("La sesión no pertenece al modo de trabajo actual");

    const updated = await tx.sessionLog.update({
      where: { id: sessionId },
      data: { status: "VALIDADA" },
    });

    if (session.attendance === "REALIZADA") {
      const paCase = await tx.pACase.findUnique({ where: { id: session.paCaseId } });
      if (!paCase?.lastSessionDate || session.date > paCase.lastSessionDate) {
        await tx.pACase.update({
          where: { id: session.paCaseId },
          data: { lastSessionDate: session.date },
        });
      }
    }

    // Si esta validación es la que completa el mínimo de sesiones, desbloquea la Evaluación
    // Intermedia en el mismo momento en vez de esperar al próximo cierre de etapa.
    await ensureCurrentStageTasks(session.paCaseId, actorId, isDemo, tx);

    await recordAudit(tx, {
      userId: actorId,
      role: "COORDINATOR",
      action: "VALIDATE_SESSION",
      entityType: "SessionLog",
      entityId: sessionId,
      previousValue: session.status,
      newValue: "VALIDADA",
      isDemo,
    });

    const perProfile = await tx.pERProfile.findUnique({ where: { id: session.perId } });
    if (perProfile) {
      const paCase = await tx.pACase.findUnique({ where: { id: session.paCaseId } });
      await createNotificationWithPush(
        {
          userId: perProfile.userId,
          title: "Registro de Acompañamiento validado",
          message: `La sesión #${session.sessionNumber} del caso ${paCase?.code || ""} ha sido aprobada.`,
          link: `/per?highlightSessionId=${session.id}`,
          isDemo,
        },
        tx
      );
    }

    return updated;
  });
}

export async function returnSession(
  sessionId: string,
  feedbackText: string,
  actorId: string,
  isDemo: boolean
) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.sessionLog.findUnique({ where: { id: sessionId } });
    if (!session) throw new Error("Registro de sesión no encontrado");
    if (session.isDemo !== isDemo) throw new Error("La sesión no pertenece al modo de trabajo actual");

    const perProfile = await tx.pERProfile.findUnique({ where: { id: session.perId } });

    const feedback = await tx.feedback.create({
      data: {
        coordinatorId: actorId,
        perId: perProfile?.userId ?? session.perId,
        entityType: "SessionLog",
        entityId: sessionId,
        text: feedbackText,
        requiresCorrection: true,
        status: "ENVIADA",
      },
    });

    const updated = await tx.sessionLog.update({
      where: { id: sessionId },
      data: { status: "DEVUELTA", coordinatorFeedbackId: feedback.id },
    });

    await recordAudit(tx, {
      userId: actorId,
      role: "COORDINATOR",
      action: "RETURN_SESSION",
      entityType: "SessionLog",
      entityId: sessionId,
      previousValue: session.status,
      newValue: "DEVUELTA",
      reason: feedbackText,
      isDemo,
    });

    if (perProfile) {
      const paCase = await tx.pACase.findUnique({ where: { id: session.paCaseId } });
      await createNotificationWithPush(
        {
          userId: perProfile.userId,
          title: "Registro de Acompañamiento devuelto",
          message: `La sesión #${session.sessionNumber} del caso ${paCase?.code || ""} fue devuelta con observaciones.`,
          link: `/per?highlightSessionId=${session.id}`,
          isDemo,
        },
        tx
      );
    }

    return updated;
  });
}
