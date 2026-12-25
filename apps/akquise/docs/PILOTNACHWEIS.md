# Pilotnachweis: echte KI und echter Versand in einer isolierten Umgebung

Stand: 25. Dezember 2026. Vorbereitet und mit Ersatz-Gegenstellen geprobt. **Der echte Nachweis steht aus.**

## Was die Betriebsart macht

`STUDIOONE_PILOT=true` startet dieselbe Anwendung wie die Testversion, mit leerer eigener Datenbank. Unterschiede:

- KI-Anbieter und Mailserver sind echt.
- Die Anmeldung ohne Passwort und die erfundenen Firmen gibt es hier nicht.
- Konten und Mails sind nur für die Adressen in `PILOT_RECIPIENTS` möglich. `test+anna@firma.ch` gehört zum Postfach `test@firma.ch`. Die Sperre sitzt direkt vor dem Mailserver.
- Der Start wird verweigert, solange eine Angabe fehlt oder Zugangsdaten der Produktion gesetzt sind. Die Startseite nennt nur die Namen der offenen Punkte.
- Ein Neustart löscht alle Daten.

## Kostensperren, unabhängig voneinander

1. Guthaben je Firma und Aktion
2. Höchste KI-Kosten je Firma und Monat
3. `AI_MONTHLY_CAP_USD`: Gesamtlimit aller Firmen auf dem Server. Vor jedem Aufruf wird eine vorsichtige Obergrenze in der Datenbank reserviert und danach durch die tatsächlichen Kosten ersetzt. Ohne Limit geht keine Anfrage hinaus.
4. Ausgabenlimit beim Anbieter. Claude: Limit je Workspace, danach lehnt der Anbieter ab. OpenAI: «Hard spend limit» wählen; ein «Spend alert» warnt nur. OpenAI weist darauf hin, dass auch das harte Limit leicht überschritten werden kann.

Punkt 3 ist eine Schätzung vor dem Aufruf. Eine einzelne Anfrage kann etwas teurer werden als reserviert; die nächste wird dann gesperrt.

## Einrichtung

Zugangsdaten gehören ausschliesslich in die Umgebungsvariablen des Render-Dienstes. Nie in Chat, Code oder Pull Request.

| Name | Inhalt |
| --- | --- |
| `STUDIOONE_PILOT` | `true` |
| `ANTHROPIC_API_KEY` | Eigener Schlüssel, eigener Workspace |
| `AI_MONTHLY_CAP_USD` | Vorschlag `10`, höchstens 50 |
| `PILOT_RECIPIENTS` | Eigene Testpostfächer |
| `ACCOUNT_SMTP_HOST`, `ACCOUNT_SMTP_PORT`, `ACCOUNT_SMTP_USER`, `ACCOUNT_SMTP_PASSWORD`, `ACCOUNT_MAIL_FROM` | Zugang zum Testpostfach. Nicht @studiojeker.ch |
| `OPENAI_API_KEY` | Freiwillig, für den Bildtest |

Kostenlose Render-Dienste sperren die Mail-Ports 465 und 587. Für den Nachweis braucht der Dienst vorübergehend einen bezahlten Tarif.

## Generalprobe

`tests/tenancy/pilot/rehearsal.test.ts` spielt den ganzen Ablauf über die echte Schnittstelle durch, in genau dieser Betriebsart. Ersetzt sind nur die Gegenstellen: ein Mailserver mit echtem SMTP über TLS und eine nachgebildete KI-Antwort. Läuft im CI-Job `tenancy`.

Geprüft: Registrierung, Bestätigung, Einladung, Anmeldung, Passwort-Link, Zwei-Faktor, KI-Entwurf, Übernahme, Freigabe, Versand, Versandstatus, Guthaben, kein Doppelversand, keine Mail an fremde Adressen, Gesamtlimit.
