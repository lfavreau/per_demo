/**
 * Diagnóstico y saneamiento seguro de instrumentos duplicados en la tabla Instrument.
 * Por defecto corre en modo SOLO LECTURA y muestra qué tareas apuntan a cada ID.
 * Con `--archivar`, marca `status = 'ARCHIVADO'` únicamente en duplicados sin tareas asociadas.
 *
 * Uso:
 *   npx tsx scripts/auditar-instrumentos-duplicados.ts --db respaldos/turso-2026-12-11T23-16-48.db
 *   npx tsx --env-file=.env.turso scripts/auditar-instrumentos-duplicados.ts --turso
 *   npx tsx --env-file=.env.turso scripts/auditar-instrumentos-duplicados.ts --turso --archivar --confirmar-produccion
 */
import { createClient } from "@libsql/client";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const dbFile = value("--db") ?? (flag("--local") ? "dev.db" : null);
const useTurso = flag("--turso");
const doArchive = flag("--archivar");
const confirmProd = flag("--confirmar-produccion");

if ((!dbFile && !useTurso) || (dbFile && useTurso)) {
  console.error("Indica el origen: --local | --db <archivo> | --turso");
  process.exit(1);
}

if (doArchive && useTurso && !confirmProd) {
  console.error("Para archivar en Turso debes pasar --archivar --confirmar-produccion");
  process.exit(1);
}

const sourceUrl = useTurso ? process.env.TURSO_DATABASE_URL : `file:${dbFile}`;
if (!sourceUrl) {
  console.error("Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) para --turso");
  process.exit(1);
}

interface InstrumentRow {
  id: string;
  name: string;
  activityKey: string | null;
  status: string;
  version: string;
  createdAt: string;
  realTasks: number;
  demoTasks: number;
  docRecords: number;
}

async function main() {
  const client = createClient({
    url: sourceUrl!,
    authToken: useTurso ? process.env.TURSO_AUTH_TOKEN : undefined,
  });

  const rs = await client.execute(`
    SELECT
      i.id,
      i.name,
      i.activityKey,
      i.status,
      i.version,
      i.createdAt,
      COALESCE(SUM(CASE WHEN t.id IS NOT NULL AND t.isDemo = 0 THEN 1 ELSE 0 END), 0) AS realTasks,
      COALESCE(SUM(CASE WHEN t.id IS NOT NULL AND t.isDemo = 1 THEN 1 ELSE 0 END), 0) AS demoTasks,
      (SELECT COUNT(*) FROM "DocumentRecord" d WHERE d.instrumentId = i.id) AS docRecords
    FROM "Instrument" i
    LEFT JOIN "Task" t ON t.instrumentId = i.id
    GROUP BY i.id
    ORDER BY COALESCE(i.activityKey, i.name), i.createdAt ASC
  `);

  const rows: InstrumentRow[] = rs.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    activityKey: r.activityKey ? String(r.activityKey) : null,
    status: String(r.status),
    version: String(r.version),
    createdAt: String(r.createdAt),
    realTasks: Number(r.realTasks),
    demoTasks: Number(r.demoTasks),
    docRecords: Number(r.docRecords),
  }));

  const groups = new Map<string, InstrumentRow[]>();
  for (const row of rows) {
    const key = (row.activityKey ?? row.name).trim().toUpperCase();
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const toArchive: InstrumentRow[] = [];
  let duplicateGroups = 0;

  console.log(`Total instrumentos: ${rows.length} (grupos por clave/nombre: ${groups.size})\n`);

  for (const [key, list] of groups.entries()) {
    if (list.length <= 1) continue;
    duplicateGroups += 1;
    console.log(`Grupo duplicado: ${key} (${list.length} registros)`);

    // Elegir ganador: el que tenga más tareas reales, luego demo, luego el más reciente
    const sorted = [...list].sort((a, b) => {
      if (b.realTasks !== a.realTasks) return b.realTasks - a.realTasks;
      if (b.demoTasks !== a.demoTasks) return b.demoTasks - a.demoTasks;
      return b.createdAt.localeCompare(a.createdAt);
    });
    const winner = sorted[0];

    for (const item of list) {
      const isWinner = item.id === winner.id;
      const hasRefs = item.realTasks > 0 || item.demoTasks > 0 || item.docRecords > 0;
      const tag = isWinner ? "[CONSERVAR]" : hasRefs ? "[CONSERVAR_POR_USO]" : "[ARCHIVABLE]";
      console.log(
        `  ${tag.padEnd(20)} id=${item.id} | status=${item.status} | realTasks=${item.realTasks} | demoTasks=${item.demoTasks} | docs=${item.docRecords} | name="${item.name}"`
      );
      if (!isWinner && !hasRefs && item.status !== "ARCHIVADO") {
        toArchive.push(item);
      }
    }
    console.log("");
  }

  if (duplicateGroups === 0) {
    console.log("✔ No se encontraron instrumentos duplicados.");
    return;
  }

  console.log(`Resumen: ${duplicateGroups} grupos duplicados, ${toArchive.length} registros archivables sin referencias.`);

  if (!doArchive) {
    console.log("Modo lectura: no se modificó la base de datos. Usa --archivar para marcar los archivables como ARCHIVADO.");
    return;
  }

  if (toArchive.length === 0) {
    console.log("Nada por archivar.");
    return;
  }

  for (const item of toArchive) {
    await client.execute({
      sql: `UPDATE "Instrument" SET "status" = 'ARCHIVADO', "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ?`,
      args: [item.id],
    });
  }
  console.log(`✔ Archivados ${toArchive.length} instrumentos duplicados sin uso.`);
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
