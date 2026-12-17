import { prisma } from "@/lib/db";
import { CLOSED_CASE_TRANSITION_MESSAGE, isCaseClosed } from "@/lib/case-status";
import { closeOpenWorkForCase } from "@/server/services/case-closure.service";
import { createNotificationWithPush } from "@/server/services/push.service";
import { assertStageAdvanceAllowed, ensureCurrentStageTasks } from "@/server/services/itinerary.service";
import type { CaseStage } from "@/lib/instrument-itinerary";
import { REQUIRE_TEXT_FIELDS } from "@/lib/program-config";
import { normalizeCaseAlias } from "@/lib/nomenclatures";
import { archiveDeletedRecord, recordAudit } from "./audit.service";

// Helper to abbreviate Chilean regions
function getRegionAbbreviation(region: string): string {
  const clean = region.toLowerCase().trim();
  if (clean.includes("metropolitana")) return "MET";
  if (clean.includes("valpara")) return "VAL";
  if (clean.includes("tarapac")) return "TAR";
  if (clean.includes("bio")) return "BIO";
  // "LOS" es la abreviatura canónica: es la que emite prisma/seed.ts y la que
  // aparece en toda la documentación del pilotaje.
  if (clean.includes("los rios") || clean.includes("ríos")) return "LOS";
  return "GEN";
}

// Helper to generate the next PA code.
// El correlativo es por región Y por modo: demo y real llevan series independientes,
// de modo que el primer caso real de una región siempre es 001 aunque existan casos
// demo. La unicidad en base de datos es @@unique([code, isDemo]).
async function generatePaCode(regionId: string, isDemo: boolean): Promise<string> {
  const abbr = getRegionAbbreviation(regionId);

  let sequential = (await prisma.pACase.count({ where: { regionId, isDemo } })) + 1;
  let code = `PA-${abbr}-${String(sequential).padStart(3, "0")}`;
  // Loop defensivo por si el conteo no refleja códigos ya tomados (casos eliminados,
  // creados fuera de orden, etc.)
  while (await prisma.pACase.findFirst({ where: { code, isDemo }, select: { id: true } })) {
    sequential++;
    code = `PA-${abbr}-${String(sequential).padStart(3, "0")}`;
  }
  return code;
}

interface ProvisionCaseInput {
  code: string;
  type: "NUEVO" | "CONTINUIDAD";
  regionId: string;
  perId: string;
  coordinatorId: string;
  candidateId: string;
  perUserId: string;
  matchRationale: string;
  alias?: string | null;
  genderSelfId: string | null;
  birthDate: Date | null;
  ageRange: string | null;
  educationLevel: string | null;
  employmentStatus: string | null;
  actorId: string;
  isDemo: boolean;
  auditAction: string;
}

// Crea el caso ya FORMALIZADO con todo lo que cuelga de él: historiales, IAP, primer paso del
// itinerario y aviso al PER. No depende de ningún servicio externo.
async function createCaseRecord(input: ProvisionCaseInput) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.pACase.create({
      data: {
        code: input.code,
        type: input.type,
        regionId: input.regionId,
        perId: input.perId,
        coordinatorId: input.coordinatorId,
        candidateId: input.candidateId,
        status: "VINCULACION",
        matchStatus: "FORMALIZADO",
        matchRationale: input.matchRationale,
        alias: input.alias ?? null,
        genderSelfId: input.genderSelfId,
        birthDate: input.birthDate,
        ageRange: input.ageRange,
        educationLevel: input.educationLevel,
        employmentStatus: input.employmentStatus,
        stage: "VINCULACION",
        startDate: new Date(),
        stageEnteredAt: new Date(),
        isDemo: input.isDemo,
      },
    });

    await tx.iAPRecord.create({
      data: {
        paCaseId: created.id,
        status: "INICIADO",
      },
    });

    await tx.caseStageHistory.create({
      data: {
        paCaseId: created.id,
        stage: "VINCULACION",
        enteredAt: new Date(),
      },
    });

    await tx.caseStatusHistory.create({
      data: {
        paCaseId: created.id,
        fromStatus: "PRESELECCION",
        toStatus: "VINCULACION",
        reason: "Dupla conformada y formalizada",
        byUserId: input.actorId,
      },
    });

    await recordAudit(tx, {
      userId: input.actorId,
      role: "COORDINATOR",
      action: input.auditAction,
      entityType: "PACase",
      entityId: created.id,
      newValue: { code: input.code, perId: input.perId },
      isDemo: input.isDemo,
    });

    await ensureCurrentStageTasks(created.id, input.actorId, input.isDemo, tx);

    // Para el PER, lo único relevante es que el acompañamiento ya está formalizado y puede
      // empezar a trabajar el itinerario.
    await createNotificationWithPush({
      userId: input.perUserId,
      title: "Acompañamiento Formalizado",
      message: `Se ha formalizado el caso ${input.code}. Ya puedes comenzar el itinerario de acompañamiento.`,
      link: `/per?highlightCaseId=${created.id}`,
      isDemo: input.isDemo,
    }, tx);

    return created;
  });
}

