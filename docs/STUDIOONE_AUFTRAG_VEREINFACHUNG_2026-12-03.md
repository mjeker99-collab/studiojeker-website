# StudioONE – Auftrag Vereinfachung in Etappen (Version 03.12.2026)

Auftraggeber: Martin Jeker. Ausführung: Codex (oder Claude Code). Zeitzone für alle Angaben: Europe/Zurich.

## Ziel

StudioONE wird zur einfachen Marketingplattform für kleine KMU. Zielperson: kaufmännische Mitarbeiterin ohne Marketing-, Grafik- oder IT-Ausbildung. Sie startet innerhalb von zwei Minuten ohne Einführung eine sinnvolle Aufgabe.

Vorerst ist StudioONE ein Inhouse-Werkzeug für Studiojeker. Neuer Code darf Studiojeker aber nicht fest einbauen: Firmenname, Adresse, Signatur, Logo, Farben und Angebote kommen aus einem zentralen Firmenprofil. *(Entscheid Martin offen: Inhouse oder Produkt für mehrere Firmen – bis dahin gilt diese Regel.)*

## Vor dem Start lesen

- AGENTS.md, docs/STUDIOONE_UX_GUIDELINES.md, docs/STUDIOONE_OPERATING_AGREEMENT.md
- Deploy-Branch feat/akquise-production-readiness (Render-Dienst studiojeker-akquise)
- Befundliste SO-001 bis SO-017 (Baseline 27.11.2026) und Newsletter-Befund vom 03.12.2026

## Feste Regeln für alle Etappen

1. **Akquise schützen.** Bestehende Akquise-Tests müssen vor jedem Merge grün sein. Keine Änderung am produktiven Versandverhalten ohne Freigabe.
2. **Keine Parallelentwicklung.** V1 schrittweise umbauen. Das V2-Wireframe (Branch feat/studioone-v2-codex-review-20261123) dient nur als Gestaltungsvorlage.
3. **KI = Claude** (Entscheid 01.12.2026). Keine neuen GPT-Aufrufe. Bestehende GPT-Stellen auf Claude umstellen, sobald der betroffene Bereich umgebaut wird.
4. **Nichts versenden, nichts veröffentlichen.** Tests nur mit fiktiven Daten («TEST – Musterfirma», example.com). Testmails nur an Martins eigene Adresse.
5. **Keine Attrappen.** Ein Knopf ohne funktionierende Technik wird ausgeblendet oder klar als «manuell» bzw. «in Vorbereitung» gekennzeichnet.
6. **Technisches nicht löschen,** sondern unter «Erweitert» verschieben (GitHub-Import, Versionen, HTML-Export, Mailchimp-Einstellungen usw.).
7. **Einheitliches Muster:** Auftrag → KI-Entwurf → Vorschau → Korrektur → Freigabe → Ausführung. Pro Bildschirm genau eine hervorgehobene Hauptaktion. Automatisch speichern, Wiederaufnahme nach Neuladen.
8. **Jede Etappe = eigener PR** mit Beschreibung, Testnachweis und Screenshots (Desktop 1440 px, iPad 820 px WebKit).

## Freigaberahmen

**Ohne Rückfrage:** Code, Tests, PR. Merge und Deploy bei grünen Prüfungen für Fehlerbehebungen, Sicherheit, Workflows, Dokumentation, Barrierefreiheit, Performance und kleine UX-Verbesserungen. Nach dem Deploy prüfen, bei Fehlern zurückrollen. Testdienst und Testdatenbank betreiben und zurücksetzen. Entwürfe in Mailchimp und Sanity anlegen.

**Vor dem Merge Martin vorlegen (Screenshots + Testlink):** neue Abläufe, Navigation, Startseite, Gestaltung, neue Bibliotheken.

**Nur mit ausdrücklicher Freigabe:** Kosten, Secrets, Zugriffsrechte, neue externe Dienste, Versand an echte Empfänger, Veröffentlichung, Löschen oder Überschreiben produktiver Daten.

Wenn eine Freigabe fehlt: Vorbereitung abschliessen, Entscheid kurz beschreiben (Optionen, Kosten, Empfehlung) und mit den übrigen Punkten weiterarbeiten.

---

## Etappe 1 – Sicherheit und Testumgebung (zuerst)

**1a Testumgebung (P0)**
- Isolierte Testumgebung mit fiktiven Daten wiederherstellen, ohne Produktionsdaten.
- Login prüfen (Testkonto).
- Testdaten per Skript reproduzierbar anlegen und zurücksetzen.
- *Entscheid Martin:* (A) dauerhafte kleine Testdatenbank auf Render, kostenpflichtig, oder (B) Wegwerf-Datenbank pro Testlauf in CI bzw. lokal, gratis. Bis zum Entscheid: B umsetzen.

