# Abos, KI-Guthaben und Kosten (Phase C)

Stand: 25. Dezember 2026. Entwurf auf `feat/studioone-abos`. Nicht in Produktion. **Alle Werte sind vorläufige Testwerte, kein Verkaufsversprechen.**

## Testwerte

| | Start | Business | Pro | Testzeitraum |
| --- | --- | --- | --- | --- |
| Preis pro Monat (exkl. MWST) | CHF 49 | CHF 119 | CHF 249 | – |
| Guthaben pro Monat | 150 | 400 | 1000 | 40 in 14 Tagen |
| Höchste KI-Kosten pro Monat | USD 10 | USD 25 | USD 60 | USD 5 |
| Aufträge pro Tag, höchstens | 20 | 40 | 80 | wie Abo |

| Aktion | Guthaben |
| --- | --- |
| Text: eine Antwort im Gespräch, ein einzelner Beitrag, eine überarbeitete Mail | 1 |
| Serie: mehrere Beiträge (bis 6) oder Mails (bis 10) in einem Auftrag | 3 |
| Neues Bild nach Beschreibung | 4 |
| Bild mit Vorlage oder Bearbeitung | 6 |
| Recherche: eine Website mit Quellen auswerten | 8 |
| Mailentwurf aus der Vorlage, Bearbeiten, Speichern, Planen, Versenden, Herunterladen | 0 |

Video und 3D sind nicht enthalten. Sie brauchen eine eigene Kalkulation.

Der Verbrauch steht vor jedem Start neben dem Knopf. Preise und Benutzerlimiten stehen in `lib/product/config.ts`, Startwerte der Kontingente in `lib/product/limits.ts`. Die Plattform-Administration ändert die Kontingente ohne neue Version.

## Regeln

- Guthaben gilt pro Kalendermonat (Zürich) und verfällt am Monatsende. Zusatzguthaben gilt für den laufenden Monat.
- Belastet wird der Auftrag, nicht der Klick. Beim Anlegen wird reserviert, unter einer Sperre pro Firma. Derselbe Auftrag belastet einmal, auch bei Wiederholung oder gleichzeitigen Aufrufen.
- Fehlgeschlagen, abgebrochen oder Ausgang unklar: keine Belastung.
- Die Kostengrenze zählt anders: Sie rechnet auch Fehlversuche ein, die beim Anbieter Kosten verursacht haben. So bleibt der Verlust pro Firma begrenzt.
- Jede KI-Anfrage braucht einen gebuchten, laufenden Auftrag. Ohne ihn wird sie verweigert.
- Zusätzlich gilt ein Gesamtlimit für alle Firmen auf dem Server (`AI_MONTHLY_CAP_USD`).
- Vor der bestätigten E-Mail-Adresse gibt es weder KI noch Versand noch Einladungen.
- Studiojeker als Betreiberin ist nicht begrenzt.
- Bei Ablauf oder Kündigung bleibt alles lesbar. Neue KI-Aufträge und Versände sind gesperrt.

## Funktionsstand für Kundenfirmen

Quelle für Website und Abo-Seite ist `customer` in `lib/product/config.ts`.

| Funktion | Stand |
| --- | --- |
| Content Studio, Medienbibliothek, Kampagnen, Kalender, Social-Media-Planung (ohne Veröffentlichen), Webseiten von Hand | Verfügbar in der Testversion |
| Kundenakquise und Versand, KI-Texte, KI-Bilder, Website-Auswertung für das Firmenprofil | Simuliert |
| Newsletter, Kontaktrecherche, KI-Assistent für Webseiten, Video, mehrere Marken, Freigabe-Workflows, prioritärer Support, Zahlung | Noch nicht verfügbar. Der Server lehnt ab, ohne Guthaben zu belasten |

## Mailversand für Kundenfirmen

- Eigener Absender je Firma, mit einem Code bestätigt. Eigene Signatur aus dem Firmenprofil. Kein Rückfall auf Zugangsdaten von Studiojeker.
- Ablauf: Kontakte wählen, Entwürfe erstellen, prüfen, freigeben, planen oder senden.
- Warteschlange, Hintergrundlauf, Anhänge, Verlauf, Sperrliste und Abmeldung laufen je Firma getrennt.
- Versandstopp: Jede Person darf stoppen, nur die Firmen-Administration schaltet wieder ein.
- Testumgebung: nur `.example`-Adressen, alle Mails landen im Testpostfach der Firma.
- Echter Versand ist gebaut, aber **nicht nachgewiesen**. Er bleibt gesperrt, bis `CUSTOMER_MAIL_SENDING=true` freigegeben ist. In der Testumgebung verweigert die Anwendung diesen Schalter.

## Vor dem Pilotbetrieb nachzuweisen

Ablauf, Einrichtung und Generalprobe: `docs/PILOTNACHWEIS.md`. Danach offen: Datenexport und Löschung pro Firma.

## Prüfungen

`tests/plans.test.ts`, `tests/tenancy/plans.test.ts` (14 Abläufe über die Schnittstelle), `tests/tenancy/ui.spec.ts` (ganzer Versand und Abo im Browser). Alle laufen im CI-Job `tenancy`.
