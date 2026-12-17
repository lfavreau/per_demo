// Utilidades compartidas por las pruebas de flujo. La sesión simulada vive en pruebas-flujo/setup-mocks.ts.
import { expect } from "vitest";
import { prisma } from "@/lib/db";
import * as admin from "@/app/actions/admin";
import * as coord from "@/app/actions/coordinator";
import * as itin from "@/app/actions/itinerary";
import * as per from "@/app/actions/per";

export const CLAVE = "P455w0rd!"; // clave por defecto de modo real en local (REAL_MODE_PASSWORD sin configurar)
export const HOY = "2026-12-16";
export const IDLE = { status: "idle" as const, message: "" };
export const PENDIENTES = ["PENDIENTE", "EN_CURSO", "ENVIADA", "EN_REVISION", "DEVUELTA", "ATRASADA"];

export type U = { id: string; name: string; email: string; role: string; regionId: string | null };

export async function usuario(email: string): Promise<U> {
  const u = await prisma.user.findUniqueOrThrow({ where: { email } });
  return { id: u.id, name: u.name, email: u.email, role: u.role, regionId: u.regionId };
}
export function como(u: U) {
  (globalThis as any).__sesionPruebas.user = { ...u, isDemo: false };
}
export function fd(o: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
}
/** Ejecuta una acción que puede redirigir; devuelve la URL de redirección (o null). */
export async function redir(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    const err = e as { digest?: string; url?: string };
    if (err?.digest?.startsWith("NEXT_REDIRECT")) return err.url ?? "";
    throw e;
  }
}
export function errorDe(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/[?&]error=([^&]*)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export async function tarea(caseId: string, key: string) {
  return prisma.task.findFirst({
    where: { paCaseId: caseId, instrument: { activityKey: key } },
    orderBy: { createdAt: "desc" },
  });
}
export async function estadoTarea(id: string) {
  return (await prisma.task.findUniqueOrThrow({ where: { id } })).status;
}
export async function caso(id: string) {
  return prisma.pACase.findUniqueOrThrow({ where: { id } });
}
export async function perfil(email: string) {
  return prisma.pERProfile.findFirstOrThrow({ where: { user: { email } } });
}

/** Valores mínimos por actividad (textos cortos a propósito). */
export const VALORES: Record<string, Record<string, unknown>> = {
  PRIMER_ENCUENTRO_REFLEXION: { date: HOY, reflection: "ok" },
  ACTIVIDAD_1_MOTIVACIONES: { date: HOY, motivations: "m", expectations: "e" },
  ACTIVIDAD_2_ANTECEDENTES: { date: HOY, alias: "", talksAboutSelf: "si", freeTimeActivities: "leer", howDidYouFeel: "bien" },
  ACTIVIDAD_3_MAPA_RECURSOS: {
    date: HOY,
    domains: [{ recoveryDomainId: "Empleo", needs: "n", strengths: "f", importance: "ALTO" }],
  },
  ACTIVIDAD_4_PLANIFICACION: {
    date: HOY,
    goals: [{ recoveryDomainId: "Empleo", objective: "o1", resources: "r", activities: "a", targetWeek: 4 }],
  },
  ACTIVIDAD_5_INTERMEDIA: { date: HOY, advances: "a" },
  REFORMULAR_ACTIVIDAD_4: {
    date: HOY,
    goals: [{ recoveryDomainId: "Empleo", objective: "o2", resources: "r", activities: "a", targetWeek: 10 }],
  },
  ACTIVIDAD_5_FINAL: { date: HOY, advances: "a" },
  ACTIVIDAD_6_REFLEXION_FINAL: { date: HOY, personalReflections: "r" },
  FORMULARIO_ABANDONO_PA: { date: HOY, reason: "no responde" },
};

/** PER envía (o reenvía / edita) la actividad `key`. */
export async function enviar(perU: U, caseId: string, key: string, valores = VALORES[key]) {
  const t = await tarea(caseId, key);
  expect(t, `falta la tarea ${key}`).toBeTruthy();
  como(perU);
  const r = await itin.submitItineraryStepAction(t!.id, valores);
  expect(r, `${key}: ${JSON.stringify(r)}`).toEqual({ success: true });
  return t!.id;
}
/** Coordinación (o admin) valida la actividad `key`. */
export async function validar(coordU: U, caseId: string, key: string) {
  const t = await tarea(caseId, key);
  como(coordU);
  const url = await redir(itin.validateItineraryStepAction(t!.id));
  expect(errorDe(url)).toBeNull();
  expect((await tarea(caseId, key))!.status).toBe("VALIDADA");
}
export async function devolver(coordU: U, taskId: string, feedback = "corregir") {
  como(coordU);
  expect(await redir(itin.returnItineraryStepAction(fd({ taskId, feedback })))).toBeNull();
  expect(await estadoTarea(taskId)).toBe("DEVUELTA");
}
export async function enviarYValidar(perU: U, coordU: U, caseId: string, key: string, valores = VALORES[key]) {
  await enviar(perU, caseId, key, valores);
  await validar(coordU, caseId, key);
}
export async function transicion(u: U, caseId: string, toStatus: string, reason = "", force = false) {
  como(u);
  const o: Record<string, string> = { caseId, toStatus, reason };
  if (force) o.forceAdvance = "on";
  return errorDe(await redir(coord.transitionCaseStatusAction(fd(o))));
}
export interface DatosBitacora {
  modality?: string;
  durationMinutes?: number;
  recoveryDomainId?: string;
  iapGoalId?: string;
  summary?: string;
  agreements?: string;
  difficulties?: string;
  nextAction?: string;
  perEmotion?: string;
  perReflection?: string;
  attendance?: string;
  date?: string;
}
export async function bitacora(perU: U, caseId: string, datos: DatosBitacora = {}) {
  como(perU);
  return per.logSessionAction({
    paCaseId: caseId,
    modality: "PRESENCIAL",
    summary: "s",
    attendance: "REALIZADA",
    status: "ENVIADA",
    date: HOY,
    ...datos,
  } as Parameters<typeof per.logSessionAction>[0]);
}
export async function ultimaBitacora(caseId: string) {
  return prisma.sessionLog.findFirstOrThrow({ where: { paCaseId: caseId }, orderBy: { sessionNumber: "desc" } });
}
export async function validarBitacora(coordU: U, sessionId: string) {
  como(coordU);
  expect(await redir(coord.validateSessionAction(sessionId))).toBeNull();
}
export async function devolverBitacora(coordU: U, sessionId: string, feedback = "corregir") {
  como(coordU);
  await redir(coord.returnSessionAction(fd({ sessionId, feedback })));
}
export async function crearPer(adminU: U, username: string, regionId: string) {
  como(adminU);
  const url = await redir(admin.createPERUserAction(fd({ name: `PER ${username}`, username, regionId })));
  expect(url).toContain("success=user_created");
  return usuario(`${username}@per2026.cl`);
}
export async function registrarPersona(
  coordU: U,
  nombre: string,
  status: "SELECCIONADA" | "EN_ESPERA",
  extra: Record<string, string> = {}
) {
  como(coordU);
  await coord.createCandidateAction(fd({ sourceCenter: nombre, status, notes: "", gender: "FEMENINO", ageRange: "30-39", ...extra }));
  return prisma.pACandidate.findFirstOrThrow({ where: { sourceCenter: nombre } });
}
export async function asignar(coordU: U, candidateId: string, perEmail: string) {
  como(coordU);
  const p = await perfil(perEmail);
  return coord.assignPerAction(IDLE, fd({ candidateId, perId: p.id }));
}
export async function casoDe(candidateId: string) {
  const c = await prisma.pACandidate.findUniqueOrThrow({ where: { id: candidateId } });
  return caso(c.convertedToCaseId!);
}
/** Registra la persona, le asigna el PER y devuelve el caso. */
export async function nuevoCaso(coordU: U, nombre: string, perEmail: string) {
  const cand = await registrarPersona(coordU, nombre, "SELECCIONADA");
  const r = await asignar(coordU, cand.id, perEmail);
  expect(r.status, r.message).toBe("success");
  return casoDe(cand.id);
}
export async function reasignar(coordU: U, caseId: string, perEmail: string, reason = "cambio") {
  como(coordU);
  const p = await perfil(perEmail);
  const c = await caso(caseId);
  return errorDe(await redir(coord.reassignCaseAction(fd({ caseId, caseCode: c.code, newPerId: p.id, reason }))));
}
export async function eventos(taskId: string) {
  return (await prisma.taskEvent.findMany({ where: { taskId }, orderBy: [{ at: "asc" }, { id: "asc" }] })).map((e) => `${e.fromStatus}>${e.toStatus}`);
}
export async function avisos(userId: string, contiene: string) {
  return prisma.notification.count({ where: { userId, title: { contains: contiene } } });
}
