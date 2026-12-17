/**
 * Crea respaldos/pruebas-flujo-virgen.db: base vacía con la estructura vigente (prisma/schema.prisma)
 * más lo mínimo para que la app funcione (catálogo de instrumentos, settings, 5 coordinaciones y 1 admin,
 * vía prisma/seed-bootstrap.ts). Sin personas, casos ni PER. Luego la copia a respaldos/pruebas-flujo.db.
 *
 * No toca dev.db, respaldos/local-turso.db ni Turso (vacía sus variables).
 * Uso: npx tsx pruebas-flujo/crear-base-virgen.ts
 */
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@libsql/client";

export const VIRGEN = "respaldos/pruebas-flujo-virgen.db";
export const PRUEBAS = "respaldos/pruebas-flujo.db";

const BLOQUEADAS = [
  "TURSO_DATABASE_URL",
  "TURSO_AUTH_TOKEN",
  "DATABASE_URL",
  "STORAGE_URL",
  "STORAGE_AUTH_TOKEN",
  "STORAGE_TURSO_DATABASE_URL",
  "STORAGE_TURSO_AUTH_TOKEN",
];

function borrar(ruta: string) {
  for (const s of ["", "-wal", "-shm", "-journal"]) rmSync(`${ruta}${s}`, { force: true });
}

async function main() {
  mkdirSync("respaldos", { recursive: true });
  borrar(VIRGEN);

  const diff = spawnSync(
    "npx",
    ["prisma", "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
    { shell: true, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
  if (diff.status !== 0 || !diff.stdout.includes("CREATE TABLE")) {
    throw new Error(`No se pudo generar el esquema:\n${diff.stderr || diff.stdout}`);
  }
  const client = createClient({ url: `file:${VIRGEN}` });
  await client.executeMultiple(diff.stdout);
  client.close();
  console.log("Esquema creado.");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...Object.fromEntries(BLOQUEADAS.map((k) => [k, ""])),
    LOCAL_SQLITE_URL: `file:${VIRGEN}`,
  };
  const seed = spawnSync("npx", ["tsx", "prisma/seed-bootstrap.ts"], { shell: true, encoding: "utf8", env });
  process.stdout.write(seed.stdout);
  if (seed.status !== 0) throw new Error(`Falló el bootstrap:\n${seed.stderr}`);

  if (!existsSync(VIRGEN)) throw new Error("No quedó la base virgen");
  borrar(PRUEBAS);
  copyFileSync(VIRGEN, PRUEBAS);
  console.log(`Listo: ${VIRGEN} (virgen) y ${PRUEBAS} (para pruebas).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
