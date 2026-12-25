# StudioONE für mehrere Kundenfirmen (Phase B)

Stand: 25. Dezember 2026. Entwurf. Nicht in Produktion. Abos, Guthaben und Mailversand: `docs/ABOS-GUTHABEN.md`.

Reihenfolge der Entwürfe: PR #440 (Phase A, Produktwebsite) → #441 (Phase B, Mandanten) → #442 (Phase C, Abos und Versand). Jeder baut auf dem vorherigen auf.

## Kurz

- Schalter `STUDIOONE_MULTI_TENANT`, Standard aus. Ohne ihn läuft die bestehende Installation wie bisher.
- Mit ihm startet die Anwendung nur in der isolierten Testumgebung. `validateProduction` verweigert alles andere.
- Die Trennung erzwingt die Datenbank. Ein vergessener Filter im Code führt zu «nichts gefunden», nicht zu fremden Daten.

## Aufbau

| Baustein | Ort | Aufgabe |
| --- | --- | --- |
| Firma der Anfrage | `lib/tenancy/context.ts`, `session.ts` | Kommt nur aus der Sitzung, nie aus Angaben des Browsers. Ohne Firma bricht die Anfrage ab. |
| Datenbank | `lib/db.ts`, `prisma/tenancy/activate.sql` | Row Level Security mit FORCE auf jeder Tabelle. Jede Anfrage setzt ihre Firma innerhalb einer Transaktion. |
| Verweise | Trigger `app_same_org` | Verhindert, dass ein Datensatz auf Daten einer anderen Firma zeigt. |
| Dateien | `lib/studio/storage.ts` | Der Speicherpfad beginnt mit der Firma. Fremde Pfade werden vor dem Lesen abgelehnt. |
| KI | `lib/tenancy/ai.ts` | Jede Textanfrage erhält das Profil genau der laufenden Firma. |
| Konten | `lib/tenancy/accounts.ts`, `app/api/account` | Registrierung, Anmeldung, Einladung, Passwort, Sitzungen, Zwei-Faktor. |
| Rollen | `lib/tenancy/roles.ts` | Plattform-Administration, Firmen-Administration, Mitarbeit. |
| Bereitschaft | `lib/tenancy/guard.ts` | `/api/health/ready` meldet 503, sobald eine Tabelle ungeschützt ist oder das Datenbankkonto Sonderrechte hat. |

Rollen: Mitarbeit bereitet vor, löst aber nichts nach aussen aus und ändert keine Zugänge. Die Firmen-Administration verwaltet Profil, Personen und Verbindungen. Die Plattform-Administration sieht Firmen, Abos und Benutzerzahlen, keine Kundeninhalte.

Abos: Namen und Benutzerlimiten stehen zentral in `lib/product/config.ts`. Benutzerlimit, Funktionsrechte und KI-Guthaben prüft der Server je Firma.

## Umstellung einer bestehenden Installation

Nur nach Freigabe. Bis dahin ausschliesslich mit Testdaten.

1. **Sicherung.** `pg_dump --format=custom` der Datenbank, dazu die Dateien im Objektspeicher. In eine leere Datenbank zurückspielen und Zeilenzahlen vergleichen. Erst danach weiter.
2. **Erweitern.** `prisma migrate deploy` spielt `20261223090000_tenancy_expand`, `20261224080000_subscription_credits_sender` und `20261225120000_pilot_readiness` ein. Rein ergänzend: Der heutige Produktionscode läuft damit weiter.
3. **Code ausliefern**, Schalter noch aus. Verhalten wie bisher.
4. **Backup-Konto.** Die Datenbankverwaltung legt `studioone_backup` an. Der Backup-Workflow wechselt auf dieses Konto und auf `pg_dump --enable-row-security`. Ohne diesen Schritt schlägt die wöchentliche Sicherung nach Schritt 5 fehl.
5. **Trennung einschalten.** `prisma/tenancy/activate.sql`, danach `prisma/tenancy/backup-role.sql`. Beide sind wiederholbar. Danach die Anwendung mit `STUDIOONE_MULTI_TENANT=true` und `ACCOUNT_ENCRYPTION_KEY` starten. Der alte Code sieht ab jetzt keine Daten mehr; Schritt 5 braucht deshalb ein kurzes Wartungsfenster.
6. **Prüfen.** `/api/health/ready`, Anmeldung, je ein Ablauf pro Bereich, eine Sicherung samt Rückspielung.

