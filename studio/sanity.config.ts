import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { visionTool } from "@sanity/vision";
import { schemaTypes } from "./schemaTypes";
import { singletonTypes, structure } from "./structure";

/** Singletons whose initial values prefill the first draft. */
const prefilledSingletons = new Set(["kmuVideos", "aiContent"]);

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
    newDocumentOptions: (options) => options.filter(({ templateId }) => !prefilledSingletons.has(templateId)),
    actions: (actions, { schemaType }) => prefilledSingletons.has(schemaType)
      ? actions.filter(({ action }) => action !== "duplicate")
      : actions,
  },
  schema: {
    types: schemaTypes,
    // Keep these singleton templates available to prefill their first drafts.
    templates: (templates) =>
      templates.filter(({ schemaType }) => prefilledSingletons.has(schemaType) || !singletonTypes.has(schemaType)),
  },
});