**1b Offene Sicherheitsbefunde**
- SO-013: IP-Freigabe 0.0.0.0/0 der Produktionsdatenbank. Benötigte Zugriffe (Backup-Workflow) ermitteln, Vorschlag für Einschränkung vorbereiten. Umsetzung erst nach Freigabe (Zugriffsrechte).
- SO-003: «Sofort senden» bei ausgeschaltetem Versand darf nichts einreihen. Den Knopf deaktivieren und erklären. Gilt als Fehlerbehebung.
- SO-014: öffentliches Repository. Prüfen, ob Secrets oder Kundendaten in der Git-Historie liegen, und Befund melden. Sichtbarkeit nicht selbst ändern.

**Abnahme Etappe 1:** Testumgebung erreichbar, Login funktioniert, Akquise-Tests grün, SO-003 behoben, Berichte zu SO-013 und SO-014 liegen vor.

---

## Etappe 2 – Newsletter

**Einstieg:** «Meine Newsletter» (Liste mit Status) und ein Knopf «Neuer Newsletter». Grundlage ist die letzte Ausgabe oder die leere Firmenvorlage. Die bisher 8 Startwege werden zu diesem einen zusammengeführt.

**Ablauf**
1. **Beschreiben:** Thema, Ziel, optional ein Angebot aus dem Firmenprofil.
2. **Entwurf:** Claude erstellt Betreff, Vorschautext und Bausteine auf Basis der Firmenvorlage. Bilder kommen aus der Bibliothek oder eigenem Upload (keine KI-Bildgenerierung in dieser Etappe).
3. **Bearbeiten:** Desktop- und Mobilvorschau nebeneinander bzw. umschaltbar. Text direkt im Baustein bearbeiten oder per Anweisung an Claude («kürzer», «Angebot betonen»). Jede Änderung erscheint sofort in der Vorschau. «Rückgängig» ist immer sichtbar.
4. **Prüfen:** ein Prüfblock mit Vollständigkeit, Linktest, Bildern und Preiswarnung. Jeder Fehler hat einen Sprung zum betroffenen Feld.
5. **An Mailchimp:** Liste mit Kontaktzahl wählen, Entwurf übertragen, Testmail an eigene Adresse senden.
6. **Freigeben:** ein ausdrückliches Häkchen, danach «In Mailchimp öffnen und planen». StudioONE versendet nicht selbst.

**Status automatisch:** Entwurf → Bereit → In Mailchimp → Versendet (aus Mailchimp gelesen). Jede Änderung nach «Bereit» setzt auf Entwurf zurück.

**Entfernen bzw. nach «Erweitert»:** Freitext-Zielgruppe, Datum «Newsletter geplant», Kampagne/Verantwortliche (→ «Weitere Angaben»), Mailchimp-Vorlagengalerie (→ Einstellungen), Statusknöpfe Ablehnen / Zur Prüfung / Redaktionell erledigt, GitHub-Import, Versionsverwaltung, HTML-Export, Panel «Korrigierte V4-Video-Vorlage». Die Kosteneinwilligung für die KI wird einmalig in den Einstellungen erteilt.

**Begriffe:** Preheader → Vorschautext, Audience → Empfängerliste, GPT → Claude. Keine technischen Feldnamen in Meldungen.

*Entscheid Martin:* Sanity-Newsletter-Weg streichen (Empfehlung) oder unter «Erweitert» behalten?

**Abnahme Etappe 2:** Ablauf vollständig mit fiktiven Daten auf Desktop und iPad: neu erstellen, abbrechen, neu laden, weiterarbeiten; Korrektur per Claude; Linkfehler wird erkannt; Testmail kommt an; Mailchimp-Entwurf existiert und ist nicht versendet.

---

## Etappe 3 – Content-Studio

**Einstieg:** «Was möchtest du erstellen?» mit den Optionen Text, Bild/Grafik und Video-Planung. Eine freie Beschreibung genügt. Claude fragt nur fehlende Angaben nach und berücksichtigt das Firmenprofil.

- Eigene Bilder und Bibliotheksmaterial per Upload oder Auswahl verwenden.
- Grafiken aus Vorlagen mit Firmenfarben, Logo und Text.
- Vorschau, Korrektur per Dialog, Download, «In Newsletter übernehmen», «Als Social-Beitrag verwenden».
- Keine Pflichtzuordnung zu Kampagne oder Projekt, keine manuelle Versionsverwaltung (Verlauf automatisch).
- **Video:** nur Planung (Idee, Drehbuch, Shotliste, passendes Studiojeker-Angebot). Keine Videoerstellung anzeigen.
- *Entscheid Martin:* KI-Bildgenerierung ja/nein und welcher Dienst (Kosten, neuer Zugang). Bis dahin nicht anzeigen.

