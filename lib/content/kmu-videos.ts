import { formatKmuPrice, kmuVideosDefaults } from "@/studio/schemaTypes/kmuVideosDefaults";
import type { SanityImageProjection, SanityMediaField } from "@/lib/sanity/media";

type Offer = {
  _key: string;
  name: string;
  price: number;
  summary: string;
  details?: string[];
};

export type KmuVideosDocument = Partial<Omit<typeof kmuVideosDefaults, "offers">> & {
  _id: string;
  _type: string;
  offers?: Offer[];
  heroMedia?: SanityMediaField;
  reelPoster?: SanityImageProjection;
  seoDescription?: string;
};

export function getKmuVideoContent(document: KmuVideosDocument | null) {
  const page = { ...kmuVideosDefaults, ...document };
  const offers = (page.offers ?? []).filter((offer) =>
    offer && offer.name?.trim() && Number.isFinite(offer.price) && offer.summary?.trim(),
  );
  return {
    ...page,
    offers,
    // Clearing either optional field in Studio removes it from a published document.
    notes: document ? document.notes : kmuVideosDefaults.notes,
    reelUrl: document ? document.reelUrl : kmuVideosDefaults.reelUrl,
    seoDescription: document?.seoDescription?.trim() ||
      `Videos für KMU: ${offers.map(({ name, price }) => `${name} für ${formatKmuPrice(price)}`).join(", ")}. Alle Preise ${page.priceNote.replace(/\.$/, "")}.`,
  };
}
