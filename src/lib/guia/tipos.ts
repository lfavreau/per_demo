// Tipos del contenido de la guía interactiva. Son datos puros: sin React, sin Prisma.

export type RolGuia = "per" | "coordinacion";

/** "info" = explicación, "ojo" = cuidado, "regla" = regla del programa que sale del código. */
export type VarianteBloque = "info" | "ojo" | "regla";

export interface BloqueGuia {
  variante: VarianteBloque;
  texto: string;
}

export interface CapituloGuia {
  /** Parte final de la URL: /guia/<rol>/<id>. */
  id: string;
  /** "P4", "C9"… para citarlo en el índice. */
  codigo: string;
  titulo: string;
  /** (a) Para qué sirve, en una o dos frases. */
  paraQue: string;
  /** Párrafos explicativos cortos. */
  bloques: BloqueGuia[];
  /** (d) Errores comunes. */
  erroresComunes: string[];
  /** (e) Resumen en 3 viñetas. */
  resumen: string[];
  /** Ids de los ejercicios del capítulo (sus definiciones viven en ejercicios-*.ts). Sin ejercicios, el capítulo cuenta como visto al abrirlo. */
  ejercicioIds: string[];
}

export interface GuiaDef {
  rol: RolGuia;
  titulo: string;
  ruta: string;
  capitulos: CapituloGuia[];
}
