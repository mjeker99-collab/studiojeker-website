// Höflicher, abgesicherter Abruf öffentlicher Seiten:
// nur HTTPS, keine internen Netze, robots.txt, Ratenlimit je Host,
// Retry mit exponentiellem Backoff, Grössen- und Zeitlimit.
import { assertPublicHttpsUrl, robotsAllows, type HostLookup, defaultLookup } from "./safety.js";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const USER_AGENT =
  "StudioONE-Leadrecherche/2.0 (+https://www.studiojeker.ch; respektiert robots.txt)";
const ROBOTS_AGENT = "studioone-leadrecherche";

export interface FetchResult {
  url: string;
  finalUrl: string;
  status: number;
  text: string;
  contentType: string;
  blockedReason?: string;
}

export interface HttpOptions {
  fetchImpl?: FetchLike;
  lookupHost?: HostLookup;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  maxBytes?: number;
  timeoutMs?: number;
  retries?: number;
  now?: () => number;
}

export class TransientError extends Error {}

export class PoliteHttp {
  private lastByHost = new Map<string, number>();
  private robotsByHost = new Map<string, Promise<string | null>>();
  private queueByHost = new Map<string, Promise<void>>();
  readonly fetchImpl: FetchLike;
  readonly lookupHost: HostLookup;
  readonly sleep: (ms: number) => Promise<void>;
  readonly minIntervalMs: number;
  readonly maxBytes: number;
  readonly timeoutMs: number;
  readonly retries: number;
  readonly now: () => number;
  requests = 0;

  constructor(options: HttpOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
    this.lookupHost = options.lookupHost ?? defaultLookup;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.minIntervalMs = options.minIntervalMs ?? 1500;
    this.maxBytes = options.maxBytes ?? 1_500_000;
    this.timeoutMs = options.timeoutMs ?? 12_000;
    this.retries = options.retries ?? 2;
    this.now = options.now ?? (() => Date.now());
  }

  /** Serialisiert Anfragen je Host und hält den Mindestabstand ein. */
  private async throttle(host: string): Promise<void> {
    const previous = this.queueByHost.get(host) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    this.queueByHost.set(host, previous.then(() => mine));
    await previous;
    const last = this.lastByHost.get(host) ?? 0;
    const wait = last + this.minIntervalMs - this.now();
    if (wait > 0) await this.sleep(wait);
    this.lastByHost.set(host, this.now());
    release();
  }

  private async raw(url: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<Response> {
    const host = new URL(url).host;
    await this.throttle(host);
    this.requests += 1;
    return this.fetchImpl(url, {
      redirect: "manual",
      ...init,
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "de-CH,de;q=0.9", ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async robots(origin: URL): Promise<string | null> {
    const key = origin.host;
    if (!this.robotsByHost.has(key)) {
      this.robotsByHost.set(
        key,
        (async () => {
          try {
            const res = await this.raw(`https://${origin.host}/robots.txt`);
            if (res.status >= 400 && res.status < 500) return ""; // keine robots.txt = erlaubt
            if (!res.ok) return null; // Serverfehler: vorsichtshalber nicht abrufen
            return (await res.text()).slice(0, 200_000);
          } catch {
            return null;
          }
        })(),
      );
    }
    return this.robotsByHost.get(key)!;
  }

  /**
   * Ruft eine öffentliche Textseite ab. Weiterleitungen werden höchstens
   * dreimal und nur auf öffentliche HTTPS-Adressen verfolgt.
   */
  async getText(rawUrl: string, options: { ignoreRobots?: boolean } = {}): Promise<FetchResult> {
    let current = rawUrl;
    for (let hop = 0; hop < 4; hop += 1) {
      let url: URL;
      try {
        url = await assertPublicHttpsUrl(current, this.lookupHost);
      } catch (error) {
        return blocked(rawUrl, current, (error as Error).message);
      }
      if (!options.ignoreRobots) {
        const rules = await this.robots(url);
        if (rules === null) return blocked(rawUrl, current, "robots.txt nicht lesbar, Abruf unterlassen.");
        if (!robotsAllows(rules, url.pathname, ROBOTS_AGENT)) return blocked(rawUrl, current, "robots.txt untersagt diesen Pfad.");
      }
      const response = await this.withRetry(() => this.raw(url.toString(), { headers: { Accept: "text/html,application/xhtml+xml,text/plain" } }));
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return blocked(rawUrl, current, "Weiterleitung ohne Ziel.");
        current = new URL(location, url).toString().replace(/^http:/, "https:");
        continue;
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok) {
        return { url: rawUrl, finalUrl: url.toString(), status: response.status, text: "", contentType, blockedReason: `HTTP ${response.status}` };
      }
      if (!/text\/html|text\/plain|application\/xhtml/.test(contentType)) {
        return { url: rawUrl, finalUrl: url.toString(), status: response.status, text: "", contentType, blockedReason: "Kein Textinhalt." };
      }
      const text = await readLimited(response, this.maxBytes);
      return { url: rawUrl, finalUrl: url.toString(), status: response.status, text, contentType };
    }
    return blocked(rawUrl, current, "Zu viele Weiterleitungen.");
  }

  /** POST an eine veröffentlichte API (z. B. LINDAS SPARQL). */
  async postForm(url: string, body: string, accept: string, timeoutMs = 90_000): Promise<{ status: number; text: string }> {
    // SPARQL-Abfragen über das ganze Handelsregister brauchen deutlich länger als eine Webseite.
    const response = await this.withRetry(() =>
      this.raw(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: accept },
          body,
        },
        timeoutMs,
      ),
    );
    return { status: response.status, text: await readLimited(response, 20_000_000) };
  }

  /** Retry mit exponentiellem Backoff bei 429/5xx und Netzfehlern. */
  async withRetry(call: () => Promise<Response>): Promise<Response> {
    let attempt = 0;
    for (;;) {
      try {
        const response = await call();
        if ((response.status === 429 || response.status >= 500) && attempt < this.retries) {
          const retryAfter = Number(response.headers.get("retry-after"));
          await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : backoff(attempt));
          attempt += 1;
          continue;
        }
        return response;
      } catch (error) {
        if (attempt >= this.retries) throw new TransientError((error as Error).message || "Netzwerkfehler");
        await this.sleep(backoff(attempt));
        attempt += 1;
      }
    }
  }
}

export function backoff(attempt: number): number {
  return Math.min(60_000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 250);
}

function blocked(url: string, finalUrl: string, reason: string): FetchResult {
  return { url, finalUrl, status: 0, text: "", contentType: "", blockedReason: reason };
}

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}
