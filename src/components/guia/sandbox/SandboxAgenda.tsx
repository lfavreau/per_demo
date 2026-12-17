"use client";

// Réplica visual de /per (Mi Agenda) con dos casos ficticios; mantener sincronizada.
import { useState } from "react";
import { Tip } from "../Tip";
import { useSandbox } from "../SandboxProvider";
import Marco from "./Marco";

const CASOS = [
  { id: "a", codigo: "PA-EJE-001", alias: "Caso Ejemplo A", etapa: "Etapa 1 · Vinculación", pendiente: "Actividad 1: Motivaciones y expectativas", estado: "DEVUELTA", nota: "Falta escribir las expectativas frente al proceso." },
  { id: "b", codigo: "PA-EJE-002", alias: "Caso Ejemplo B", etapa: "Etapa 2 · Conexión", pendiente: "Registro de acompañamiento", estado: "AL_DIA", nota: "" },
];

export default function SandboxAgenda() {
  const { senal } = useSandbox();
  const [abierto, setAbierto] = useState<string | null>(null);
  const caso = CASOS.find((c) => c.id === abierto);

  return (
    <Marco mostrarFecha={false}>
      {caso ? (
        <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-3">
          <button type="button" onClick={() => setAbierto(null)} className="px-3 py-1.5 bg-white border border-border rounded-xl font-bold text-slate-600 cursor-pointer">
            ← Mis casos
          </button>
          <p className="font-extrabold text-sm text-slate-800">
            {caso.alias} ({caso.codigo})
          </p>
          <p className="text-slate-500">{caso.etapa}</p>
          {caso.estado === "DEVUELTA" ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
              <p className="font-bold">❌ {caso.pendiente} — devuelta por coordinación</p>
              <p className="mt-1">Nota: «{caso.nota}»</p>
            </div>
          ) : (
            <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">Todo al día en este caso.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="p-4 bg-card border border-border rounded-2xl">
            <h4 className="font-extrabold text-sm text-slate-800">Mi Agenda</h4>
            <p className="text-slate-500 mt-0.5">Tus casos activos y lo que tienes pendiente en cada uno.</p>
          </div>
          <Tip texto="Aquí aparecen los avisos de coordinación: devoluciones, validaciones y recordatorios. Un aviso rojo significa que algo te está esperando.">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold cursor-help w-full">🔔 Avisos (1): coordinación devolvió una actividad.</div>
          </Tip>
          {CASOS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setAbierto(c.id);
                if (c.estado === "DEVUELTA") senal("abrio-caso-devuelto");
              }}
              className="w-full text-left p-4 bg-card border border-border rounded-2xl hover:border-blue-400 cursor-pointer space-y-1"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-blue-700">{c.codigo}</span>
                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">{c.etapa}</span>
                {c.estado === "DEVUELTA" && <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">❌ Devuelta</span>}
              </span>
              <span className="block text-slate-500">
                {c.alias} · Pendiente: {c.pendiente}
              </span>
            </button>
          ))}
        </div>
      )}
    </Marco>
  );
}
