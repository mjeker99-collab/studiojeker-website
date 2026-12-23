-- Lead Research Engine: Regionen, Prüffälle, Einstellungen, Nachtrags-Import.
ALTER TABLE "Company" ADD COLUMN "reviewApproved" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "Company_status_regionKey_idx" ON "Company"("status", "regionKey");
ALTER TABLE "Lead" ADD COLUMN "regionKey" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Job" ADD COLUMN "regionKey" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Run" ADD COLUMN "pausedReason" TEXT NOT NULL DEFAULT '';

CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "ReviewCase" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "candidate" TEXT NOT NULL,
    "matched" TEXT NOT NULL,
    "matchedFrom" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    CONSTRAINT "ReviewCase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReviewCase_companyId_key" ON "ReviewCase"("companyId");
CREATE INDEX "ReviewCase_status_idx" ON "ReviewCase"("status");

CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "sheets" INTEGER NOT NULL,
    "records" INTEGER NOT NULL,
    "keys" INTEGER NOT NULL,
    "gaps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ImportBatch_sha256_key" ON "ImportBatch"("sha256");
