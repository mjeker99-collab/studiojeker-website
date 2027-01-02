/**
 * StudioONE V1 – linke Navigation (Variante B, 02.01.2027).
 *
 * Getrennt von den sechs Studios (`v1Groups` in workspace-navigation.ts):
 * Die Studios bleiben Kacheln im Cockpit und liefern Leitfrage und Farbe;
 * die Navigation ordnet dieselben Arbeitsbereiche nach Aufgaben.
 * Jeder Eintrag hat eine eindeutige, stabile Kennung (auch für Favoriten).
 */
export type NavTarget = {
  section: string;
  /** Bereich im Content Studio. */
  area?: "text" | "image" | "video" | "graphic";
  /** Vorauswahl des Inhaltstyps in der Medienbibliothek. */
  libraryKind?: "IMAGE" | "VIDEO" | "DOCUMENT";
  /** Schwerpunkt in den Auswertungen. */
  focus?: "marketing" | "akquise";
  /** Archivansicht der Projekte. */
  archive?: boolean;
  /** Abschnitt, zu dem nach dem Öffnen gescrollt wird. */
  scrollTo?: string;
};
export type NavItem = {
  id: string;
  label: string;
  /** Kürzere Bezeichnung in «Meine Favoriten». */
  favoriteLabel?: string;
  icon: string;
  /** Vorhandener Arbeitsbereich oder «In Vorbereitung» (öffnet eine Statusseite). */
  target: NavTarget | null;
  prep?: string;
};
export type NavGroup = {
  id: string;
  label: string;
  icon: string;
  items: NavItem[];
};

const prep = (text: string) => ({ target: null, prep: text });

