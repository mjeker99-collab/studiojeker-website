import { providerOverride } from "./provider-override";
/**
 * Claude (Anthropic Messages API) als Textanbieter für StudioONE.
 *
 * Die bestehenden Aufrufer bauen Anfragen im Format der OpenAI-Responses-API
 * und lesen Antworten in diesem Format. Damit nicht jeder Assistent einzeln
 * umgebaut werden muss, übersetzt dieser Adapter beide Richtungen:
 *   Responses-Anfrage  → Messages-Anfrage (Claude)
 *   Messages-Antwort   → Responses-ähnliche Antwort (output_text, web_search_call, url_citation)
 *
 * Bildgenerierung bleibt bei OpenAI (Claude erzeugt keine Bilder).
 */

export type AiTextProvider = "anthropic" | "openai";

export const ANTHROPIC_DEFAULT_TEXT_MODEL = "claude-sonnet-5-5";
export const ANTHROPIC_API_VERSION = "2023-06-01";
/** Server-Tool für die Websuche (Abrechnung pro Suche durch Anthropic). */
export const ANTHROPIC_WEB_SEARCH_TOOL = "web_search_20250305";

export function textProvider(
  env: NodeJS.ProcessEnv = process.env,
): AiTextProvider {
  // Die Wahl in den Einstellungen gilt vor dem Serverstandard AI_TEXT_PROVIDER.
  const chosen = env === process.env ? providerOverride() : null;
  if (chosen) return chosen;
  return (env.AI_TEXT_PROVIDER || "").trim().toLowerCase() === "anthropic"
    ? "anthropic"
    : "openai";
}

export class AnthropicFailure extends Error {
  constructor(
    public uncertain: boolean,
    message: string,
  ) {
    super(message);
  }
}

type ResponsesContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail?: string };

type ResponsesMessage = {
  role: "user" | "assistant";
  content: string | ResponsesContentPart[];
};

export interface ResponsesBody {
  model: string;
  instructions?: string;
  input: string | ResponsesMessage[];
  max_output_tokens?: number;
  tools?: { type: string }[];
  max_tool_calls?: number;
  text?: {
    format?: { type?: string; name?: string; schema?: unknown };
  };
  [key: string]: unknown;
}

type AnthropicBlock =
  | {
      type: "text";
      text: string;
      citations?: { type?: string; url?: string; title?: string }[];
    }
  | { type: "thinking" | "redacted_thinking"; [key: string]: unknown }
  | { type: "server_tool_use"; id: string; name: string; input?: unknown }
  | {
      type: "web_search_tool_result";
      tool_use_id: string;
      content:
        | { type?: string; url?: string; title?: string; error_code?: string }[]
        | { type?: string; error_code?: string };
    }
  | { type: string; [key: string]: unknown };

export interface AnthropicMessageResponse {
  id?: string;
  content?: AnthropicBlock[];
  stop_reason?: string | null;
  usage?: Record<string, unknown>;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/* ---------- Anfrage übersetzen ---------- */

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  "$schema",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
]);

/**
 * Entfernt JSON-Schema-Schlüsselwörter, die Claudes strukturierte Ausgabe nicht
 * unterstützt. Längen- und Zahlengrenzen prüfen die Aufrufer weiterhin mit Zod.
 */
export function sanitizeSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(sanitizeSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(
    schema as Record<string, unknown>,
  )) {
    if (UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;
    if (key === "minItems" && typeof value === "number" && value > 1) continue;
    if (
      key === "properties" &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      out[key] = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([name, sub]) => [
          name,
          sanitizeSchema(sub),
        ]),
      );
      continue;
    }
    out[key] = sanitizeSchema(value);
  }
  if (
    out.type === "object" &&
    out.properties &&
    out.additionalProperties === undefined
  )
    out.additionalProperties = false;
  return out;
}

function dataUrlToImage(url: string) {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/s.exec(url);
  if (!match)
    throw new AnthropicFailure(
      false,
      "Bildreferenz hat ein nicht unterstütztes Format.",
    );
  return {
    type: "image" as const,
    source: { type: "base64" as const, media_type: match[1], data: match[2] },
  };
}

function toAnthropicContent(content: ResponsesMessage["content"]) {
  if (typeof content === "string")
    return [{ type: "text" as const, text: content }];
  return content.map((part) =>
    part.type === "input_image"
      ? dataUrlToImage(part.image_url)
      : { type: "text" as const, text: part.text },
  );
}

type AnthropicMessage = { role: "user" | "assistant"; content: unknown[] };

