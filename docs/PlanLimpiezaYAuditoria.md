# Plan Técnico Detallado: Retiro Total de Google APIs y Arquitectura de Auditoría/Respaldo

**Proyecto**: Plataforma de Coordinación PER 2026–2027 (SENDA / ONG Vínculos)  
**Repositorio oficial**: `per_demo` (`https://github.com/lfavreau/per_demo`)  
**Stack**: Next.js 16 (App Router) · TypeScript · Prisma 7 · SQLite local / Turso (LibSQL) en producción · Vercel  
**Estado de este documento**: Plan de ejecución (no modifica producción hasta aprobar cada fase)

---

## 0. Objetivos y Principios de Arquitectura

Este plan resuelve dos líneas de trabajo complementarias:

1. **Parte A — Retiro definitivo de Google APIs (código y base de datos)**: dejar la plataforma 100% autocontenida sobre SQLite/Turso, verificando previamente que **no se pierda ningún dato real**, respaldando y documentando cualquier dato existente en los antiguos campos de Google, y dejando una base de datos limpia y lista para operar en local y producción.
2. **Parte B — Trazabilidad completa y ordenada**: cubrir todos los huecos actuales de auditoría (inicios/cierres de sesión, IP y dispositivo, consultas de lectura sensibles, creación de candidatos, respaldo de personas/casos eliminados e historial de ediciones sobrescritas de formularios y notas), **separando los datos de consulta frecuente de los logs fríos** para no degradar el rendimiento de Turso ni ensuciar la vista diaria de administración.

### Principios innegociables del proyecto

* **Aislamiento Demo / Real (`isDemo`)**: toda nueva tabla de auditoría, archivo o historial debe incluir `isDemo Boolean @default(false)` y filtrar estrictamente por modo en lecturas, exportaciones y scripts de limpieza (`scripts/limpiar-datos-reales.ts`).
* **Privacidad SENDA (Leyes N° 19.628 y N° 20.584 + `CLAUDE.md`)**:
  * Nunca registrar contraseñas ni tokens en logs (ni en intentos fallidos).
  * No exponer nombres legales, RUN ni `alias` en notificaciones, reportes ni en el CSV operativo estándar de `/admin/auditoria`.
  * Los archivos forenses con contenido íntegro (`DeletedRecordArchive`, `EntityVersionHistory`) deben quedar en tablas separadas con acceso exclusivo `ADMIN`.
* **Inmutabilidad histórica**: nunca borrar ni reescribir filas históricas de `AuditLog` (incluidas las 11 entradas antiguas `GOOGLE_DRIVE_PROVISION_CASE`).
* **Migraciones SQL explícitas**: en producción (Turso) no se usa `prisma db push`; cada cambio de esquema lleva su archivo SQL en `prisma/migrations/<fecha>_<nombre>/migration.sql`, probado primero sobre una copia local de Turso antes de aplicarlo en producción.

### Arquitectura de datos por temperatura de consulta (Hot / Warm / Cold)

```mermaid
flowchart LR
    subgraph HOT["Capa 1: HOT — Operación diaria (alta consulta)"]
        H1["PACandidate (+ createdByUserId)"]
        H2["PACase · Task · SessionLog · IAPRecord"]
        H3["Supervision"]
    end

    subgraph WARM["Capa 2: WARM — Auditoría de gestión (/admin/auditoria)"]
        W1["AuditLog (+ ip, userAgent)\nMutaciones de negocio 100% cubiertas"]
    end

    subgraph COLD["Capa 3: COLD — Trazabilidad forense (consulta esporádica)"]
        C1["AuthAccessLog\nLogins / Logouts / Fallos"]
        C2["ReadAccessLog\nLecturas sensibles (con ventana 15 min)"]
        C3["EntityVersionHistory\nVersiones previas de formularios y notas"]
        C4["DeletedRecordArchive\nSnapshots completos antes de borrar"]
    end

    HOT -->|"Escrituras de negocio"| WARM
    HOT -->|"Antes de sobrescribir"| C3
    HOT -->|"Antes de eliminar"| C4
    HOT -.->|"Lecturas sensibles"| C2
```

