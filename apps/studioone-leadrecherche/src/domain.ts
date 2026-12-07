// Fachliche Stammdaten: Zielregionen, Branchen-Kontingente, Ausschlüsse.

export interface Region {
  key: string;
  label: string;
  /** Inklusive PLZ-Bereiche (Schweizer Post). */
  zip: [number, number][];
  canton: "SO" | "BE" | "AG";
}

/**
 * Zielregionen gemäss Auftrag inkl. angrenzender Gemeinden über PLZ-Bereiche.
 * Die Zuordnung erfolgt über die Zefix-Adresse (offizielle Quelle).
 */
export const REGIONS: Region[] = [
  { key: "solothurn", label: "Solothurn", canton: "SO", zip: [[4500, 4589]] },
  { key: "grenchen", label: "Grenchen", canton: "SO", zip: [[2540, 2545]] },
  { key: "olten", label: "Olten", canton: "SO", zip: [[4600, 4665]] },
  { key: "biel", label: "Biel", canton: "BE", zip: [[2500, 2505], [2532, 2565]] },
  { key: "bern", label: "Bern", canton: "BE", zip: [[3000, 3099]] },
  { key: "burgdorf", label: "Burgdorf", canton: "BE", zip: [[3400, 3429]] },
  { key: "langenthal", label: "Langenthal", canton: "BE", zip: [[4900, 4955], [3360, 3368]] },
  { key: "aarau", label: "Aarau", canton: "AG", zip: [[5000, 5036]] },
];

/** BFS-Gemeindenummern je Kanton (zusammenhängende Bereiche). */
export const CANTON_BFS: Record<Region["canton"], [number, number]> = {
  BE: [301, 996],
  SO: [2401, 2622],
  AG: [4001, 4323],
};

export function regionForZip(zip: string): Region | null {
  const n = Number(zip);
  if (!Number.isInteger(n)) return null;
  return REGIONS.find((r) => r.zip.some(([a, b]) => n >= a && n <= b)) ?? null;
}

export interface Industry {
  key: string;
  label: string;
  quota: number;
  /** Stichworte für Zefix-Zweck/Firmenname (klein, ohne Umlaut-Normalisierung). */
  keywords: RegExp;
  /** Leistungsbegriffe, die auf der Website belegt sein müssen, mit Anzeigeform. */
  services: [RegExp, string][];
  ideas: { foto: string; film: string; produkt: string; social: string };
}

