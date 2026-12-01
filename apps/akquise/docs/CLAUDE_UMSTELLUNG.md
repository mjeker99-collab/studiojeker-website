# Umstellung der StudioONE-KI von GPT auf Claude

**Stand:** 01.12.2026

## Was umgestellt wird

Alle Text-KI-Funktionen laufen über Claude (Anthropic Messages API), sobald
`AI_TEXT_PROVIDER=anthropic` gesetzt ist:

| Bereich | Datei |
| --- | --- |
| Content-Studio-Chat, Beiträge, Newsletter-Änderungen, Konzepte | `lib/studio/provider.ts` |
| Mail-Assistent (Recherche mit Websuche, Mailentwürfe) | `lib/mail-assistant/provider.ts` |
| Kunden-Assistent (Recherche mit Websuche) | `lib/customer-assistant/provider.ts` |
| Website-Assistent | `lib/websites/provider.ts` |
| Website-Textvorschläge | `lib/site-cms/suggest.ts` |
| Lead-Recherche (Websuche) | `lib/lead-research/providers.ts` |

Technik: `lib/ai/anthropic.ts` übersetzt die bestehenden Anfragen in Claude-Anfragen
und Claudes Antworten zurück. Strukturierte Antworten nutzen `output_config.format`
(JSON-Schema); bei Websuche steht das Schema im Systemtext und das JSON wird aus der
Antwort gelesen. Quellen der Websuche werden wie bisher geprüft.

**Bilder bleiben bei OpenAI**, weil Claude keine Bilder erzeugt. Ohne `OPENAI_API_KEY`
sind Bildaufträge gesperrt, Texte funktionieren trotzdem.

Die Oberfläche nennt den Assistenten «Claude». Der eingehende ChatGPT-Connector
(`/api/integrations/gpt/*`, «KI-Integrationen → ChatGPT») ist davon unabhängig und bleibt.

## Aktivierung in Render (Service `studiojeker-akquise`)

1. `ANTHROPIC_API_KEY` als Secret setzen (Schlüssel aus der Claude Console).
2. `AI_TEXT_PROVIDER=anthropic` setzen.
3. Optional `ANTHROPIC_TEXT_MODEL` (Standard `claude-sonnet-5-5`).
4. `CONTENT_AI_ENABLED=true` bleibt wie bisher.
5. Nach dem Deploy: `/api/health/ready`, Content-Chat, Mail-Assistent und Kunden-Recherche je einmal mit Testdaten prüfen.

**Zurück zu GPT:** `AI_TEXT_PROVIDER` leeren oder auf `openai` setzen. Kein Code-Rollback nötig.

## Kosten

Claude Sonnet 5.5 kostet laut Anthropic USD 2 pro Million Eingabe- und USD 10 pro Million
Ausgabetokens; die Websuche wird zusätzlich pro Suche verrechnet. Das bisherige
Standardmodell gpt-4.1-mini war deutlich günstiger. Die bestehenden Tages- und
Budgetgrenzen (`CONTENT_DAILY_BUDGET_USD`, Reservierungen) gelten unverändert; die
Reservierungen sollten nach der ersten Woche anhand der tatsächlichen Kosten geprüft werden.
