"use client";

import Image from "next/image";
import { HeroMediaFrame } from "@/components/home/HeroMediaFrame";
import { HeroVimeoLoop } from "@/components/home/HeroVimeoLoop";
import heroStyles from "@/components/home/HeroSection.module.css";
import kmuStyles from "@/components/kmu-videos/KmuVideos.module.css";
import { Container } from "@/components/layout/Container";
import { Button } from "@/components/ui/Button";
import { SectionLabel } from "@/components/ui/SectionLabel";
import type { AiContentDocument, AiContentPlacement } from "@/lib/content/ai-content";
import { mediaPath } from "@/lib/media/paths";
import { resolveSanityMedia } from "@/lib/sanity/media";
import { sanitizeHref } from "@/lib/security/safe-href";
import { useAiContent } from "./useAiContent";
import styles from "./AiContent.module.css";

type Props = { initial: AiContentDocument | null; placement: AiContentPlacement };

export function AiContentTeaser({ initial, placement }: Props) {
  const page = useAiContent(initial);
  const teaser = page[placement];
  if (!teaser.enabled) return null;

  const { media, videoId } = resolveSanityMedia(teaser.media, {
    src: "", alt: teaser.title, width: 1600, height: 1200,
  });
  const image = media.src ? { ...media, src: mediaPath(media.src) } : undefined;
  const hasMedia = Boolean(image || videoId);

  return (
    <section className={styles.teaser} data-header-theme="light" aria-labelledby="ai-content-teaser">
      <Container>
        <div className={[styles.teaserGrid, hasMedia ? styles.teaserWithMedia : ""].join(" ")}>
          <div className={styles.teaserCopy}>
            <SectionLabel>{teaser.label}</SectionLabel>
            <h2 id="ai-content-teaser" className={kmuStyles.heading}>{teaser.title}</h2>
            <p className={styles.subtitle}>{teaser.subtitle}</p>
            {teaser.text.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {page.startingPrice && <p className={styles.startingPrice}>{page.startingPrice}</p>}
            <Button href={sanitizeHref(teaser.link) || "/ai-content/"} variant="outline">
              {teaser.button}
            </Button>
          </div>
          {hasMedia && (
            <HeroMediaFrame>
              {videoId ? (
                <HeroVimeoLoop videoId={videoId} title={media.alt} poster={image} />
              ) : image && (
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className={heroStyles.image}
                />
              )}
            </HeroMediaFrame>
          )}
        </div>
      </Container>
    </section>
  );
}
