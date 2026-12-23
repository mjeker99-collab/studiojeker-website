import Image from "next/image";
import type { ServicePageContent } from "@/types/service-page";
import { mediaPath } from "@/lib/media/paths";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { HeroMediaFrame } from "@/components/home/HeroMediaFrame";
import { HeroVimeoLoop } from "@/components/home/HeroVimeoLoop";
import heroStyles from "@/components/home/HeroSection.module.css";
import styles from "./ServiceHero.module.css";

type ServiceHeroProps = {
  content: ServicePageContent["hero"];
  titleId: string;
  startingPrice?: string;
};

/**
 * Service hero — same cyan+photo grid coupling as the homepage HeroSection
 * (approved media chrome). Supports Sanity image or muted Vimeo loop.
 */
export function ServiceHero({ content, titleId, startingPrice }: ServiceHeroProps) {
  return (
    <section
      className={styles.section}
      data-header-theme="light"
      aria-labelledby={titleId}
    >
      <div className={styles.grid}>
        <Reveal className={styles.copy}>
          <SectionLabel>{content.label}</SectionLabel>
          <h1 id={titleId} className={styles.headline}>
            {content.headline}
            {content.headlineAccent ? (
              <span className={styles.accent}>{content.headlineAccent}</span>
            ) : null}
          </h1>
          <p className={styles.subheadline}>{content.subheadline}</p>
          <div className={styles.body}>
            {content.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          {startingPrice && <p className={styles.startingPrice}>{startingPrice}</p>}
          <div className={styles.actions}>
            <Button href={content.primaryCta.href} variant="outline" fullWidthMobile>
              {content.primaryCta.label}
            </Button>
          </div>
        </Reveal>

        <Reveal className={[heroStyles.mediaWrap, styles.mediaWrap].join(" ")} immediate>
          <HeroMediaFrame>
            {content.videoId ? (
              <HeroVimeoLoop
                videoId={content.videoId}
                title={content.media.alt}
                poster={{
                  src: mediaPath(content.media.src),
                  alt: content.media.alt,
                  width: content.media.width,
                  height: content.media.height,
                }}
                mobilePoster={
                  content.mobilePoster?.src
                    ? {
                        src: mediaPath(content.mobilePoster.src),
                        alt: content.mobilePoster.alt || content.media.alt,
                        width: content.mobilePoster.width,
                        height: content.mobilePoster.height,
                      }
                    : undefined
                }
              />
            ) : content.media.src ? (
              <Image
                src={mediaPath(content.media.src)}
                alt={content.media.alt}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 64vw"
                className={heroStyles.image}
              />
            ) : null}
          </HeroMediaFrame>
        </Reveal>
      </div>
    </section>
  );
}
