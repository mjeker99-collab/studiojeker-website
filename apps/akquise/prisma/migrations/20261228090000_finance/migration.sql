-- Aufträge & Finanzen V1. Nur Ergänzungen: Bestehende Tabellen erhalten einzig einen
-- zusätzlichen eindeutigen Index auf "Customer" (organizationId, id). Keine Daten werden
-- geändert. Rückweg und Wiederherstellung: docs/FINANZEN_MIGRATION.md

-- CreateEnum
CREATE TYPE "FinanceRole" AS ENUM ('VIEWER', 'EDITOR', 'MANAGER');

-- CreateEnum
CREATE TYPE "FinanceOfferStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FinanceOrderStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FinanceInvoiceStatus" AS ENUM ('DRAFT', 'FINAL');

-- CreateEnum
CREATE TYPE "FinanceInvoiceKind" AS ENUM ('SINGLE', 'DEPOSIT', 'PARTIAL', 'CLOSING', 'CREDIT');

-- CreateEnum
CREATE TYPE "FinanceLineKind" AS ENUM ('ITEM', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "FinanceAccess" (
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "role" "FinanceRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceAccess_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FinanceSettings" (
    "organizationId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL DEFAULT '',
    "street" TEXT NOT NULL DEFAULT '',
    "houseNumber" TEXT NOT NULL DEFAULT '',
    "zip" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'CH',
    "vatNumber" TEXT NOT NULL DEFAULT '',
    "iban" TEXT NOT NULL DEFAULT '',
    "bankName" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "website" TEXT NOT NULL DEFAULT '',
    "paymentDays" INTEGER NOT NULL DEFAULT 30,
    "offerDays" INTEGER NOT NULL DEFAULT 30,
    "vatRates" TEXT[] DEFAULT ARRAY['8.1', '2.6', '3.8', '0']::TEXT[],
    "paymentTerms" TEXT NOT NULL DEFAULT 'Zahlbar innert 30 Tagen netto.',
    "offerNote" TEXT NOT NULL DEFAULT '',
    "invoiceNote" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "FinanceCustomer" (
    "customerId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerNumber" TEXT NOT NULL DEFAULT '',
    "billingName" TEXT NOT NULL DEFAULT '',
    "addition" TEXT NOT NULL DEFAULT '',
    "street" TEXT NOT NULL DEFAULT '',
    "houseNumber" TEXT NOT NULL DEFAULT '',
    "zip" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'CH',
    "deliveryDiffers" BOOLEAN NOT NULL DEFAULT false,
    "deliveryName" TEXT NOT NULL DEFAULT '',
    "deliveryStreet" TEXT NOT NULL DEFAULT '',
    "deliveryHouse" TEXT NOT NULL DEFAULT '',
    "deliveryZip" TEXT NOT NULL DEFAULT '',
    "deliveryCity" TEXT NOT NULL DEFAULT '',
    "deliveryCountry" TEXT NOT NULL DEFAULT 'CH',
    "invoiceEmail" TEXT NOT NULL DEFAULT '',
    "vatNumber" TEXT NOT NULL DEFAULT '',
    "paymentDays" INTEGER,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceCustomer_pkey" PRIMARY KEY ("customerId")
);

-- CreateTable
CREATE TABLE "FinanceItem" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "category" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSequence" (
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "FinanceSequence_pkey" PRIMARY KEY ("organizationId","kind","year")
);

-- CreateTable
CREATE TABLE "FinanceOffer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "intro" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "paymentTerms" TEXT NOT NULL DEFAULT '',
    "issuedOn" DATE NOT NULL,
    "validUntil" DATE NOT NULL,
    "discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "FinanceOfferStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "sentAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceOrder" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "offerId" TEXT,
    "projectKind" TEXT NOT NULL DEFAULT '',
    "projectId" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "paymentTerms" TEXT NOT NULL DEFAULT '',
    "responsibleId" TEXT,
    "orderedOn" DATE NOT NULL,
    "startsOn" DATE,
    "dueOn" DATE,
    "discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "FinanceOrderStatus" NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceInvoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT,
    "kind" "FinanceInvoiceKind" NOT NULL DEFAULT 'SINGLE',
    "status" "FinanceInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "creditedId" TEXT,
    "recurringId" TEXT,
    "recurringOn" DATE,
    "title" TEXT NOT NULL,
    "intro" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "paymentTerms" TEXT NOT NULL DEFAULT '',
    "servicePeriod" TEXT NOT NULL DEFAULT '',
    "issuedOn" DATE NOT NULL,
    "dueOn" DATE NOT NULL,
    "discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vatGroups" JSONB NOT NULL DEFAULT '[]',
    "reference" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "finalizedAt" TIMESTAMP(3),
    "finalizedBy" TEXT,
    "voidedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceLine" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "offerId" TEXT,
    "orderId" TEXT,
    "invoiceId" TEXT,
    "recurringId" TEXT,
    "orderLineId" TEXT,
    "position" INTEGER NOT NULL,
    "kind" "FinanceLineKind" NOT NULL DEFAULT 'ITEM',
    "itemNumber" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "price" DECIMAL(12,2) NOT NULL,
    "discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "FinanceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePayment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "paidOn" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "requestKey" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedBy" TEXT,
    "voidReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "FinancePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceReminder" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "issuedOn" DATE NOT NULL,
    "payUntil" DATE NOT NULL,
    "openAmount" DECIMAL(14,2) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceRecurring" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "months" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "nextOn" DATE NOT NULL,
    "endsOn" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceRecurring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceDocument" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "sha256" TEXT NOT NULL,
    "pdf" BYTEA NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceAudit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinanceAccess_organizationId_idx" ON "FinanceAccess"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCustomer_organizationId_customerId_key" ON "FinanceCustomer"("organizationId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceItem_organizationId_number_key" ON "FinanceItem"("organizationId", "number");

-- CreateIndex
CREATE INDEX "FinanceOffer_organizationId_status_idx" ON "FinanceOffer"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOffer_organizationId_number_key" ON "FinanceOffer"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOffer_organizationId_id_key" ON "FinanceOffer"("organizationId", "id");

-- CreateIndex
CREATE INDEX "FinanceOrder_organizationId_status_idx" ON "FinanceOrder"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOrder_organizationId_number_key" ON "FinanceOrder"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOrder_organizationId_id_key" ON "FinanceOrder"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOrder_organizationId_offerId_key" ON "FinanceOrder"("organizationId", "offerId");

-- CreateIndex
CREATE INDEX "FinanceInvoice_organizationId_status_issuedOn_idx" ON "FinanceInvoice"("organizationId", "status", "issuedOn");

-- CreateIndex
CREATE INDEX "FinanceInvoice_organizationId_orderId_idx" ON "FinanceInvoice"("organizationId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceInvoice_organizationId_number_key" ON "FinanceInvoice"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceInvoice_organizationId_id_key" ON "FinanceInvoice"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceInvoice_organizationId_recurringId_recurringOn_key" ON "FinanceInvoice"("organizationId", "recurringId", "recurringOn");

-- CreateIndex
CREATE INDEX "FinanceLine_organizationId_offerId_idx" ON "FinanceLine"("organizationId", "offerId");

-- CreateIndex
CREATE INDEX "FinanceLine_organizationId_orderId_idx" ON "FinanceLine"("organizationId", "orderId");

-- CreateIndex
CREATE INDEX "FinanceLine_organizationId_invoiceId_idx" ON "FinanceLine"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "FinanceLine_organizationId_recurringId_idx" ON "FinanceLine"("organizationId", "recurringId");

-- CreateIndex
CREATE INDEX "FinancePayment_organizationId_invoiceId_idx" ON "FinancePayment"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "FinancePayment_organizationId_paidOn_idx" ON "FinancePayment"("organizationId", "paidOn");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePayment_organizationId_requestKey_key" ON "FinancePayment"("organizationId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceReminder_organizationId_invoiceId_level_key" ON "FinanceReminder"("organizationId", "invoiceId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceRecurring_organizationId_id_key" ON "FinanceRecurring"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDocument_organizationId_kind_entityId_version_key" ON "FinanceDocument"("organizationId", "kind", "entityId", "version");

-- CreateIndex
CREATE INDEX "FinanceAudit_organizationId_createdAt_idx" ON "FinanceAudit"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceAudit_organizationId_entityId_idx" ON "FinanceAudit"("organizationId", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_organizationId_id_key" ON "Customer"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "FinanceAccess" ADD CONSTRAINT "FinanceAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceAccess" ADD CONSTRAINT "FinanceAccess_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "StudioOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSettings" ADD CONSTRAINT "FinanceSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "StudioOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceCustomer" ADD CONSTRAINT "FinanceCustomer_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceOffer" ADD CONSTRAINT "FinanceOffer_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceOrder" ADD CONSTRAINT "FinanceOrder_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceOrder" ADD CONSTRAINT "FinanceOrder_organizationId_offerId_fkey" FOREIGN KEY ("organizationId", "offerId") REFERENCES "FinanceOffer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_organizationId_orderId_fkey" FOREIGN KEY ("organizationId", "orderId") REFERENCES "FinanceOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_organizationId_creditedId_fkey" FOREIGN KEY ("organizationId", "creditedId") REFERENCES "FinanceInvoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_organizationId_recurringId_fkey" FOREIGN KEY ("organizationId", "recurringId") REFERENCES "FinanceRecurring"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_organizationId_offerId_fkey" FOREIGN KEY ("organizationId", "offerId") REFERENCES "FinanceOffer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_organizationId_orderId_fkey" FOREIGN KEY ("organizationId", "orderId") REFERENCES "FinanceOrder"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "FinanceInvoice"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_organizationId_recurringId_fkey" FOREIGN KEY ("organizationId", "recurringId") REFERENCES "FinanceRecurring"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancePayment" ADD CONSTRAINT "FinancePayment_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "FinanceInvoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceReminder" ADD CONSTRAINT "FinanceReminder_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "FinanceInvoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecurring" ADD CONSTRAINT "FinanceRecurring_organizationId_customerId_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Regeln, die auch dann gelten, wenn die Anwendung einen Fehler hat.
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_one_parent" CHECK (num_nonnulls("offerId", "orderId", "invoiceId", "recurringId") = 1);
ALTER TABLE "FinanceLine" ADD CONSTRAINT "FinanceLine_values" CHECK ("discount" BETWEEN 0 AND 100 AND "vatRate" BETWEEN 0 AND 100 AND ("kind" = 'ADJUSTMENT' OR ("quantity" > 0 AND "price" >= 0)));
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_values" CHECK ("net" >= 0 AND "vat" >= 0 AND "total" = "net" + "vat" AND "discount" BETWEEN 0 AND 100);
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_final" CHECK ("status" = 'DRAFT' OR ("number" IS NOT NULL AND "finalizedAt" IS NOT NULL));
ALTER TABLE "FinanceInvoice" ADD CONSTRAINT "FinanceInvoice_credit" CHECK (("kind" = 'CREDIT') = ("creditedId" IS NOT NULL));
ALTER TABLE "FinancePayment" ADD CONSTRAINT "FinancePayment_amount" CHECK ("amount" > 0);
ALTER TABLE "FinanceRecurring" ADD CONSTRAINT "FinanceRecurring_months" CHECK ("months" IN (1, 3, 6, 12));

-- Abgeschlossene Rechnungen: Inhalt gesperrt, nie löschbar. Zulässig sind nur der
-- Versandvermerk und einmalig die Markierung «vollständig gutgeschrieben».
CREATE FUNCTION finance_invoice_locked() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'FINAL' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Abgeschlossene Rechnung kann nicht gelöscht werden' USING ERRCODE = '23001';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['voidedAt', 'sentAt', 'updatedAt', 'revision'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['voidedAt', 'sentAt', 'updatedAt', 'revision'])
     OR (OLD."voidedAt" IS NOT NULL AND NEW."voidedAt" IS DISTINCT FROM OLD."voidedAt") THEN
    RAISE EXCEPTION 'Abgeschlossene Rechnung kann nicht geändert werden' USING ERRCODE = '23001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_invoice_locked BEFORE UPDATE OR DELETE ON "FinanceInvoice"
  FOR EACH ROW EXECUTE FUNCTION finance_invoice_locked();

CREATE FUNCTION finance_line_locked() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE parent TEXT; locked BOOLEAN;
BEGIN
  FOREACH parent IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD."invoiceId" END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW."invoiceId" END]
  LOOP
    IF parent IS NOT NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I."FinanceInvoice" WHERE id = $1 AND "status" = ''FINAL'')', TG_TABLE_SCHEMA)
        INTO locked USING parent;
      IF locked THEN
        RAISE EXCEPTION 'Positionen einer abgeschlossenen Rechnung sind gesperrt' USING ERRCODE = '23001';
      END IF;
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_line_locked BEFORE INSERT OR UPDATE OR DELETE ON "FinanceLine"
  FOR EACH ROW EXECUTE FUNCTION finance_line_locked();

-- Zahlungen: nie löschen, nur einmal mit Begründung als ungültig markieren.
CREATE FUNCTION finance_payment_locked() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."voidedAt" IS NOT NULL OR NEW."voidedAt" IS NULL OR NEW."voidReason" = ''
     OR (to_jsonb(NEW) - ARRAY['voidedAt', 'voidedBy', 'voidReason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['voidedAt', 'voidedBy', 'voidReason']) THEN
    RAISE EXCEPTION 'Zahlungen werden nicht geändert, sondern mit Begründung ungültig gemacht' USING ERRCODE = '23001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_payment_locked BEFORE UPDATE OR DELETE ON "FinancePayment"
  FOR EACH ROW EXECUTE FUNCTION finance_payment_locked();

-- Belegfassungen und Protokoll: nur ergänzen.
CREATE FUNCTION finance_append_only() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Dieser Eintrag ist unveränderlich' USING ERRCODE = '23001';
END $$;
CREATE TRIGGER finance_document_append_only BEFORE UPDATE OR DELETE ON "FinanceDocument"
  FOR EACH ROW EXECUTE FUNCTION finance_append_only();
CREATE TRIGGER finance_audit_append_only BEFORE UPDATE OR DELETE ON "FinanceAudit"
  FOR EACH ROW EXECUTE FUNCTION finance_append_only();
