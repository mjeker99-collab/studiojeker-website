import { designPreview } from "../ai/simulation";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ANTHROPIC_DEFAULT_TEXT_MODEL, textProvider } from "../ai/anthropic";
// gpt-image-1.5 wurde von OpenAI am 1. Dezember 2026 abgeschaltet. Sunburst ist laut
// Anbieter für genaue Bildbearbeitung gedacht und kostet gleich viel wie Flare.
export const DEFAULT_IMAGE_MODEL = "gpt-image-2.6-sunburst";
export const logoBytes = () =>
  readFileSync(resolve(process.cwd(), "brand/studiojeker-original.svg"));
export const logoHash = () =>
  createHash("sha256").update(logoBytes()).digest("hex");
function number(name: string, fallback: number, max: number) {
  const raw = process.env[name];
  const n = raw ? Number(raw) : fallback;
  if (!Number.isFinite(n) || n <= 0 || n > max)
    throw new Error(`Ungültige Konfiguration: ${name}`);
  return n;
}
export function studioConfig() {
  // OPENAI_API_KEY bleibt für Bilder nötig; Texte laufen je nach AI_TEXT_PROVIDER über Claude.
  const key = process.env.OPENAI_API_KEY || "";
  const provider = textProvider();
  const anthropicKey = process.env.ANTHROPIC_API_KEY || "";
  const textKey = provider === "anthropic" ? anthropicKey : key;
  const simulated = designPreview();
  const enabled = process.env.CONTENT_AI_ENABLED === "true";
  const s3 = !!(
    process.env.STUDIO_S3_ENDPOINT &&
    process.env.STUDIO_S3_BUCKET &&
    process.env.STUDIO_S3_ACCESS_KEY_ID &&
    process.env.STUDIO_S3_SECRET_ACCESS_KEY
  );
  return {
    key,
    anthropicKey,
    textProvider: provider,
    enabled,
    textModel: simulated
      ? "simuliert"
      : provider === "anthropic"
        ? process.env.ANTHROPIC_TEXT_MODEL || ANTHROPIC_DEFAULT_TEXT_MODEL
        : process.env.CONTENT_TEXT_MODEL || "gpt-4.1-mini",
    imageModel: process.env.CONTENT_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
    dailyRequests: number("CONTENT_DAILY_REQUEST_LIMIT", 20, 1000),
    dailyBudget: number("CONTENT_DAILY_BUDGET_USD", 5, 1000),
    textReserve: number("CONTENT_TEXT_RESERVE_USD", 0.1, 100),
    imageReserve: number("CONTENT_IMAGE_RESERVE_USD", 0.25, 100),
    storage: s3
      ? "S3"
      : (simulated || process.env.NODE_ENV !== "production") &&
          process.env.STUDIO_LOCAL_ASSETS === "true"
        ? "LOCAL"
        : "DISCONNECTED",
    connected: enabled && (simulated || !!textKey),
    imageConnected: enabled && (simulated || !!key),
  };
}
export function publicConfig() {
  const c = studioConfig();
  return {
    connected: c.connected,
    imageConnected: c.imageConnected,
    textProvider: c.textProvider,
    storage: c.storage,
    missingStorage: [
      "STUDIO_S3_ENDPOINT",
      "STUDIO_S3_BUCKET",
      "STUDIO_S3_ACCESS_KEY_ID",
      "STUDIO_S3_SECRET_ACCESS_KEY",
    ].filter((k) => !process.env[k]),
    textModel: c.textModel,
    imageModel: c.imageModel,
    dailyRequests: c.dailyRequests,
    dailyBudget: c.dailyBudget,
    textReserve: c.textReserve,
    imageReserve: c.imageReserve,
    logoSha256: logoHash(),
    costNote:
      c.textProvider === "anthropic"
        ? "Budgetreservierung, kein garantierter API-Preis. Text über Claude: Standardmodell Claude Sonnet 5.5 ca. USD 2/M Eingabe- und 10/M Ausgabetokens; Websuche zusätzlich pro Suche. Bild weiterhin über OpenAI (GPT Image 2.6): USD 30/M Ausgabetokens, 1024×1024 medium geschätzt USD 0.045; Bearbeitung mit Vorlage geschätzt USD 0.10 bis 0.13. Andere Modelle separat prüfen."
        : "Budgetreservierung, kein garantierter API-Preis. Bild (GPT Image 2.6): USD 30/M Ausgabetokens, 1024×1024 medium geschätzt USD 0.045; Bearbeitung mit Vorlage geschätzt USD 0.10 bis 0.13. Text: ca. USD 0.40/M Eingabe- und 1.60/M Ausgabetokens beim Standardmodell. Andere Modelle separat prüfen.",
  };
}