| Capa | Tablas | Frecuencia de consulta | Volumen esperado | Quién consulta | Política de retención |
|---|---|---|---|---|---|
| **Hot** | `PACandidate`, `PACase`, `Task`, `SessionLog`, `IAPRecord`, etc. | Constante (cada pantalla) | Bajo / estable | PER, Coord, Admin | Permanente durante el convenio |
| **Warm** | `AuditLog` | Periódica (seguimiento y auditoría SENDA) | Medio (~cientos/mes) | Admin (`/admin/auditoria`) | Permanente en Turso, paginada y exportable a CSV |
| **Cold — Accesos** | `AuthAccessLog` | Esporádica (incidentes / control de uso) | Medio (~decenas/día) | Admin (pestaña dedicada) | Permanente o archivado > 12 meses |
| **Cold — Lecturas** | `ReadAccessLog` | Solo ante auditoría/incidente de privacidad | Alto si no se deduplica | Admin (consulta por rango) | Ventana deduplicada 15 min + archivado frío > 90–180 días |
| **Cold — Versiones** | `EntityVersionHistory` | Solo si hay que revisar o recuperar una edición | Bajo-Medio (solo cuando hay sobrescritura) | Admin (búsqueda por entidad/caso) | Permanente durante el convenio |
| **Cold — Papelera** | `DeletedRecordArchive` | Solo ante recuperación o auditoría de borrados | Muy bajo (eventos puntuales) | Solo Admin | Retención controlada / purga programable |

---

# PARTE A — Retiro Efectivo de Google APIs (Código + BD) y Respaldo Documentado

## Diagnóstico real de la base de datos de Turso (respaldo `turso-2026-12-11T23-16-48.db`)

Al inspeccionar el respaldo verificado de producción (29 tablas, 1.872 filas), **estos son exactamente los datos presentes hoy en los slots de Google**:

| Tabla / Columna | Filas reales (`isDemo = 0`) | Filas demo (`isDemo = 1`) | Naturaleza del dato | Acción |
|---|---:|---:|---|---|
| `PACase.driveFolder*Id` (8 columnas) | **5** | 26 | En real: URLs/IDs reales de carpetas Drive antiguos. En demo: mocks (`drive_folder_case_*`). | **Respaldar y documentar los 5 reales** antes de eliminar las columnas. |
| `IAPRecord.driveDocId` | **5** | 0 | IDs reales de documentos Google Docs antiguos (`1CugF46...`). | **Respaldar y documentar los 5 reales** antes de eliminar la columna. |
| `PERProfile.driveFolderId` | 0 | 10 | Solo strings mock de demo (`drive_folder_bio_per_0`). | Eliminar columna sin pérdida real. |
| `PACase.actaPrimerEncuentroDriveId` | 0 | 20 | Solo strings mock de demo (`drive_acta_*`). | Eliminar columna sin pérdida real. |
| `Instrument.googleUrl` / `type` | 13 filas totales (catálogo compartido) | — | URLs placeholder de `docs.google.com` (`1FAIpQLSf123_...`, `1_acta_primer_encuentro`). **Hallazgo adicional**: hay instrumentos duplicados en Turso (IDs `cmrar1...` y UUIDs). | Renombrar `googleUrl` → `externalUrl`, cambiar `GOOGLE_FORM`/`GOOGLE_DOC` → `EXTERNAL_FORM`/`EXTERNAL_DOC`, limpiar URLs placeholder y revisar duplicados. |
| `Task.googleUrl` | 0 | 8 | Solo URLs demo (`https://forms.example.org/...`). | Renombrar `googleUrl` → `externalUrl` (conserva soporte para enlaces externos genéricos). |
| `DriveFileRef`, `CalendarEventRef` | 0 | 0 | Tablas completamente vacías. | Eliminar tablas (`DROP TABLE`). |
| `PACandidate.interviewDriveFileId`, `Instrument.googleResourceId`, `Task.driveFileId`, `Task.calendarEventId`, `IAPRecord.backgroundNotesDriveId`, `Supervision.calendarEventId`, `Supervision.driveActaId`, `TrainingRecord.evidenceDriveId`, `DocumentRecord.revisionId`, `DocumentRecord.driveFolderId`, `NetworkActivation.driveDocId`, `Phase5Record.driveUrl` | 0 | 0 | Todas vacías en real y demo (`NetworkActivation.driveDocId` → `documentRef`; `Phase5Record.driveUrl` → `documentUrl`). | Eliminar columnas muertas / renombrar las 2 funcionales. |
| `AuditLog` (`GOOGLE_DRIVE_PROVISION_CASE`) | **11** | — | Eventos históricos de noviembre 2026. | **NO borrar ni alterar** (la auditoría es inmutable). |

---

## Fase A1 — Verificación previa y respaldo documentado de slots de Google

**Objetivo**: garantizar con evidencia verificable que ningún dato productivo se elimina sin quedar respaldado y documentado antes de migrar Turso.

1. **Respaldo íntegro previo de Turso (fuente inmutable)**:
   * Ejecutar `npx tsx --env-file=.env.turso scripts/respaldar-base.ts --turso` justo antes de cualquier cambio en producción.
   * Guardar el archivo resultante en `respaldos/turso-pre-migracion-<fecha>.db` (ignorado por Git) y registrar su hash SHA-256.
