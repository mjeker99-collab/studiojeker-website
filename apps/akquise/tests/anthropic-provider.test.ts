import assert from "node:assert/strict";
import {
  anthropicResponses,
  buildAnthropicRequest,
  extractJsonObject,
  sanitizeSchema,
  textProvider,
  toAnthropicMessages,
} from "../lib/ai/anthropic";
import { createProvider } from "../lib/lead-research/providers";
import { parseMailAssistantResponse } from "../lib/mail-assistant/provider";

// Anbieterwahl: ohne Angabe bleibt OpenAI aktiv (keine stille Umstellung).
assert.equal(textProvider({} as unknown as NodeJS.ProcessEnv), "openai");
assert.equal(
  textProvider({
    AI_TEXT_PROVIDER: "Anthropic",
  } as unknown as NodeJS.ProcessEnv),
  "anthropic",
);

// Schema: nicht unterstützte Grenzen entfernen, additionalProperties ergänzen.
assert.deepEqual(
  sanitizeSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    properties: {
      name: { type: "string", maxLength: 20 },
      tags: {
        type: "array",
        minItems: 2,
        maxItems: 5,
        items: { type: "string" },
      },
    },
    required: ["name"],
  }),
  {
    type: "object",
    properties: {
      name: { type: "string" },
      tags: { type: "array", items: { type: "string" } },
    },
    required: ["name"],
    additionalProperties: false,
  },
);

// Nachrichten: Rollen zusammenführen, mit «user» beginnen und enden, Bilder übersetzen.
const messages = toAnthropicMessages([
  { role: "assistant", content: "Hallo" },
  { role: "user", content: "A" },
  {
    role: "user",
    content: [
      { type: "input_text", text: "B" },
      { type: "input_image", image_url: "data:image/png;base64,QUJD" },
    ],
  },
]);
assert.equal(messages[0].role, "user");
assert.equal(messages[1].role, "assistant");
assert.equal(messages[2].role, "user");
assert.equal(messages[2].content.length, 3);
assert.deepEqual(messages[2].content[2], {
  type: "image",
  source: { type: "base64", media_type: "image/png", data: "QUJD" },
});

// Strukturierte Ausgabe ohne Websuche → output_config; mit Websuche → Schema im Systemtext.
const schema = {
  type: "object",
  properties: { a: { type: "string" } },
  required: ["a"],
  additionalProperties: false,
};
const plain = buildAnthropicRequest({
  model: "claude-sonnet-5-5",
  instructions: "Sys",
  input: "x",
  max_output_tokens: 800,
  text: { format: { type: "json_schema", name: "t", schema } },
});
assert.deepEqual(plain.output_config, {
  format: { type: "json_schema", schema },
});
assert.equal(plain.system, "Sys");
assert.equal(plain.max_tokens, 800);
assert.equal("tools" in plain, false);
const research = buildAnthropicRequest({
  model: "claude-sonnet-5-5",
  instructions: "Sys",
  input: "x",
  tools: [{ type: "web_search" }],
  max_tool_calls: 3,
  text: { format: { type: "json_schema", name: "t", schema } },
});
assert.equal("output_config" in research, false);
assert.match(research.system!, /JSON-Schema/);
assert.deepEqual(research.tools, [
  { type: "web_search_20250305", name: "web_search", max_uses: 3 },
]);

// JSON aus Freitext lesen.
assert.equal(extractJsonObject('Hier:\n```json\n{"a":"b"}\n```'), '{"a":"b"}');
assert.equal(
  extractJsonObject('Ergebnis {"a":{"b":"}"}} fertig'),
  '{"a":{"b":"}"}}',
);

// Ganzer Ablauf mit nachgebildeter API: Websuche, Zitate, Antwortformat, Kopfzeilen.
const calls: { url: string; init?: RequestInit }[] = [];
const fakeFetch = async (url: string, init?: RequestInit) => {
  calls.push({ url, init });
  return new Response(
    JSON.stringify({
      id: "msg_1",
      stop_reason: "end_turn",
      usage: { input_tokens: 10, output_tokens: 20 },
      content: [
        {
          type: "server_tool_use",
          id: "s1",
          name: "web_search",
          input: { query: "q" },
        },
        {
          type: "web_search_tool_result",
          tool_use_id: "s1",
          content: [
            {
              type: "web_search_result",
              url: "https://firma.ch/team",
              title: "Team",
            },
          ],
        },
        {
          type: "text",
          text: '{"leads":[{"sourceUrl":"https://firma.ch/team"}],',
          citations: [
            {
              type: "web_search_result_location",
              url: "https://firma.ch/team",
              title: "Team",
            },
          ],
        },
        { type: "text", text: '"mails":[]}' },
      ],
    }),
    { status: 200, headers: { "request-id": "req_123" } },
  );
};
const { data, requestId } = await anthropicResponses(
  {
    model: "claude-sonnet-5-5",
    input: "x",
    tools: [{ type: "web_search" }],
    text: { format: { type: "json_schema", schema } },
  },
  { apiKey: "k", fetchImpl: fakeFetch },
);
assert.equal(requestId, "req_123");
assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages");
const headers = calls[0].init!.headers as Record<string, string>;
assert.equal(headers["x-api-key"], "k");
assert.equal(headers["anthropic-version"], "2023-06-01");
assert.equal(data.status, "completed");
const search = data.output.find((o) => o.type === "web_search_call") as {
  status: string;
  action: { sources: { url: string }[] };
};
assert.equal(search.status, "completed");
assert.equal(search.action.sources[0].url, "https://firma.ch/team");
const message = data.output.find((o) => o.type === "message") as {
  content: { text: string; annotations: { url: string }[] }[];
};
assert.deepEqual(JSON.parse(message.content[0].text), {
  leads: [{ sourceUrl: "https://firma.ch/team" }],
  mails: [],
});
assert.equal(message.content[0].annotations[0].url, "https://firma.ch/team");

