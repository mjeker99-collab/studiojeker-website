/**
 * Zentrale Produktkonfiguration von StudioONE (Preise, Limiten, Funktionen).
 * Website, Registrierung und Kundenbereich lesen ausschliesslich diese Werte.
 * Phase D ersetzt die Datei durch eine Verwaltung in der Administration.
 */

/** Stand der jeweiligen Funktion in der StudioONE-Installation von Studiojeker. */
export type FeatureStatus = "live" | "trial" | "planned";
export const statusLabels: Record<FeatureStatus, string> = {
  live: "Im Einsatz",
  trial: "Im Praxistest",
  planned: "In Vorbereitung",
};

/**
 * Stand für Kundenfirmen, geprüft in der Testversion. Website und Abo-Seite
 * zeigen diesen Wert; «status» gilt nur für die Installation von Studiojeker.
 */
export type CustomerState = "available" | "simulated" | "unavailable";
export const customerLabels: Record<CustomerState, string> = {
  available: "Verfügbar",
  simulated: "In der Testversion simuliert",
  unavailable: "Noch nicht verfügbar",
};

type Feature = { label: string; status: FeatureStatus; customer: CustomerState; text: string };
export type FeatureKey =
  | "texts"
  | "studio"
  | "social"
  | "library"
  | "acquisition"
  | "newsletter"
  | "images"
  | "campaigns"
  | "website"
  | "websiteAi"
  | "research"
  | "calendar"
  | "brands"
  | "video"
  | "approvals"
  | "support";
export const features: Record<FeatureKey, Feature> = {
  acquisition: {
    label: "Kundenakquise",
    status: "live",
    customer: "simulated",
    text: "Kontakte auswählen, persönliche Mails vorbereiten, prüfen und gestaffelt versenden.",
  },
  studio: {
    label: "Content Studio",
    status: "trial",
    customer: "available",
    text: "Texte, Grafiken und Filmideen an einem Ort vorbereiten, vergleichen und weiterverwenden.",
  },
  texts: {
    label: "KI-Textassistent",
    status: "trial",
    customer: "simulated",
    text: "Entwürfe für Beiträge, Mails und Webseiten in deinem Ton. Du korrigierst im Gespräch.",
  },
  social: {
    label: "Social-Media-Planung",
    status: "trial",
    customer: "available",
    text: "Beiträge für Facebook, Instagram und LinkedIn vorbereiten und terminieren. Automatisches Veröffentlichen folgt später.",
  },
  newsletter: {
    label: "Newsletter",
    status: "trial",
    customer: "unavailable",
    text: "Schreiben, prüfen und nach deiner Freigabe über Mailchimp versenden.",
  },
  website: {
    label: "Website und Landingpages",
    status: "trial",
    customer: "available",
    text: "Seiten aus Vorlagen aufbauen, Texte von Hand anpassen und nach Freigabe veröffentlichen.",
  },
  websiteAi: {
    label: "KI-Assistent für Webseiten",
    status: "trial",
    customer: "unavailable",
    text: "Eine Seite im Gespräch entwerfen und überarbeiten lassen.",
  },
  research: {
    label: "Kontaktrecherche",
    status: "trial",
    customer: "unavailable",
    text: "Passende Firmen und Ansprechpersonen mit Quellen finden.",
  },
  campaigns: {
    label: "Kampagnenmanagement",
    status: "trial",
    customer: "available",
    text: "Ziel, Inhalte, Aufgaben und Termine einer Kampagne zusammenhalten.",
  },
  library: {
    label: "Medienbibliothek",
    status: "trial",
    customer: "available",
    text: "Bilder, Logos und Dokumente geordnet ablegen und direkt im nächsten Auftrag einsetzen.",
  },
  calendar: {
    label: "Kalender",
    status: "trial",
    customer: "available",
    text: "Geplante Beiträge, Newsletter und Aufgaben auf einen Blick.",
  },
  images: {
    label: "KI-Bildgenerierung",
    status: "planned",
    customer: "simulated",
    text: "Bilder und Varianten zum Auftrag erzeugen und bestehende Fotos bearbeiten.",
  },
  video: {
    label: "KI-Videoproduktion",
    status: "planned",
    customer: "unavailable",
    text: "Kurze Videos aus Idee, Bildern und Text. Heute plant StudioONE Filme, erstellt sie aber noch nicht.",
  },
  brands: {
    label: "Mehrere Marken",
    status: "planned",
    customer: "unavailable",
    text: "Eigener Auftritt, eigene Zielgruppen und eigene Medien pro Marke.",
  },
  approvals: {
    label: "Freigabe-Workflows",
    status: "planned",
    customer: "unavailable",
    text: "Festlegen, wer im Team was freigibt. Die einfache Freigabe vor jedem Versand gehört zu jedem Abo.",
  },
  support: {
    label: "Prioritärer Support",
    status: "planned",
    customer: "unavailable",
    text: "Deine Anfragen werden zuerst bearbeitet.",
  },
};