**Rückweg.** Bis Schritt 4 genügt die vorherige Code-Version. Nach Schritt 5: `prisma/tenancy/deactivate.sql`, dann Schalter aus. Das Skript bricht ab, sobald weitere Firmen Daten haben, weil es danach keine Trennung mehr gäbe. In diesem Fall gilt die Sicherung aus Schritt 1.

Vor Schritt 5 in der Produktion sind noch nötig: Freigabe in `validateProduction`, der ChatGPT-Zugang mit fester Firma Studiojeker (heute verweigert er im Mandantenbetrieb jede Anfrage) und der nachgewiesene Mailversand für Kundenfirmen.

## Testversion

`render/tenant-preview.mjs` startet Anwendung und eigene Datenbank im selben Dienst. Alle Schlüssel entstehen beim Start neu. Eine übergebene `DATABASE_URL` führt zum Abbruch. Nach einer Ruhephase oder einem Neustart beginnen die Daten von vorn.

Erfundene Firmen: Alpenholz Schreinerei (Abo Business, zwei Personen), Velowerk Seefeld (Abo Start, eine Person) und Plattformbetrieb (Paula Plattform). Die Anmeldung ohne Passwort gilt nur für sie, nie für Studiojeker. Jede Seite zeigt, dass KI und Versand simuliert sind und die Daten nach einer Pause neu beginnen. KI-Antworten sind simuliert und zeigen, welches Firmenprofil verwendet wurde.

## Testprotokoll

| Prüfung | Ort | Ergebnis |
| --- | --- | --- |
| Heutiger Produktionscode (6a95c53) auf dem erweiterten Datenmodell | lokal | 118 von 118 |
| Neuer Code, Schalter aus | lokal und CI | 118 von 118 |
| Dieselben Abläufe, Trennung aktiv, Datenbankkonto ohne Sonderrechte | lokal und CI | 115 bestanden, 3 ausgelassen |
| Angriffe über HTTP und Roh-SQL (`tests/tenancy/http.test.ts`) | lokal und CI | 18 von 18 |
| Bedienung im Browser, iPhone, iPad, Barrierefreiheit (`tests/tenancy/ui.spec.ts`) | lokal und CI | 10 von 10 |
| Abos, Guthaben, Versand, Warteschlange, Abmeldung (`tests/tenancy/plans.test.ts`) | lokal und CI | 14 von 14 |
| Bestehende Browser-Tests, Schalter aus | CI | bestanden |
| Sicherung und Rückspielung bei aktiver Trennung (`scripts/check-tenant-backup.sh`) | CI | siehe Prüflauf des PR |

Die drei ausgelassenen Tests legen selbst Daten einer anderen Firma an. Genau das verweigert die Datenbank.

Was die Angriffstests abdecken: kein Zugriff ohne Anmeldung; kein Lesen fremder Daten in Akquise, Content Studio, Medienbibliothek, Kampagnen, Konzepten, Kunden und Websites; 27 Schreibaufrufe mit fremden Kennungen, alle abgelehnt und Daten unverändert; Firma nicht über Kopfzeilen oder Parameter wählbar; getrennte Sperrlisten; KI-Kontext getrennt, auch bei gleichzeitigen Anfragen; Rollen; Registrierung, Anmeldung, Sperre nach Fehlversuchen; Benutzerlimit bei gleichzeitigen Einladungen; Sitzungsende bei Rollenwechsel; Passwort-Link; Zwei-Faktor; gesperrte Firma; kein Versand und keine Veröffentlichung.

## Grenzen heute

- Kundenfirmen versenden nur simuliert. Passwort-Links und Einladungen werden abgelegt, nicht verschickt. Einladungslinks gibt die Administration selbst weiter.
- Die E-Mail-Adresse wird bei der Registrierung nicht bestätigt.
- Newsletter und Kontaktrecherche sind für Kundenfirmen ausgeblendet. Ihre Vorlagen und Quellen gehören zu Studiojeker.
- Eine Person gehört zu genau einer Firma. Agenturen mit mehreren Arbeitsbereichen folgen später.
- Bei abgelaufenen Abos und Kündigungen gibt es noch keinen Datenexport und keine Löschung pro Firma.
