-- Newsletter sending via Mailchimp: additive, nullable columns only.
ALTER TABLE "MailchimpTransfer" ADD COLUMN "testedAt" TIMESTAMP(3);
ALTER TABLE "MailchimpTransfer" ADD COLUMN "scheduledFor" TIMESTAMP(3);
ALTER TABLE "MailchimpTransfer" ADD COLUMN "sentAt" TIMESTAMP(3);
