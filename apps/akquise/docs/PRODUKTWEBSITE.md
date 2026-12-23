# Produktwebsite StudioONE (Phase A)

Stand: 23.12.2026. Die Produktwebsite liegt unter `/produkt` in derselben Anwendung. Es gibt keine zweite Codebasis.

## Schalter

| Variable                    | Wirkung                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| keine (Standard)            | `/produkt` antwortet mit 404. Die bestehende Installation bleibt unverändert.                                      |
| `PRODUCT_SITE_ENABLED=true` | Produktwebsite zusätzlich zur Anwendung                                                                            |
| `PRODUCT_SITE_ONLY=true`    | Separater Testdienst: nur Produktwebsite, Anwendungsrouten und API gesperrt. Muss bereits beim Build gesetzt sein. |

`render/product-preview.mjs` startet den Testdienst und bricht ab, sobald eine Datenbank oder Zugangsdaten gesetzt sind. Der Zeitgeber für Mails läuft dort nicht.

## Wo was geändert wird

- Preise, Benutzerlimiten, Funktionen, Funktionsstand, Kontaktangaben, Filme: `lib/product/config.ts`
- Texte der Demo: `lib/product/demo.ts`
- Schritte der Registrierung: `lib/product/signup.ts`
- Gestaltung: `app/produkt/produkt.css`, alle Regeln gelten nur innerhalb von `.ps`

Demo und Registrierung speichern nur im `sessionStorage` des Browser-Tabs. Es gibt keine Übermittlung an den Server.

## Analyse der Codebasis für Phase B

- 14 Datenmodelle tragen `organizationId`, meist mit dem Standardwert `"studiojeker"`. `User`, `Session`, `Audit`, `Suppression`, `Delivery`, `MailQueueItem`, `SocialConnection` und `DriveConnection` haben keine eigene Zuordnung zu einem Mandanten.
- `"studiojeker"` steht an rund 70 Stellen fest im Code, unter anderem im Versand, im Versandplan und in den KI-Integrationen.
- `lib/config.mjs` lässt in der Produktion nur die Konten von Martin und Nora Jeker zu. Rollen gibt es nicht.
- SMTP (Metanet, Absenderin Nora Jeker), Mailchimp, Google Drive, Sanity und die KI-Schlüssel gelten für die ganze Installation, nicht pro Kunde.
- `StudioJob` hält Modell, reservierte USD und Verbrauch pro Auftrag fest. Das ist die Grundlage für das KI-Guthaben, deckt aber nicht nachweislich alle KI-Aufrufe ab.
- `CONTENT_DAILY_BUDGET_USD` begrenzt die Kosten pro Tag für die ganze Installation, nicht pro Kunde.

Externe Kundenkonten dürfen erst geöffnet werden, wenn die Datentrennung serverseitig umgesetzt und mit zwei Testmandanten geprüft ist.

## Offen vor dem Verkaufsstart

- Datenschutzerklärung und AGB für das Abo rechtlich prüfen lassen
- Firmenadresse vor Ende der Studiomiete anpassen
- Höhe des KI-Guthabens festlegen
- Eigene Domain wählen, danach `robots` für die Produktwebsite freigeben
