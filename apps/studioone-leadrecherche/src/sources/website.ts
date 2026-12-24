// Offizielle Unternehmenswebsite finden und als zugehörig bestätigen.
// Domainkandidaten werden aus dem Registernamen gebildet; zählt nur, wenn
// die Seite selbst Firmenname UND (UID oder PLZ/Ort) belegt. Keine Suchmaschine,
// keine kostenpflichtige API.
import type { PoliteHttp, FetchResult } from "../http.js";
import { foldUmlauts, normalizeCompany, registrableDomain, hostOf } from "../normalize.js";
import { htmlToText } from "../safety.js";

const STOP = new Set([
  "ag", "gmbh", "sa", "sarl", "sagl", "und", "the", "de", "la", "le", "du", "des", "der", "die", "das", "von", "fur", "fuer",
  "schweiz", "suisse", "swiss", "co", "kg", "genossenschaft", "holding", "group", "gruppe", "solothurn", "bern", "biel", "olten",
  "aarau", "grenchen", "burgdorf", "langenthal", "mit", "zur", "zum", "et", "cie", "filiale", "zweigniederlassung",
]);

export function nameTokens(name: string): string[] {
  return foldUmlauts(normalizeCompany(name)).split(" ").filter((t) => t.length >= 2 && !STOP.has(t));
}

/** Kandidaten wie «muster-bau.ch», «musterbau.ch», «muster.ch». */
export function domainCandidates(name: string, locality = ""): string[] {
  const tokens = nameTokens(name).map((t) => t.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  if (!tokens.length) return [];
  const out: string[] = [];
  const push = (label: string) => {
    if (label.length >= 3 && label.length <= 40 && !out.includes(`${label}.ch`)) out.push(`${label}.ch`);
  };
  const first3 = tokens.slice(0, 3);
  push(first3.join(""));
  push(first3.join("-"));
  if (tokens.length >= 2) {
    push(tokens.slice(0, 2).join(""));
    push(tokens.slice(0, 2).join("-"));
  }
  if (tokens[0].length >= 5) push(tokens[0]);
  const loc = foldUmlauts(locality.toLowerCase()).replace(/[^a-z]/g, "");
  if (loc && tokens[0].length >= 4) push(`${tokens[0]}-${loc}`);
  return out.slice(0, 6);
}

export interface WebsiteMatch {
  url: string;
  domain: string;
  evidence: string;
  homepage: FetchResult;
}

/** Bestätigt Zugehörigkeit über Name + (UID oder PLZ/Ort) auf der Seite. */
export function pageBelongsTo(
  text: string,
  company: { name: string; uid: string; zip: string; locality: string },
): string | null {
  const plain = foldUmlauts(text.toLowerCase());
  const tokens = nameTokens(company.name);
  if (!tokens.length) return null;
  const nameHit = tokens.filter((t) => plain.includes(t)).length >= Math.min(tokens.length, 2);
  if (!nameHit) return null;
  const uidDigits = company.uid.replace(/\D/g, "");
  if (uidDigits && plain.replace(/[^0-9]/g, " ").replace(/\s+/g, "").includes(uidDigits)) return "UID auf der Website";
  if (uidDigits && new RegExp(uidDigits.replace(/(\d{3})(\d{3})(\d{3})/, "$1\\D?$2\\D?$3")).test(plain)) return "UID auf der Website";
  if (company.zip && plain.includes(company.zip) && company.locality && plain.includes(foldUmlauts(company.locality.toLowerCase().split(" ")[0]))) {
    return `Firmenname und ${company.zip} ${company.locality} auf der Website`;
  }
  return null;
}

const IMPRESSUM_PATHS = ["/impressum", "/kontakt", "/de/impressum", "/de/kontakt"];

export async function findWebsite(
  http: PoliteHttp,
  company: { name: string; uid: string; zip: string; locality: string; website?: string },
  maxCandidates = 4,
): Promise<{ match: WebsiteMatch | null; tried: string[] }> {
  const tried: string[] = [];
  const candidates = company.website
    ? [hostOf(company.website)]
    : domainCandidates(company.name, company.locality).slice(0, maxCandidates);
  for (const domain of candidates) {
    if (!domain) continue;
    tried.push(domain);
    const bare = domain.replace(/^www\./, "");
    let home = await safeGet(http, `https://${bare}/`);
    if (home.blockedReason || !home.text) home = await safeGet(http, `https://www.${bare}/`);
    if (home.blockedReason || !home.text) continue;
    const finalDomain = registrableDomain(hostOf(home.finalUrl));
    const homeText = htmlToText(home.text, 300_000);
    let evidence = pageBelongsTo(homeText, company);
    if (!evidence) {
      for (const path of IMPRESSUM_PATHS) {
        const page = await safeGet(http, `https://${hostOf(home.finalUrl)}${path}`);
        if (page.blockedReason || !page.text) continue;
        evidence = pageBelongsTo(htmlToText(page.text, 300_000), company);
        if (evidence) break;
      }
    }
    if (evidence) {
      return { match: { url: home.finalUrl, domain: finalDomain, evidence, homepage: home }, tried };
    }
  }
  return { match: null, tried };
}

/** Netzwerkfehler einer einzelnen Firmenwebsite gelten als «nicht erreichbar», nicht als Laufabbruch. */
export async function safeGet(http: PoliteHttp, url: string): Promise<FetchResult> {
  try {
    return await http.getText(url);
  } catch (error) {
    return { url, finalUrl: url, status: 0, text: "", contentType: "", blockedReason: `Nicht erreichbar: ${(error as Error).message}` };
  }
}
