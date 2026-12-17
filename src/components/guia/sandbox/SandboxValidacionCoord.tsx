"use client";

// Validación de coordinación: paneles reales (ItineraryValidationPanel, SessionValidationQueue) con acciones simuladas.
import { useState } from "react";
import ItineraryValidationPanel from "@/components/coordinator/ItineraryValidationPanel";
import SessionValidationQueue from "@/components/sessions/SessionValidationQueue";
import { getStepByActivityKey } from "@/lib/instrument-itinerary";
import { contenidoDeEjemplo } from "@/lib/guia/ejemplos";
import { pasosVista } from "@/lib/guia/vistas";
import { mapStageToLabel } from "@/lib/nomenclatures";
import { useSandbox } from "../SandboxProvider";
import Envoltorio from "./Envoltorio";

// Réplica visual de components/shared/ActivityModal.tsx (CorrectValidation); mantener sincronizada.
function CorregirValidada({ activityKey }: { activityKey: string }) {
  const { ejecutar } = useSandbox();
  const [modo, setModo] = useState<"REQUEST_EDIT" | "REVIEW">("REQUEST_EDIT");
  const [motivo, setMotivo] = useState("");
  return (
    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 text-xs">
      <p className="font-bold text-amber-900">Reenviar al PER para edición — {getStepByActivityKey(activityKey)?.title}</p>
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="radio" checked={modo === "REQUEST_EDIT"} onChange={() => setModo("REQUEST_EDIT")} className="mt-0.5" />
        <span>
          <strong>Pedir al PER que la edite.</strong> Le aparece destacada y recibe un aviso con tu texto.
        </span>
      </label>
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="radio" checked={modo === "REVIEW"} onChange={() => setModo("REVIEW")} className="mt-0.5" />
        <span>
          <strong>Dejarla de nuevo en revisión.</strong> Tú decides otra vez, sin molestar al PER.
        </span>
      </label>
      <textarea
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        rows={2}
        aria-label="Motivo de la corrección"
        placeholder="Motivo de la corrección…"
        className="w-full p-2 bg-white border border-amber-300 rounded-lg outline-none resize-none"
      />
      <button
        type="button"
        onClick={() => {
          ejecutar(modo === "REVIEW" ? { tipo: "reabrirValidacion", activityKey, nota: motivo } : { tipo: "pedirCorreccion", activityKey, nota: motivo });
          setMotivo("");
        }}
        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
      >
        {modo === "REVIEW" ? "Dejar en revisión" : "Reenviar al PER para edición"}
      </button>
    </div>
  );
}

export default function SandboxValidacionCoord({ marco = true }: { marco?: boolean }) {
  const { estado, ejecutar } = useSandbox();
  const { caso } = estado;
  const pasos = pasosVista(caso);
  const validadasEtapa = caso.actividades.filter((a) => a.status === "VALIDADA");
  const pendientesPer = caso.actividades.filter((a) => ["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"].includes(a.status));
  const validadasBit = caso.bitacoras.filter((b) => b.status === "VALIDADA").length;
  const porValidar = caso.bitacoras.filter((b) => b.status === "ENVIADA");

  return (
    <Envoltorio marco={marco}>
      <ItineraryValidationPanel
        caseId={caso.code}
        stageLabel={mapStageToLabel(caso.stage)}
        stageKey={caso.stage}
        steps={pasos}
        continuousStep={caso.stage === "CONEXION" ? { activityKey: "REGISTRO_ACOMPANAMIENTO", title: "Registro de Acompañamiento", validatedSessionLogCount: validadasBit } : null}
        actions={{
          validate: async (taskId) => ejecutar({ tipo: "validar", activityKey: taskId }),
          returnStep: async (fd) => ejecutar({ tipo: "devolver", activityKey: String(fd.get("taskId")), nota: String(fd.get("feedback") ?? "") }),
          markNotApplicable: async (taskId, reason) => ejecutar({ tipo: "marcarNoAplica", activityKey: taskId, nota: reason }),
          triggerIntermediate: async () => ejecutar({ tipo: "habilitarIntermedia" }),
        }}
      />

      {porValidar.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-bold text-xs text-slate-500 uppercase tracking-wider">Bitácoras por validar</h4>
          <SessionValidationQueue
            pendingSessions={porValidar.map((b) => ({
              id: b.id,
              paCaseId: caso.code,
              paCase: { code: caso.code, alias: caso.alias },
              sessionNumber: b.numero,
              date: b.fecha,
              modality: "PRESENCIAL",
              durationMinutes: null,
              recoveryDomainId: b.ambitos[0] ?? null,
              summary: "Resumen de ejemplo del encuentro.",
              agreements: null,
              difficulties: null,
              nextAction: null,
              perEmotion: "BIEN",
              attendance: b.asistencia,
              perReflection: null,
            }))}
            actions={{
              validate: async (id) => ejecutar({ tipo: "validarBitacora", id }),
              returnSession: async (fd) => ejecutar({ tipo: "devolverBitacora", id: String(fd.get("sessionId")), nota: String(fd.get("feedback") ?? "") }),
            }}
          />
        </div>
      )}

      {validadasEtapa.length > 0 && (
        <details className="p-3 bg-card border border-border rounded-xl text-xs">
          <summary className="font-bold text-slate-700 cursor-pointer">Corregir algo que ya validaste ({validadasEtapa.length})</summary>
          <div className="mt-3 space-y-3">
            {validadasEtapa.map((a) => (
              <CorregirValidada key={a.activityKey} activityKey={a.activityKey} />
            ))}
          </div>
        </details>
      )}

      <div className="p-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 text-xs space-y-2">
        <p className="font-bold text-indigo-900">🎭 Zona de práctica</p>
        <p className="text-indigo-800">Botones que en la app real no existen, para que veas qué pasa:</p>
        {pendientesPer.map((a) => (
          <div key={a.activityKey} className="flex flex-wrap gap-2 items-center">
            <span className="font-semibold text-slate-800">{getStepByActivityKey(a.activityKey)?.title}</span>
            <span className="text-slate-500">({a.status})</span>
            <button
              type="button"
              onClick={() => ejecutar({ tipo: "validar", activityKey: a.activityKey })}
              className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white font-bold cursor-pointer"
            >
              Probar «Validar» aunque el PER no la haya enviado
            </button>
            <button
              type="button"
              onClick={() => ejecutar({ tipo: "como", rol: "PER", accion: { tipo: "enviarActividad", activityKey: a.activityKey, contenido: contenidoDeEjemplo(a.activityKey, estado.hoy) } })}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
            >
              Simular que el PER la envía
            </button>
          </div>
        ))}
        {pendientesPer.length === 0 && <p className="text-slate-500">No hay actividades esperando al PER en este momento.</p>}
      </div>
    </Envoltorio>
  );
}
