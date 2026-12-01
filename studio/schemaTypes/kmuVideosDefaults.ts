import { showreels } from "../../lib/content/showreels";

export const kmuVideosId = "kmuVideos";

// Use the same Swiss thousands separator in the static export and on the editor's device.
const priceFormat = new Intl.NumberFormat("de-CH", { maximumFractionDigits: 2 });
export function formatKmuPrice(price: number) {
  const amount = priceFormat.formatToParts(price)
    .map(({ type, value }) => type === "group" ? "’" : value)
    .join("");
  return `CHF ${amount}`;
}

// The Studio's first draft and the website before first publication share these values.
export const kmuVideosDefaults = {
  heroLabel: "Videos für Gewerbe und KMU",
  heroTitle: "Sie machen gute Arbeit. Wir machen sie sichtbar.",
  heroSubtitle: "Videos und Fotos für Ihre Website und Social Media.",
  heroText: "Ein kniffliger Auftrag, eine gute Lösung oder ein Handgriff, der Erfahrung braucht. Wir finden mit Ihnen die passende Geschichte, führen Sie durch den Dreh und liefern den fertigen Film.",
  heroButton: "Filmidee besprechen",
  heroLink: "#filmidee",
  offersTitle: "Drei Angebote für Ihren Betrieb",
  priceNote: "einmalig, exkl. MWST",
  offers: [
    {
      _key: "unternehmerfilm",
      _type: "kmuVideoOffer",
      name: "Unternehmerfilm",
      price: 1590,
      summary: "Wir zeigen eine echte Arbeit aus Ihrem Betrieb. Sie erzählen in Ihren eigenen Worten.",
      details: [
        "Briefing, Filmidee und Interviewführung",
        "Bis zu 60 Minuten Dreh an einem Standort mit einer Hauptperson",
        "Hauptfilm von 60–90 Sekunden in 16:9 und Kurzfassung von 15–30 Sekunden in 9:16",
        "Anfahrt bis 15 km Fahrstrecke ab Zuchwil. Weitere Distanzen auf Offerte.",
      ],
    },
    {
      _key: "reel-duo",
      _type: "kmuVideoOffer",
      name: "Reel Duo",
      price: 590,
      summary: "Wir machen aus Ihren vorhandenen Videos und Fotos zwei kurze Filme für Social Media.",
      details: [
        "Zwei unterschiedliche Hochformat-Reels von je 15–30 Sekunden",
        "Bis zu zehn Minuten vorsortiertes Video und 20 Fotos",
        "Themenabstimmung, Schnitt und Texte im Bild",
        "Wir prüfen das Material vor der Auftragsbestätigung.",
      ],
    },
    {
      _key: "social-videos",
      _type: "kmuVideoOffer",
      name: "Social Videos",
      price: 990,
      summary: "Wir filmen und fotografieren zwei Stunden bei Ihnen vor Ort für Ihre Social-Media-Kanäle.",
    },
  ],
  notes: "Unternehmerfilm und Reel Duo enthalten Titelbilder, Untertitel bei gesprochenem Inhalt, passende lizenzierte Musik, zwei Begleittexte und eine gebündelte Korrekturrunde. Sie erhalten Full-HD-Dateien zur eigenen Veröffentlichung.\n\nFür Unternehmerfilm und Reel Duo planen wir die erste Fassung innerhalb von sieben Arbeitstagen ab Dreh oder vollständigem Materialeingang. Für die Schlussfassung rechnen wir mit weiteren drei Arbeitstagen ab gebündeltem Feedback.",
  reelLabel: "Showreel",
  reelTitle: "Filmarbeiten von Studiojeker",
  reelText: "Ein Einblick in unsere bestehenden Filmproduktionen für Unternehmen.",
  reelUrl: `https://vimeo.com/${showreels.businessCommunication}`,
  reelButton: "Weitere Arbeiten ansehen",
  reelLink: "/work/",
  contactTitle: "Welche Arbeit würden Sie gerne zeigen?",
  contactText: "Schreiben Sie uns kurz, was Sie beschäftigt. Nora Jeker meldet sich bei Ihnen.",
  contactMessage: "Ihre Filmidee oder Frage zum Angebot",
  contactSubmit: "Anfrage senden",
  seoTitle: "Videos für Gewerbe und KMU in Solothurn | Studiojeker",
};