2. **Crear script de respaldo documentado `scripts/respaldar-slots-google.ts`**:
   * Solo lectura sobre `--turso` o `--db <archivo>`.
   * Inspecciona **todas** las tablas y columnas que se eliminarán o modificarán en la migración.
   * Si encuentra cualquier valor no nulo (especialmente los 5 `PACase`, los 5 `IAPRecord` y los 13 `Instrument`), genera dos artefactos en `respaldos/` (ignorados por Git):
     1. `respaldos/google-slots-backup-<fecha>.json`: volcado estructurado por tabla, `id`, `code` (sin datos personales), `isDemo`, columna y valor exacto + timestamp + conteos.
     2. `respaldos/google-slots-backup-<fecha>.md`: informe legible en Markdown con la tabla resumen (qué casos/registros tenían IDs antiguos de Drive, qué valores tenían los instrumentos, y confirmación de que el resto de columnas estaba en 0).
   * Incluye un modo `--verificar` que falla con código distinto de 0 si descubre valores reales no esperados en columnas marcadas como vacías (freno de seguridad antes de migrar).
3. **Checkpoint A1**: revisar el informe `.md` generado y confirmar que los únicos datos reales en slots de Google son esos 5 casos + 5 IAP (o los que reporte el momento de ejecución) y que están respaldados.

---

## Fase A2 — Limpieza definitiva de código, esquema, catálogo y entorno

**Estado actual en `per_demo/`**: ya se realizó la primera pasada limpia en local (25 archivos, `prisma/schema.prisma`, `prisma/migrations/20261211_remove_google_workspace/migration.sql`, `tsc` en 0 errores). Para dejar el retiro **100% cerrado** falta completar y verificar:

1. **Revisión de residuos sutiles en el esquema (`prisma/schema.prisma`)**:
   * `Supervision.modality`: hoy el comentario y opciones mencionan `"MEET"` (Google Meet). Evaluar si renombrar/estandarizar la etiqueta UI a `"Videollamada"` manteniendo compatibilidad con posibles valores `"MEET"` o migrar `"MEET"` → `"VIDEOLLAMADA"`.
   * `DocumentRecord`: verificar si esta tabla (hoy con 0 filas reales y 0 usos en `src/`) se mantiene para futuros adjuntos locales o se archiva/elimina en una migración limpia.
   * `Instrument.templateFileId`: hoy guarda strings mock heredados (`mock_template_*`). Confirmar si se deja opcional/null o se elimina.
   * **Decisión sobre instrumentos `EXTERNAL_LINK` (ej. Encuesta de Satisfacción PA)**:
     * *Opción 1 (actual, recomendada a corto plazo)*: mantener `submissionMode = "EXTERNAL_LINK"` con columna genérica `externalUrl` (sin depender de Google; admite cualquier URL institucional de SENDA o encuesta web).
     * *Opción 2 (100% nativo en BD)*: convertir la *Encuesta de Satisfacción PA* en un formulario `NATIVE_FORM` más dentro de `src/lib/instrument-itinerary.ts`, eliminando toda dependencia de enlaces externos.
2. **Saneamiento de instrumentos duplicados en Turso** (hallazgo del respaldo):
   * En Turso conviven instrumentos duplicados de un seed antiguo (`cmrar1...`) y del script de catálogo (`4f12802f...`).
   * Crear script de diagnóstico `scripts/auditar-instrumentos-duplicados.ts` que muestre qué `Task` apuntan a cada ID antes de archivar (`status = 'ARCHIVADO'`) los duplicados sin uso. **No borrar instrumentos referenciados por tareas reales.**
3. **Limpieza de entorno y despliegue**:
   * Verificar en **Vercel Dashboard → Project Settings → Environment Variables** que no exista ninguna variable `GOOGLE_*` (como `GOOGLE_APPS_SCRIPT_URL`, `GOOGLE_SERVICE_ACCOUNT_*`, etc.) y eliminarlas si existen.
   * Confirmar en `.env.local` que ya no existe `GOOGLE_APPS_SCRIPT_URL` (ya limpiado en local).
   * Confirmar con barrido `Select-String` que no quede ninguna referencia a Google Workspace/Drive/Forms/Calendar/Apps Script en `src/`, `prisma/`, `scripts/`, `tests/` ni `docs/` (solo permanecen `next/font/google` para la fuente Geist y menciones a Google Chrome como navegador).

---

## Fase A3 — Dejar la BD final lista para la app (Local y Producción Turso)

