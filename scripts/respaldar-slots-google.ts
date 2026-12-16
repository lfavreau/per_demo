/**
 * Respaldo documentado y de solo lectura de todos los slots heredados de Google Workspace
 * antes de aplicar la migración `20261211_remove_google_workspace`.
 *
 * Uso:
 *   npx tsx scripts/respaldar-slots-google.ts --db respaldos/turso-2026-12-11T23-16-48.db
 *   npx tsx --env-file=.env.turso scripts/respaldar-slots-google.ts --turso
 *   npx tsx --env-file=.env.turso scripts/respaldar-slots-google.ts --turso --verificar
 */
import { createClient, type Client } from "@libsql/client";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

interface SlotEntry {
  table: string;
  id: string;
  code: string | null;
  isDemo: boolean | null;
  column: string;
  value: string;
}

interface ColumnSummary {
  table: string;
  column: string;
  realCount: number;
  demoCount: number;
  sharedCount: number;
  totalCount: number;
  expectedEmptyInReal: boolean;
}

interface TableInspectionConfig {
  table: string;
  columns: string[];
  /** Columnas donde se esperan datos reales históricos (no disparan fallo en --verificar). */
  allowedRealColumns?: string[];
  querySql: string;
}

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const dbFile = value("--db") ?? (flag("--local") ? "dev.db" : null);
const useTurso = flag("--turso");
const verifyMode = flag("--verificar");

if ((!dbFile && !useTurso) || (dbFile && useTurso)) {
  console.error("Indica el origen: --local | --db <archivo> | --turso");
  process.exit(1);
}

const sourceUrl = useTurso ? process.env.TURSO_DATABASE_URL : `file:${dbFile}`;
if (!sourceUrl) {
  console.error("Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) para --turso");
  process.exit(1);
}

const INSPECTIONS: TableInspectionConfig[] = [
  {
    table: "PACase",
    columns: [
      "actaPrimerEncuentroDriveId",
      "driveFolderId",
      "driveFolderRegionId",
      "driveFolderPerId",
      "driveFolderCaseId",
      "driveFolderVinculacionId",
      "driveFolderConexionId",
      "driveFolderFinalizacionId",
      "driveFolderValidadosId",
    ],
    allowedRealColumns: [
      "driveFolderId",
      "driveFolderRegionId",
      "driveFolderPerId",
      "driveFolderCaseId",
      "driveFolderVinculacionId",
      "driveFolderConexionId",
      "driveFolderFinalizacionId",
      "driveFolderValidadosId",
    ],
    querySql: `
      SELECT id, code, isDemo,
        actaPrimerEncuentroDriveId, driveFolderId, driveFolderRegionId,
        driveFolderPerId, driveFolderCaseId, driveFolderVinculacionId,
        driveFolderConexionId, driveFolderFinalizacionId, driveFolderValidadosId
      FROM "PACase"
    `,
  },
  {
    table: "IAPRecord",
    columns: ["backgroundNotesDriveId", "driveDocId"],
    allowedRealColumns: ["driveDocId"],
    querySql: `
      SELECT i.id, c.code AS code, c.isDemo AS isDemo,
        i.backgroundNotesDriveId, i.driveDocId
      FROM "IAPRecord" i
      LEFT JOIN "PACase" c ON c.id = i.paCaseId
    `,
  },
  {
    table: "Instrument",
    columns: ["googleResourceId", "googleUrl", "type"],
    allowedRealColumns: ["googleResourceId", "googleUrl", "type"],
    querySql: `
      SELECT id, COALESCE(activityKey, name) AS code, NULL AS isDemo,
        googleResourceId, googleUrl, type
      FROM "Instrument"
    `,
  },
  {
    table: "PERProfile",
    columns: ["driveFolderId"],
    querySql: `
      SELECT p.id, NULL AS code, u.isDemo AS isDemo, p.driveFolderId
      FROM "PERProfile" p
      LEFT JOIN "User" u ON u.id = p.userId
    `,
  },
  {
    table: "PACandidate",
    columns: ["interviewDriveFileId"],
    querySql: `SELECT id, NULL AS code, isDemo, interviewDriveFileId FROM "PACandidate"`,
  },
  {
    table: "Task",
    columns: ["googleUrl", "driveFileId", "calendarEventId"],
    querySql: `SELECT id, NULL AS code, isDemo, googleUrl, driveFileId, calendarEventId FROM "Task"`,
  },
  {
    table: "Supervision",
    columns: ["calendarEventId", "driveActaId"],
    querySql: `SELECT id, NULL AS code, isDemo, calendarEventId, driveActaId FROM "Supervision"`,
  },
  {
    table: "TrainingRecord",
    columns: ["evidenceDriveId"],
    querySql: `
      SELECT t.id, t.activityName AS code, u.isDemo AS isDemo, t.evidenceDriveId
      FROM "TrainingRecord" t
      LEFT JOIN "PERProfile" p ON p.id = t.perId
      LEFT JOIN "User" u ON u.id = p.userId
    `,
  },
  {
    table: "DocumentRecord",
    columns: ["revisionId", "driveFolderId"],
    querySql: `SELECT id, fileName AS code, isDemo, revisionId, driveFolderId FROM "DocumentRecord"`,
  },
  {
    table: "NetworkActivation",
    columns: ["driveDocId"],
    querySql: `SELECT id, NULL AS code, isDemo, driveDocId FROM "NetworkActivation"`,
  },
  {
    table: "Phase5Record",
    columns: ["driveUrl"],
    querySql: `SELECT id, type AS code, isDemo, driveUrl FROM "Phase5Record"`,
  },
];

