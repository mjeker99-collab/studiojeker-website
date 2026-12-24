// Fachliche Stammdaten: Zielregionen, Branchen-Kontingente, Ausschlüsse.

export interface Region {
  key: string;
  label: string;
  /** Inklusive PLZ-Bereiche (Schweizer Post). */
  zip: [number, number][];
  canton: "SO" | "BE" | "AG";
}

/**
 * Acht regionale Rechercheagenten gemäss Auftrag. Zuordnung über die
 * offizielle Zefix-Adresse (PLZ). Reihenfolge zählt: der erste Treffer gilt.
 */
export const REGIONS: Region[] = [
  { key: "grenchen", label: "Grenchen und Umgebung", canton: "SO", zip: [[2540, 2545]] },
  { key: "solothurn", label: "Solothurn und Wasseramt", canton: "SO", zip: [[4500, 4589]] },
  { key: "olten", label: "Olten und Gäu", canton: "SO", zip: [[4600, 4665], [4702, 4703]] },
  { key: "biel", label: "Biel und Seeland", canton: "BE", zip: [[2500, 2505], [2532, 2539], [2546, 2577], [3250, 3294]] },
  { key: "bern", label: "Bern und Umgebung", canton: "BE", zip: [[3000, 3099], [3110, 3115], [3172, 3178]] },
  { key: "burgdorf", label: "Burgdorf und Emmental", canton: "BE", zip: [[3400, 3465], [3534, 3556]] },
  { key: "langenthal", label: "Langenthal und Oberaargau", canton: "BE", zip: [[4900, 4955], [3360, 3368]] },
  { key: "aarau", label: "Aarau und Umgebung", canton: "AG", zip: [[5000, 5046]] },
];

export function regionByKey(key: string): Region | null {
  return REGIONS.find((r) => r.key === key) ?? null;
}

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

/** Leistungen der Studiojeker GmbH (Grundlage für die Kommunikationsideen). */
export const STUDIOJEKER_SERVICES = [
  "Unternehmensfotografie",
  "Produktfotografie",
  "Unternehmensfilme",
  "Produktfilme",
  "Social-Media-Videos",
  "KI-gestützte Contentproduktion",
  "3D-Visualisierungen",
  "Animationen",
  "Architektur- und Immobilienkommunikation",
  "Arbeitgeberkommunikation",
  "Social-Media-Marketing",
] as const;

export interface Industry {
  key: string;
  label: string;
  /** Standardanteil am Tagesziel (Summe aller Branchen = 100). */
  quota: number;
  /** Stichworte für Zefix-Zweck/Firmenname (klein, ohne Umlaut-Normalisierung). */
  keywords: RegExp;
  /** Leistungsbegriffe, die auf der Website belegt sein müssen, mit Anzeigeform. */
  services: [RegExp, string][];
  /** Kommunikationsideen, je Idee mit der Studiojeker-Leistung dahinter. Es werden 2–3 gewählt. */
  ideas: string[];
  /** Konkreter Nutzen für Unternehmen dieser Branche. */
  benefit: string;
}

