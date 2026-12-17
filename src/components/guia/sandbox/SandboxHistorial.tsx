"use client";

// Réplica de solo lectura de components/shared/ActivityHistoryViewer.tsx (el real puede editar y escribir);
// mantener sincronizada. Muestra «Cancelada al cerrar» y «Quedó pendiente al cerrar».
import { useState } from "react";
import { CLOSURE_TASK_NOTE_PREFIX } from "@/lib/case-status";
import { STATUS_LABEL } from "@/components/shared/ActivityModal";
import { getStepByActivityKey } from "@/lib/instrument-itinerary";
import { formatStageHeading } from "@/lib/nomenclatures";
import { formatoDia } from "@/lib/guia/simulador";
import { useSandbox } from "../SandboxProvider";
import Marco from "./Marco";

export default function SandboxHistorial() {
  const { estado, senal } = useSandbox();
  const [abierta, setAbierta] = useState<string | null>(null);
  const items = estado.caso.actividades.map((a) => {
    const motivo = a.status === "CANCELADA" ? a.eventos.at(-1)?.nota?.replace(CLOSURE_TASK_NOTE_PREFIX, "") : undefined;
    return { ...a, titulo: getStepByActivityKey(a.activityKey)?.title ?? a.activityKey, motivo: motivo ?? null };
  });
  const pendientes = items.filter((i) => i.motivo);
  const act = items.find((i) => i.activityKey === abierta);

  return (
    <Marco mostrarFecha={false}>
      <div className="p-5 bg-card border border-border rounded-2xl space-y-3 text-xs">
        <h3 className="font-bold text-sm text-slate-800">📚 Historial del proceso</h3>
        <ul className="space-y-1.5">
          {items.map((i) => (
            <li key={i.activityKey} className="flex items-center justify-between gap-2 p-2 bg-white border border-slate-200 rounded-xl">
              <span>
                {i.titulo} <span className="text-slate-400">· {formatStageHeading(i.stage)}</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                  {i.motivo ? `Cancelada al cerrar (${i.motivo})` : (STATUS_LABEL[i.status] ?? i.status)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAbierta(i.activityKey);
                    senal("abrio-historial");
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Ver
                </button>
              </span>
            </li>
          ))}
        </ul>
        {pendientes.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <h4 className="font-bold text-slate-700">Quedó pendiente al cerrar ({pendientes.length})</h4>
            <p className="text-[10px] text-slate-400">Actividades que el caso no alcanzó a completar. Se conservan como registro; no se pueden retomar.</p>
          </div>
        )}
        {act && (
          <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-1">
            <p className="font-bold text-slate-800">{act.titulo}</p>
            <ol className="list-decimal pl-4 text-slate-600 space-y-0.5">
              {act.eventos.map((ev, n) => (
                <li key={n}>
                  {formatoDia(ev.fecha)} · {ev.por === "SISTEMA" ? "Sistema" : ev.por === "PER" ? "PER" : "Coordinación"}: {STATUS_LABEL[ev.de] ?? ev.de} → {STATUS_LABEL[ev.a] ?? ev.a}
                  {ev.nota ? ` («${ev.nota}»)` : ""}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Marco>
  );
}