1. **Base de datos local para desarrollo seguro**:
   * Mantener `per_demo/dev.db` **solo con datos demo** (porque `dev.db` está en el repo público de GitHub).
   * Trabajar contra datos reales locales usando la copia migrada `per_demo/respaldos/local-turso.db` mediante `LOCAL_SQLITE_URL="file:respaldos/local-turso.db"` en `.env.local` (ambos ignorados por Git).
   * Al actualizar `prisma/schema.prisma`, ejecutar siempre `npx prisma generate`, borrar `.next` si Turbopack estaba corriendo, y reiniciar `npm run dev`.
2. **Aplicación controlada en Turso (producción)**:
   * Paso 1: Ejecutar `scripts/respaldar-base.ts --turso` (respaldo total).
   * Paso 2: Ejecutar `scripts/respaldar-slots-google.ts --turso` (respaldo documentado de slots de Google).
   * Paso 3: Probar la migración SQL completa en una copia local recién descargada y verificar conteos de filas antes y después (deben coincidir exactamente en todas las tablas vivas).
   * Paso 4: Aplicar `prisma/migrations/20261211_remove_google_workspace/migration.sql` en Turso en una ventana de baja actividad (preferentemente en una transacción o batch verificado) y sincronizar el deploy de Vercel con el código ya actualizado para evitar desajuste entre esquema y código desplegado.
   * Paso 5: Verificación de humo en producción (`/login`, `/admin`, `/admin/reportes`, `/admin/auditoria`, `/coordinacion/casos`, `/per`).

---

# PARTE B — Arquitectura Completa de Registros, Auditoría e Historial

## Resumen de brechas a cerrar y dónde vive cada registro

| Requerimiento | Tabla destino | Capa | ¿Visible en `/admin/auditoria`? |
|---|---|---|---|
| Inicios y cierres de sesión + intentos fallidos | `AuthAccessLog` | Cold / Warm | En pestaña dedicada **Accesos** (no satura la bitácora operativa) |
| IP y dispositivo (User-Agent parseado) | `AuditLog`, `AuthAccessLog`, `ReadAccessLog`, `EntityVersionHistory`, `DeletedRecordArchive` | Warm / Cold | Sí (columna opcional / tooltip en auditoría y CSV) |
| Consultas de lectura sensibles | `ReadAccessLog` | Cold | Pestaña **Lecturas** bajo demanda + exportación por fechas (con ventana de deduplicación de 15 min) |
| Registro de candidatos (quién creó cada candidata) | `PACandidate.createdByUserId` + `AuditLog` (`CREATE_CANDIDATE`) | Hot + Warm | Sí, en bitácora operativa y en la ficha/tabla de candidatas si se necesita |
| Datos de gente eliminada | `DeletedRecordArchive` + resumen en `AuditLog` | Cold + Warm | Resumen en `AuditLog`; snapshot íntegro en pestaña **Eliminados** (solo `ADMIN`) |
| Ediciones sobrescritas de formularios y notas | `EntityVersionHistory` + evento en `AuditLog` | Cold + Warm | Evento en `AuditLog`; diff/versiones anteriores en pestaña **Versiones** o detalle de actividad (solo `ADMIN`) |
| Resto de acciones de coordinación sin auditoría | `AuditLog` | Warm | Sí, en la bitácora operativa principal |

---

## Fase B1 — Contexto de solicitud (IP + Dispositivo) y Helper de Auditoría

### 1. Qué es posible capturar en Next.js + Vercel (y sus límites reales)

En Server Actions y Server Components (`import { headers } from "next/headers"`):
* **IP del cliente**:
  * En Vercel, `x-forwarded-for` (primer valor de la lista separada por comas) o `x-real-ip`.
  * En local: `127.0.0.1` / `::1` o `"local"`.
  * *Nota técnica*: en redes celulares (CGNAT) o VPN la IP puede compartirse o cambiar entre sesiones, pero es el estándar de trazabilidad web.
* **Dispositivo / navegador**:
  * Header `user-agent` completo + Client Hints (`sec-ch-ua-platform`, `sec-ch-ua-mobile`) cuando el navegador los envía.
  * Parseo liviano (sin librerías pesadas) a un resumen legible: ej. `"Android · Chrome · Móvil"`, `"Windows · Edge · Escritorio"`, `"iOS · Safari · Móvil"`.
  * *Nota técnica*: un navegador web nunca expone IMEI, MAC ni número de serie del teléfono por privacidad; la combinación `ip` + `deviceSummary` + `userAgent` es el máximo estándar web disponible.

### 2. Archivos a crear

* **`src/lib/request-context.ts`**:
  * `getRequestMetadata(): Promise<{ ip: string; userAgent: string | null; deviceSummary: string }>`
  * Maneja de forma segura llamadas fuera de request HTTP (ej. scripts o tests Vitest, devolviendo `{ ip: "system", userAgent: null, deviceSummary: "Sistema/Test" }`).