/** Claude verlangt abwechselnde Rollen, beginnend mit «user». */
export function toAnthropicMessages(
  input: ResponsesBody["input"],
): AnthropicMessage[] {
  const raw: ResponsesMessage[] =
    typeof input === "string" ? [{ role: "user", content: input }] : input;
  const merged: AnthropicMessage[] = [];
  for (const message of raw) {
    const content = toAnthropicContent(message.content).filter(
      (c) => c.type !== "text" || (c as { text: string }).text.trim() !== "",
    );
    if (!content.length) continue;
    const last = merged[merged.length - 1];
    if (last && last.role === message.role) last.content.push(...content);
    else merged.push({ role: message.role, content: [...content] });
  }
  if (!merged.length || merged[0].role !== "user")
    merged.unshift({
      role: "user",
      content: [{ type: "text", text: "Bitte fortfahren." }],
    });
  if (merged[merged.length - 1].role !== "user")
    merged.push({
      role: "user",
      content: [{ type: "text", text: "Bitte antworte jetzt." }],
    });
  return merged;
}

export function wantsWebSearch(body: ResponsesBody) {
  return !!body.tools?.some(
    (t) => t.type === "web_search" || t.type === "web_search_preview",
  );
}

export function buildAnthropicRequest(body: ResponsesBody) {
  const webSearch = wantsWebSearch(body);
  const format = body.text?.format;
  const jsonSchema =
    format?.type === "json_schema" && format.schema
      ? sanitizeSchema(format.schema)
      : null;
  let system = body.instructions || "";
  // Strukturierte Ausgabe und Websuche (mit Zitaten) werden nicht kombiniert:
  // bei Recherche steht das Schema im Systemtext und das JSON wird aus der Antwort gelesen.
  if (jsonSchema && webSearch)
    system +=
      "\n\nFühre zuerst die nötigen Websuchen aus. Antworte danach ausschliesslich mit genau einem JSON-Objekt, das diesem JSON-Schema entspricht – ohne Markdown, ohne Codeblock, ohne Text davor oder danach:\n" +
      JSON.stringify(jsonSchema);
  return {
    model: body.model,
    max_tokens: Math.max(256, Math.min(body.max_output_tokens ?? 4096, 64000)),
    ...(system ? { system } : {}),
    messages: toAnthropicMessages(body.input),
    ...(webSearch
      ? {
          tools: [
            {
              type: ANTHROPIC_WEB_SEARCH_TOOL,
              name: "web_search",
              max_uses: Math.max(1, Math.min(body.max_tool_calls ?? 5, 10)),
            },
          ],
        }
      : {}),
    ...(jsonSchema && !webSearch
      ? {
          output_config: {
            format: { type: "json_schema", schema: jsonSchema },
          },
        }
      : {}),
  };
}

/* ---------- Antwort übersetzen ---------- */

/** Liest ein JSON-Objekt aus Freitext (z. B. nach einer Websuche). */
export function extractJsonObject(text: string): string {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    /* weiter unten suchen */
  }
  // Letztes vollständiges Objekt von hinten suchen.
  for (
    let end = candidate.lastIndexOf("}");
    end >= 0;
    end = candidate.lastIndexOf("}", end - 1)
  ) {
    let depth = 0;
    let inString = false;
    for (let i = end; i >= 0; i--) {
      const ch = candidate[i];
      if (ch === '"' && candidate[i - 1] !== "\\") inString = !inString;
      if (inString) continue;
      if (ch === "}") depth++;
      else if (ch === "{" && --depth === 0) {
        const slice = candidate.slice(i, end + 1);
        try {
          JSON.parse(slice);
          return slice;
        } catch {
          break;
        }
      }
    }
  }
  return candidate;
}

export function toResponsesShape(
  message: AnthropicMessageResponse,
  options: { extractJson: boolean },
) {
  const output: Record<string, unknown>[] = [];
  const parts: {
    type: "output_text";
    text: string;
    annotations: { type: string; url: string; title?: string }[];
  }[] = [];
  for (const block of message.content || []) {
    if (block.type === "web_search_tool_result") {
      const content = (block as { content: unknown }).content;
      const results = Array.isArray(content) ? content : [];
      output.push({
        type: "web_search_call",
        status: Array.isArray(content) ? "completed" : "failed",
        action: {
          sources: results
            .filter((r: { url?: string }) => typeof r.url === "string")
            .map((r: { url?: string; title?: string }) => ({
              url: r.url!,
              title: r.title,
            })),
        },
      });
    } else if (block.type === "text") {
      const b = block as Extract<AnthropicBlock, { type: "text" }>;
      parts.push({
        type: "output_text",
        text: b.text,
        annotations: (b.citations || [])
          .filter((c) => typeof c.url === "string")
          .map((c) => ({ type: "url_citation", url: c.url!, title: c.title })),
      });
    }
  }
  if (options.extractJson && parts.length) {
    const joined = parts.map((p) => p.text).join("");
    const annotations = parts.flatMap((p) => p.annotations);
    parts.splice(0, parts.length, {
      type: "output_text",
      text: extractJsonObject(joined),
      annotations,
    });
  }
  output.push({
    type: "message",
    role: "assistant",
    status: "completed",
    content: parts,
  });
  const stop = message.stop_reason;
  return {
    id: message.id,
    provider: "anthropic",
    status:
      stop === "end_turn" || stop === "stop_sequence"
        ? "completed"
        : "incomplete",
    stop_reason: stop,
    output,
    usage: message.usage || {},
  };
}

