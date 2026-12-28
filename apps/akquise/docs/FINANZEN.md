# Aufträge & Finanzen V1

Stand 28.12.2026. Kaufmännische Verwaltung für Studiojeker: Offerten, Aufträge, Rechnungen, offene Posten, Stammdaten. Bexio bleibt führende Buchhaltung.

## Einschalten

Das Modul ist aus, bis alle drei Punkte erfüllt sind:

1. `FINANCE_MODULE_ENABLED=true` auf dem Server. Ohne diese Angabe antwortet jede Finanzadresse mit 404.
2. Die Firma steht in `FINANCE_ORGANIZATIONS` (Vorgabe: nur `studiojeker`).
3. Die Person hat eine Finanzrolle. Die erste vergibt `npm run finance:access -- <E-Mail> MANAGER`, weitere vergibst du unter Stammdaten.

| Rolle | Darf |
| --- | --- |
| Lesen | alles ansehen, PDF öffnen |
| Bearbeiten | zusätzlich Offerten, Aufträge, Rechnungsentwürfe, Katalog, Rechnungsadressen |
| Finanzverantwortung | zusätzlich abschliessen, stornieren, Zahlungen, Mahnungen, CSV, Import, Firmenangaben, Zugriffe, Protokoll |

## Aufbau

| Teil | Ort |
| --- | --- |
| Rechnen mit exakten Dezimalzahlen, im Browser und auf dem Server gleich | `lib/finance/money.ts` |
| Rechteprüfung, Firma, Sperre, Nummern | `lib/finance/context.ts` |
| Offerten und Aufträge; Rechnungen, Gutschriften, Zahlungen, Mahnungen, Abos | `lib/finance/sales.ts`, `lib/finance/invoices.ts` |
| Abrechnungsstand eines Auftrags | `lib/finance/billing.ts` |
| Swiss QR Code und Prüfung; PDF | `lib/finance/qr.ts`; `lib/finance/pdf.ts`, `documents.ts` |
| Kennzahlen und CSV | `lib/finance/overview.ts` |
| Schnittstelle | `app/api/finance/[...path]/route.ts` |
| Oberfläche | `app/finance/` |

Neue Bibliotheken: `pdfkit` und `swissqrbill` (beide MIT). Schrift der PDF: Liberation Sans (SIL OFL), von SIX für den Zahlteil zugelassen.

## Fachliche Regeln

- **MWST:** Positionen werden auf den Rappen gerundet. Die Steuer wird je Satz auf der Summe berechnet. Der Gesamtrabatt wirkt anteilig auf jeden Satz. Vorgabesätze 8.1, 2.6, 3.8 und 0 %, änderbar unter Stammdaten. Ein Satz bleibt am Beleg stehen, auch wenn er später wegfällt.
- **Nummern:** Offerten und Aufträge erhalten sie beim Anlegen, Rechnungen und Gutschriften erst beim Abschliessen. Die Nummer entsteht in derselben Transaktion wie der Beleg. Bricht der Abschluss ab, bleibt keine Lücke.
- **Offerten:** Entwürfe speichern sich selbst. Fertigstellen legt eine Fassung mit PDF ab. «Überarbeiten» beginnt eine neue Fassung, die alte bleibt. «Abgelaufen» ergibt sich aus dem Datum.
- **Umwandlung:** Eine Offerte ergibt höchstens einen Auftrag. Das sichert ein eindeutiger Index in der Datenbank.
- **Verrechnung:** Akonto (Prozent oder Betrag), Teilrechnung (Mengen je Position), Schlussrechnung (offene Mengen minus Akonto). Auch Entwürfe zählen als verrechnet, damit nichts doppelt entsteht. Die Schlussrechnung gleicht Rundungen aus: Der Auftrag geht netto auf den Rappen auf. Die MWST-Summe aller Teilrechnungen kann um einzelne Rappen vom Auftrag abweichen.
- **Korrektur:** Abgeschlossene Rechnungen sind in der Datenbank gegen Ändern und Löschen gesperrt. Es gibt nur die Gutschrift mit Grund. Ist eine Rechnung ganz gutgeschrieben, gilt sie als storniert und die Leistung kann neu verrechnet werden. Eine Teilgutschrift ist ein Preisnachlass und gibt nichts frei.
- **Zahlungen:** höchstens der offene Betrag. Falsche Einträge bleiben mit Begründung sichtbar.
- **Mahnungen:** Vorschlag ab 10 Tagen Verzug, danach nach Ablauf der gesetzten Frist. Drei Stufen, ohne Gebühren und Verzugszins. Jede wird von Hand ausgelöst.
- **Abonnemente:** Ein Hinweis zeigt fällige Perioden. Ein Klick legt Entwürfe an, je Periode höchstens einen.
- **Kein Versand:** Das Modul enthält keinen E-Mail-Versand. «Versendet» ist ein Vermerk.

