import { cache } from "react";
import type { AiContentDocument } from "@/lib/content/ai-content";
import { getSanityClient } from "@/lib/sanity/client";
import { aiContentId } from "@/studio/schemaTypes/aiContentDefaults";

export const fetchAiContent = cache(async (): Promise<AiContentDocument | null> => {
  try {
    return await getSanityClient().fetch<AiContentDocument | null>(
      "*[_id == $id && _type == $id][0]",
      { id: aiContentId },
    );
  } catch {
    console.warn("[sanity] AI Content nicht erreichbar. Der Export verwendet die hinterlegten Inhalte.");
    return null;
  }
});
