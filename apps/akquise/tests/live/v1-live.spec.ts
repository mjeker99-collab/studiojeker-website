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
  await expect(page.getByRole("heading", { name: "Was möchtest du heute erledigen?" })).toBeVisible({ timeout: 30000 });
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
async function favoritesReset(page: Page) {
  const result = await page.evaluate(async () => {
    const r = await fetch("/api/me/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorites: ["akquise.mails", "pub.newsletter", "pub.website"], at: Date.now() }),
    });
    return r.status;
  });
  expect(result).toBe(200);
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
  test(`Live ${name}: Navigation, Cockpit und alle Studios`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page);
    await favoritesReset(page);
    await page.reload();
    const cockpit = page.locator(".v1-cockpit");
    await expect.soft(cockpit.getByText("Freigabe: Beispiel: Beitrag Wohnraum zur Freigabe")).toBeVisible();
    await expect.soft(cockpit.getByText("1 fällige Wiedervorlage")).toBeVisible();
    await shot(page, `${name}-00-cockpit`);
    // Navigation: gesamt, mit geöffnetem Untermenü
    let n = await nav(page);
    if (width > 1024 && width <= 1280) {
      await shot(page, `${name}-nav-schmal`, false);
      await n.getByRole("button", { name: "Navigation ausklappen" }).click();
    }
    await expect.soft(n.getByRole("region", { name: "Meine Favoriten" }).locator(".v1-nav-link")).toHaveText(["Akquise", "Newsletter", "Website"]);
    await shot(page, `${name}-nav-gesamt`, false);
    await groupToggle(n, "Content Studio").click();
    await expect.soft(n.locator(".v1-nav-group[data-open]")).toHaveCount(1);
    await shot(page, `${name}-nav-untermenue`, false);
    await groupToggle(n, "Akquise").click();
    await expect.soft(n.locator(".v1-nav-group[data-open]")).toHaveCount(1);
    // Alle Studios über die Kacheln
    for (const [i, [label, question]] of studios.entries()) {
      n = await nav(page);
      await n.getByRole("button", { name: "Cockpit", exact: true }).click();
      await page.locator(".v1-tile", { hasText: label }).getByRole("button", { name: `${label} öffnen` }).click();
      await expect.soft(page.getByRole("heading", { level: 1, name: question })).toBeVisible();
      await page.waitForTimeout(700);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      expect.soft(await page.locator('.v1-sidenav [aria-current="page"]').count()).toBeLessThanOrEqual(1);
      await shot(page, `${name}-0${i + 1}-${label.split(" ")[0].toLowerCase()}`, width < 1000);
    }
  });
}

test("Live: Favoriten ordnen und behalten", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await favoritesReset(page);
  await page.reload();
  let n = await nav(page);
  const region = () => n.getByRole("region", { name: "Meine Favoriten" });
  await groupToggle(n, "Kunden & Kontakte").click();
  await n.locator(".v1-nav-sub").getByRole("button", { name: "Kontakte zu den Favoriten hinzufügen" }).click();
  await region().getByRole("button", { name: "Ordnen" }).click();
  await region().getByRole("button", { name: "Kontakte nach oben" }).click();
  await expect.soft(region().locator(".v1-nav-link")).toHaveText(["Akquise", "Newsletter", "Kontakte", "Website"]);
  await shot(page, "favoriten-ordnen", false);
  await region().getByRole("button", { name: "Fertig" }).click();
  await page.reload();
  n = await nav(page);
  await expect.soft(region().locator(".v1-nav-link")).toHaveText(["Akquise", "Newsletter", "Kontakte", "Website"]);
  await n.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(page.getByRole("button", { name: "Vorschau öffnen" })).toBeVisible({ timeout: 30000 });
  await enter(page);
  n = await nav(page);
  await expect.soft(region().locator(".v1-nav-link")).toHaveText(["Akquise", "Newsletter", "Kontakte", "Website"]);
  await region().getByRole("button", { name: "Kontakte", exact: true }).click();
  await expect.soft(page.locator('.v1-sidenav [aria-current="page"]')).toHaveCount(1);
  await shot(page, "favoriten-kontakte", false);
  await favoritesReset(page);
});

test("Live: Aufgaben und Favoriten führen direkt zum Ziel", async ({ page }) => {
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

test("Live: StudioONE AI aus der Navigation (iPad)", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await enter(page);
  const n = await nav(page);
  await shot(page, "ipad-hoch-menue", false);
  await n.getByRole("button", { name: "StudioONE AI", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
  await dialog.getByRole("textbox").fill("Erstelle einen Newsletter für bestehende Kunden");
  await dialog.getByRole("button", { name: "Los" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" })).toBeVisible();
  await expect.soft(page.locator('.v1-sidenav [aria-current="page"]')).toHaveCount(1);
});

test("Live: Abmelden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await (await nav(page)).getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(page.getByRole("button", { name: "Vorschau öffnen" })).toBeVisible();
});
