# Testprotokoll «Aufträge & Finanzen» V1

Stand 28.12.2026, Commit 3caa873, Pull Request #448. Nur erfundene Daten.

| Umgebung | Umfang | Ergebnis |
| --- | --- | --- |
| GitHub-Prüflauf | Lint, Typen, 339 Einzel- und Datenbanktests (davon 21 Finanzen), Build, Docker, 144 Browsertests (davon 6 Finanzen) | grün |
| Testdienst studioone-finanzen-test (Render) | Migration, Anmeldung als Lea, Übersicht, Offerte in Auftrag umwandeln, PDF der Auftragsbestätigung erzeugen | in Ordnung |
| Gebaute Anwendung lokal | Rechte über die Schnittstelle: Lesen, ohne Zugriff, andere Firma, nicht angemeldet, fremder Ursprung | alle abgewiesen wie erwartet |

## Akzeptanztests

| Nr. | Anforderung | Nachweis | Ergebnis |
| --- | --- | --- | --- |
| 1 | Kunde wählen, Offerte erstellen | Browser, Datenbanktest | bestanden |
| 2 | Positionen und MWST richtig | Einzeltest mit Rabatten und zwei Sätzen, Browser: 5204.62 | bestanden |
| 3 | Offerten-PDF | Browser, Sichtprüfung | bestanden |
| 4 | Offerte annehmen | Browser | bestanden |
| 5 | In Auftrag umwandeln, auch bei drei gleichzeitigen Klicks nur einmal | Browser, Datenbanktest | bestanden |
| 6 | Teil- und Schlussrechnung mit Akonto | 3097.00 = 929.10 + 1026.00 + 1141.90 | bestanden |
| 7 | QR-Rechnungsdaten | Regeln nach SIX 2.4, 12 Fehlerfälle erkannt, Code aus drei PDF bei 300 dpi gelesen | bestanden; Portal von SIX und Bank offen |
| 8 | Teilzahlung und volle Zahlung | Browser; doppeltes Absenden erfasst nur einmal | bestanden |
| 9 | Offene Forderungen und Übersicht | Kennzahlen gleich der Summe der Belege | bestanden |
| 10 | Unberechtigter und firmenfremder Zugriff | Dienst, Schnittstelle und Datenbank | bestanden |
| 11 | Doppelte Rechnungsstellung | vier gleichzeitige Anfragen, eine Rechnung | bestanden |
| 12 | Wiederkehrender Entwurf | je Periode einer, auch gleichzeitig | bestanden |
| 13 | Bestehende Funktionen | alle 138 bisherigen Browsertests | bestanden |
| 14 | Desktop, iPad, iPhone | Chromium bei 1440, 1180, 820 und 390 px, kein seitliches Scrollen, automatische Prüfung WCAG A/AA ohne Befund | bestanden; echte Geräte und Safari offen |

## Beim Testen gefunden und behoben

- Typografischer Apostroph im Strassennamen verhinderte die QR-Rechnung. Er wird jetzt ersetzt.
- Nach dem Storno blieben die Positionen eines Auftrags gesperrt.
- Die Balken der Monatsgrafik wurden falsch gezeichnet.

## Nicht geprüft

Safari, echtes iPad und iPhone, Validierungsportal von SIX, Zahlung über eine Bank, Verhalten bei mehreren Tausend Belegen, Vergleich mit dem Designprototyp (von hier nicht erreichbar).
