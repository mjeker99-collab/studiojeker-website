-- Mandantenfähigkeit, Schritt 1 (ergänzend).
-- Rückwärtskompatibel: Der bisherige Anwendungscode läuft danach unverändert weiter.
-- Keine Spalte und kein Index wird entfernt, keine Zeile gelöscht.
-- Schritt 2 (prisma/tenancy/activate.sql) schaltet die Trennung scharf und ist
-- bewusst KEINE automatische Migration.

-- Firma der laufenden Verbindung; ohne Angabe die bestehende Installation.
CREATE FUNCTION app_current_org() RETURNS TEXT LANGUAGE sql STABLE AS
$$ SELECT COALESCE(NULLIF(current_setting('app.org', true), ''), 'studiojeker') $$;

ALTER TABLE "StudioOrganization"
  ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'pro',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "knowledge" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "profile" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "profileRevision" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "Contact" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "Draft" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "Campaign" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "MarketingContent" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "Customer" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "StrategyConcept" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "StudioSeries" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "StudioAsset" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "StudioJob" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "LibraryFolder" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "LibraryItem" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "WebsiteProject" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "LeadResearchJob" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();
ALTER TABLE "NewsletterVideoShare" ALTER COLUMN "organizationId" SET DEFAULT app_current_org();

ALTER TABLE "User" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "Session" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "LegalReview" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "DraftVersion" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "Approval" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "Suppression" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "Delivery" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "MailQueueItem" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "InboundMessage" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "Audit" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "MarketingVersion" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "MarketingApproval" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "ManualPublication" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "NewsletterExport" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "MailchimpTransfer" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "StrategyVersion" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "DriveConnection" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "DriveOAuthState" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "SocialOAuthState" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "SocialConnection" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "WebsitePublication" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "WebsiteVersion" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "ProjectDraft" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "GptShare" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "GptWriteGrant" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();
ALTER TABLE "GptIdempotency" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT app_current_org();

CREATE TYPE "UserRole" AS ENUM ('PLATFORM_ADMIN', 'ORG_ADMIN', 'MEMBER');
ALTER TABLE "User"
  ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN "totpSecret" TEXT,
  ADD COLUMN "totpEnabledAt" TIMESTAMP(3),
  ADD COLUMN "totpLastStep" INTEGER,
  ADD COLUMN "recoveryCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "lastLoginAt" TIMESTAMP(3);
-- Bestehende Konten behalten ihre vollen Rechte in der eigenen Firma.
UPDATE "User" SET "role" = 'ORG_ADMIN';
ALTER TABLE "Session"
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "userAgent" TEXT NOT NULL DEFAULT '';

CREATE TABLE "AccountToken" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "StudioOrganization"("id"),
  "kind" TEXT NOT NULL,
  "userId" TEXT REFERENCES "User"("id") ON DELETE CASCADE,
  "email" TEXT NOT NULL DEFAULT '',
  "role" "UserRole" NOT NULL DEFAULT 'MEMBER',
  "createdBy" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccountToken_organizationId_kind_idx" ON "AccountToken"("organizationId", "kind");
CREATE TABLE "AccountMail" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "StudioOrganization"("id"),
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NOT_SENT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccountMail_organizationId_createdAt_idx" ON "AccountMail"("organizationId", "createdAt");
CREATE TABLE "OrganizationIntegration" (
  "organizationId" TEXT NOT NULL DEFAULT app_current_org() REFERENCES "StudioOrganization"("id"),
  "provider" TEXT NOT NULL,
  "encrypted" TEXT NOT NULL,
  "label" TEXT NOT NULL DEFAULT '',
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("organizationId", "provider")
);

-- Eindeutigkeit pro Firma. Die bisherigen globalen Indizes bleiben vorerst bestehen.
CREATE UNIQUE INDEX "Contact_organizationId_personKey_key" ON "Contact"("organizationId", "personKey");
CREATE UNIQUE INDEX "Suppression_organizationId_email_key" ON "Suppression"("organizationId", "email");
CREATE UNIQUE INDEX "SocialConnection_organizationId_provider_accountId_key" ON "SocialConnection"("organizationId", "provider", "accountId");

CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");
CREATE INDEX "Session_organizationId_idx" ON "Session"("organizationId");
CREATE INDEX "LegalReview_organizationId_idx" ON "LegalReview"("organizationId");
CREATE INDEX "DraftVersion_organizationId_idx" ON "DraftVersion"("organizationId");
CREATE INDEX "Approval_organizationId_idx" ON "Approval"("organizationId");
CREATE INDEX "Delivery_organizationId_idx" ON "Delivery"("organizationId");
CREATE INDEX "MailQueueItem_organizationId_idx" ON "MailQueueItem"("organizationId");
CREATE INDEX "Audit_organizationId_idx" ON "Audit"("organizationId");
CREATE INDEX "MarketingVersion_organizationId_idx" ON "MarketingVersion"("organizationId");
CREATE INDEX "ProjectDraft_organizationId_idx" ON "ProjectDraft"("organizationId");
