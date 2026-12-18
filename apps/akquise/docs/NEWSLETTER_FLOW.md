# Newsletter in drei Schritten (ab 03.12.2026)

Auftrag Martin Jeker vom 03.12.2026: Bereich Newsletter stark vereinfachen.
Vorschlag: Projekt-Dokument `studioone-newsletter-vereinfachung-2026-12-03`.

## Ablauf
- **Übersicht «Meine Newsletter»:** eine Liste mit Status und genau eine Hauptaktion «Neuer Newsletter».
  Grundlage wählbar: letzte Ausgabe (Kopie) oder leere Studiojeker-Vorlage (`master-v7`). Papierkorb als Filter.
- **1 Schreiben:** Betreff, Vorschautext, Bausteine mit Alltagsnamen (`lib/hub/newsletter-labels.ts`),
  Live-Vorschau und KI-Assistent. Änderungen werden ca. 2 Sekunden nach der letzten Eingabe automatisch
  als neue Version gespeichert. Kampagne, Verantwortliche und interner Name liegen unter «Weitere Angaben».
- **2 Prüfen:** automatische Kontrolle (`lib/hub/newsletter-flow.ts`), Linktest, Vorschau und ein Häkchen.
  «Als bereit markieren» speichert die bestehende versionsgebundene Freigabe (`review`, `APPROVED`, `read: true`).
- **3 Versenden** (seit 05.12.2026, Freigabe Martin Jeker): Empfängerliste wählen (mit Anzahl Kontakte),
  «Entwurf in Mailchimp anlegen», Testmail an die eigene Adresse, dann «Jetzt senden» oder «Versand planen»
  (Datum, Uhrzeit Schweiz, Viertelstunden). Geplanter Versand lässt sich stoppen. HTML/Text-Download als Ausweichweg.

## Versand über Mailchimp – Schutzregeln
- Server-Schalter `MAILCHIMP_SENDING_ENABLED=true` nötig, sonst ist Senden gesperrt (Hinweis in der Oberfläche).
- Nur der Mailchimp-Entwurf der aktuell freigegebenen Version (Hash geprüft) kann gesendet werden; jede Änderung sperrt.
- Vorher Testmail an die eigene Adresse dieses Entwurfs (`testedAt`).
- Ausdrückliche Bestätigung von Liste und Empfängerzahl; der Server vergleicht die Zahl live mit Mailchimp.
- Doppelklick-Schutz: Status `SENDING` wird vor dem Aufruf reserviert. Lehnt Mailchimp ab (4xx) → zurück auf Entwurf,
  nichts versendet. Keine Antwort → «Status unklar», Abgleich mit «Status aus Mailchimp lesen».
- Geplante oder unklare Versände werden beim Öffnen mit Mailchimp abgeglichen (`newsletter-sync`).
- Alle Schritte im Audit: `MAILCHIMP_SEND_REQUESTED`, `MAILCHIMP_SENT`, `MAILCHIMP_SCHEDULED`, `MAILCHIMP_UNSCHEDULED` usw.

## Status
`Entwurf → Bereit → In Mailchimp → Geplant → Versendet` (plus «Status unklar»), abgeleitet aus Redaktionsstatus und Mailchimp-Übertragung der **aktuellen**
Version. Jede Änderung erzeugt eine neue Version; der Server macht die Freigabe damit ungültig → wieder «Entwurf».

## Entfernt aus der Oberfläche
Mailchimp-Vorlagen-Galerie (jetzt unter Einstellungen), «Aus GitHub importieren» (API bleibt),
«Grundvorlage/Ausgewählte Vorlage bearbeiten», Freitext-Zielgruppe, Versanddatum, «Zur Prüfung»,
«Ablehnen», «Redaktionell erledigt», Vorab-Check mit zweitem Häkchen, V4-Korrekturpanel, separates
GPT-Gesprächsfeld über dem Bereich. Die Sanity-Newsletter-Übernahme war bereits nicht mehr eingebunden.

Newsletter aus Kalender und Kampagnen öffnen direkt diesen Bereich (`onOpenNewsletter`).

