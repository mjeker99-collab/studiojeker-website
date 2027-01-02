import assert from "node:assert/strict";
import { routeV1Task } from "../app/shell/routing";
import { v1Groups, studioColors } from "../lib/workspace-navigation";
import {
  activeNavId,
  cleanFavorites,
  defaultFavorites,
  navItems,
  v1NavBottom,
  v1NavGroups,
  v1NavTop,
} from "../lib/v1-navigation";

const studios = v1Groups.filter((g) => g.studio);
assert.deepEqual(
  studios.map((g) => g.label),
  [
    "Marketing Studio",
    "Content Studio",
    "Publishing Studio",
    "Sales Studio",
    "Business Studio",
    "Analytics Studio",
  ],
);
assert.deepEqual(
  studios.map((g) => g.studio!.nr),
  ["01", "02", "03", "04", "05", "06"],
);
for (const g of studios)
  assert.match(studioColors[g.studio!.id], /^#[0-9A-F]{6}$/);
assert.equal(v1Groups[0].label, "Cockpit");

// Navigation D+: feste Reihenfolge, eindeutige Kennungen, kein eigener KI- oder Hilfe-Eintrag.
assert.deepEqual(
  v1NavGroups.map((g) => g.label),
  [
    "Kunden & Verkauf",
    "Projekte & Organisation",
    "Marketing",
    "Content Studio",
    "Publikation",
    "Business",
    "Medienbibliothek",
    "Auswertungen",
  ],
);
assert.deepEqual(
  v1NavGroups.find((g) => g.id === "kunden")!.items.map((i) => i.label),
  [
    "Kunden",
    "Kontakte",
    "Masterliste",
    "Leadrecherche",
    "Akquise-Mails",
    "Verkaufspipeline",
    "Versandverlauf",
  ],
);
assert.deepEqual(
  v1NavGroups.find((g) => g.id === "projekte")!.items.map((i) => i.label),
  ["Aktive Projekte", "Aufgaben", "Kalender", "Freigaben", "Archiv"],
);
assert.deepEqual(
  v1NavBottom.map((i) => i.label),
  ["Einstellungen", "Benutzerprofil"],
);
for (const item of [...v1NavTop, ...navItems, ...v1NavBottom]) {
  assert.doesNotMatch(item.label, /StudioONE AI|Favorit|Hilfe|Abmelden/);
  assert.notEqual(item.target?.section, "Hilfe");
}
assert.equal(routeV1Task("Content erstellen"), "Content-Studio");
assert.equal(routeV1Task("Kampagne planen"), "Kampagnen");
assert.equal(routeV1Task("Newsletter erstellen"), "Newsletter");
const ids = navItems.map((i) => i.id);
assert.equal(new Set(ids).size, ids.length, "Kennungen eindeutig");
// Jedes verfügbare Ziel ist ein bekannter Arbeitsbereich; die übrigen sind ehrlich «In Vorbereitung».
const known = new Set([
  ...v1Groups.flatMap((g) => g.sections.map((s) => s.section)),
  "Einstellungen",
  "Freigaben",
]);
for (const item of navItems) {
  if (item.target)
    assert.ok(
      known.has(item.target.section),
      `${item.id} → ${item.target.section}`,
    );
  else
    assert.ok(item.prep && item.prep.length > 10, `${item.id} ohne Erklärung`);
}
// Alle bisherigen Arbeitsbereiche bleiben über die Navigation erreichbar.
const reachable = new Set(
  navItems.flatMap((i) => (i.target ? [i.target.section] : [])),
);
for (const section of [
  "Übersicht",
  "Mail-Studio",
  "Kontakte",
  "Kontakte finden",
  "Versandhistorie",
  "Content-Studio",
  "Newsletter",
  "Social Media",
  "Website",
  "Kampagnen",
  "Strategie & Konzepte",
  "Kunden",
  "Bibliothek",
  "Kalender",
  "Aufgaben",
  "Freigaben",
  "Projekte",
  "Analytics",
])
  assert.ok(reachable.has(section), section);
// Nicht Vorhandenes wird nicht als funktionsfähig angeboten.
for (const id of [
  "akquise.pipeline",
  "business.offerten",
  "business.auftraege",
  "business.rechnungen",
  "business.finanzen",
  "content.animation",
  "content.audio",
  "auswertung.finanzen",
])
  assert.equal(navItems.find((i) => i.id === id)!.target, null, id);

// Favoriten: Standard, bekannte Einträge, keine Doppelten, leere Liste bleibt leer.
assert.deepEqual(defaultFavorites, [
  "akquise.mails",
  "pub.newsletter",
  "pub.website",
]);
assert.equal(cleanFavorites(null), null);
assert.equal(cleanFavorites(undefined), null);
assert.deepEqual(cleanFavorites([]), []);
assert.deepEqual(
  cleanFavorites([
    "pub.website",
    "pub.website",
    "gibt.es.nicht",
    5,
    "cockpit",
    "akquise.mails",
  ]),
  ["pub.website", "akquise.mails"],
);

// Genau ein aktiver Eintrag.
assert.equal(
  activeNavId("Kontakte", "kunden.masterliste"),
  "kunden.masterliste",
);
assert.equal(activeNavId("Kontakte", null), "kunden.kontakte");
assert.equal(activeNavId("Kontakte", "pub.newsletter"), "kunden.kontakte");
assert.equal(activeNavId("Kampagnen", null), "marketing.kampagnen");
assert.equal(activeNavId("Kalender", "org.kalender"), "org.kalender");
assert.equal(
  activeNavId("Bibliothek", null, { libraryKind: "VIDEO" }),
  "medien.videos",
);
assert.equal(activeNavId("Bibliothek", null), null);
assert.equal(
  activeNavId("Content-Studio", "content.text", { area: "image" }),
  "content.bild",
);
assert.equal(activeNavId("Content-Studio", null), null);
assert.equal(
  activeNavId("Projekte", null, { archive: true }),
  "projekte.archiv",
);
assert.equal(
  activeNavId("Vorbereitung", null, { prep: "business.offerten" }),
  "business.offerten",
);
assert.equal(activeNavId("Freigaben", null), "org.freigaben");
assert.equal(activeNavId("Übersicht", "pub.website"), "cockpit");

// V1-Routing der KI.
assert.equal(routeV1Task("Erstelle eine Offerte"), "Business");
assert.equal(routeV1Task("Zeige meine offenen Aufgaben"), "Aufgaben");
assert.equal(
  routeV1Task("Welche Kampagne war am erfolgreichsten? Auswertung bitte"),
  "Analytics",
);
assert.equal(routeV1Task("Erstelle einen Newsletter"), "Newsletter");
assert.equal(routeV1Task("Suche neue Kunden"), "Kontakte/Akquise");
assert.equal(
  routeV1Task("Produziere drei Social-Media-Beiträge"),
  "Social Media",
);
console.log("v1-shell: ok");
