"use client";

import { formatoDia } from "@/lib/guia/simulador";
import { useSandbox } from "../SandboxProvider";

/** Marco común de todo sandbox: barra de práctica, fecha simulada, mensajes del simulador y «Reiniciar ejercicio». */
export default function Marco({ children, mostrarFecha = true }: { children: React.ReactNode; mostrarFecha?: boolean }) {
  const { estado, reiniciar } = useSandbox();
  const ultimo = estado.mensajes.at(-1);
  return (
    <div className="rounded-2xl border border-amber-200 overflow-hidden bg-white" data-sandbox>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-semibold text-amber-900">
        <span>🧪 Práctica — nada de esto se guarda</span>
        <span className="flex items-center gap-3">
          {mostrarFecha && (
            <span className="font-normal text-amber-800">
              Hoy (simulado): <strong>{formatoDia(estado.hoy)}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={reiniciar}
            className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 cursor-pointer"
          >
            ↺ Reiniciar ejercicio
          </button>
        </span>
      </div>
      <div className="p-3 sm:p-4 space-y-3 bg-background">
        {ultimo && (
          <div
            role={ultimo.tipo === "error" ? "alert" : "status"}
            className={`p-3 rounded-xl text-xs font-semibold ${
              ultimo.tipo === "ok" ? "bg-emerald-500/10 text-emerald-600" : "bg-destructive/10 text-destructive"
            }`}
          >
            {ultimo.tipo === "ok" ? "✓ " : "⚠️ "}
            {ultimo.texto}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