export const v1NavGroups: NavGroup[] = [
  {
    id: "kunden",
    label: "Kunden & Kontakte",
    icon: "people",
    items: [
      {
        id: "kunden.kunden",
        label: "Kunden",
        icon: "people",
        target: { section: "Kunden" },
      },
      {
        id: "kunden.kontakte",
        label: "Kontakte",
        icon: "person",
        target: { section: "Kontakte" },
      },
      {
        id: "kunden.masterliste",
        label: "Masterliste",
        icon: "list",
        target: { section: "Kontakte", scrollTo: "masterliste-werkzeuge" },
      },
    ],
  },
  {
    id: "projekte",
    label: "Projekte",
    icon: "folder",
    items: [
      {
        id: "projekte.aktiv",
        label: "Aktive Projekte",
        icon: "folder",
        target: { section: "Projekte" },
      },
      {
        id: "projekte.archiv",
        label: "Archiv",
        icon: "history",
        target: { section: "Projekte", archive: true },
      },
    ],
  },
  {
    id: "organisation",
    label: "Organisation",
    icon: "tasks",
    items: [
      {
        id: "org.aufgaben",
        label: "Aufgaben",
        icon: "tasks",
        target: { section: "Aufgaben" },
      },
      {
        id: "org.kalender",
        label: "Kalender",
        icon: "calendar",
        target: { section: "Kalender" },
      },
      {
        id: "org.freigaben",
        label: "Freigaben",
        icon: "check",
        target: { section: "Freigaben" },
      },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    icon: "target",
    items: [
      {
        id: "marketing.konzepte",
        label: "Marketingkonzepte",
        icon: "doc",
        target: { section: "Strategie & Konzepte" },
      },
      {
        id: "marketing.kampagnen",
        label: "Kampagnen",
        icon: "target",
        target: { section: "Kampagnen" },
      },
      {
        id: "marketing.planung",
        label: "Planung",
        icon: "calendar",
        ...prep(
          "Jahres- und Redaktionsplanung mit Budget. Bis dahin planst du Veröffentlichungen im Kalender.",
        ),
      },
    ],
  },
  {
    id: "content",
    label: "Content Studio",
    icon: "spark",
    items: [
      {
        id: "content.text",
        label: "Text",
        icon: "pen",
        target: { section: "Content-Studio", area: "text" },
      },
      {
        id: "content.bild",
        label: "Foto & Bild",
        icon: "picture",
        target: { section: "Content-Studio", area: "image" },
      },
      {
        id: "content.video",
        label: "Video",
        icon: "video",
        target: { section: "Content-Studio", area: "video" },
      },
      {
        id: "content.animation",
        label: "Animation & 3D",
        icon: "box",
        ...prep("Logo-, Produkt- und Architekturanimationen mit KI."),
      },
      {
        id: "content.audio",
        label: "Audio & Musik",
        icon: "mic",
        ...prep("Voice-over, Musik und Podcast-Beiträge mit KI."),
      },
      {
        id: "content.grafik",
        label: "Grafik & Design",
        icon: "layout",
        target: { section: "Content-Studio", area: "graphic" },
      },
    ],
  },
  {
    id: "publikation",
    label: "Publikation",
    icon: "send",
    items: [
      {
        id: "pub.newsletter",
        label: "Newsletter",
        icon: "mail",
        target: { section: "Newsletter" },
      },
      {
        id: "pub.social",
        label: "Social Media",
        icon: "megaphone",
        target: { section: "Social Media" },
      },
      {
        id: "pub.website",
        label: "Websites",
        favoriteLabel: "Website",
        icon: "desktop",
        target: { section: "Website" },
      },
    ],
  },
  {
    id: "akquise",
    label: "Akquise",
    icon: "handshake",
    items: [
      {
        id: "akquise.leads",
        label: "Leadrecherche",
        icon: "search",
        target: { section: "Kontakte finden" },
      },
      {
        id: "akquise.mails",
        label: "Akquise-Mails",
        favoriteLabel: "Akquise",
        icon: "mail",
        target: { section: "Mail-Studio" },
      },
      {
        id: "akquise.pipeline",
        label: "Verkaufspipeline",
        icon: "chart",
        ...prep(
          "Leads von «Neuer Lead» bis «Auftrag gewonnen» verfolgen, mit Wiedervorlagen.",
        ),
      },
      {
        id: "akquise.verlauf",
        label: "Versandverlauf",
        icon: "history",
        target: { section: "Versandhistorie" },
      },
    ],
  },
  {
    id: "business",
    label: "Business",
    icon: "doc",
    items: [
      {
        id: "business.offerten",
        label: "Offerten",
        icon: "doc",
        ...prep("Offerten aus Kundendaten und Preisliste erstellen."),
      },
      {
        id: "business.auftraege",
        label: "Aufträge",
        icon: "check",
        ...prep("Aus angenommenen Offerten Aufträge führen."),
      },
      {
        id: "business.rechnungen",
        label: "Rechnungen",
        icon: "doc",
        ...prep("Rechnungen mit Schweizer QR-Rechnung und offene Posten."),
      },
      {
        id: "business.finanzen",
        label: "Finanzen",
        icon: "chart",
        ...prep(
          "Finanzübersicht. Bexio bleibt vorerst das führende Buchhaltungssystem.",
        ),
      },
    ],
  },
  {
    id: "medien",
    label: "Medienbibliothek",
    icon: "picture",
    items: [
      {
        id: "medien.bilder",
        label: "Bilder",
        icon: "picture",
        target: { section: "Bibliothek", libraryKind: "IMAGE" },
      },
      {
        id: "medien.videos",
        label: "Videos",
        icon: "video",
        target: { section: "Bibliothek", libraryKind: "VIDEO" },
      },
      {
        id: "medien.audio",
        label: "Audio",
        icon: "mic",
        ...prep("Audiodateien mit Player in der Medienbibliothek."),
      },
      {
        id: "medien.dokumente",
        label: "Dokumente",
        icon: "file",
        target: { section: "Bibliothek", libraryKind: "DOCUMENT" },
      },
    ],
  },
  {
    id: "auswertungen",
    label: "Auswertungen",
    icon: "chart",
    items: [
      {
        id: "auswertung.marketing",
        label: "Marketing",
        icon: "target",
        target: { section: "Analytics", focus: "marketing" },
      },
      {
        id: "auswertung.akquise",
        label: "Akquise",
        icon: "handshake",
        target: { section: "Analytics", focus: "akquise" },
      },
      {
        id: "auswertung.finanzen",
        label: "Finanzen",
        icon: "chart",
        ...prep("Offerten, Aufträge, Umsatz und Projektrentabilität."),
      },
    ],
  },
];

/** Direkte Ziele oben und unten in der Navigation. */
export const v1NavTop: NavItem[] = [
  {
    id: "cockpit",
    label: "Cockpit",
    icon: "home",
    target: { section: "Übersicht" },
  },
];
export const v1NavBottom: NavItem[] = [
  {
    id: "einstellungen",
    label: "Einstellungen",
    icon: "settings",
    target: { section: "Einstellungen" },
  },
  { id: "hilfe", label: "Hilfe", icon: "help", target: { section: "Hilfe" } },
  {
    id: "profil",
    label: "Benutzerprofil",
    icon: "person",
    target: { section: "Profil" },
  },
];

export const defaultFavorites = [
  "akquise.mails",
  "pub.newsletter",
  "pub.website",
];

export const navItems: NavItem[] = [
  ...v1NavTop,
  ...v1NavGroups.flatMap((g) => g.items),
  ...v1NavBottom,
];
const byId = new Map(navItems.map((item) => [item.id, item]));
export const navItem = (id: string) => byId.get(id);
export const navGroupOf = (id: string) =>
  v1NavGroups.find((g) => g.items.some((item) => item.id === id));

/** Favoriten: nur bekannte Einträge (Gruppen-Einträge), ohne Doppelte, höchstens 12. */
export const favoriteIds = new Set(
  v1NavGroups.flatMap((g) => g.items.map((i) => i.id)),
);
export function cleanFavorites(value: unknown): string[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || !favoriteIds.has(id) || seen.has(id))
      continue;
    seen.add(id);
    result.push(id);
    if (result.length >= 12) break;
  }
  return result;
}

