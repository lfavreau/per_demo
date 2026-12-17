"use client";

import { useEffect } from "react";
import { idVista, marcarLogrado } from "@/lib/guia/progreso";

/** Un capítulo sin ejercicios cuenta como logrado al abrirlo. */
export default function MarcarVista({ rol, capituloId, activo }: { rol: string; capituloId: string; activo: boolean }) {
  useEffect(() => {
    if (activo) marcarLogrado(idVista(rol, capituloId));
  }, [rol, capituloId, activo]);
  return null;
}
