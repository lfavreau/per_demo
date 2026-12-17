import { defineConfig } from "vitest/config";
import path from "node:path";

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
    // Orden fijo: primero el flujo base, después el ampliado (comparten la base).
    sequence: { shuffle: false },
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
