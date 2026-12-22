import type { Metadata } from "next";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { KmuVideoOfferList } from "@/components/kmu-videos/KmuVideoOfferList";
import { AiContentTeaser } from "@/components/ai-content/AiContentTeaser";
import { fetchAiContent } from "@/lib/sanity/ai-content";
import { fetchKmuVideos } from "@/lib/sanity/kmu-videos";
import { KmuVideosTeaser } from "@/components/kmu-videos/KmuVideosTeaser";
import { HomePage } from "@/components/home/HomePage";
import { getResolvedHomepageContent } from "@/lib/content/homepage-sanity";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const content = await getResolvedHomepageContent("de");

  return buildPageMetadata({
    locale: "de",
    pathname: "/",
    title: content.seo.title,
    description: content.seo.description,
    ogImagePath: content.seo.ogImagePath,
  });
}

export default async function GermanHomePage() {
  const [content, kmuVideos, aiContent] = await Promise.all([
    getResolvedHomepageContent("de"), fetchKmuVideos(), fetchAiContent(),
  ]);

  return (
    <SiteChrome locale="de">
      <HomePage locale="de" content={content} />
      <KmuVideosTeaser><KmuVideoOfferList initial={kmuVideos} /></KmuVideosTeaser>
      <AiContentTeaser initial={aiContent} placement="homeTeaser" />
    </SiteChrome>
  );
}
