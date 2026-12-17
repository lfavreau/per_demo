"use client";

// Panel de alertas de coordinación (AlertGroupsPanel real) con alertas generadas por el reloj del simulador.
import AlertGroupsPanel from "@/components/coordinator/AlertGroupsPanel";
import { gruposAlertas } from "@/lib/guia/vistas";
import { PERS_SIM } from "@/lib/guia/simulador";
import { useSandbox } from "../SandboxProvider";
import ControlReloj from "./ControlReloj";
import Envoltorio from "./Envoltorio";

export default function SandboxAlertas({ marco = true }: { marco?: boolean }) {
  const { estado, ejecutar } = useSandbox();
  const { caso } = estado;
  const perNombre = PERS_SIM.find((p) => p.id === caso.perActual)?.nombre ?? caso.perActual;
  const cerradas = caso.alertas.filter((a) => a.status !== "ABIERTA");
  const pendientes = caso.bitacoras.filter((b) => b.status === "ENVIADA");

  return (
    <Envoltorio marco={marco}>
      <ControlReloj />
      <AlertGroupsPanel
        groups={gruposAlertas(caso, perNombre)}
        sandbox
        formAction={(fd) => {
          ejecutar({ tipo: "cerrarAlertas", nota: String(fd.get("note") ?? "") });
        }}
      />
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            ejecutar({ tipo: "como", rol: "PER", accion: { tipo: "registrarBitacora" } });
          }}
          className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-900 font-bold cursor-pointer"
        >
          🎭 El PER registra una bitácora
        </button>
        {pendientes.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => ejecutar({ tipo: "como", rol: "COORDINATOR", accion: { tipo: "validarBitacora", id: b.id } })}
            className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-900 font-bold cursor-pointer"
          >
            🎭 Coordinación valida la bitácora #{b.numero}
          </button>
        ))}
      </div>
      {cerradas.length > 0 && (
        <details className="p-3 bg-card border border-border rounded-xl text-xs">
          <summary className="font-bold text-slate-700 cursor-pointer">Alertas ya cerradas ({cerradas.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {cerradas.map((a) => (
              <li key={a.id} className="p-2 bg-white border border-slate-200 rounded-lg">
                <span className="font-semibold text-slate-800">{a.detalle}</span>
                <span className="block text-slate-500">
                  {a.status === "RESUELTA" ? "Cerrada con nota" : "Cerrada por el sistema"}: {a.nota}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Envoltorio>
  );
}
