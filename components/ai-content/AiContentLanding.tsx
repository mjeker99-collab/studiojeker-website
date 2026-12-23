"use client";

import { useState } from "react";

import { ContactForm } from "@/components/contact/ContactForm";
import kmuStyles from "@/components/kmu-videos/KmuVideos.module.css";
import { Container } from "@/components/layout/Container";
import { ServiceHero } from "@/components/services/ServiceHero";
import { Button } from "@/components/ui/Button";
import type { AiContentDocument } from "@/lib/content/ai-content";
import { getContactPageContent } from "@/lib/content/contact";
import { resolveSanityMedia } from "@/lib/sanity/media";
import { sanitizeHref } from "@/lib/security/safe-href";
import { formatAiContentPrice } from "@/studio/schemaTypes/aiContentDefaults";
import type { HomepageMedia } from "@/types/homepage";
import { AiContentReference } from "./AiContentReference";
import { useAiContent } from "./useAiContent";
import styles from "./AiContent.module.css";

const contact = getContactPageContent("de");
const sectionClass = `${kmuStyles.section} ${styles.section}`;

type Props = {
  initial: AiContentDocument | null;
  heroImage: HomepageMedia;
};

export function AiContentLanding({ initial, heroImage }: Props) {
  const page = useAiContent(initial);
  const [selectedOffer, setSelectedOffer] = useState<string>();
  const selectedPackage = page.offers.find(({ _key }) => _key === selectedOffer)?.name;
  const hero = resolveSanityMedia(page.heroMedia, heroImage);
  return (
    <>
      <ServiceHero titleId="ai-content-hero" startingPrice={page.startingPrice} content={{
        label: page.heroLabel,
        // One sentence per line, so "KI-powered" is not split at its hyphen.
        headline: page.heroTitle.replace(/\.$/, "").replace(/\. /g, ".\n"),
        headlineAccent: page.heroTitle.endsWith(".") ? "." : "",
        subheadline: page.heroSubtitle,
        body: page.heroText.split(/\n\s*\n/),
        primaryCta: { label: page.heroButton, href: sanitizeHref(page.heroLink) || "#pakete" },
        media: hero.media,
        videoId: hero.videoId,
        mobilePoster: hero.mobileMedia,
      }} />
      {page.references.length > 0 && (
        <section className={sectionClass} aria-labelledby="ai-content-arbeitsproben">
          <Container>
            <h2 id="ai-content-arbeitsproben" className={kmuStyles.heading}>{page.referencesTitle}</h2>
            <ul className={`${styles.references} ${styles.items}`}>
              {page.references.map(({ _key, title, media }) => (
                <li key={_key}><AiContentReference id={_key} title={title} media={media} /></li>
              ))}
            </ul>
          </Container>
        </section>
      )}
      <section id="pakete" className={`${sectionClass} ${styles.anchor}`} aria-labelledby="ai-content-pakete">
        <Container>
          <h2 id="ai-content-pakete" className={kmuStyles.heading}>{page.offersTitle}</h2>
          <div className={`${kmuStyles.packages} ${styles.offerGrid}`}>
            {page.offers.map(({ _key, name, price, details, featured }) => (
              <article key={_key} className={`${kmuStyles.package} ${styles.offer}${(featured ?? _key === "plus") ? ` ${styles.featured}` : ""}`}>
                <h3>{name}</h3>
                <p className={`${kmuStyles.price} ${styles.offerPrice}`}>
                  <strong>{formatAiContentPrice(price)}</strong> {page.priceUnit}
                </p>
                <ul>
                  {details?.map((detail, index) => <li key={index}>{detail}</li>)}
                </ul>
                <Button href={sanitizeHref(page.offersLink) || "#anfrage"} variant={(featured ?? _key === "plus") ? "primary" : "ghost"} fullWidthMobile aria-label={`${page.offersButton}: ${name}`} onClick={() => setSelectedOffer(_key)}>
                  {page.offersButton}
                </Button>
              </article>
            ))}
          </div>
          {page.notes?.split(/\n\s*\n/).filter(Boolean).map((note, index) => (
            <p key={index} className={kmuStyles.note}>{note}</p>
          ))}
        </Container>
      </section>
      <section className={sectionClass} aria-labelledby="ai-content-ablauf">
        <Container>
          <h2 id="ai-content-ablauf" className={kmuStyles.heading}>{page.stepsTitle}</h2>
          <ol className={`${kmuStyles.packages} ${styles.items}`}>
            {page.steps.map(({ _key, title, text }, index) => (
              <li key={_key} className={styles.item}>
                <span className={styles.number} aria-hidden="true">{index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>
      <section className={sectionClass} aria-labelledby="ai-content-vorteile">
        <Container>
          <h2 id="ai-content-vorteile" className={kmuStyles.heading}>{page.benefitsTitle}</h2>
          <ul className={`${kmuStyles.packages} ${styles.items}`}>
            {page.benefits.map(({ _key, title, text }) => (
              <li key={_key} className={`${kmuStyles.package} ${styles.item}`}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>
      <section className={sectionClass} aria-labelledby="ai-content-anfrage">
        <Container>
          <div id="anfrage" className={kmuStyles.form}>
            <h2 id="ai-content-anfrage" className={kmuStyles.heading}>{page.contactTitle}</h2>
            <p>{page.contactText}</p>
            {selectedPackage && <p className={styles.selectedPackage} role="status">Gewähltes Paket: <strong>{selectedPackage}</strong></p>}
            <ContactForm locale="de" inquiryTopic={selectedPackage} returnPath="/ai-content/" privacyHref={contact.privacyHref} labels={{
              ...contact.form, id: "ai-content-formular", message: page.contactMessage, submit: page.contactSubmit,
            }} />
          </div>
        </Container>
      </section>
    </>
  );
}
