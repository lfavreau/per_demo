import type { ReactNode } from "react";
import Glosario from "./Glosario";
import PracticaAyudas from "./PracticaAyudas";
import PracticaCapitulo from "./Practica";
import { SandboxProvider } from "./SandboxProvider";
import SandboxAccionesFase from "./sandbox/SandboxAccionesFase";
import { ejerciciosDeCapitulo } from "@/lib/guia/ejercicios";
import type { RolGuia } from "@/lib/guia/tipos";

// Contenido interactivo de cada capítulo: P0/C0 (ayudas), glosarios, la réplica del detalle del caso y,
// para el resto, los ejercicios definidos en lib/guia/ejercicios.ts.
function DetalleCaso() {
  return (
    <SandboxProvider escenario="conexion-lista">
      <SandboxAccionesFase secciones={[]} />
    </SandboxProvider>
  );
}

export function getInteractivo(rol: string, capituloId: string): ReactNode {
  if (capituloId === "bienvenida") return <PracticaAyudas ejercicioId={rol === "per" ? "per/p0-ayudas" : "coord/c0-ayudas"} />;
  if (capituloId === "preguntas-y-glosario") return <Glosario />;
  if (rol === "coordinacion" && capituloId === "detalle-del-caso") return <DetalleCaso />;
  if (ejerciciosDeCapitulo(rol as RolGuia, capituloId).length > 0) return <PracticaCapitulo rol={rol as RolGuia} capituloId={capituloId} />;
  return null;
}
