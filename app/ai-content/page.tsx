import { AiContentLanding } from "@/components/ai-content/AiContentLanding";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { getAiContent } from "@/lib/content/ai-content";
import { fetchAiContent } from "@/lib/sanity/ai-content";
import { resolveSanityImage, resolveSanityMedia } from "@/lib/sanity/media";
import { buildPageMetadata } from "@/lib/seo/metadata";
import type { HomepageMedia } from "@/types/homepage";

// Dedicated fallback for AI Content; a published Sanity hero always takes precedence.
const aiContentHero: HomepageMedia = {
  src: "/images/ai-content/hero.webp",
  alt: "Kreative Contentproduktion mit Smartphone und drei KI-Kampagnenmotiven für Gastronomie, Industrie und Architektur",
  width: 1440,
  height: 1080,
};

export async function generateMetadata() {
  const document = await fetchAiContent();
  const content = getAiContent(document);
  const hero = resolveSanityMedia(content.heroMedia, aiContentHero).media;
  return buildPageMetadata({
    locale: "de",
    pathname: "/ai-content/",
    title: content.seoTitle,
    description: content.seoDescription,
    ogImagePath: resolveSanityImage(document?.seoImage, hero, 1200).src,
    omitEnglishAlternate: true,
  });
}

export default async function AiContentPage() {
  const document = await fetchAiContent();
  return (
    <SiteChrome locale="de">
      <AiContentLanding initial={document} heroImage={aiContentHero} />
    </SiteChrome>
  );
}