* **`src/server/services/audit.service.ts`**:
  * `recordAudit(tx, input)`: función única para escribir en `AuditLog` que inyecta automáticamente `ip`, `userAgent`, `deviceSummary`, valida `isDemo`, y serializa `previousValue` / `newValue` de forma segura (truncando si supera un límite sano y evitando accidentalmente campos prohibidos como `password`).
  * `recordAuthEvent(input)`: escribe en `AuthAccessLog`.
  * `recordReadAccess(input)`: escribe en `ReadAccessLog` con deduplicación.
  * `recordEntityVersion(tx, input)`: escribe en `EntityVersionHistory` solo si hubo cambios reales.
  * `archiveDeletedRecord(tx, input)`: escribe en `DeletedRecordArchive` dentro de la misma transacción de borrado.

---

## Fase B2 — Inicios y cierres de sesión (`AuthAccessLog`)

### Modelo Prisma

```prisma
model AuthAccessLog {
  id             String   @id @default(cuid())
  eventType      String   // "LOGIN_SUCCESS", "LOGIN_FAILED", "LOGOUT"
  userId         String?
  user           User?    @relation(fields: [userId], references: [id], onDelete: SetNull)
  emailAttempted String?  // identificador ingresado (nunca contraseña)
  role           String?
  failureReason  String?  // "email_not_found", "invalid_password", "user_inactive", "missing_password"
  ip             String?
  userAgent      String?
  deviceSummary  String?
  isDemo         Boolean  @default(false)
  createdAt      DateTime @default(now())

  @@index([isDemo, createdAt])
  @@index([userId, createdAt])
  @@index([eventType, createdAt])
}
```

### Puntos de integración

* `src/app/actions/auth.ts`:
  * `loginAction`:
    * Si falla la validación o `login(...)` devuelve error → registrar `LOGIN_FAILED` con `emailAttempted`, `failureReason`, `isDemo`, `ip`, `deviceSummary`. **Nunca guardar `password`.**
    * Si tiene éxito → registrar `LOGIN_SUCCESS` con `userId`, `role`, `isDemo`, `ip`, `deviceSummary`.
  * `logoutAction`:
    * Leer `getCurrentUser()` **antes** de borrar la cookie en `logout()` y registrar `LOGOUT` con `userId`, `role`, `isDemo`, `ip`, `deviceSummary`.
* **Por qué en tabla separada**: los logins/logouts ocurren todos los días muchas veces; separarlos evita que en `/admin/auditoria` tengas que pasar por 80 logins para encontrar quién egresó un caso o validó una bitácora.

---

## Fase B3 — Registro de candidatos y cobertura 100% de mutaciones en `AuditLog`

### 1. Cambios de esquema

* En `PACandidate` (capa Hot):
  ```prisma
  createdByUserId String?
  createdBy       User?   @relation("CandidatesCreated", fields: [createdByUserId], references: [id], onDelete: SetNull)
  ```
  Esto permite saber de inmediato quién ingresó cada persona sin tener que cruzar logs históricos.
* En `AuditLog` (capa Warm):
  * Mantener `ip String?` (ahora poblado siempre) y agregar `userAgent String?` y `deviceSummary String?`.
  * Agregar índice `@@index([isDemo, timestamp])` y `@@index([entityType, entityId])` para consultas rápidas con miles de filas.

### 2. Acciones faltantes a conectar con `recordAudit(...)`

| Archivo | Acción | `action` en `AuditLog` | Qué guarda (sin PII) |
|---|---|---|---|
| `src/app/actions/coordinator.ts` | `createCandidateAction` | `CREATE_CANDIDATE` | `createdByUserId` en fila + `{ regionId, status, gender, ageRange }` |
| `src/app/actions/coordinator.ts` | `freezeSnapshotAction` | `FREEZE_REPORT_SNAPSHOT` | `{ periodKey, regionId, cutOffDate }` |
| `src/server/services/itinerary.service.ts` | `ensureWithdrawalStep` | `INITIATE_WITHDRAWAL` | `{ paCaseId, kind, taskId }` |
| `src/server/services/itinerary.service.ts` | `cancelWithdrawal` | `CANCEL_WITHDRAWAL` | `{ paCaseId, cancelledTaskIds }` |

* **Actualización de los 23 puntos existentes**: reemplazar llamadas directas a `tx.auditLog.create(...)` por `recordAudit(tx, ...)` para que **todos** los eventos existentes capturen también `ip` y `deviceSummary` de forma uniforme.

---

## Fase B4 — Respaldo de datos de gente eliminada (`DeletedRecordArchive`)

