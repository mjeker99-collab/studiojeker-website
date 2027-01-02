-- KI-Anbieter für Texte, einmalig in den Einstellungen gewählt (leer = Serverstandard).
ALTER TABLE "StudioOrganization" ADD COLUMN "aiTextProvider" TEXT;
