"use client";

import { useState } from "react";
import { Tip } from "../Tip";
import { useSandbox } from "../SandboxProvider";

/** Hace pasar el tiempo en el sandbox para ver nacer alertas y plazos vencidos. */
export default function ControlReloj({ opciones = [1, 3, 7, 10] }: { opciones?: number[] }) {
  const { ejecutar } = useSandbox();
  const [personalizado, setPersonalizado] = useState("");
  return (
    <div className="p-3 rounded-xl border border-border bg-card text-xs flex flex-wrap items-center gap-2">
      <Tip texto="En la práctica puedes adelantar el reloj. Así ves qué alertas aparecen cuando pasan los días, sin esperar.">
        <span className="font-bold text-slate-700 cursor-help">⏱️ Hacer pasar el tiempo</span>
      </Tip>
      {opciones.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => ejecutar({ tipo: "avanzarDias", n })}
          className="px-2.5 py-1 rounded-lg border border-border bg-white hover:bg-secondary font-semibold cursor-pointer"
        >
          +{n} {n === 1 ? "día" : "días"}
        </button>
      ))}
      <span className="flex items-center gap-1">
        <input
          type="number"
          min={1}
          value={personalizado}
          onChange={(e) => setPersonalizado(e.target.value)}
          aria-label="Días a avanzar"
          placeholder="N"
          className="w-14 p-1 border border-border rounded-lg text-center"
        />
        <button
          type="button"
          onClick={() => ejecutar({ tipo: "avanzarDias", n: Number(personalizado) })}
          className="px-2.5 py-1 rounded-lg border border-border bg-white hover:bg-secondary font-semibold cursor-pointer"
        >
          Avanzar
        </button>
      </span>
    </div>
  );
}
