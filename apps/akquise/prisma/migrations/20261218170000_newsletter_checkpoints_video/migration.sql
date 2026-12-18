-- Additive only: named intermediate states and public newsletter video links.
ALTER TABLE "MarketingVersion" ADD COLUMN "label" TEXT;

CREATE TABLE "NewsletterVideoShare" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'studiojeker',
    "token" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "NewsletterVideoShare_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NewsletterVideoShare_token_key" ON "NewsletterVideoShare"("token");
CREATE INDEX "NewsletterVideoShare_assetId_idx" ON "NewsletterVideoShare"("assetId");
