import { cache } from "react";
import type { KmuVideosDocument } from "@/lib/content/kmu-videos";
import { getSanityClient } from "@/lib/sanity/client";
import { kmuVideosId } from "@/studio/schemaTypes/kmuVideosDefaults";

export const fetchKmuVideos = cache(async (): Promise<KmuVideosDocument | null> => {
  try {
    return await getSanityClient().fetch<KmuVideosDocument | null>(
      "*[_id == $id && _type == $id][0]",
      { id: kmuVideosId },
    );
  } catch {
    console.warn("[sanity] KMU-Videos nicht erreichbar. Der Export verwendet die hinterlegten Inhalte.");
    return null;
  }
});
