// Registro de ingresos del sandbox: candidatas, estados de ingreso, asignación de PER y reingreso (R65-R67).
// Datos 100 % ficticios. Sin React ni Prisma.
import { falla } from "./regla";
import type { PerSim } from "./simulador";

export type EstadoIngreso = "SELECCIONADA" | "EN_ESPERA";

export interface CandidataSim {
  id: string;
  alias: string;
  estado: EstadoIngreso;
  /** Código del caso creado al asignar un PER. */
  casoCode?: string;
  perId?: string;
  /** Caso cerrado de la app al que se vincula el reingreso. */
  casoAnteriorId?: string;
  /** Referencia a un caso fuera de la app (sin nombre ni RUN). */
  refExterna?: string;
}

export interface CasoCerradoSim {
  id: string;
  code: string;
  estado: "EGRESO" | "RETIRO_VOLUNTARIO" | "DESERCION";
  /** Persona que ya retomó a partir de este caso. */
  vinculadoA?: string;
}

export interface IngresoSim {
  candidatas: CandidataSim[];
  casosCerrados: CasoCerradoSim[];
  cupoRegional: number;
  contador: number;
}

export type AccionIngreso =
  | { tipo: "cambiarEstado"; id: string; estado: string }
  | { tipo: "asignarPer"; candidataId: string; perId: string }
  | { tipo: "registrarPersona"; alias: string; estado: EstadoIngreso; casoAnteriorId?: string; refExterna?: string };

/** Un RUN chileno (12.345.678-9 o 12345678-9) no puede quedar en la referencia externa. */
const RUN = /\b\d{1,2}\.?\d{3}\.?\d{3}\s*-\s*[\dkK]\b/;
export const REF_EXTERNA_MAX = 120;

export function crearIngresoInicial(): IngresoSim {
  return {
    candidatas: [
      { id: "c1", alias: "Persona Ejemplo 1", estado: "EN_ESPERA" },
      { id: "c2", alias: "Persona Ejemplo 2", estado: "SELECCIONADA" },
      { id: "c3", alias: "Persona Ejemplo 3", estado: "SELECCIONADA" },
    ],
    casosCerrados: [
      { id: "x1", code: "PA-EJE-014", estado: "EGRESO" },
      { id: "x2", code: "PA-EJE-015", estado: "DESERCION" },
    ],
    cupoRegional: 6,
    contador: 3,
  };
}

export const ESTADOS_INGRESO: Array<{ valor: EstadoIngreso; etiqueta: string }> = [
  { valor: "SELECCIONADA", etiqueta: "Seleccionada" },
  { valor: "EN_ESPERA", etiqueta: "Lista de espera" },
];

/** Cupos usados: casos activos de la región (los ficticios que ya existían más los que se crean aquí). */
export const CUPOS_USADOS_INICIALES = 3;
export const cuposUsados = (i: IngresoSim) => CUPOS_USADOS_INICIALES + i.candidatas.filter((c) => c.casoCode).length;

/** Aplica una acción sobre el registro de ingresos (muta la copia que le pasa el reducer). */
export function aplicarIngreso(ing: IngresoSim, accion: AccionIngreso, pers: PerSim[], region: string): string {
  switch (accion.tipo) {
    case "cambiarEstado": {
      if (!accion.id || !ESTADOS_INGRESO.some((e) => e.valor === accion.estado)) falla("Estado de ingreso inválido.");
      const c = ing.candidatas.find((x) => x.id === accion.id) ?? falla("Persona no encontrada.");
      if (c.casoCode) falla("Ya tiene PER asignado; el estado se administra desde el caso.");
      c.estado = accion.estado as EstadoIngreso;
      return "Estado de ingreso actualizado.";
    }
    case "asignarPer": {
      if (!accion.candidataId || !accion.perId) falla("Selecciona la persona y el PER.");
      const c = ing.candidatas.find((x) => x.id === accion.candidataId) ?? falla("Candidata no encontrada");
      if (c.casoCode) falla("Esta persona ya tiene un PER asignado.");
      if (c.estado !== "SELECCIONADA") falla("Solo se puede asignar PER a personas en estado Seleccionada.");
      const per = pers.find((p) => p.id === accion.perId) ?? falla("PER no encontrado");
      if (!per.activo) falla("No se puede asignar acompañamiento a un PER inactivo");
      if (per.region !== region) falla("No autorizado para operar casos de esta región");
      ing.contador += 1;
      c.casoCode = `PA-EJE-${String(ing.contador).padStart(3, "0")}`;
      c.perId = per.id;
      return `PER asignado. Caso ${c.casoCode} creado.`;
    }
    case "registrarPersona": {
      const previa = (accion.casoAnteriorId ?? "").trim() || null;
      const ref = (accion.refExterna ?? "").trim().slice(0, REF_EXTERNA_MAX) || null;
      if (previa && ref) falla("Para el reingreso elige un caso de la app o escribe una referencia externa, no ambos.");
      if (ref && RUN.test(ref)) falla("La referencia del caso anterior no puede incluir un RUN. Usa un código o el año y el programa.");
      let previo: CasoCerradoSim | undefined;
      if (previa) {
        previo = ing.casosCerrados.find((x) => x.id === previa) ?? falla("El caso anterior no existe en el modo de trabajo actual.");
        if (previo.vinculadoA) falla(`El caso ${previo.code} ya tiene un reingreso registrado.`);
      }
      ing.contador += 1;
      const id = `c${ing.contador}`;
      ing.candidatas.push({
        id,
        alias: accion.alias.trim() || `Persona Ejemplo ${ing.contador}`,
        estado: accion.estado,
        casoAnteriorId: previa ?? undefined,
        refExterna: ref ?? undefined,
      });
      if (previo) previo.vinculadoA = id;
      return previo ? `Persona registrada como ingreso nuevo, vinculada al caso ${previo.code}.` : "Persona registrada.";
    }
  }
}
