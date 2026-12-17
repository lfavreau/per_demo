/**
 * Cierra el trabajo que quedó abierto en casos YA cerrados (egreso, retiro voluntario o deserción) antes de
 * que la app lo hiciera sola al cerrar un caso:
 *   - actividades pendientes, en curso, devueltas o atrasadas → CANCELADA, con un evento "Cerrada por …";
 *   - observaciones abiertas de esas actividades → RESUELTA;
 *   - alertas abiertas del caso → CERRADA.
 * Lo enviado (ENVIADA / EN_REVISION) se deja para que coordinación lo valide. No borra nada.
 *
 * Por defecto SIMULA. Mismos destinos que los otros scripts:
 *   npx tsx scripts/cerrar-pendientes-casos-cerrados.ts --db respaldos/copia.db [--aplicar]
 *   npx tsx --env-file=.env.turso scripts/cerrar-pendientes-casos-cerrados.ts --turso [--aplicar --confirmar-produccion]
 * Hace todo en una sola transacción. Saca un respaldo antes de aplicar en producción.
 */
import { createClient } from "@libsql/client";
import { randomBytes } from "node:crypto";

const CLOSED = ["EGRESO", "RETIRO_VOLUNTARIO", "DESERCION"];
const KEPT = ["ENVIADA", "EN_REVISION", "VALIDADA", "CANCELADA", "NO_APLICA"];
const NOTE: Record<string, string> = {
  EGRESO: "Cerrada por egreso",
  RETIRO_VOLUNTARIO: "Cerrada por retiro",
  DESERCION: "Cerrada por deserción",
};

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const dbIndex = args.indexOf("--db");
const dbFile = dbIndex >= 0 ? args[dbIndex + 1] : null;
const useTurso = flag("--turso");
const apply = flag("--aplicar");

if ((!dbFile && !useTurso) || (dbFile && useTurso)) {
  console.error("Indica el destino: --db <archivo> | --turso");
  process.exit(1);
}
if (useTurso && apply && !flag("--confirmar-produccion")) {
  console.error("Aplicar en Turso (producción) exige además --confirmar-produccion");
  process.exit(1);
}
const url = useTurso ? process.env.TURSO_DATABASE_URL : `file:${dbFile}`;
if (!url) {
  console.error("Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) para --turso");
  process.exit(1);
}
const client = createClient({ url, authToken: useTurso ? process.env.TURSO_AUTH_TOKEN : undefined });

const list = (values: string[]) => values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
const newId = () => `c${randomBytes(12).toString("hex")}`;

async function main() {
  console.log(`Destino: ${useTurso ? "TURSO (producción)" : dbFile}`);
  console.log(`Modo: ${apply ? "APLICAR" : "SIMULACIÓN (no cambia nada)"}\n`);

  const tasks = await client.execute(
    `SELECT t.id, t.status, t.title, c.id AS caseId, c.code, c.status AS caseStatus, c.isDemo
       FROM Task t JOIN PACase c ON c.id = t.paCaseId
      WHERE c.status IN (${list(CLOSED)}) AND t.status NOT IN (${list(KEPT)})
      ORDER BY c.code, t.createdAt`
  );
  const taskIds = tasks.rows.map((r) => String(r.id));
  const feedback = taskIds.length
    ? await client.execute(`SELECT COUNT(*) AS n FROM Feedback WHERE taskId IN (${list(taskIds)}) AND status <> 'RESUELTA'`)
    : null;
  const alerts = await client.execute(
    `SELECT a.id, c.code, c.status AS caseStatus FROM Alert a JOIN PACase c ON c.id = a.paCaseId
      WHERE c.status IN (${list(CLOSED)}) AND a.status IN ('ABIERTA', 'EN_REVISION')`
  );

  const byCase = new Map<string, { code: string; caseStatus: string; isDemo: number; tasks: string[] }>();
  for (const r of tasks.rows) {
    const key = String(r.caseId);
    if (!byCase.has(key)) byCase.set(key, { code: String(r.code), caseStatus: String(r.caseStatus), isDemo: Number(r.isDemo), tasks: [] });
    byCase.get(key)!.tasks.push(`${r.title} (${r.status})`);
  }
  for (const [, c] of byCase) {
    console.log(`${c.code} · ${c.caseStatus}${c.isDemo ? " · demo" : ""}: ${c.tasks.length} actividad(es) a cancelar`);
    for (const t of c.tasks) console.log(`   - ${t}`);
  }
  const feedbackCount = Number(feedback?.rows[0]?.n ?? 0);
  console.log(`\nActividades a cancelar: ${taskIds.length} en ${byCase.size} caso(s)`);
  console.log(`Observaciones a resolver: ${feedbackCount}`);
  console.log(`Alertas a cerrar: ${alerts.rows.length}`);

  if (taskIds.length === 0 && alerts.rows.length === 0) {
    console.log("\nNada que hacer.");
    return;
  }
  if (!apply) {
    console.log("\nSimulación: no se cambió nada. Repite con --aplicar para hacerlo.");
    return;
  }

  const now = new Date().toISOString();
  const statements: Array<{ sql: string; args: (string | number)[] }> = [];
  for (const r of tasks.rows) {
    const note = NOTE[String(r.caseStatus)];
    statements.push({ sql: `UPDATE Task SET status = 'CANCELADA', updatedAt = ? WHERE id = ?`, args: [now, String(r.id)] });
    statements.push({
      sql: `INSERT INTO TaskEvent (id, taskId, fromStatus, toStatus, byUserId, note, at) VALUES (?, ?, ?, 'CANCELADA', 'SYSTEM', ?, ?)`,
      args: [newId(), String(r.id), String(r.status), note, now],
    });
  }
  if (taskIds.length) {
    statements.push({ sql: `UPDATE Feedback SET status = 'RESUELTA' WHERE taskId IN (${list(taskIds)}) AND status <> 'RESUELTA'`, args: [] });
  }
  for (const a of alerts.rows) {
    statements.push({
      sql: `UPDATE Alert SET status = 'CERRADA', resolutionNote = ?, updatedAt = ? WHERE id = ?`,
      args: [`Caso cerrado: ${NOTE[String(a.caseStatus)].toLowerCase()}`, now, String(a.id)],
    });
  }

  await client.batch(statements, "write");
  console.log(`\nAplicado en una transacción: ${statements.length} sentencias.`);
}

main()
  .catch((err) => {
    console.error("Error:", err.message);
    process.exit(1);
  })
  .finally(() => client.close());
