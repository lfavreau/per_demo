-- Elimina tablas y columnas heredadas de Google Workspace (Drive / Calendar)
-- y renombra los campos de enlaces/referencias externos a nombres genéricos.

DROP TABLE IF EXISTS "DriveFileRef";
DROP TABLE IF EXISTS "CalendarEventRef";

ALTER TABLE "PERProfile" DROP COLUMN "driveFolderId";
ALTER TABLE "PACandidate" DROP COLUMN "interviewDriveFileId";

ALTER TABLE "PACase" DROP COLUMN "actaPrimerEncuentroDriveId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderRegionId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderPerId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderCaseId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderVinculacionId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderConexionId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderFinalizacionId";
ALTER TABLE "PACase" DROP COLUMN "driveFolderValidadosId";

ALTER TABLE "Instrument" DROP COLUMN "googleResourceId";
ALTER TABLE "Instrument" RENAME COLUMN "googleUrl" TO "externalUrl";
UPDATE "Instrument" SET "type" = 'EXTERNAL_FORM' WHERE "type" = 'GOOGLE_FORM';
UPDATE "Instrument" SET "type" = 'EXTERNAL_DOC' WHERE "type" = 'GOOGLE_DOC';
UPDATE "Instrument" SET "externalUrl" = NULL WHERE "externalUrl" LIKE '%docs.google.com%';

ALTER TABLE "Task" RENAME COLUMN "googleUrl" TO "externalUrl";
ALTER TABLE "Task" DROP COLUMN "driveFileId";
ALTER TABLE "Task" DROP COLUMN "calendarEventId";

ALTER TABLE "IAPRecord" DROP COLUMN "backgroundNotesDriveId";
ALTER TABLE "IAPRecord" DROP COLUMN "driveDocId";

ALTER TABLE "Supervision" DROP COLUMN "calendarEventId";
ALTER TABLE "Supervision" DROP COLUMN "driveActaId";

ALTER TABLE "TrainingRecord" DROP COLUMN "evidenceDriveId";

ALTER TABLE "DocumentRecord" DROP COLUMN "revisionId";
ALTER TABLE "DocumentRecord" DROP COLUMN "driveFolderId";

ALTER TABLE "NetworkActivation" RENAME COLUMN "driveDocId" TO "documentRef";
ALTER TABLE "Phase5Record" RENAME COLUMN "driveUrl" TO "documentUrl";
