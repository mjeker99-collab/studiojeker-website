// Prüft die laufende V1-Testumgebung (erfundene Daten, simulierte KI, kein Versand).
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.LIVE_URL || "https://studioone-v1-test.onrender.com";
const shots = ".local/live";
mkdirSync(shots, { recursive: true });
test.use({ baseURL: base });
test.setTimeout(180000);

async function enter(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Vorschau öffnen" }).click();
  await expect(
    page.getByRole("heading", { name: "Was möchtest du heute erledigen?" }),
  ).toBeVisible({ timeout: 30000 });
}
async function nav(page: Page) {
  const menu = page.getByRole("button", { name: "Menü", exact: true });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Hauptnavigation", exact: true });
}
async function shot(page: Page, name: string, full = true) {
  if (test.info().project.name === "webkit") return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${name}.jpg`, type: "jpeg", quality: 62, fullPage: full });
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
  test(`Live ${name}: Cockpit und alle Studios`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page);
    const cockpit = page.locator(".v1-cockpit");
    // Beispieldaten erscheinen als echte Aufgaben
    await expect.soft(cockpit.getByText("Freigabe: Beispiel: Beitrag Wohnraum zur Freigabe")).toBeVisible();
    await expect.soft(cockpit.getByText("Beispiel: Einladung Tag der offenen Tür")).toBeVisible();
    await expect.soft(cockpit.getByText("1 fällige Wiedervorlage")).toBeVisible();
    await expect.soft(cockpit.getByText("Beispiel: Sichtbar ins neue Jahr").first()).toBeVisible();
    await shot(page, `${name}-00-cockpit`);
    for (const [i, [label, question]] of studios.entries()) {
      await (await nav(page)).getByRole("button", { name: label, exact: true }).click();
      await expect.soft(page.getByRole("heading", { level: 1, name: question })).toBeVisible();
      await page.waitForTimeout(800);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await shot(page, `${name}-0${i + 1}-${label.split(" ")[0].toLowerCase()}`, width < 1000);
    }
    await (await nav(page)).getByRole("button", { name: "Cockpit", exact: true }).click();
    await expect.soft(page.getByRole("heading", { name: "Deine Studios" })).toBeVisible();
  });
}

test("Live: Aufgaben führen direkt zum Ziel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await page.getByRole("button", { name: /fällige Wiedervorlage/ }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wie gewinnen und betreuen wir Kunden?" })).toBeVisible();
  await expect.soft(page.locator("main").getByText("Muster Stiftung").filter({ hasNot: page.locator("option") }).locator("visible=true").first()).toBeVisible();
  await shot(page, "flow-wiedervorlage", false);
  await (await nav(page)).getByRole("button", { name: "Cockpit", exact: true }).click();
  await page.locator(".v1-recent li", { hasText: "Beispiel: Sichtbar ins neue Jahr" })
    .getByRole("button", { name: "Weiterarbeiten" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" })).toBeVisible();
  await expect.soft(page.locator(".newsletter-editor, .newsletter-write").first()).toBeVisible({ timeout: 20000 });
  await shot(page, "flow-newsletter", false);
});

test("Live: Text mit KI erstellen (simuliert) und speichern", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await (await nav(page)).getByRole("button", { name: "Content Studio", exact: true }).click();
  await page.locator(".v1-area", { hasText: "Foto & Bild" }).click();
  await page.getByRole("radio", { name: "Angebot bewerben" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Worum geht es?" })).toBeVisible();
  await expect.soft(page.getByLabel(/Für welchen Kunden/)).toBeVisible();
  await page.getByLabel(/Beschreibe es so/).fill("Neues Angebot Reel Duo für Handwerksbetriebe, Aktion bis Ende Januar.");
  await shot(page, "flow-content-2", false);
  await page.getByRole("button", { name: "Entwurf erstellen" }).click();
  await expect(page.getByRole("heading", { name: "Welcher Vorschlag gefällt dir am besten?" })).toBeVisible({ timeout: 90000 });
  await expect.soft(page.locator(".variant-card")).toHaveCount(3);
  await shot(page, "flow-content-3", false);
  await page.locator(".variant-card").first().getByRole("button", { name: "Diesen nehmen" }).click();
  await expect(page.getByRole("heading", { name: "Passt es so?" })).toBeVisible({ timeout: 90000 });
  await expect.soft(page.locator(".wizard-media img")).toBeVisible({ timeout: 60000 });
  await shot(page, "flow-content-4", false);
  // Wiederaufnahme nach Neuladen
  await page.reload();
  await expect.soft(page.getByRole("heading", { name: "Passt es so?" })).toBeVisible({ timeout: 30000 });
});

test("Live: StudioONE AI übergibt den Auftrag", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await enter(page);
  await page.getByRole("button", { name: "StudioONE AI" }).click();
  const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
  await dialog.getByRole("textbox").fill("Erstelle einen Newsletter für bestehende Kunden");
  await shot(page, "flow-ai-ipad", false);
  await dialog.getByRole("button", { name: "Los" }).click();
  await expect.soft(page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" })).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, "flow-ai-ergebnis", false);
});

test("Live: Abmelden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page.getByRole("button", { name: "Vorschau öffnen" })).toBeVisible();
});
