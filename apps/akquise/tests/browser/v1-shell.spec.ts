import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { browserCredentials } from "./credentials";
import { v1Groups } from "../../lib/workspace-navigation";
import { v1NavGroups } from "../../lib/v1-navigation";

// StudioONE V1, Navigation Variante B. Nur in einem Build mit dem V1-Schalter.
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
function groupToggle(nav: Locator, label: string) {
  return nav
    .locator(".v1-nav-groups")
    .getByRole("button", { name: label, exact: true });
}
/** Öffnet eine Gruppe (falls zu) und wählt einen Eintrag. */
/** Bezeichnung exakt, bei Statusseiten mit dem Zusatz «In Vorbereitung». */
function label(item: string) {
  const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}\\s*(In Vorbereitung)?$`);
}
async function go(page: Page, group: string, item: string) {
  const nav = await openNav(page);
  const toggle = groupToggle(nav, group);
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await nav
    .locator(".v1-nav-group[data-open] .v1-nav-sub .v1-nav-row")
    .filter({ has: page.locator(".v1-nav-text", { hasText: label(item) }) })
    .locator(".v1-nav-link")
    .click();
}
async function activeLinks(page: Page) {
  // Auch bei geschlossenem Menü (iPad hoch, Smartphone) im DOM zählen.
  return page.locator('.v1-sidenav [aria-current="page"]').count();
}
async function noOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}
async function resetFavorites(page: Page, favorites: string[]) {
  // Im Browser senden, damit der Ursprung wie bei der Anwendung stimmt.
  const result = await page.evaluate(async (list) => {
    const r = await fetch("/api/me/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorites: list, at: Date.now() }),
    });
    return `${r.status} ${await r.text()}`;
  }, favorites);
  expect(result).toMatch(/^200 /);
}

const sizes = [
  ["desktop-1440", 1440, 900],
  ["desktop-1920", 1920, 1080],
  ["ipad-hoch", 820, 1180],
  ["ipad-quer", 1180, 820],
  ["iphone", 390, 844],
] as const;

for (const [name, width, height] of sizes) {
  test(`V1 ${name}: Navigation Variante B, Cockpit und Studios`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    await resetFavorites(page, [
      "akquise.mails",
      "pub.newsletter",
      "pub.website",
    ]);
    await page.reload();
    const chromium = browserName === "chromium";

    // Cockpit bleibt: sechs Studio-Kacheln, keine Abo-Elemente, keine Schrittanzeige
    const cockpit = page.locator(".v1-cockpit");
    await expect(cockpit.locator(".v1-tile")).toHaveCount(6);
    await expect(
      page.getByText(
        /Beispielabo|Upgrade|Schritt \d von 6|Gemeinsame Bereiche/,
      ),
    ).toHaveCount(0);
    await noOverflow(page);

    // Reihenfolge der Navigation
    let nav = await openNav(page);
    const compact = width > 1024 && width <= 1280;
    if (compact) {
      // iPad quer: schmale Leiste, ausklappbar
      await expect(page.locator(".sidebar[data-compact]")).toBeVisible();
      // In der Entwicklungsumgebung liegt das Next.js-Symbol unten links darüber.
      await nav
        .getByRole("button", { name: "Navigation ausklappen" })
        .dispatchEvent("click");
      await expect(page.locator(".sidebar[data-compact]")).toHaveCount(0);
    }
    await expect(
      nav.getByRole("button", { name: "Cockpit", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      nav.getByRole("button", { name: "StudioONE AI", exact: true }),
    ).toBeVisible();
    const favs = nav.getByRole("region", { name: "Meine Favoriten" });
    await expect(favs.locator(".v1-nav-link")).toHaveText([
      "Akquise",
      "Newsletter",
      "Website",
    ]);
    await expect(nav.locator(".v1-nav-group-toggle")).toHaveText(
      v1NavGroups.map((g) => g.label),
    );
    for (const label of [
      "Einstellungen",
      "Hilfe",
      "Benutzerprofil",
      "Abmelden",
    ])
      await expect(
        nav.getByRole("button", { name: label, exact: true }),
      ).toBeVisible();
    if (chromium) {
      const axe = await new AxeBuilder({ page })
        .include(".v1-sidenav")
        .analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await page.screenshot({
        path: `${shots}/${name}-nav-gesamt.png`,
        fullPage: width < 1000,
      });
    }

    // Akkordeon: höchstens eine Gruppe offen, erneuter Klick schliesst, kein Seitenwechsel
    const heading = await page.locator("main h1").first().innerText();
    for (const g of v1NavGroups) {
      const toggle = groupToggle(nav, g.label);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(nav.locator(".v1-nav-group[data-open]")).toHaveCount(1);
      await expect(
        nav.locator(".v1-nav-group[data-open] .v1-nav-sub > li"),
      ).toHaveCount(g.items.length);
    }
    await groupToggle(nav, "Auswertungen").click();
    await expect(nav.locator(".v1-nav-group[data-open]")).toHaveCount(0);
    await expect(page.locator("main h1").first()).toHaveText(heading);
    await groupToggle(nav, "Publikation").click();
    if (chromium)
      await page.screenshot({
        path: `${shots}/${name}-nav-untermenue.png`,
        fullPage: width < 1000,
      });

    // Direkte Ziele, genau eine aktive Markierung
    await go(page, "Akquise", "Akquise-Mails");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Wie gewinnen und betreuen wir Kunden?",
      }),
    ).toBeVisible();
    expect(await activeLinks(page)).toBe(1);
    if (width <= 1024)
      await expect(page.locator(".sidebar[data-menu='open']")).toHaveCount(0);

    await go(page, "Kunden & Kontakte", "Masterliste");
    await expect(page.locator("#masterliste-werkzeuge")).toHaveAttribute(
      "open",
      "",
    );
    expect(await activeLinks(page)).toBe(1);

    await go(page, "Content Studio", "Foto & Bild");
    await expect(
      page.getByRole("heading", { name: "Was möchtest du erreichen?" }),
    ).toBeVisible();
    await expect(page.locator(".v1-area[aria-pressed='true']")).toHaveText(
      /Foto & Bild/,
    );
    expect(await activeLinks(page)).toBe(1);

    await go(page, "Medienbibliothek", "Videos");
    await expect(page.locator(".library").getByLabel("Inhaltstyp")).toHaveValue(
      "VIDEO",
    );
    expect(await activeLinks(page)).toBe(1);

    await go(page, "Business", "Offerten");
    await expect(
      page.getByRole("heading", { name: "Offerten ist in Vorbereitung" }),
    ).toBeVisible();
    expect(await activeLinks(page)).toBe(1);

    // Cockpit-Kachel öffnet denselben Bereich, Markierung bleibt eindeutig
    nav = await openNav(page);
    await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
    await page
      .locator(".v1-tile", { hasText: "Publishing Studio" })
      .getByRole("button", { name: "Publishing Studio öffnen" })
      .click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Wo und wann veröffentlichen wir?",
      }),
    ).toBeVisible();
    expect(await activeLinks(page)).toBe(1);
    nav = await openNav(page);
    await expect(
      nav.locator(".v1-nav-group[data-open] .v1-nav-link[aria-current='page']"),
    ).toHaveText("Newsletter");

    // StudioONE AI aus der Navigation: Bezug sichtbar, Vollbild, Schliessen
    await nav
      .getByRole("button", { name: "StudioONE AI", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
    await expect(dialog.getByLabel("Bezug deiner Anweisung")).toContainText(
      "Publishing Studio",
    );
    await dialog.getByRole("button", { name: "Vollbild" }).click();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Alle Studios über die Kacheln erreichbar
    for (const group of studios) {
      nav = await openNav(page);
      await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
      await page
        .locator(".v1-tile", { hasText: group.label })
        .getByRole("button", { name: `${group.label} öffnen` })
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: group.studio!.question }),
      ).toBeVisible();
      expect(await activeLinks(page)).toBeLessThanOrEqual(1);
      await noOverflow(page);
    }
    if (chromium && width < 1200) {
      nav = await openNav(page);
      await page.screenshot({ path: `${shots}/${name}-ipad-navigation.png` });
    }
  });
}

test("V1: Favoriten hinzufügen, entfernen, sortieren, nach Neuladen und erneutem Login", async ({
  page,
  browserName,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await resetFavorites(page, [
    "akquise.mails",
    "pub.newsletter",
    "pub.website",
  ]);
  await page.reload();
  let nav = await openNav(page);
  const region = () => nav.getByRole("region", { name: "Meine Favoriten" });
  const favs = () => region().locator(".v1-nav-link");

  // Hinzufügen über den Stern
  await groupToggle(nav, "Marketing").click();
  await nav
    .locator(".v1-nav-sub")
    .getByRole("button", { name: "Kampagnen zu den Favoriten hinzufügen" })
    .click();
  await expect(favs()).toHaveText([
    "Akquise",
    "Newsletter",
    "Website",
    "Kampagnen",
  ]);
  await expect(
    nav
      .locator(".v1-nav-sub")
      .getByRole("button", { name: "Kampagnen aus den Favoriten entfernen" }),
  ).toHaveAttribute("aria-pressed", "true");
  // Entfernen
  await groupToggle(nav, "Publikation").click();
  await nav
    .locator(".v1-nav-sub")
    .getByRole("button", { name: "Websites aus den Favoriten entfernen" })
    .click();
  await expect(favs()).toHaveText(["Akquise", "Newsletter", "Kampagnen"]);
  // Sortieren mit Auf/Ab (Weg für das iPad)
  await region().getByRole("button", { name: "Ordnen" }).click();
  await region().getByRole("button", { name: "Kampagnen nach oben" }).click();
  await expect(favs()).toHaveText(["Akquise", "Kampagnen", "Newsletter"]);
  // Sortieren per Drag-and-drop
  if (browserName === "chromium") {
    await region()
      .locator(".v1-fav-list > li", { hasText: "Newsletter" })
      .dragTo(region().locator(".v1-fav-list > li", { hasText: "Akquise" }));
    await expect(favs()).toHaveText(["Newsletter", "Akquise", "Kampagnen"]);
  }
  await page.screenshot({
    path: `${shots}/favoriten-ordnen-${browserName}.png`,
  });
  await region().getByRole("button", { name: "Fertig" }).click();
  const order = await favs().allInnerTexts();
  // Öffnen mit einem Klick
  await region()
    .getByRole("button", { name: "Kampagnen", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Was wollen wir erreichen?" }),
  ).toBeVisible();
  expect(await activeLinks(page)).toBe(1);
  // Ein- und ausklappen
  await region().getByRole("button", { name: "Meine Favoriten" }).click();
  await expect(favs()).toHaveCount(0);
  await region().getByRole("button", { name: "Meine Favoriten" }).click();
  await expect(favs()).toHaveText(order);
  // Nach Neuladen
  await page.reload();
  nav = await openNav(page);
  await expect(favs()).toHaveText(order);
  // Nach Abmelden und erneutem Anmelden
  await nav.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Sicher anmelden/ }),
  ).toBeVisible();
  await signIn(page);
  nav = await openNav(page);
  await expect(favs()).toHaveText(order);
  await page.screenshot({ path: `${shots}/favoriten-${browserName}.png` });
  // Bewusst geleerte Liste bleibt leer
  while ((await favs().count()) > 0)
    await region().locator(".v1-star").first().click();
  await expect(favs()).toHaveCount(0);
  await page.reload();
  nav = await openNav(page);
  await expect(
    nav.getByText(
      "Mit dem Stern neben einem Eintrag fügst du Favoriten hinzu.",
    ),
  ).toBeVisible();
  await expect(favs()).toHaveCount(0);
  // Standard über das Benutzerprofil wiederherstellen
  await nav
    .getByRole("button", { name: "Benutzerprofil", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Standardfavoriten wiederherstellen" })
    .click();
  await expect(favs()).toHaveText(["Akquise", "Newsletter", "Website"]);
});

test("V1: Auswahl und Kontext bleiben beim Auf- und Zuklappen erhalten", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await go(page, "Akquise", "Akquise-Mails");
  await page.getByRole("button", { name: "10", exact: true }).click();
  const selected = await page
    .getByText(/[1-9]\d* Kontakte ausgewählt\./)
    .innerText();
  const nav = await openNav(page);
  for (const label of ["Marketing", "Projekte", "Akquise", "Organisation"])
    await groupToggle(nav, label).click();
  const region = nav.getByRole("region", { name: "Meine Favoriten" });
  await region.getByRole("button", { name: "Meine Favoriten" }).click();
  await region.getByRole("button", { name: "Meine Favoriten" }).click();
  await expect(page.getByText(selected)).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Wie gewinnen und betreuen wir Kunden?",
    }),
  ).toBeVisible();
});

test("V1: Auftrag im Cockpit führt ins passende Studio und bleibt im Verlauf", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page
    .locator(".v1-cockpit textarea")
    .fill("Erstelle eine Offerte für die Garage Lanz");
  await page
    .locator(".v1-cockpit")
    .getByRole("button", { name: "Los" })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Wie organisieren und verrechnen wir?",
    }),
  ).toBeVisible();
  const nav = await openNav(page);
  await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
  await page
    .locator(".v1-cockpit")
    .getByRole("button", { name: "Verlauf deiner Aufträge" })
    .click();
  await expect(
    page.getByText("Erstelle eine Offerte für die Garage Lanz"),
  ).toBeVisible();
});

// Jeder Navigationseintrag öffnet ohne Fehler (verfügbare Bereiche und Statusseiten).
for (const width of [1440, 820]) {
  test(`V1 ${width}px: jeder Navigationseintrag öffnet ohne Fehler`, async ({
    page,
  }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width, height: width > 1000 ? 900 : 1180 });
    const failures: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() >= 500)
        failures.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    page.on("pageerror", (e) => failures.push(`Skriptfehler: ${e.message}`));
    await signIn(page);
    for (const group of v1NavGroups) {
      for (const item of group.items) {
        await go(page, group.label, item.label);
        await expect(page.locator("main h1")).toHaveCount(1);
        expect(await activeLinks(page), `${group.label} › ${item.label}`).toBe(
          1,
        );
        await page.waitForTimeout(500);
        const alerts = await page
          .locator("main [role=alert]:visible")
          .allTextContents();
        expect(alerts, `${group.label} › ${item.label}`).toEqual([]);
        expect(
          (await page.locator("main").innerText()).length,
          `${group.label} › ${item.label} leer`,
        ).toBeGreaterThan(80);
        await noOverflow(page);
      }
    }
    for (const label of ["Einstellungen", "Hilfe", "Benutzerprofil"]) {
      const nav = await openNav(page);
      await nav.getByRole("button", { name: label, exact: true }).click();
      await expect(page.locator("main h1")).toHaveCount(1);
      expect(await activeLinks(page)).toBe(1);
    }
    expect(failures).toEqual([]);
  });
}

test("V1: Akquise, Kontakte, Newsletter, Medienbibliothek und Einstellungen bedienbar", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await go(page, "Akquise", "Akquise-Mails");
  await expect(
    page.getByRole("heading", { name: "Kontakte auswählen" }),
  ).toBeVisible();
  for (const label of ["10", "25", "50", "100", "Alle"])
    await expect(
      page.getByRole("button", { name: label, exact: true }),
    ).toBeVisible();
  await page.getByRole("button", { name: "10", exact: true }).click();
  await expect(page.getByText(/[1-9]\d* Kontakte ausgewählt\./)).toBeVisible();
  await page.getByRole("button", { name: "Auswahl aufheben" }).click();
  await expect(page.getByText("0 Kontakte ausgewählt.")).toBeVisible();
  await go(page, "Kunden & Kontakte", "Kontakte");
  await expect(
    page
      .locator("main :is(td, li, article, p, strong, span):visible", {
        hasText: "Beispiel Architektur AG",
      })
      .first(),
  ).toBeVisible();
  const status = page
    .locator("label", { hasText: /^Status/ })
    .locator("select")
    .first();
  await status.selectOption("FOLLOW_UP");
  await status.selectOption("");
  await go(page, "Publikation", "Newsletter");
  await expect(
    page.locator(".newsletter-area, .newsletter-editor").first(),
  ).toBeVisible();
  await go(page, "Medienbibliothek", "Bilder");
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".library-drop")).toBeVisible();
  const nav = await openNav(page);
  await nav.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await expect(page.getByText(/Claude \(Anthropic\)/)).toBeVisible();
  await nav.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Sicher anmelden/ }),
  ).toBeVisible();
  await signIn(page);
});
