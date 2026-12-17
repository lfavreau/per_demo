/**
 * Estados de cierre de un caso y reglas compartidas sobre casos cerrados.
 *
 * Un caso cerrado (egreso, retiro voluntario o deserción) no vuelve a una etapa activa: si la persona
 * retoma, se registra un ingreso nuevo y se vincula (opcionalmente) a su caso anterior.
 */
export const CLOSED_CASE_STATUSES = ["EGRESO", "RETIRO_VOLUNTARIO", "DESERCION"] as const;

export function isCaseClosed(status: string | null | undefined): boolean {
  return !!status && (CLOSED_CASE_STATUSES as readonly string[]).includes(status);
}

export const CLOSED_CASE_MESSAGE = "El caso está cerrado: no admite nuevos registros.";

export const SUSPENDED_CASE_MESSAGE =
  "El caso está suspendido: no admite nuevos registros hasta que coordinación lo retome.";

export const CLOSED_CASE_TRANSITION_MESSAGE =
  "El caso está cerrado y no puede volver a una etapa activa. Si la persona retoma, regístrala como un nuevo ingreso y vincúlala a este caso.";

/** Nota que queda en el historial de cada actividad cancelada al cerrar el caso. */
export const CLOSURE_TASK_NOTE: Record<string, string> = {
  EGRESO: "Cerrada por egreso",
  RETIRO_VOLUNTARIO: "Cerrada por retiro",
  DESERCION: "Cerrada por deserción",
};
export const CLOSURE_TASK_NOTE_PREFIX = "Cerrada por ";

/**
 * Estados de actividad que se conservan al cerrar un caso: lo enviado sigue a la espera de que
 * coordinación lo valide o devuelva; lo validado, cancelado o "no aplica" ya está resuelto.
 * Todo lo demás (pendiente, en curso, devuelta, atrasada) es trabajo que el PER ya no podrá hacer.
 */
export const TASK_STATUSES_KEPT_ON_CLOSE = ["ENVIADA", "EN_REVISION", "VALIDADA", "CANCELADA", "NO_APLICA"];

/** Día calendario (AAAA-MM-DD) en Chile, para comparar la fecha de una sesión con la del cierre. */
export function chileDay(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
}
