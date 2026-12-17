"use client";

import Link from "next/link";
import type { GuiaDef } from "@/lib/guia/tipos";
import { capituloLogrado, resumenProgreso } from "@/lib/guia/progreso";
import { useProgreso } from "./useProgreso";

export default function ListaCapitulos({ guia }: { guia: GuiaDef }) {
  const progreso = useProgreso();
  const { logrados, total, porcentaje } = resumenProgreso(guia.rol, guia.capitulos, progreso);
  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl border border-border bg-card">
        <div className="flex justify-between text-[11px] font-bold text-slate-700 mb-1.5">
          <span>Tu progreso</span>
          <span>
            {logrados} de {total} capítulos
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Progreso de la guía"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={porcentaje}
          className="h-2 rounded-full bg-slate-200 overflow-hidden"
        >
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${porcentaje}%` }} />
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5">El progreso se guarda solo en este dispositivo.</p>
      </div>

      <ol className="space-y-2">
        {guia.capitulos.map((c) => {
          const listo = capituloLogrado(guia.rol, c, progreso);
          return (
            <li key={c.id}>
              <Link href={`${guia.ruta}/${c.id}`} className="flex gap-3 p-3 rounded-2xl border border-border bg-card hover:bg-secondary">
                <span className="text-[11px] font-bold text-slate-400 w-8 shrink-0">{c.codigo}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-slate-800">{c.titulo}</span>
                  <span className="block text-[11px] text-slate-500">{c.paraQue}</span>
                </span>
                {listo && (
                  <span role="img" aria-label="Logrado" className="text-emerald-600 font-bold shrink-0">
                    ✓
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