**Problema actual**: `deletePersona` borra físicamente la persona (`PACandidate`), sus `PACase` y 14 tablas relacionadas, dejando en `AuditLog` solo `{"cases":[],"tasks":0,"sessions":0}` con `previousValue: null`.

**Decisión de diseño**: mantener el **borrado físico de las tablas operativas** (así todos los KPIs, reportes SENDA, topes de 1 caso activo por PER y contadores siguen exactos sin riesgo de incluir registros eliminados por olvido de `where: { deletedAt: null }`), **combinado con un archivo forense atómico en tabla fría** ejecutado dentro de la misma transacción de Prisma.

### Modelo Prisma

```prisma
model DeletedRecordArchive {
  id                String    @id @default(cuid())
  entityType        String    // "PACandidate", "PACase", "User"
  entityId          String
  entityCode        String?   // ej. "PA-MET-014" o email/username si es PER
  regionId          String?
  deletedByUserId   String
  deletedByRole     String
  reason            String?
  relatedCountsJson String    // ej. {"cases":1,"tasks":6,"sessions":2,"iaps":1}
  snapshotJson      String    // volcado JSON completo de la entidad y sus registros hijos antes del DELETE
  ip                String?
  deviceSummary     String?
  isDemo            Boolean   @default(false)
  deletedAt         DateTime  @default(now())

  @@index([isDemo, deletedAt])
  @@index([entityType, entityId])
  @@index([regionId, deletedAt])
}
```

### Puntos de integración

1. **`deletePersona` (`src/server/services/cases.service.ts`)**:
   * Dentro de `prisma.$transaction(...)`, **antes** del primer `deleteMany`:
     * Leer el árbol completo de la persona (`PACandidate`, sus `PACase`, `Task`, `TaskEvent`, `Feedback`, `IAPRecord`, `IAPDomainMap`, `IAPGoal`, `SessionLog`, `CaseStatusHistory`, `CaseStageHistory`, `ContactAttempt`, `NetworkActivation`, `Alert`).
     * Guardar el árbol en `DeletedRecordArchive` (tabla fría).
     * En `AuditLog` (`DELETE_PERSONA`), poblar `previousValue` con el resumen seguro (sin `alias` ni notas en texto abierto: `{ regionId, status, caseCodes, counts }`) y `newValue` con `{ archiveId }` apuntando al registro en `DeletedRecordArchive`.
2. **`deletePERUserAction` (`src/app/actions/admin.ts`)**:
   * Guardar el snapshot del `User` (excluyendo cualquier hash/secreto) y `PERProfile` + `TrainingRecord` en `DeletedRecordArchive` antes del borrado.

---

## Fase B5 — Historial de ediciones sobrescritas de formularios y notas (`EntityVersionHistory`)

**Problema actual**: al reenviar un paso del itinerario devuelto, cuando coordinación edita directamente un paso (`editItineraryStepAsStaffAction`), o al editar `PACandidate.notes` / `PACase.notes` / un `SessionLog`, el texto o `contentJson` anterior se sobrescribe y se pierde.

### Modelo Prisma

```prisma
model EntityVersionHistory {
  id                  String   @id @default(cuid())
  entityType          String   // "TASK_FORM", "SESSION_LOG", "CANDIDATE_NOTES", "CASE_NOTES"
  entityId            String
  paCaseId            String?
  versionNumber       Int      // 1, 2, 3... correlativo por (entityType, entityId)
  previousContentJson String   // estado completo ANTES de sobrescribir
  newContentJson      String   // estado completo DESPUÉS de sobrescribir
  changedFieldsJson   String?  // lista de claves modificadas, ej. ["objetivo", "plazo"]
  editedByUserId      String
  editedByRole        String
  reason              String?
  ip                  String?
  deviceSummary       String?
  isDemo              Boolean  @default(false)
  createdAt           DateTime @default(now())

  @@index([entityType, entityId, versionNumber])
  @@index([paCaseId, createdAt])
  @@index([isDemo, createdAt])
}
```

### Puntos exactos de captura (solo cuando ya había contenido previo y cambió)

1. **`submitItineraryStep` (`src/server/services/itinerary.service.ts`)**:
   * Cubre tanto reenvíos del PER (`submitItineraryStepAction`) como ediciones directas de Coordinación/Admin (`editItineraryStepAsStaffAction`) y sincronizaciones offline (`syncOfflineItineraryStepsAction`).
   * Si `task.contentJson` previo es distinto de `null` y difiere del nuevo JSON normalizado → crear fila en `EntityVersionHistory` (`entityType: "TASK_FORM"`, `paCaseId: task.paCaseId`) dentro de la misma transacción.