export async function createCaseFromCandidate(
  candidateId: string,
  perId: string,
  matchRationale: string,
  type: "NUEVO" | "CONTINUIDAD",
  actorId: string,
  isDemo: boolean
) {
  const candidate = await prisma.pACandidate.findUnique({ where: { id: candidateId } });
  if (!candidate) throw new Error("Candidata no encontrada");
  if (candidate.isDemo !== isDemo) {
    throw new Error("La candidata no pertenece al modo de trabajo actual");
  }
  const actor = await prisma.user.findUnique({ where: { id: actorId } });
  if (!actor || (actor.role !== "ADMIN" && actor.regionId !== candidate.regionId)) {
    throw new Error("No autorizado para operar casos de esta región");
  }

  const per = await prisma.pERProfile.findUnique({ where: { id: perId }, include: { user: true } });
  if (!per) throw new Error("PER no encontrado");
  if (!per.user.active) {
    throw new Error("No se puede asignar acompañamiento a un PER inactivo");
  }

  // Reserva atómica: una persona solo puede convertirse en caso una vez. Sin esto, dos clics (o dos
  // pestañas) sobre "Asignar PER" creaban un caso por cada solicitud para la misma persona.
  const reservation = `reserva:${crypto.randomUUID()}`;
  const claim = await prisma.pACandidate.updateMany({
    where: { id: candidateId, convertedToCaseId: null },
    data: { convertedToCaseId: reservation },
  });
  if (claim.count === 0) {
    throw new Error("Esta persona ya tiene un PER asignado.");
  }

  try {
    const code = await generatePaCode(candidate.regionId, isDemo);

    const paCase = await createCaseRecord({
      code,
      type,
      regionId: candidate.regionId,
      perId,
      coordinatorId: per.coordinatorId || actorId,
      candidateId,
      perUserId: per.userId,
      matchRationale,
      // El nombre o alias con que se registró a la persona pasa a ser el alias del caso.
      alias: normalizeCaseAlias(candidate.sourceCenter),
      genderSelfId: candidate.gender,
      birthDate: candidate.birthDate,
      ageRange: candidate.ageRange,
      educationLevel: candidate.educationLevel,
      employmentStatus: candidate.employmentStatus,
      actorId,
      isDemo,
      auditAction: "CREATE_CASE",
    });

    await prisma.pACandidate.update({
      where: { id: candidateId },
      data: { status: "SELECCIONADA", convertedToCaseId: paCase.id },
    });

    return paCase;
  } catch (error) {
    // Si algo falló, se libera la reserva para poder reintentar.
    await prisma.pACandidate
      .updateMany({ where: { id: candidateId, convertedToCaseId: reservation }, data: { convertedToCaseId: null } })
      .catch(() => {});
    throw error;
  }
}

export interface DeletePersonaResult {
  deletedCases: number;
  deletedTasks: number;
  deletedSessions: number;
}

