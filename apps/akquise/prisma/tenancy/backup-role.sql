-- Sicherung trotz aktiver Trennung. Voraussetzung: Die Datenbankverwaltung hat
-- das Anmeldekonto studioone_backup angelegt (ohne Sonderrechte). Es darf alle
-- Zeilen lesen, aber nichts schreiben. Nach jeder neuen Tabelle erneut ausführen.
-- Sicherung danach mit: pg_dump --enable-row-security --username=studioone_backup
-- Ohne diese Rolle bricht pg_dump ab, sobald activate.sql gelaufen ist.
DO $$
DECLARE t RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studioone_backup') THEN
    RAISE EXCEPTION 'Konto studioone_backup fehlt.';
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO studioone_backup', current_schema());
  EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO studioone_backup', current_schema());
  EXECUTE format('GRANT SELECT ON ALL SEQUENCES IN SCHEMA %I TO studioone_backup', current_schema());
  FOR t IN SELECT c.relname FROM pg_class c WHERE c.relkind = 'r' AND c.relrowsecurity AND c.relnamespace = current_schema()::regnamespace LOOP
    EXECUTE format('DROP POLICY IF EXISTS backup ON %I', t.relname);
    EXECUTE format('CREATE POLICY backup ON %I FOR SELECT TO studioone_backup USING (true)', t.relname);
  END LOOP;
END $$;
