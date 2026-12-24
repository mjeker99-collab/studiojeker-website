// Stufe A, Quelle 1: Zefix (Zentraler Firmenindex) als Open Government Data
// über den LINDAS-SPARQL-Endpunkt des Bundes.
// Nutzungsbedingungen: opendata.swiss «Freie Nutzung. Quellenangabe ist
// Pflicht» (LINDAS TermsOfUse/Provide-the-Source). Es wird die veröffentlichte
// Maschinenschnittstelle verwendet, eine Abfrage zur Zeit, mit Ratenlimit.
import type { PoliteHttp } from "../http.js";
import { CANTON_BFS, REGIONS, regionForZip, type Region } from "../domain.js";

export const LINDAS_ENDPOINT = "https://register.ld.admin.ch/query";
export const ZEFIX_GRAPH = "https://lindas.admin.ch/foj/zefix";
export const ZEFIX_ATTRIBUTION = "Quelle: Zefix – Zentraler Firmenindex, Eidg. Amt für das Handelsregister, via LINDAS";
const LEGAL_FORM_BASE = "https://ld.admin.ch/ech/97/legalforms/";

/** Rechtsformen mit typischerweise angestellten Mitarbeitenden (eCH-0097). */
export const EMPLOYER_LEGAL_FORMS: Record<string, string> = {
  "0103": "Kollektivgesellschaft",
  "0104": "Kommanditgesellschaft",
  "0106": "AG",
  "0107": "GmbH",
  "0108": "Genossenschaft",
};

const PASSIVE_STRICT = /beteiligung|holding|vermögensverwaltung|vorsorge|pensionskasse|wohlfahrt|stockwerkeigentümergemeinschaft/i;
const PROPERTY = /immobilien|liegenschaft|grundstück/i;
/** Aktive Immobiliendienstleister (Bewirtschaftung, Vermittlung, Entwicklung) gehören zur Branche Immobilienwirtschaft. */
const PROPERTY_ACTIVE = /bewirtschaftung|verwaltung von (immobilien|liegenschaften) für dritte|vermittlung|makler|vermarktung|immobilienentwicklung|projektentwicklung|immobiliendienstleist|immobilientreuhand|schätzung|bewertung/i;
export function isPassive(name: string, purpose: string): boolean {
  const text = `${name} ${purpose.slice(0, 200)}`;
  return PASSIVE_STRICT.test(name) || PASSIVE_STRICT.test(purpose.slice(0, 140)) || (PROPERTY.test(text) && !PROPERTY_ACTIVE.test(text));
}
/** Version der Filterregeln; ändert sie, wird der Zefix-Vorrat von vorne nachgelesen (bestehende Firmen bleiben). */
export const ZEFIX_FILTER_VERSION = 2;
const LIQUIDATION = /\bin liquidation\b|\bi\.\s?l\.$/i;

export interface ZefixEntry {
  ehraId: number;
  uid: string;
  name: string;
  legalForm: string;
  purpose: string;
  street: string;
  zip: string;
  locality: string;
  region: Region;
  sourceUrl: string;
}

export interface ZefixPage {
  entries: ZefixEntry[];
  skipped: number;
  nextBelow: number | null;
  exhausted: boolean;
}

/** Eine Seite je Kanton, absteigend nach EHRA-Nummer (Keyset-Paginierung). */
export function buildZefixQuery(canton: Region["canton"], below: number | null, limit: number): string {
  const [first, last] = CANTON_BFS[canton];
  const forms = Object.keys(EMPLOYER_LEGAL_FORMS).map((f) => `<${LEGAL_FORM_BASE}${f}>`).join(" ");
  const zipFilter = REGIONS.filter((r) => r.canton === canton)
    .flatMap((r) => r.zip.map(([a, b]) => `(?zipNum >= ${a} && ?zipNum <= ${b})`))
    .join(" || ");
  return `PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
PREFIX schema: <http://schema.org/>
PREFIX admin: <https://schema.ld.admin.ch/>
SELECT ?company ?name ?form ?purpose ?street ?zip ?city ?uid WHERE { GRAPH <${ZEFIX_GRAPH}> {
  VALUES ?form { ${forms} }
  ?company a admin:ZefixOrganisation ; schema:legalName ?name ; schema:additionalType ?form ;
    admin:municipality ?municipality ; schema:address ?address .
  ?address schema:postalCode ?zip .
  OPTIONAL { ?address schema:addressLocality ?city }
  OPTIONAL { ?address schema:streetAddress ?street }
  OPTIONAL { ?company schema:description ?purpose }
  OPTIONAL { ?company schema:identifier ?uidNode . ?uidNode schema:name "CompanyUID" ; schema:value ?uid . }
  BIND(xsd:integer(STRAFTER(STR(?municipality), "municipality/")) AS ?bfs)
  FILTER(?bfs >= ${first} && ?bfs <= ${last})
  BIND(xsd:integer(?zip) AS ?zipNum)
  FILTER(${zipFilter})
  BIND(xsd:integer(STRAFTER(STR(?company), "/company/")) AS ?ehra)
  ${below === null ? "" : `FILTER(?ehra < ${Math.floor(below)})`}
} } ORDER BY DESC(?ehra) LIMIT ${Math.floor(limit)}`;
}

type Binding = Record<string, { value: string } | undefined>;

export function parseZefixBindings(json: string, limit: number): ZefixPage {
  const payload = JSON.parse(json) as { results?: { bindings?: Binding[] } };
  const bindings = payload.results?.bindings ?? [];
  const byId = new Map<number, ZefixEntry>();
  let skipped = 0;
  let lowest: number | null = null;
  for (const b of bindings) {
    const companyUri = b.company?.value ?? "";
    const ehraId = Number(/\/company\/(\d+)$/.exec(companyUri)?.[1]);
    if (!Number.isSafeInteger(ehraId) || ehraId <= 0) continue;
    lowest = lowest === null ? ehraId : Math.min(lowest, ehraId);
    if (byId.has(ehraId)) continue;
    const name = (b.name?.value ?? "").trim();
    const purpose = (b.purpose?.value ?? "").trim();
    const zip = (b.zip?.value ?? "").trim();
    const region = regionForZip(zip);
    const formCode = /\/(\d{4})$/.exec(b.form?.value ?? "")?.[1] ?? "";
    if (!name || !region || LIQUIDATION.test(name) || isPassive(name, purpose)) {
      skipped += 1;
      continue;
    }
    byId.set(ehraId, {
      ehraId,
      uid: formatUid(b.uid?.value ?? ""),
      name,
      legalForm: EMPLOYER_LEGAL_FORMS[formCode] ?? "",
      purpose,
      street: (b.street?.value ?? "").trim(),
      zip,
      locality: (b.city?.value ?? "").trim(),
      region,
      sourceUrl: companyUri.replace(/^http:/, "https:"),
    });
  }
  return {
    entries: [...byId.values()],
    skipped,
    nextBelow: lowest,
    exhausted: bindings.length < limit,
  };
}

export function formatUid(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 9) return "";
  return `CHE-${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
}

export async function fetchZefixPage(
  http: PoliteHttp,
  canton: Region["canton"],
  below: number | null,
  limit = 500,
): Promise<ZefixPage> {
  const query = buildZefixQuery(canton, below, limit);
  const result = await http.postForm(LINDAS_ENDPOINT, `query=${encodeURIComponent(query)}`, "application/sparql-results+json");
  if (result.status !== 200) {
    throw new Error(`LINDAS/Zefix antwortet mit HTTP ${result.status}.`);
  }
  return parseZefixBindings(result.text, limit);
}
