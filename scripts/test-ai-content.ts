/** AI Content defaults and Sanity merge: npx tsx scripts/test-ai-content.ts */
import assert from "node:assert/strict";
import { getAiContent, getAiContentReferenceFallback } from "../lib/content/ai-content";
import { getAlternateLocalePath } from "../lib/i18n/config";
import { aiContentId, formatAiContentPrice } from "../studio/schemaTypes/aiContentDefaults";

const doc = { _id: aiContentId, _type: aiContentId };
const defaults = getAiContent(null);

assert.deepEqual(
  defaults.offers.map(({ name, price, details }) => [name, formatAiContentPrice(price), details.length]),
  [["AI Content Start", "CHF 190.–", 5], ["AI Content Plus", "CHF 390.–", 6], ["AI Content Pro", "CHF 690.–", 7]],
);
assert.equal(formatAiContentPrice(1290.5), "CHF 1290.50");
assert.equal(defaults.references.length, 3, "built-in examples before first publication");
assert.deepEqual(defaults.references.map(({ _key, title }) => getAiContentReferenceFallback(_key, title).src), ["/images/ai-content/gastronomie.webp", "/images/ai-content/industrie.webp", "/images/ai-content/immobilien.webp"]);
assert.deepEqual(getAiContentReferenceFallback("new", "Neue Arbeitsprobe"), { src: "", alt: "Neue Arbeitsprobe", width: 900, height: 1600 });
assert.equal(getAiContentReferenceFallback("constructor", "Neue Arbeitsprobe").src, "", "unexpected editorial keys cannot resolve an inherited image");
assert.equal(defaults.startingPrice, "Ab CHF 190.– / Monat");
assert.equal(defaults.offers.find(({ _key }) => _key === "plus")?.featured, true);
assert.equal(getAiContent({ ...doc, offers: [] }).startingPrice, undefined);

const edited = getAiContent({
  ...doc,
  heroTitle: "Neuer Titel",
  offers: [{ ...defaults.offers[0], price: 210 }],
  homeTeaser: { enabled: false },
  serviceTeaser: { title: "Nur Service" },
});
assert.equal(edited.heroTitle, "Neuer Titel");
assert.deepEqual(edited.offers.map(({ price }) => price), [210]);
assert.equal(edited.startingPrice, "Ab CHF 210.– / Monat");
assert.equal(edited.homeTeaser.enabled, false);
assert.equal(edited.serviceTeaser.title, "Nur Service");
assert.equal(edited.serviceTeaser.link, "/ai-content/", "missing teaser fields keep their default");
assert.equal(edited.notes, undefined, "cleared notes stay cleared");
assert.deepEqual(edited.references, [], "cleared work samples stay cleared");

assert.equal(getAlternateLocalePath("/ai-content/", "en"), "/en/services/digital-marketing/");
assert.equal(getAlternateLocalePath("/kmu-videos/", "en"), "/en/services/business-communication/");
console.log("AI Content checks passed");
