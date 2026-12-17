"use client";

import { useState } from "react";
import { transitionCaseStatusAction } from "@/app/actions/coordinator";

interface CaseSuspensionControlProps {
  caseId: string;
  /** "suspend" en un caso activo; "resume" en un caso suspendido. */
  mode: "suspend" | "resume";
  /** Etapa del caso (a la que vuelve al retomarlo). */
  stage: string;
  stageLabel: string;
  /** Reemplaza la acción real del formulario (la guía interactiva pasa una simulada). */
  formAction?: (formData: FormData) => void | Promise<void>;
}

/**
 * Suspender (congelar) un caso activo por una pausa temporal, o retomarlo en su misma etapa.
 * Suspender exige motivo; retomar recalcula los plazos de lo pendiente (servidor).
 */
export default function CaseSuspensionControl({ caseId, mode, stage, stageLabel, formAction }: CaseSuspensionControlProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  if (mode === "resume") {
    return (
      <form action={formAction ?? transitionCaseStatusAction} className="space-y-2">
        <input type="hidden" name="caseId" value={caseId} />
        <input type="hidden" name="toStatus" value={stage} />
        <input type="hidden" name="reason" value="Caso retomado tras la suspensión" />
        <button type="submit" className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs cursor-pointer">
          ▶️ Retomar caso en {stageLabel}
        </button>
        <p className="text-[10px] text-slate-400">Los plazos de las actividades pendientes se corren lo que duró la suspensión.</p>
      </form>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold rounded-xl text-xs cursor-pointer"
      >
        ⏸️ Suspender caso (pausa temporal)
      </button>
    );
  }

  return (
    <form action={formAction ?? transitionCaseStatusAction} className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
      <input type="hidden" name="caseId" value={caseId} />
      <input type="hidden" name="toStatus" value="SUSPENDIDA" />
      <p className="font-bold text-slate-800">Suspender el caso</p>
      <p className="text-[10px] text-slate-500">
        Úsalo para una pausa temporal (hospitalización, viaje, crisis). Mientras dure, el PER no registra nada y no se generan
        alertas. Si la persona no va a volver, registra un retiro o una deserción.
      </p>
      <textarea
        name="reason"
        aria-label="Motivo de la suspensión"
        required
        rows={2}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Motivo de la suspensión (sin datos personales)…"
        className="w-full p-2 bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500 resize-none"
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-bold cursor-pointer">
          Cancelar
        </button>
        <button
          type="submit"
          disabled={!reason.trim()}
          className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold cursor-pointer"
        >
          Confirmar suspensión
        </button>
      </div>
    </form>
  );
}
