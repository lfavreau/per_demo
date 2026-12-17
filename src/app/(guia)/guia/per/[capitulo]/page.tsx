import { notFound } from "next/navigation";
import GuiaCapitulo from "@/components/guia/GuiaCapitulo";
import { getInteractivo } from "@/components/guia/interactivos";
import { getCapitulo } from "@/lib/guia/guias";

export default async function CapituloPage({ params }: { params: Promise<{ capitulo: string }> }) {
  const { capitulo: id } = await params;
  const datos = getCapitulo("per", id);
  if (!datos) notFound();
  return (
    <GuiaCapitulo guia={datos.guia} capitulo={datos.capitulo} anterior={datos.anterior} siguiente={datos.siguiente}>
      {getInteractivo("per", id)}
    </GuiaCapitulo>
  );
}