/**
 * Borra una persona acompañada y todo lo que cuelga de ella: sus casos, tareas, IAP, historiales,
 * bitácoras, alertas, documentos y los avisos que apuntaban a esos casos. No se puede deshacer.
 * Si la persona tiene caso, hay que escribir su código (confirmCode) para confirmar.
 * La auditoría guarda solo conteos y el código del caso, nunca el nombre o alias.
 */
export async function deletePersona(
  candidateId: string,
  actorId: string,
  isDemo: boolean,
  confirmCode?: string
): Promise<DeletePersonaResult> {
  const candidate = await prisma.pACandidate.findUnique({ where: { id: candidateId } });
  if (!candidate) throw new Error("Persona no encontrada");
  if (candidate.isDemo !== isDemo) throw new Error("La persona no pertenece al modo de trabajo actual");
  const actor = await prisma.user.findUnique({ where: { id: actorId } });
  if (!actor || (actor.role !== "ADMIN" && !(actor.role === "COORDINATOR" && actor.regionId === candidate.regionId))) {
    throw new Error("No autorizado para borrar personas de esta región");
  }

  const cases = await prisma.pACase.findMany({ where: { candidateId }, select: { id: true, code: true } });
  if (cases.length > 0) {
    const typed = (confirmCode || "").trim().toUpperCase();
    if (!cases.some((c) => c.code.toUpperCase() === typed)) {
      throw new Error("Escribe el código del caso para confirmar el borrado.");
    }
  }
  const caseIds = cases.map((c) => c.id);

  return prisma.$transaction(async (tx) => {
    const fullCases = caseIds.length
      ? await tx.pACase.findMany({ where: { id: { in: caseIds } } })
      : [];
    const tasks = caseIds.length
      ? await tx.task.findMany({ where: { paCaseId: { in: caseIds } } })
      : [];
    const taskIds = tasks.map((t) => t.id);
    const iaps = caseIds.length
      ? await tx.iAPRecord.findMany({ where: { paCaseId: { in: caseIds } } })
      : [];
    const iapIds = iaps.map((i) => i.id);

    const [
      taskEvents,
      feedbacks,
      iapDomainMaps,
      iapGoals,
      sessionLogs,
      alerts,
      caseStatusHistory,
      caseStageHistory,
      contactAttempts,
    ] = caseIds.length
      ? await Promise.all([
          taskIds.length ? tx.taskEvent.findMany({ where: { taskId: { in: taskIds } } }) : [],
          tx.feedback.findMany({
            where: { OR: [{ taskId: { in: taskIds } }, { entityId: { in: [...caseIds, ...taskIds] } }] },
          }),
          tx.iAPDomainMap.findMany({
            where: { OR: [{ iapRecordId: { in: iapIds } }, { taskId: { in: taskIds } }] },
          }),
          tx.iAPGoal.findMany({
            where: { OR: [{ iapRecordId: { in: iapIds } }, { taskId: { in: taskIds } }] },
          }),
          tx.sessionLog.findMany({ where: { paCaseId: { in: caseIds } } }),
          tx.alert.findMany({
            where: { OR: [{ paCaseId: { in: caseIds } }, { taskId: { in: taskIds } }] },
          }),
          tx.caseStatusHistory.findMany({ where: { paCaseId: { in: caseIds } } }),
          tx.caseStageHistory.findMany({ where: { paCaseId: { in: caseIds } } }),
          tx.contactAttempt.findMany({ where: { paCaseId: { in: caseIds } } }),
        ])
      : [[], [], [], [], [], [], [], [], []];

    const sessions = sessionLogs.length;
    const relatedCounts = {
      cases: fullCases.length,
      tasks: tasks.length,
      sessions,
      iaps: iaps.length,
      alerts: alerts.length,
      feedbacks: feedbacks.length,
    };

    const archive = await archiveDeletedRecord(tx, {
      entityType: "PACandidate",
      entityId: candidateId,
      entityCode: cases.map((c) => c.code).join(", ") || null,
      regionId: candidate.regionId,
      deletedByUserId: actorId,
      deletedByRole: actor.role,
      relatedCounts,
      snapshot: {
        candidate,
        cases: fullCases,
        tasks,
        taskEvents,
        feedbacks,
        iapRecords: iaps,
        iapDomainMaps,
        iapGoals,
        sessionLogs,
        alerts,
        caseStatusHistory,
        caseStageHistory,
        contactAttempts,
      },
      isDemo,
    });

    if (caseIds.length > 0) {
      await tx.taskEvent.deleteMany({ where: { taskId: { in: taskIds } } });
      await tx.feedback.deleteMany({
        where: { OR: [{ taskId: { in: taskIds } }, { entityId: { in: [...caseIds, ...taskIds] } }] },
      });
      await tx.iAPDomainMap.deleteMany({ where: { OR: [{ iapRecordId: { in: iapIds } }, { taskId: { in: taskIds } }] } });
      await tx.iAPGoal.deleteMany({ where: { OR: [{ iapRecordId: { in: iapIds } }, { taskId: { in: taskIds } }] } });
      await tx.sessionLog.deleteMany({ where: { paCaseId: { in: caseIds } } });
      await tx.alert.deleteMany({ where: { OR: [{ paCaseId: { in: caseIds } }, { taskId: { in: taskIds } }] } });
      await tx.documentRecord.deleteMany({ where: { caseId: { in: caseIds } } });
      await tx.task.deleteMany({ where: { paCaseId: { in: caseIds } } });
      await tx.iAPRecord.deleteMany({ where: { paCaseId: { in: caseIds } } });
      await tx.caseStatusHistory.deleteMany({ where: { paCaseId: { in: caseIds } } });
      await tx.caseStageHistory.deleteMany({ where: { paCaseId: { in: caseIds } } });
      await tx.contactAttempt.deleteMany({ where: { paCaseId: { in: caseIds } } });
      // Avisos cuyo enlace apunta a alguno de estos casos (quedarían rotos).
      await tx.notification.deleteMany({
        where: { OR: caseIds.map((id) => ({ link: { contains: id } })) },
      });
      await tx.pACase.deleteMany({ where: { id: { in: caseIds } } });
      // Reingresos que apuntaban a un caso borrado: el vínculo se conserva como referencia con su código.
      for (const c of fullCases) {
        await tx.pACandidate.updateMany({
          where: { previousCaseId: c.id },
          data: { previousCaseId: null, previousCaseRef: `${c.code} (caso borrado)` },
        });
      }
    }
    await tx.pACandidate.delete({ where: { id: candidateId } });

    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "DELETE_PERSONA",
      entityType: "PACandidate",
      entityId: candidateId,
      previousValue: {
        regionId: candidate.regionId,
        status: candidate.status,
        caseCodes: cases.map((c) => c.code),
        counts: relatedCounts,
      },
      newValue: {
        archiveId: archive.id,
        cases: cases.map((c) => c.code),
        tasks: taskIds.length,
        sessions,
      },
      isDemo,
    });

    return { deletedCases: caseIds.length, deletedTasks: taskIds.length, deletedSessions: sessions };
  });
}

