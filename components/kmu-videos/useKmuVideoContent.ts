"use client";

import { useEffect, useState } from "react";
import { getKmuVideoContent, type KmuVideosDocument } from "@/lib/content/kmu-videos";
import { kmuVideosId } from "@/studio/schemaTypes/kmuVideosDefaults";

export function useKmuVideoContent(initial: KmuVideosDocument | null) {
  const [document, setDocument] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/kmu-videos.php", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        const current = payload.document;
        if (payload.ok && !controller.signal.aborted &&
          (current === null || (current?._id === kmuVideosId && current._type === kmuVideosId))) {
          setDocument(current);
        }
      } catch {
        // Keep the exported page when the live endpoint is unavailable.
      }
    }
    void refresh();
    return () => controller.abort();
  }, [initial]);
  return getKmuVideoContent(document);
}
