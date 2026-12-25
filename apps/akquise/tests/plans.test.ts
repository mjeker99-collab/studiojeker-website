import assert from "node:assert/strict";
import test from "node:test";
import { defaultLimits, limitsSchema } from "../lib/product/limits";
import { studioConfig } from "../lib/studio/config";
import { runAsTenant, type Tenant } from "../lib/tenancy/context";
import { publicMailHost } from "../lib/tenancy/sender";
import { platformCap, spendPeriod, worstTextCost } from "../lib/tenancy/spend";
import { estimateCost, monthStart, nextMonth } from "../lib/tenancy/subscription";

test("Der Guthabenmonat beginnt um Mitternacht in Zürich, im Winter wie im Sommer", () => {
  assert.equal(monthStart(new Date("2026-12-24T07:00:00Z")).toISOString(), "2026-11-30T23:00:00.000Z");
  assert.equal(monthStart(new Date("2026-07-15T07:00:00Z")).toISOString(), "2026-06-30T22:00:00.000Z");
  // In Zürich ist es bereits Januar, in UTC noch Dezember.
  assert.equal(monthStart(new Date("2026-12-31T23:30:00Z")).toISOString(), "2026-12-31T23:00:00.000Z");
  assert.equal(nextMonth(new Date("2026-12-24T07:00:00Z")).toISOString(), "2026-12-31T23:00:00.000Z");
});

test("Guthaben und Kostengrenzen sind konfigurierbar und nie unbegrenzt", () => {
  assert.deepEqual(limitsSchema.parse(defaultLimits), defaultLimits);
  const wrong = structuredClone(defaultLimits);
  (wrong.plans.start as { credits: number }).credits = Infinity;
  assert.throws(() => limitsSchema.parse(wrong));
});

test("KI-Kosten: Zwischenspeicher und Websuche zählen, unbekannte Modelle rechnen vorsichtig", () => {
  assert.equal(estimateCost("claude-sonnet-5-6", { input_tokens: 1e6, output_tokens: 1e5 }).toFixed(2), "3.00");
  assert.equal(estimateCost("claude-sonnet-5-6", { web_search_requests: 5 }).toFixed(2), "0.05");
  assert.equal(estimateCost("unbekannt", { input_tokens: 1e6 }), 5);
  assert.equal(estimateCost("claude-sonnet-5-6", null), 0);
  // Gemessener Verbrauch früherer Bearbeitungen, Preise von GPT Image 2.6.
  const edit = { input_tokens: 6841, input_tokens_details: { image_tokens: 6552, text_tokens: 289 }, output_tokens: 1923 };
  assert.equal(estimateCost("gpt-image-2.6-sunburst", edit).toFixed(3), "0.112");
  assert.equal(estimateCost("gpt-image-2.6-sunburst", {}), 0.15);
});

test("Vorsichtige Obergrenze liegt über den gemessenen Kosten; ohne Limit keine echte KI", () => {
  const body = JSON.stringify({ max_output_tokens: 10000, input: "x".repeat(5306 * 3) });
  assert.ok(worstTextCost("claude-sonnet-5-5", body) > estimateCost("claude-sonnet-5-5", { input_tokens: 5306, output_tokens: 1554 }));
  const research = JSON.stringify({ max_output_tokens: 6000, tools: [{ type: "web_search" }], max_tool_calls: 5, input: "x" });
  assert.ok(worstTextCost("claude-sonnet-5-5", research) > 0.25);
  const image = JSON.stringify({ input: `data:image/png;base64,${"A".repeat(4_000_000)}` });
  assert.ok(worstTextCost("claude-sonnet-5-5", image) < 0.1, "Bilddaten zählen nicht als Text");
  assert.equal(platformCap({ NODE_ENV: "test" }), 0);
  assert.equal(platformCap({ NODE_ENV: "test", AI_MONTHLY_CAP_USD: "10" }), 10);
  assert.equal(spendPeriod(new Date("2026-12-31T23:30:00Z")), "2027-01");
});

test("Mailserver: interne Adressen sind gesperrt", async () => {
  const at = (address: string) => (async () => ({ address, family: 4 })) as never;
  for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "172.16.0.1", "100.64.0.1"])
    await assert.rejects(publicMailHost("mail.example.com", at(address)), /nicht erlaubt/, address);
  await assert.rejects(publicMailHost("8.8.8.8", at("8.8.8.8")), /nicht erlaubt/);
  await publicMailHost("mail.example.com", at("93.184.216.34"));
});

test("Tageslimit der Aufträge kommt aus dem Abo, nicht aus der Servervorgabe", async () => {
  const before = process.env.STUDIOONE_MULTI_TENANT;
  process.env.STUDIOONE_MULTI_TENANT = "true";
  try {
    for (const [plan, perDay] of [["start", 20], ["business", 40], ["pro", 80]] as const) {
      const tenant = { organizationId: `test_${plan}`, name: "Test", plan, limits: defaultLimits } as unknown as Tenant;
      assert.equal(await runAsTenant(tenant, async () => studioConfig().dailyRequests), perDay);
      // Das Tagesbudget darf das versprochene Tageslimit nicht unterlaufen.
      const config = await runAsTenant(tenant, async () => studioConfig());
      assert.ok(config.dailyBudget >= perDay * config.textReserve, plan);
    }
  } finally {
    if (before === undefined) delete process.env.STUDIOONE_MULTI_TENANT;
    else process.env.STUDIOONE_MULTI_TENANT = before;
  }
});
