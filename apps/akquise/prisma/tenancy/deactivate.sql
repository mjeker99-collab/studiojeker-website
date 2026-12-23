-- Rückweg zu Schritt 1. Bricht ohne Änderung ab, sobald Daten einer weiteren
-- Firma vorhanden sind: Danach gäbe es keine Trennung mehr.
DO $$
DECLARE t RECORD; n BIGINT;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c WHERE c.relkind = 'r' AND c.relrowsecurity AND c.relnamespace = current_schema()::regnamespace LOOP
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS company ON %I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS platform ON %I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS backup ON %I', t.relname);
    EXECUTE format('DROP TRIGGER IF EXISTS app_same_org ON %I', t.relname);
  END LOOP;
  SELECT count(*) INTO n FROM "StudioOrganization" WHERE id <> 'studiojeker';
  IF n > 0 THEN RAISE EXCEPTION 'Abbruch: % weitere Firmen vorhanden. Zuerst exportieren und entfernen.', n; END IF;
END $$;
ALTER TABLE "Suppression" DROP CONSTRAINT "Suppression_pkey";
ALTER TABLE "Suppression" ADD CONSTRAINT "Suppression_pkey" PRIMARY KEY ("email");
CREATE UNIQUE INDEX "Contact_personKey_key" ON "Contact"("personKey");
CREATE UNIQUE INDEX "SocialConnection_provider_accountId_key" ON "SocialConnection"("provider", "accountId");
