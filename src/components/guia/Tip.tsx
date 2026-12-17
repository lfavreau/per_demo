"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

// Tooltip accesible sin librerías. Escritorio: hover y foco de teclado. Celular: toque (se cierra al tocar fuera o con Esc).
// "Mostrar todas las ayudas" los abre a la vez y los numera.

interface AyudasCtx {
  todas: boolean;
  setTodas: (v: boolean) => void;
  /** Alguna ayuda se abrió con mouse, teclado o toque (lo usa el ejercicio P0/C0). */
  ayudaAbierta: boolean;
  avisarApertura: () => void;
  registrar: (id: string) => () => void;
  numeroDe: (id: string) => number;
  total: number;
}

const CtxPorDefecto: AyudasCtx = {
  todas: false,
  setTodas: () => {},
  ayudaAbierta: false,
  avisarApertura: () => {},
  registrar: () => () => {},
  numeroDe: () => 0,
  total: 0,
};

const AyudasContext = createContext<AyudasCtx>(CtxPorDefecto);

export function useAyudas() {
  return useContext(AyudasContext);
}

export function AyudasProvider({ children }: { children: React.ReactNode }) {
  const [todas, setTodas] = useState(false);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [ids, setIds] = useState<string[]>([]);

  const registrar = useCallback((id: string) => {
    setIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    return () => setIds((prev) => prev.filter((x) => x !== id));
  }, []);
  const avisarApertura = useCallback(() => setAyudaAbierta(true), []);

  const valor = useMemo<AyudasCtx>(
    () => ({
      todas,
      setTodas,
      ayudaAbierta,
      avisarApertura,
      registrar,
      numeroDe: (id) => ids.indexOf(id) + 1,
      total: ids.length,
    }),
    [todas, ayudaAbierta, avisarApertura, registrar, ids]
  );
  return <AyudasContext.Provider value={valor}>{children}</AyudasContext.Provider>;
}

/** Interruptor "Mostrar todas las ayudas" del capítulo. */
export function InterruptorAyudas() {
  const { todas, setTodas, total } = useAyudas();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={todas}
      onClick={() => setTodas(!todas)}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[11px] font-semibold transition ${
        todas ? "bg-indigo-600 text-white border-indigo-700" : "bg-white text-slate-700 border-border hover:bg-secondary"
      }`}
    >
      <span aria-hidden>{todas ? "👁️" : "💬"}</span>
      Mostrar todas las ayudas{total > 0 ? ` (${total})` : ""}
    </button>
  );
}

interface TipProps {
  texto: string;
  children: React.ReactElement<{ "aria-describedby"?: string }>;
  /** Clases extra para el contenedor (por defecto, en línea). */
  className?: string;
}

const MARGEN = 8;

export function Tip({ texto, children, className = "" }: TipProps) {
  const { todas, registrar, numeroDe, avisarApertura } = useAyudas();
  const id = useId();
  const raiz = useRef<HTMLSpanElement>(null);
  const globo = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [foco, setFoco] = useState(false);
  const [toque, setToque] = useState(false);
  const [dx, setDx] = useState(0);
  const [abajo, setAbajo] = useState(false);
  const visible = hover || foco || toque || todas;
  const numero = numeroDe(id);

  useEffect(() => registrar(id), [registrar, id]);

  useEffect(() => {
    if (visible) avisarApertura();
  }, [visible, avisarApertura]);

  // Cierra con Esc y al tocar fuera.
  useEffect(() => {
    if (!toque && !hover && !foco) return;
    const alTocarFuera = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setToque(false);
    };
    const alTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setToque(false);
        setHover(false);
      }
    };
    document.addEventListener("pointerdown", alTocarFuera);
    document.addEventListener("keydown", alTecla);
    return () => {
      document.removeEventListener("pointerdown", alTocarFuera);
      document.removeEventListener("keydown", alTecla);
    };
  }, [toque, hover, foco]);

  // Mantiene el globo dentro de la pantalla y sin tapar el elemento que explica.
  useLayoutEffect(() => {
    if (!visible || !globo.current || !raiz.current) return;
    const g = globo.current.getBoundingClientRect();
    const r = raiz.current.getBoundingClientRect();
    const naturalIzq = g.left - dx;
    const naturalDer = g.right - dx;
    let nuevo = 0;
    if (naturalIzq < MARGEN) nuevo = MARGEN - naturalIzq;
    else if (naturalDer > window.innerWidth - MARGEN) nuevo = window.innerWidth - MARGEN - naturalDer;
    if (nuevo !== dx) setDx(nuevo);
    // Arriba por defecto; abajo si no cabe.
    const alto = g.height + 6;
    setAbajo(r.top - alto < MARGEN && window.innerHeight - r.bottom > alto);
  }, [visible, dx, texto]);

  const hijo = React.cloneElement(children, { "aria-describedby": id });

  return (
    <span
      ref={raiz}
      className={`relative inline-flex ${className}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHover(false)}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") setToque((v) => !v);
      }}
      onFocus={() => setFoco(true)}
      onBlur={() => setFoco(false)}
    >
      {hijo}
      {numero > 0 && todas && (
        <span
          aria-hidden
          className="absolute -top-2 -left-2 z-20 w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center pointer-events-none"
        >
          {numero}
        </span>
      )}
      <span
        ref={globo}
        id={id}
        role="tooltip"
        hidden={!visible}
        style={{ transform: `translateX(calc(-50% + ${dx}px))` }}
        className={`absolute left-1/2 z-30 w-max max-w-[240px] pointer-events-none bg-slate-900 text-white text-[11px] font-normal leading-snug text-left rounded-lg px-2.5 py-1.5 shadow-lg ${
          (abajo || (todas && numero % 2 === 0)) ? "top-full mt-1.5" : "bottom-full mb-1.5"
        }`}
      >
        {todas && numero > 0 ? `${numero}. ` : ""}
        {texto}
      </span>
    </span>
  );
}

/** Círculo "?" pequeño junto a un elemento. */
function Punto({ texto, className = "" }: { texto: string; className?: string }) {
  return (
    <Tip texto={texto} className={className}>
      <button
        type="button"
        aria-label="Ayuda"
        className="w-4 h-4 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold leading-none flex items-center justify-center hover:bg-indigo-100 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        ?
      </button>
    </Tip>
  );
}
Tip.Punto = Punto;

export default Tip;
