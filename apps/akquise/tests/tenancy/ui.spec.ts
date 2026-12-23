import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Bedienung der Mandantenversion im Browser, mit den mitgelieferten erfundenen Firmen. */
const shots = process.env.TENANCY_SCREENSHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
async function enter(page: Page, name: string) {
  await page.goto("/anmelden");
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible({ timeout: 20000 });
}
async function sound(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}
const unique = () => Math.random().toString(36).slice(2, 10);
const secret = () => `Test-${unique()}-${unique()}`;

test("Zwei Firmen sehen im Browser nur ihre eigenen Daten", async ({ page }) => {
  await enter(page, "Anna Beispiel");
  await expect(page.getByText("Alpenholz Schreinerei (Test)").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/studiojeker|Nora/i);
  await shot(page, "alpenholz-uebersicht");
  const own = await (await page.request.get("/api/state")).text();
  expect(own).toContain("Beispielblick");
  expect(own).not.toContain("velowerk");
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL("**/anmelden");
  await enter(page, "Eva Probe");
  await expect(page.getByText("Velowerk Seefeld (Test)").first()).toBeVisible();
  const other = await (await page.request.get("/api/state")).text();
  expect(other).not.toContain("Beispielblick");
  await shot(page, "velowerk-uebersicht");
});

test("Alle Arbeitsbereiche einer Kundenfirma zeigen keine Studiojeker-Angaben", async ({ page }) => {
  const failures: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 400) failures.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  page.on("pageerror", (e) => failures.push(e.message));
  await enter(page, "Anna Beispiel");
  const main = page.getByRole("navigation", { name: "Hauptnavigation" });
  for (const group of await main.getByRole("button").allTextContents()) {
    await main.getByRole("button", { name: group.trim(), exact: true }).click();
    const sub = page.locator("nav.simple-subnav");
    const sections = (await sub.count()) ? await sub.getByRole("button").allTextContents() : [""];
    for (const section of sections) {
      if (section) await sub.getByRole("button", { name: section, exact: true }).click();
      await page.waitForLoadState("networkidle");
      // Erst prüfen, wenn der Inhalt da ist, sonst bliebe die Prüfung leer.
      await expect(page.locator("main")).not.toContainText(/(wird|werden) geladen|lädt …/, { timeout: 20000 });
      const name = `${group.trim()}-${section}`;
      await expect.soft(page.locator(".shell"), name).not.toContainText(/studiojeker|Nora\b/i);
      await expect.soft(page.locator(".shell"), name).not.toContainText("Velowerk");
      await shot(page, `bereich-${name.replace(/[^\p{L}\d]+/gu, "-")}`);
    }
  }
  expect(failures).toEqual([]);
});

test("Firmenprofil ist zentral, Mitarbeit liest nur", async ({ page }) => {
  await enter(page, "Anna Beispiel");
  await page.getByRole("link", { name: "Firma und Konto" }).click();
  const facts = page.getByLabel("Belegte Aussagen & Quellen");
  const value = `Testaussage ${unique()}`;
  await facts.fill(value);
  await page.getByRole("button", { name: "Firmenprofil speichern" }).click();
  await expect(page.getByRole("button", { name: "Firmenprofil speichern" })).toBeEnabled();
  await page.reload();
  await expect(facts).toHaveValue(value);
  await shot(page, "firmenprofil");
  await sound(page);
  await enter(page, "Beat Muster");
  await page.getByRole("link", { name: "Firma und Konto" }).click();
  await expect(facts).toHaveValue(value);
  await expect(facts).not.toBeEditable();
  await expect(page.getByRole("button", { name: "Verbindungen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Team" }).click();
  await expect(page.getByRole("heading", { name: "Person einladen" })).toHaveCount(0);
});

test("Registrieren, einladen, Rolle ändern, abmelden", async ({ page, browser }) => {
  const id = unique();
  const pass = secret();
  await page.goto("/registrieren");
  await sound(page);
  await page.getByLabel("Firma", { exact: true }).fill(`Neu ${id} (Test)`);
  await page.getByLabel("Dein Name").fill("Rita Erfunden");
  await page.getByLabel("E-Mail").fill(`rita-${id}@neu.example`);
  await page.getByLabel(/^Passwort/).fill(pass);
  await page.getByRole("button", { name: "Arbeitsbereich erstellen" }).click();
  await page.waitForURL("**/konto");
  await page.getByRole("button", { name: "Team" }).click();
  await page.getByLabel("E-Mail").fill(`urs-${id}@neu.example`);
  await page.getByRole("button", { name: "Einladung erstellen" }).click();
  const link = await page.locator(".konto-code").textContent();
  await sound(page);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link!);
  await expect(guest.getByRole("heading", { name: `Willkommen bei Neu ${id} (Test)` })).toBeVisible();
  expect(guest.url()).not.toContain("token");
  await guest.getByLabel("Dein Name").fill("Urs Erfunden");
  await guest.getByLabel(/^Passwort/).fill(secret());
  await guest.getByRole("button", { name: "Konto erstellen" }).click();
  await expect(guest.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Team" }).click();
  await shot(page, "team");
  await page.getByRole("button", { name: "Deaktivieren" }).click();
  await expect(page.getByText("Urs Erfunden ist deaktiviert und abgemeldet.")).toBeVisible();
  await guest.goto("/konto");
  await guest.waitForURL("**/anmelden");
  // Eigene Anmeldung mit Passwort.
  await page.getByRole("link", { name: "Zum Arbeitsbereich" }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL("**/anmelden");
  await page.getByLabel("E-Mail").fill(`rita-${id}@neu.example`);
  await page.getByLabel("Passwort").fill(pass);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByText(`Neu ${id} (Test)`).first()).toBeVisible();
});

test("Passwort zurücksetzen und Plattform-Administration", async ({ page }) => {
  await page.goto("/passwort");
  await page.getByLabel("E-Mail").fill("eva@velowerk.example");
  await page.getByRole("button", { name: "Link anfordern" }).click();
  await page.getByRole("link", { name: "Neues Passwort setzen" }).click();
  await page.getByLabel(/^Neues Passwort/).fill(secret());
  await page.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(page.getByText("Passwort geändert.")).toBeVisible();
  await enter(page, "Paula Plattform");
  await page.getByRole("link", { name: "Firma und Konto" }).click();
  await page.getByRole("button", { name: "Kundenfirmen" }).click();
  await expect(page.getByLabel("Abo von Velowerk Seefeld (Test)")).toHaveValue("start");
  await shot(page, "kundenfirmen");
  await sound(page);
});

for (const [device, width, height] of [["iPhone", 390, 844], ["iPad", 820, 1180]] as const)
  test(`Bedienbar auf ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/anmelden");
    await expect(page.getByRole("button", { name: "Eva Probe" })).toBeVisible();
    await sound(page);
    await shot(page, `${device}-anmelden`);
    await enter(page, "Eva Probe");
    await shot(page, `${device}-uebersicht`);
    await page.goto("/konto");
    for (const area of ["Firmenprofil", "Team", "Verbindungen", "Sicherheit"]) {
      await page.getByRole("button", { name: area, exact: true }).click();
      await sound(page);
      await shot(page, `${device}-${area}`);
    }
  });