export async function reassignCase(
  caseId: string,
  newPerId: string,
  reason: string,
  actorId: string,
  isDemo: boolean
) {
  return await prisma.$transaction(async (tx) => {
    const paCase = await tx.pACase.findUnique({ where: { id: caseId }, include: { per: { include: { user: true } } } });
    if (!paCase) throw new Error("Caso no encontrado");
    if (paCase.isDemo !== isDemo) throw new Error("El caso no pertenece al modo de trabajo actual");
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    if (!actor || (actor.role !== "ADMIN" && actor.regionId !== paCase.regionId)) {
      throw new Error("No autorizado para operar casos de esta región");
    }
    if (["EGRESO", "RETIRO_VOLUNTARIO", "DESERCION"].includes(paCase.status)) {
      throw new Error("No se puede reasignar un caso ya cerrado");
    }
    if (newPerId === paCase.perId) {
      throw new Error("El caso ya está asignado a ese PER");
    }
    if (REQUIRE_TEXT_FIELDS && (!reason || !reason.trim())) {
      throw new Error("La reasignación requiere un motivo");
    }

    const newPer = await tx.pERProfile.findUnique({ where: { id: newPerId }, include: { user: true } });
    if (!newPer) throw new Error("PER de destino no encontrado");
    if (newPer.regionId !== paCase.regionId) {
      throw new Error("El PER de destino no pertenece a la región del caso");
    }
    if (!newPer.user.active) {
      throw new Error("No se puede reasignar a un PER inactivo");
    }


    const previousPer = paCase.per;

    const updated = await tx.pACase.update({
      where: { id: caseId },
      data: { perId: newPerId, coordinatorId: newPer.coordinatorId || actorId },
    });

    // Las actividades del caso siguen al caso: si quedaran a nombre del PER anterior, el PER nuevo no
    // podría enviarlas ni corregirlas (y el anterior sí). Se traspasan todas, también las validadas, para
    // que una corrección pedida después le llegue al PER actual. El historial (TaskEvent) conserva quién
    // hizo cada cosa. Las observaciones pendientes de esas actividades también pasan al PER nuevo.
    const movedTasks = await tx.task.updateMany({
      where: { paCaseId: caseId, assignedToUserId: previousPer.userId },
      data: { assignedToUserId: newPer.userId },
    });
    const caseTaskIds = (await tx.task.findMany({ where: { paCaseId: caseId }, select: { id: true } })).map((t) => t.id);
    if (caseTaskIds.length) {
      await tx.feedback.updateMany({
        where: { taskId: { in: caseTaskIds }, perId: previousPer.userId, status: { not: "RESUELTA" } },
        data: { perId: newPer.userId },
      });
    }

    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "REASSIGN_CASE",
      entityType: "PACase",
      entityId: caseId,
      previousValue: `${previousPer.user.name} (${previousPer.id})`,
      newValue: `${newPer.user.name} (${newPer.id}) · ${movedTasks.count} actividades traspasadas`,
      reason,
      isDemo,
    });

    await createNotificationWithPush({
      userId: previousPer.userId,
      title: "Acompañamiento Reasignado",
      message: `El caso ${paCase.code} fue reasignado a otro acompañante. Motivo: ${reason}`,
      link: `/per`,
      isDemo,
    }, tx);

    await createNotificationWithPush({
      userId: newPer.userId,
      title: "Nuevo Acompañamiento Asignado",
      message: `Se te reasignó el caso ${paCase.code}. Motivo: ${reason}`,
      link: `/per?highlightCaseId=${caseId}`,
      isDemo,
    }, tx);

    return updated;
  });
}

