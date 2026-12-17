import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function GuiaPortada() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "PER") redirect("/guia/per");
  if (user.role === "COORDINATOR") redirect("/guia/coordinacion");

  // Administración no tiene guía propia, pero puede abrir las dos.
  return (
    <div className="space-y-4 max-w-xl">
      <h1 className="text-lg font-extrabold text-slate-900">Guía de uso</h1>
      <p className="text-xs text-slate-600">Elige qué guía quieres abrir.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/guia/per" className="p-5 rounded-2xl border border-border bg-card hover:bg-secondary text-sm font-bold text-slate-800">
          📱 Soy PER
        </Link>
        <Link href="/guia/coordinacion" className="p-5 rounded-2xl border border-border bg-card hover:bg-secondary text-sm font-bold text-slate-800">
          🗂️ Soy Coordinación
        </Link>
      </div>
    </div>
  );
}
