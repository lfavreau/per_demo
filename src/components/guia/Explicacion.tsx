import type { VarianteBloque } from "@/lib/guia/tipos";

const ESTILOS: Record<VarianteBloque, { caja: string; icono: string; etiqueta: string }> = {
  info: { caja: "bg-white border-border text-slate-700", icono: "💡", etiqueta: "Para tener en cuenta" },
  ojo: { caja: "bg-amber-50 border-amber-200 text-amber-900", icono: "⚠️", etiqueta: "Ojo" },
  regla: { caja: "bg-indigo-50 border-indigo-200 text-indigo-900", icono: "📏", etiqueta: "Regla del programa" },
};

export default function Explicacion({ variante = "info", children }: { variante?: VarianteBloque; children: React.ReactNode }) {
  const e = ESTILOS[variante];
  return (
    <div className={`p-4 rounded-2xl border text-xs leading-relaxed ${e.caja}`}>
      <p className="font-bold text-[10px] uppercase tracking-wide mb-1 opacity-70">
        <span aria-hidden>{e.icono}</span> {e.etiqueta}
      </p>
      <div>{children}</div>
    </div>
  );
}
