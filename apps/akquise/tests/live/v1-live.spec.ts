// Prüft die laufende V1-Testumgebung (erfundene Daten, simulierte KI, kein Versand).
import { test, expect, type Page, type Locator } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.LIVE_URL || "https://studioone-v1-test.onrender.com";
const shots = ".local/live";
mkdirSync(shots, { recursive: true });
test.use({ baseURL: base });
test.setTimeout(180000);

async function enter(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Vorschau öffnen" }).click();
  await expect(page.getByRole("heading", { name: "Was möchtest du heute erreichen?" })).toBeVisible({ timeout: 30000 });
}
async function nav(page: Page) {
  const menu = page.getByRole("button", { name: "Menü", exact: true });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Hauptnavigation", exact: true });
}
function groupToggle(n: Locator, label: string) {
  return n.locator(".v1-nav-groups").getByRole("button", { name: label, exact: true });
}
async function go(page: Page, group: string, item: string) {
  const n = await nav(page);
  const t = groupToggle(n, group);
  if ((await t.getAttribute("aria-expanded")) !== "true") await t.click();
  await n.locator(".v1-nav-group[data-open] .v1-nav-sub .v1-nav-row")
    .filter({ has: page.locator(".v1-nav-text", { hasText: new RegExp(`^${item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(In Vorbereitung)?$`) }) })
    .locator(".v1-nav-link").click();
}
async function shot(page: Page, name: string, full = true) {
  if (test.info().project.name === "webkit") return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${name}.jpg`, type: "jpeg", quality: 62, fullPage: full });
}
async function userMenu(page: Page) {
  const n = await nav(page);
  await n.getByRole("button", { name: /^Benutzerprofil/ }).click();
  const menu = page.getByRole("menu", { name: "Benutzermenü" });
  await expect(menu).toBeVisible();
  return menu;
}
const studios: [string, string][] = [
  ["Marketing Studio", "Was wollen wir erreichen?"],
  ["Content Studio", "Was möchten wir produzieren?"],
  ["Publishing Studio", "Wo und wann veröffentlichen wir?"],
  ["Sales Studio", "Wie gewinnen und betreuen wir Kunden?"],
  ["Business Studio", "Wie organisieren und verrechnen wir?"],
  ["Analytics Studio", "Was bringt welchen Erfolg?"],
];

for (const [name, width, height] of [
  ["desktop-1440", 1440, 900],
  ["desktop-1920", 1920, 1080],
  ["ipad-hoch", 820, 1180],
  ["ipad-quer", 1180, 820],
  ["iphone", 390, 844],
] as const) {
  test(`Live ${name}: Navigation D+, AI-first-Cockpit und alle Studios`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() >= 500) errors.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    await enter(page);
    const cockpit = page.locator(".v1-cockpit");
    await expect.soft(cockpit.locator(".v1-ask .v1-examples .chip")).toHaveCount(4);
    await expect.soft(cockpit.getByText("Freigabe: Beispiel: Beitrag Wohnraum zur Freigabe")).toBeVisible();
    expect.soft(await cockpit.locator(".v1-today > li").count()).toBeLessThanOrEqual(5);
    await expect.soft(cockpit.locator("section[aria-labelledby=v1-recent-title]").getByText("Beispiel: Visibility Abo Winter")).toBeVisible();
    expect.soft(await cockpit.locator("section[aria-labelledby=v1-recent-title] .v1-recent > li").count()).toBeLessThanOrEqual(5);
    await expect.soft(cockpit.locator("button.v1-tile")).toHaveCount(6);
    await expect.soft(page.locator(".v1-topbar")).toHaveCount(0);
    await expect.soft(cockpit.getByText("Nicht verfügbar")).toHaveCount(0);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await shot(page, `${name}-00-cockpit`);
    // Navigation D+ mit geöffnetem Untermenü
    let n = await nav(page);
    if (width > 1024 && width <= 1280) {
      await shot(page, `${name}-nav-schmal`, false);
      await n.getByRole("button", { name: "Navigation ausklappen" }).click();
    }
    await expect.soft(n.locator(".v1-nav-group-toggle")).toHaveText([
      "Kunden & Verkauf", "Projekte & Organisation", "Marketing", "Content Studio",
      "Publikation", "Business", "Medienbibliothek", "Auswertungen",
    ]);
    await expect.soft(n.getByText(/Favorit|StudioONE AI/)).toHaveCount(0);
    await groupToggle(n, "Kunden & Verkauf").click();
    await expect.soft(n.locator(".v1-nav-group[data-open]")).toHaveCount(1);
    await shot(page, `${name}-nav-untermenue`, false);
    await groupToggle(n, "Kunden & Verkauf").click();
    await expect.soft(n.locator(".v1-nav-group[data-open]")).toHaveCount(0);
    // Alle Studios über die Kacheln
    for (const [i, [label, question]] of studios.entries()) {
      n = await nav(page);
      await n.getByRole("button", { name: "Cockpit", exact: true }).click();
      await page.getByRole("button", { name: `${label} öffnen`, exact: true }).click();
      await expect.soft(page.getByRole("heading", { level: 1, name: question })).toBeVisible();
      await page.waitForTimeout(700);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      expect.soft(await page.locator('.v1-sidenav [aria-current="page"]').count()).toBeLessThanOrEqual(1);
      await shot(page, `${name}-0${i + 1}-${label.split(" ")[0].toLowerCase()}`, width < 1000);
    }
    expect.soft(errors).toEqual([]);
  });
}

test("Live: Zuletzt bearbeitet und Heute führen direkt zum Ziel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await page.getByRole("button", { name: /fällige Wiedervorlage/ }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wie gewinnen und betreuen wir Kunden?" })).toBeVisible();
  await expect.soft(page.locator("main :is(td, li, article, p, strong):visible", { hasText: "Muster Stiftung" }).first()).toBeVisible();
  const n = await nav(page);
  await n.getByRole("button", { name: "Cockpit", exact: true }).click();
  await page.locator(".v1-recent li", { hasText: "Beispiel: Sichtbar ins neue Jahr" }).getByRole("button", { name: "Weiterarbeiten" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" })).toBeVisible();
  await expect.soft(page.locator(".newsletter-editor, .newsletter-write").first()).toBeVisible({ timeout: 20000 });
  await shot(page, "flow-newsletter", false);
  await go(page, "Business", "Rechnungen");
  await expect.soft(page.getByRole("heading", { name: "Rechnungen ist in Vorbereitung" })).toBeVisible();
  await shot(page, "flow-vorbereitung", false);
});

test("Live: StudioONE AI im Arbeitsbereich mit Projektkontext und Vollbild", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await page.locator(".v1-recent li", { hasText: "Beispiel: Visibility Abo Winter" }).getByRole("button", { name: "Weiterarbeiten" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Was wollen wir erreichen?" })).toBeVisible();
  await page.locator(".v1-topbar").getByRole("button", { name: "StudioONE AI" }).click();
  const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
  const context = dialog.getByLabel("Bezug deiner Anweisung");
  await expect.soft(context).toContainText("Marketing · Kampagnen");
  await expect.soft(context).toContainText("Beispiel: Visibility Abo Winter");
  await expect.soft(context).toContainText("Beispiel Architektur AG");
  await dialog.getByRole("textbox").fill("Plane drei Beiträge für diese Kampagne");
  await shot(page, "ai-arbeitsbereich", false);
  await dialog.getByRole("button", { name: "Vollbild" }).click();
  await shot(page, "ai-vollbild", false);
  await dialog.getByRole("button", { name: "Auftrag starten" }).click();
  await expect.soft(dialog).toBeHidden();
  // Verlauf bleibt pro Arbeitsbereich und Projekt erhalten
  await page.locator(".v1-topbar").getByRole("button", { name: "StudioONE AI" }).click();
  await dialog.getByRole("button", { name: "Verlauf deiner Aufträge" }).click();
  await expect.soft(dialog.getByText("Plane drei Beiträge für diese Kampagne")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("Live: Cockpit-Eingabe im Vollbild mit Anhang (iPad)", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await enter(page);
  const ask = page.locator(".v1-ask");
  await ask.locator("textarea").fill("Erstelle einen Newsletter für bestehende Kunden");
  await expect.soft(ask.locator(".v1-plan")).toContainText("Publikation · Newsletter");
  await ask.getByRole("button", { name: "Vollbild", exact: true }).click();
  const full = page.getByRole("dialog", { name: "StudioONE AI im Vollbild" });
  await expect.soft(full.getByRole("button", { name: "Bild anhängen" })).toBeVisible();
  await shot(page, "cockpit-vollbild-ipad", false);
  await full.getByRole("button", { name: "Auftrag starten" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" })).toBeVisible();
  await expect.soft(page.locator('.v1-sidenav [aria-current="page"]')).toHaveCount(1);
});

test("Live: Text mit KI erstellen (simuliert) und speichern", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await go(page, "Content Studio", "Foto & Bild");
  await page.getByRole("radio", { name: "Angebot bewerben" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Worum geht es?" })).toBeVisible();
  await page.getByLabel(/Beschreibe es so/).fill("Neues Angebot Reel Duo für Handwerksbetriebe, Aktion bis Ende Januar.");
  await page.getByRole("button", { name: "Entwurf erstellen" }).click();
  await expect(page.getByRole("heading", { name: "Welcher Vorschlag gefällt dir am besten?" })).toBeVisible({ timeout: 90000 });
  await page.locator(".variant-card").first().getByRole("button", { name: "Diesen nehmen" }).click();
  await expect(page.getByRole("heading", { name: "Passt es so?" })).toBeVisible({ timeout: 90000 });
  await expect.soft(page.locator(".wizard-media img")).toBeVisible({ timeout: 60000 });
  await shot(page, "flow-content", false);
  await page.reload();
  await expect.soft(page.getByRole("heading", { name: "Passt es so?" })).toBeVisible({ timeout: 30000 });
});

test("Live: Akquise-Auswahl und Masterliste", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await go(page, "Kunden & Verkauf", "Akquise-Mails");
  await page.getByRole("button", { name: "Alle", exact: true }).click();
  const selected = await page.getByText(/[1-9]\d* Kontakte ausgewählt\./).innerText();
  const n = await nav(page);
  await groupToggle(n, "Marketing").click();
  await groupToggle(n, "Marketing").click();
  await expect.soft(page.getByText(selected)).toBeVisible();
  await go(page, "Kunden & Verkauf", "Masterliste");
  await expect.soft(page.locator("#masterliste-werkzeuge")).toHaveAttribute("open", "");
});

test("Live: Benutzermenü mit Hilfe und Abmelden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  let menu = await userMenu(page);
  await shot(page, "benutzermenue", false);
  await menu.getByRole("menuitem", { name: "Hilfe" }).click();
  await expect.soft(page.locator("main h1")).toHaveCount(1);
  menu = await userMenu(page);
  await menu.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page.getByRole("button", { name: "Vorschau öffnen" })).toBeVisible({ timeout: 30000 });
});
