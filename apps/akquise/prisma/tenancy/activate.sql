-- Mandantenfähigkeit, Schritt 2: Trennung in der Datenbank scharf schalten.
-- Nur ausführen, wenn (1) die Migration tenancy_expand eingespielt ist,
-- (2) die Anwendung mit STUDIOONE_MULTI_TENANT=true gestartet wird und
-- (3) eine geprüfte Sicherung vorliegt. Wiederholbar. Rückweg: deactivate.sql.
--
-- app.org    = Firma der laufenden Anfrage. Leer = kein Zugriff.
-- app.system = 'on' nur für Konten, Sitzungen und Firmenliste, nie für Kundeninhalte.

CREATE OR REPLACE FUNCTION app_org_strict() RETURNS TEXT LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.org', true), '') $$;
CREATE OR REPLACE FUNCTION app_is_system() RETURNS BOOLEAN LANGUAGE sql STABLE AS
$$ SELECT COALESCE(current_setting('app.system', true), '') = 'on' $$;

-- Verweise prüfen: Fremdschlüssel umgehen Row Level Security. Der Trigger liest
-- das Ziel mit den Rechten der Anfrage; fremde Zeilen gelten als nicht vorhanden.
-- Argumente: Spalte, Zieltabelle, Zielspalte (jeweils drei).
CREATE OR REPLACE FUNCTION app_same_org() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE i INT := 0; wanted TEXT; found BOOLEAN; row JSONB := to_jsonb(NEW);
BEGIN
  WHILE i < TG_NARGS LOOP
    wanted := row ->> TG_ARGV[i];
    IF wanted IS NOT NULL AND (TG_OP = 'INSERT' OR to_jsonb(OLD) ->> TG_ARGV[i] IS DISTINCT FROM wanted) THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1 AND "organizationId" = $2)', TG_TABLE_SCHEMA, TG_ARGV[i + 1], TG_ARGV[i + 2])
        INTO found USING wanted, row ->> 'organizationId';
      IF NOT found THEN
        RAISE EXCEPTION 'Verweis % gehört nicht zu dieser Firma', TG_ARGV[i] USING ERRCODE = '42501';
      END IF;
    END IF;
    i := i + 3;
  END LOOP;
  RETURN NEW;
END $$;

DO $$
DECLARE
  t RECORD; args TEXT;
  -- Zusätzliche Verweise ohne Fremdschlüssel in der Datenbank.
  loose TEXT[][] := ARRAY[
    ['LibraryFolder','customerId','Customer'], ['LibraryFolder','projectId','StudioSeries'],
    ['LibraryItem','campaignId','Campaign'], ['LibraryItem','thumbnailAssetId','StudioAsset'],
    ['LibraryItem','parentAssetId','StudioAsset'], ['WebsiteProject','customerId','Customer'],
    ['Approval','contactId','Contact'], ['LegalReview','userId','User'], ['DraftVersion','authorId','User'],
    ['MailQueueItem','draftId','Draft'], ['MailQueueItem','userId','User'],
    ['MarketingVersion','authorId','User'], ['ManualPublication','userId','User'],
    ['NewsletterExport','userId','User'], ['MailchimpTransfer','userId','User'],
    ['StudioSeries','ownerId','User'], ['StudioAsset','userId','User'], ['StudioJob','userId','User'],
    ['DriveConnection','userId','User'], ['SocialConnection','ownerId','User'],
    ['NewsletterVideoShare','assetId','StudioAsset'], ['MailSender','updatedBy','User'], ['Suppression','userId','User']];
