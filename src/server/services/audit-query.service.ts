import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface AuditFilterParams {
  isDemo: boolean;
  desde?: string;
  hasta?: string;
  rol?: string;
  usuario?: string;
  accion?: string;
  q?: string;
}

export function parseDateRange(desde?: string, hasta?: string) {
  const range: { gte?: Date; lte?: Date } = {};
  if (desde) {
    const d = new Date(`${desde}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) range.gte = d;
  }
  if (hasta) {
    const h = new Date(`${hasta}T23:59:59.999Z`);
    if (!Number.isNaN(h.getTime())) range.lte = h;
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

export function buildAuditLogWhere(filters: AuditFilterParams): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = { isDemo: filters.isDemo };

  const timestamp = parseDateRange(filters.desde, filters.hasta);
  if (timestamp) where.timestamp = timestamp;

  if (filters.rol) {
    where.role = filters.rol;
  }
  if (filters.accion) {
    where.action = { contains: filters.accion.trim() };
  }
  if (filters.usuario) {
    const u = filters.usuario.trim();
    where.OR = [
      { userId: { contains: u } },
      { user: { name: { contains: u } } },
      { user: { email: { contains: u } } },
    ];
  }
  if (filters.q) {
    const q = filters.q.trim();
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { entityType: { contains: q } },
          { entityId: { contains: q } },
          { newValue: { contains: q } },
          { reason: { contains: q } },
        ],
      },
    ];
  }

  return where;
}

export const AUDIT_PAGE_SIZE = 50;

export async function queryAuditMovements(filters: AuditFilterParams, page = 1) {
  const where = buildAuditLogWhere(filters);
  const safePage = Math.max(1, page);
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { name: true, email: true } } },
      orderBy: { timestamp: "desc" },
      skip: (safePage - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: safePage, totalPages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

export async function queryAuthAccessLogs(
  filters: { isDemo: boolean; desde?: string; hasta?: string; eventType?: string; q?: string },
  page = 1
) {
  const where: Prisma.AuthAccessLogWhereInput = { isDemo: filters.isDemo };
  const createdAt = parseDateRange(filters.desde, filters.hasta);
  if (createdAt) where.createdAt = createdAt;
  if (filters.eventType) where.eventType = filters.eventType;
  if (filters.q) {
    const q = filters.q.trim();
    where.OR = [
      { emailAttempted: { contains: q } },
      { userId: { contains: q } },
      { ip: { contains: q } },
      { user: { name: { contains: q } } },
    ];
  }

  const safePage = Math.max(1, page);
  const [total, items] = await Promise.all([
    prisma.authAccessLog.count({ where }),
    prisma.authAccessLog.findMany({
      where,
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: safePage, totalPages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

export async function queryEntityVersions(
  filters: { isDemo: boolean; desde?: string; hasta?: string; entityType?: string; q?: string },
  page = 1
) {
  const where: Prisma.EntityVersionHistoryWhereInput = { isDemo: filters.isDemo };
  const createdAt = parseDateRange(filters.desde, filters.hasta);
  if (createdAt) where.createdAt = createdAt;
  if (filters.entityType) where.entityType = filters.entityType;
  if (filters.q) {
    const q = filters.q.trim();
    where.OR = [
      { paCaseId: { contains: q } },
      { entityId: { contains: q } },
      { editedByUserId: { contains: q } },
    ];
  }

  const safePage = Math.max(1, page);
  const [total, items] = await Promise.all([
    prisma.entityVersionHistory.count({ where }),
    prisma.entityVersionHistory.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: safePage, totalPages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

export async function queryDeletedArchives(
  filters: { isDemo: boolean; desde?: string; hasta?: string; entityType?: string; q?: string },
  page = 1
) {
  const where: Prisma.DeletedRecordArchiveWhereInput = { isDemo: filters.isDemo };
  const deletedAt = parseDateRange(filters.desde, filters.hasta);
  if (deletedAt) where.deletedAt = deletedAt;
  if (filters.entityType) where.entityType = filters.entityType;
  if (filters.q) {
    const q = filters.q.trim();
    where.OR = [
      { entityCode: { contains: q } },
      { entityId: { contains: q } },
      { regionId: { contains: q } },
    ];
  }

  const safePage = Math.max(1, page);
  const [total, items] = await Promise.all([
    prisma.deletedRecordArchive.count({ where }),
    prisma.deletedRecordArchive.findMany({
      where,
      orderBy: { deletedAt: "desc" },
      skip: (safePage - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: safePage, totalPages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

export async function queryReadAccessLogs(
  filters: { isDemo: boolean; desde?: string; hasta?: string; resourceType?: string; q?: string },
  page = 1
) {
  const where: Prisma.ReadAccessLogWhereInput = { isDemo: filters.isDemo };
  const accessedAt = parseDateRange(filters.desde, filters.hasta);
  if (accessedAt) where.accessedAt = accessedAt;
  if (filters.resourceType) where.resourceType = filters.resourceType;
  if (filters.q) {
    const q = filters.q.trim();
    where.OR = [
      { userId: { contains: q } },
      { resourceId: { contains: q } },
      { regionId: { contains: q } },
    ];
  }

  const safePage = Math.max(1, page);
  const [total, items] = await Promise.all([
    prisma.readAccessLog.count({ where }),
    prisma.readAccessLog.findMany({
      where,
      orderBy: { accessedAt: "desc" },
      skip: (safePage - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: safePage, totalPages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}