## KI-Assistent
Neutral «KI-Assistent» benannt. Er nutzt weiterhin den konfigurierten Anbieter (derzeit OpenAI).
Die Umstellung auf Claude ist ein separater Auftrag (Schlüssel, Kosten, Freigabe).
Kosteneinwilligung wird pro Gerät gemerkt (`localStorage`), statt bei jedem Dialog abgefragt.

## KI-Assistent: Fehleranalyse und Reparatur (16.12.2026)
Anlass: Weihnachtsnewsletter vom 16.12.2026 (Newsletter `cmxpx7fdc021mu52ko52t5x4f`, Auftrag `cmxpxdm37022cu52kzoumgt5c`).
- **HTTP 400 (8×, 10:21–10:25):** Beim Neuschreiben war der Betreff kurz leer. Der Server verlangte für jede
  Newsletter-Fassung einen Betreff; jedes automatische Speichern scheiterte mit einer unverständlichen Meldung.
  Neu: Entwürfe dürfen ohne Betreff gespeichert werden; Freigabe und Mailchimp verlangen ihn weiterhin.
- **HTTP 422 (10:25:52):** Die KI erfand eine Bildadresse (`…/images/weihnachten/weihnachten-2024.jpg`). Die
  Bildprüfung lehnte deshalb die gesamte Antwort ab, auch alle gültigen Texte. Die Vorschau blieb alt.
  Neu: Bild- und Linkvorschläge werden einzeln geprüft; ungültige werden übersprungen und benannt, Texte gespeichert.
- **HTTP 409 (10:26:29):** Nach dem Fehler wurde von Hand weitergeschrieben (Fassungen 4 und 5). Die Übernahme
  verlangte exakt die Fassung 3. Neu: Zusammenführen auf die neueste Fassung; eigene Änderungen bleiben,
  auf Wunsch «Stattdessen die KI-Fassung übernehmen». Wiederholte Übernahme ist sicher und kostenlos.
- **Weitere Ursachen:** Die KI kannte das Datum nicht (schrieb 2024/2025) und konnte alte Angebote nicht
  entfernen. Neu: Datum im Auftrag, Abschnitte ein-/ausblendbar (`newsletter.hidden`), Vorschläge (z. B. drei
  Betreffzeilen) separat wählbar.

## Regeln für KI-Änderungen
- Basis = Fassung, die die KI gesehen hat; Ziel = neueste Fassung (Dreiwege-Zusammenführung).
- Von Hand geänderte Felder (Betreff, Kopfzeile …) bleiben geschützt, ausser der Auftrag nennt sie ausdrücklich.
- Links und Bilder nur, wenn die Adresse schon im Newsletter steht oder im Auftrag genannt/beigefügt ist.
- Gleicher Inhalt wird nicht erneut als Fassung gespeichert.
- Während die KI arbeitet, sind die Eingabefelder gesperrt.
- Schreiben-Ansicht: KI-Assistent links, grosse Vorschau rechts; Bausteine unter «Manuell bearbeiten».
- Rücksprung: Stand vor diesem Umbau ist Commit `902fb45` (keine Datenbankänderung).

## Bearbeitungswerkzeuge (18.12.2026)

- **↶ Rückgängig / ↷ Wiederholen** im Schritt «Schreiben»: Verlauf im Browser für Tippen, manuelle Felder und übernommene KI-Antworten. Wird beim Öffnen eines anderen Newsletters geleert.
- **Zwischenstand speichern**: speichert sofort und benennt die Fassung «Zwischenstand Datum Zeit» (`MarketingVersion.label`).
- **Fassungen**: letzte 8 Fassungen plus alle Zwischenstände. «Wiederherstellen» speichert die gewählte Fassung als neue Fassung; nichts wird überschrieben.
- **Video einfügen**: MP4/MOV bis 64 MB hochladen oder aus der Bibliothek wählen (Rechtebestätigung nötig). E-Mails spielen kein Video ab; StudioONE erstellt eine eigene Abspielseite `/v/<token>` (32 zufällige Zeichen, `noindex`, Range-Unterstützung für Safari) und setzt den Link in den gewählten Knopf/Link. «Link sperren» macht die Seite sofort unerreichbar (404). Tabelle `NewsletterVideoShare`, Audit `NEWSLETTER_VIDEO_SHARED` / `NEWSLETTER_VIDEO_REVOKED`.
