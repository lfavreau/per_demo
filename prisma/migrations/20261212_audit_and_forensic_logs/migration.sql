-- Parte B: Trazabilidad completa, auditoría y archivo forense (Hot / Warm / Cold)

ALTER TABLE "PACandidate" ADD COLUMN "createdByUserId" TEXT REFERENCES "User"("id") ON DELETE SET NULL;

ALTER TABLE "AuditLog" ADD COLUMN "userAgent" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "deviceSummary" TEXT;

CREATE INDEX IF NOT EXISTS "AuditLog_isDemo_timestamp_idx" ON "AuditLog"("isDemo", "timestamp");
CREATE INDEX IF NOT EXISTS "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

CREATE TABLE IF NOT EXISTS "AuthAccessLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventType" TEXT NOT NULL,
    "userId" TEXT,
    "emailAttempted" TEXT,
    "role" TEXT,
    "failureReason" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "deviceSummary" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthAccessLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "AuthAccessLog_isDemo_createdAt_idx" ON "AuthAccessLog"("isDemo", "createdAt");
CREATE INDEX IF NOT EXISTS "AuthAccessLog_userId_createdAt_idx" ON "AuthAccessLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuthAccessLog_eventType_createdAt_idx" ON "AuthAccessLog"("eventType", "createdAt");

CREATE TABLE IF NOT EXISTS "DeletedRecordArchive" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityCode" TEXT,
    "regionId" TEXT,
    "deletedByUserId" TEXT NOT NULL,
    "deletedByRole" TEXT NOT NULL,
    "reason" TEXT,
    "relatedCountsJson" TEXT NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "ip" TEXT,
    "deviceSummary" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "DeletedRecordArchive_isDemo_deletedAt_idx" ON "DeletedRecordArchive"("isDemo", "deletedAt");
CREATE INDEX IF NOT EXISTS "DeletedRecordArchive_entityType_entityId_idx" ON "DeletedRecordArchive"("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "DeletedRecordArchive_regionId_deletedAt_idx" ON "DeletedRecordArchive"("regionId", "deletedAt");

CREATE TABLE IF NOT EXISTS "EntityVersionHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "paCaseId" TEXT,
    "versionNumber" INTEGER NOT NULL,
    "previousContentJson" TEXT NOT NULL,
    "newContentJson" TEXT NOT NULL,
    "changedFieldsJson" TEXT,
    "editedByUserId" TEXT NOT NULL,
    "editedByRole" TEXT NOT NULL,
    "reason" TEXT,
    "ip" TEXT,
    "deviceSummary" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "EntityVersionHistory_entityType_entityId_versionNumber_idx" ON "EntityVersionHistory"("entityType", "entityId", "versionNumber");
CREATE INDEX IF NOT EXISTS "EntityVersionHistory_paCaseId_createdAt_idx" ON "EntityVersionHistory"("paCaseId", "createdAt");
CREATE INDEX IF NOT EXISTS "EntityVersionHistory_isDemo_createdAt_idx" ON "EntityVersionHistory"("isDemo", "createdAt");

CREATE TABLE IF NOT EXISTS "ReadAccessLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "regionId" TEXT,
    "ip" TEXT,
    "deviceSummary" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "accessedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "ReadAccessLog_isDemo_accessedAt_idx" ON "ReadAccessLog"("isDemo", "accessedAt");
CREATE INDEX IF NOT EXISTS "ReadAccessLog_userId_resourceType_resourceId_accessedAt_idx" ON "ReadAccessLog"("userId", "resourceType", "resourceId", "accessedAt");
