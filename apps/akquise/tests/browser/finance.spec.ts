import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { browserCredentials } from "./credentials";
import { openWorkspace } from "./open-workspace";

// Erfundene Belege in der Wegwerf-Datenbank; braucht FINANCE_MODULE_ENABLED=true auf dem Testserver.
process.env.ALLOW_SYNTHETIC_SEED = "true";
process.env.FINANCE_MODULE_ENABLED = "true";
const access = browserCredentials();
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15000 });
test.beforeAll(async () => {
  test.setTimeout(120000);
  const { db } = await import("../../lib/db");
  const { seedFinance } = await import("../../scripts/seed-finance");
  const user = await db.user.findUniqueOrThrow({ where: { email: access.email } });
  await db.studioOrganization.upsert({ where: { id: "studiojeker" }, create: { id: "studiojeker", name: "Studiojeker", brand: {} }, update: {} });
  await db.financeAccess.upsert({ where: { userId: user.id }, create: { userId: user.id, organizationId: "studiojeker", role: "MANAGER" }, update: { role: "MANAGER" } });
  if (!(await db.financeOffer.count())) await seedFinance(user.id);
});
test.afterAll(async () => {
  // Andere Browsertests prüfen StudioONE ohne Finanzbereich.
  const { db } = await import("../../lib/db");
  await db.financeAccess.deleteMany({});
  await db.$disconnect();
});
async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-Mail").fill(access.email);
  await page.getByLabel("Passwort").fill(access.password);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await page.locator(".sidebar").waitFor();
}
const heading = (page: Page, name: RegExp | string) => expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
const accept = (page: Page) => page.on("dialog", (d) => void d.accept());

test("Offerte bis bezahlte Schlussrechnung in der Oberfläche", async ({ page }) => {
  test.setTimeout(150000);
  accept(page);
  await login(page);
  await openWorkspace(page, "Offerten");
  await page.getByRole("button", { name: "Neue Offerte" }).click();
  await page.getByRole("combobox", { name: /^Kunde/ }).selectOption({ label: "Beispiel Architektur AG" });
  await page.getByLabel("Projektbezeichnung").fill("Browsertest Film");
  await page.getByRole("combobox", { name: /^Aus dem Leistungskatalog/ }).selectOption({ label: "Drehtag mit Kamera und Licht · CHF 2’200.00 / Tag" });
  await page.getByRole("group", { name: "Position 1" }).getByLabel("Menge").fill("2");
  await page.getByRole("button", { name: "Freie Position hinzufügen" }).click();
  const free = page.getByRole("group", { name: "Position 2" });
  await free.getByLabel("Bezeichnung").fill("Requisiten");
  await free.getByLabel("Einzelpreis CHF").fill("1'000,50");
  await free.getByRole("combobox", { name: /^MWST/ }).selectOption("2.6");
  await page.getByLabel("Gesamtrabatt %").fill("10");
  // 4400 + 1000.50 = 5400.50, minus 10 %: 3960.00 zu 8.1 % und 900.45 zu 2.6 %
  await expect(page.locator(".finance-totals .is-total")).toContainText("5’204.62");
  await expect(page.locator(".finance-save")).toHaveText("Gespeichert");
  await page.getByRole("button", { name: "Fertigstellen" }).click();
  await heading(page, /^Offerte OF-/);
  const [pdf] = await Promise.all([page.request.get(await page.getByRole("link", { name: "PDF öffnen" }).getAttribute("href") as string)]);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await page.getByRole("button", { name: "Als angenommen markieren" }).click();
  await page.getByRole("button", { name: "In Auftrag umwandeln" }).click();
  await heading(page, /^Auftrag AU-/);
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await page.getByLabel(/Einzelne Leistungen/).check();
  await page.getByLabel("Menge für Drehtag mit Kamera und Licht").fill("1");
  await expect(page.getByText("Diese Rechnung: CHF 1’980.00 exkl. MWST")).toBeVisible();
  await page.getByRole("button", { name: "Rechnungsentwurf erstellen" }).click();
  await heading(page, "Teilrechnung, Entwurf");
  await page.getByRole("button", { name: "Rechnung abschliessen" }).click();
  await heading(page, /^Teilrechnung RE-/);
  await page.getByRole("button", { name: /^Auftrag AU-/ }).click();
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await page.getByRole("button", { name: "Rechnungsentwurf erstellen" }).click();
  await heading(page, "Schlussrechnung, Entwurf");
  await page.getByRole("button", { name: "Rechnung abschliessen" }).click();
  await heading(page, /^Schlussrechnung RE-/);
  await page.getByRole("button", { name: "Zahlung erfassen" }).click();
  await page.getByLabel("Betrag CHF").fill("500");
  await page.getByRole("button", { name: "Zahlung speichern" }).click();
  await expect(page.locator(".finance-head .finance-status")).toHaveText("Teilweise bezahlt");
  await page.getByRole("button", { name: "Zahlung erfassen" }).click();
  await page.getByRole("button", { name: "Zahlung speichern" }).click();
  await expect(page.locator(".finance-head .finance-status")).toHaveText("Bezahlt");
  await page.getByRole("button", { name: /^Auftrag AU-/ }).click();
  await expect(page.getByText("100 % verrechnet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rechnung erstellen" })).toHaveCount(0);
});

