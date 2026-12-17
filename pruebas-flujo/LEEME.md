# Pruebas de flujo

- Plan: `docs/PlanPruebasFlujo.md` · Resultados: `pruebas-flujo/RESULTADOS.md`
- Crear base virgen: `npx tsx pruebas-flujo/crear-base-virgen.ts`
- Correr: `npm run probar:flujo` (reinicia `respaldos/pruebas-flujo.db` desde la virgen; los datos quedan ahí)
- La app local apunta a `respaldos/pruebas-flujo.db` (`LOCAL_SQLITE_URL` en `.env.local`). Copia previa de `.env.local`: `respaldos/env.local.antes-de-pruebas-flujo`.
