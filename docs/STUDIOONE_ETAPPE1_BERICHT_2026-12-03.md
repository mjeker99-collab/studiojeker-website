# StudioONE – Etappe 1: Sicherheit und Testumgebung (Stand 03.12.2026)

Grundlage: docs/STUDIOONE_AUFTRAG_VEREINFACHUNG_2026-12-03.md. Branch-Basis: feat/akquise-production-readiness (efddd1c).

## 1a Testumgebung

- Alte Testdatenbank `studioone-tester-sandbox` (Render, Gratisplan) ist seit 01.12.2026 abgelaufen und von Render gesperrt.
- Neu angelegt: `studioone-tester-sandbox-2` (Render, Gratisplan, Frankfurt, PostgreSQL 18), ohne Kosten. **Läuft am 02.01.2027 ab.**
- Offen: Der Testdienst `studioone-testpersonen` zeigt noch auf die alte Datenbank. Die interne Verbindungs-URL der neuen Datenbank ist über die verfügbaren Werkzeuge nicht lesbar. Martin (oder wer Render-Zugriff hat) kopiert im Render-Dashboard bei `studioone-tester-sandbox-2` die «Internal Database URL» und setzt sie beim Dienst `studioone-testpersonen` als `DATABASE_URL`. Danach startet der Dienst neu und richtet das Schema selbst ein (migrate im Startbefehl). Login über `/testzugang` mit dem bestehenden `TEST_ACCESS_CODE`.
- CI (GitHub Actions `akquise-checks`) nutzt bereits eine Wegwerf-Datenbank pro Lauf; das ist Variante B aus dem Auftrag und bleibt die Grundlage für automatische Tests.
- Entscheid E1 bleibt offen: dauerhafte Testdatenbank (kostenpflichtig) oder alle 30 Tage eine neue Gratisdatenbank.

## 1b Sicherheit

### SO-003 – behoben (dieser PR)
- Server: «Ab sofort senden» wird abgelehnt, solange der Mailversand ausgeschaltet ist (`ENABLE_EMAIL_SENDING`/SMTP-Bestätigung). Es wird nichts freigegeben und nichts eingereiht.
- Oberfläche: In Schritt 4 erscheint ein Hinweis «Der Mailversand ist zurzeit ausgeschaltet»; «Ab sofort senden» ist dann gesperrt, «Versand planen» bleibt möglich und erklärt, dass die Mails beim Einschalten ohne weitere Rückfrage hinausgehen.
- Bei eingeschaltetem Versand (Produktion) ändert sich nichts.
- Tests: neuer Integrationstest (mail-schedule) und Browsertest (acquisition-wizard).

### SO-013 – Prüfung, Umsetzung braucht Freigabe
- Produktionsdatenbank `studiojeker-akquise-db`: IP-Freigabe `0.0.0.0/0` mit Beschreibung «GitHub Backup».
- Ursache: Das wöchentliche Backup (`weekly-studioone-backup.yml`) läuft auf GitHub-Runnern mit wechselnden IP-Adressen und verbindet sich über die externe Datenbank-URL. Deshalb ist die Datenbank für alle IP-Adressen geöffnet (Schutz nur durch Passwort und TLS).
- Vorschlag: Backup als Render-Cronjob im privaten Netz ausführen (Kosten wenige Franken pro Monat) oder nur während des Backups freischalten. Danach die IP-Freigabe leeren. Braucht Martins Freigabe (Zugriffsrechte, allenfalls Kosten).

### SO-014 – Prüfung, Entscheid bei Martin
- Repository `mjeker99-collab/studiojeker-website` ist öffentlich. GitHub Secret Scanning und Push Protection sind aktiv.
- Aktueller Stand: keine API-Schlüssel, privaten Schlüssel oder echten Datenbank-Passwörter gefunden; keine Dateien mit Kontaktlisten.
- Verlauf des StudioONE-Branches (644 Commits) auf typische Schlüsselmuster geprüft: nur synthetische Test-Zugangsdaten. Andere Branches nicht vollständig geprüft.
- Trotzdem öffentlich sichtbar: Geschäftslogik, Firmenadresse, Namen und E-Mail-Adressen von Martin und Nora, Render-Dienstnamen. Empfehlung: Repository auf privat stellen (Render und GitHub Actions funktionieren weiter; zu prüfen ist nur die Website-Bereitstellung auf Metanet). Entscheid bei Martin.

## Prüfstatus
Siehe PR-Beschreibung. Lokal: Lint ohne Fehler. Prisma-Engine und Docker-Images waren in der Arbeitsumgebung nicht herunterladbar; Typprüfung, Integrations- und Browsertests laufen in der CI.
