# Schnittstellenkonzept StudioONE und Bexio

Stand 28.12.2026. **Konzept. Es gibt keine Verbindung, keine Zugangsdaten und keinen Code dafür.** Quelle: https://docs.bexio.com, gelesen am 28.12.2026 (Stand der Kopie 27.12.2026). Mit «prüfen» Markiertes ist vor der Umsetzung an einem Testkonto zu belegen.

## Empfehlung

Bexio bleibt führende Buchhaltung. StudioONE führt Offerten, Aufträge und Rechnungen. In drei Stufen verbinden:

1. **Lesen:** Kunden und Artikel abgleichen, nichts schreiben.
2. **Übergeben:** abgeschlossene Rechnungen und Gutschriften einzeln, nach Klick.
3. **Zurücklesen:** Zahlungseingänge aus Bexio übernehmen. Ab dann werden Zahlungen nur noch in Bexio erfasst.

Offerten und Aufträge bleiben in StudioONE. Sie in Bexio zu spiegeln bringt der Buchhaltung nichts und verdoppelt die Fehlerquellen.

## Was die Schnittstelle bietet

| Bereich | Adresse | Nutzung |
| --- | --- | --- |
| Kunden | `/2.0/contact`, `/contact/search` | lesen, später anlegen. Felder u. a. `nr`, `name_1`, `street_name`, `house_number`, `postcode`, `city`, `updated_at`. Das alte Feld `address` ist abgekündigt |
| Artikel | `/2.0/article` | lesen. `intern_code` (max. 60 Zeichen) entspricht unserer Artikelnummer |
| Offerten | `/2.0/kb_offer` mit issue, accept, decline, PDF | nicht nutzen |
| Aufträge | `/2.0/kb_order`, daraus Rechnung oder Lieferschein | nicht nutzen |
| Rechnungen | `/2.0/kb_invoice`, `/search`, `/issue`, `/cancel`, `/mark_as_sent`, `/pdf` | Stufe 2. `/send` wird nie aufgerufen |
| Zahlungen | `/2.0/kb_invoice/{id}/payment` | Stufe 3, nur lesen |
| Mahnungen | `/2.0/kb_invoice/{id}/kb_reminder` | nicht nutzen; Mahnungen nur an einem Ort führen |
| Dateien | `/3.0/files` | unser PDF anhängen (Verknüpfung mit Rechnung prüfen) |
| Steuern, Konten | `/3.0/taxes`, `/2.0/accounts` | Zuordnung der MWST-Sätze und Ertragskonten |
| Direkte Buchungen | `/3.0/accounting/manual_entries` | nicht nutzen |

**Anmeldung:** OpenID Connect mit Authorization Code und Refresh Token (Bereich `offline_access`). Persönliche Zugriffstoken haben vollen Zugriff und laufen nach 60 Tagen ab: höchstens für einen einmaligen Test geeignet.

**Rechte, so klein wie möglich:** Stufe 1 `contact_show`, `article_show`. Stufe 2 zusätzlich `kb_invoice_edit`, eventuell `contact_edit` und `file`. Stufe 3 keine weiteren.

**Limiten:** pro Firma und Minute. Antwort 429 bei Überschreitung; weitere Anfragen danach führen zu einer automatischen Sperre. Die Antwortköpfe `RateLimit-Remaining` und `RateLimit-Reset` steuern unser Tempo. Listen: Vorgabe 500, höchstens 2000 Einträge.

**Nicht gefunden:** Webhooks und Idempotenzschlüssel. Änderungen holen wir deshalb in Abständen über `updated_at`. Den Schutz vor Doppeln bauen wir selbst.

## Zuordnung der Datensätze

Eine Tabelle `ExternalLink`: Firma, System, Art, StudioONE-Kennung, Bexio-Kennung, Prüfsumme des letzten Stands, Zeitpunkt. Zwei eindeutige Regeln: je StudioONE-Datensatz eine Bexio-Kennung und umgekehrt.

| StudioONE | Bexio | Schlüssel |
| --- | --- | --- |
| Kunde | contact | Kundennummer = `nr`, sonst Vorschlag |
| Katalog | article | Artikelnummer = `intern_code` |
| Rechnung RE, Gutschrift GS | kb_invoice; Gutschrift prüfen | `api_reference` = `studioone:<Kennung>` |
| MWST-Satz | tax | feste Zuordnung, einmal bestätigt |
| Kategorie | account | feste Zuordnung mit Treuhand |

