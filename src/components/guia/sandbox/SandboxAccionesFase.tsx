"use client";

// Acciones de coordinación sobre un caso: avanzar etapa, suspender/retomar, retiro, egreso y reasignar.
// Usa StageAdvanceButton, CaseSuspensionControl y WithdrawalModal reales con acciones simuladas.
import { useState } from "react";
import CaseSuspensionControl from "@/components/coordinator/CaseSuspensionControl";
import StageAdvanceButton from "@/components/coordinator/StageAdvanceButton";
import WithdrawalModal from "@/components/coordinator/WithdrawalModal";
import { getStepByActivityKey } from "@/lib/instrument-itinerary";
import { contenidoDeEjemplo } from "@/lib/guia/ejemplos";
import { isCaseClosed } from "@/lib/case-status";
import { PERS_SIM, formatoDia, pasosQueFaltan, type AccionSim, type EstadoCaso } from "@/lib/guia/simulador";
import { retiroVista } from "@/lib/guia/vistas";
import { mapCaseStatusToLabel, mapStageToLabel } from "@/lib/nomenclatures";
import { useSandbox } from "../SandboxProvider";
import ControlReloj from "./ControlReloj";
import Envoltorio from "./Envoltorio";

export type SeccionAcciones = "etapa" | "suspension" | "retiro" | "reasignar" | "reloj";

const SIGUIENTE: Record<string, { a: "CONEXION" | "FINALIZACION" | "EGRESO"; etiqueta: string }> = {
  VINCULACION: { a: "CONEXION", etiqueta: "Avanzar a Conexión" },
  CONEXION: { a: "FINALIZACION", etiqueta: "Avanzar a Finalización" },
  FINALIZACION: { a: "EGRESO", etiqueta: "Egresar el caso" },
};

const TONO_ESTADO: Record<string, string> = {
  EGRESO: "bg-emerald-100 text-emerald-800",
  RETIRO_VOLUNTARIO: "bg-slate-200 text-slate-800",
  DESERCION: "bg-slate-200 text-slate-800",
  SUSPENDIDA: "bg-amber-100 text-amber-800",
};

