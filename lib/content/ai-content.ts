import type { SanityImageProjection, SanityMediaField } from "@/lib/sanity/media";
import { aiContentDefaults, formatAiContentPrice } from "@/studio/schemaTypes/aiContentDefaults";

type Defaults = typeof aiContentDefaults;
type Reference = { _key: string; title: string; media?: SanityMediaField };
export type AiContentPlacement = "homeTeaser" | "serviceTeaser";
type Offer = Defaults["offers"][number] & { featured?: boolean };
type Teaser = Defaults["homeTeaser"] & { media?: SanityMediaField };

export type AiContentDocument = Partial<Omit<Defaults, "references" | "offers" | AiContentPlacement>> & {
  _id: string;
  _type: string;
  offers?: Offer[];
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
  const offers = (page.offers ?? []).filter((offer) => offer.name?.trim() && Number.isFinite(offer.price) && offer.price >= 0);
  const startingPrice = offers.length > 0
    ? `${page.startingPricePrefix} ${formatAiContentPrice(Math.min(...offers.map(({ price }) => price)))} ${page.priceUnit}`
    : undefined;
  return {
    ...page,
    offers,
    startingPrice,
    // Clearing an optional field in Studio removes it from a published document.
    notes: document ? document.notes : aiContentDefaults.notes,
    references: references.filter(({ title }) => title?.trim()),
    homeTeaser,
    serviceTeaser,
  };
}
