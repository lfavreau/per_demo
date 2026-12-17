import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AppShell from "@/components/shell/AppShell";

export const dynamic = "force-dynamic";

// La guía la ve cualquier rol con sesión: un coordinador puede leer la guía del PER y al revés.
export default async function GuiaLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <AppShell user={user}>{children}</AppShell>;
}
