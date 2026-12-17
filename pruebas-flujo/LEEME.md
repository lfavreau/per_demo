# Pruebas de flujo

- Plan: `docs/PlanPruebasFlujo.md` · Resultados: `pruebas-flujo/RESULTADOS.md`
- Crear base virgen: `npx tsx pruebas-flujo/crear-base-virgen.ts` (repetir cada vez que cambie `prisma/schema.prisma`)
- Correr: `npm run probar:flujo` (reinicia `respaldos/pruebas-flujo.db` desde la virgen; los datos quedan ahí)
- La app local apunta a `respaldos/pruebas-flujo.db` (`LOCAL_SQLITE_URL` en `.env.local`). Copia previa de `.env.local`: `respaldos/env.local.antes-de-pruebas-flujo`.
- Los archivos corren en orden alfabético (`flujo-ampliado`, `flujo-completo`, `flujo-final-…`): el último usa casos de los anteriores.
- Detén `npm run dev` antes de correr las pruebas: Windows bloquea la base mientras el servidor la usa.
