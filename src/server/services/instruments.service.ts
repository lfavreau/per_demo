import { prisma } from "@/lib/db";
import { recordAudit } from "./audit.service";

export async function updateInstrumentPlacement({
  instrumentId,
  stageId,
  order,
  actorId,
  isDemo,
}: {
  instrumentId: string;
  stageId: string | null;
  order: number;
  actorId: string;
  isDemo: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const instrument = await tx.instrument.findUnique({ where: { id: instrumentId } });
    if (!instrument) throw new Error("Instrumento no encontrado");

    const updated = await tx.instrument.update({
      where: { id: instrumentId },
      data: { stageId, order },
    });

    await recordAudit(tx, {
      userId: actorId,
      role: "ADMIN",
      action: "UPDATE_INSTRUMENT_PLACEMENT",
      entityType: "Instrument",
      entityId: instrumentId,
      previousValue: { stageId: instrument.stageId, order: instrument.order },
      newValue: { stageId, order },
      isDemo,
    });

    return updated;
  });
}
