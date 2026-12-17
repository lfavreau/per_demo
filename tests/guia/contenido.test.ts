import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIA_COORD } from "@/lib/guia/contenido-coord";
import { GUIA_PER } from "@/lib/guia/contenido-per";
import { EJERCICIOS } from "@/lib/guia/ejercicios";
import { ESCENARIOS } from "@/lib/guia/escenarios";
import { ALERT_RESOLUTION_QUIET_DAYS, DAYS_WITHOUT_SESSION_ALERT, MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";

const GUIAS = [GUIA_PER, GUIA_COORD];
const textos = (g: (typeof GUIAS)[number]) =>
  g.capitulos.flatMap((c) => [c.titulo, c.paraQue, ...c.bloques.map((b) => b.texto), ...c.erroresComunes, ...c.resumen]);
const todosLosTextos = [...GUIAS.flatMap(textos), ...EJERCICIOS.flatMap((e) => [e.titulo, e.enunciado, ...e.pistas])];

describe("contenido de la guía", () => {
  it("cada capítulo tiene explicación, errores comunes y resumen de 3 viñetas", () => {
    for (const g of GUIAS) {
      for (const c of g.capitulos) {
        expect(c.bloques.length, c.id).toBeGreaterThan(0);
        expect(c.erroresComunes.length, c.id).toBeGreaterThan(0);
        expect(c.resumen, c.id).toHaveLength(3);
      }
    }
  });

  it("los ids de ejercicio de cada capítulo existen y pertenecen a él", () => {
    const ids = new Set(EJERCICIOS.map((e) => e.id));
    for (const g of GUIAS) {
      for (const c of g.capitulos) {
        for (const id of c.ejercicioIds) {
          if (id.endsWith("-ayudas")) continue;
          expect(ids.has(id), `${c.id}: ${id}`).toBe(true);
        }
      }
    }
    for (const e of EJERCICIOS) {
      const g = GUIAS.find((x) => x.rol === e.rol)!;
      expect(g.capitulos.find((c) => c.id === e.capituloId)?.ejercicioIds, e.id).toContain(e.id);
    }
  });

  it("todo ejercicio tiene escenario válido y meta", () => {
    for (const e of EJERCICIOS) {
      expect(Object.keys(ESCENARIOS)).toContain(e.escenario);
      expect(typeof e.meta).toBe("function");
    }
  });

  it("ningún texto contiene un RUN", () => {
    for (const t of todosLosTextos) expect(t).not.toMatch(/\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]/);
  });

  it("los umbrales de los textos coinciden con program-config (no escritos a mano)", () => {
    const todo = todosLosTextos.join("\n");
    // Si alguien cambia la constante, el texto cambia solo; aquí se comprueba que sí aparece el valor actual.
    expect(todo).toContain(`${DAYS_WITHOUT_SESSION_ALERT} días`);
    expect(todo).toContain(`${ALERT_RESOLUTION_QUIET_DAYS} días`);
    expect(todo).toContain(`${MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION} bitácoras`);
  });

  it("los fuentes de contenido no escriben los umbrales a mano", () => {
    for (const f of ["contenido-per.ts", "contenido-coord.ts", "ejercicios.ts"]) {
      const src = readFileSync(join(process.cwd(), "src/lib/guia", f), "utf8");
      expect(src, f).not.toMatch(/(?<![\w$.{])(7|5|15|30) (días|bitácoras|sesiones)/);
    }
  });
});

describe("aislamiento del simulador", () => {
  it("el simulador no importa servidor, server actions ni Prisma", () => {
    for (const f of ["simulador.ts", "escenarios.ts", "ingreso.ts", "regla.ts", "vistas.ts", "ejemplos.ts"]) {
      const src = readFileSync(join(process.cwd(), "src/lib/guia", f), "utf8");
      expect(src, f).not.toMatch(/from ["']@\/(server|app\/actions)/);
      expect(src, f).not.toMatch(/from ["'](@\/lib\/db|@prisma)/);
    }
  });

  it("los componentes de la guía no llaman fetch ni server actions", () => {
    for (const d of ["src/components/guia", "src/components/guia/sandbox"]) {
      const dir = join(process.cwd(), d);
      for (const f of readdirSync(dir).filter((x) => x.endsWith(".tsx"))) {
        const src = readFileSync(join(dir, f), "utf8");
        // Solo se permiten imports de tipo (se borran al compilar): los valores sí llamarían al servidor.
        expect(src, f).not.toMatch(/^import (?!type\b)[^\n]*from ["']@\/app\/actions/m);
        expect(src, f).not.toMatch(/\bfetch\(/);
      }
    }
  });
});
