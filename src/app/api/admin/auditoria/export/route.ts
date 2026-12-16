import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildAuditLogWhere } from "@/server/services/audit-query.service";
import { recordReadAccess } from "@/server/services/audit.service";

function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const isDemo = Boolean(user.isDemo);
  const filters = {
    isDemo,
    desde: sp.get("desde") ?? undefined,
    hasta: sp.get("hasta") ?? undefined,
    rol: sp.get("rol") ?? undefined,
    usuario: sp.get("usuario") ?? undefined,
    accion: sp.get("accion") ?? undefined,
    q: sp.get("q") ?? undefined,
  };

  const where = buildAuditLogWhere(filters);
  const logs = await prisma.auditLog.findMany({
    where,
    include: { user: { select: { name: true, email: true } } },
    orderBy: { timestamp: "desc" },
  });

  await recordReadAccess({
    userId: user.id,
    role: user.role,
    resourceType: "EXPORT_CSV",
    resourceId: `AUDIT_${logs.length}_ROWS`,
    isDemo,
  });

  const headers = [
    "ID",
    "Fecha",
    "Usuario",
    "Email",
    "Rol",
    "Acción",
    "Entidad",
    "Entidad ID",
    "Valor Anterior",
    "Valor Nuevo",
    "Motivo",
    "IP",
    "Dispositivo",
  ];

  const rows = logs.map((log) =>
    [
      escapeCsvCell(log.id),
      escapeCsvCell(new Date(log.timestamp).toISOString()),
      escapeCsvCell(log.user?.name ?? log.userId),
      escapeCsvCell(log.user?.email ?? ""),
      escapeCsvCell(log.role),
      escapeCsvCell(log.action),
      escapeCsvCell(log.entityType),
      escapeCsvCell(log.entityId),
      escapeCsvCell(log.previousValue),
      escapeCsvCell(log.newValue),
      escapeCsvCell(log.reason),
      escapeCsvCell(log.ip),
      escapeCsvCell(log.deviceSummary),
    ].join(",")
  );

  const csv = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="auditoria-per-${isDemo ? "demo" : "real"}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
