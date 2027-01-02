// KI-Anbieter für Texte aus den Einstellungen (Datenbank), im Speicher gehalten,
// damit die synchrone Anbieterwahl ohne Datenbankzugriff auskommt.
export type TextProviderChoice = "anthropic" | "openai";
let override: TextProviderChoice | null = null;
export const providerOverride = () => override;
export function setProviderOverride(value: string | null | undefined) {
  override = value === "anthropic" || value === "openai" ? value : null;
}
