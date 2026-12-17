// setupFiles de vitest.flujo.config.mts: simula lo que en la app pone Next.js.
// - getCurrentUser / requireUser devuelven el usuario elegido con `como(...)` (pruebas-flujo/utilidades.ts).
// - revalidatePath no hace nada; redirect lanza el mismo error especial que Next para poder leer la URL.
import { vi } from "vitest";

const g = globalThis as unknown as { __sesionPruebas: { user: null | Record<string, unknown> } };
g.__sesionPruebas = { user: null };

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => (globalThis as any).__sesionPruebas.user,
  requireUser: async (roles?: string[]) => {
    const u = (globalThis as any).__sesionPruebas.user;
    if (!u) throw new Error("No autenticado");
    if (roles && !roles.includes(u.role)) throw new Error("No autorizado");
    return u;
  },
  verifyRealModePassword: (p?: string) => (p ?? "").trim() === "P455w0rd!",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    const e = new Error("NEXT_REDIRECT") as Error & { digest: string; url: string };
    e.digest = `NEXT_REDIRECT;${url}`;
    e.url = url;
    throw e;
  },
}));
