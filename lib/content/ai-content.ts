import type { SanityImageProjection, SanityMediaField } from "@/lib/sanity/media";
import { aiContentDefaults } from "@/studio/schemaTypes/aiContentDefaults";

type Defaults = typeof aiContentDefaults;
type Reference = { _key: string; title: string; media?: SanityMediaField };
export type AiContentPlacement = "homeTeaser" | "serviceTeaser";
type Teaser = Defaults["homeTeaser"] & { media?: SanityMediaField };

export type AiContentDocument = Partial<Omit<Defaults, "references" | AiContentPlacement>> & {
  _id: string;
  _type: string;
  heroMedia?: SanityMediaField;
  references?: Reference[];
  homeTeaser?: Partial<Teaser>;
  serviceTeaser?: Partial<Teaser>;
  seoImage?: SanityImageProjection;
};

export function getAiContent(document: AiContentDocument | null) {
  const page = { ...aiContentDefaults, ...document };
  const references: Reference[] = document ? document.references ?? [] : aiContentDefaults.references;
  const homeTeaser: Teaser = { ...aiContentDefaults.homeTeaser, ...document?.homeTeaser };
  const serviceTeaser: Teaser = { ...aiContentDefaults.serviceTeaser, ...document?.serviceTeaser };
  return {
    ...page,
    offers: page.offers.filter((offer) => offer.name?.trim() && Number.isFinite(offer.price)),
    // Clearing an optional field in Studio removes it from a published document.
    notes: document ? document.notes : aiContentDefaults.notes,
    references: references.filter(({ title }) => title?.trim()),
    homeTeaser,
    serviceTeaser,
  };
}