`api_reference` (max. 80 Zeichen) ist nur über die Schnittstelle les- und änderbar und lässt sich in der Rechnungssuche verwenden. Das macht sie zum verlässlichen Erkennungsmerkmal.

**Kunden ohne Nummer:** Vorschlag bei gleichem Namen und gleicher PLZ. Eine Person bestätigt. Es wird nie automatisch zusammengeführt.

## Übergabe einer Rechnung ohne Doppelbuchung

1. Auftrag in Warteschlange schreiben, eindeutig je Rechnung. Ein zweiter Klick ändert nichts.
2. In Bexio nach `api_reference` suchen. Gefunden: nur verknüpfen, nichts anlegen.
3. Nicht gefunden: Rechnung als **Entwurf** anlegen, mit unserer Nummer.
4. Zurücklesen und vergleichen: Kunde, Netto, MWST je Satz, Total. Eine Abweichung stoppt die Übergabe. Der Entwurf bleibt zur Prüfung liegen.
5. Erst bei exakter Übereinstimmung ausstellen (`issue`).
6. Verknüpfung und Protokoll speichern.

Bricht die Verbindung nach Schritt 3 ab, ist der Ausgang unklar. Dann wird nie blind wiederholt: Der nächste Lauf beginnt bei Schritt 2 und findet den Entwurf.

**Nummern:** `document_nr` lässt sich nur setzen, wenn die automatische Nummerierung in Bexio aus ist. Das ist ein Entscheid (siehe unten).

**Rundung:** StudioONE rechnet die MWST je Satz auf der Summe. Ob Bexio bei Rabatten gleich rundet, ist zu prüfen. Weicht es ab, übergeben wir je Satz eine Sammelposition mit unserem Betrag.

**Akonto:** Akonto und Schlussrechnung gehen als normale Rechnungen hinüber. Ob Anzahlungen auf ein eigenes Konto gebucht werden, legt die Treuhand fest.

## Fehler

| Fall | Verhalten |
| --- | --- |
| 401 | Zugriff einmal erneuern, sonst anhalten und «Bexio neu verbinden» zeigen |
| 403 | anhalten, fehlendes Recht nennen |
| 404 auf verknüpften Datensatz | Verknüpfung als verwaist melden, nicht neu anlegen |
| 422 und andere Eingabefehler | keine Wiederholung, Meldung an der Rechnung |
| 429 | bis `RateLimit-Reset` warten, alle Anfragen der Firma pausieren |
| 5xx oder Abbruch beim Lesen | bis fünf Versuche mit wachsendem Abstand |
| Abbruch beim Schreiben | «Ausgang unklar», zuerst suchen |

## Protokoll

Je Vorgang: Zeit, Person, Richtung, Art, beide Kennungen, Ergebnis, Prüfsumme, Antwortcode. Keine Token, keine vollständigen Inhalte. Täglicher Vergleich: Anzahl und Summe der übergebenen Rechnungen je Monat auf beiden Seiten.

## Sicherheit

- Zugangsdaten nur als Server-Secret, Refresh Token verschlüsselt wie bei Google Drive.
- Eigener Schalter `BEXIO_MODE`: `off` (Vorgabe), `read`, `write`. Die Testumgebung verweigert den Start mit Bexio-Zugang.
- Verbinden und Trennen nur mit Finanzverantwortung.

## Vor der Umsetzung

| Entscheid | Wer | Empfehlung |
| --- | --- | --- |
| Wer vergibt Rechnungsnummern? | Martin | StudioONE; automatische Nummerierung in Bexio für Rechnungen aus, ab einem Stichtag |
| Stichtag | Martin, Treuhand | Quartalsbeginn; offene Bexio-Rechnungen dort abschliessen |
| Konten je Kategorie, Akonto | Treuhand | vor Stufe 2 |
| Testkonto bei Bexio | Martin | eigenes Testkonto, nie das produktive |

Danach am Testkonto belegen: Suche nach `api_reference`, Gutschriften, Rundung mit Rabatt, Anhängen von PDF, Statuswerte von Rechnungen.
