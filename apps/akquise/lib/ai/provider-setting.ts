import { z } from "zod";
import { db } from "../db";
import { audit } from "../workflow";
import { PolicyError } from "../policy";
import { providerOverride, setProviderOverride } from "./provider-override";
import { textProvider } from "./anthropic";

const ORG = "studiojeker";
const TTL = 60_000;
let loadedAt = 0;

/** Lädt die Einstellung höchstens einmal pro Minute aus der Datenbank. */
export async function ensureProviderSetting(force = false) {
  if (!force && Date.now() - loadedAt < TTL) return;
  const org = await db.studioOrganization.findUnique({
    where: { id: ORG },
    select: { aiTextProvider: true },
  });
  setProviderOverride(org?.aiTextProvider);
  loadedAt = Date.now();
}

export async function providerSettingState() {
  await ensureProviderSetting();
  return {
    choice: textProvider(),
    chosen: providerOverride() !== null,
    available: {
      anthropic: !!process.env.ANTHROPIC_API_KEY?.trim(),
      openai: !!process.env.OPENAI_API_KEY?.trim(),
    },
  };
}

export async function saveProviderSetting(actor: string, raw: unknown) {
  const { choice } = z
    .object({ choice: z.enum(["anthropic", "openai"]) })
    .strict()
    .parse(raw);
  const key = choice === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";
  if (!process.env[key]?.trim())
    throw new PolicyError(
      "Diese KI ist auf dem Server noch nicht eingerichtet. Bitte die Betreuung informieren.",
    );
  await db.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: { id: actor, active: true },
    });
    if (!user) throw new PolicyError("Keine Berechtigung.", 403);
    await tx.studioOrganization.update({
      where: { id: ORG },
      data: { aiTextProvider: choice },
    });
    await audit(tx, actor, "AI_TEXT_PROVIDER_SET", ORG, { choice });
  });
  setProviderOverride(choice);
  loadedAt = Date.now();
  return providerSettingState();
}