export async function updateCaseAlias(caseId: string, alias: string | null, actorId: string, isDemo: boolean) {
  return await prisma.$transaction(async (tx) => {
    const paCase = await tx.pACase.findUnique({
      where: { id: caseId },
      include: { per: true },
    });
    if (!paCase || paCase.isDemo !== isDemo) throw new Error("Caso no encontrado");

    const actor = await tx.user.findUnique({ where: { id: actorId } });
    const allowed =
      actor?.role === "ADMIN" ||
      (actor?.role === "COORDINATOR" && actor.regionId === paCase.regionId) ||
      (actor?.role === "PER" && paCase.per.userId === actorId);
    if (!actor || !allowed) {
      throw new Error("No autorizado para editar el alias de este caso");
    }

    const updated = await tx.pACase.update({
      where: { id: caseId },
      data: { alias },
    });

    // The alias itself is not written to the audit log (privacy rule): only whether one is set.
    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "UPDATE_CASE_ALIAS",
      entityType: "PACase",
      entityId: caseId,
      previousValue: { hasAlias: Boolean(paCase.alias) },
      newValue: { hasAlias: Boolean(alias) },
      isDemo,
    });

    return updated;
  });
}

export async function transitionCaseStatus(
  caseId: string,
  toStatus: string,
  reason: string,
  actorId: string,
  isDemo: boolean,
  forceAdvance = false
) {
  // Etapa que se deja al avanzar (o al pasar a EGRESO), si corresponde. Se lee dentro de la
  // transacción pero el flush de documentos corre después de que commitea: es una llamada de
  // red que puede tardar hasta 60s, y mantenerla dentro del $transaction retendría el lock de
  // escritura de SQLite todo ese tiempo. Si el flush falla, los documentos quedan pendientes
  // para el próximo cierre de etapa o el botón de forzado — no hay nada que revertir, el cambio
  // de estado ya es válido por sí mismo.

  const updated = await prisma.$transaction(async (tx) => {
    const paCase = await tx.pACase.findUnique({
      where: { id: caseId },
      include: { per: true },
    });
    if (!paCase) throw new Error("Caso no encontrado");
    if (paCase.isDemo !== isDemo) throw new Error("El caso no pertenece al modo de trabajo actual");
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    // Cambiar la etapa o cerrar un caso (incluido el egreso forzado) es decisión de quien tiene rango:
    // coordinación de la región del caso o administración. Nunca el PER.
    if (!actor || !(actor.role === "ADMIN" || (actor.role === "COORDINATOR" && actor.regionId === paCase.regionId))) {
      throw new Error("No autorizado para operar casos de esta región");
    }
    // Un caso cerrado no vuelve a una etapa activa ni cambia de cierre: si la persona retoma, es un ingreso nuevo.
    if (isCaseClosed(paCase.status)) throw new Error(CLOSED_CASE_TRANSITION_MESSAGE);

    // Puertas de avance de etapa: exigen que todos los instrumentos del itinerario de la etapa
    // ACTUAL (la que se está por dejar) estén VALIDADA/NO_APLICA. Bloqueo blando: se puede
    // forzar con motivo obligatorio, queda auditado.
    // Suspender (congelar) es una pausa temporal de un caso activo; exige motivo.
    const ACTIVE = ["VINCULACION", "CONEXION", "FINALIZACION"];
    if (toStatus === "SUSPENDIDA") {
      if (!ACTIVE.includes(paCase.status)) throw new Error("Solo se puede suspender un caso activo.");
      if (!reason || !reason.trim()) throw new Error("Suspender el caso requiere un motivo.");
    }
    // Un caso suspendido solo se retoma en su misma etapa o se cierra por retiro/deserción.
    if (paCase.status === "SUSPENDIDA" && ![paCase.stage, "RETIRO_VOLUNTARIO", "DESERCION"].includes(toStatus)) {
      throw new Error("El caso está suspendido: retómalo antes de cambiar su etapa o egresarlo.");
    }
    // Retomar un caso suspendido en la misma etapa en que se congeló no es un avance: no pasa por la puerta.
    const resumingSameStage = paCase.status === "SUSPENDIDA" && toStatus === paCase.stage;
    if (!resumingSameStage && ["CONEXION", "FINALIZACION", "EGRESO"].includes(toStatus)) {
      const gate = await assertStageAdvanceAllowed(caseId, isDemo);
      if (!gate.satisfied) {
        if (!forceAdvance) {
          const missingTitles = gate.missing.map((s) => s.title).join("; ");
          throw new Error(
            `Bloqueo de avance de etapa: faltan instrumentos por validar (${missingTitles}). Puedes forzar el avance indicando un motivo.`
          );
        }
        if (REQUIRE_TEXT_FIELDS && (!reason || !reason.trim())) {
          throw new Error("Forzar el avance de etapa requiere un motivo.");
        }
        await recordAudit(tx, {
          userId: actorId,
          role: actor.role,
          action: "FORCE_STAGE_ADVANCE",
          entityType: "PACase",
          entityId: caseId,
          previousValue: paCase.stage,
          newValue: { toStatus, missing: gate.missing.map((s) => s.activityKey) },
          reason,
          isDemo,
        });
      }
    }

    // Retiro / Deserción: exigen el Formulario de Abandono (Persona Acompañada) validado —
    // reemplaza el hack anterior de pegar una URL de formulario dentro del campo "reason".
    if (["RETIRO_VOLUNTARIO", "DESERCION"].includes(toStatus)) {
      const withdrawalTask = await tx.task.findFirst({
        where: { paCaseId: caseId, instrument: { activityKey: "FORMULARIO_ABANDONO_PA" } },
        orderBy: { createdAt: "desc" },
      });
      if (!withdrawalTask || withdrawalTask.status !== "VALIDADA") {
        throw new Error(
          "Se requiere completar y validar el Formulario de Abandono — Persona Acompañada antes de confirmar el retiro."
        );
      }
    }

    // Manage stage transition logic
    let newStage = paCase.stage;
    if (toStatus === "VINCULACION") newStage = "VINCULACION";
    else if (toStatus === "CONEXION") newStage = "CONEXION";
    else if (toStatus === "FINALIZACION") newStage = "FINALIZACION";

    const startingOrChanging = ["VINCULACION", "CONEXION", "FINALIZACION"].includes(toStatus);

    if (paCase.status !== toStatus) {
      // Close current active stage history
      const activeHistory = await tx.caseStageHistory.findFirst({
        where: { paCaseId: caseId, exitedAt: null },
      });
      if (activeHistory) {
        await tx.caseStageHistory.update({
          where: { id: activeHistory.id },
          data: { exitedAt: new Date() },
        });
      }

      // Open new stage history if starting or changing
      if (startingOrChanging) {
        await tx.caseStageHistory.create({
          data: {
            paCaseId: caseId,
            stage: newStage,
            enteredAt: new Date(),
          },
        });
      }
    }

    const updated = await tx.pACase.update({
      where: { id: caseId },
      data: {
        status: toStatus,
        stage: newStage,
        stageEnteredAt: new Date(),
      },
    });

    if (startingOrChanging && newStage !== paCase.stage) {
      await ensureCurrentStageTasks(caseId, actorId, isDemo, tx);
    }

    await tx.caseStatusHistory.create({
      data: {
        paCaseId: caseId,
        fromStatus: paCase.status,
        toStatus,
        reason,
        byUserId: actorId,
      },
    });

    // Suspender: se cierran las alertas abiertas (mientras dure no se generan nuevas).
    if (toStatus === "SUSPENDIDA") {
      await tx.alert.updateMany({
        where: { paCaseId: caseId, status: { in: ["ABIERTA", "EN_REVISION"] } },
        data: { status: "CERRADA", resolvedByUserId: actorId, resolutionNote: "Caso suspendido" },
      });
    }
    // Retomar: los plazos de lo pendiente se corren lo que duró la suspensión (no vuelven atrasados de golpe).
    if (resumingSameStage) {
      const pausedMs = Date.now() - paCase.stageEnteredAt.getTime();
      const open = await tx.task.findMany({
        where: { paCaseId: caseId, status: { in: ["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"] }, dueDate: { not: null } },
      });
      for (const t of open) {
        const dueDate = new Date(t.dueDate!.getTime() + pausedMs);
        const backToPending = t.status === "ATRASADA" && dueDate.getTime() > Date.now();
        await tx.task.update({ where: { id: t.id }, data: { dueDate, ...(backToPending ? { status: "PENDIENTE" } : {}) } });
        if (backToPending) {
          await tx.taskEvent.create({
            data: { taskId: t.id, fromStatus: "ATRASADA", toStatus: "PENDIENTE", byUserId: actorId, note: "Plazo recalculado al retomar el caso" },
          });
        }
      }
    }

    // Cierre: lo que el PER tenía por hacer se cancela (queda registrado, no se borra) y se cierran
    // observaciones y alertas abiertas, para que no aparezcan atrasos ni alarmas de un caso terminado.
    if (isCaseClosed(toStatus)) {
      const closure = await closeOpenWorkForCase(tx, { caseId, toStatus, actorId });
      await recordAudit(tx, {
        userId: actorId,
        role: actor.role,
        action: "CLOSE_CASE_PENDING_WORK",
        entityType: "PACase",
        entityId: caseId,
        newValue: {
          toStatus,
          cancelledTasks: closure.cancelledTasks.length,
          cancelledTaskIds: closure.cancelledTasks,
          resolvedFeedback: closure.resolvedFeedback,
          closedAlerts: closure.closedAlerts,
        },
        isDemo,
      });
    }

    // Forced Withdrawal: release PER active cupo and notify coordinator with candidates list
    if (["RETIRO_VOLUNTARIO", "DESERCION"].includes(toStatus)) {
      // Solo el conteo: sourceCenter guarda el nombre o alias de la persona y no debe ir a auditoría.
      const availableCount = await tx.pACandidate.count({
        where: {
          regionId: paCase.regionId,
          status: "SELECCIONADA",
          convertedToCaseId: null,
          isDemo,
        },
      });
      const newValueMsg = `Retiro registrado. Cupo liberado. Personas seleccionadas esperando PER en la región: ${availableCount}`;
      
      await recordAudit(tx, {
        userId: actorId,
        role: actor.role,
        action: "CASE_WITHDRAWAL_NOTIFICATION",
        entityType: "PACase",
        entityId: caseId,
        newValue: newValueMsg,
        isDemo,
      });
    }

    await recordAudit(tx, {
      userId: actorId,
      role: actor.role,
      action: "TRANSITION_STATUS",
      entityType: "PACase",
      entityId: caseId,
      previousValue: paCase.status,
      newValue: toStatus,
      reason,
      isDemo,
    });

    // Create Notification triggers
    await createNotificationWithPush({
      userId: paCase.coordinatorId,
      title: `Caso ${paCase.code}: ${toStatus}`,
      message: `El caso ${paCase.code} pasó a ${toStatus}. Motivo: ${reason}`,
      link: `/coordinacion/casos?caseCode=${paCase.code}&highlightCaseId=${paCase.id}`,
      isDemo,
    }, tx);

    await createNotificationWithPush({
      userId: paCase.per.userId,
      title: `Caso ${paCase.code}: ${toStatus}`,
      message: `Tu caso asignado ${paCase.code} pasó a estado ${toStatus}.`,
      link: `/per/casos/${paCase.id}/etapa`,
      isDemo,
    }, tx);

    return updated;
  });

  return updated;
}

