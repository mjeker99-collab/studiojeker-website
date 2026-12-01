import { KmuVideosLanding } from "@/components/kmu-videos/KmuVideosLanding";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { getKmuVideoContent } from "@/lib/content/kmu-videos";
import { getServicePageContent } from "@/lib/content/services";
import { fetchKmuVideos } from "@/lib/sanity/kmu-videos";
import { resolveSanityMedia } from "@/lib/sanity/media";
import { buildPageMetadata } from "@/lib/seo/metadata";

const business = getServicePageContent("business-communication", "de");

export async function generateMetadata() {
  const content = getKmuVideoContent(await fetchKmuVideos());
  return buildPageMetadata({
    locale: "de",
    pathname: "/kmu-videos/",
    title: content.seoTitle,
    description: content.seoDescription,
    ogImagePath: resolveSanityMedia(content.heroMedia, business.hero.media).media.src,
    omitEnglishAlternate: true,
  });
}

export default async function KmuVideosPage() {
  const document = await fetchKmuVideos();
  return (
    <SiteChrome locale="de">
      <KmuVideosLanding initial={document} heroImage={business.hero.media} reelImage={business.showreel.media} />
    </SiteChrome>
  );
}
