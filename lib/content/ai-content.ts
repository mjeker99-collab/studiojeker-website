import type { SanityImageProjection, SanityMediaField } from "@/lib/sanity/media";
import type { HomepageMedia } from "@/types/homepage";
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

/** Local, campaign-specific examples for the default Sanity reference keys. */
const referenceImages = new Map<string, { src: string; alt: string }>([
  ["video", { src: "/images/ai-content/gastronomie.webp", alt: "KI-Kampagnenmotiv: Gourmet-Burger mit schwebenden Zutaten" }],
  ["bild", { src: "/images/ai-content/industrie.webp", alt: "KI-Kampagnenmotiv: Roboterschweissen eines präzisionsgefertigten Metallbauteils" }],
  ["beitrag", { src: "/images/ai-content/immobilien.webp", alt: "KI-Kampagnenmotiv: moderne Schweizer Villa mit Bergpanorama in der blauen Stunde" }],
]);

export function getAiContentReferenceFallback(id: string, title: string): HomepageMedia {
  const image = referenceImages.get(id);
  return { src: image?.src ?? "", alt: image?.alt ?? title, width: 900, height: 1600 };
}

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
