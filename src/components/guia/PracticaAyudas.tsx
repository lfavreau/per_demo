"use client";

import { useEffect, useState } from "react";
import { marcarLogrado } from "@/lib/guia/progreso";
import { Tip, useAyudas } from "./Tip";
import { useProgreso } from "./useProgreso";

/** Ejercicio de bienvenida (P0 y C0): abrir una ayuda y activar "Mostrar todas las ayudas". */
export default function PracticaAyudas({ ejercicioId }: { ejercicioId: string }) {
  const { todas, ayudaAbierta } = useAyudas();
  const progreso = useProgreso();
  const [activoTodas, setActivoTodas] = useState(false);

  // Recuerda que el interruptor se activó al menos una vez (ajuste de estado durante el render).
  if (todas && !activoTodas) setActivoTodas(true);

  const logrado = progreso.has(ejercicioId);
  useEffect(() => {
    if (ayudaAbierta && activoTodas) marcarLogrado(ejercicioId);
  }, [ayudaAbierta, activoTodas, ejercicioId]);

  return (
    <section className="p-4 rounded-2xl border border-border bg-card space-y-3 text-xs">
      <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
        🧪 Práctica — nada de esto se guarda
      </div>
      <h2 className="font-bold text-slate-800">Ejercicio: usa las ayudas</h2>
      <ol className="list-decimal pl-4 space-y-1 text-slate-700">
        <li className={ayudaAbierta ? "line-through text-slate-400" : ""}>
          Abre una ayuda: pasa el mouse, usa el teclado (Tab) o toca el botón de abajo.
        </li>
        <li className={activoTodas ? "line-through text-slate-400" : ""}>Activa «Mostrar todas las ayudas», arriba del capítulo.</li>
      </ol>
      <div className="flex items-center gap-3 py-3">
        <Tip texto="Así se ve una ayuda: te explica para qué sirve este botón, sin cambiar nada.">
          <button type="button" className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
            Botón de ejemplo
          </button>
        </Tip>
        <span className="flex items-center gap-1 text-slate-600">
          Estado <Tip.Punto texto="Este círculo «?» aparece junto a los datos que conviene entender." />
        </span>
      </div>
      {logrado && <p className="font-bold text-emerald-700">✓ Ejercicio logrado</p>}
    </section>
  );
}
