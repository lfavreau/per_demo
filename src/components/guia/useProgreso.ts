"use client";

import { useSyncExternalStore } from "react";
import { leerProgreso, suscribirseAlProgreso } from "@/lib/guia/progreso";

const VACIO: ReadonlySet<string> = new Set();

/** Progreso guardado en este dispositivo. En el servidor y en el primer render llega vacío. */
export function useProgreso(): ReadonlySet<string> {
  return useSyncExternalStore(suscribirseAlProgreso, leerProgreso, () => VACIO);
}
