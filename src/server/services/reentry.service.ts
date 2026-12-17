import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CLOSED_CASE_STATUSES, isCaseClosed } from "@/lib/case-status";

/**
 * Reingreso: una persona que retoma el acompañamiento se registra como ingreso nuevo (caso NUEVO del ciclo
 * actual, sin alterar los indicadores de continuidad SENDA) y, opcionalmente, se vincula a su acompañamiento
 * anterior: un caso cerrado de la app o una referencia a un caso fuera de la app o anterior a ella.
 * Así se arma la cadena de acompañamientos de la misma persona.
 */

export const PREVIOUS_CASE_REF_MAX_LENGTH = 120;

// Un RUN chileno (12.345.678-9 o 12345678-9) no debe quedar en la referencia externa.
const RUN_PATTERN = /\b\d{1,2}\.?\d{3}\.?\d{3}\s*-\s*[\dkK]\b/;

type Db = Prisma.TransactionClient | typeof prisma;

export interface ReentryInput {
  previousCaseId?: string | null;
  previousCaseRef?: string | null;
}

export interface ReentryLink {
  previousCaseId: string | null;
  previousCaseRef: string | null;
  /** Código del caso anterior de la app, para la auditoría (nunca la referencia externa). */
  previousCaseCode: string | null;
}

/**
 * Valida y normaliza el vínculo de reingreso de una persona. Ambos campos vacíos = sin vínculo.
 * El caso anterior debe estar cerrado, ser del mismo modo, de la región de la persona (salvo administración)
 * y no estar ya vinculado a otra persona ni formar un ciclo.
 */
export async function resolveReentryLink(
  db: Db,
  {
    input,
    candidateId,
    regionId,
    actorRole,
    isDemo,
  }: { input: ReentryInput; candidateId: string | null; regionId: string; actorRole: string; isDemo: boolean }
): Promise<ReentryLink> {
  const previousCaseId = (input.previousCaseId || "").trim() || null;
  const previousCaseRef = (input.previousCaseRef || "").trim().slice(0, PREVIOUS_CASE_REF_MAX_LENGTH) || null;

  if (previousCaseId && previousCaseRef) {
    throw new Error("Para el reingreso elige un caso de la app o escribe una referencia externa, no ambos.");
  }
  if (previousCaseRef) {
    if (RUN_PATTERN.test(previousCaseRef)) {
      throw new Error("La referencia del caso anterior no puede incluir un RUN. Usa un código o el año y el programa.");
    }
    return { previousCaseId: null, previousCaseRef, previousCaseCode: null };
  }
  if (!previousCaseId) return { previousCaseId: null, previousCaseRef: null, previousCaseCode: null };

  const previous = await db.pACase.findUnique({ where: { id: previousCaseId } });
  if (!previous || previous.isDemo !== isDemo) throw new Error("El caso anterior no existe en el modo de trabajo actual.");
  if (actorRole !== "ADMIN" && previous.regionId !== regionId) {
    throw new Error("El caso anterior debe ser de la misma región.");
  }
  if (!isCaseClosed(previous.status)) {
    throw new Error(`El caso ${previous.code} sigue activo: solo se vincula un caso cerrado (egreso, retiro o deserción).`);
  }

  const alreadyLinked = await db.pACandidate.findFirst({
    where: { previousCaseId, isDemo, ...(candidateId ? { id: { not: candidateId } } : {}) },
  });
  if (alreadyLinked) throw new Error(`El caso ${previous.code} ya tiene un reingreso registrado.`);

  if (candidateId) {
    // Evita ciclos: el caso anterior no puede ser (ni descender de) un caso de esta misma persona.
    const ownCases = new Set(
      (await db.pACase.findMany({ where: { candidateId }, select: { id: true } })).map((c) => c.id)
    );
    let cursor: string | null = previous.id;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (ownCases.has(cursor)) throw new Error("El caso anterior no puede ser un caso de esta misma persona.");
      const prevCase: { candidateId: string | null } | null = await db.pACase.findUnique({
        where: { id: cursor },
        select: { candidateId: true },
      });
      const prevCandidate: { previousCaseId: string | null } | null = prevCase?.candidateId
        ? await db.pACandidate.findUnique({ where: { id: prevCase.candidateId }, select: { previousCaseId: true } })
        : null;
      cursor = prevCandidate?.previousCaseId ?? null;
    }
  }

  return { previousCaseId: previous.id, previousCaseRef: null, previousCaseCode: previous.code };
}