2. **`updatePersonaAction` (`src/app/actions/coordinator.ts`)**:
   * Si cambia `notes`, `status`, `gender`, `ageRange` o `sourceCenter` (almacenado en la tabla fría con acceso solo `ADMIN`) → registrar versión anterior y nueva en `EntityVersionHistory` (`entityType: "CANDIDATE_NOTES"`).
3. **`SessionLog` (si se agrega o existe edición/corrección de registro devuelto)** y **`PACase.notes`**:
   * Aplicar el mismo patrón: comparar estado anterior vs. nuevo y registrar solo si hubo cambio efectivo.

---

## Fase B6 — Registro de consultas de lectura sensibles (`ReadAccessLog`)

**Reto clave**: si se registra cada request de Next.js, un usuario activo generaría decenas de filas por minuto (por navegación, `revalidatePath`, polling de campana cada 15s, etc.), inflando Turso con ruido inútil.

### Estrategia ordenada y eficiente

1. **Qué lecturas SÍ se registran** (solo recursos sensibles o reportes):
   * `CASE_DETAIL`: apertura de ficha de caso / historial de actividades (`/coordinacion/casos` detalle, `/per/casos/[caseId]/etapa`, apertura de `ActivityModal` si es por action/route).
   * `CANDIDATES_VIEW`: acceso al listado de personas acompañadas (`/coordinacion/candidatas`).
   * `REPORTS_VIEW`: consulta de reportes SENDA (`/admin/reportes`).
   * `AUDIT_VIEW`: acceso a `/admin/auditoria`.
   * `EXPORT_CSV`: toda descarga de CSV (auditoría o reportes) — **sin deduplicación**, siempre 1 a 1.
2. **Qué NO se registra**:
   * Polling de notificaciones (`getUserNotificationsAction`), carga de layout/shell, assets estáticos, Service Worker, `/login`.
3. **Deduplicación por ventana de enfriamiento (15 minutos)**:
   * Antes de insertar en `ReadAccessLog` (excepto `EXPORT_CSV`), verificar si existe un registro del mismo `(userId, resourceType, resourceId)` en los últimos 15 minutos. Si existe, omitir el duplicado.
   * Resultado: en vez de 40 filas por recargas de la misma ficha en una sesión de trabajo, queda **1 registro limpio** que demuestra quién consultó qué ficha y en qué bloque horario.
4. **Tolerancia a fallos**:
   * Envuelto en `try/catch`: un fallo puntual al escribir en `ReadAccessLog` jamás debe impedir que un PER o coordinador abra un caso.

### Modelo Prisma

```prisma
model ReadAccessLog {
  id            String   @id @default(cuid())
  userId        String
  role          String
  resourceType  String   // "CASE_DETAIL", "CANDIDATES_VIEW", "REPORTS_VIEW", "AUDIT_VIEW", "EXPORT_CSV"
  resourceId    String?  // ej. paCaseId o código de reporte
  regionId      String?
  ip            String?
  deviceSummary String?
  isDemo        Boolean  @default(false)
  accessedAt    DateTime @default(now())

  @@index([isDemo, accessedAt])
  @@index([userId, resourceType, resourceId, accessedAt])
}
```

---

## Fase B7 — Consola `/admin/auditoria` y Gestión de Logs Fríos

### 1. Mejoras a la vista `/admin/auditoria` (`src/app/(admin)/admin/auditoria/page.tsx`)

* **Pestañas separadas por temperatura** (para no mezclar ruido con gestión diaria):
  1. **Movimientos (`AuditLog`)** — vista por defecto:
     * Quitar el límite duro `take: 100` → paginación real (50 por página).
     * Filtros por URL (`searchParams`): rango de fechas (`desde`/`hasta`), `rol`, `usuario`, `acción`, `entidad` / búsqueda por ID o código.
     * Mostrar **nombre y usuario** (haciendo `include: { user: { select: { name, email, username } } }`) en lugar de solo `userId`.
     * Mostrar columna compacta de **IP / Dispositivo** (con tooltip del `userAgent`).
     * **Exportación CSV desde servidor** (Route Handler `/api/admin/auditoria/export` protegido por sesión `ADMIN`) que exporta **todos** los registros que coinciden con el filtro activo, no solo los 100 de la pantalla, y registra un `EXPORT_CSV` en `ReadAccessLog`.
  2. **Accesos (`AuthAccessLog`)** — consulta bajo demanda (filtros por tipo `LOGIN_SUCCESS`/`LOGIN_FAILED`/`LOGOUT`, usuario y fechas).
  3. **Versiones (`EntityVersionHistory`)** — búsqueda por caso (`paCaseId`) o entidad para inspeccionar contenido anterior vs. nuevo.
  4. **Eliminados (`DeletedRecordArchive`)** — listado de registros eliminados (solo `ADMIN`) con vista expandible del snapshot guardado.
  5. **Lecturas (`ReadAccessLog`)** — tabla filtrable por fechas/usuario/recurso (cargada solo al seleccionar la pestaña).

