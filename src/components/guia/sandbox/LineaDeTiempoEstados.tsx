"use client";

// Diagrama interactivo de estados del caso. Los mensajes de las flechas prohibidas son los reales (case-status.ts).
import { useState } from "react";
import { CLOSED_CASE_TRANSITION_MESSAGE } from "@/lib/case-status";
import { ITINERARY_CATALOG } from "@/lib/instrument-itinerary";
import { MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";
import { mapCaseStatusToLabel, mapStageToLabel } from "@/lib/nomenclatures";
import { Tip } from "../Tip";

type NodoId = "VINCULACION" | "CONEXION" | "FINALIZACION" | "EGRESO" | "RETIRO_VOLUNTARIO" | "DESERCION" | "SUSPENDIDA";

const NODOS: Array<{ id: NodoId; etiqueta: string; tono: string; grupo: "etapa" | "cierre" | "pausa" }> = [
  { id: "VINCULACION", etiqueta: mapStageToLabel("VINCULACION"), tono: "bg-blue-50 border-blue-300 text-blue-900", grupo: "etapa" },
  { id: "CONEXION", etiqueta: mapStageToLabel("CONEXION"), tono: "bg-blue-50 border-blue-300 text-blue-900", grupo: "etapa" },
  { id: "FINALIZACION", etiqueta: mapStageToLabel("FINALIZACION"), tono: "bg-blue-50 border-blue-300 text-blue-900", grupo: "etapa" },
  { id: "EGRESO", etiqueta: mapCaseStatusToLabel("EGRESO"), tono: "bg-emerald-50 border-emerald-300 text-emerald-900", grupo: "cierre" },
  { id: "RETIRO_VOLUNTARIO", etiqueta: mapCaseStatusToLabel("RETIRO_VOLUNTARIO"), tono: "bg-slate-100 border-slate-300 text-slate-800", grupo: "cierre" },
  { id: "DESERCION", etiqueta: mapCaseStatusToLabel("DESERCION"), tono: "bg-slate-100 border-slate-300 text-slate-800", grupo: "cierre" },
  { id: "SUSPENDIDA", etiqueta: mapCaseStatusToLabel("SUSPENDIDA"), tono: "bg-amber-50 border-amber-300 text-amber-900", grupo: "pausa" },
];

const titulos = (stage: "VINCULACION" | "CONEXION" | "FINALIZACION") =>
  ITINERARY_CATALOG.filter((s) => s.stage === stage && s.triggerCondition !== "ON_WITHDRAWAL").map((s) => s.title);

const DESCRIPCION: Record<NodoId, string> = {
  VINCULACION: `Primera etapa. El PER completa: ${titulos("VINCULACION").join("; ")}. Para avanzar, todo eso debe estar validado o marcado «No aplica».`,
  CONEXION: `El PER registra bitácoras en cada contacto. Con ${MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION} validadas se habilita la evaluación intermedia (coordinación puede adelantarla). Actividades: ${titulos("CONEXION").join("; ")}.`,
  FINALIZACION: `Última etapa activa: ${titulos("FINALIZACION").join("; ")}. Cuando está todo validado, coordinación puede egresar el caso.`,
  EGRESO: "Cierre normal del caso. Lo que el PER tenía pendiente queda «Cerrada por egreso». Un caso cerrado ya no se reabre.",
  RETIRO_VOLUNTARIO: "Cierre porque la persona decide retirarse. Exige el Formulario de Abandono de la persona acompañada validado.",
  DESERCION: "Cierre porque la persona deja de asistir. Usa el mismo circuito que el retiro voluntario: formulario de abandono validado.",
  SUSPENDIDA: "Pausa temporal de un caso activo (motivo obligatorio). El PER no registra nada y no se generan alertas. Se retoma en su misma etapa.",
};

interface Flecha {
  id: string;
  de: string;
  a: string;
  tipo: "normal" | "forzado" | "pausa" | "cierre" | "reingreso" | "prohibida";
  texto: string;
  nodos: NodoId[];
  mensaje?: string;
}

const FLECHAS: Flecha[] = [
  { id: "f1", de: "Vinculación → Conexión → Finalización → Egreso", a: "", tipo: "normal", texto: "Avance normal: con la puerta cumplida (todo lo de la etapa validado o «No aplica»).", nodos: ["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO"] },
  { id: "f2", de: "Cualquier avance con la puerta sin cumplir", a: "", tipo: "forzado", texto: "Avance forzado: solo con rango (coordinación de la región o administración). Queda en auditoría con lo que faltaba.", nodos: ["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO"] },
  { id: "f3", de: "Etapa activa → Suspendido", a: "", tipo: "pausa", texto: "Suspender: motivo obligatorio. Cierra las alertas abiertas.", nodos: ["VINCULACION", "CONEXION", "FINALIZACION", "SUSPENDIDA"] },
  { id: "f4", de: "Suspendido → misma etapa", a: "", tipo: "pausa", texto: "Retomar: vuelve a la misma etapa sin pasar por la puerta y corre los plazos lo que duró la pausa.", nodos: ["SUSPENDIDA", "VINCULACION", "CONEXION", "FINALIZACION"] },
  { id: "f5", de: "Etapa activa o suspendido → Retiro / Deserción", a: "", tipo: "cierre", texto: "Retiro o deserción desde cualquier etapa activa o suspendida, con el formulario de abandono validado.", nodos: ["VINCULACION", "CONEXION", "FINALIZACION", "SUSPENDIDA", "RETIRO_VOLUNTARIO", "DESERCION"] },
  { id: "f6", de: "Caso cerrado → nuevo ingreso", a: "", tipo: "reingreso", texto: "Si la persona retoma, se registra un ingreso NUEVO vinculado al caso anterior (opcional). El caso cerrado no se toca.", nodos: ["EGRESO", "RETIRO_VOLUNTARIO", "DESERCION"] },
  { id: "p1", de: "Caso cerrado → etapa activa", a: "", tipo: "prohibida", texto: "Un caso cerrado no vuelve a una etapa activa ni cambia de cierre, ni forzando, ni por administración.", nodos: ["EGRESO", "RETIRO_VOLUNTARIO", "DESERCION", "VINCULACION", "CONEXION", "FINALIZACION"], mensaje: CLOSED_CASE_TRANSITION_MESSAGE },
  { id: "p2", de: "Suspendido → avanzar de etapa o egresar", a: "", tipo: "prohibida", texto: "Suspendido no avanza ni egresa: primero se retoma.", nodos: ["SUSPENDIDA", "CONEXION", "FINALIZACION", "EGRESO"], mensaje: "El caso está suspendido: retómalo antes de cambiar su etapa o egresarlo." },
  { id: "p3", de: "El PER avanza o cierra un caso", a: "", tipo: "prohibida", texto: "Cambiar la etapa o cerrar un caso es decisión de coordinación de la región o de administración, nunca del PER.", nodos: ["VINCULACION", "CONEXION", "FINALIZACION", "EGRESO"], mensaje: "No autorizado para operar casos de esta región" },
];

const ESTILO: Record<Flecha["tipo"], { caja: string; marca: string; etiqueta: string }> = {
  normal: { caja: "border-blue-200 bg-white", marca: "text-blue-700", etiqueta: "Permitida" },
  forzado: { caja: "border-amber-300 bg-amber-50 border-dashed", marca: "text-amber-700", etiqueta: "Permitida con rango" },
  pausa: { caja: "border-amber-200 bg-white", marca: "text-amber-700", etiqueta: "Permitida" },
  cierre: { caja: "border-slate-300 bg-white", marca: "text-slate-700", etiqueta: "Permitida" },
  reingreso: { caja: "border-indigo-300 bg-indigo-50 border-dotted", marca: "text-indigo-700", etiqueta: "Ingreso nuevo" },
  prohibida: { caja: "border-red-200 bg-red-50", marca: "text-red-700", etiqueta: "No permitida" },
};

export default function LineaDeTiempoEstados({ onSeleccion }: { onSeleccion?: (id: string) => void }) {
  const [sel, setSel] = useState<NodoId | null>(null);
  const flechas = sel ? FLECHAS.filter((f) => f.nodos.includes(sel)) : FLECHAS;

  return (
    <div className="space-y-4 text-xs" data-diagrama>
      <p className="text-slate-500">Toca un estado para ver qué significa y qué flechas lo tocan.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {(["etapa", "cierre", "pausa"] as const).map((g) => (
          <div key={g} className="space-y-2">
            <p className="font-bold text-[10px] uppercase tracking-wide text-slate-400">{g === "etapa" ? "Etapas" : g === "cierre" ? "Cierres" : "Pausa"}</p>
            {NODOS.filter((n) => n.grupo === g).map((n, i, arr) => (
              <div key={n.id}>
                <button
                  type="button"
                  aria-pressed={sel === n.id}
                  onClick={() => {
                    setSel(sel === n.id ? null : n.id);
                    onSeleccion?.(n.id);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl border-2 font-bold cursor-pointer ${n.tono} ${sel === n.id ? "ring-2 ring-indigo-500" : ""}`}
                >
                  {n.etiqueta}
                </button>
                {g === "etapa" && i < arr.length - 1 && <div aria-hidden className="text-center text-blue-500 leading-none py-0.5">↓</div>}
              </div>
            ))}
          </div>
        ))}
      </div>

      {sel && (
        <div className="p-3 rounded-xl bg-white border border-indigo-200 text-slate-700 leading-relaxed">
          <strong>{NODOS.find((n) => n.id === sel)?.etiqueta}:</strong> {DESCRIPCION[sel]}
        </div>
      )}

      <ul className="space-y-2">
        {flechas.map((f) => {
          const e = ESTILO[f.tipo];
          const contenido = (
            <div className={`p-3 rounded-xl border ${e.caja}`}>
              <p className={`font-bold ${e.marca} ${f.tipo === "prohibida" ? "line-through decoration-2" : ""}`}>
                {f.tipo === "prohibida" ? "✖ " : "➜ "}
                {f.de}
              </p>
              <p className="text-slate-600 mt-0.5">
                <span className={`font-bold ${e.marca}`}>{e.etiqueta}. </span>
                {f.texto}
              </p>
            </div>
          );
          return (
            <li key={f.id}>
              {f.mensaje ? (
                <Tip texto={`La app responde: «${f.mensaje}»`} className="flex w-full">
                  <div tabIndex={0} className="w-full cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xl">
                    {contenido}
                  </div>
                </Tip>
              ) : (
                contenido
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
