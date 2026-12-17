import { defineConfig } from "vitest/config";
import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

// Los archivos corren en orden alfabético (flujo-ampliado, flujo-completo, flujo-final-…): el último usa
// casos que dejan los anteriores. Sin esto vitest los ordena por duración o tamaño.
class OrdenAlfabetico extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    return [...files].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }
}

// Plan de pruebas de flujo completo (docs/PlanPruebasFlujo.md). Corre contra respaldos/pruebas-flujo.db,
// que se reinicia desde respaldos/pruebas-flujo-virgen.db al empezar. Los datos de prueba quedan en esa base.
export default defineConfig({
  resolve: {
    alias: {
      "server-only": path.resolve(import.meta.dirname, "tests/setup/server-only-stub.ts"),
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    globalSetup: ["pruebas-flujo/reiniciar-base.ts"],
    setupFiles: ["pruebas-flujo/setup-mocks.ts"],
    // Orden fijo entre archivos (comparten la base).
    sequence: { shuffle: false, sequencer: OrdenAlfabetico },
    include: ["pruebas-flujo/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      LOCAL_SQLITE_URL: "file:respaldos/pruebas-flujo.db",
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      DATABASE_URL: "",
      STORAGE_URL: "",
      STORAGE_AUTH_TOKEN: "",
      STORAGE_TURSO_DATABASE_URL: "",
      STORAGE_TURSO_AUTH_TOKEN: "",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
    },
  },
});
