import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getRequestMetadata, type RequestMetadata } from "@/lib/request-context";

export type AuditDbClient = typeof prisma | Prisma.TransactionClient;

const FORBIDDEN_KEYS = new Set([
  "password",
  "pass",
  "token",
  "secret",
  "authToken",
  "sessionSecret",
  "keys",
]);

const MAX_AUDIT_JSON_LENGTH = 4000;
const READ_DEDUP_WINDOW_MS = 15 * 60 * 1000;

function stripForbiddenKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripForbiddenKeys);
  }
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      clean[k] = stripForbiddenKeys(v);
    }
    return clean;
  }
  return value;
}

export function serializeAuditPayload(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  let str: string;
  if (typeof value === "string") {
    str = value;
  } else {
    str = JSON.stringify(stripForbiddenKeys(value));
  }
  if (str.length <= MAX_AUDIT_JSON_LENGTH) return str;
  return `${str.slice(0, MAX_AUDIT_JSON_LENGTH - 15)}...[truncated]`;
}

export interface RecordAuditInput {
  userId: string;
  role: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  isDemo: boolean;
  metadata?: RequestMetadata;
}

export async function recordAudit(db: AuditDbClient, input: RecordAuditInput) {
  const meta = input.metadata ?? (await getRequestMetadata());
  return db.auditLog.create({
    data: {
      userId: input.userId,
      role: input.role,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      previousValue: serializeAuditPayload(input.previousValue),
      newValue: serializeAuditPayload(input.newValue),
      reason: input.reason ?? null,
      ip: meta.ip,
      userAgent: meta.userAgent,
      deviceSummary: meta.deviceSummary,
      isDemo: input.isDemo,
    },
  });
}

export interface RecordAuthEventInput {
  eventType: "LOGIN_SUCCESS" | "LOGIN_FAILED" | "LOGOUT";
  userId?: string | null;
  emailAttempted?: string | null;
  role?: string | null;
  failureReason?: string | null;
  isDemo: boolean;
  metadata?: RequestMetadata;
}

export async function recordAuthEvent(input: RecordAuthEventInput) {
  try {
    const meta = input.metadata ?? (await getRequestMetadata());
    return await prisma.authAccessLog.create({
      data: {
        eventType: input.eventType,
        userId: input.userId ?? null,
        emailAttempted: input.emailAttempted ? input.emailAttempted.slice(0, 200) : null,
        role: input.role ?? null,
        failureReason: input.failureReason ?? null,
        ip: meta.ip,
        userAgent: meta.userAgent,
        deviceSummary: meta.deviceSummary,
        isDemo: input.isDemo,
      },
    });
  } catch (err) {
    console.error("[audit.service] Error registrando AuthAccessLog:", err);
    return null;
  }
}

export interface RecordReadAccessInput {
  userId: string;
  role: string;
  resourceType: "CASE_DETAIL" | "CANDIDATES_VIEW" | "REPORTS_VIEW" | "AUDIT_VIEW" | "EXPORT_CSV";
  resourceId?: string | null;
  regionId?: string | null;
  isDemo: boolean;
  metadata?: RequestMetadata;
}

export async function recordReadAccess(input: RecordReadAccessInput) {
  try {
    const resourceId = input.resourceId ?? null;
    if (input.resourceType !== "EXPORT_CSV") {
      const cutoff = new Date(Date.now() - READ_DEDUP_WINDOW_MS);
      const recent = await prisma.readAccessLog.findFirst({
        where: {
          userId: input.userId,
          resourceType: input.resourceType,
          resourceId,
          isDemo: input.isDemo,
          accessedAt: { gte: cutoff },
        },
        select: { id: true },
      });
      if (recent) return null;
    }

    const meta = input.metadata ?? (await getRequestMetadata());
    return await prisma.readAccessLog.create({
      data: {
        userId: input.userId,
        role: input.role,
        resourceType: input.resourceType,
        resourceId,
        regionId: input.regionId ?? null,
        ip: meta.ip,
        deviceSummary: meta.deviceSummary,
        isDemo: input.isDemo,
      },
    });
  } catch (err) {
    console.error("[audit.service] Error registrando ReadAccessLog:", err);
    return null;
  }
}

