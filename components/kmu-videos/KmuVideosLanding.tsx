"use client";

import { ContactForm } from "@/components/contact/ContactForm";
import { ShowreelSection } from "@/components/home/ShowreelSection";
import { Container } from "@/components/layout/Container";
import { ServiceHero } from "@/components/services/ServiceHero";
import { getContactPageContent } from "@/lib/content/contact";
import { formatKmuPrice } from "@/studio/schemaTypes/kmuVideosDefaults";
import type { KmuVideosDocument } from "@/lib/content/kmu-videos";
import { resolveSanityImage, resolveSanityMedia } from "@/lib/sanity/media";
import { extractVimeoId } from "@/lib/sanity/vimeo";
import { sanitizeHref } from "@/lib/security/safe-href";
import type { HomepageMedia } from "@/types/homepage";
import { useKmuVideoContent } from "./useKmuVideoContent";
import styles from "./KmuVideos.module.css";

const contact = getContactPageContent("de");

type Props = {
  initial: KmuVideosDocument | null;
  heroImage: HomepageMedia;
  reelImage: HomepageMedia;
};

export function KmuVideosLanding({ initial, heroImage, reelImage }: Props) {
  const page = useKmuVideoContent(initial);
  const hero = resolveSanityMedia(page.heroMedia, heroImage);
  return (
    <>
      <ServiceHero titleId="kmu-videos-hero" content={{
        label: page.heroLabel,
        headline: page.heroTitle.replace(/\.$/, ""),
        headlineAccent: page.heroTitle.endsWith(".") ? "." : "",
        subheadline: page.heroSubtitle,
        body: page.heroText.split(/\n\s*\n/),
        primaryCta: { label: page.heroButton, href: sanitizeHref(page.heroLink) || "#filmidee" },
        media: hero.media,
        videoId: hero.videoId,
        mobilePoster: hero.mobileMedia,
      }} />
      <section className={styles.section} aria-labelledby="kmu-videos-pakete">
        <Container>
          <h2 id="kmu-videos-pakete" className={styles.heading}>{page.offersTitle}</h2>
          <div className={styles.packages}>
            {page.offers.map(({ _key, name, price, summary, details }) => (
              <article key={_key} className={styles.package}>
                <h3>{name}</h3>
                <p className={styles.price}><strong>{formatKmuPrice(price)}</strong> {page.priceNote}</p>
                <p>{summary}</p>
                {details && details.length > 0 && (
                  <ul>
                    {details.map((detail, index) => <li key={index}>{detail}</li>)}
                  </ul>
                )}
              </article>
            ))}
          </div>
          {page.notes?.split(/\n\s*\n/).filter(Boolean).map((note, index) => (
            <p key={index} className={styles.note}>{note}</p>
          ))}
        </Container>
      </section>
      <ShowreelSection content={{
        label: page.reelLabel,
        headline: page.reelTitle.replace(/\.$/, ""),
        body: page.reelText,
        cta: { label: page.reelButton, href: sanitizeHref(page.reelLink) || "/work/" },
        media: resolveSanityImage(page.reelPoster, reelImage),
        videoId: extractVimeoId(page.reelUrl),
      }} />
      <section className={styles.section} aria-labelledby="kmu-videos-anfrage">
        <Container>
          <div id="filmidee" className={styles.form}>
            <h2 id="kmu-videos-anfrage" className={styles.heading}>{page.contactTitle}</h2>
            <p>{page.contactText}</p>
            <ContactForm locale="de" returnPath="/kmu-videos/" privacyHref={contact.privacyHref} labels={{
              ...contact.form, id: "kmu-video-anfrage", message: page.contactMessage, submit: page.contactSubmit,
            }} />
          </div>
        </Container>
      </section>
    </>
  );
}