### 2. Script de archivado frío (`scripts/archivar-logs-frios.ts`)

Para mantener Turso ágil y liviano a lo largo de los 18 meses del convenio (2026–2027):
* Modo simulación por defecto (`--turso --dias 180`), y aplicación con `--aplicar --confirmar-produccion`.
* Exporta a `respaldos/archivo-frio-<fecha>.db` (SQLite verificado) los registros de `ReadAccessLog` y `AuthAccessLog` anteriores al umbral elegido, verifica conteo 1:1 y recién entonces purga esas filas antiguas de Turso.
* `AuditLog`, `EntityVersionHistory` y `DeletedRecordArchive` **no se podan** durante el pilotaje salvo solicitud expresa, por su valor probatorio ante auditorías de SENDA.

### 3. Actualización de scripts transversales

* Actualizar `scripts/limpiar-datos-reales.ts`, `prisma/seed.ts`, `tests/setup/prepare-db.ts` y `src/server/services/demo.service.ts` para incluir las 4 nuevas tablas (`AuthAccessLog`, `ReadAccessLog`, `EntityVersionHistory`, `DeletedRecordArchive`) en el orden correcto de borrado/aislamiento `isDemo`.

---

## Orden de Ejecución Sugerido y Estimación

| Orden | Fase | Entregable principal | Estimación |
|---:|---|---|---|
| 1 | **A1** | `scripts/respaldar-slots-google.ts` + respaldo verificado y documentado de los 5 casos/5 IAP reales y catálogo en Turso | 1 h |
| 2 | **A2 + A3** | Cierre de residuos menores (`MEET`, duplicados de `Instrument`, vars de Vercel) + aplicación controlada de `20261211_remove_google_workspace` en Turso | 1–2 h |
| 3 | **B1 + B2** | `request-context.ts`, `audit.service.ts`, tabla `AuthAccessLog` + login/logout/fallos con IP y dispositivo | 2 h |
| 4 | **B3** | `PACandidate.createdByUserId` + auditoría de las 7 actions faltantes + migración de los 23 `auditLog.create` al helper único | 2 h |
| 5 | **B4** | Tabla `DeletedRecordArchive` + snapshot atómico en `deletePersona` y `deletePERUserAction` | 1.5 h |
| 6 | **B5** | Tabla `EntityVersionHistory` + captura de sobrescrituras en `submitItineraryStep`, `updatePersonaAction` y notas | 2 h |
| 7 | **B6** | Tabla `ReadAccessLog` + deduplicación de 15 min en vistas sensibles y exportaciones CSV | 1.5 h |
| 8 | **B7** | Renovación de `/admin/auditoria` (pestañas Hot/Warm/Cold, filtros, paginación, CSV completo) + `scripts/archivar-logs-frios.ts` + batería de pruebas Vitest | 3–4 h |

---

## Checklist de Verificación Antes de Producción

* [ ] Respaldo total de Turso (`respaldos/turso-pre-migracion-*.db`) descargado y verificado fila por fila.
* [ ] Respaldo documentado de slots de Google (`respaldos/google-slots-backup-*.json` y `.md`) revisado y archivado.
* [ ] `npx tsc --noEmit` con 0 errores y `npm test` (incluyendo nuevas pruebas para `AuthAccessLog`, `DeletedRecordArchive`, `EntityVersionHistory`, `ReadAccessLog` y `isDemo` en todas ellas) en verde.
* [ ] Verificado que ningún archivo en `respaldos/` ni `.env*` se sube a Git (`git status` limpio de datos reales).
* [ ] Migración SQL probada primero sobre `respaldos/local-turso.db` con verificación de conteos 1:1 antes de tocar Turso.
* [ ] Sin variables `GOOGLE_*` remanentes en Vercel ni referencias en el repositorio.
* [ ] Verificado en `/admin/auditoria` (modo demo y modo real separados) que:
  * Los logins exitosos y fallidos aparecen en *Accesos* con IP/dispositivo y sin contraseñas.
  * Crear una candidata guarda `createdByUserId` y evento `CREATE_CANDIDATE`.
  * Eliminar una persona guarda su snapshot completo en `DeletedRecordArchive` y resumen sin PII en `AuditLog`.
  * Reenviar/editar un formulario del itinerario o notas guarda la versión previa en `EntityVersionHistory`.
  * Abrir una ficha repetidamente en menos de 15 min genera 1 sola entrada en `ReadAccessLog`; exportar CSV registra cada descarga.
