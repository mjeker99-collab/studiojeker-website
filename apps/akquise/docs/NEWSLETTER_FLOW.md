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
- **3 An Mailchimp:** Empfängerliste wählen, «Entwurf in Mailchimp anlegen», Testmail an die eigene Adresse,
  «In Mailchimp öffnen». StudioONE versendet nie an die Liste. HTML/Text-Download als Ausweichweg.

## Status
`Entwurf → Bereit → In Mailchimp`, abgeleitet aus Redaktionsstatus und Mailchimp-Übertragung der **aktuellen**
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
