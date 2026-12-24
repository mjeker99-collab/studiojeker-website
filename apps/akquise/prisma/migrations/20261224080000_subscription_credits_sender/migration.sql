-- Abos, KI-Guthaben und firmeneigene Absender. Rein ergänzend; der bisherige
-- Anwendungscode läuft unverändert weiter. Danach activate.sql erneut ausführen.
ALTER TABLE "StudioOrganization"
  ADD COLUMN "subscription" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN "endsAt" TIMESTAMP(3),
  ADD COLUMN "planRequest" JSONB;

-- Verbrauch hängt am Auftrag. Der Auftragsschlüssel ist eindeutig, deshalb kann
-- ein doppelt ausgelöster Auftrag nicht zweimal belasten.
ALTER TABLE "StudioJob"
  ADD COLUMN "credits" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "creditUnit" TEXT,
  ADD COLUMN "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE "CreditGrant" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL DEFAULT app_current_org(),
  "credits" INTEGER NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CreditGrant_organizationId_createdAt_idx" ON "CreditGrant"("organizationId", "createdAt");

CREATE TABLE "MailSender" (
  "organizationId" TEXT NOT NULL PRIMARY KEY DEFAULT app_current_org(),
  "address" TEXT NOT NULL,
  "transport" TEXT NOT NULL,
  "host" TEXT NOT NULL DEFAULT '',
  "port" INTEGER NOT NULL DEFAULT 0,
  "encrypted" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "codeHash" TEXT,
  "codeExpiresAt" TIMESTAMP(3),
  "codeTries" INTEGER NOT NULL DEFAULT 0,
  "verifiedAt" TIMESTAMP(3),
  "paused" BOOLEAN NOT NULL DEFAULT false,
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "PlatformSetting" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "value" JSONB NOT NULL,
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
