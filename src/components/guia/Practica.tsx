"use client";

// Ejercicios de un capítulo: elige uno, trabaja en su sandbox y se marca como logrado al cumplir la meta.
import { useEffect, useState } from "react";
import { EJERCICIOS, ejerciciosDeCapitulo, type EjercicioDef, type SandboxId } from "@/lib/guia/ejercicios";
import { marcarLogrado } from "@/lib/guia/progreso";
import type { RolGuia } from "@/lib/guia/tipos";
import { SandboxProvider, useSandbox } from "./SandboxProvider";
import LineaDeTiempoEstados from "./sandbox/LineaDeTiempoEstados";
import Marco from "./sandbox/Marco";
import SandboxAccionesFase from "./sandbox/SandboxAccionesFase";
import SandboxAgenda from "./sandbox/SandboxAgenda";
import SandboxAlertas from "./sandbox/SandboxAlertas";
import SandboxEtapaPer from "./sandbox/SandboxEtapaPer";
import SandboxHistorial from "./sandbox/SandboxHistorial";
import SandboxIngreso from "./sandbox/SandboxIngreso";
import SandboxSupervisiones from "./sandbox/SandboxSupervisiones";
import SandboxValidacionCoord from "./sandbox/SandboxValidacionCoord";
import { useProgreso } from "./useProgreso";

function LineaConSenal() {
  const { senal } = useSandbox();
  return (
    <Marco mostrarFecha={false}>
      <LineaDeTiempoEstados onSeleccion={(id) => senal(`estado:${id}`)} />
    </Marco>
  );
}

function Sandbox({ id }: { id: SandboxId }) {
  switch (id) {
    case "etapa-per":
      return <SandboxEtapaPer />;
    case "agenda":
      return <SandboxAgenda />;
    case "historial":
      return <SandboxHistorial />;
    case "validacion":
      return <SandboxValidacionCoord />;
    case "fase-etapa":
      return <SandboxAccionesFase secciones={["etapa"]} />;
    case "fase-suspension":
      return <SandboxAccionesFase secciones={["suspension", "reloj"]} />;
    case "fase-retiro":
      return <SandboxAccionesFase secciones={["retiro"]} />;
    case "fase-reasignar":
      return <SandboxAccionesFase secciones={["reasignar"]} />;
    case "alertas":
      return <SandboxAlertas />;
    case "ingreso-nomina":
      return <SandboxIngreso secciones={["nomina", "asignar"]} />;
    case "ingreso-registro":
      return <SandboxIngreso secciones={["registro", "nomina"]} />;
    case "linea-estados":
      return <LineaConSenal />;
    case "supervisiones":
      return <SandboxSupervisiones />;
    case "recorrido-per":
      return (
        <Marco>
          <SandboxEtapaPer marco={false} />
          <SandboxAccionesFase marco={false} secciones={["etapa"]} />
        </Marco>
      );
    case "recorrido-coord":
      return (
        <Marco>
          <SandboxValidacionCoord marco={false} />
          <SandboxAccionesFase marco={false} secciones={["etapa"]} />
        </Marco>
      );
  }
}

/** Enunciado + verificación de la meta. Va dentro del SandboxProvider para ver el estado. */
function Enunciado({ def }: { def: EjercicioDef }) {
  const { estado, senales } = useSandbox();
  const progreso = useProgreso();
  const [pistas, setPistas] = useState(false);
  const cumple = def.meta(estado, senales);
  const logrado = cumple || progreso.has(def.id);

  useEffect(() => {
    if (cumple) marcarLogrado(def.id);
  }, [cumple, def.id]);

  return (
    <div className={`p-4 rounded-2xl border text-xs space-y-2 ${logrado ? "bg-emerald-50 border-emerald-200" : "bg-card border-border"}`}>
      <p className="font-bold text-slate-800">
        {logrado ? "✓ " : "🎯 "}
        {def.titulo}
      </p>
      <p className="text-slate-700 leading-relaxed">{def.enunciado}</p>
      {logrado ? (
        <p className="font-bold text-emerald-700">✓ Ejercicio logrado</p>
      ) : (
        def.pistas.length > 0 && (
          <div>
            <button type="button" onClick={() => setPistas((v) => !v)} className="font-bold text-indigo-700 underline cursor-pointer">
              {pistas ? "Ocultar pistas" : "Ver pistas"}
            </button>
            {pistas && (
              <ul className="list-disc pl-4 mt-1 text-slate-600 space-y-0.5">
                {def.pistas.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        )
      )}
    </div>
  );
}

export default function PracticaCapitulo({ rol, capituloId }: { rol: RolGuia; capituloId: string }) {
  const lista = ejerciciosDeCapitulo(rol, capituloId);
  const progreso = useProgreso();
  const [indice, setIndice] = useState(0);
  const def = lista[indice];
  if (!def) return null;

  return (
    <section className="space-y-3" aria-label="Práctica del capítulo">
      <h2 className="font-extrabold text-sm text-slate-800">Práctica</h2>
      {lista.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-2 text-xs">
          {lista.map((x, i) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={i === indice}
              onClick={() => setIndice(i)}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${i === indice ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 border-border"}`}
            >
              {progreso.has(x.id) ? "✓ " : ""}Ejercicio {i + 1}
            </button>
          ))}
        </div>
      )}
      {/* key: cada ejercicio parte de su escenario y no arrastra el estado del anterior. */}
      <SandboxProvider key={def.id} escenario={def.escenario}>
        <Enunciado def={def} />
        <Sandbox id={def.sandbox} />
      </SandboxProvider>
    </section>
  );
}

export const IDS_EJERCICIOS = EJERCICIOS.map((e) => e.id);