BEGIN
  FOR t IN
    SELECT c.oid, c.relname FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'organizationId' AND NOT a.attisdropped
    WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS company ON %I', t.relname);
    EXECUTE format('CREATE POLICY company ON %I USING ("organizationId" = app_org_strict()) WITH CHECK ("organizationId" = app_org_strict())', t.relname);

    SELECT string_agg(format('%L,%L,%L', col, target, target_col), ',') INTO args FROM (
      SELECT fa.attname AS col, p.relname AS target, pa.attname AS target_col
      FROM pg_constraint k
      JOIN pg_class p ON p.oid = k.confrelid
      JOIN pg_attribute fa ON fa.attrelid = k.conrelid AND fa.attnum = k.conkey[1]
      JOIN pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = k.confkey[1]
      WHERE k.contype = 'f' AND k.conrelid = t.oid AND cardinality(k.conkey) = 1 AND p.relname <> 'StudioOrganization'
      UNION
      SELECT loose[n][2], loose[n][3], 'id' FROM generate_subscripts(loose, 1) n WHERE loose[n][1] = t.relname
    ) refs;
    EXECUTE format('DROP TRIGGER IF EXISTS app_same_org ON %I', t.relname);
    IF args IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER app_same_org BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION app_same_org(%s)', t.relname, args);
    END IF;
  END LOOP;

  -- Tabellen, deren Schlüssel selbst die Firma ist.
  FOREACH args IN ARRAY ARRAY['StudioOrganization','MailSchedule','GptIntegration'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', args);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', args);
    EXECUTE format('DROP POLICY IF EXISTS company ON %I', args);
    EXECUTE format('CREATE POLICY company ON %I USING (id = app_org_strict()) WITH CHECK (id = app_org_strict())', args);
  END LOOP;

  -- Anmeldung und Firmenverwaltung vor bzw. ohne Firmenkontext.
  FOREACH args IN ARRAY ARRAY['StudioOrganization','User','Session','AccountToken','AccountMail'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS platform ON %I', args);
    EXECUTE format('CREATE POLICY platform ON %I USING (app_is_system()) WITH CHECK (app_is_system())', args);
  END LOOP;
  -- Nur nachschlagen, zu welcher Firma ein öffentlicher Link gehört.
  FOREACH args IN ARRAY ARRAY['WebsitePublication','NewsletterVideoShare','DriveOAuthState','SocialOAuthState','OrganizationIntegration','MailSender'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS platform ON %I', args);
    EXECUTE format('CREATE POLICY platform ON %I FOR SELECT USING (app_is_system())', args);
  END LOOP;
  -- Protokolleinträge der Anmeldung schreiben, aber nicht lesen.
  DROP POLICY IF EXISTS platform ON "Audit";
  CREATE POLICY platform ON "Audit" FOR INSERT WITH CHECK (app_is_system());
  -- Anmeldesperre nach Fehlversuchen und Vorgaben der Plattform: nie im Firmenkontext.
  FOREACH args IN ARRAY ARRAY['LoginAttempt','PlatformSetting'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', args);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', args);
    EXECUTE format('DROP POLICY IF EXISTS platform ON %I', args);
    EXECUTE format('CREATE POLICY platform ON %I USING (app_is_system()) WITH CHECK (app_is_system())', args);
  END LOOP;
  -- Kostenzähler der ganzen Plattform: eine Summe pro Monat, keine Kundendaten.
  -- Jede Firma zählt darauf. Ohne gesetzte Firma unlesbar, und nie löschbar.
  ALTER TABLE "AiSpend" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "AiSpend" FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS counter_read ON "AiSpend";
  DROP POLICY IF EXISTS counter_add ON "AiSpend";
  DROP POLICY IF EXISTS counter_update ON "AiSpend";
  CREATE POLICY counter_read ON "AiSpend" FOR SELECT USING (app_is_system() OR coalesce(current_setting('app.org', true), '') <> '');
  CREATE POLICY counter_add ON "AiSpend" FOR INSERT WITH CHECK (app_is_system() OR coalesce(current_setting('app.org', true), '') <> '');
  CREATE POLICY counter_update ON "AiSpend" FOR UPDATE USING (app_is_system() OR coalesce(current_setting('app.org', true), '') <> '') WITH CHECK (app_is_system() OR coalesce(current_setting('app.org', true), '') <> '');
END $$;

-- Globale Eindeutigkeit aufheben: Zwei Firmen dürfen denselben Kontakt führen.
DROP INDEX IF EXISTS "Contact_personKey_key";
DROP INDEX IF EXISTS "SocialConnection_provider_accountId_key";
ALTER TABLE "Suppression" DROP CONSTRAINT IF EXISTS "Suppression_pkey";
ALTER TABLE "Suppression" ADD CONSTRAINT "Suppression_pkey" PRIMARY KEY ("organizationId", "email");
