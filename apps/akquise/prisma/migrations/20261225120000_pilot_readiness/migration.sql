-- Rein ergänzend; der bisherige Anwendungscode läuft unverändert weiter.
-- Bestehende Firmen gelten als bestätigt. Neue Registrierungen setzen NULL,
-- bis der Link aus der Bestätigungsmail eingelöst ist.
ALTER TABLE "StudioOrganization" ADD COLUMN "confirmedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;

-- KI-Kosten der ganzen Plattform pro Monat. Nur eine Summe, keine Kundendaten.
CREATE TABLE "AiSpend" (
  "period" TEXT NOT NULL PRIMARY KEY,
  "usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
