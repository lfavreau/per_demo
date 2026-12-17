// Contenido de ejemplo para "Simular que el PER envía…". Texto neutro e inventado: nunca datos reales.
import { RECOVERY_DOMAINS, getStepByActivityKey } from "@/lib/instrument-itinerary";

/** Lo mínimo para que el simulador acepte el envío de esa actividad, con el mismo formato que envían los formularios reales. */
export function contenidoDeEjemplo(activityKey: string, hoy: string): Record<string, unknown> {
  const paso = getStepByActivityKey(activityKey);
  if (paso?.contentTarget === "IAP_DOMAIN_MAP") {
    return {
      date: hoy,
      domains: RECOVERY_DOMAINS.map((d) => ({ recoveryDomainId: d, needs: "Texto de ejemplo", strengths: "Texto de ejemplo", importance: "MEDIO" })),
    };
  }
  if (paso?.contentTarget === "IAP_GOAL") {
    return { goals: [{ recoveryDomainId: RECOVERY_DOMAINS[0], objective: "Objetivo de ejemplo", resources: "Recursos de ejemplo", activities: "Actividades de ejemplo", targetWeek: 4 }] };
  }
  if (paso?.submissionMode === "EXTERNAL_LINK") return { url: "https://ejemplo.invalid/encuesta" };
  const valores: Record<string, unknown> = {};
  for (const campo of paso?.fields ?? []) valores[campo.key] = campo.type === "date" ? hoy : "Texto de ejemplo";
  return valores;
}
