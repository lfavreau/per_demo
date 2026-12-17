-- Reingreso: vínculo opcional de una persona con su acompañamiento anterior.
--   previousCaseId:  caso anterior en la app (cerrado), sin clave foránea.
--   previousCaseRef: referencia a un caso fuera de la app o anterior a ella (nunca nombre ni RUN).
-- Solo agrega dos columnas opcionales, cero datos: segura de aplicar contra una base con datos reales.
-- Aplicar a mano contra Turso con scripts/aplicar-migracion-sql.ts. Antes de aplicar: respaldo verificado.
-- Debe estar aplicada ANTES de que Vercel despliegue el código que lee PACandidate.previousCaseId.

ALTER TABLE "PACandidate" ADD COLUMN "previousCaseId" TEXT;
ALTER TABLE "PACandidate" ADD COLUMN "previousCaseRef" TEXT;