// Réplica visual del selector de reasignación del detalle del caso; mantener sincronizada.
function Reasignar() {
  const { estado, ejecutar } = useSandbox();
  const [perId, setPerId] = useState("");
  const [motivo, setMotivo] = useState("");
  return (
    <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-2">
      <p className="font-bold text-slate-700">Reasignar el caso a otro PER</p>
      <select value={perId} onChange={(e) => setPerId(e.target.value)} aria-label="PER de destino" className="w-full p-2 border border-border rounded-xl bg-background">
        <option value="">-- Seleccionar PER --</option>
        {estado.pers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo de la reasignación" aria-label="Motivo" className="w-full p-2 border border-border rounded-xl bg-background" />
      <button type="button" onClick={() => ejecutar({ tipo: "reasignar", perId, motivo })} className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer">
        Reasignar
      </button>
    </div>
  );
}

export default function SandboxAccionesFase({ secciones = ["etapa", "suspension", "retiro", "reloj"], marco = true }: { secciones?: SeccionAcciones[]; marco?: boolean }) {
  const { estado, ejecutar } = useSandbox();
  const { caso } = estado;
  const cerrado = isCaseClosed(caso.status);
  const suspendido = caso.status === "SUSPENDIDA";
  const faltan = pasosQueFaltan(caso);
  const siguiente = SIGUIENTE[caso.stage];
  const retiro = retiroVista(caso);
  const perNombre = PERS_SIM.find((p) => p.id === caso.perActual)?.nombre ?? caso.perActual;
  const abandonoPA = caso.actividades.find((a) => a.activityKey === "FORMULARIO_ABANDONO_PA");

  const transicion = (fd: FormData) => {
    const hacia = String(fd.get("toStatus")) as EstadoCaso;
    const motivo = String(fd.get("reason") ?? "");
    let accion: AccionSim;
    if (hacia === "SUSPENDIDA") accion = { tipo: "suspender", motivo };
    else if (hacia === caso.stage && caso.status === "SUSPENDIDA") accion = { tipo: "retomar" };
    else if (hacia === "RETIRO_VOLUNTARIO" || hacia === "DESERCION") accion = { tipo: "cerrarCaso", estado: hacia, motivo };
    else if (hacia === "EGRESO") accion = { tipo: "cerrarCaso", estado: "EGRESO", forzar: fd.get("forceAdvance") === "on", motivo };
    else accion = { tipo: "avanzarEtapa", a: hacia as "CONEXION" | "FINALIZACION", forzar: fd.get("forceAdvance") === "on", motivo };
    ejecutar(accion);
  };

  return (
    <Envoltorio marco={marco}>
      <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-extrabold text-blue-700 text-sm">{caso.code}</span>
          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">{mapStageToLabel(caso.stage)}</span>
          <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${TONO_ESTADO[caso.status] ?? "bg-emerald-50 text-emerald-700"}`}>{mapCaseStatusToLabel(caso.status)}</span>
        </div>
        <p className="text-slate-500">
          {caso.alias} · {perNombre} · En esta etapa desde el {formatoDia(caso.etapaDesde)}
        </p>
      </div>

      {cerrado && (
        <p className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold">
          Este caso está cerrado: ya no admite cambios de etapa ni reasignación.
        </p>
      )}

      {secciones.includes("etapa") && siguiente && !suspendido && !cerrado && (
        <div className="p-4 bg-card border border-border rounded-2xl space-y-2">
          <p className="text-xs font-bold text-slate-700">Cambio de etapa</p>
          <StageAdvanceButton
            caseId={caso.code}
            toStatus={siguiente.a}
            label={siguiente.etiqueta}
            reason={siguiente.a === "EGRESO" ? "Egreso" : "Avance de etapa"}
            gateSatisfied={faltan.length === 0}
            missingTitles={faltan.map((p) => p.title)}
            colorClass={siguiente.a === "EGRESO" ? "bg-emerald-600 hover:bg-emerald-700" : undefined}
            formAction={transicion}
          />
        </div>
      )}

      {secciones.includes("suspension") && !cerrado && (ACTIVOS_SIM.includes(caso.status) || suspendido) && (
        <div className="p-4 bg-card border border-border rounded-2xl space-y-2">
          <p className="text-xs font-bold text-slate-700">{suspendido ? "Caso suspendido" : "Pausa temporal"}</p>
          <CaseSuspensionControl caseId={caso.code} mode={suspendido ? "resume" : "suspend"} stage={caso.stage} stageLabel={mapStageToLabel(caso.stage)} formAction={transicion} />
        </div>
      )}

      {secciones.includes("retiro") && !cerrado && (
        <div className="p-4 bg-card border border-border rounded-2xl space-y-2">
          <p className="text-xs font-bold text-slate-700">Retiro voluntario o deserción</p>
          <WithdrawalModal
            caseId={caso.code}
            caseCode={caso.code}
            withdrawalStep={retiro}
            actions={{
              ensure: async () => ejecutar({ tipo: "iniciarRetiro" }),
              validate: async (taskId) => ejecutar({ tipo: "validar", activityKey: taskId }),
              returnStep: async (fd) => ejecutar({ tipo: "devolver", activityKey: String(fd.get("taskId")), nota: String(fd.get("feedback") ?? "") }),
              close: transicion,
              cancel: async () => {
                const r = ejecutar({ tipo: "cancelarRetiro" });
                return { ok: r.ok, message: r.ok ? "Retiro cancelado: el caso queda como estaba." : (r.texto ?? "No se pudo cancelar.") };
              },
            }}
          />
          {abandonoPA && ["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"].includes(abandonoPA.status) && (
            <button
              type="button"
              onClick={() =>
                ejecutar({ tipo: "como", rol: "PER", accion: { tipo: "completarAbandono", kind: "PA", contenido: contenidoDeEjemplo("FORMULARIO_ABANDONO_PA", estado.hoy) } })
              }
              className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-900 font-bold text-xs cursor-pointer"
            >
              🎭 Simular que el PER completa el formulario de abandono
            </button>
          )}
        </div>
      )}

      {secciones.includes("reasignar") && <Reasignar />}
      {secciones.includes("reloj") && <ControlReloj opciones={[1, 5, 10]} />}

      {caso.actividades.some((a) => ["CANCELADA", "ENVIADA"].includes(a.status)) && cerrado && (
        <div className="p-3 bg-card border border-border rounded-xl text-xs space-y-1">
          <p className="font-bold text-slate-700">Qué pasó con lo pendiente</p>
          {caso.actividades.map((a) => (
            <p key={a.activityKey} className="text-slate-600">
              {getStepByActivityKey(a.activityKey)?.title ?? a.activityKey}: <strong>{ESTADO_ACT[a.status] ?? a.status}</strong>
              {a.status === "CANCELADA" && a.eventos.at(-1)?.nota ? ` — ${a.eventos.at(-1)?.nota}` : ""}
            </p>
          ))}
        </div>
      )}

      {caso.historial.length > 0 && (
        <details className="p-3 bg-card border border-border rounded-xl text-xs">
          <summary className="font-bold text-slate-700 cursor-pointer">Historial del caso ({caso.historial.length})</summary>
          <ol className="mt-2 space-y-1 list-decimal pl-4 text-slate-600">
            {caso.historial.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ol>
        </details>
      )}
    </Envoltorio>
  );
}

const ESTADO_ACT: Record<string, string> = { CANCELADA: "Cancelada", ENVIADA: "Enviada", VALIDADA: "Validada", NO_APLICA: "No aplica", PENDIENTE: "Pendiente" };

const ACTIVOS_SIM: EstadoCaso[] = ["VINCULACION", "CONEXION", "FINALIZACION"];
