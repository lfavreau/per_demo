// Glosario generado desde las nomenclaturas y el catálogo reales: si la app cambia un nombre, la guía lo sigue.
import { STATUS_LABEL } from "@/components/shared/ActivityModal";
import { ITINERARY_CATALOG } from "@/lib/instrument-itinerary";
import { mapAlertTypeToLabel, mapCaseStatusToLabel, mapStageToLabel } from "@/lib/nomenclatures";

const ESTADOS_CASO = ["VINCULACION", "CONEXION", "FINALIZACION", "SUSPENDIDA", "EGRESO", "RETIRO_VOLUNTARIO", "DESERCION"];
const TIPOS_ALERTA = ["CASO_SIN_SESION", "TAREA_ATRASADA", "PER_NO_HABILITADO", "INSTRUMENTO_PENDIENTE_VALIDACION", "CASO_ETAPA_ESTANCADA"];
const ESTADOS_ACTIVIDAD: Record<string, string> = {
  PENDIENTE: "Aún no empiezas.",
  EN_CURSO: "Empezada (por ejemplo, con un borrador).",
  ENVIADA: "Enviada a coordinación, esperando revisión.",
  VALIDADA: "Coordinación la aprobó.",
  DEVUELTA: "Coordinación pidió correcciones: está en tus manos.",
  NO_APLICA: "Coordinación decidió que no corresponde (solo opcionales).",
  CANCELADA: "Quedó sin completar porque el caso se cerró.",
};

function Seccion({ titulo, filas }: { titulo: string; filas: Array<[string, string]> }) {
  return (
    <section className="space-y-1.5">
      <h3 className="font-bold text-xs text-slate-500 uppercase tracking-wider">{titulo}</h3>
      <dl className="grid gap-1.5 text-xs">
        {filas.map(([t, d]) => (
          <div key={t} className="p-2.5 bg-card border border-border rounded-xl">
            <dt className="font-bold text-slate-800">{t}</dt>
            {d && <dd className="text-slate-600 mt-0.5">{d}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function Glosario() {
  const catalogo = ITINERARY_CATALOG.filter((s) => s.triggerCondition !== "ON_WITHDRAWAL").map((s): [string, string] => [s.title, mapStageToLabel(s.stage)]);
  return (
    <div className="space-y-5" data-glosario>
      <Seccion titulo="Estados de un caso" filas={ESTADOS_CASO.map((e): [string, string] => [["VINCULACION", "CONEXION", "FINALIZACION"].includes(e) ? mapStageToLabel(e) : mapCaseStatusToLabel(e), ""])} />
      <Seccion titulo="Estados de una actividad" filas={Object.entries(ESTADOS_ACTIVIDAD).map(([k, d]): [string, string] => [STATUS_LABEL[k] ?? k, d])} />
      <Seccion titulo="Tipos de alerta" filas={TIPOS_ALERTA.map((t): [string, string] => [mapAlertTypeToLabel(t), ""])} />
      <Seccion titulo="Actividades del itinerario" filas={catalogo} />
    </div>
  );
}
