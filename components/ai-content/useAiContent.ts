"use client";

import { useEffect, useState } from "react";
import { getAiContent, type AiContentDocument } from "@/lib/content/ai-content";
import { aiContentId } from "@/studio/schemaTypes/aiContentDefaults";

export function useAiContent(initial: AiContentDocument | null) {
  const [document, setDocument] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/ai-content.php", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        const current = payload.document;
        if (payload.ok && !controller.signal.aborted &&
          (current === null || (current?._id === aiContentId && current._type === aiContentId))) {
          setDocument(current);
        }
      } catch {
        // Keep the exported page when the live endpoint is unavailable.
      }
    }
    void refresh();
    return () => controller.abort();
  }, [initial]);
  return getAiContent(document);
}
