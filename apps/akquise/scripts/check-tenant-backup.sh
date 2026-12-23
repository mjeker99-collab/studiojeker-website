#!/usr/bin/env bash
# Prüft Sicherung und Wiederherstellung bei aktiver Trennung. Nur für die CI:
# arbeitet in einem PostgreSQL-Container mit erfundenen Daten.
set -euo pipefail
container="$1" database="$2"
sql() { docker exec -i "$container" psql -v ON_ERROR_STOP=1 -qAt -U akquise -d "$1" "${@:2}"; }
sql "$database" -c "CREATE ROLE studioone_backup LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD 'synthetic-ci-backup-password'"
{ echo 'SET ROLE studioone_app;'; cat prisma/tenancy/backup-role.sql; } | sql "$database"
if docker exec "$container" pg_dump -U studioone_app -d "$database" -Fc -f /tmp/owner.dump 2>/dev/null; then
  echo "Unerwartet: Das Anwendungskonto konnte alles sichern."; exit 1
fi
docker exec "$container" pg_dump -U studioone_backup -d "$database" --enable-row-security --no-owner --no-privileges -Fc -f /tmp/tenant.dump
if docker exec "$container" psql -qAt -U studioone_backup -d "$database" -c 'DELETE FROM "Contact"' 2>/dev/null; then
  echo "Unerwartet: Das Backup-Konto darf schreiben."; exit 1
fi
sql postgres -c "CREATE DATABASE restore_check"
docker exec "$container" pg_restore -U akquise -d restore_check --no-owner --exit-on-error /tmp/tenant.dump
count() {
  sql "$1" -c "SELECT relname, (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I', relname), false, true, '')))[1]::text FROM pg_class WHERE relkind='r' AND relnamespace='public'::regnamespace ORDER BY 1"
}
diff <(count "$database") <(count restore_check)
test "$(sql restore_check -c 'SELECT count(DISTINCT "organizationId") FROM "Contact"')" -ge 2
test "$(sql restore_check -c "SELECT count(*) FROM pg_class WHERE relkind='r' AND relrowsecurity AND relforcerowsecurity")" -gt 30
echo "Sicherung und Wiederherstellung geprüft: gleiche Zeilenzahl in jeder Tabelle, Trennung bleibt aktiv."
