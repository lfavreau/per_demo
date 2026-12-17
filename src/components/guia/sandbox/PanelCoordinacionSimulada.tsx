"use client";

import { useState } from "react";
import { getStepByActivityKey } from "@/lib/instrument-itinerary";
import { useSandbox } from "../SandboxProvider";

/** Para los ejercicios del PER: coordinación la hace el propio sistema, con botones. */
export default function PanelCoordinacionSimulada() {
  const { estado, ejecutar } = useSandbox();
  const [nota, setNota] = useState("Falta completar algunos datos.");
  const enviadas = estado.caso.actividades.filter((a) => a.status === "ENVIADA" || a.status === "EN_REVISION");
  const bitacoras = estado.caso.bitacoras.filter((b) => b.status === "ENVIADA");
  if (enviadas.length === 0 && bitacoras.length === 0) return null;
  return (
    <div className="p-4 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/50 text-xs space-y-3">
      <p className="font-bold text-indigo-900">🎭 Simulador de coordinación</p>
      <p className="text-indigo-800">En la vida real, coordinación revisa lo que envías. Aquí lo hace el sistema cuando tú se lo pides.</p>
      {enviadas.map((a) => (
        <div key={a.activityKey} className="p-3 bg-white rounded-xl border border-indigo-100 space-y-2">
          <p className="font-semibold text-slate-800">{getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}</p>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              onClick={() => ejecutar({ tipo: "como", rol: "COORDINATOR", accion: { tipo: "validar", activityKey: a.activityKey } })}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
            >
              ✅ Simular que coordinación valida
            </button>
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              aria-label="Nota de la devolución"
              className="flex-1 min-w-[10rem] p-1.5 border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() => ejecutar({ tipo: "como", rol: "COORDINATOR", accion: { tipo: "devolver", activityKey: a.activityKey, nota } })}
              className="px-3 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-700 font-bold cursor-pointer"
            >
              ❌ Simular devolución
            </button>
          </div>
        </div>
      ))}
      {bitacoras.map((b) => (
        <div key={b.id} className="p-3 bg-white rounded-xl border border-indigo-100 flex flex-wrap gap-2 items-center justify-between">
          <p className="font-semibold text-slate-800">Bitácora #{b.numero}</p>
          <button
            type="button"
            onClick={() => ejecutar({ tipo: "como", rol: "COORDINATOR", accion: { tipo: "validarBitacora", id: b.id } })}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            ✅ Simular que coordinación valida
          </button>
        </div>
      ))}
    </div>
  );
}
