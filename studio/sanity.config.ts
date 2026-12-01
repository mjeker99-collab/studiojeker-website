import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { visionTool } from "@sanity/vision";
import { schemaTypes } from "./schemaTypes";
import { singletonTypes, structure } from "./structure";

/**
 * Studiojeker Sanity Studio (standalone).
 * Editors manage content only — design stays in Next.js.
 */
export default defineConfig({
  name: "studiojeker",
  title: "Studiojeker",
  projectId: "tgx6e6jg",
  dataset: "production",
  plugins: [
    structureTool({ structure }),
    visionTool(),
  ],
  document: {
    newDocumentOptions: (options) => options.filter(({ templateId }) => templateId !== "kmuVideos"),
    actions: (actions, { schemaType }) => schemaType === "kmuVideos"
      ? actions.filter(({ action }) => action !== "duplicate")
      : actions,
  },
  schema: {
    types: schemaTypes,
    // Keep the KMU singleton template available to prefill its first draft.
    templates: (templates) =>
      templates.filter(({ schemaType }) => schemaType === "kmuVideos" || !singletonTypes.has(schemaType)),
  },
});
