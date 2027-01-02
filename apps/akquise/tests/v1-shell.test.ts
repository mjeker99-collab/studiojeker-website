import assert from "node:assert/strict";
import { routeV1Task } from "../app/shell/routing";
import { v1Groups, studioColors, v1SharedLinks } from "../lib/workspace-navigation";

const studios = v1Groups.filter((g) => g.studio);
assert.deepEqual(
  studios.map((g) => g.label),
  ["Marketing Studio", "Content Studio", "Publishing Studio", "Sales Studio", "Business Studio", "Analytics Studio"],
);
assert.deepEqual(studios.map((g) => g.studio!.nr), ["01", "02", "03", "04", "05", "06"]);
for (const g of studios) assert.match(studioColors[g.studio!.id], /^#[0-9A-F]{6}$/);
assert.equal(v1Groups[0].label, "Cockpit");
// Every existing workspace stays reachable in V1.
const reachable = new Set(v1Groups.flatMap((g) => g.sections.map((s) => s.section)));
for (const section of [
  "Übersicht", "Mail-Studio", "Kontakte", "Kontakte finden", "Versandhistorie",
  "Content-Studio", "Newsletter", "Social Media", "Website",
  "Kampagnen", "Strategie & Konzepte", "Kunden", "Bibliothek", "Kalender",
])
  assert.ok(reachable.has(section), section);
for (const link of v1SharedLinks) assert.ok(reachable.has(link.section), link.label);
// V1 routing adds Business, tasks and analytics; everything else keeps the existing routing.
assert.equal(routeV1Task("Erstelle eine Offerte"), "Business");
assert.equal(routeV1Task("Zeige meine offenen Aufgaben"), "Aufgaben");
assert.equal(routeV1Task("Welche Kampagne war am erfolgreichsten? Auswertung bitte"), "Analytics");
assert.equal(routeV1Task("Erstelle einen Newsletter"), "Newsletter");
assert.equal(routeV1Task("Suche neue Kunden"), "Kontakte/Akquise");
assert.equal(routeV1Task("Produziere drei Social-Media-Beiträge"), "Social Media");
console.log("v1-shell: ok");
