import ListaCapitulos from "@/components/guia/ListaCapitulos";
import { getGuia } from "@/lib/guia/guias";

export default function Indice() {
  const guia = getGuia("coordinacion");
  return (
    <div className="space-y-4 max-w-2xl">
      <header>
        <h1 className="text-lg font-extrabold text-slate-900">{guia.titulo}</h1>
        <p className="text-xs text-slate-600 mt-1">
          Aprende practicando. Todo lo que hagas en los ejercicios ocurre solo en tu pantalla: nada se guarda.
        </p>
      </header>
      <ListaCapitulos guia={guia} />
    </div>
  );
}
