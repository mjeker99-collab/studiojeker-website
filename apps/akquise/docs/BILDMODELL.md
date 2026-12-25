# Bildmodell: Wechsel von gpt-image-1.5 zu gpt-image-2.6-sunburst

Stand: 25. Dezember 2026. **Entwurf, nicht in Produktion.**

## Befund

- Der Produktionscode (6a95c53) verwendet `CONTENT_IMAGE_MODEL`, sonst `gpt-image-1.5`. Auf dem Produktionsdienst ist die Variable nicht gesetzt.
- OpenAI führt `gpt-image-1.5` als «Shut down», abgeschaltet am 1. Dezember 2026. Nachfolger laut Anbieter: `gpt-image-2.6-sunburst` oder `-flare`. Quellen: Deprecations-Seite und Modellseite, siehe unten.
- Die letzten Bildaufträge der Produktion liefen vor der Abschaltung, alle mit `gpt-image-1.5` und erfolgreich. Seither gab es keinen Versuch. Ein Fehlschlag ist deshalb aus den Anbieterangaben abgeleitet, nicht in der Produktion beobachtet.

## Wahl

Sunburst. Der Anbieter empfiehlt es, wenn die Bearbeitung genau sein muss. Alle bisherigen Aufträge waren Bearbeitungen mit Vorlage. Flare ist schneller und kostet gleich viel. Umstellen geht ohne Code über `CONTENT_IMAGE_MODEL`.

## Kosten

Preise pro Million Tokens (offiziell, für Sunburst und Flare gleich): Text hinein USD 5, Bild hinein USD 8, Bild heraus USD 30.

| Aktion | Grundlage | USD pro Bild |
| --- | --- | --- |
| Neues Bild, 1024×1024, mittlere Qualität | Tokenzahl aus Drittquellen (rund 1450), noch nicht gemessen | rund 0.045 |
| Bearbeitung mit Vorlage | Verbrauch früherer Aufträge mit 1.5 (rund 6550 Bildtokens hinein, 1920 heraus), Preis 2.6 | rund 0.11 |

2.6 verbraucht in mittlerer Qualität voraussichtlich mehr Ausgabetokens als 1.5. Für die Bearbeitung ist deshalb bis USD 0.13 einzuplanen. Die Reservierung von USD 0.25 pro Bild reicht.

## Was sich ändert

- Standardmodell und Kostenhinweis
- Verständliche Meldung, wenn ein Bildmodell beim Anbieter nicht mehr existiert
- `input_fidelity` geht nur noch an Modelle, für die es dokumentiert ist

Bestehende Bilder bleiben unverändert. Es gibt keine Migration und keinen Zugriff auf gespeicherte Dateien.

## Test

- Vertragstest mit nachgebildeter Antwort: Adresse, Modell, Parameter, genau ein Aufruf, Bilddaten übernommen, Meldung bei 404 ohne Wiederholung.
- **Offen: Aufruf beim echten Anbieter.** Dafür braucht es einen eigenen Testschlüssel. Zu prüfen sind dabei Zugang (OpenAI verlangt für Bildmodelle unter Umständen eine Prüfung der Organisation), Dauer unter 95 Sekunden, Bildqualität und gemessene Kosten.

## Rückweg

Commit zurücknehmen oder `CONTENT_IMAGE_MODEL` setzen. Ein Rückwechsel auf `gpt-image-1.5` ist nicht möglich.

## Quellen (abgerufen am 25.12.2026)

- https://developers.openai.com/api/docs/deprecations
- https://developers.openai.com/api/docs/models/gpt-image-1.5
- https://developers.openai.com/api/docs/guides/image-generation
- https://developers.openai.com/api/docs/pricing
