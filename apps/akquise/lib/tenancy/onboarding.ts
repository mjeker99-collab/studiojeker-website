import type { UserRole } from "@prisma/client";
import { z } from "zod";
import { type AssistantResult, fillEmptyKnowledge } from "../customer-assistant/input";
import { assistCustomer } from "../customer-assistant/service";
import { PolicyError } from "../policy-error";
import { currentTenant } from "./context";
import { isAdmin } from "./roles";

/**
 * Website der eigenen Firma auswerten, nur mit ausdrücklicher Zustimmung.
 * Liefert Vorschläge für leere Felder. Gespeichert wird erst nach Durchsicht.
 */
export async function researchCompany(actor: { id: string; role: UserRole }, raw: unknown) {
  if (!isAdmin(actor.role)) throw new PolicyError("Das darf nur die Firmen-Administration.", 403);
  const input = z
    .object({ requestKey: z.string().uuid(), website: z.string().trim().min(4).max(2000), consent: z.literal(true) })
    .strict()
    .parse(raw);
  const { name, knowledge } = currentTenant()!;
  const result = (await assistCustomer(actor.id, {
    requestKey: input.requestKey,
    name,
    website: input.website,
    knowledge,
    mode: "RESEARCH",
  })) as AssistantResult;
  return {
    knowledge: fillEmptyKnowledge(knowledge, result.knowledge),
    questions: result.questions,
    sources: result.sources,
  };
}
