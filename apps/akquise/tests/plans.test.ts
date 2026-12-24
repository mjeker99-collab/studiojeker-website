import assert from "node:assert/strict";
import test from "node:test";
import { defaultLimits, limitsSchema } from "../lib/product/limits";
import { publicMailHost } from "../lib/tenancy/sender";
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
});

test("Mailserver: interne Adressen sind gesperrt", async () => {
  const at = (address: string) => (async () => ({ address, family: 4 })) as never;
  for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "172.16.0.1", "100.64.0.1"])
    await assert.rejects(publicMailHost("mail.example.com", at(address)), /nicht erlaubt/, address);
  await assert.rejects(publicMailHost("8.8.8.8", at("8.8.8.8")), /nicht erlaubt/);
  await publicMailHost("mail.example.com", at("93.184.216.34"));
});