/** Casos cerrados que se pueden elegir como caso anterior (sin reingreso ya registrado). */
export async function listReentryOptions(regionId: string, isDemo: boolean, exceptCandidateId?: string) {
  const linked = await prisma.pACandidate.findMany({
    where: { isDemo, previousCaseId: { not: null }, ...(exceptCandidateId ? { id: { not: exceptCandidateId } } : {}) },
    select: { previousCaseId: true },
  });
  const linkedIds = linked.map((l) => l.previousCaseId as string);
  return prisma.pACase.findMany({
    where: { regionId, isDemo, status: { in: [...CLOSED_CASE_STATUSES] }, id: { notIn: linkedIds } },
    select: { id: true, code: true, status: true, alias: true },
    orderBy: { code: "asc" },
  });
}

export type LineageEntry =
  | { kind: "EXTERNO"; ref: string }
  | { kind: "CASO"; id: string; code: string; status: string; current: boolean };

/**
 * Cadena de acompañamientos de la persona de un caso, del más antiguo al más reciente:
 * referencia externa (si la hay) → casos anteriores → este caso → reingresos posteriores.
 * Devuelve solo este caso si no hay vínculos.
 */
export async function getCaseLineage(paCaseId: string, isDemo: boolean): Promise<LineageEntry[]> {
  const caseInfo = (id: string) =>
    prisma.pACase.findUnique({ where: { id }, select: { id: true, code: true, status: true, candidateId: true, isDemo: true } });

  const current = await caseInfo(paCaseId);
  if (!current || current.isDemo !== isDemo) return [];

  const before: LineageEntry[] = [];
  let externalRef: string | null = null;
  const seen = new Set([current.id]);
  let cursor = current;
  for (let depth = 0; depth < 50; depth++) {
    const cand = cursor.candidateId
      ? await prisma.pACandidate.findUnique({ where: { id: cursor.candidateId }, select: { previousCaseId: true, previousCaseRef: true } })
      : null;
    if (!cand) break;
    if (cand.previousCaseRef) externalRef = cand.previousCaseRef;
    if (!cand.previousCaseId || seen.has(cand.previousCaseId)) break;
    const prev = await caseInfo(cand.previousCaseId);
    if (!prev) break;
    seen.add(prev.id);
    before.unshift({ kind: "CASO", id: prev.id, code: prev.code, status: prev.status, current: false });
    cursor = prev;
  }

  const after: LineageEntry[] = [];
  cursor = current;
  for (let depth = 0; depth < 50; depth++) {
    const nextCandidate = await prisma.pACandidate.findFirst({ where: { previousCaseId: cursor.id, isDemo }, select: { id: true } });
    if (!nextCandidate) break;
    const next = await prisma.pACase.findFirst({
      where: { candidateId: nextCandidate.id, isDemo },
      orderBy: { createdAt: "desc" },
      select: { id: true, code: true, status: true, candidateId: true, isDemo: true },
    });
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    after.push({ kind: "CASO", id: next.id, code: next.code, status: next.status, current: false });
    cursor = next;
  }

  return [
    ...(externalRef ? [{ kind: "EXTERNO", ref: externalRef } as LineageEntry] : []),
    ...before,
    { kind: "CASO", id: current.id, code: current.code, status: current.status, current: true },
    ...after,
  ];
}
