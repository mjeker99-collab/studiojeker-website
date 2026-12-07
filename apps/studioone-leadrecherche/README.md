# StudioONE V2 – Leadrecherche (Issue #428)

Persistente, datenbankgestützte Recherche-Pipeline für täglich 100 neue, verifizierte B2B-Leads.
Eigenständiger Dienst, vollständig getrennt von StudioONE V1 (`apps/akquise`) und der Website.
**Es gibt keinen Versandpfad:** Der Dienst enthält keinen SMTP-/Mail-Code, jeder neue Kontakt hat den Status
«Nicht kontaktiert – keine Versandfreigabe».

## Ablauf

| Stufe | Umsetzung |
| --- | --- |
| A – Unternehmenspool | Zefix (Handelsregister, Open Government Data) über LINDAS-SPARQL, Kantone SO/BE/AG, gefiltert auf PLZ der Zielregionen Solothurn, Grenchen, Biel, Bern, Burgdorf, Langenthal, Aarau, Olten und angrenzende Gemeinden. Holdings, Immobilien- und Liquidationsfirmen werden übersprungen. Ziel 5'000 Firmen mit zuordenbarer Branche. |
| B – Dublettenabgleich | Register `DedupeKey` mit E-Mail, Domain, Firmenname inkl. Varianten, Person+Firma, Person+Domain. Quellen: alle Tabellenblätter der Masterliste, Ausschlussliste (Däster-Schild Stiftung fest), Bestandskunden (`LEAD_CUSTOMERS`), bereits aufgenommene Leads. Prüfung vor der Kontaktrecherche (Firma, Domain) und vor der Aufnahme (Person, E-Mail). Aufnahme transaktionssicher über Eindeutigkeit in PostgreSQL. Historische Nachträge (Zeilen ohne Betreff/Entwurf/Quelle) separat in `LegacyGap`, nie als neue Leads gezählt. |
| C – Recherche-Worker | Sieben Branchen-Worker mit Kontingent 25/20/15/10/10/10/10. Fehlt einer Branche der Vorrat, wird ihr Kontingent anteilig umverteilt (Total bleibt 100). |
| D – Verifikation | Offizielle Website aus dem Registernamen, bestätigt durch Firmenname plus UID oder PLZ/Ort auf der Seite. Kontakte nur, wenn Adresse, Name und Funktion wörtlich auf der Firmenwebsite stehen. info@ und Sammeladressen nie, marketing@/kommunikation@ nur mit namentlicher Marketing-/Kommunikationsperson. Keine geratenen Adressen. Ohne Funktion oder Leistungsbezug: «offene Verifikation». |
| E – Mailentwurf | Betreff und Text je Lead: Anrede «Guten Tag Vorname Nachname», Leistungsbegriffe, die auf der Website belegt sind, Vorschläge für Foto, Film, Produkt und Social Media, Visibility Abo ab CHF 650 pro Monat, unverbindliche Einladung. Sperre gegen Promotion/Gratisangebote (abgelaufen am 30.11.2026). |

Speicherung: Google Sheets (native API, Service-Konto) blockweise anhängen, danach jede Zeile über die
`Recherche-ID` in «Hinweise» zurücklesen und alle 15 Felder vergleichen. Vor jedem Anhängen wird zuerst
zurückgelesen, daher keine Doppelimporte nach Verbindungsabbrüchen. Zusätzlich immer eine XLSX-Tagesdatei,
die ebenfalls zurückgelesen wird. Gespeichert gilt erst, was rückgelesen wurde.

Betrieb: Job-Queue in PostgreSQL (`FOR UPDATE SKIP LOCKED`, Leasing, Idempotenzschlüssel), Retry mit
exponentiellem Backoff, Wiederanlauf abgelaufener Leases, Checkpoints im Tageslauf, Ratenlimit je Host
(Standard 1,5 s), robots.txt, nur öffentliche HTTPS-Adressen, Tageslimit an Abrufen. Ein fehlerhaftes
Unternehmen betrifft nur seinen eigenen Job. Tägliche Ausführung ab `LEAD_DAILY_HOUR` (Europe/Zurich),
zusätzlich Cron-Endpunkt `POST /api/internal/tick` und Knopf in der Oberfläche.

Kosten: Alle Quellen sind kostenlos (Zefix-OGD, öffentliche Firmenwebsites). Es ist keine kostenpflichtige
API eingebunden; Recherchekosten werden mit CHF 0 ausgewiesen.

## Konfiguration

| Variable | Zweck |
| --- | --- |
| `DATABASE_URL` | PostgreSQL. Nur Testumgebung: `LEAD_EMBEDDED_DB=true` startet eine eingebettete Datenbank. |
| `LEAD_UI_PASSWORD`, `LEAD_SESSION_SECRET` | Zugang zur Oberfläche. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Kompletter Inhalt der JSON-Schlüsseldatei des Service-Kontos (alternativ `GOOGLE_CLIENT_EMAIL` + `GOOGLE_PRIVATE_KEY`). |
| `LEAD_SHEET_ID` | Masterliste (wird gelesen). |
| `LEAD_SHEET_TARGET_ID` | Schreibziel. Leer = Masterliste. In der Testumgebung ein Test-Sheet. |
| `LEAD_SHEETS_WRITE=true` | Schreiben erlauben. |
| `LEAD_DAILY_HOUR` | Startstunde (Standard 6). `LEAD_AUTO_SCHEDULE=false` schaltet den Zeitplan ab. |
| `LEAD_CRON_TOKEN` | Bearer-Token für `/api/internal/tick`. |
| `LEAD_EXCLUSIONS`, `LEAD_CUSTOMERS` | Zusätzliche Ausschlüsse/Bestandskunden, getrennt mit `;`. |
| `LEAD_MAX_REQUESTS_PER_DAY`, `LEAD_MIN_INTERVAL_MS`, `LEAD_COMPANIES_PER_LEAD` | Kosten- und Lastkontrolle. |
| `LEAD_KEEPALIVE_URL` | Nur Render-Gratisinstanz: eigene URL, damit der Dienst während eines Laufs nicht einschläft. |

## Befehle

```
npm ci && npm run build      # Prisma-Client + TypeScript
npm test                     # Einheits- und Integrationstests (eingebettetes PostgreSQL, synthetisches Web)
npm run lint && npm run typecheck
node dist/src/server.js      # Oberfläche + Worker
npm run run:once -- start    # Lauf ohne Webserver (CLI)
```

## Grenzen

- Die Ausbeute hängt davon ab, wie viele Firmen persönliche Adressen samt Funktion veröffentlichen. Fehlmengen
  werden ausgewiesen, nicht aufgefüllt.
- Website-Erkennung nutzt Domainkandidaten aus dem Firmennamen; Firmen mit abweichender Domain bleiben als
  «keine Website» im Vorrat. Verzeichnisse (IHVG, Handelskammern, Gewerbeverbände) sind erst nach Prüfung
  ihrer Nutzungsbedingungen anzubinden; bis dahin nicht aktiv.
- Rechtliche Prüfung vor jeder Werbeansprache bleibt separat (kein Bestandteil dieses Dienstes).