/**
 * Genau ein aktiver Eintrag: der zuletzt gewählte, solange er zum offenen
 * Arbeitsbereich passt; sonst der eindeutige Haupteintrag des Bereichs.
 */
const primary: Record<string, string> = {
  Übersicht: "cockpit",
  Kunden: "kunden.kunden",
  Kontakte: "kunden.kontakte",
  Aufgaben: "org.aufgaben",
  Kalender: "org.kalender",
  Freigaben: "org.freigaben",
  "E-Mail-Entwürfe": "akquise.mails",
  "Kontakte/Akquise": "akquise.mails",
  "Strategie & Konzepte": "marketing.konzepte",
  Kampagnen: "marketing.kampagnen",
  Newsletter: "pub.newsletter",
  "Social Media": "pub.social",
  Website: "pub.website",
  "Kontakte finden": "akquise.leads",
  "Mail-Studio": "akquise.mails",
  Versandhistorie: "akquise.verlauf",
  Projekte: "projekte.aktiv",
  Einstellungen: "einstellungen",
  Hilfe: "hilfe",
  Profil: "profil",
};
export function activeNavId(
  section: string,
  chosen: string | null,
  context: {
    area?: string;
    libraryKind?: string;
    focus?: string;
    archive?: boolean;
    prep?: string;
  } = {},
): string | null {
  if (section === "Vorbereitung") return context.prep || chosen;
  if (section === "Content-Studio") {
    const match = navItems.find(
      (i) => i.target?.section === section && i.target.area === context.area,
    );
    return match?.id ?? null;
  }
  if (section === "Bibliothek") {
    const match = navItems.find(
      (i) =>
        i.target?.section === section &&
        i.target.libraryKind === context.libraryKind,
    );
    return match?.id ?? null;
  }
  if (section === "Analytics") {
    const match = navItems.find(
      (i) => i.target?.section === section && i.target.focus === context.focus,
    );
    return match?.id ?? null;
  }
  if (section === "Projekte")
    return context.archive ? "projekte.archiv" : "projekte.aktiv";
  const picked = chosen ? navItem(chosen) : undefined;
  if (picked?.target?.section === section) return picked.id;
  return primary[section] ?? null;
}