export interface RecordEntityVersionInput {
  entityType: "TASK_FORM" | "SESSION_LOG" | "CANDIDATE_NOTES" | "CASE_NOTES";
  entityId: string;
  paCaseId?: string | null;
  previousContent: unknown;
  newContent: unknown;
  editedByUserId: string;
  editedByRole: string;
  reason?: string | null;
  isDemo: boolean;
  metadata?: RequestMetadata;
}

function computeChangedFields(prev: unknown, next: unknown): string[] | null {
  if (
    prev &&
    next &&
    typeof prev === "object" &&
    typeof next === "object" &&
    !Array.isArray(prev) &&
    !Array.isArray(next)
  ) {
    const p = prev as Record<string, unknown>;
    const n = next as Record<string, unknown>;
    const keys = new Set([...Object.keys(p), ...Object.keys(n)]);
    const changed: string[] = [];
    for (const k of keys) {
      if (JSON.stringify(p[k]) !== JSON.stringify(n[k])) {
        changed.push(k);
      }
    }
    return changed;
  }
  return null;
}

export async function recordEntityVersion(db: AuditDbClient, input: RecordEntityVersionInput) {
  const prevStr =
    typeof input.previousContent === "string"
      ? input.previousContent
      : JSON.stringify(stripForbiddenKeys(input.previousContent));
  const nextStr =
    typeof input.newContent === "string"
      ? input.newContent
      : JSON.stringify(stripForbiddenKeys(input.newContent));

  if (prevStr === nextStr) return null;

  const lastVersion = await db.entityVersionHistory.findFirst({
    where: { entityType: input.entityType, entityId: input.entityId },
    orderBy: { versionNumber: "desc" },
    select: { versionNumber: true },
  });

  const versionNumber = (lastVersion?.versionNumber ?? 0) + 1;
  const changedFields = computeChangedFields(input.previousContent, input.newContent);
  const meta = input.metadata ?? (await getRequestMetadata());

  return db.entityVersionHistory.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      paCaseId: input.paCaseId ?? null,
      versionNumber,
      previousContentJson: prevStr,
      newContentJson: nextStr,
      changedFieldsJson: changedFields ? JSON.stringify(changedFields) : null,
      editedByUserId: input.editedByUserId,
      editedByRole: input.editedByRole,
      reason: input.reason ?? null,
      ip: meta.ip,
      deviceSummary: meta.deviceSummary,
      isDemo: input.isDemo,
    },
  });
}

export interface ArchiveDeletedRecordInput {
  entityType: "PACandidate" | "PACase" | "User";
  entityId: string;
  entityCode?: string | null;
  regionId?: string | null;
  deletedByUserId: string;
  deletedByRole: string;
  reason?: string | null;
  relatedCounts: Record<string, number>;
  snapshot: unknown;
  isDemo: boolean;
  metadata?: RequestMetadata;
}

export async function archiveDeletedRecord(db: AuditDbClient, input: ArchiveDeletedRecordInput) {
  const meta = input.metadata ?? (await getRequestMetadata());
  return db.deletedRecordArchive.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      entityCode: input.entityCode ?? null,
      regionId: input.regionId ?? null,
      deletedByUserId: input.deletedByUserId,
      deletedByRole: input.deletedByRole,
      reason: input.reason ?? null,
      relatedCountsJson: JSON.stringify(input.relatedCounts),
      snapshotJson: JSON.stringify(stripForbiddenKeys(input.snapshot)),
      ip: meta.ip,
      deviceSummary: meta.deviceSummary,
      isDemo: input.isDemo,
    },
  });
}