export const INDUSTRIES: Industry[] = [
  {
    key: "handwerk",
    label: "Handwerk und Gebäudetechnik",
    quota: 25,
    keywords:
      /sanitär|heizung|lüftung|klima|elektroinstall|elektrotechn|schreiner|zimmerei|holzbau|maler|gipser|dachdeck|spengler|bedachung|bauunternehm|baugeschäft|hochbau|tiefbau|gartenbau|metallbau|schlosserei|fenster|küchenbau|bodenbel|plattenleg|haustechnik|gebäudetechnik|storen|fassaden|maurer|kaminfeger|isolation/i,
    services: [
      [/sanitär/i, "Sanitär"], [/heizung/i, "Heizung"], [/lüftung|klima/i, "Lüftung und Klima"],
      [/elektro/i, "Elektroinstallationen"], [/schreiner/i, "Schreinerarbeiten"], [/holzbau|zimmerei/i, "Holzbau"],
      [/maler/i, "Malerarbeiten"], [/gipser/i, "Gipserarbeiten"], [/dach|spengler/i, "Dach und Spenglerei"],
      [/gartenbau|garten/i, "Gartenbau"], [/metallbau|schlosser/i, "Metallbau"], [/küche/i, "Küchenbau"],
      [/photovoltaik|solar/i, "Solaranlagen"], [/umbau|renovation/i, "Umbau und Renovation"], [/fenster/i, "Fenster"],
      [/boden|platten/i, "Boden- und Plattenarbeiten"], [/neubau/i, "Neubau"], [/storen/i, "Storen"],
    ],
    ideas: {
      foto: "Baustellen- und Teamfotografie, die Ihre Fachleute bei der Arbeit zeigt",
      film: "kurze Vorher-nachher-Filme zu abgeschlossenen Projekten",
      produkt: "Detailaufnahmen von Materialien und Ausführungsqualität",
      social: "eine regelmässige Social-Media-Serie mit Referenzobjekten und Lernenden",
    },
  },
  {
    key: "industrie",
    label: "Industrie und technischer Handel",
    quota: 20,
    keywords:
      /maschinenbau|maschinen|fertigung|produktion von|herstellung|präzision|mechanik|werkzeug|kunststoff|giesserei|automation|anlagenbau|industrie|technischer handel|handel mit (technischen|industrie)|apparatebau|feinmechanik|uhrenindustrie|uhren|elektronik|komponenten|stanz|blechbearbeitung|cnc|oberflächen/i,
    services: [
      [/cnc|zerspan|dreh|fräs/i, "CNC-Bearbeitung"], [/präzision/i, "Präzisionsteile"], [/automation|automatis/i, "Automation"],
      [/anlagenbau|maschinenbau/i, "Maschinen- und Anlagenbau"], [/kunststoff/i, "Kunststofftechnik"], [/blech/i, "Blechbearbeitung"],
      [/elektronik/i, "Elektronik"], [/uhren/i, "Uhrenkomponenten"], [/werkzeug/i, "Werkzeugbau"], [/handel|vertrieb/i, "technischer Handel"],
      [/oberfläche|beschicht/i, "Oberflächentechnik"], [/montage/i, "Montage"], [/medizintechnik/i, "Medizintechnik"],
    ],
    ideas: {
      foto: "Industriefotografie aus Produktion und Montage",
      film: "einen Imagefilm oder kurze Prozessclips für Vertrieb und Recruiting",
      produkt: "freigestellte Produktaufnahmen und 3D-taugliche Detailbilder für Katalog und Website",
      social: "LinkedIn-Beiträge mit Einblicken in Technik, Qualität und Fachkräfte",
    },
  },
  {
    key: "it",
    label: "IT und Software",
    quota: 15,
    keywords: /software|informatik|it-dienst|it dienst|edv|webentwicklung|programmier|digitalisierung|cloud|cyber|netzwerk|datenverarbeitung|internet|app-entwicklung|ict/i,
    services: [
      [/software/i, "Softwareentwicklung"], [/cloud/i, "Cloud-Lösungen"], [/cyber|sicherheit/i, "IT-Sicherheit"],
      [/netzwerk/i, "Netzwerke"], [/support|helpdesk/i, "IT-Support"], [/web/i, "Webentwicklung"], [/erp/i, "ERP"],
      [/digitalisierung/i, "Digitalisierung"], [/beratung/i, "IT-Beratung"], [/app/i, "App-Entwicklung"],
    ],
    ideas: {
      foto: "Team- und Porträtfotografie, die den Menschen hinter der Technik ein Gesicht gibt",
      film: "kurze Erklärfilme, die Ihre Lösungen für KMU verständlich machen",
      produkt: "saubere Screen- und Produktvisualisierungen für Website und Angebote",
      social: "LinkedIn-Serien zu Kundenprojekten und Fachwissen",
    },
  },
  {
    key: "logistik",
    label: "Logistik und Mobilität",
    quota: 10,
    keywords: /transport|logistik|spedition|carrosserie|garage|autohaus|fahrzeug|kurier|umzug|lagerung|mobilität|velo|nutzfahrzeug|taxi|car-?reisen|reisebus/i,
    services: [
      [/transport/i, "Transporte"], [/logistik|lager/i, "Logistik"], [/spedition/i, "Spedition"], [/garage|werkstatt/i, "Werkstatt"],
      [/occasion|neuwagen|fahrzeug/i, "Fahrzeughandel"], [/carrosserie/i, "Carrosserie"], [/umzug/i, "Umzüge"],
      [/velo|e-bike/i, "Velo und E-Bike"], [/kurier/i, "Kurierdienst"],
    ],
    ideas: {
      foto: "Fahrzeug- und Flottenfotografie im regionalen Umfeld",
      film: "kurze Clips aus Werkstatt, Lager oder unterwegs",
      produkt: "hochwertige Fahrzeug- und Detailaufnahmen für Angebote und Inserate",
      social: "Social-Media-Beiträge mit Einblicken in Team und Alltag",
    },
  },
  {
    key: "lebensmittel",
    label: "Lebensmittel und Getränke",
    quota: 10,
    keywords: /bäckerei|konditorei|metzgerei|käserei|brauerei|weinbau|weinhandel|getränke|lebensmittel|confiserie|molkerei|catering|kaffee|rösterei|brennerei|mosterei|gastronomie|restaurant/i,
    services: [
      [/brot|bäckerei/i, "Backwaren"], [/konditor|confiserie|patisserie/i, "Confiserie"], [/metzgerei|fleisch/i, "Fleischspezialitäten"],
      [/käse/i, "Käse"], [/bier|brauerei/i, "Bier"], [/wein/i, "Wein"], [/kaffee|rösterei/i, "Kaffee"], [/catering|party/i, "Catering"],
      [/getränk/i, "Getränke"], [/regional/i, "regionale Produkte"],
    ],
    ideas: {
      foto: "appetitliche Food- und Produktfotografie",
      film: "kurze Filme zur Herstellung und Herkunft Ihrer Produkte",
      produkt: "Packshots für Onlineshop, Verkaufsstellen und Partner",
      social: "eine saisonale Social-Media-Serie mit Produkten und Menschen dahinter",
    },
  },
  {
    key: "energie",
    label: "Energie und Cleantech",
    quota: 10,
    keywords: /energie|solar|photovoltaik|wärmepumpe|cleantech|umwelttechnik|recycling|entsorgung|wasserkraft|biogas|elektromobilität|ladestation|nachhaltig|energieeffizienz/i,
    services: [
      [/photovoltaik|solar/i, "Photovoltaik"], [/wärmepumpe/i, "Wärmepumpen"], [/speicher|batterie/i, "Energiespeicher"],
      [/lade|e-mobil/i, "Ladeinfrastruktur"], [/recycling|entsorgung/i, "Recycling und Entsorgung"], [/energieberatung|effizienz/i, "Energieberatung"],
      [/wasser/i, "Wassertechnik"], [/biogas|holzenergie|fernwärme/i, "erneuerbare Wärme"],
    ],
    ideas: {
      foto: "Fotografie realisierter Anlagen mit Bauherrschaften und Team",
      film: "kurze Referenzfilme, die Nutzen und Ablauf einer Anlage erklären",
      produkt: "verständliche Produkt- und Detailaufnahmen für Beratung und Angebote",
      social: "Social-Media-Beiträge zu Projekten, Förderung und Erfahrungen von Kundinnen und Kunden",
    },
  },
  {
    key: "dienstleistung",
    label: "Weitere B2B-Dienstleistungen",
    quota: 10,
    keywords: /treuhand|beratung|ingenieur|architekt|immobilienbewirtschaftung|personalvermittlung|reinigung|facility|versicherungsbroker|marketing|druckerei|grafik|vermessung|planung|unternehmensberatung|übersetz|sicherheitsdienst/i,
    services: [
      [/treuhand|buchhaltung/i, "Treuhand"], [/steuer/i, "Steuerberatung"], [/architekt/i, "Architektur"], [/ingenieur/i, "Ingenieurleistungen"],
      [/reinigung/i, "Reinigung"], [/facility|hauswart/i, "Facility Management"], [/personal|stellenvermittlung/i, "Personalvermittlung"],
      [/druck/i, "Druck"], [/beratung/i, "Beratung"], [/vermessung/i, "Vermessung"], [/planung/i, "Planung"],
    ],
    ideas: {
      foto: "Porträt- und Teamfotografie, die Vertrauen schafft",
      film: "ein kurzes Vorstellungsvideo zu Ihrem Team und Ihrer Arbeitsweise",
      produkt: "Bildwelten für Website, Offerten und Präsentationen",
      social: "LinkedIn-Beiträge mit Fachwissen und Einblicken in Projekte",
    },
  },
];

