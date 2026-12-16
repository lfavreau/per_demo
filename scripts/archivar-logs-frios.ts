/**
 * Archivado frío de logs de acceso (ReadAccessLog y AuthAccessLog) anteriores a N días.
 * Por defecto corre en modo SIMULACIÓN (no modifica ni purga nada).
 * Con `--aplicar`, exporta a `respaldos/archivo-frio-<fecha>.db`, verifica conteo 1:1 y purga del origen.
 *
 * Nunca poda AuditLog, EntityVersionHistory ni DeletedRecordArchive.
 *
 * Uso:
 *   npx tsx scripts/archivar-logs-frios.ts --local --dias 180
 *   npx tsx --env-file=.env.turso scripts/archivar-logs-frios.ts --turso --dias 180
 *   npx tsx --env-file=.env.turso scripts/archivar-logs-frios.ts --turso --dias 180 --aplicar --confirmar-produccion
 */
import { createClient } from "@libsql/client";
import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const dbFile = value("--db") ?? (flag("--local") ? "dev.db" : null);
const useTurso = flag("--turso");
const apply = flag("--aplicar");
const confirmProd = flag("--confirmar-produccion");
const days = Math.max(1, parseInt(value("--dias") ?? "180", 10) || 180);

if ((!dbFile && !useTurso) || (dbFile && useTurso)) {
  console.error("Indica el origen: --local | --db <archivo> | --turso");
  process.exit(1);
}
if (apply && useTurso && !confirmProd) {
  console.error("Para purgar en Turso debes pasar --aplicar --confirmar-produccion");
  process.exit(1);
}

const sourceUrl = useTurso ? process.env.TURSO_DATABASE_URL : `file:${dbFile}`;
if (!sourceUrl) {
  console.error("Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) para --turso");
  process.exit(1);
}

const quote = (id: string) => `"${id.replace(/"/g, '""')}"`;

async function main() {
  const source = createClient({
    url: sourceUrl!,
    authToken: useTurso ? process.env.TURSO_AUTH_TOKEN : undefined,
  });

  const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  console.log(`Origen: ${useTurso ? "TURSO" : dbFile}`);
  console.log(`Umbral: ${days} días (anterior a ${cutoffIso})`);
  console.log(`Modo: ${apply ? "APLICAR (exporta y purga)" : "SIMULACIÓN"}\n`);

  const targets = [
    { table: "ReadAccessLog", dateCol: "accessedAt" },
    { table: "AuthAccessLog", dateCol: "createdAt" },
  ] as const;

  const counts = new Map<string, number>();
  for (const t of targets) {
    const rs = await source.execute({
      sql: `SELECT COUNT(*) AS n FROM ${quote(t.table)} WHERE ${quote(t.dateCol)} < ?`,
      args: [cutoffIso],
    });
    const n = Number(rs.rows[0].n);
    counts.set(t.table, n);
    console.log(`  ${t.table.padEnd(18)} ${String(n).padStart(6)} filas archivables`);
  }

  const totalToArchive = Array.from(counts.values()).reduce((a, b) => a + b, 0);
  if (!apply) {
    console.log(`\nSimulación finalizada (${totalToArchive} filas candidatas). Usa --aplicar para archivar y purgar.`);
    return;
  }
  if (totalToArchive === 0) {
    console.log("\nNo hay filas anteriores al umbral. Nada que archivar.");
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outPath = value("--salida") ?? `respaldos/archivo-frio-${stamp}.db`;
  mkdirSync(dirname(outPath), { recursive: true });
  const archive = createClient({ url: `file:${outPath}` });

  try {
    for (const t of targets) {
      const schemaRs = await source.execute({
        sql: `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`,
        args: [t.table],
      });
      if (schemaRs.rows.length > 0 && schemaRs.rows[0].sql) {
        await archive.execute(String(schemaRs.rows[0].sql));
      }

      const dataRs = await source.execute({
        sql: `SELECT * FROM ${quote(t.table)} WHERE ${quote(t.dateCol)} < ?`,
        args: [cutoffIso],
      });
      if (dataRs.rows.length > 0) {
        const cols = dataRs.columns.map(quote).join(", ");
        const placeholders = dataRs.columns.map(() => "?").join(", ");
        for (let i = 0; i < dataRs.rows.length; i += 200) {
          const chunk = dataRs.rows.slice(i, i + 200);
          await archive.batch(
            chunk.map((row) => ({
              sql: `INSERT INTO ${quote(t.table)} (${cols}) VALUES (${placeholders})`,
              args: dataRs.columns.map((c) => row[c] as never),
            })),
            "write"
          );
        }
      }

      const archivedCount = Number(
        (await archive.execute(`SELECT COUNT(*) AS n FROM ${quote(t.table)}`)).rows[0].n
      );
      if (archivedCount !== dataRs.rows.length) {
        throw new Error(`Conteo 1:1 falló en ${t.table}: origen=${dataRs.rows.length}, archivo=${archivedCount}`);
      }
    }

    // Verificado 1:1 -> purgar en origen
    for (const t of targets) {
      await source.execute({
        sql: `DELETE FROM ${quote(t.table)} WHERE ${quote(t.dateCol)} < ?`,
        args: [cutoffIso],
      });
    }

    console.log(`\n✔ Archivo frío verificado y purgado en origen → ${outPath}`);
  } catch (err) {
    try {
      archive.close();
      rmSync(outPath, { force: true });
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
