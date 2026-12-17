"use client";

// Réplica visual de /coordinacion/supervisiones (semáforo por días sin supervisión); mantener sincronizada.
// Estado local: no pasa por el simulador de casos.
import { useState } from "react";
import { SUPERVISION_ALERT_DAYS } from "@/lib/program-config";
import { useSandbox } from "../SandboxProvider";
import Marco from "./Marco";

interface FilaPer {
  id: string;
  nombre: string;
  dias: number | null;
}
const INICIAL: FilaPer[] = [
  { id: "per-a", nombre: "PER Ejemplo A", dias: 35 },
  { id: "per-b", nombre: "PER Ejemplo B", dias: 20 },
  { id: "per-c", nombre: "PER Ejemplo C", dias: null },
];

function semaforo(dias: number | null) {
  if (dias === null) return { clase: "bg-slate-100 text-slate-700 border-slate-200", texto: "⏳ SIN SUPERVISIONES REGISTRADAS" };
  if (dias >= SUPERVISION_ALERT_DAYS.RED) return { clase: "bg-red-100/70 text-red-900 border-red-200", texto: `🔴 CRÍTICO: Más de ${SUPERVISION_ALERT_DAYS.RED} días sin supervisión (${dias} días)` };
  if (dias >= SUPERVISION_ALERT_DAYS.YELLOW) return { clase: "bg-amber-100/70 text-amber-900 border-amber-200", texto: `⚠️ ALERTA: Más de ${SUPERVISION_ALERT_DAYS.YELLOW} días sin supervisión (${dias} días)` };
  return { clase: "bg-emerald-100/70 text-emerald-950 border-emerald-200", texto: "💚 CUMPLIMIENTO AL DÍA" };
}

export default function SandboxSupervisiones() {
  const { senal } = useSandbox();
  const [filas, setFilas] = useState(INICIAL);
  const [perId, setPerId] = useState("per-a");
  const [mensaje, setMensaje] = useState<string | null>(null);

  return (
    <Marco mostrarFecha={false}>
      {mensaje && <p className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 text-xs font-semibold">✓ {mensaje}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        {filas.map((f) => {
          const s = semaforo(f.dias);
          return (
            <div key={f.id} className="p-3 bg-card border border-border rounded-xl space-y-2">
              <p className="font-bold text-slate-800">{f.nombre}</p>
              <p className="text-slate-500">{f.dias === null ? "Sin registros" : `Última supervisión hace ${f.dias} días`}</p>
              <div className={`p-2 border rounded-lg text-[9px] font-bold text-center ${s.clase}`}>{s.texto}</div>
            </div>
          );
        })}
      </div>
      <form
        className="p-4 bg-card border border-border rounded-2xl text-xs space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const per = filas.find((f) => f.id === perId);
          setFilas((prev) => prev.map((f) => (f.id === perId ? { ...f, dias: 0 } : f)));
          setMensaje(`Supervisión registrada para ${per?.nombre}.`);
          senal(`supervision:${perId}`);
        }}
      >
        <h4 className="font-bold text-slate-700">Registrar supervisión</h4>
        <select value={perId} onChange={(e) => setPerId(e.target.value)} aria-label="PER supervisado" className="w-full p-2.5 bg-background border border-border rounded-xl">
          {filas.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nombre}
            </option>
          ))}
        </select>
        <button type="submit" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer">
          Registrar supervisión de hoy
        </button>
      </form>
    </Marco>
  );
}