export const INDUSTRIES: Industry[] = [
  {
    key: "handwerk",
    label: "Handwerk und Gebäudetechnik",
    quota: 15,
    keywords:
      /sanitär|heizung|lüftung|klima|elektroinstall|elektrotechn|schreiner|zimmerei|maler|gipser|dachdeck|spengler|bedachung|gartenbau|metallbau|schlosserei|fenster|küchenbau|bodenbel|plattenleg|haustechnik|gebäudetechnik|storen|kaminfeger|isolation/i,
    services: [
      [/sanitär/i, "Sanitär"], [/heizung/i, "Heizung"], [/lüftung|klima/i, "Lüftung und Klima"],
      [/elektro/i, "Elektroinstallationen"], [/schreiner/i, "Schreinerarbeiten"], [/holzbau|zimmerei/i, "Holzbau"],
      [/maler/i, "Malerarbeiten"], [/gipser/i, "Gipserarbeiten"], [/dach|spengler/i, "Dach und Spenglerei"],
      [/gartenbau|garten/i, "Gartenbau"], [/metallbau|schlosser/i, "Metallbau"], [/küche/i, "Küchenbau"],
      [/photovoltaik|solar/i, "Solaranlagen"], [/umbau|renovation/i, "Umbau und Renovation"], [/fenster/i, "Fenster"],
      [/boden|platten/i, "Boden- und Plattenarbeiten"], [/storen/i, "Storen"],
    ],
    ideas: [
      "Unternehmensfotografie auf Baustellen und in der Werkstatt, die Ihre Fachleute bei der Arbeit zeigt",
      "kurze Social-Media-Videos mit Vorher-nachher-Vergleichen abgeschlossener Aufträge",
      "Arbeitgeberkommunikation mit Porträts von Lernenden und Mitarbeitenden für die Fachkräftesuche",
      "ein Unternehmensfilm, der Qualität und Handwerk in zwei Minuten verständlich macht",
    ],
    benefit: "Kundinnen und Kunden sehen vor der Offertanfrage, wie sorgfältig Sie arbeiten, und Bewerbende erkennen Sie als attraktiven Arbeitgeber.",
  },
  {
    key: "bau",
    label: "Bau und Architektur",
    quota: 10,
    keywords: /bauunternehm|baugeschäft|hochbau|tiefbau|strassenbau|holzbau|maurer|fassaden|architekt|generalunternehm|totalunternehm|bauleitung|bauplanung|baumanagement/i,
    services: [
      [/hochbau/i, "Hochbau"], [/tiefbau|strassenbau/i, "Tiefbau"], [/holzbau/i, "Holzbau"], [/architektur|architekt/i, "Architektur"],
      [/umbau|sanierung|renovation/i, "Umbau und Sanierung"], [/neubau/i, "Neubau"], [/generalunternehm|totalunternehm/i, "Generalunternehmung"],
      [/bauleitung|baumanagement/i, "Bauleitung"], [/fassade/i, "Fassaden"], [/wettbewerb/i, "Wettbewerbe"],
    ],
    ideas: [
      "Architektur- und Immobilienkommunikation mit professionellen Aufnahmen fertiger Objekte",
      "3D-Visualisierungen und Animationen, die Projekte schon vor Baubeginn erlebbar machen",
      "Baustellen-Zeitraffer und kurze Social-Media-Videos zum Projektfortschritt",
      "Unternehmensfotografie für Referenzen, Wettbewerbe und Website",
    ],
    benefit: "Ihre Referenzen überzeugen Bauherrschaften und Jurys, und laufende Projekte bleiben sichtbar, statt erst nach der Übergabe.",
  },
  {
    key: "it",
    label: "IT und Software",
    quota: 12,
    keywords: /software|informatik|it-dienst|it dienst|edv|webentwicklung|programmier|digitalisierung|cloud|cyber|netzwerk|datenverarbeitung|internet|app-entwicklung|ict/i,
    services: [
      [/software/i, "Softwareentwicklung"], [/cloud/i, "Cloud-Lösungen"], [/cyber|sicherheit/i, "IT-Sicherheit"],
      [/netzwerk/i, "Netzwerke"], [/support|helpdesk/i, "IT-Support"], [/web/i, "Webentwicklung"], [/erp/i, "ERP"],
      [/digitalisierung/i, "Digitalisierung"], [/beratung/i, "IT-Beratung"], [/app/i, "App-Entwicklung"],
    ],
    ideas: [
      "Unternehmensfotografie mit Team- und Porträtbildern, die den Menschen hinter der Technik ein Gesicht geben",
      "Animationen und kurze Erklärfilme, die Ihre Lösungen für KMU verständlich machen",
      "KI-gestützte Contentproduktion für eine regelmässige LinkedIn-Serie zu Kundenprojekten",
      "Arbeitgeberkommunikation für die Suche nach Entwicklerinnen und Entwicklern",
    ],
    benefit: "Erklärungsbedürftige Leistungen werden greifbar, und Entscheidende verstehen schneller, warum sie mit Ihnen arbeiten sollten.",
  },
  {
    key: "industrie",
    label: "Industrie und Maschinenbau",
    quota: 12,
    keywords:
      /maschinenbau|maschinen|fertigung|produktion von|herstellung|präzision|mechanik|werkzeug|kunststoff|giesserei|automation|anlagenbau|industrie|apparatebau|feinmechanik|uhrenindustrie|uhren|elektronik|stanz|blechbearbeitung|cnc|oberflächen/i,
    services: [
      [/cnc|zerspan|dreh|fräs/i, "CNC-Bearbeitung"], [/präzision/i, "Präzisionsteile"], [/automation|automatis/i, "Automation"],
      [/anlagenbau|maschinenbau/i, "Maschinen- und Anlagenbau"], [/kunststoff/i, "Kunststofftechnik"], [/blech/i, "Blechbearbeitung"],
      [/elektronik/i, "Elektronik"], [/uhren/i, "Uhrenkomponenten"], [/werkzeug/i, "Werkzeugbau"],
      [/oberfläche|beschicht/i, "Oberflächentechnik"], [/montage/i, "Montage"], [/medizintechnik/i, "Medizintechnik"],
    ],
    ideas: [
      "Unternehmensfotografie aus Produktion und Montage",
      "Produktfilme und 3D-Visualisierungen, die Funktion und Präzision Ihrer Produkte zeigen",
      "ein Unternehmensfilm für Vertrieb, Messen und Recruiting",
      "Arbeitgeberkommunikation mit Einblicken in Technik, Lehre und Fachkräfte",
    ],
    benefit: "Technische Kompetenz wird für Einkauf, Messebesuchende und künftige Fachkräfte auf einen Blick sichtbar.",
  },
  {
    key: "handel",
    label: "Technischer Handel",
    quota: 8,
    keywords: /technischer handel|handel mit (technischen|industrie|maschinen|werkzeug|elektro|baustoff|ersatzteil|geräten|apparaten|komponenten|sanitär|hydraulik|pneumatik)|grosshandel|vertrieb von (technischen|maschinen|werkzeug|apparaten|geräten|komponenten|ersatzteil)|fachhandel|baustoffhandel|werkzeughandel|industriebedarf|befestigungstechnik|ersatzteilhandel/i,
    services: [
      [/handel|vertrieb/i, "technischer Handel"], [/werkzeug/i, "Werkzeuge"], [/ersatzteil/i, "Ersatzteile"], [/lager/i, "Lagerhaltung"],
      [/beratung/i, "Fachberatung"], [/service|wartung/i, "Service und Wartung"], [/onlineshop|shop/i, "Onlineshop"], [/baustoff/i, "Baustoffe"],
    ],
    ideas: [
      "Produktfotografie mit freigestellten Bildern für Katalog und Onlineshop",
      "kurze Produktfilme, die Anwendung und Vorteile in wenigen Sekunden zeigen",
      "Social-Media-Marketing mit Neuheiten und Anwendungstipps für Ihre Kundschaft",
    ],
    benefit: "Gute Produktbilder und kurze Anwendungsvideos senken Rückfragen und verkaufen online wie im Aussendienst.",
  },
  {
    key: "logistik",
    label: "Logistik und Mobilität",
    quota: 8,
    keywords: /transport|logistik|spedition|carrosserie|garage|autohaus|fahrzeug|kurier|umzug|lagerung|mobilität|velo|nutzfahrzeug|taxi|car-?reisen|reisebus/i,
    services: [
      [/transport/i, "Transporte"], [/logistik|lager/i, "Logistik"], [/spedition/i, "Spedition"], [/garage|werkstatt/i, "Werkstatt"],
      [/occasion|neuwagen|fahrzeug/i, "Fahrzeughandel"], [/carrosserie/i, "Carrosserie"], [/umzug/i, "Umzüge"],
      [/velo|e-bike/i, "Velo und E-Bike"], [/kurier/i, "Kurierdienst"],
    ],
    ideas: [
      "Unternehmensfotografie Ihrer Flotte und Ihres Teams im regionalen Umfeld",
      "Social-Media-Videos aus Werkstatt, Lager oder unterwegs",
      "Arbeitgeberkommunikation für die Suche nach Chauffeuren und Fachleuten",
    ],
    benefit: "Ihre Zuverlässigkeit wird sichtbar, und Fahrerinnen, Fahrer und Fachleute finden leichter zu Ihnen.",
  },
  {
    key: "lebensmittel",
    label: "Lebensmittel und Getränke",
    quota: 8,
    keywords: /bäckerei|konditorei|metzgerei|käserei|brauerei|weinbau|weinhandel|weinkellerei|getränke|lebensmittel|nahrungsmittel|confiserie|chocolat|schokolade|molkerei|catering|kaffee|rösterei|brennerei|mosterei|backwaren|fleischwaren|feinkost|spirituosen|teigwaren|gemüsebau|obstbau|mühle/i,
    services: [
      [/brot|bäckerei/i, "Backwaren"], [/konditor|confiserie|patisserie/i, "Confiserie"], [/metzgerei|fleisch/i, "Fleischspezialitäten"],
      [/käse/i, "Käse"], [/bier|brauerei/i, "Bier"], [/wein/i, "Wein"], [/kaffee|rösterei/i, "Kaffee"], [/catering|party/i, "Catering"],
      [/getränk/i, "Getränke"], [/regional/i, "regionale Produkte"],
    ],
    ideas: [
      "Produktfotografie mit appetitlichen Food- und Packshot-Aufnahmen",
      "kurze Produktfilme zur Herstellung und Herkunft Ihrer Produkte",
      "eine saisonale Social-Media-Serie mit Produkten und den Menschen dahinter",
    ],
    benefit: "Herkunft und Handwerk werden spürbar, was Wiederverkäufer, Gastronomie und Endkundschaft gleichermassen überzeugt.",
  },
  {
    key: "dienstleistung",
    label: "B2B-Dienstleistungen",
    quota: 10,
    keywords: /treuhand|beratung|ingenieur|personalvermittlung|reinigung|facility|versicherungsbroker|marketing|druckerei|grafik|vermessung|planung|unternehmensberatung|übersetz|sicherheitsdienst/i,
    services: [
      [/treuhand|buchhaltung/i, "Treuhand"], [/steuer/i, "Steuerberatung"], [/ingenieur/i, "Ingenieurleistungen"],
      [/reinigung/i, "Reinigung"], [/facility|hauswart/i, "Facility Management"], [/personal|stellenvermittlung/i, "Personalvermittlung"],
      [/druck/i, "Druck"], [/beratung/i, "Beratung"], [/vermessung/i, "Vermessung"], [/planung/i, "Planung"],
    ],
    ideas: [
      "Unternehmensfotografie mit Porträt- und Teambildern, die Vertrauen schaffen",
      "ein kurzer Unternehmensfilm zu Ihrem Team und Ihrer Arbeitsweise",
      "KI-gestützte Contentproduktion für regelmässige LinkedIn-Beiträge mit Fachwissen",
    ],
    benefit: "Bei Dienstleistungen entscheidet Vertrauen, und das entsteht, wenn man die Menschen und ihre Arbeitsweise kennt.",
  },
  {
    key: "energie",
    label: "Energie und Cleantech",
    quota: 9,
    keywords: /energie|solar|photovoltaik|wärmepumpe|cleantech|umwelttechnik|recycling|entsorgung|wasserkraft|biogas|elektromobilität|e-mobilität|ladestation|ladeinfrastruktur|energieeffizienz|fernwärme|wärmeverbund|holzenergie|pellets|batteriespeicher|stromspeicher|elektrizitätswerk|minergie/i,
    services: [
      [/photovoltaik|solar/i, "Photovoltaik"], [/wärmepumpe/i, "Wärmepumpen"], [/speicher|batterie/i, "Energiespeicher"],
      [/lade|e-mobil/i, "Ladeinfrastruktur"], [/recycling|entsorgung/i, "Recycling und Entsorgung"], [/energieberatung|effizienz/i, "Energieberatung"],
      [/wasser/i, "Wassertechnik"], [/biogas|holzenergie|fernwärme/i, "erneuerbare Wärme"],
    ],
    ideas: [
      "Unternehmensfotografie realisierter Anlagen mit Bauherrschaften und Team",
      "Animationen, die Funktion und Nutzen einer Anlage einfach erklären",
      "kurze Referenzfilme für Website und Social Media",
    ],
    benefit: "Ihre Projekte werden zu glaubwürdigen Referenzen, die Hauseigentümerschaften und Gemeinden die Entscheidung erleichtern.",
  },
  {
    key: "immobilien",
    label: "Immobilienwirtschaft",
    quota: 8,
    keywords: /immobilienbewirtschaftung|immobilienverwaltung|liegenschaftsverwaltung|immobilienvermittlung|immobilienmakler|maklerdienst|immobilienentwicklung|immobiliendienstleist|immobilientreuhand|immobilienberatung|immobilienschätz|liegenschaftsbewirtschaftung|bauherrenberatung|(bewirtschaftung|vermittlung|verwaltung|vermarktung|entwicklung) von (immobilien|liegenschaften)/i,
    services: [
      [/bewirtschaftung|verwaltung/i, "Bewirtschaftung"], [/vermarktung|verkauf/i, "Vermarktung"], [/vermietung/i, "Vermietung"],
      [/entwicklung/i, "Projektentwicklung"], [/schätzung|bewertung/i, "Immobilienbewertung"], [/erstvermietung/i, "Erstvermietung"],
      [/stockwerkeigentum/i, "Stockwerkeigentum"],
    ],
    ideas: [
      "Architektur- und Immobilienkommunikation mit hochwertigen Objektaufnahmen",
      "3D-Visualisierungen und virtuelle Rundgänge für Projekte vor der Fertigstellung",
      "kurze Objektfilme für Inserate und Social Media",
    ],
    benefit: "Objekte vermarkten sich schneller, wenn Interessierte sie schon vor der Besichtigung gut erleben können.",
  },
];

