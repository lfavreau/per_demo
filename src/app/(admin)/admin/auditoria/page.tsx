import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AppShell from "@/components/shell/AppShell";
import { recordReadAccess } from "@/server/services/audit.service";
import {
  queryAuditMovements,
  queryAuthAccessLogs,
  queryDeletedArchives,
  queryEntityVersions,
  queryReadAccessLogs,
} from "@/server/services/audit-query.service";

export const dynamic = "force-dynamic";

type AuditTab = "movimientos" | "accesos" | "versiones" | "eliminados" | "lecturas";

interface SearchParams {
  tab?: string;
  page?: string;
  desde?: string;
  hasta?: string;
  rol?: string;
  usuario?: string;
  accion?: string;
  q?: string;
  eventType?: string;
  entityType?: string;
  resourceType?: string;
}

const TABS: { key: AuditTab; label: string; layer: string }[] = [
  { key: "movimientos", label: "Movimientos", layer: "Warm" },
  { key: "accesos", label: "Accesos", layer: "Cold" },
  { key: "versiones", label: "Versiones", layer: "Cold" },
  { key: "eliminados", label: "Eliminados", layer: "Cold" },
  { key: "lecturas", label: "Lecturas", layer: "Cold" },
];

function buildQueryString(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && String(v).trim() !== "") {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

function PaginationBar({
  tab,
  page,
  totalPages,
  total,
  params,
}: {
  tab: AuditTab;
  page: number;
  totalPages: number;
  total: number;
  params: SearchParams;
}) {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border text-xs text-slate-600">
      <span>
        Mostrando página <strong>{page}</strong> de <strong>{totalPages}</strong> ({total} registros)
      </span>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={`/admin/auditoria${buildQueryString({ ...params, tab, page: page - 1 })}`}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium"
          >
            ← Anterior
          </Link>
        ) : (
          <span className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-400">← Anterior</span>
        )}
        {page < totalPages ? (
          <Link
            href={`/admin/auditoria${buildQueryString({ ...params, tab, page: page + 1 })}`}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium"
          >
            Siguiente →
          </Link>
        ) : (
          <span className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-400">Siguiente →</span>
        )}
      </div>
    </div>
  );
}

