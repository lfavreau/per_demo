"use client";

import type { ReactNode } from "react";
import Marco from "./Marco";

/** Los sandboxes se pueden anidar en uno mayor (recorridos): solo el exterior dibuja el marco de práctica. */
export default function Envoltorio({ marco = true, children }: { marco?: boolean; children: ReactNode }) {
  return marco ? <Marco>{children}</Marco> : <div className="space-y-3">{children}</div>;
}