async function tableExists(client: Client, tableName: string): Promise<boolean> {
  const rs = await client.execute({
    sql: "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
    args: [tableName],
  });
  return rs.rows.length > 0;
}

async function main() {
  const client = createClient({
    url: sourceUrl!,
    authToken: useTurso ? process.env.TURSO_AUTH_TOKEN : undefined,
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const jsonPath = value("--json") ?? `respaldos/google-slots-backup-${stamp}.json`;
  const mdPath = value("--md") ?? `respaldos/google-slots-backup-${stamp}.md`;
  mkdirSync(dirname(jsonPath), { recursive: true });
  mkdirSync(dirname(mdPath), { recursive: true });

  const entries: SlotEntry[] = [];
  const summaries: ColumnSummary[] = [];
  const unexpectedRealEntries: SlotEntry[] = [];
  const droppedTablesCount: Record<string, number> = {};

  for (const dropTable of ["DriveFileRef", "CalendarEventRef"]) {
    if (await tableExists(client, dropTable)) {
      const countRs = await client.execute(`SELECT COUNT(*) AS n FROM "${dropTable}"`);
      const count = Number(countRs.rows[0].n);
      droppedTablesCount[dropTable] = count;
      if (count > 0) {
        const rowsRs = await client.execute(`SELECT * FROM "${dropTable}"`);
        for (const row of rowsRs.rows) {
          const entry: SlotEntry = {
            table: dropTable,
            id: String(row.id ?? ""),
            code: null,
            isDemo: null,
            column: "*",
            value: JSON.stringify(row),
          };
          entries.push(entry);
          unexpectedRealEntries.push(entry);
        }
      }
    } else {
      droppedTablesCount[dropTable] = 0;
    }
  }

  for (const cfg of INSPECTIONS) {
    if (!(await tableExists(client, cfg.table))) {
      console.warn(`Aviso: tabla ${cfg.table} no existe en el origen (¿ya migrada?).`);
      continue;
    }

    const colMap = new Map<string, ColumnSummary>();
    for (const col of cfg.columns) {
      colMap.set(col, {
        table: cfg.table,
        column: col,
        realCount: 0,
        demoCount: 0,
        sharedCount: 0,
        totalCount: 0,
        expectedEmptyInReal: !(cfg.allowedRealColumns ?? []).includes(col),
      });
    }

    const rs = await client.execute(cfg.querySql);
    for (const row of rs.rows) {
      const rawIsDemo = row.isDemo;
      const isDemo = rawIsDemo === null || rawIsDemo === undefined ? null : Number(rawIsDemo) === 1;
      const code = row.code === null || row.code === undefined ? null : String(row.code);
      const id = String(row.id);

      for (const col of cfg.columns) {
        const rawVal = row[col];
        if (rawVal === null || rawVal === undefined) continue;
        const val = String(rawVal).trim();
        if (!val) continue;

        // En Instrument.type solo nos interesa respaldar valores heredados GOOGLE_*
        if (cfg.table === "Instrument" && col === "type" && !val.startsWith("GOOGLE_")) {
          continue;
        }

        const summary = colMap.get(col)!;
        summary.totalCount += 1;
        if (isDemo === true) summary.demoCount += 1;
        else if (isDemo === false) summary.realCount += 1;
        else summary.sharedCount += 1;

        const entry: SlotEntry = {
          table: cfg.table,
          id,
          code,
          isDemo,
          column: col,
          value: val,
        };
        entries.push(entry);

        if (summary.expectedEmptyInReal && isDemo !== true) {
          unexpectedRealEntries.push(entry);
        }
      }
    }

    for (const col of cfg.columns) {
      summaries.push(colMap.get(col)!);
    }
  }

  let auditDriveProvisionCount = 0;
  if (await tableExists(client, "AuditLog")) {
    const auditRs = await client.execute(
      `SELECT COUNT(*) AS n FROM "AuditLog" WHERE action = 'GOOGLE_DRIVE_PROVISION_CASE'`
    );
    auditDriveProvisionCount = Number(auditRs.rows[0].n);
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source: useTurso ? "TURSO" : dbFile,
    droppedTablesCount,
    auditDriveProvisionCount,
    summaries,
    entries,
  };

  writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf8");

  const lines: string[] = [
    "# Respaldo Documentado de Slots de Google Workspace",
    "",
    `- **Fecha**: ${payload.generatedAt}`,
    `- **Origen**: \`${payload.source}\``,
    `- **Eventos históricos \`AuditLog (GOOGLE_DRIVE_PROVISION_CASE)\` (inmutables, se conservan)**: ${auditDriveProvisionCount}`,
    "",
    "## Tablas eliminadas (`DROP TABLE`)",
    "",
    "| Tabla | Filas |",
    "|---|---:|",
    ...Object.entries(droppedTablesCount).map(([t, c]) => `| \`${t}\` | ${c} |`),
    "",
    "## Resumen por columna inspeccionada",
    "",
    "| Tabla | Columna | Real (`isDemo=0`) | Demo (`isDemo=1`) | Compartido | Total |",
    "|---|---|---:|---:|---:|---:|",
    ...summaries.map(
      (s) => `| \`${s.table}\` | \`${s.column}\` | ${s.realCount} | ${s.demoCount} | ${s.sharedCount} | ${s.totalCount} |`
    ),
    "",
    "## Detalle de valores reales o compartidos encontrados",
    "",
  ];

  const nonDemoEntries = entries.filter((e) => e.isDemo !== true);
  if (nonDemoEntries.length === 0) {
    lines.push("_No se encontraron valores reales ni compartidos._");
  } else {
    lines.push("| Tabla | ID | Código / Clave | Columna | Valor |");
    lines.push("|---|---|---|---|---|");
    for (const e of nonDemoEntries) {
      lines.push(`| \`${e.table}\` | \`${e.id}\` | \`${e.code ?? "—"}\` | \`${e.column}\` | \`${e.value}\` |`);
    }
  }

  lines.push("");
  lines.push(
    unexpectedRealEntries.length === 0
      ? "## Verificación de seguridad: OK (sin valores reales inesperados en columnas marcadas como vacías)"
      : `## Verificación de seguridad: ALERTA (${unexpectedRealEntries.length} valores inesperados en columnas marcadas como vacías)`
  );

  writeFileSync(mdPath, lines.join("\n"), "utf8");

  console.log(`✔ JSON generado: ${jsonPath}`);
  console.log(`✔ Informe MD generado: ${mdPath}`);
  console.log(`  Total de valores respaldados: ${entries.length} (no-demo: ${nonDemoEntries.length})`);
  console.log(`  AuditLog GOOGLE_DRIVE_PROVISION_CASE: ${auditDriveProvisionCount} (se conservan)`);

  if (verifyMode && unexpectedRealEntries.length > 0) {
    console.error(`\n✖ --verificar falló: se detectaron ${unexpectedRealEntries.length} valores reales inesperados.`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