## QR-Rechnung

Grundlage: Swiss Implementation Guidelines QR-Rechnung 2.4 von SIX, gültig ab 14.11.2026.

- Nur strukturierte Adressen (Typ S).
- QR-IBAN ergibt QR-Referenz (27 Stellen, Modulo 10), normale IBAN ergibt Creditor Reference (ISO 11649).
- Vor jedem Abschluss prüft `validateQrPayload` Kennung, IBAN, Adressen, Längen, Zeichensatz, Betrag, Währung, Referenz und Mitteilung. Bei einem Befund wird nichts abgeschlossen und keine Nummer verbraucht.
- Typografische Zeichen von iPhone und iPad (’ „ –) werden für den QR-Code ersetzt, weil SIX sie nicht zulässt.
- Tests vergleichen den geprüften Inhalt mit dem Inhalt, den die Bibliothek zeichnet. Zusätzlich wurden drei erzeugte PDF bei 300 dpi gelesen: Inhalt richtig.
- Offen: Prüfung mit dem Validierungsportal von SIX und Probezahlung über das eigene Konto.

## Sicherheit

- Firma und Rolle kommen immer aus der Datenbank, nie aus dem Browser. Jede Änderung prüft die Rolle in der Transaktion erneut.
- Verweise zwischen Finanztabellen und zum Kunden enthalten die Firma. Die Datenbank lehnt einen Verweis auf eine andere Firma ab.
- Eigenes Protokoll `FinanceAudit`: Das allgemeine Protokoll sehen alle Angemeldeten.
- Im Serverprotokoll steht nur die Art eines Fehlers, keine Namen, Beträge oder Kontodaten.
- Belege samt PDF und Prüfsumme in `FinanceDocument`, nur ergänzbar.

## Bekannte Einschränkungen

- Kein E-Mail-Versand, keine Bexio-Verbindung, nur CHF.
- Belege ab 0.01 CHF. Rechnungen über 0 Franken lassen sich nicht abschliessen.
- Überzahlungen werden abgelehnt. Verrechnung eines Guthabens mit einer anderen Rechnung fehlt.
- Projektzuordnung ohne Fremdschlüssel: Wird ein Projekt gelöscht, steht beim Auftrag «Nicht zugeordnet».
- Abo-Entwürfe entstehen auf Knopfdruck, nicht nachts von selbst.
- Die Arbeitsansicht lädt alle Belege. Bis zu einigen Tausend ist das unproblematisch, danach braucht es Seiten.
- Der Produktionszweig kennt noch keine Firmenzuordnung der Benutzer. Beim Zusammenführen mit der Mandantenversion (#441, #442) gibt es vier Dateikonflikte ausserhalb des Moduls. Danach die Zeilentrennung mit `activate.sql` auch für die Finanztabellen prüfen.

## Vorbereitet für FiBu Light

Belege tragen MWST je Satz, Kunde, Datum und eindeutige Nummer. Damit kann ein Buchungsjournal später je Beleg genau eine Buchung ableiten. Zahlungen sind eigene Einträge, an die ein Bankabgleich anschliessen kann. Die QR-Referenz ist gespeichert und erlaubt den automatischen Abgleich (camt.053/054). Bewusst nicht angelegt: Konten, Journal, Kreditoren, Belegarchiv. Leere Tabellen auf Vorrat hätten keinen Nutzen.
