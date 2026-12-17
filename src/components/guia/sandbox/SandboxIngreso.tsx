"use client";

// Registro de ingresos de coordinación: nómina, estado de ingreso, asignación de PER y reingreso.
// Réplica visual de /coordinacion/candidatas (CandidateStatusSelect, AssignPerForm); mantener sincronizada.
// El formulario de reingreso es el real (ReentryFields).
import { useState } from "react";
import ReentryFields from "@/components/coordinator/ReentryFields";
import { ESTADOS_INGRESO, cuposUsados, type EstadoIngreso } from "@/lib/guia/ingreso";
import { mapCaseStatusToLabel } from "@/lib/nomenclatures";
import { useSandbox } from "../SandboxProvider";
import { Tip } from "../Tip";
import Envoltorio from "./Envoltorio";

export type SeccionIngreso = "nomina" | "asignar" | "registro";

export default function SandboxIngreso({ secciones = ["nomina", "asignar"], marco = true }: { secciones?: SeccionIngreso[]; marco?: boolean }) {
  const { estado, ejecutar } = useSandbox();
  const ingreso = estado.ingreso;
  const [candidataId, setCandidataId] = useState("");
  const [perId, setPerId] = useState("");
  const [alias, setAlias] = useState("");
  const [estadoNuevo, setEstadoNuevo] = useState<EstadoIngreso>("SELECCIONADA");
  if (!ingreso) return null;
  const esperandoPer = ingreso.candidatas.filter((c) => c.estado === "SELECCIONADA" && !c.casoCode);
  const usados = cuposUsados(ingreso);

  return (
    <Envoltorio marco={marco}>
      {secciones.includes("nomina") && (
        <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold text-slate-800">Nómina de personas</h4>
            <Tip texto="Los cupos son los lugares que tiene tu región en el programa. Cada caso activo ocupa uno; al cerrarse, se libera.">
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold cursor-help">
                Cupos: {usados} de {ingreso.cupoRegional}
              </span>
            </Tip>
          </div>
          <ul className="space-y-2">
            {ingreso.candidatas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-background border border-border rounded-xl">
                <span className="min-w-0">
                  <span className="font-bold text-slate-800">{c.alias}</span>
                  {c.casoCode && <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">{c.casoCode}</span>}
                  {c.casoAnteriorId && (
                    <span className="block text-[10px] text-slate-500">
                      Reingreso: retoma el caso {ingreso.casosCerrados.find((x) => x.id === c.casoAnteriorId)?.code}
                    </span>
                  )}
                  {c.refExterna && <span className="block text-[10px] text-slate-500">Reingreso: referencia externa «{c.refExterna}»</span>}
                </span>
                <Tip texto="Estado de ingreso: «Seleccionada» puede recibir un PER; «Lista de espera» aún no. Con PER asignado, el estado se administra desde el caso.">
                  <select
                    aria-label={`Estado de ingreso de ${c.alias}`}
                    value={c.estado}
                    onChange={(e) => ejecutar({ tipo: "ingreso", accion: { tipo: "cambiarEstado", id: c.id, estado: e.target.value } })}
                    className={`px-2 py-0.5 rounded-lg font-semibold text-[10px] border border-slate-200 cursor-pointer ${
                      c.estado === "SELECCIONADA" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {ESTADOS_INGRESO.map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.etiqueta}
                      </option>
                    ))}
                  </select>
                </Tip>
              </li>
            ))}
          </ul>
        </div>
      )}

      {secciones.includes("asignar") && (
        <div className="p-4 bg-card border border-border rounded-2xl text-xs space-y-3">
          <h4 className="font-bold text-slate-800">Asignar PER</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="space-y-1">
              <span className="block text-slate-500 font-bold uppercase tracking-wider text-[10px]">Persona acompañada</span>
              <select value={candidataId} onChange={(e) => setCandidataId(e.target.value)} className="w-full p-2.5 bg-background border border-border rounded-xl">
                <option value="">-- Seleccionar --</option>
                {ingreso.candidatas
                  .filter((c) => !c.casoCode)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.alias} ({c.estado === "SELECCIONADA" ? "Seleccionada" : "Lista de espera"})
                    </option>
                  ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-slate-500 font-bold uppercase tracking-wider text-[10px]">Acompañante PER</span>
              <select value={perId} onChange={(e) => setPerId(e.target.value)} className="w-full p-2.5 bg-background border border-border rounded-xl">
                <option value="">-- Seleccionar --</option>
                {estado.pers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => ejecutar({ tipo: "ingreso", accion: { tipo: "asignarPer", candidataId, perId } })}
              className="py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow cursor-pointer"
            >
              Asignar PER
            </button>
          </div>
          {esperandoPer.length === 0 && <p className="text-[10px] text-amber-600">No hay personas seleccionadas esperando PER.</p>}
        </div>
      )}

      {secciones.includes("registro") && (
        <form
          className="p-4 bg-card border border-border rounded-2xl text-xs space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            ejecutar({
              tipo: "ingreso",
              accion: {
                tipo: "registrarPersona",
                alias,
                estado: estadoNuevo,
                casoAnteriorId: String(fd.get("previousCaseId") ?? ""),
                refExterna: String(fd.get("previousCaseRef") ?? ""),
              },
            });
          }}
        >
          <h4 className="font-bold text-slate-800">Registrar una persona</h4>
          <input
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            aria-label="Alias"
            placeholder="Alias inventado (no escribas nombres ni RUN reales)"
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
          />
          <select
            value={estadoNuevo}
            onChange={(e) => setEstadoNuevo(e.target.value as EstadoIngreso)}
            aria-label="Estado de ingreso"
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
          >
            {ESTADOS_INGRESO.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
          <ReentryFields
            key={ingreso.candidatas.length}
            options={ingreso.casosCerrados.filter((x) => !x.vinculadoA).map((x) => ({ id: x.id, label: `${x.code} · ${mapCaseStatusToLabel(x.estado)}` }))}
          />
          <button type="submit" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer">
            Registrar persona
          </button>
        </form>
      )}
    </Envoltorio>
  );
}