/* ---------- Fehlermeldung ---------- */

/**
 * Verständliche Meldung samt HTTP-Status als Beleg für die Ursache. Der Text des
 * Anbieters kann Kontoangaben enthalten und wird nie angezeigt oder gespeichert.
 */
export function anthropicErrorMessage(status: number, body = "") {
  // Für Anwenderinnen ohne Anbietername und ohne technische Codes; der Code
  // bleibt als kurze Fehlernummer für die Betreuung am Schluss.
  const kept = "Es wurde nichts verändert.";
  const code = `(Fehlernummer T${status})`;
  if (status === 401 || status === 403)
    return `Die KI ist im Moment nicht verfügbar, weil ihr Zugang auf dem Server nicht stimmt. ${kept} Bitte die Betreuung informieren. ${code}`;
  if (status === 402 || (status === 400 && /credit balance/i.test(body)))
    return `Das KI-Guthaben ist aufgebraucht. ${kept} Bitte die Betreuung informieren. ${code}`;
  if (status === 404)
    return `Die eingestellte KI ist nicht verfügbar. ${kept} Bitte die Betreuung informieren. ${code}`;
  if (status === 413)
    return `Der Auftrag ist zu gross. ${kept} Bitte mit weniger Bildern oder kürzerem Text versuchen. ${code}`;
  if (status === 429)
    return `Die KI ist gerade ausgelastet. ${kept} Bitte in einigen Minuten nochmals versuchen. ${code}`;
  if (status >= 500)
    return `Die KI ist gerade nicht erreichbar. ${kept} Ob Kosten entstanden sind, ist unklar; es wird nichts automatisch wiederholt. ${code}`;
  return `Die KI konnte den Auftrag nicht verarbeiten. ${kept} Es wird nichts automatisch wiederholt. ${code}`;
}

/* ---------- Aufruf ---------- */

export async function anthropicResponses(
  body: ResponsesBody,
  options: { apiKey: string; fetchImpl?: FetchLike; timeoutMs?: number },
) {
  // Copied keys often carry a trailing space or line break, which Anthropic rejects with 401.
  const apiKey = options.apiKey.trim();
  if (!apiKey)
    throw new AnthropicFailure(
      false,
      "Claude ist nicht verbunden: ANTHROPIC_API_KEY fehlt.",
    );
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const request = buildAnthropicRequest(body);
  const extractJson = !!(
    body.text?.format?.type === "json_schema" && wantsWebSearch(body)
  );
  const deadline = Date.now() + (options.timeoutMs ?? 95_000);
  let requestId: string | null = null;
  const content: AnthropicBlock[] = [];
  const usage: Record<string, number> = {};
  let last: AnthropicMessageResponse = {};
  // «pause_turn»: Claude hat eine lange Websuche unterbrochen und wird fortgesetzt.
  for (let round = 0; round < 3; round++) {
    const remaining = deadline - Date.now();
    if (remaining <= 1000)
      throw new AnthropicFailure(
        true,
        "KI-Verbindung: Zeitlimit erreicht. Ergebnis/Kosten unklar; keine automatische Wiederholung.",
      );
    let response: Response;
    try {
      response = await fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_API_VERSION,
          "content-type": "application/json",
        },
        body: JSON.stringify(
          round === 0
            ? request
            : {
                ...request,
                messages: [...request.messages, { role: "assistant", content }],
              },
        ),
        signal: AbortSignal.timeout(remaining),
      });
    } catch {
      throw new AnthropicFailure(
        true,
        "KI-Verbindung unterbrochen oder Zeitlimit erreicht. Ergebnis/Kosten unklar; keine automatische Wiederholung.",
      );
    }
    requestId = response.headers.get("request-id") ?? requestId;
    if (!response.ok)
      throw new AnthropicFailure(
        response.status >= 500,
        anthropicErrorMessage(
          response.status,
          await response.text().catch(() => ""),
        ),
      );
    last = (await response.json()) as AnthropicMessageResponse;
    content.push(...(last.content || []));
    for (const [key, value] of Object.entries(last.usage || {}))
      if (typeof value === "number") usage[key] = (usage[key] || 0) + value;
    if (last.stop_reason !== "pause_turn") break;
  }
  return {
    data: toResponsesShape({ ...last, content, usage }, { extractJson }),
    requestId,
  };
}