test("Entwurf bleibt nach Verlassen erhalten; Abo-Entwurf entsteht einmal", async ({ page }) => {
  accept(page);
  await login(page);
  await openWorkspace(page, "Rechnungen");
  await page.getByRole("button", { name: "Neue Rechnung" }).click();
  await page.getByRole("combobox", { name: /^Kunde/ }).selectOption({ label: "Muster Stiftung" });
  await page.getByLabel("Projektbezeichnung").fill("Wiederaufnahme");
  await page.getByRole("button", { name: "Alle Rechnungen" }).click();
  await page.getByRole("button", { name: /Wiederaufnahme/ }).click();
  await expect(page.getByLabel("Projektbezeichnung")).toHaveValue("Wiederaufnahme");
  await page.getByRole("button", { name: "Alle Rechnungen" }).click();
  await page.getByRole("button", { name: "Entwürfe erstellen" }).click();
  await expect(page.getByText("Die Entwürfe sind erstellt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entwürfe erstellen" })).toHaveCount(0);
});

for (const [name, width, height] of [["desktop", 1440, 1000], ["ipad", 820, 1180], ["ipad-quer", 1180, 820], ["iphone", 390, 844]] as const)
  test(`Darstellung und Barrierefreiheit ${name}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    await login(page);
    const check = async (label: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${label}: seitliches Scrollen`).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).include(".finance").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => `${label}: ${v.id} ${v.nodes[0].target}`)).toEqual([]);
      await page.screenshot({ path: `.local/finance-screenshots/${name}-${label}.png`, fullPage: true });
    };
    for (const section of ["Finanzübersicht", "Offerten", "Aufträge", "Rechnungen", "Offene Posten", "Stammdaten"]) {
      await openWorkspace(page, section);
      await page.locator(".finance").waitFor();
      if (section === "Finanzübersicht") await page.locator(".finance-chart").first().waitFor();
      await check(section);
    }
    await page.getByRole("button", { name: "Kunden", exact: true }).last().click();
    await check("Kunden");
    await openWorkspace(page, "Offerten");
    await page.getByRole("button", { name: /Social-Media-Start/ }).click();
    await page.getByLabel("Projektbezeichnung").waitFor();
    await check("Offerteneditor");
    await openWorkspace(page, "Aufträge");
    await page.getByRole("button", { name: /Produktlinie 2027/ }).click();
    await page.getByRole("button", { name: "Rechnung erstellen" }).click();
    await check("Auftrag");
    await openWorkspace(page, "Rechnungen");
    await page.getByRole("button", { name: /Porträts Vorstand/ }).click();
    await check("Rechnung");
  });
