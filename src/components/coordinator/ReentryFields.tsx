"use client";

import { useState } from "react";

export interface ReentryOption {
  id: string;
  label: string;
}

interface ReentryFieldsProps {
  /** Casos cerrados de la región que se pueden elegir como caso anterior. */
  options: ReentryOption[];
  defaultCaseId?: string | null;
  defaultRef?: string | null;
  /** Opción del caso guardado que ya no figura en `options` (p. ej. al editar). */
  currentOption?: ReentryOption | null;
}

/**
 * Sección opcional "Reingreso" del registro de una persona: vincula su acompañamiento anterior, ya sea un caso
 * cerrado de la app o una referencia a un caso fuera de la app o anterior a ella. Vacío = sin vínculo.
 */
export default function ReentryFields({ options, defaultCaseId = null, defaultRef = null, currentOption = null }: ReentryFieldsProps) {
  const [mode, setMode] = useState<"NONE" | "APP" | "EXTERNAL">(defaultCaseId ? "APP" : defaultRef ? "EXTERNAL" : "NONE");
  const allOptions = currentOption && !options.some((o) => o.id === currentOption.id) ? [currentOption, ...options] : options;

  return (
    <fieldset className="space-y-2">
      <input type="hidden" name="reentrySection" value="1" />
      <legend className="block text-slate-500 mb-1 font-bold text-[10px] uppercase">Reingreso (opcional)</legend>
      <select
        aria-label="¿Tuvo un acompañamiento anterior?"
        value={mode}
        onChange={(e) => setMode(e.target.value as typeof mode)}
        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
      >
        <option value="NONE">Sin acompañamiento anterior registrado</option>
        <option value="APP">Retoma un caso cerrado de la app</option>
        <option value="EXTERNAL">Retoma un caso fuera de la app o anterior a ella</option>
      </select>
      {mode === "APP" && (
        <select
          name="previousCaseId"
          aria-label="Caso anterior"
          defaultValue={defaultCaseId ?? ""}
          required
          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
        >
          <option value="" disabled>
            {allOptions.length ? "Elige el caso anterior" : "No hay casos cerrados disponibles"}
          </option>
          {allOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {mode === "EXTERNAL" && (
        <>
          <input
            type="text"
            name="previousCaseRef"
            aria-label="Referencia del caso anterior"
            defaultValue={defaultRef ?? ""}
            required
            maxLength={120}
            placeholder="Ej.: código anterior, o año y programa (sin nombre ni RUT)"
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
          />
          <p className="text-[10px] text-slate-400">No escribas nombre ni RUT: solo un código o una referencia general.</p>
        </>
      )}
    </fieldset>
  );
}
