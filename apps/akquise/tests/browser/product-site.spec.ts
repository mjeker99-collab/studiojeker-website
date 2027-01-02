import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  "",
  "/funktionen",
  "/demo",
  "/preise",
  "/registrierung",
  "/login",
  "/kundenbereich",
  "/hilfe",
  "/kontakt",
  "/impressum",
  "/datenschutz",
];
const sizes = [
  { name: "Desktop", width: 1440, height: 900 },
  { name: "iPad", width: 820, height: 1180 },
  { name: "Smartphone", width: 390, height: 844 },
];

for (const { name, ...viewport } of sizes)
  test(`Produktwebsite ${name}: alle Seiten lesbar, zugänglich, ohne Querscrollen`, async ({
    page,
  }) => {
    test.setTimeout(180000);
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const path of pages) {
      const response = await page.goto(`/produkt${path}`);
      expect(response?.status(), path).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        path,
      ).toBeLessThanOrEqual(0);
      expect(
        await page.locator('meta[name="description"]').getAttribute("content"),
      ).toBeTruthy();
      expect(
        await page.locator('link[rel="canonical"]').getAttribute("href"),
      ).toContain(`/produkt${path}`);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(
        result.violations.map((v) => `${path} ${v.id}: ${v.nodes[0]?.html}`),
      ).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

test("Demo: Änderung hebt die Freigabe auf, Entwurf übersteht das Neuladen, nichts wird gesendet", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.url());
  });
  await page.goto("/produkt/demo");
  await page.getByRole("radio", { name: /Newsletter vorbereiten/ }).check();
  await page.getByRole("button", { name: "Vorarbeit starten" }).click();
  await page.getByRole("button", { name: "Vorschau öffnen" }).click();
  const subject = page.getByLabel("Titel oder Betreff");
  await subject.fill("");
  await expect(
    page.getByRole("button", { name: "Weiter zur Freigabe" }),
  ).toBeDisabled();
  await subject.fill("Eigener Betreff");
  await page.reload();
  await expect(subject).toHaveValue("Eigener Betreff");
  await page.getByRole("button", { name: "Weiter zur Freigabe" }).click();
  const run = page.getByRole("button", { name: "Ausführen (Demo)" });
  await expect(run).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(run).toBeEnabled();
  await page.getByRole("button", { name: "Text ändern" }).click();
  await subject.fill("Nochmals geändert");
  await page.getByRole("button", { name: "Weiter zur Freigabe" }).click();
  await expect(run).toBeDisabled();
  await page.getByRole("checkbox").check();
  await run.click();
  await expect(page.getByRole("status")).toContainText("nichts versendet");
  await page
    .getByRole("button", { name: "Andere Aufgabe ausprobieren" })
    .click();
  await expect(
    page.getByRole("button", { name: "Vorarbeit starten" }),
  ).toBeVisible();
  expect(writes).toEqual([]);
});

test("Von den Preisen über die Registrierung in den Kundenbereich", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.url());
  });
  await page.goto("/produkt/preise");
  await page.getByRole("link", { name: "Pro wählen" }).click();
  await expect(page.getByRole("radio", { name: /^Pro,/ })).toBeChecked();
  await page.getByRole("button", { name: "Weiter zum Konto" }).click();
  await page.getByRole("button", { name: "Weiter zur Zahlung" }).click();
  await expect(page.getByText("Bitte ausfüllen.").first()).toBeVisible();
  await page.getByLabel("Dein Name").fill("Petra Muster");
  await page.getByLabel("E-Mail-Adresse").fill("petra@example.com");
  await page.getByRole("button", { name: "Weiter zur Zahlung" }).click();
  await expect(page.getByText("CHF 1’239")).toBeVisible();
  await page.getByRole("button", { name: "Ohne Zahlung weiter" }).click();
  await page.getByLabel("Name des Arbeitsbereichs").fill("TEST Musterfirma");
  await page.getByRole("button", { name: "Weiter zum Unternehmen" }).click();
  await page.getByLabel(/Dein Angebot/).fill("Möbel aus Holz");
  await page.getByRole("button", { name: "Weiter zum Auftritt" }).click();
  await page.getByRole("button", { name: "Weiter zur Zielgruppe" }).click();
  await page.getByLabel("Deine wichtigste Zielgruppe").fill("Bauherrschaften");
  await page.getByRole("button", { name: "Weiter zu den Kanälen" }).click();
  await page.getByRole("checkbox", { name: "Newsletter" }).check();
  await page.getByRole("button", { name: "Weiter zur ersten Aufgabe" }).click();
  await page.getByRole("button", { name: "Kundenbereich öffnen" }).click();
  await expect(
    page.getByRole("heading", { name: "TEST Musterfirma" }),
  ).toBeVisible();
  await expect(page.getByText("1 von 10")).toBeVisible();
  expect(writes).toEqual([]);
});

test("Mobile Navigation öffnet, führt weiter und schliesst mit Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/produkt");
  const menu = page.getByRole("button", { name: "Menü" });
  await menu.click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .getByRole("link", { name: "Preise" })
    .click();
  await expect(page).toHaveURL(/\/produkt\/preise$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});
