import { formatKmuPrice } from "./kmuVideosDefaults";

export const aiContentId = "aiContent";

/** Swiss notation for monthly prices: whole francs end in ".–". */
export function formatAiContentPrice(price: number) {
  return Number.isInteger(price) ? `${formatKmuPrice(price)}.–` : `CHF ${price.toFixed(2)}`;
}

const teaser = {
  enabled: true,
  label: "AI Content by Studiojeker",
  title: "Ihre Ideen. KI-powered.",
  subtitle: "Ihre Idee. Unser Content. Ihre Sichtbarkeit.",
  text: "Sie liefern uns eine Idee, Fotos oder kurze Videosequenzen. Wir erstellen daraus professionelle KI-gestützte Videos, Bilder und Social-Media-Beiträge – inklusive Texten und Veröffentlichung auf Ihren Kanälen.\n\nPersönlich betreut durch Studiojeker.",
  button: "Jetzt AI Content entdecken",
  link: "/ai-content/",
};

// The Studio's first draft and the website before first publication share these values.
export const aiContentDefaults = {
  heroLabel: teaser.label,
  heroTitle: teaser.title,
  heroSubtitle: teaser.subtitle,
  heroText: teaser.text,
  heroButton: teaser.button,
  heroLink: "#pakete",
  offersTitle: "Drei Pakete für Ihre Sichtbarkeit",
  priceUnit: "/ Monat",
  offers: [
    {
      _key: "start",
      _type: "aiContentOffer",
      name: "AI Content Start",
      price: 190,
      details: [
        "2 Beiträge",
        "KI-Bilder oder Kurzvideos",
        "Beitragstexte",
        "1 Social-Media-Kanal",
        "Veröffentlichung",
      ],
    },
    {
      _key: "plus",
      _type: "aiContentOffer",
      name: "AI Content Plus",
      featured: true,
      price: 390,
      details: [
        "4 Beiträge",
        "KI-Bilder und Kurzvideos",
        "Beitragstexte",
        "2 Social-Media-Kanäle",
        "Veröffentlichung",
        "Contentplanung",
      ],
    },
    {
      _key: "pro",
      _type: "aiContentOffer",
      name: "AI Content Pro",
      price: 690,
      details: [
        "8 Beiträge",
        "KI-Bilder und Kurzvideos",
        "Beitragstexte",
        "3 Social-Media-Kanäle",
        "Veröffentlichung",
        "Contentplanung",
        "Monatsreporting",
      ],
    },
  ],
  notes: "Alle Preise exkl. MWST.\n\nKomplexe KI-Produktionen auf Anfrage.",
  startingPricePrefix: "Ab",
  offersButton: "Paket anfragen",
  offersLink: "#anfrage",
  stepsTitle: "In drei Schritten zum fertigen Beitrag",
  steps: [
    { _key: "idee", _type: "aiContentStep", title: "Idee liefern", text: "Sie schicken uns Ihre Idee, Fotos oder kurze Videosequenzen." },
    { _key: "produktion", _type: "aiContentStep", title: "Studiojeker produziert", text: "Wir erstellen daraus KI-gestützte Bilder und Videos und schreiben die Beitragstexte." },
    { _key: "freigabe", _type: "aiContentStep", title: "Freigabe und Veröffentlichung", text: "Sie geben die Beiträge frei. Wir veröffentlichen sie auf Ihren Kanälen." },
  ],
  referencesTitle: "KI-Videos und Bilder von Studiojeker",
  // The three original keys render built-in campaign images until editorial media is uploaded.
  references: [
    { _key: "video", _type: "aiContentReference", title: "Gastronomie" },
    { _key: "bild", _type: "aiContentReference", title: "Gewerbe & Industrie" },
    { _key: "beitrag", _type: "aiContentReference", title: "Immobilien" },
  ],
  benefitsTitle: "Was Ihnen AI Content bringt",
  benefits: [
    { _key: "aufwand", _type: "aiContentBenefit", title: "Wenig Aufwand", text: "Eine Idee, Fotos oder kurze Videosequenzen genügen uns als Ausgangsmaterial." },
    { _key: "eine-hand", _type: "aiContentBenefit", title: "Alles aus einer Hand", text: "Wir produzieren Bilder und Videos, schreiben die Texte und veröffentlichen die Beiträge." },
    { _key: "betreuung", _type: "aiContentBenefit", title: "Persönlich betreut", text: "Studiojeker begleitet Sie von der ersten Idee bis zum veröffentlichten Beitrag." },
  ],
  contactTitle: "Welche Idee möchten Sie umsetzen?",
  contactText: "Schreiben Sie uns kurz, worum es geht und welches Paket Sie interessiert. Wir melden uns bei Ihnen.",
  contactMessage: "Ihre Idee oder Frage zum Angebot",
  contactSubmit: "Anfrage senden",
  homeTeaser: { ...teaser },
  serviceTeaser: { ...teaser },
  seoTitle: "AI Content: KI-Videos, Bilder & Social Media | Studiojeker",
  seoDescription: "Aus Ihrer Idee entstehen KI-gestützte Videos, Bilder und Social-Media-Beiträge. Inklusive Texten und Veröffentlichung, persönlich betreut durch Studiojeker.",
};