export type PlanId = "start" | "business" | "pro";
export type Plan = {
  id: PlanId;
  name: string;
  audience: string;
  monthlyChf: number;
  setupChf: number;
  users: number;
  /** Enthält zusätzlich alle Funktionen dieses Abos. */
  includes?: PlanId;
  features: FeatureKey[];
  recommended?: boolean;
  /** Öffentlich genanntes KI-Guthaben. null = noch kein Verkaufsversprechen; Testwerte stehen in limits.ts. */
  monthlyCredits: number | null;
};
export const plans: Plan[] = [
  {
    id: "start",
    name: "Start",
    audience: "Für Einzelfirmen, die regelmässig sichtbar sein wollen.",
    monthlyChf: 49,
    setupChf: 290,
    users: 1,
    features: ["texts", "studio", "social", "library"],
    monthlyCredits: null,
  },
  {
    id: "business",
    name: "Business",
    audience: "Für KMU, die neue Kunden gewinnen und Kontakte pflegen.",
    monthlyChf: 119,
    setupChf: 590,
    users: 3,
    includes: "start",
    features: ["acquisition", "newsletter", "images", "campaigns"],
    recommended: true,
    monthlyCredits: null,
  },
  {
    id: "pro",
    name: "Pro",
    audience: "Für Marketingteams und Agenturen mit mehreren Marken.",
    monthlyChf: 249,
    setupChf: 990,
    users: 10,
    includes: "business",
    features: ["brands", "video", "approvals", "support"],
    monthlyCredits: null,
  },
];

export function getPlan(id: unknown): Plan {
  return (
    plans.find((plan) => plan.id === id) ??
    plans.find((plan) => plan.recommended) ??
    plans[0]
  );
}
/** Alle Funktionen eines Abos einschliesslich der enthaltenen kleineren Abos. */
export function planFeatures(plan: Plan): FeatureKey[] {
  return [
    ...(plan.includes ? planFeatures(getPlan(plan.includes)) : []),
    ...plan.features,
  ];
}
/** Schweizer Schreibweise mit typografischem Apostroph, z. B. CHF 1’590. */
export function chf(amount: number) {
  return `CHF ${String(amount).replace(/\B(?=(\d{3})+$)/g, "’")}`;
}

/** Bisher bestätigte Angaben von studiojeker.ch. Neue Adresse hier zentral ändern. */
export const operator = {
  company: "Studiojeker GmbH",
  street: "Hauptstrasse 73",
  place: "4528 Zuchwil",
  country: "Schweiz",
  email: "mail@studiojeker.ch",
  phone: "+41 32 623 45 42",
  phoneHref: "tel:+41326234542",
  website: "https://www.studiojeker.ch",
};

/** Filme erst eintragen, wenn sie freigegeben sind; bis dahin erscheint der Platzhalter. */
export const media: {
  promo: string | null;
  tutorials: { title: string; src: string | null }[];
} = {
  promo: null,
  tutorials: [
    { title: "Erste Aufgabe starten", src: null },
    { title: "Newsletter vorbereiten und freigeben", src: null },
    { title: "Kontakte auswählen und anschreiben", src: null },
  ],
};
