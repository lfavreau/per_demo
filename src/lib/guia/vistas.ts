// Traduce el estado del simulador a las formas de datos que esperan las pantallas reales (pura, sin React).
// El "taskId" de una actividad del sandbox es su activityKey.
import { getSequentialStepsForStage, getStepByActivityKey, type ItineraryStepDef } from "@/lib/instrument-itinerary";
import { mapStageToLabel } from "@/lib/nomenclatures";
import { alertasAbiertas, type AlertaSim, type ActividadSim, type CasoSim } from "./simulador";

export interface PasoVista {
  activityKey: string;
  title: string;
  stage: string;
  kind: "COMPLETED" | "CURRENT" | "UPCOMING";
  taskId?: string;
  status?: string;
  contentJson?: string | null;
  externalUrl?: string | null;
  submissionMode: "EXTERNAL_LINK" | "NATIVE_FORM";
  optional: boolean;
  reopened?: boolean;
  returnNote?: string | null;
}

const RESUELTAS = ["VALIDADA", "NO_APLICA"];

function aVista(paso: ItineraryStepDef, act: ActividadSim | undefined): PasoVista {
  const kind: PasoVista["kind"] = act && RESUELTAS.includes(act.status) ? "COMPLETED" : act ? "CURRENT" : "UPCOMING";
  const enlace = typeof act?.contenido?.url === "string" ? (act.contenido.url as string) : null;
  return {
    activityKey: paso.activityKey,
    title: paso.title,
    stage: paso.stage,
    kind,
    taskId: act?.activityKey,
    status: act?.status,
    contentJson: act?.contenido ? JSON.stringify(act.contenido) : null,
    externalUrl: enlace,
    submissionMode: paso.submissionMode,
    optional: paso.optional,
    reopened: kind === "CURRENT" && !!act?.reabierta,
    returnNote: act?.status === "DEVUELTA" ? (act.notaDevolucion ?? null) : null,
  };
}

/** Equivale a `getItineraryState().steps`: lo reabierto de etapas anteriores va primero (R25). */
export function pasosVista(caso: CasoSim): PasoVista[] {
  const arrastradas: PasoVista[] = [];
  for (const act of caso.actividades) {
    const paso = getStepByActivityKey(act.activityKey);
    if (!paso || paso.stage === caso.stage || paso.triggerCondition !== "SEQUENTIAL") continue;
    if (!act.reabierta || ["VALIDADA", "NO_APLICA", "CANCELADA"].includes(act.status)) continue;
    arrastradas.push(aVista(paso, act));
  }
  const propias = getSequentialStepsForStage(caso.stage).map((p) => aVista(p, caso.actividades.find((a) => a.activityKey === p.activityKey)));
  return [...arrastradas, ...propias];
}

export function retiroVista(caso: CasoSim) {
  const act = caso.actividades.find((a) => a.activityKey === "FORMULARIO_ABANDONO_PA") ?? caso.actividades.find((a) => a.activityKey === "FORMULARIO_ABANDONO_PER");
  if (!act) return null;
  return {
    activityKey: act.activityKey,
    taskId: act.activityKey,
    title: getStepByActivityKey(act.activityKey)?.title ?? act.activityKey,
    status: act.status,
    contentJson: act.contenido ? JSON.stringify(act.contenido) : null,
  };
}

export function etiquetaEtapa(caso: CasoSim): string {
  return mapStageToLabel(caso.stage);
}

/** Forma que usa AlertGroupsPanel (`AlertGroup` de alerts.service), sin importar el servicio. */
export interface GrupoAlertasVista {
  caseId: string | null;
  caseCode: string | null;
  alias: string | null;
  perName: string | null;
  stage: string | null;
  alerts: Array<{ id: string; type: string; severity: string; detail: string; createdAt: Date }>;
  worstSeverity: string;
  oldestAt: Date;
}

export function gruposAlertas(caso: CasoSim, nombrePer: string): GrupoAlertasVista[] {
  const abiertas: AlertaSim[] = alertasAbiertas(caso);
  if (abiertas.length === 0) return [];
  const fecha = (iso: string) => new Date(`${iso}T12:00:00Z`);
  return [
    {
      caseId: caso.code,
      caseCode: caso.code,
      alias: caso.alias,
      perName: nombrePer,
      stage: caso.stage,
      alerts: abiertas.map((a) => ({ id: a.id, type: a.type, severity: a.severity, detail: a.detalle, createdAt: fecha(a.creada) })),
      worstSeverity: abiertas[0].severity,
      oldestAt: fecha(abiertas.reduce((min, a) => (a.creada < min ? a.creada : min), abiertas[0].creada)),
    },
  ];
}
