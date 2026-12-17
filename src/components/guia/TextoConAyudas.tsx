import { Tip } from "./Tip";

/**
 * Texto con ayudas en línea: «[[palabra|explicación]]» se muestra como «palabra» subrayada con punto y,
 * al tocarla, abre la explicación. Todo lo demás es texto normal.
 */
export default function TextoConAyudas({ texto }: { texto: string }) {
  const partes = texto.split(/(\[\[[^\]|]+\|[^\]]+\]\])/g);
  return (
    <>
      {partes.map((p, i) => {
        const m = /^\[\[([^\]|]+)\|([^\]]+)\]\]$/.exec(p);
        if (!m) return p;
        return (
          <Tip key={i} texto={m[2]}>
            <span tabIndex={0} className="underline decoration-dotted decoration-indigo-400 underline-offset-2 cursor-help font-semibold">
              {m[1]}
            </span>
          </Tip>
        );
      })}
    </>
  );
}

/** Quita el marcado de ayudas: para búsquedas y pruebas que leen el texto plano. */
export const textoPlano = (texto: string) => texto.replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, "$1");