**Abnahme Etappe 3:** Text, Grafik und Videoplan je einmal erstellt, korrigiert, heruntergeladen und in den Newsletter übernommen; Wiederaufnahme nach Neuladen funktioniert.

---

## Etappe 4 – Social Media

**Ablauf**
1. Beitrag neu erstellen oder Inhalt aus dem Content-Studio übernehmen.
2. Facebook, Instagram und LinkedIn einzeln oder gemeinsam wählen.
3. Claude erstellt passende Kanaltexte, das Bild wird pro Kanal im richtigen Format zugeschnitten.
4. Vorschau jedes Beitrags mit dem tatsächlichen Medium.
5. Einzeln oder gesammelt korrigieren und freigeben.
6. Ausführung:
   - **Stufe 4a (jetzt):** «Manuell veröffentlichen» – Text kopieren, Medium herunterladen, Zeitpunkt im Kalender, danach «Als veröffentlicht markieren». Klar gekennzeichnet.
   - **Stufe 4b (später, separate Freigabe):** automatische Veröffentlichung über autorisierte Schnittstellen (Meta-App mit App-Prüfung, LinkedIn-Freigabe oder bestehender Dienst wie Supermetrics). Vorher Machbarkeit, Kosten und Dauer melden.

Status, Fehler und nächste Aktion pro Beitrag sichtbar. Keine redundante Projektanlage zwischen Content-Studio und Social Media.

**Abnahme Etappe 4a:** Beitrag für alle drei Kanäle erstellt, Vorschau korrekt, freigegeben, Material heruntergeladen, Status «manuell veröffentlicht» gesetzt – ohne echte Veröffentlichung.

---

## Etappe 5 – Startseite und Firmenprofil (Entwurf nach Etappe 2 vorlegen)

- Startseite: «Was möchtest du heute erledigen?» mit Akquise, Newsletter, Inhalt erstellen und Social Media sowie «Weiterarbeiten an …» (zuletzt geöffnete Entwürfe).
- Firmenprofil zentral: Name, Adresse, Signatur, Logo, Farben, Tonalität, Angebote mit Preis und **Gültigkeitsdatum**. Vor Freigabe werden abgelaufene Preise gekennzeichnet.
- Startwerte Angebote (KMU-Videos, exkl. MWST): Unternehmerfilm CHF 1’590, Reel Duo CHF 590, Social Videos CHF 990 (2 Stunden vor Ort). Gültigkeit von Martin bestätigen lassen.
- Signatur und Adresse: SO-015 (Hauptstrasse 73 Zuchwil fest im Code) über das Firmenprofil lösen. Neue Adresse bei Martin erfragen.

---

## Abnahme und Berichterstattung

Pro Etappe ein kurzer Bericht mit:
- PR-Link, Commit, Merge-Zeitpunkt, Render-Deploy-Status
- Status pro Punkt: **Entwurf / getestet / veröffentlicht / produktiv bestätigt**
- geprüfte Nutzerabläufe, Testumgebung (Browser, Viewport, simuliert oder echtes Gerät), Link zum Ergebnis
- offene Entscheide für Martin (Optionen, Kosten, Empfehlung)
- Blocker: was, warum, wer kann ihn beheben

Keine Erfolgsmeldung ohne verifiziertes Resultat. Das iPad wird mit WebKit simuliert; der Bericht weist darauf hin. Am Schluss: ein Kurztest durch eine echte Person ohne Einführung (Ziel: Aufgabe in unter zwei Minuten gestartet), organisiert durch Martin.

## Offene Entscheide (Übersicht)

| Nr. | Entscheid | Empfehlung |
| --- | --- | --- |
| E1 | Testdatenbank dauerhaft (Kosten) oder Wegwerf | Wegwerf jetzt, dauerhaft wenn wöchentliche Browsertests es brauchen |
| E2 | SO-013 Datenbankzugriff einschränken | ja, nach Prüfung Backup-Workflow |
| E3 | Sanity-Newsletter-Weg | streichen |
| E4 | KI-Bildgenerierung und Dienst | vorerst nein |
| E5 | Social-Schnittstellen automatisch | erst nach Stufe 4a im Alltag |
| E6 | Inhouse oder Produkt für mehrere Firmen | Inhouse, aber Firmenprofil statt fester Werte |
| E7 | Neue Firmenadresse für Signatur | Angabe Martin |