export const DAILY_TARGET = INDUSTRIES.reduce((sum, i) => sum + i.quota, 0); // 100

export function classifyIndustry(text: string): Industry | null {
  let best: { industry: Industry; hits: number } | null = null;
  for (const industry of INDUSTRIES) {
    const hits = text.match(new RegExp(industry.keywords.source, "gi"))?.length ?? 0;
    if (hits && (!best || hits > best.hits)) best = { industry, hits };
  }
  return best?.industry ?? null;
}

export function industryByKey(key: string): Industry {
  const found = INDUSTRIES.find((i) => i.key === key);
  if (!found) throw new Error(`Unbekannte Branche ${key}`);
  return found;
}

/**
 * Dynamische Umverteilung: Kontingente erschöpfter Branchen (kein Vorrat
 * mehr oder zu geringe Ausbeute) gehen anteilig an Branchen mit Vorrat.
 * Das Total bleibt immer beim Tagesziel; es wird nichts künstlich aufgefüllt.
 */
export function redistributeQuotas(
  base: Record<string, number>,
  delivered: Record<string, number>,
  exhausted: Set<string>,
): Record<string, number> {
  const quotas = { ...base };
  let freed = 0;
  for (const key of Object.keys(quotas)) {
    if (exhausted.has(key)) {
      const keep = Math.min(quotas[key], delivered[key] ?? 0);
      freed += quotas[key] - keep;
      quotas[key] = keep;
    }
  }
  const open = Object.keys(quotas).filter((k) => !exhausted.has(k));
  if (!freed || !open.length) return quotas;
  const weight = open.reduce((s, k) => s + base[k], 0);
  let given = 0;
  open.forEach((k, idx) => {
    const share = idx === open.length - 1 ? freed - given : Math.floor((freed * base[k]) / weight);
    quotas[k] += share;
    given += share;
  });
  return quotas;
}

/** Ausdrücklich ausgeschlossene Organisationen (zusätzlich zu Konfiguration). */
export const HARD_EXCLUSIONS = ["Däster-Schild Stiftung"];

export const CONTACT_STATUS = "Nicht kontaktiert – keine Versandfreigabe";
export const PRICE_CHF = 650;
/** Promotion lief am 30.11.2026 ab und darf nicht mehr verwendet werden. */
export const EXPIRED_PROMO_UNTIL = "2026-11-30";