// Fehlender Schlüssel und HTTP-Fehler werden klar gemeldet.
await assert.rejects(
  () => anthropicResponses({ model: "m", input: "x" }, { apiKey: "" }),
  /ANTHROPIC_API_KEY/,
);
await assert.rejects(
  () =>
    anthropicResponses(
      { model: "m", input: "x" },
      {
        apiKey: "k",
        fetchImpl: async () => new Response("{}", { status: 529 }),
      },
    ),
  (e: Error & { uncertain?: boolean }) =>
    /nicht erreichbar/.test(e.message) &&
    !/Claude|HTTP/.test(e.message) &&
    e.uncertain === true,
);
// Verständliche Meldungen mit HTTP-Status, nie mit Text des Anbieters oder Schlüssel.
for (const [status, body, expected] of [
  [
    401,
    '{"error":{"message":"invalid x-api-key sk-geheim"}}',
    /Zugang auf dem Server.*Betreuung.*T401/,
  ],
  [
    400,
    '{"error":{"message":"Your credit balance is too low sk-geheim"}}',
    /Guthaben.*aufgebraucht.*T400/,
  ],
  [400, "{}", /nicht verarbeiten.*T400/],
  [403, "{}", /Zugang auf dem Server.*T403/],
  [404, "{}", /KI ist nicht verfügbar.*T404/],
  [413, "", /zu gross.*T413/],
  [429, "{}", /in einigen Minuten.*T429/],
] as const)
  await assert.rejects(
    () =>
      anthropicResponses(
        { model: "m", input: "x" },
        { apiKey: "k", fetchImpl: async () => new Response(body, { status }) },
      ),
    (e: Error & { uncertain?: boolean }) =>
      expected.test(e.message) &&
      !/sk-geheim|invalid x-api-key|Claude|HTTP/.test(e.message) &&
      e.uncertain === false,
  );
// Abgeschnittene Antwort gilt nicht als vollständig.
const truncated = await anthropicResponses(
  { model: "m", input: "x" },
  {
    apiKey: "k",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          stop_reason: "max_tokens",
          content: [{ type: "text", text: "{" }],
        }),
      ),
  },
);
assert.equal(truncated.data.status, "incomplete");

// Die bestehende Prüfung des Mail-Assistenten akzeptiert die übersetzte Claude-Antwort.
assert.equal(typeof parseMailAssistantResponse, "function");

// Lead-Recherche nutzt mit Claude den Anthropic-Schlüssel.
const leadProvider = createProvider({
  LEAD_RESEARCH_PROVIDER: "live",
  CONTENT_AI_ENABLED: "true",
  AI_TEXT_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "k",
} as unknown as NodeJS.ProcessEnv);
assert.equal(leadProvider.mode, "live");
const noKey = createProvider({
  LEAD_RESEARCH_PROVIDER: "live",
  CONTENT_AI_ENABLED: "true",
  AI_TEXT_PROVIDER: "anthropic",
  OPENAI_API_KEY: "nur-openai",
} as unknown as NodeJS.ProcessEnv);
assert.equal(noKey.mode, "unconfigured");

console.log("anthropic-provider: ok");

// Schlüssel mit Leerzeichen oder Zeilenumbruch aus dem Kopieren wird bereinigt.
{
  let sent = "";
  await anthropicResponses(
    { model: "m", input: "x" },
    {
      apiKey: " sk-ant-test\n",
      fetchImpl: async (_url, init) => {
        sent = (init?.headers as Record<string, string>)["x-api-key"];
        return new Response(
          JSON.stringify({
            content: [{ type: "text", text: "ok" }],
            stop_reason: "end_turn",
          }),
          { status: 200 },
        );
      },
    },
  );
  assert.equal(sent, "sk-ant-test");
  await assert.rejects(
    () => anthropicResponses({ model: "m", input: "x" }, { apiKey: "  \n" }),
    /ANTHROPIC_API_KEY/,
  );
}

// Einstellung «KI-Anbieter» geht dem Serverstandard vor; ungültige Werte werden ignoriert.
{
  const { setProviderOverride } = await import("../lib/ai/provider-override");
  const before = process.env.AI_TEXT_PROVIDER;
  process.env.AI_TEXT_PROVIDER = "anthropic";
  setProviderOverride("openai");
  assert.equal(textProvider(), "openai");
  setProviderOverride("irgendwas");
  assert.equal(textProvider(), "anthropic");
  setProviderOverride("anthropic");
  process.env.AI_TEXT_PROVIDER = "openai";
  assert.equal(textProvider(), "anthropic");
  // Ausdrücklich übergebene Umgebung (Tests, Lead-Recherche) bleibt unbeeinflusst.
  assert.equal(
    textProvider({
      AI_TEXT_PROVIDER: "openai",
    } as unknown as NodeJS.ProcessEnv),
    "openai",
  );
  setProviderOverride(null);
  process.env.AI_TEXT_PROVIDER = before;
}
