-- Rückweg der Migration 20261228090000_finance. LÖSCHT ALLE FINANZDATEN.
-- Nur nach geprüfter Sicherung und nur, solange noch keine echten Rechnungen bestehen:
-- Danach gilt die gesetzliche Aufbewahrungspflicht; dann das Modul nur ausschalten.
BEGIN;
DROP TABLE "FinanceAccess", "FinanceSettings", "FinanceCustomer", "FinanceItem", "FinanceSequence", "FinanceLine", "FinancePayment",
  "FinanceReminder", "FinanceInvoice", "FinanceOrder", "FinanceOffer", "FinanceRecurring", "FinanceDocument", "FinanceAudit";
DROP FUNCTION finance_invoice_locked(), finance_line_locked(), finance_payment_locked(), finance_append_only();
DROP TYPE "FinanceRole", "FinanceOfferStatus", "FinanceOrderStatus", "FinanceInvoiceStatus", "FinanceInvoiceKind", "FinanceLineKind";
DROP INDEX "Customer_organizationId_id_key";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261228090000_finance';
COMMIT;