export const DAILY_TARGET = INDUSTRIES.reduce((sum, i) => sum + i.quota, 0); // 100

/** Version der Branchenzuordnung; bei Änderung wird der Vorrat einmal neu zugeordnet. */
export const CLASSIFIER_VERSION = 2;

/**
 * Branche aus Firmenname und Zefix-Zweck. «B2B-Dienstleistungen» ist Auffangbranche:
 * Wörter wie «Beratung» oder «Planung» stehen in fast jedem Zweck und dürfen eine
 * spezifische Branche (z. B. «Planung von Photovoltaikanlagen») nicht verdrängen.
 */
/** Allgemeine Wörter, die bei einer spezifischen Branche nur halb zählen («Herstellung von Backwaren»). */
const WEAK_WORDS: Record<string, RegExp> = { industrie: /herstellung|produktion von|fertigung|industrie/gi };

export function classifyIndustry(text: string): Industry | null {
  let best: { industry: Industry; hits: number } | null = null;
  let fallback: Industry | null = null;
  for (const industry of INDUSTRIES) {
    const raw = text.match(new RegExp(industry.keywords.source, "gi"))?.length ?? 0;
    const weak = WEAK_WORDS[industry.key] ? (text.match(WEAK_WORDS[industry.key])?.length ?? 0) : 0;
    const hits = raw - weak * 0.5;
    if (hits <= 0) continue;
    if (industry.key === "dienstleistung") {
      fallback = industry;
      continue;
    }
    if (!best || hits > best.hits) best = { industry, hits };
  }
  return best?.industry ?? fallback;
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
