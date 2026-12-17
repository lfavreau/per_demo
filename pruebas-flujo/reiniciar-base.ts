// globalSetup de vitest.flujo.config.mts: deja respaldos/pruebas-flujo.db igual a la base virgen antes de correr.
import { copyFileSync, existsSync, rmSync } from "node:fs";

const VIRGEN = "respaldos/pruebas-flujo-virgen.db";
const PRUEBAS = "respaldos/pruebas-flujo.db";

export default function setup() {
  if (!existsSync(VIRGEN)) {
    throw new Error(`Falta ${VIRGEN}. Créala con: npx tsx pruebas-flujo/crear-base-virgen.ts`);
  }
  try {
    for (const s of ["", "-wal", "-shm", "-journal"]) rmSync(`${PRUEBAS}${s}`, { force: true });
    copyFileSync(VIRGEN, PRUEBAS);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EPERM" || (e as NodeJS.ErrnoException).code === "EBUSY") {
      throw new Error(`${PRUEBAS} está en uso (¿npm run dev abierto?). Detén el servidor y vuelve a correr las pruebas.`);
    }
    throw e;
  }
}
