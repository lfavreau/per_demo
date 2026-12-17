import { GUIA_COORD } from "./contenido-coord";
import { GUIA_PER } from "./contenido-per";
import type { GuiaDef, RolGuia } from "./tipos";

export function getGuia(rol: RolGuia): GuiaDef {
  return rol === "per" ? GUIA_PER : GUIA_COORD;
}

export function getCapitulo(rol: RolGuia, id: string) {
  const guia = getGuia(rol);
  const indice = guia.capitulos.findIndex((c) => c.id === id);
  if (indice === -1) return null;
  return {
    guia,
    capitulo: guia.capitulos[indice],
    anterior: guia.capitulos[indice - 1] ?? null,
    siguiente: guia.capitulos[indice + 1] ?? null,
  };
}
