# Datenbankmigration «Aufträge & Finanzen»

Migration: `20261228090000_finance`. Sie ergänzt nur. Keine bestehende Zeile und keine bestehende Spalte wird geändert.

| Neu | Zweck |
| --- | --- |
| 14 Tabellen mit Vorsatz `Finance` | Zugriff, Firma, Kundenergänzung, Katalog, Nummern, Offerten, Aufträge, Rechnungen, Positionen, Zahlungen, Mahnungen, Abos, Dokumente, Protokoll |
| 6 Aufzählungstypen | Rollen und Status |
| 4 Funktionen und 5 Trigger | Sperre abgeschlossener Rechnungen, ihrer Positionen, Zahlungen, Dokumente und des Protokolls |
| 7 Prüfregeln | z. B. Total = Netto + MWST, Zahlung grösser als 0 |
| 1 eindeutiger Index auf `Customer` (Firma, Kennung) | Grundlage für Verweise, die die Firma enthalten |

Die Kundenliste bleibt `Customer`. `FinanceCustomer` ergänzt Rechnungsadresse und Zahlungsfrist.

## Geprüft am 28.12.2026, lokal mit erfundenen Daten

| Prüfung | Ergebnis |
| --- | --- |
| Migration auf Datenbank mit bestehenden Daten | unter 1 Sekunde; alle 44 bisherigen Tabellen vorher und nachher gleich (Anzahl und Prüfsumme) |
| `pg_dump` und `pg_restore` mit Finanzdaten | alle Tabellen gleich; 16 von 16 PDF mit richtiger Prüfsumme; Sperren wirken auch nach der Wiederherstellung |
| Rückweg `prisma/finance/rollback.sql`, danach Migration erneut | erfolgreich |

## Ablauf für die Produktion, erst nach Freigabe

1. Sicherung auslösen und Datum prüfen.
2. Deploy. `prisma migrate deploy` läuft im Startbefehl. `FINANCE_MODULE_ENABLED` bleibt vorerst aus.
3. `/api/health/ready` und bestehende Bereiche prüfen.
4. Modul einschalten, erste Finanzrolle vergeben, Firmenangaben erfassen.

## Wiederherstellung

1. Neue leere Datenbank anlegen. Nie über die laufende zurückspielen.
2. `pg_restore --no-owner --dbname "$ZIEL" sicherung.dump`
3. Kontrolle: `SELECT count(*) FROM "FinanceDocument" WHERE encode(sha256(pdf), 'hex') <> sha256;` muss 0 ergeben.
4. Höchste Rechnungsnummer mit dem letzten versendeten Beleg vergleichen. Fehlen Belege seit der Sicherung, die Nummernreihe in `FinanceSequence` vor dem nächsten Abschluss anheben.
5. Dienst umhängen.

Die bestehende Wochensicherung umfasst die neuen Tabellen automatisch. Für Rechnungen empfiehlt sich eine tägliche Sicherung, weil zwischen zwei Wochensicherungen Belege verloren gehen könnten.

## Rückweg

Solange keine echten Rechnungen bestehen: `prisma/finance/rollback.sql`. Danach nur noch das Modul ausschalten. Die Daten bleiben wegen der Aufbewahrungspflicht erhalten.
