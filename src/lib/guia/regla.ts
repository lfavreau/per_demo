// Error de regla del sandbox: su mensaje es el del servicio real.
export class ReglaSim extends Error {}
export const falla = (texto: string): never => {
  throw new ReglaSim(texto);
};
