import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { browserCredentials } from "./credentials";
import { v1Groups } from "../../lib/workspace-navigation";

// StudioONE V1 (Cockpit + sechs Studios). Only meaningful in a build with the flag.
test.skip(
  process.env.NEXT_PUBLIC_STUDIOONE_V1 !== "true",
  "Nur mit NEXT_PUBLIC_STUDIOONE_V1=true",
);

const shots = ".local/concept-screenshots/studioone-v1";
mkdirSync(shots, { recursive: true });
const { email, password } = browserCredentials();
const studios = v1Groups.filter((g) => g.studio);

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-Mail", { exact: true }).fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await expect(
    page.getByRole("heading", { name: "Was möchtest du heute erledigen?" }),
  ).toBeVisible();
}
async function openNav(page: Page) {
  const menu = page.getByRole("button", { name: "Menü", exact: true });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Hauptnavigation", exact: true });
}
async function noOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

const sizes = [
  ["desktop-1440", 1440, 900],
  ["desktop-1920", 1920, 1080],
  ["ipad-hoch", 820, 1180],
  ["ipad-quer", 1180, 820],
  ["iphone", 390, 844],
] as const;

for (const [name, width, height] of sizes) {
  test(`V1 ${name}: Cockpit, alle Studios, Rückkehr, Assistent`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") writes.push(new URL(r.url()).pathname);
    });
    await signIn(page);

    // Cockpit: order and content
    const cockpit = page.locator(".v1-cockpit");
    await expect(cockpit.getByRole("heading", { level: 1 })).toContainText(
      /Guten (Morgen|Tag|Abend)/,
    );
    await expect(cockpit.getByText("Studiojeker GmbH")).toBeVisible();
    for (const title of [
      "Heute zu erledigen",
      "Zuletzt bearbeitet",
      "Deine Studios",
      "Kennzahlen",
    ])
      await expect(cockpit.getByRole("heading", { name: title })).toBeVisible();
    await expect(cockpit.locator(".v1-tile")).toHaveCount(6);
    await expect(cockpit.getByText("Nicht verfügbar").first()).toBeVisible();
    // No subscription elements and no step indicator in V1
    await expect(page.getByText(/Beispielabo|Upgrade|Schritt \d von 6/)).toHaveCount(0);
    await noOverflow(page);
    const axe = await new AxeBuilder({ page }).include(".v1-cockpit").analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    if (browserName === "chromium")
      await page.screenshot({ path: `${shots}/${name}-00-cockpit.png`, fullPage: true });

    // Every studio directly from the navigation, then back to the Cockpit
    for (const [i, group] of studios.entries()) {
      const nav = await openNav(page);
      await nav.getByRole("button", { name: group.label, exact: true }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: group.studio!.question }),
      ).toBeVisible();
      await expect(page.locator(".v1-kicker")).toContainText(group.label);
      await noOverflow(page);
      if (browserName === "chromium")
        await page.screenshot({
          path: `${shots}/${name}-0${i + 1}-${group.studio!.id}.png`,
          fullPage: width < 1000,
        });
    }
    const nav = await openNav(page);
    await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Deine Studios" })).toBeVisible();

    // Studio tile opens its studio
    await page
      .locator(".v1-tile", { hasText: "Publishing Studio" })
      .getByRole("button", { name: "Publishing Studio öffnen" })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Wo und wann veröffentlichen wir?" }),
    ).toBeVisible();

    // StudioONE AI: context visible, expands, closes with Escape
    await page.getByRole("button", { name: "StudioONE AI" }).click();
    const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Bezug deiner Anweisung")).toContainText(
      "Publishing Studio",
    );
    await dialog.getByRole("button", { name: "Vollbild" }).click();
    await expect(page.locator(".v1-assistant[data-full]")).toBeVisible();
    if (browserName === "chromium")
      await page.screenshot({ path: `${shots}/${name}-08-assistent.png` });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Content Studio: six visual areas, unavailable ones marked honestly
    const nav2 = await openNav(page);
    await nav2.getByRole("button", { name: "Content Studio", exact: true }).click();
    await expect(page.locator(".v1-area")).toHaveCount(6);
    await expect(
      page.locator(".v1-area[aria-disabled='true']"),
    ).toHaveCount(2);
    await page.locator(".v1-area", { hasText: "Foto & Bild" }).click();
    await expect(page.getByRole("heading", { name: "Was möchtest du erreichen?" })).toBeVisible();
    await noOverflow(page);
    if (browserName === "chromium")
      await page.screenshot({ path: `${shots}/${name}-09-content-erstellen.png`, fullPage: width < 1000 });

    // Navigating and reading must not write anything
    expect(writes.filter((w) => !/\/api\/(login|logout)/.test(w))).toEqual([]);
  });
}

test("V1: Auftrag im Cockpit führt ins passende Studio und bleibt im Verlauf", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const field = page.locator(".v1-cockpit textarea");
  await field.fill("Erstelle eine Offerte für die Garage Lanz");
  await page.locator(".v1-cockpit").getByRole("button", { name: "Los" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Wie organisieren und verrechnen wir?" }),
  ).toBeVisible();
  const nav = await openNav(page);
  await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
  await page.locator(".v1-cockpit").getByRole("button", { name: "Verlauf deiner Aufträge" }).click();
  await expect(
    page.getByText("Erstelle eine Offerte für die Garage Lanz"),
  ).toBeVisible();
  await expect(page.getByText("· Business Studio")).toBeVisible();
});