export async function createDirectContinuityCase(
  perId: string,
  matchRationale: string,
  regionId: string,
  gender: string,
  ageRange: string,
  educationLevel: string,
  employmentStatus: string,
  actorId: string,
  isDemo: boolean
) {
  const actor = await prisma.user.findUnique({ where: { id: actorId } });
  if (!actor || (actor.role !== "ADMIN" && actor.regionId !== regionId)) {
    throw new Error("No autorizado para operar casos de esta región");
  }

  const selectedPer = await prisma.pERProfile.findUnique({ where: { id: perId }, include: { user: true } });
  if (!selectedPer || selectedPer.regionId !== regionId || !selectedPer.user.active) {
    throw new Error("El PER seleccionado no está activo en la región actual");
  }
  const code = await generatePaCode(regionId, isDemo);

  const candidate = await prisma.pACandidate.create({
    data: {
      regionId,
      sourceCenter: "Caso Continuidad Directo",
      status: "SELECCIONADA",
      gender,
      ageRange,
      educationLevel,
      employmentStatus,
      notes: "Creado automáticamente para acompañamiento de continuidad",
      isDemo,
    },
  });

  return createCaseRecord({
    code,
    type: "CONTINUIDAD",
    regionId,
    perId,
    coordinatorId: actorId,
    candidateId: candidate.id,
    perUserId: selectedPer.userId,
    matchRationale,
    genderSelfId: gender,
    birthDate: null,
    ageRange,
    educationLevel,
    employmentStatus,
    actorId,
    isDemo,
    auditAction: "CREATE_CONTINUITY_CASE",
  });
}
