// Progreso de la guía: solo ids de ejercicios logrados y de capítulos vistos, en localStorage (funciona sin internet).
// No toca las claves de borradores offline de los formularios reales.
import type { CapituloGuia } from "./tipos";

export const CLAVE_PROGRESO = "per-guia-progreso-v1";
export const EVENTO_PROGRESO = "per-guia-progreso";

const VACIO: ReadonlySet<string> = new Set();
let cacheRaw: string | null | undefined;
let cacheSet: ReadonlySet<string> = VACIO;

/** Id con el que se marca un capítulo sin ejercicios como visto. */
export const idVista = (rol: string, capituloId: string) => `vista:${rol}/${capituloId}`;

/** Lee el progreso. Devuelve siempre el mismo objeto mientras el contenido guardado no cambie (útil para useSyncExternalStore). */
export function leerProgreso(): ReadonlySet<string> {
  if (typeof window === "undefined") return VACIO;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CLAVE_PROGRESO);
  } catch {
    return cacheSet;
  }
  if (raw === cacheRaw) return cacheSet;
  cacheRaw = raw;
  try {
    const lista: unknown = raw ? JSON.parse(raw) : [];
    cacheSet = new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === "string") : []);
  } catch {
    cacheSet = VACIO;
  }
  return cacheSet;
}

function guardar(ids: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(CLAVE_PROGRESO, JSON.stringify([...ids]));
  } catch {
    // Sin almacenamiento (modo privado, cuota llena): el progreso solo dura la sesión.
  }
  window.dispatchEvent(new Event(EVENTO_PROGRESO));
}

export function marcarLogrado(id: string) {
  if (typeof window === "undefined") return;
  const actual = leerProgreso();
  if (actual.has(id)) return;
  guardar(new Set([...actual, id]));
}

export function reiniciarProgreso() {
  if (typeof window === "undefined") return;
  guardar(new Set());
}

export function suscribirseAlProgreso(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO_PROGRESO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO_PROGRESO, avisar);
  };
}

export function capituloLogrado(rol: string, capitulo: Pick<CapituloGuia, "id" | "ejercicioIds">, progreso: ReadonlySet<string>): boolean {
  if (capitulo.ejercicioIds.length === 0) return progreso.has(idVista(rol, capitulo.id));
  return capitulo.ejercicioIds.every((id) => progreso.has(id));
}

export function resumenProgreso(rol: string, capitulos: Pick<CapituloGuia, "id" | "ejercicioIds">[], progreso: ReadonlySet<string>) {
  const logrados = capitulos.filter((c) => capituloLogrado(rol, c, progreso)).length;
  return { logrados, total: capitulos.length, porcentaje: capitulos.length ? Math.round((logrados / capitulos.length) * 100) : 0 };
}
