import { resolveCaseAlertsAction } from "@/app/actions/coordinator";
import CaseName from "@/components/cases/CaseName";
import { mapAlertTypeToLabel } from "@/lib/nomenclatures";
import { REQUIRE_TEXT_FIELDS } from "@/lib/program-config";
import type { AlertGroup } from "@/server/services/alerts.service";

const SEVERITY_TONE: Record<string, string> = {
  CRITICA: "bg-red-100 text-red-800 border-red-200",
  ALTA: "bg-amber-100 text-amber-800 border-amber-200",
  MEDIA: "bg-yellow-50 text-yellow-800 border-yellow-200",
  INFO: "bg-slate-100 text-slate-600 border-slate-200",
};
const SEVERITY_LABEL: Record<string, string> = { CRITICA: "Crítica", ALTA: "Alta", MEDIA: "Media", INFO: "Info" };

/**
 * Panel de alertas de coordinación, compacto: un desplegable con un renglón por caso; al hacer clic en un caso se
 * despliegan sus alertas (qué pasa y desde cuándo) y una sola nota de seguimiento las cierra todas.
 */
export default function AlertGroupsPanel({
  groups,
  formAction,
  sandbox = false,
}: {
  groups: AlertGroup[];
  /** Reemplaza la acción real del formulario (la guía interactiva pasa una simulada). */
  formAction?: (formData: FormData) => void | Promise<void>;
  /** Modo práctica: oculta el enlace que sale hacia la pantalla real del caso. */
  sandbox?: boolean;
}) {
  const total = groups.reduce((n, g) => n + g.alerts.length, 0);

  if (groups.length === 0) {
    return (
      <div className="p-6 bg-card border border-border rounded-2xl shadow-sm">
        <h3 className="font-bold text-sm text-slate-800">Casos que Requieren Apoyo Metodológico</h3>
        <p className="text-xs text-slate-500 py-3 text-center">✔️ Todos los acompañamientos al día.</p>
      </div>
    );
  }

  return (
    <details className="group/panel bg-card border border-border rounded-2xl shadow-sm">
      <summary className="p-5 cursor-pointer list-none flex items-center justify-between gap-3 select-none">
        <div>
          <h3 className="font-bold text-sm text-slate-800">Casos que Requieren Apoyo Metodológico</h3>
          <p className="text-xs text-slate-500 mt-1">
            {groups.length} {groups.length === 1 ? "caso" : "casos"} con {total} {total === 1 ? "alerta abierta" : "alertas abiertas"}. Toca para ver el detalle.
          </p>
        </div>
        <span aria-hidden className="text-slate-400 text-lg transition group-open/panel:rotate-180">▾</span>
      </summary>

      <ul className="px-5 pb-5 space-y-2">
        {groups.map((g) => (
          <li key={g.caseId ?? g.alerts[0].id}>
            <details className="group/case border border-slate-200 rounded-xl bg-slate-50">
              <summary className="p-3 cursor-pointer list-none flex items-center justify-between gap-2 text-xs select-none">
                <span className="min-w-0">
                  <span className="font-bold text-slate-900">
                    {g.caseCode ? <CaseName code={g.caseCode} alias={g.alias} /> : mapAlertTypeToLabel(g.alerts[0].type)}
                  </span>
                  {g.perName && <span className="block text-[10px] text-slate-500 truncate">PER: {g.perName}</span>}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${SEVERITY_TONE[g.worstSeverity] ?? SEVERITY_TONE.INFO}`}>
                    {g.alerts.length} {g.alerts.length === 1 ? "alerta" : "alertas"} · {SEVERITY_LABEL[g.worstSeverity] ?? g.worstSeverity}
                  </span>
                  <span aria-hidden className="text-slate-400 transition group-open/case:rotate-180">▾</span>
                </span>
              </summary>

              <div className="px-3 pb-3 space-y-3 text-xs">
                <ul className="space-y-1.5">
                  {g.alerts.map((a) => (
                    <li key={a.id} className="p-2 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-slate-800">{mapAlertTypeToLabel(a.type)}</span>
                      <span className="block text-slate-600">{a.detail}</span>
                    </li>
                  ))}
                </ul>
                <form action={formAction ?? resolveCaseAlertsAction} className="space-y-2">
                  {g.caseId ? (
                    <input type="hidden" name="caseId" value={g.caseId} />
                  ) : (
                    <input type="hidden" name="alertId" value={g.alerts[0].id} />
                  )}
                  <textarea
                    name="note"
                    aria-label="Nota de seguimiento"
                    placeholder="Nota de seguimiento (qué se hizo o se acordó con el PER)…"
                    required={REQUIRE_TEXT_FIELDS}
                    rows={2}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-[11px] outline-none focus:border-blue-500 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    {g.caseCode && !sandbox ? (
                      <a href={`/coordinacion/casos?caseCode=${g.caseCode}`} className="text-blue-700 font-bold hover:underline">
                        Ver caso →
                      </a>
                    ) : (
                      <span />
                    )}
                    <button type="submit" className="py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer">
                      {g.alerts.length > 1 ? `Guardar nota y cerrar las ${g.alerts.length} alertas` : "Guardar nota y cerrar la alerta"}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400">Si el problema sigue, la alerta vuelve en 7 días.</p>
                </form>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
