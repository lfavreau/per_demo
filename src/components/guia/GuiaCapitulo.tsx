import Link from "next/link";
import type { CapituloGuia, GuiaDef } from "@/lib/guia/tipos";
import Explicacion from "./Explicacion";
import TextoConAyudas from "./TextoConAyudas";
import MarcarVista from "./MarcarVista";
import { AyudasProvider, InterruptorAyudas } from "./Tip";

interface Props {
  guia: GuiaDef;
  capitulo: CapituloGuia;
  anterior: CapituloGuia | null;
  siguiente: CapituloGuia | null;
  /** Contenido interactivo (sandbox y ejercicios) que se monta entre los párrafos y los errores comunes. */
  children?: React.ReactNode;
}

export default function GuiaCapitulo({ guia, capitulo, anterior, siguiente, children }: Props) {
  const indice = (
    <nav aria-label="Capítulos de la guía" className="space-y-0.5 max-h-[60vh] overflow-y-auto">
      {guia.capitulos.map((c) => (
        <Link
          key={c.id}
          href={`${guia.ruta}/${c.id}`}
          aria-current={c.id === capitulo.id ? "page" : undefined}
          className={`block px-2 py-1.5 rounded-lg ${
            c.id === capitulo.id ? "bg-indigo-50 text-indigo-700 font-bold" : "text-slate-600 hover:bg-secondary"
          }`}
        >
          <span className="text-slate-400 mr-1">{c.codigo}</span>
          {c.titulo}
        </Link>
      ))}
    </nav>
  );

  return (
    <AyudasProvider>
    <MarcarVista rol={guia.rol} capituloId={capitulo.id} activo={capitulo.ejercicioIds.length === 0} />
    <div className="flex flex-col lg:flex-row gap-6 pb-20 md:pb-0">
      <aside className="lg:w-60 shrink-0">
        {/* Celular: plegable. Escritorio: siempre visible y fijo al hacer scroll. */}
        <details className="lg:hidden bg-card border border-border rounded-2xl p-3 text-xs">
          <summary className="font-bold text-slate-800 cursor-pointer">Capítulos</summary>
          <div className="mt-2">{indice}</div>
        </details>
        <div className="hidden lg:block bg-card border border-border rounded-2xl p-3 text-xs sticky top-4">
          <p className="font-bold text-slate-800 mb-2">Capítulos</p>
          {indice}
        </div>
      </aside>

      <article className="flex-1 min-w-0 space-y-4">
        <header>
          <Link href={guia.ruta} className="text-[11px] text-indigo-600 font-semibold hover:underline">
            ← {guia.titulo}
          </Link>
          <h1 className="text-lg font-extrabold text-slate-900 mt-1">
            <span className="text-slate-400 mr-2">{capitulo.codigo}</span>
            {capitulo.titulo}
          </h1>
          <div className="mt-2">
            <InterruptorAyudas />
          </div>
        </header>

        <div className="space-y-3">
          {capitulo.bloques.map((b, i) => (
            <Explicacion key={i} variante={b.variante}>
              <TextoConAyudas texto={b.texto} />
            </Explicacion>
          ))}
        </div>

        {children}

        {capitulo.erroresComunes.length > 0 && (
          <section className="p-4 rounded-2xl border border-red-200 bg-red-50 text-xs text-red-900">
            <h2 className="font-bold mb-1">Errores comunes</h2>
            <ul className="list-disc pl-4 space-y-1">
              {capitulo.erroresComunes.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </section>
        )}

        {capitulo.resumen.length > 0 && (
          <section className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
            <h2 className="font-bold mb-1">En resumen</h2>
            <ul className="list-disc pl-4 space-y-1">
              {capitulo.resumen.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </section>
        )}

        <nav aria-label="Navegación entre capítulos" className="flex justify-between gap-3 pt-2">
          {anterior ? (
            <Link href={`${guia.ruta}/${anterior.id}`} className="px-3 py-2 rounded-xl border border-border bg-card text-xs font-semibold text-slate-700 hover:bg-secondary">
              ← {anterior.codigo} {anterior.titulo}
            </Link>
          ) : (
            <span />
          )}
          {siguiente && (
            <Link href={`${guia.ruta}/${siguiente.id}`} className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 text-right">
              {siguiente.codigo} {siguiente.titulo} →
            </Link>
          )}
        </nav>
      </article>
    </div>
    </AyudasProvider>
  );
}
