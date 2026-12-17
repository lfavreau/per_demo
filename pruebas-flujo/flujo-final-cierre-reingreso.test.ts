// Bloques P (cierre de casos) y R (reingreso con vínculo opcional al caso anterior). Región Tarapacá, para no
// cruzarse con los otros archivos. Corre al final (orden alfabético, ver vitest.flujo.config.mts): R03 usa un
// caso cerrado de Metropolitana creado por flujo-completo.
import { describe, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import * as coord from "@/app/actions/coordinator";
import * as itin from "@/app/actions/itinerary";
import * as per from "@/app/actions/per";
import { getCaseActivityHistory } from "@/server/services/itinerary.service";
import { checkAllAlertRules, getOpenAlertGroups } from "@/server/services/alerts.service";
import { getCaseLineage } from "@/server/services/reentry.service";
import { chileDay } from "@/lib/case-status";
import {
  type U,
  IDLE,
  VALORES,
  asignar,
  bitacora,
  caso,
  casoDe,
  como,
  crearPer,
  devolver,
  enviar,
  enviarYValidar,
  errorDe,
  estadoTarea,
  eventos,
  fd,
  nuevoCaso,
  redir,
  registrarPersona,
  tarea,
  transicion,
  ultimaBitacora,
  usuario,
  validar,
  validarBitacora,
} from "./utilidades";

const A: Record<string, U> = {};
const K: Record<string, string> = {};

/** Formulario de abandono validado, requisito para retiro o deserción. */
async function abandono(perU: U, coordU: U, caseId: string) {
  como(coordU);
  expect(await redir(coord.ensureWithdrawalStepAction(caseId))).toBeNull();
  await enviarYValidar(perU, coordU, caseId, "FORMULARIO_ABANDONO_PA");
}

/** Registra una persona con vínculo de reingreso; devuelve el error (o null) y la persona si se creó. */
async function registrarReingreso(nombre: string, vinculo: Record<string, string>) {
  como(A.coord);
  const url = await redir(
    coord.createCandidateAction(
      fd({ sourceCenter: nombre, status: "SELECCIONADA", notes: "", gender: "FEMENINO", ageRange: "30-39", reentrySection: "1", ...vinculo })
    )
  );
  const cand = await prisma.pACandidate.findFirst({ where: { sourceCenter: nombre } });
  return { error: errorDe(url), cand };
}

const linaje = async (caseId: string) =>
  (await getCaseLineage(caseId, false)).map((e) => (e.kind === "EXTERNO" ? `EXT:${e.ref}` : e.code + (e.current ? "*" : "")));

const diaDesplazado = (dias: number) => {
  const d = new Date(`${chileDay(new Date())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

describe("P. Cierre de casos: nada nuevo entra, lo pendiente se cancela", () => {
  test("P00 actores en Tarapacá", async () => {
    A.admin = await usuario("admin@per2026.cl");
    A.coord = await usuario("coord.tarapaca@per2026.cl");
    A.t1 = await crearPer(A.admin, "per.tara1", "Tarapacá");
    A.t2 = await crearPer(A.admin, "per.tara2", "Tarapacá");
  });

  test("P01 deserción con una actividad devuelta y una alerta abierta: se cancela, se resuelve y se cierra", async () => {
    K.pia = (await nuevoCaso(A.coord, "Pía-T", "per.tara1@per2026.cl")).id;
    await enviarYValidar(A.t1, A.coord, K.pia, "PRIMER_ENCUENTRO_REFLEXION");
    const act1 = await enviar(A.t1, K.pia, "ACTIVIDAD_1_MOTIVACIONES");
    await devolver(A.coord, act1, "completar");
    expect(await estadoTarea(act1)).toBe("DEVUELTA");
    expect(await prisma.feedback.count({ where: { taskId: act1, status: { not: "RESUELTA" } } })).toBe(1);
    const c = await caso(K.pia);
    const alerta = await prisma.alert.create({
      data: { type: "TAREA_ATRASADA", severity: "ALTA", regionId: c.regionId, paCaseId: K.pia, taskId: act1, status: "ABIERTA" },
    });

    await abandono(A.t1, A.coord, K.pia);
    expect(await transicion(A.coord, K.pia, "DESERCION", "sin contacto")).toBeNull();

    expect(await estadoTarea(act1)).toBe("CANCELADA");
    const ev = await prisma.taskEvent.findFirstOrThrow({ where: { taskId: act1, toStatus: "CANCELADA" } });
    expect(ev).toMatchObject({ fromStatus: "DEVUELTA", note: "Cerrada por deserción", byUserId: A.coord.id });
    expect(await prisma.feedback.count({ where: { taskId: act1, status: { not: "RESUELTA" } } })).toBe(0);
    expect((await prisma.alert.findUniqueOrThrow({ where: { id: alerta.id } })).status).toBe("CERRADA");
    // Lo ya validado no se toca
    expect((await tarea(K.pia, "PRIMER_ENCUENTRO_REFLEXION"))!.status).toBe("VALIDADA");
    expect((await tarea(K.pia, "FORMULARIO_ABANDONO_PA"))!.status).toBe("VALIDADA");

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "CLOSE_CASE_PENDING_WORK", entityId: K.pia } });
    const valor = JSON.parse(audit.newValue!);
    expect(valor).toMatchObject({ toStatus: "DESERCION", cancelledTasks: 1, resolvedFeedback: 1, closedAlerts: 1 });
    expect(valor.cancelledTaskIds).toEqual([{ id: act1, fromStatus: "DEVUELTA" }]);
    expect(audit.newValue).not.toContain("Pía");
  });

  test("P02 coordinación ve lo cancelado con su etiqueta en el historial", async () => {
    const hist = await getCaseActivityHistory(K.pia, false);
    const act1 = hist.find((i) => i.activityKey === "ACTIVIDAD_1_MOTIVACIONES")!;
    expect(act1).toMatchObject({ status: "CANCELADA", closedWithCase: "deserción" });
    expect(act1.contentJson).toBeTruthy(); // lo que escribió el PER se conserva
    expect(hist.find((i) => i.activityKey === "PRIMER_ENCUENTRO_REFLEXION")!.closedWithCase).toBeNull();
  });

  test("P03 retiro con una actividad enviada: se conserva y coordinación la valida después del cierre", async () => {
    K.quena = (await nuevoCaso(A.coord, "Quena-T", "per.tara1@per2026.cl")).id;
    const pe = await enviar(A.t1, K.quena, "PRIMER_ENCUENTRO_REFLEXION");
    await abandono(A.t1, A.coord, K.quena);
    expect(await transicion(A.coord, K.quena, "RETIRO_VOLUNTARIO", "decisión de la PA")).toBeNull();
    expect(await estadoTarea(pe)).toBe("ENVIADA");
    await validar(A.coord, K.quena, "PRIMER_ENCUENTRO_REFLEXION");
    expect(await estadoTarea(pe)).toBe("VALIDADA");
  });

  test("P04 caso cerrado: el PER no envía, no edita ni sincroniza actividades", async () => {
    const act1 = (await tarea(K.pia, "ACTIVIDAD_1_MOTIVACIONES"))!;
    como(A.t1);
    expect(await itin.submitItineraryStepAction(act1.id, VALORES.ACTIVIDAD_1_MOTIVACIONES)).toMatchObject({
      error: expect.stringContaining("cerrado"),
    });
    const pe = (await tarea(K.quena, "PRIMER_ENCUENTRO_REFLEXION"))!;
    expect(await itin.submitItineraryStepAction(pe.id, VALORES.PRIMER_ENCUENTRO_REFLEXION)).toMatchObject({
      error: expect.stringContaining("cerrado"),
    });
    const r = await itin.syncOfflineItineraryStepsAction([{ id: "off-p04", taskId: pe.id, fieldValues: VALORES.PRIMER_ENCUENTRO_REFLEXION }]);
    expect((r as any).errors[0].error).toContain("cerrado");
    expect(await per.submitTaskAction(pe.id, "https://forms.example/x")).toMatchObject({ error: expect.stringContaining("cerrado") });
    expect(await estadoTarea(pe.id)).toBe("VALIDADA");
  });

  test("P05 bitácoras: en línea se rechaza; un borrador sin conexión entra solo si la sesión fue hasta el día del cierre", async () => {
    const antes = await prisma.sessionLog.count({ where: { paCaseId: K.quena } });
    expect((await bitacora(A.t1, K.quena)) as any).toMatchObject({ error: expect.stringContaining("cerrado") });

    como(A.t1);
    const base = { paCaseId: K.quena, modality: "PRESENCIAL", summary: "offline", attendance: "REALIZADA" };
    const r = await per.syncOfflineSessionsAction([
      { ...base, id: "off-antes", date: diaDesplazado(-1) },
      { ...base, id: "off-mismo-dia", date: diaDesplazado(0) },
      { ...base, id: "off-despues", date: diaDesplazado(2) },
    ]);
    expect(r).toMatchObject({ success: true, syncedCount: 2 });
    expect((r as any).errors).toEqual([{ id: "off-despues", error: expect.stringContaining("cerrado") }]);
    expect(await prisma.sessionLog.count({ where: { paCaseId: K.quena } })).toBe(antes + 2);
  });

  test("P06 egreso forzado: lo pendiente queda cancelado 'por egreso'", async () => {
    K.rut = (await nuevoCaso(A.coord, "Rut-T", "per.tara2@per2026.cl")).id;
    await enviarYValidar(A.t2, A.coord, K.rut, "PRIMER_ENCUENTRO_REFLEXION");
    expect(await transicion(A.coord, K.rut, "EGRESO", "dejará de usar el programa", true)).toBeNull();
    const abiertas = await prisma.task.count({
      where: { paCaseId: K.rut, status: { in: ["PENDIENTE", "EN_CURSO", "DEVUELTA", "ATRASADA"] } },
    });
    expect(abiertas).toBe(0);
    const canceladas = await prisma.task.findMany({ where: { paCaseId: K.rut, status: "CANCELADA" }, include: { events: true } });
    expect(canceladas.length).toBeGreaterThan(0);
    for (const t of canceladas) expect(t.events.at(-1)!.note).toBe("Cerrada por egreso");
  });

  test("P07 datos antiguos: una actividad vencida de un caso cerrado no se marca atrasada ni genera alerta", async () => {
    // Simula un caso cerrado antes de esta corrección: actividad PENDIENTE y vencida.
    const t = (await tarea(K.rut, "ACTIVIDAD_1_MOTIVACIONES"))!;
    await prisma.task.update({ where: { id: t.id }, data: { status: "PENDIENTE", dueDate: new Date("2026-01-01") } });
    await checkAllAlertRules(false);
    expect(await estadoTarea(t.id)).toBe("PENDIENTE");
    expect(await prisma.alert.count({ where: { taskId: t.id } })).toBe(0);
    await prisma.task.update({ where: { id: t.id }, data: { status: "CANCELADA" } });
  });

  test("P08 un caso cerrado no vuelve a una etapa activa, ni siquiera forzando ni por administración", async () => {
    expect(await transicion(A.coord, K.rut, "FINALIZACION", "reabrir", true)).toContain("nuevo ingreso");
    expect(await transicion(A.admin, K.pia, "VINCULACION", "reabrir", true)).toContain("nuevo ingreso");
    expect((await caso(K.pia)).status).toBe("DESERCION");
  });
});

describe("R. Reingreso: caso nuevo con vínculo opcional al acompañamiento anterior", () => {
  test("R01 sin vínculo (lo normal): la persona queda sin caso anterior", async () => {
    const cand = await registrarPersona(A.coord, "Sol-T", "SELECCIONADA");
    expect(cand).toMatchObject({ previousCaseId: null, previousCaseRef: null });
    K.sol = (await (async () => {
      expect((await asignar(A.coord, cand.id, "per.tara2@per2026.cl")).status).toBe("success");
      return casoDe(cand.id);
    })()).id;
    expect(await linaje(K.sol)).toEqual([`${(await caso(K.sol)).code}*`]);
  });

  test("R02 reingreso desde un caso cerrado de la app: caso NUEVO y cadena visible desde ambos casos", async () => {
    const { error, cand } = await registrarReingreso("Pía-T 2", { previousCaseId: K.pia });
    expect(error).toBeNull();
    expect(cand!.previousCaseId).toBe(K.pia);
    expect((await asignar(A.coord, cand!.id, "per.tara1@per2026.cl")).status).toBe("success");
    const nuevo = await casoDe(cand!.id);
    K.pia2 = nuevo.id;
    expect(nuevo.type).toBe("NUEVO");
    const codPia = (await caso(K.pia)).code;
    expect(await linaje(K.pia2)).toEqual([codPia, `${nuevo.code}*`]);
    expect(await linaje(K.pia)).toEqual([`${codPia}*`, nuevo.code]);
  });

  test("R03 no se vincula un caso activo, uno ya vinculado ni uno de otra región", async () => {
    expect((await registrarReingreso("X-activo", { previousCaseId: K.sol })).error).toContain("sigue activo");
    expect((await registrarReingreso("X-doble", { previousCaseId: K.pia })).error).toContain("ya tiene un reingreso");
    const otraRegion = await prisma.pACase.findFirstOrThrow({ where: { regionId: "Metropolitana", status: { in: ["EGRESO", "DESERCION", "RETIRO_VOLUNTARIO"] } } });
    expect((await registrarReingreso("X-region", { previousCaseId: otraRegion.id })).error).toContain("misma región");
    for (const n of ["X-activo", "X-doble", "X-region"]) {
      expect(await prisma.pACandidate.count({ where: { sourceCenter: n } })).toBe(0);
    }
  });

  test("R04 referencia externa (caso fuera de la app): se guarda; sin RUN y sin mezclar con un caso de la app", async () => {
    const ok = await registrarReingreso("Tito-T", { previousCaseRef: "Programa 2024 Iquique" });
    expect(ok.error).toBeNull();
    expect(ok.cand).toMatchObject({ previousCaseId: null, previousCaseRef: "Programa 2024 Iquique" });
    expect((await registrarReingreso("X-run", { previousCaseRef: "caso de 12.345.678-9" })).error).toContain("RUN");
    expect((await registrarReingreso("X-ambos", { previousCaseId: K.quena, previousCaseRef: "algo" })).error).toContain("no ambos");
    expect(await prisma.pACandidate.count({ where: { sourceCenter: { in: ["X-run", "X-ambos"] } } })).toBe(0);
  });

  test("R05 la referencia externa no llega a la auditoría ni a los avisos; el código del caso anterior sí a la auditoría", async () => {
    const tito = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Tito-T" } });
    const aTito = await prisma.auditLog.findFirstOrThrow({ where: { action: "CREATE_CANDIDATE", entityId: tito.id } });
    expect(JSON.parse(aTito.newValue!).reentry).toBe("EXTERNO");
    expect(await prisma.auditLog.count({ where: { newValue: { contains: "Iquique" } } })).toBe(0);
    expect(await prisma.notification.count({ where: { message: { contains: "Iquique" } } })).toBe(0);
    const pia2 = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Pía-T 2" } });
    const aPia2 = await prisma.auditLog.findFirstOrThrow({ where: { action: "CREATE_CANDIDATE", entityId: pia2.id } });
    expect(JSON.parse(aPia2.newValue!).reentry).toBe((await caso(K.pia)).code);
  });

  test("R06 cadena larga: referencia externa → Pía → Pía 2 → Pía 3 (vínculo agregado al editar)", async () => {
    // Pía 2 también deserta y vuelve a ingresar
    await abandono(A.t1, A.coord, K.pia2);
    expect(await transicion(A.coord, K.pia2, "DESERCION", "sin contacto")).toBeNull();
    const pia3 = await registrarPersona(A.coord, "Pía-T 3", "SELECCIONADA");
    como(A.coord);
    const r = await coord.updatePersonaAction(IDLE, fd({ candidateId: pia3.id, sourceCenter: "Pía-T 3", notes: "", reentrySection: "1", previousCaseId: K.pia2 }));
    expect(r.status, r.message).toBe("success");
    expect((await asignar(A.coord, pia3.id, "per.tara1@per2026.cl")).status).toBe("success");
    K.pia3 = (await casoDe(pia3.id)).id;
    // A la primera Pía se le agrega su acompañamiento previo, de antes de la app
    const pia1 = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Pía-T" } });
    const r2 = await coord.updatePersonaAction(IDLE, fd({ candidateId: pia1.id, sourceCenter: "Pía-T", notes: "", reentrySection: "1", previousCaseRef: "PER 2025 Iquique" }));
    expect(r2.status, r2.message).toBe("success");
    const [c1, c2, c3] = await Promise.all([caso(K.pia), caso(K.pia2), caso(K.pia3)]);
    expect(await linaje(K.pia3)).toEqual(["EXT:PER 2025 Iquique", c1.code, c2.code, `${c3.code}*`]);
    expect(await linaje(K.pia)).toEqual(["EXT:PER 2025 Iquique", `${c1.code}*`, c2.code, c3.code]);
  });

  test("R07 editar sin la sección de reingreso conserva el vínculo; con la sección vacía lo quita", async () => {
    const tito = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Tito-T" } });
    como(A.coord);
    expect((await coord.updatePersonaAction(IDLE, fd({ candidateId: tito.id, sourceCenter: "Tito-T", notes: "nota" }))).status).toBe("success");
    expect((await prisma.pACandidate.findUniqueOrThrow({ where: { id: tito.id } })).previousCaseRef).toBe("Programa 2024 Iquique");
    expect((await coord.updatePersonaAction(IDLE, fd({ candidateId: tito.id, sourceCenter: "Tito-T", notes: "nota", reentrySection: "1" }))).status).toBe("success");
    expect((await prisma.pACandidate.findUniqueOrThrow({ where: { id: tito.id } })).previousCaseRef).toBeNull();
  });

  test("R08 no se puede vincular un caso de la misma persona (evita ciclos)", async () => {
    const pia1 = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Pía-T" } });
    como(A.coord);
    // Pía 1 apuntando a Pía 3 cerraría el círculo (Pía 3 desciende de Pía 1). Pía 3 está activa: se cierra primero.
    await abandono(A.t1, A.coord, K.pia3);
    expect(await transicion(A.coord, K.pia3, "RETIRO_VOLUNTARIO", "se va")).toBeNull();
    const r = await coord.updatePersonaAction(IDLE, fd({ candidateId: pia1.id, sourceCenter: "Pía-T", notes: "", reentrySection: "1", previousCaseId: K.pia3 }));
    expect(r.status).toBe("error");
    expect(r.message).toMatch(/misma persona|ya tiene un reingreso/);
  });

  test("R09 si se borra el caso anterior, el vínculo queda como referencia con su código", async () => {
    const rut2 = await registrarReingreso("Rut-T 2", { previousCaseId: K.rut });
    expect(rut2.error).toBeNull();
    const rutCand = await prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: "Rut-T" } });
    const code = (await caso(K.rut)).code;
    como(A.coord);
    const r = await coord.deletePersonaAction(IDLE, fd({ candidateId: rutCand.id, confirmCode: code }));
    expect(r.status, r.message).toBe("success");
    expect(await prisma.pACandidate.findUniqueOrThrow({ where: { id: rut2.cand!.id } })).toMatchObject({
      previousCaseId: null,
      previousCaseRef: `${code} (caso borrado)`,
    });
  });
});

describe("S. Alertas del panel de coordinación: por caso, 7 días, una nota cierra todo", () => {
  test("S01 una semana sin bitácora: el caso aparece con sus alertas y el detalle de desde cuándo", async () => {
    // Sol-T (activo, sin bitácoras) empezó hace 8 días; su primer encuentro venció.
    const hace = (d: number) => new Date(Date.now() - d * 86_400_000);
    await prisma.pACase.update({ where: { id: K.sol }, data: { startDate: hace(8), createdAt: hace(8) } });
    const pe = (await tarea(K.sol, "PRIMER_ENCUENTRO_REFLEXION"))!;
    await prisma.task.update({ where: { id: pe.id }, data: { dueDate: hace(1) } });
    await checkAllAlertRules(false);

    const grupos = await getOpenAlertGroups("Tarapacá", false);
    const g = grupos.find((x) => x.caseId === K.sol)!;
    expect(g.caseCode).toBe((await caso(K.sol)).code);
    expect(g.perName).toBe("PER per.tara2");
    expect(g.alerts.map((a) => a.type).sort()).toEqual(["CASO_SIN_SESION", "TAREA_ATRASADA"]);
    expect(g.alerts.find((a) => a.type === "CASO_SIN_SESION")!.detail).toContain("(8 días)");
    expect(g.alerts.find((a) => a.type === "TAREA_ATRASADA")!.detail).toContain("Primer encuentro");
    // Los casos cerrados de la región no aparecen
    expect(grupos.some((x) => [K.pia, K.quena, K.pia2, K.pia3].includes(x.caseId!))).toBe(false);
  });

  test("S02 coordinación de otra región no puede cerrarlas", async () => {
    como(await usuario("coord.metro@per2026.cl"));
    expect(errorDe(await redir(coord.resolveCaseAlertsAction(fd({ caseId: K.sol, note: "x" }))))).toContain("otra región");
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(2);
  });

  test("S03 una nota cierra las dos alertas y no reaparecen al recargar el panel", async () => {
    como(A.coord);
    expect(await redir(coord.resolveCaseAlertsAction(fd({ caseId: K.sol, note: "llamé al PER" })))).toBeNull();
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(0);
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "RESUELTA", resolutionNote: "llamé al PER" } })).toBe(2);
    await checkAllAlertRules(false); // lo que hace el resumen regional en cada carga
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(0);
    expect((await getOpenAlertGroups("Tarapacá", false)).some((x) => x.caseId === K.sol)).toBe(false);
  });

  test("S04 una bitácora nueva deja al caso fuera de la regla de 7 días", async () => {
    await prisma.alert.updateMany({ where: { paCaseId: K.sol }, data: { updatedAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await bitacora(A.t2, K.sol)) as any).toMatchObject({ success: true });
    await validarBitacora(A.coord, (await ultimaBitacora(K.sol)).id);
    await checkAllAlertRules(false);
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, type: "CASO_SIN_SESION", status: "ABIERTA" } })).toBe(0);
    // La actividad sigue vencida y ya pasó la semana desde la nota: esa sí vuelve.
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, type: "TAREA_ATRASADA", status: "ABIERTA" } })).toBe(1);
  });
});

describe("T. Suspender y retomar un caso (pausa temporal)", () => {
  const hace = (d: number) => new Date(Date.now() - d * 86_400_000);

  test("T01 suspender exige motivo; al suspender se cierran las alertas abiertas", async () => {
    expect((await caso(K.sol)).status).toBe("VINCULACION");
    await prisma.alert.create({ data: { type: "CASO_SIN_SESION", severity: "ALTA", regionId: "Tarapacá", paCaseId: K.sol, status: "ABIERTA" } });
    expect(await transicion(A.coord, K.sol, "SUSPENDIDA", "")).toContain("motivo");
    await expect(transicion(A.t2, K.sol, "SUSPENDIDA", "x")).rejects.toThrow("No autorizado"); // el PER no puede
    // Dejamos una actividad vencida (ATRASADA) antes de suspender, para ver cómo vuelve al retomar.
    const pe = (await tarea(K.sol, "PRIMER_ENCUENTRO_REFLEXION"))!;
    await prisma.task.update({ where: { id: pe.id }, data: { status: "ATRASADA", dueDate: hace(1) } });
    expect(await transicion(A.coord, K.sol, "SUSPENDIDA", "hospitalización")).toBeNull();
    const c = await caso(K.sol);
    expect(c).toMatchObject({ status: "SUSPENDIDA", stage: "VINCULACION" });
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(0);
  });

  test("T02 suspendido: el PER no registra bitácoras ni actividades; no se generan alertas", async () => {
    expect((await bitacora(A.t2, K.sol)) as any).toMatchObject({ error: expect.stringContaining("suspendido") });
    const pe = (await tarea(K.sol, "PRIMER_ENCUENTRO_REFLEXION"))!;
    como(A.t2);
    expect(await itin.submitItineraryStepAction(pe.id, VALORES.PRIMER_ENCUENTRO_REFLEXION)).toMatchObject({
      error: expect.stringContaining("suspendido"),
    });
    await prisma.pACase.update({ where: { id: K.sol }, data: { lastSessionDate: hace(30) } });
    await checkAllAlertRules(false);
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(0);
  });

  test("T03 suspendido no avanza ni egresa: primero hay que retomarlo", async () => {
    expect(await transicion(A.coord, K.sol, "CONEXION", "x", true)).toContain("retómalo");
    expect(await transicion(A.coord, K.sol, "EGRESO", "x", true)).toContain("retómalo");
  });

  test("T04 retomar: vuelve a su etapa sin forzar, los plazos se corren y los días sin bitácora cuentan desde hoy", async () => {
    // La suspensión duró 10 días
    await prisma.pACase.update({ where: { id: K.sol }, data: { stageEnteredAt: hace(10) } });
    const pe = (await tarea(K.sol, "PRIMER_ENCUENTRO_REFLEXION"))!;
    expect(await transicion(A.coord, K.sol, "VINCULACION", "retoma")).toBeNull();
    expect((await caso(K.sol)).status).toBe("VINCULACION");
    const t = await prisma.task.findUniqueOrThrow({ where: { id: pe.id } });
    expect(t.status).toBe("PENDIENTE");
    expect(t.dueDate!.getTime()).toBeGreaterThan(Date.now() + 8 * 86_400_000); // vencía hace 1 día + 10 de pausa
    expect((await eventos(pe.id)).at(-1)).toBe("ATRASADA>PENDIENTE");
    await checkAllAlertRules(false);
    expect(await prisma.alert.count({ where: { paCaseId: K.sol, status: "ABIERTA" } })).toBe(0);
    expect((await bitacora(A.t2, K.sol)) as any).toMatchObject({ success: true });
  });

  test("T05 una pausa que termina en deserción: el PER puede completar el formulario de abandono estando suspendido", async () => {
    expect(await transicion(A.coord, K.sol, "SUSPENDIDA", "no responde")).toBeNull();
    await abandono(A.t2, A.coord, K.sol);
    expect(await transicion(A.coord, K.sol, "DESERCION", "no volvió")).toBeNull();
    expect((await caso(K.sol)).status).toBe("DESERCION");
  });
});
