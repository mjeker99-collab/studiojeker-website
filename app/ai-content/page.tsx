import { AiContentLanding } from "@/components/ai-content/AiContentLanding";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { getAiContent } from "@/lib/content/ai-content";
import { getResolvedAiPageContent } from "@/lib/content/ai-sanity";
import { fetchAiContent } from "@/lib/sanity/ai-content";
import { resolveSanityImage, resolveSanityMedia } from "@/lib/sanity/media";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata() {
  const [document, aiPage] = await Promise.all([fetchAiContent(), getResolvedAiPageContent("de")]);
  const content = getAiContent(document);
  const hero = resolveSanityMedia(content.heroMedia, aiPage.hero.media).media;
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
  const [document, aiPage] = await Promise.all([fetchAiContent(), getResolvedAiPageContent("de")]);
  return (
    <SiteChrome locale="de">
      <AiContentLanding initial={document} heroImage={aiPage.hero.media} />
    </SiteChrome>
  );
}