test("V1: Gemeinsame Bereiche, Aufgaben und Hilfe", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const nav = await openNav(page);
  await nav.getByText("Gemeinsame Bereiche").click();
  for (const label of ["Kunden und Kontakte", "Projekte", "Medienbibliothek", "Kalender", "Aufgaben"])
    await expect(nav.getByRole("button", { name: label, exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Aufgaben", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Aufgaben" })).toBeVisible();
  await page.getByRole("button", { name: "Hilfe", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Wo finde ich was?" })).toBeVisible();
  await page.getByRole("button", { name: /Neue Kunden gewinnen/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Wie gewinnen und betreuen wir Kunden?" }),
  ).toBeVisible();
});

// Bestehende Arbeitsbereiche im V1-Layout: alle erreichbar, ohne Fehler, Kernabläufe bedienbar.
const sectionsInV1 = v1Groups.flatMap((g) =>
  g.sections.map((s) => ({ group: g.label, ...s })),
);
for (const width of [1440, 820]) {
  test(`V1 ${width}px: jeder bestehende Arbeitsbereich öffnet ohne Fehler`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height: width > 1000 ? 900 : 1180 });
    const failures: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() >= 500)
        failures.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    page.on("pageerror", (e) => failures.push(`Skriptfehler: ${e.message}`));
    await signIn(page);
    for (const s of sectionsInV1) {
      if (s.section === "Übersicht") continue;
      const group = v1Groups.find((g) => g.label === s.group)!;
      if (group.shared) {
        if (s.section === "Hilfe") {
          if (width > 1024)
            await page.getByRole("button", { name: "Hilfe", exact: true }).click();
          else continue;
        } else {
          const nav = await openNav(page);
          const shared = nav.locator("details.v1-shared");
          if (!(await shared.getAttribute("open"))) await shared.locator("summary").click();
          await nav.getByRole("button", { name: s.label, exact: true }).click();
        }
      } else {
        const nav = await openNav(page);
        await nav.getByRole("button", { name: s.group, exact: true }).click();
        if (group.sections.length > 1)
          await page
            .getByRole("navigation", { name: `${s.group}-Navigation` })
            .getByRole("button", { name: s.label, exact: true })
            .click();
      }
      await expect(page.locator("main h1")).toHaveCount(1);
      await page.waitForTimeout(700);
      const alerts = await page.locator("main [role=alert]:visible").allTextContents();
      expect(alerts, `${s.group} › ${s.label}`).toEqual([]);
      const text = (await page.locator("main").innerText()).length;
      expect(text, `${s.group} › ${s.label} leer`).toBeGreaterThan(120);
      await noOverflow(page);
    }
    expect(failures).toEqual([]);
  });
}

test("V1: Akquise, Kontakte, Newsletter, Medienbibliothek und Einstellungen bedienbar", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1180, height: 820 });
  await signIn(page);
  // Akquise: Schnellauswahl und Aufheben, ohne Versand
  await (await openNav(page)).getByRole("button", { name: "Sales Studio", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Kontakte auswählen" })).toBeVisible();
  for (const label of ["10", "25", "50", "100", "Alle"])
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "10", exact: true }).click();
  await expect(page.getByText(/[1-9]\d* Kontakte ausgewählt\./)).toBeVisible();
  await page.getByRole("button", { name: "Auswahl aufheben" }).click();
  await expect(page.getByText("0 Kontakte ausgewählt.")).toBeVisible();
  // Kontakte: Liste, Suche und Statusfilter
  await page.getByRole("navigation", { name: "Sales Studio-Navigation" }).getByRole("button", { name: "Kontakte", exact: true }).click();
  await expect(
    page.locator("main :is(td, li, article, p, strong, span):visible", { hasText: "Beispiel Architektur AG" }).first(),
  ).toBeVisible();
  const status = page.locator("label", { hasText: /^Status/ }).locator("select").first();
  await status.selectOption("FOLLOW_UP");
  await status.selectOption("");
  // Newsletter
  await (await openNav(page)).getByRole("button", { name: "Publishing Studio", exact: true }).click();
  await expect(page.locator(".newsletter-area, .newsletter-editor").first()).toBeVisible();
  // Medienbibliothek mit Filtern
  await (await openNav(page)).getByRole("button", { name: "Content Studio", exact: true }).click();
  await page.getByRole("navigation", { name: "Content Studio-Navigation" }).getByRole("button", { name: "Medienbibliothek", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".library-drop")).toBeVisible();
  // Einstellungen: zentrale KI-Wahl
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await expect(page.getByText(/Claude \(Anthropic\)/)).toBeVisible();
  // Abmelden und erneut anmelden
  await page.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(page.getByRole("button", { name: /Sicher anmelden/ })).toBeVisible();
  await signIn(page);
});
