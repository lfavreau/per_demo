"use client";

// Réplica de /per/casos/[caseId]/etapa (la pantalla de trabajo del PER), armada con los mismos componentes reales
// y acciones simuladas. Mantener sincronizada con src/app/(per)/per/casos/[caseId]/etapa/page.tsx.
import type { logSessionAction } from "@/app/actions/per";
import NativeInstrumentForm from "@/components/per/NativeInstrumentForm";
import RegistroAcompanamientoForm from "@/components/per/RegistroAcompanamientoForm";
import StageItineraryBoard from "@/components/per/StageItineraryBoard";
import ModalButton from "@/components/shared/ModalButton";
import { isCaseClosed, CLOSED_CASE_MESSAGE } from "@/lib/case-status";
import { RECOVERY_DOMAINS, getStepByActivityKey } from "@/lib/instrument-itinerary";
import { MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";
import { formatCaseLabel, formatStageHeading } from "@/lib/nomenclatures";
import { PERS_SIM, formatoDia } from "@/lib/guia/simulador";
import { pasosVista, retiroVista } from "@/lib/guia/vistas";
import { useSandbox } from "../SandboxProvider";
import { Tip } from "../Tip";
import Envoltorio from "./Envoltorio";
import PanelCoordinacionSimulada from "./PanelCoordinacionSimulada";

const TONO: Record<string, string> = {
  ENVIADA: "bg-amber-100 text-amber-800",
  VALIDADA: "bg-emerald-100 text-emerald-800",
  DEVUELTA: "bg-rose-100 text-rose-800",
};

export default function SandboxEtapaPer({ marco = true, conPanelCoordinacion = true }: { marco?: boolean; conPanelCoordinacion?: boolean }) {
  const { estado, ejecutar } = useSandbox();
  const { caso } = estado;
  const nombrePer = PERS_SIM.find((p) => p.id === caso.perActual)?.nombre ?? caso.perActual;
  const suspendido = caso.status === "SUSPENDIDA";
  const cerrado = isCaseClosed(caso.status);
  const retiro = retiroVista(caso);
  const abandonoKey = retiro?.activityKey;
  const validadas = caso.bitacoras.filter((b) => b.status === "VALIDADA").length;
  const intermedia = caso.actividades.find((a) => a.activityKey === "ACTIVIDAD_5_INTERMEDIA");

  const resultado = (r: { ok: boolean; texto?: string }) => (r.ok ? { success: true } : { error: r.texto });

  const enviar = async (taskId: string, valores: Record<string, unknown>) =>
    resultado(ejecutar({ tipo: "enviarActividad", activityKey: taskId, contenido: valores }));
  const borrador = (taskId: string, valores: Record<string, unknown>) => ejecutar({ tipo: "guardarBorrador", activityKey: taskId, contenido: valores });
  const enviarAbandono = async (taskId: string, valores: Record<string, unknown>) =>
    resultado(ejecutar({ tipo: "completarAbandono", kind: taskId.endsWith("_PER") ? "PER" : "PA", contenido: valores }));

  const registrar: typeof logSessionAction = async (datos) => {
    const r = ejecutar({
      tipo: "registrarBitacora",
      fecha: datos.date,
      ambitos: datos.recoveryDomainId ? [datos.recoveryDomainId] : [],
      asistencia: datos.attendance === "NO_REALIZADA" ? "NO_REALIZADA" : "REALIZADA",
    });
    return (r.ok ? { success: true } : { error: r.texto }) as Awaited<ReturnType<typeof logSessionAction>>;
  };

  return (
    <Envoltorio marco={marco}>
      {cerrado && (
        <div className="p-4 bg-slate-100 border border-slate-300 rounded-2xl text-xs">
          <p className="font-bold text-slate-800">🔒 Caso cerrado</p>
          <p className="text-slate-600 mt-0.5">Este caso terminó. Puedes revisar su historial, pero ya no se registran bitácoras ni actividades.</p>
        </div>
      )}

      {retiro && !cerrado && retiro.status !== "VALIDADA" && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-3 text-xs">
          <div>
            <p className="font-bold text-amber-900">⚠️ Coordinación inició el retiro de esta persona</p>
            <p className="text-amber-800 mt-0.5">
              {retiro.status === "ENVIADA"
                ? "Ya enviaste el formulario de abandono; coordinación lo está revisando."
                : "Completa el formulario de abandono para que coordinación pueda registrar la salida."}
            </p>
          </div>
          {retiro.status !== "ENVIADA" && (
            <ModalButton
              label="📋 Completar formulario de abandono"
              title={retiro.title}
              buttonClassName="py-2 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              <NativeInstrumentForm
                taskId={retiro.taskId}
                caseId={caso.code}
                title={retiro.title}
                contentTarget="TASK_JSON"
                fields={getStepByActivityKey(abandonoKey!)?.fields ?? []}
                existingContentJson={retiro.contentJson}
                sandbox
                submitAction={enviarAbandono}
              />
            </ModalButton>
          )}
        </div>
      )}

      {suspendido && (
        <div className="p-4 bg-slate-100 border border-slate-300 rounded-2xl text-xs">
          <p className="font-bold text-slate-800">⏸️ Caso suspendido por coordinación</p>
          <p className="text-slate-600 mt-0.5">
            Está en pausa: no se registran bitácoras ni actividades hasta que coordinación lo retome. Puedes revisar el historial.
          </p>
        </div>
      )}

      {!suspendido && !cerrado && (
        <StageItineraryBoard
          caseId={caso.code}
          caseCode={formatCaseLabel(caso.code, caso.alias)}
          stageLabel={formatStageHeading(caso.stage)}
          stageKey={caso.stage}
          metaLine={`${nombrePer} · Caso ficticio de práctica`}
          steps={pasosVista(caso)}
          domainPriorities={Object.fromEntries(RECOVERY_DOMAINS.map((d) => [d, "MEDIA"]))}
          sandbox
          submitAction={enviar}
          linkAction={async (taskId, url) => resultado(ejecutar({ tipo: "enviarActividad", activityKey: taskId, contenido: { url } }))}
          onDraftSaved={borrador}
        />
      )}

      {caso.stage === "CONEXION" && !suspendido && !cerrado && (
        <div className="space-y-3">
          <div className="p-4 bg-card border border-border rounded-2xl text-xs flex flex-wrap gap-2 items-center justify-between">
            <h4 className="font-bold text-slate-500">Registro de Acompañamiento ({caso.bitacoras.length} registrados)</h4>
            <Tip texto={`Con ${MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION} bitácoras validadas por coordinación se habilita la evaluación intermedia. Las que solo están enviadas no cuentan.`}>
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold cursor-help">
                Validadas: {validadas} de {MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION}
              </span>
            </Tip>
            {intermedia && <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">✓ Evaluación intermedia habilitada</span>}
          </div>
          <RegistroAcompanamientoForm
            caseId={caso.code}
            caseCode={caso.code}
            domains={[...RECOVERY_DOMAINS]}
            goals={[]}
            nextSessionNumber={caso.bitacoras.length + 1}
            logAction={registrar}
            sandbox
            defaultDate={estado.hoy}
          />
          {caso.bitacoras.length > 0 && (
            <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-2">
              <h4 className="font-bold text-sm text-slate-800">Últimos Registros</h4>
              {caso.bitacoras.slice(-5).reverse().map((b) => (
                <div key={b.id} className="flex items-center justify-between p-2 bg-white border border-slate-200 rounded-xl">
                  <span className="text-slate-600">
                    Sesión #{b.numero} · {formatoDia(b.fecha)}
                  </span>
                  <span className={`px-2 py-0.5 rounded font-bold text-[9px] ${TONO[b.status]}`}>{b.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(suspendido || cerrado) && (
        <div className="p-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 text-xs space-y-2">
          <p className="font-bold text-indigo-900">🎭 Zona de práctica</p>
          <p className="text-indigo-800">
            En la app real, la pantalla ya no te muestra el formulario. Pero si la tenías abierta de antes (o sincronizas un borrador sin conexión), el sistema también te frena. Pruébalo:
          </p>
          <button
            type="button"
            onClick={() => ejecutar({ tipo: "registrarBitacora" })}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
          >
            Intentar registrar una bitácora igual
          </button>
          {cerrado && <p className="text-slate-500">Mensaje esperado: «{CLOSED_CASE_MESSAGE}»</p>}
        </div>
      )}

      {conPanelCoordinacion && <PanelCoordinacionSimulada />}
    </Envoltorio>
  );
}