export default async function AdminAuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    redirect("/login");
  }

  const sp = await searchParams;
  const isDemo = Boolean(user.isDemo);
  const rawTab = sp.tab as AuditTab | undefined;
  const activeTab: AuditTab = TABS.some((t) => t.key === rawTab) ? (rawTab as AuditTab) : "movimientos";
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);

  await recordReadAccess({
    userId: user.id,
    role: user.role,
    resourceType: "AUDIT_VIEW",
    resourceId: activeTab,
    isDemo,
  });

  const exportHref = `/api/admin/auditoria/export${buildQueryString({
    desde: sp.desde,
    hasta: sp.hasta,
    rol: sp.rol,
    usuario: sp.usuario,
    accion: sp.accion,
    q: sp.q,
  })}`;

  const movementsData =
    activeTab === "movimientos"
      ? await queryAuditMovements(
          {
            isDemo,
            desde: sp.desde,
            hasta: sp.hasta,
            rol: sp.rol,
            usuario: sp.usuario,
            accion: sp.accion,
            q: sp.q,
          },
          page
        )
      : null;

  const accessData =
    activeTab === "accesos"
      ? await queryAuthAccessLogs(
          {
            isDemo,
            desde: sp.desde,
            hasta: sp.hasta,
            eventType: sp.eventType,
            q: sp.q,
          },
          page
        )
      : null;

  const versionsData =
    activeTab === "versiones"
      ? await queryEntityVersions(
          {
            isDemo,
            desde: sp.desde,
            hasta: sp.hasta,
            entityType: sp.entityType,
            q: sp.q,
          },
          page
        )
      : null;

  const deletedData =
    activeTab === "eliminados"
      ? await queryDeletedArchives(
          {
            isDemo,
            desde: sp.desde,
            hasta: sp.hasta,
            entityType: sp.entityType,
            q: sp.q,
          },
          page
        )
      : null;

  const readsData =
    activeTab === "lecturas"
      ? await queryReadAccessLogs(
          {
            isDemo,
            desde: sp.desde,
            hasta: sp.hasta,
            resourceType: sp.resourceType,
            q: sp.q,
          },
          page
        )
      : null;

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-6 bg-white border border-slate-200 rounded-2xl shadow-sm gap-4">
          <div>
            <h3 className="font-extrabold text-base text-[#0f2d59]">Consola de Auditoría y Trazabilidad</h3>
            <p className="text-xs text-slate-500 mt-1">
              Bitácora operativa (Warm) y registros forenses separados por temperatura (Cold) para auditoría SENDA.
            </p>
          </div>
          {activeTab === "movimientos" && (
            <a
              href={exportHref}
              className="px-4 py-2 bg-[#0f2d59] hover:bg-[#1a4380] text-white text-xs font-semibold rounded-lg transition shadow-sm shrink-0"
            >
              Exportar CSV completo
            </a>
          )}
        </div>

        {/* Pestañas */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => {
            const active = t.key === activeTab;
            return (
              <Link
                key={t.key}
                href={`/admin/auditoria?tab=${t.key}`}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-2 ${
                  active
                    ? "bg-[#0f2d59] text-white border-[#0f2d59] shadow-sm"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {t.layer}
                </span>
              </Link>
            );
          })}
        </div>

        {/* Filtros */}
        <form
          method="get"
          action="/admin/auditoria"
          className="p-4 bg-white border border-slate-200 rounded-2xl shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs"
        >
          <input type="hidden" name="tab" value={activeTab} />
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Desde</label>
            <input
              type="date"
              name="desde"
              defaultValue={sp.desde || ""}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Hasta</label>
            <input
              type="date"
              name="hasta"
              defaultValue={sp.hasta || ""}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>

          {activeTab === "movimientos" && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Rol</label>
                <select name="rol" defaultValue={sp.rol || ""} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="">Todos</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="COORDINATOR">COORDINATOR</option>
                  <option value="PER">PER</option>
                  <option value="USER">USER</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Usuario</label>
                <input
                  type="text"
                  name="usuario"
                  placeholder="Nombre, email o ID"
                  defaultValue={sp.usuario || ""}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Acción</label>
                <input
                  type="text"
                  name="accion"
                  placeholder="Ej. TRANSITION_STATUS"
                  defaultValue={sp.accion || ""}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </>
          )}

          {activeTab === "accesos" && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Evento</label>
              <select
                name="eventType"
                defaultValue={sp.eventType || ""}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Todos</option>
                <option value="LOGIN_SUCCESS">LOGIN_SUCCESS</option>
                <option value="LOGIN_FAILED">LOGIN_FAILED</option>
                <option value="LOGOUT">LOGOUT</option>
              </select>
            </div>
          )}

          {(activeTab === "versiones" || activeTab === "eliminados") && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tipo Entidad</label>
              <input
                type="text"
                name="entityType"
                placeholder={activeTab === "versiones" ? "TASK_FORM / CANDIDATE_NOTES" : "PACandidate / User"}
                defaultValue={sp.entityType || ""}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {activeTab === "lecturas" && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Recurso</label>
              <select
                name="resourceType"
                defaultValue={sp.resourceType || ""}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Todos</option>
                <option value="CASE_DETAIL">CASE_DETAIL</option>
                <option value="CANDIDATES_VIEW">CANDIDATES_VIEW</option>
                <option value="REPORTS_VIEW">REPORTS_VIEW</option>
                <option value="AUDIT_VIEW">AUDIT_VIEW</option>
                <option value="EXPORT_CSV">EXPORT_CSV</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Buscar</label>
            <input
              type="text"
              name="q"
              placeholder="ID, código, detalle..."
              defaultValue={sp.q || ""}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="px-3.5 py-1.5 bg-[#0f2d59] text-white font-semibold rounded-lg hover:bg-[#1a4380] transition"
            >
              Filtrar
            </button>
            <Link
              href={`/admin/auditoria?tab=${activeTab}`}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50"
            >
              Limpiar
            </Link>
          </div>
        </form>

        {/* Contenido por pestaña */}
        <div className="p-6 bg-card border border-border rounded-2xl shadow-sm">
          {movementsData && (
            <>
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground font-semibold">
                      <th className="pb-3 pr-3">Fecha</th>
                      <th className="pb-3 pr-3">Usuario</th>
                      <th className="pb-3 pr-3">Rol</th>
                      <th className="pb-3 pr-3">Acción</th>
                      <th className="pb-3 pr-3">Entidad</th>
                      <th className="pb-3 pr-3">Detalle</th>
                      <th className="pb-3">IP / Dispositivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movementsData.items.map((log) => (
                      <tr key={log.id} className="border-b border-border/50 hover:bg-secondary/10 transition">
                        <td className="py-3 pr-3 text-slate-500 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString("es-CL")}
                        </td>
                        <td className="py-3 pr-3 max-w-[180px]">
                          <div className="font-semibold text-blue-700 truncate" title={log.user?.email ?? log.userId}>
                            {log.user?.name ?? log.userId}
                          </div>
                          {log.user?.email && (
                            <div className="text-[10px] text-slate-400 truncate">{log.user.email}</div>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold text-[10px]">
                            {log.role}
                          </span>
                        </td>
                        <td className="py-3 pr-3 font-semibold text-slate-800">{log.action}</td>
                        <td className="py-3 pr-3 text-slate-500">
                          {log.entityType} <span className="text-[10px]">({log.entityId})</span>
                        </td>
                        <td
                          className="py-3 pr-3 text-slate-600 truncate max-w-xs"
                          title={[
                            log.previousValue && `Antes: ${log.previousValue}`,
                            log.newValue && `Después: ${log.newValue}`,
                            log.reason && `Motivo: ${log.reason}`,
                          ]
                            .filter(Boolean)
                            .join(" | ")}
                        >
                          {log.newValue || log.previousValue || "Sin detalles adicionales"}
                          {log.reason && <span className="block text-[10px] text-slate-400">Motivo: {log.reason}</span>}
                        </td>
                        <td className="py-3 text-slate-500 whitespace-nowrap" title={log.userAgent ?? ""}>
                          <div className="font-mono text-[11px]">{log.ip || "—"}</div>
                          <div className="text-[10px] text-slate-400">{log.deviceSummary || "—"}</div>
                        </td>
                      </tr>
                    ))}
                    {movementsData.items.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          No hay movimientos que coincidan con los filtros.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                tab={activeTab}
                page={movementsData.page}
                totalPages={movementsData.totalPages}
                total={movementsData.total}
                params={sp}
              />
            </>
          )}

          {accessData && (
            <>
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground font-semibold">
                      <th className="pb-3 pr-3">Fecha</th>
                      <th className="pb-3 pr-3">Evento</th>
                      <th className="pb-3 pr-3">Usuario / Email ingresado</th>
                      <th className="pb-3 pr-3">Rol</th>
                      <th className="pb-3 pr-3">Motivo fallo</th>
                      <th className="pb-3">IP / Dispositivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accessData.items.map((ev) => (
                      <tr key={ev.id} className="border-b border-border/50">
                        <td className="py-3 pr-3 text-slate-500 whitespace-nowrap">
                          {new Date(ev.createdAt).toLocaleString("es-CL")}
                        </td>
                        <td className="py-3 pr-3 font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              ev.eventType === "LOGIN_FAILED"
                                ? "bg-red-100 text-red-700"
                                : ev.eventType === "LOGIN_SUCCESS"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {ev.eventType}
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-800">{ev.user?.name || ev.emailAttempted || "—"}</div>
                          {ev.emailAttempted && <div className="text-[10px] text-slate-400">{ev.emailAttempted}</div>}
                        </td>
                        <td className="py-3 pr-3">{ev.role || "—"}</td>
                        <td className="py-3 pr-3 text-red-600">{ev.failureReason || "—"}</td>
                        <td className="py-3 text-slate-500" title={ev.userAgent ?? ""}>
                          <div className="font-mono text-[11px]">{ev.ip || "—"}</div>
                          <div className="text-[10px] text-slate-400">{ev.deviceSummary || "—"}</div>
                        </td>
                      </tr>
                    ))}
                    {accessData.items.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          No hay registros de acceso.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                tab={activeTab}
                page={accessData.page}
                totalPages={accessData.totalPages}
                total={accessData.total}
                params={sp}
              />
            </>
          )}

          {versionsData && (
            <>
              <div className="overflow-x-auto text-xs space-y-3">
                {versionsData.items.map((v) => (
                  <div key={v.id} className="p-4 border border-slate-200 rounded-xl bg-slate-50/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0f2d59]">{v.entityType}</span>{" "}
                        <span className="text-slate-500">({v.entityId})</span> · Versión #{v.versionNumber}
                        {v.paCaseId && <span className="ml-2 text-slate-500">Caso: {v.paCaseId}</span>}
                      </div>
                      <div className="text-slate-500">
                        {new Date(v.createdAt).toLocaleString("es-CL")} · {v.editedByRole} ({v.editedByUserId}) · {v.ip || "—"}
                      </div>
                    </div>
                    {v.changedFieldsJson && (
                      <div className="mt-1 text-[11px] text-slate-600">Campos modificados: {v.changedFieldsJson}</div>
                    )}
                    <details className="mt-2">
                      <summary className="cursor-pointer text-blue-700 font-semibold">Ver contenido anterior vs. nuevo</summary>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                        <pre className="p-2.5 bg-white border border-slate-200 rounded-lg overflow-x-auto text-[11px] max-h-60">
                          {v.previousContentJson}
                        </pre>
                        <pre className="p-2.5 bg-white border border-slate-200 rounded-lg overflow-x-auto text-[11px] max-h-60">
                          {v.newContentJson}
                        </pre>
                      </div>
                    </details>
                  </div>
                ))}
                {versionsData.items.length === 0 && (
                  <div className="py-6 text-center text-slate-400">No hay versiones registradas.</div>
                )}
              </div>
              <PaginationBar
                tab={activeTab}
                page={versionsData.page}
                totalPages={versionsData.totalPages}
                total={versionsData.total}
                params={sp}
              />
            </>
          )}

          {deletedData && (
            <>
              <div className="overflow-x-auto text-xs space-y-3">
                {deletedData.items.map((d) => (
                  <div key={d.id} className="p-4 border border-slate-200 rounded-xl bg-slate-50/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-red-700">{d.entityType}</span>{" "}
                        <span className="text-slate-600">{d.entityCode || d.entityId}</span>
                        {d.regionId && <span className="ml-2 text-slate-500">Región: {d.regionId}</span>}
                      </div>
                      <div className="text-slate-500">
                        {new Date(d.deletedAt).toLocaleString("es-CL")} · {d.deletedByRole} ({d.deletedByUserId}) · {d.ip || "—"}
                      </div>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">Conteos archivados: {d.relatedCountsJson}</div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-blue-700 font-semibold">Ver snapshot forense completo</summary>
                      <pre className="mt-2 p-2.5 bg-white border border-slate-200 rounded-lg overflow-x-auto text-[11px] max-h-72">
                        {d.snapshotJson}
                      </pre>
                    </details>
                  </div>
                ))}
                {deletedData.items.length === 0 && (
                  <div className="py-6 text-center text-slate-400">No hay registros eliminados archivados.</div>
                )}
              </div>
              <PaginationBar
                tab={activeTab}
                page={deletedData.page}
                totalPages={deletedData.totalPages}
                total={deletedData.total}
                params={sp}
              />
            </>
          )}

          {readsData && (
            <>
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground font-semibold">
                      <th className="pb-3 pr-3">Fecha</th>
                      <th className="pb-3 pr-3">Usuario ID</th>
                      <th className="pb-3 pr-3">Rol</th>
                      <th className="pb-3 pr-3">Recurso</th>
                      <th className="pb-3 pr-3">Recurso ID</th>
                      <th className="pb-3 pr-3">Región</th>
                      <th className="pb-3">IP / Dispositivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readsData.items.map((r) => (
                      <tr key={r.id} className="border-b border-border/50">
                        <td className="py-3 pr-3 text-slate-500 whitespace-nowrap">
                          {new Date(r.accessedAt).toLocaleString("es-CL")}
                        </td>
                        <td className="py-3 pr-3 font-mono text-[11px]">{r.userId}</td>
                        <td className="py-3 pr-3">{r.role}</td>
                        <td className="py-3 pr-3 font-semibold">{r.resourceType}</td>
                        <td className="py-3 pr-3 text-slate-600">{r.resourceId || "—"}</td>
                        <td className="py-3 pr-3 text-slate-500">{r.regionId || "—"}</td>
                        <td className="py-3 text-slate-500">
                          <div className="font-mono text-[11px]">{r.ip || "—"}</div>
                          <div className="text-[10px] text-slate-400">{r.deviceSummary || "—"}</div>
                        </td>
                      </tr>
                    ))}
                    {readsData.items.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          No hay lecturas registradas.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                tab={activeTab}
                page={readsData.page}
                totalPages={readsData.totalPages}
                total={readsData.total}
                params={sp}
              />
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
