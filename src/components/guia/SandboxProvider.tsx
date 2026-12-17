"use client";

// Estado del sandbox en memoria. NO llama server actions, ni fetch, ni Prisma: todo pasa por el simulador.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { crearEscenario, type EscenarioId } from "@/lib/guia/escenarios";
import { reducir, type AccionSim, type EstadoSandbox } from "@/lib/guia/simulador";

interface SandboxCtx {
  estado: EstadoSandbox;
  /** Aplica una acción y devuelve si salió bien (o el mensaje de error real). Sirve de acción inyectada para los componentes reales. */
  ejecutar: (accion: AccionSim) => { ok: boolean; texto?: string };
  reiniciar: () => void;
  /** Señales de interfaz (p. ej. "abrió el caso") que algunos ejercicios usan como meta. */
  senales: ReadonlySet<string>;
  senal: (id: string) => void;
}

const Ctx = createContext<SandboxCtx | null>(null);

export function useSandbox(): SandboxCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSandbox debe usarse dentro de <SandboxProvider>");
  return ctx;
}

export function SandboxProvider({ escenario, children }: { escenario: EscenarioId; children: React.ReactNode }) {
  const [estado, setEstado] = useState<EstadoSandbox>(() => crearEscenario(escenario));
  // El ref permite encadenar acciones en el mismo evento (p. ej. dos clics seguidos) sin perder ninguna.
  const actual = useRef(estado);

  const ejecutar = useCallback((accion: AccionSim) => {
    const siguiente = reducir(actual.current, accion);
    actual.current = siguiente;
    setEstado(siguiente);
    return siguiente.resultado;
  }, []);

  const [senales, setSenales] = useState<ReadonlySet<string>>(new Set());
  const senal = useCallback((id: string) => setSenales((prev) => (prev.has(id) ? prev : new Set(prev).add(id))), [setSenales]);

  const reiniciar = useCallback(() => {
    const nuevo = crearEscenario(escenario);
    actual.current = nuevo;
    setEstado(nuevo);
    setSenales(new Set());
  }, [escenario, setSenales]);

  const valor = useMemo(() => ({ estado, ejecutar, reiniciar, senales, senal }), [estado, ejecutar, reiniciar, senales, senal]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
