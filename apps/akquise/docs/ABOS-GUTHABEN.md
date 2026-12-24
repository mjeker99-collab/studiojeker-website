# Abos, KI-Guthaben und Kosten (Phase C)

Stand: 24. Dezember 2026. Entwurf auf `feat/studioone-abos`. Nicht in Produktion. **Alle Kontingente sind Vorschläge und noch nicht festgelegt.**

## Vorschlag

| | Start | Business | Pro | Testzeitraum |
| --- | --- | --- | --- | --- |
| Preis pro Monat (exkl. MWST) | CHF 49 | CHF 119 | CHF 249 | – |
| Guthaben pro Monat | 150 | 400 | 1000 | 40 in 14 Tagen |
| Höchste KI-Kosten pro Monat | USD 10 | USD 25 | USD 60 | USD 5 |
| Aufträge pro Tag, höchstens | 20 | 40 | 80 | wie Abo |

Ein Text kostet 1 Guthaben, ein Bild 4, eine Recherche 8.

Preise und Benutzerlimiten stehen in `lib/product/config.ts`, Startwerte der Kontingente in `lib/product/limits.ts`. Die Plattform-Administration ändert die Kontingente ohne neue Version unter «Firma und Konto», Kundenfirmen.

## Regeln

- Guthaben gilt pro Kalendermonat (Zürich) und verfällt am Monatsende. Zusatzguthaben gilt für den laufenden Monat.
- Belastet wird der Auftrag, nicht der Klick. Beim Anlegen wird reserviert, unter einer Sperre pro Firma. Derselbe Auftrag belastet einmal, auch bei Wiederholung oder gleichzeitigen Aufrufen.
- Fehlgeschlagen, abgebrochen oder Ausgang unklar: keine Belastung.
- Die Kostengrenze zählt anders: Sie rechnet auch Fehlversuche ein, die beim Anbieter Kosten verursacht haben. So bleibt der Verlust pro Firma begrenzt.
- Jede KI-Anfrage braucht einen gebuchten, laufenden Auftrag. Ohne ihn wird sie verweigert.
- Studiojeker als Betreiberin ist nicht begrenzt.
- Bei Ablauf oder Kündigung bleibt alles lesbar. Neue KI-Aufträge und Versände sind gesperrt.

## Herleitung

Geschätzte Kosten, nicht gemessen. Vor dem Pilotbetrieb durch echte Messwerte ersetzen.

| Auftrag | Annahme | Kosten |
| --- | --- | --- |
| Text | 5000 Tokens hinein, 1000 heraus (USD 2 / 10 pro Million) | rund USD 0.02 |
| Recherche | 40 000 hinein, 5000 heraus, 5 Websuchen (USD 10 pro 1000) | rund USD 0.18 |
| Bild | vorsichtiger Rechenwert; Nachfolgemodell mittlere Qualität, quadratisch, laut Vergleichsseiten rund USD 0.043 | USD 0.08 |

Damit kostet ein Guthaben den Betreiber rund USD 0.02 bis 0.023. Voll ausgeschöpft: Start rund USD 3.40, Business rund USD 9, Pro rund USD 23 pro Monat. Die Kostengrenze liegt bewusst darüber und fängt Ausreisser ab. Nicht enthalten: Server, Datenbank, Speicher, Zahlungsgebühren, Support, Mailversand.

Das Bildmodell `gpt-image-1.5` ist laut Anbieter seit 1. Dezember 2026 abgeschaltet. Der Anbieter nennt `gpt-image-2.6-sunburst` und `-flare` als Nachfolger. Modell und Preis sind vor dem Pilotbetrieb festzulegen und mit echten Bildern zu prüfen.

## Mailversand für Kundenfirmen

- Eigener Absender je Firma, mit einem Code bestätigt. Eigene Signatur aus dem Firmenprofil. Kein Rückfall auf Zugangsdaten von Studiojeker.
- Ablauf: Kontakte wählen, Entwürfe erstellen, prüfen, freigeben, planen oder senden.
- Warteschlange, Hintergrundlauf, Anhänge, Verlauf, Sperrliste und Abmeldung laufen je Firma getrennt.
- Versandstopp: Jede Person darf stoppen, nur die Firmen-Administration schaltet wieder ein.
- Testumgebung: nur `.example`-Adressen, alle Mails landen im Testpostfach der Firma.
- Echter Versand ist gebaut, aber **nicht nachgewiesen**. Er bleibt gesperrt, bis `CUSTOMER_MAIL_SENDING=true` freigegeben ist. In der Testumgebung verweigert die Anwendung diesen Schalter.

## Vor dem Pilotbetrieb nachzuweisen

In einer isolierten Umgebung mit echtem Testpostfach und eigenem KI-Zugang:

1. Registrierung mit bestätigter E-Mail-Adresse, Anmeldung, Einladung und Passwort-Link, jeweils per Mail zugestellt
2. Zwei-Faktor mit einer echten Authenticator-App
3. Text, Recherche und Bild mit dem echten Anbieter, Kosten gemessen
4. Versand über den Mailserver einer Testfirma, inklusive Abmeldung
5. Datenexport und Löschung pro Firma

## Prüfungen

`tests/plans.test.ts`, `tests/tenancy/plans.test.ts` (12 Abläufe über die Schnittstelle), `tests/tenancy/ui.spec.ts` (ganzer Versand und Abo im Browser). Alle laufen im CI-Job `tenancy`.
