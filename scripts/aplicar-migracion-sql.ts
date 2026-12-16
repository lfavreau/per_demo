/**
 * Aplica uno o varios archivos `migration.sql` sobre una base SQLite local o Turso,
 * verificando conteos de filas antes y después en todas las tablas vivas.
 *
 * Todo se ejecuta en UNA sola transacción: o se aplican todas las sentencias de todos
 * los archivos, o no cambia nada (si una falla, se revierte todo y se puede reintentar).
 * Repite --archivo para aplicar varias migraciones, en el orden indicado.
 *
 * Uso:
 *   npx tsx scripts/aplicar-migracion-sql.ts --archivo prisma/migrations/20261211_remove_google_workspace/migration.sql --db respaldos/local-turso-test.db
 *   npx tsx --env-file=.env.turso scripts/aplicar-migracion-sql.ts --archivo ... --turso --confirmar-produccion
 */
import { createClient, type Client } from "@libsql/client";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const sqlFiles = args.flatMap((a, i) => (a === "--archivo" && args[i + 1] ? [args[i + 1]] : []));
const dbFile = value("--db");
const useTurso = flag("--turso");
const confirmProd = flag("--confirmar-produccion");

if (sqlFiles.length === 0) {
  console.error("Falta --archivo <ruta/migration.sql>");
  process.exit(1);
}
if ((!dbFile && !useTurso) || (dbFile && useTurso)) {
  console.error("Indica el destino: --db <archivo> | --turso");
  process.exit(1);
}
if (useTurso && !confirmProd) {
  console.error("Para aplicar en Turso debes pasar --confirmar-produccion");
  process.exit(1);
}

const targetUrl = useTurso ? process.env.TURSO_DATABASE_URL : `file:${dbFile}`;
if (!targetUrl) {
  console.error("Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) para --turso");
  process.exit(1);
}

async function getRowCounts(client: Client): Promise<Map<string, number>> {
  const rs = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  const counts = new Map<string, number>();
  for (const r of rs.rows) {
    const t = String(r.name);
    const c = Number((await client.execute(`SELECT COUNT(*) AS n FROM "${t}"`)).rows[0].n);
    counts.set(t, c);
  }
  return counts;
}

function splitSqlStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim()
    )
    .filter(Boolean);
}

async function main() {
  const client = createClient({
    url: targetUrl!,
    authToken: useTurso ? process.env.TURSO_AUTH_TOKEN : undefined,
  });

  const before = await getRowCounts(client);
  const stmts = sqlFiles.flatMap((f) => splitSqlStatements(readFileSync(f, "utf8")));

  console.log(`Destino: ${useTurso ? "TURSO" : dbFile}`);
  console.log(`Archivos: ${sqlFiles.join(", ")} (${stmts.length} sentencias, una sola transacción)\n`);

  // batch(..., "write") corre todo dentro de una transacción: si algo falla, no se aplica nada.
  await client.batch(stmts, "write");

  const after = await getRowCounts(client);
  let diffs = 0;
  for (const [table, afterCount] of after.entries()) {
    const beforeCount = before.get(table);
    if (beforeCount !== undefined && beforeCount !== afterCount) {
      console.error(`✖ Cambio inesperado de filas en ${table}: antes=${beforeCount}, después=${afterCount}`);
      diffs += 1;
    }
  }

  console.log(`✔ Migración aplicada. Tablas vivas verificadas: ${after.size} | Diferencias de conteo: ${diffs}`);
  if (diffs > 0) process.exit(2);
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
