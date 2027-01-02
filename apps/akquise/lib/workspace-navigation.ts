/** Labels are presentation only; existing workspaces and permissions stay authoritative. */
type Section = { section: string; label: string };
export type WorkspaceGroup = {
  label: string;
  sections: Section[];
  /** V1 studio metadata (only set in the StudioONE V1 layout). */
  studio?: {
    id: string;
    nr: string;
    question: string;
    description: string;
  };
  shared?: boolean;
};

/**
 * StudioONE V1 layout (Cockpit + sechs Studios). Build-time switch, so the
 * current production layout stays unchanged until the flag is set on a service.
 */
export const studioOneV1 = process.env.NEXT_PUBLIC_STUDIOONE_V1 === "true";

const legacyGroups: WorkspaceGroup[] = [
  {
    label: "Übersicht",
    sections: [{ section: "Übersicht", label: "Übersicht" }],
  },
  {
    label: "Akquise",
    sections: [
      { section: "Mail-Studio", label: "Mails vorbereiten" },
      { section: "Kontakte", label: "Kontakte" },
      { section: "Kontakte finden", label: "Kontakte finden" },
      { section: "Versandhistorie", label: "Versandverlauf" },
    ],
  },
  {
    label: "Inhalte",
    sections: [
      { section: "Content-Studio", label: "Content-Studio" },
      { section: "Newsletter", label: "Newsletter" },
      { section: "Social Media", label: "Social Media" },
      { section: "Website", label: "Website" },
    ],
  },
  {
    label: "Projekte",
    sections: [
      { section: "Kampagnen", label: "Kampagnen" },
      { section: "Strategie & Konzepte", label: "Konzepte" },
      { section: "Kunden", label: "Kunden" },
    ],
  },
  {
    label: "Bibliothek",
    sections: [{ section: "Bibliothek", label: "Bibliothek" }],
  },
  { label: "Kalender", sections: [{ section: "Kalender", label: "Kalender" }] },
];

export const v1Groups: WorkspaceGroup[] = [
  { label: "Cockpit", sections: [{ section: "Übersicht", label: "Cockpit" }] },
  {
    label: "Marketing Studio",
    studio: {
      id: "marketing",
      nr: "01",
      question: "Was wollen wir erreichen?",
      description: "Konzepte, Kampagnen und Projekte planen.",
    },
    sections: [
      { section: "Kampagnen", label: "Kampagnen & Projekte" },
      { section: "Strategie & Konzepte", label: "Marketingkonzepte" },
    ],
  },
  {
    label: "Content Studio",
    studio: {
      id: "content",
      nr: "02",
      question: "Was möchten wir produzieren?",
      description: "Texte, Bilder und Grafiken mit KI erstellen.",
    },
    sections: [
      { section: "Content-Studio", label: "Erstellen" },
      { section: "Bibliothek", label: "Medienbibliothek" },
    ],
  },
  {
    label: "Publishing Studio",
    studio: {
      id: "publishing",
      nr: "03",
      question: "Wo und wann veröffentlichen wir?",
      description: "Newsletter, Social Media, Website und Kalender.",
    },
    sections: [
      { section: "Newsletter", label: "Newsletter" },
      { section: "Social Media", label: "Social Media" },
      { section: "Website", label: "Website" },
      { section: "Kalender", label: "Publikationskalender" },
    ],
  },
  {
    label: "Sales Studio",
    studio: {
      id: "sales",
      nr: "04",
      question: "Wie gewinnen und betreuen wir Kunden?",
      description: "Akquise, Kontakte, Leadrecherche und Kunden.",
    },
    sections: [
      { section: "Mail-Studio", label: "Akquise" },
      { section: "Kontakte", label: "Kontakte" },
      { section: "Kontakte finden", label: "Leadrecherche" },
      { section: "Versandhistorie", label: "Versandverlauf" },
      { section: "Kunden", label: "Kunden" },
    ],
  },
  {
    label: "Business Studio",
    studio: {
      id: "business",
      nr: "05",
      question: "Wie organisieren und verrechnen wir?",
      description: "Offerten, Aufträge und Rechnungen.",
    },
    sections: [{ section: "Business", label: "Übersicht" }],
  },
  {
    label: "Analytics Studio",
    studio: {
      id: "analytics",
      nr: "06",
      question: "Was bringt welchen Erfolg?",
      description: "Auswertungen aus angebundenen Daten.",
    },
    sections: [{ section: "Analytics", label: "Übersicht" }],
  },
  {
    label: "Gemeinsame Bereiche",
    shared: true,
    sections: [
      { section: "Aufgaben", label: "Aufgaben" },
      { section: "Hilfe", label: "Hilfe" },
    ],
  },
];

/** Shortcuts in the collapsible «Gemeinsame Bereiche» group of the V1 sidebar. */
export const v1SharedLinks: (Section & { icon: string })[] = [
  { section: "Kunden", label: "Kunden und Kontakte", icon: "people" },
  { section: "Kampagnen", label: "Projekte", icon: "folder" },
  { section: "Bibliothek", label: "Medienbibliothek", icon: "picture" },
  { section: "Kalender", label: "Kalender", icon: "calendar" },
  { section: "Aufgaben", label: "Aufgaben", icon: "tasks" },
];

export const studioColors: Record<string, string> = {
  marketing: "#7267D9",
  content: "#00AFCC",
  publishing: "#1BB4A5",
  sales: "#E5A32B",
  business: "#35AC78",
  analytics: "#D54D72",
};

export const workspaceGroups = studioOneV1 ? v1Groups : legacyGroups;

export function workspaceGroup(section: string) {
  const normalized = [
    "Kontakte/Akquise",
    "E-Mail-Entwürfe",
    "Freigaben",
  ].includes(section)
    ? "Mail-Studio"
    : section;
  return workspaceGroups.find((group) =>
    group.sections.some((item) => item.section === normalized),
  );
}
export function workspaceLabel(section: string) {
  return (
    workspaceGroup(section)?.sections.find((item) => item.section === section)
      ?.label || section
  );
}
