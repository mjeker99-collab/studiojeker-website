import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { browserCredentials } from "./credentials";
import { v1Groups } from "../../lib/workspace-navigation";
import { v1NavGroups } from "../../lib/v1-navigation";

// StudioONE V1, Phase A2.1: Navigation D+ und AI-first-Cockpit. Nur in einem Build mit dem V1-Schalter.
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
    page.getByRole("heading", { name: "Was möchtest du heute erreichen?" }),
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
async function userMenu(page: Page) {
  const nav = await openNav(page);
  const profile = nav.getByRole("button", { name: /^Benutzerprofil/ });
  // In der Entwicklungsumgebung kann das Next.js-Symbol unten links darüber liegen.
  await profile.dispatchEvent("click");
  const menu = page.getByRole("menu", { name: "Benutzermenü" });
  await expect(menu).toBeVisible();
  return menu;
}
async function expandNav(page: Page) {
  const expand = page.getByRole("button", { name: "Navigation ausklappen" });
  if (await expand.isVisible()) {
    await expand.dispatchEvent("click");
    await expect(page.locator(".sidebar[data-compact]")).toHaveCount(0);
  }
}
async function noTruncation(page: Page) {
  const cut = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        ".v1-sidenav .v1-nav-text, .v1-tile-name, .v1-tile-desc",
      ),
    )
      .filter(
        (el) =>
          el.offsetParent !== null &&
          (el.scrollWidth > el.clientWidth + 1 ||
            getComputedStyle(el).textOverflow === "ellipsis"),
      )
      .map((el) => el.textContent),
  );
  expect(cut).toEqual([]);
}

const sizes = [
  ["desktop-1440", 1440, 900],
  ["desktop-1920", 1920, 1080],
  ["ipad-hoch", 820, 1180],
  ["ipad-quer", 1180, 820],
  ["iphone", 390, 844],
] as const;

for (const [name, width, height] of sizes) {
  test(`V1 ${name}: Navigation D+, AI-first-Cockpit und Studios`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const chromium = browserName === "chromium";
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Cockpit: Begrüssung, zentrale KI-Eingabe, höchstens 4 Schnellstarts
    const cockpit = page.locator(".v1-cockpit");
    await expect(cockpit.locator(".v1-hello h1")).toHaveText(
      /^Guten (Morgen|Tag|Abend), /,
    );
    const ask = cockpit.locator(".v1-ask");
    await expect(ask.locator("textarea")).toHaveAttribute(
      "placeholder",
      "Beschreibe deine Idee, deine Aufgabe oder dein Ziel …",
    );
    await expect(ask.locator(".v1-examples .chip")).toHaveText([
      "Kampagne planen",
      "Content erstellen",
      "Kunden gewinnen",
      "Newsletter erstellen",
    ]);
    await expect(cockpit.getByText("Offerte erstellen")).toHaveCount(0);
    for (const label of [
      "Datei anhängen",
      "Bild anhängen",
      "Verlauf deiner Aufträge",
      "Vollbild",
      "Auftrag starten",
    ])
      await expect(ask.getByRole("button", { name: label })).toBeVisible();
    expect(await cockpit.locator(".v1-today > li").count()).toBeLessThanOrEqual(
      5,
    );
    expect(
      await cockpit
        .locator("section[aria-labelledby=v1-recent-title] .v1-recent > li")
        .count(),
    ).toBeLessThanOrEqual(5);
    await expect(cockpit.locator("button.v1-tile")).toHaveCount(6);
    // Keine Null- oder Platzhalter-Kennzahlen, keine doppelten Firmen-Chips, keine Topbar im Cockpit
    await expect(cockpit.getByText("Nicht verfügbar")).toHaveCount(0);
    await expect(
      cockpit.locator(".v1-figures dd", { hasText: /^0$/ }),
    ).toHaveCount(0);
    await expect(page.locator(".v1-topbar")).toHaveCount(0);
    await expect(
      page.getByText(/Beispielabo|Upgrade|Schritt \d von 6/),
    ).toHaveCount(0);
    await noOverflow(page);
    await noTruncation(page);
    if (chromium)
      await page.screenshot({
        path: `${shots}/${name}-cockpit.png`,
        fullPage: true,
      });

    // Navigation D+: Reihenfolge, keine Favoriten/Sterne, kein KI-, Hilfe- oder Abmelde-Eintrag
    let nav = await openNav(page);
    if (width > 1024 && width <= 1280) {
      await expect(page.locator(".sidebar[data-compact]")).toBeVisible();
      await expandNav(page);
    }
    if (width > 1280) {
      // Einklappen zur Symbolleiste und wieder ausklappen
      await nav
        .getByRole("button", { name: "Navigation verkleinern" })
        .dispatchEvent("click");
      await expect(page.locator(".sidebar[data-compact]")).toBeVisible();
      await noOverflow(page);
      await expandNav(page);
    }
    await expect(
      nav.getByRole("button", { name: "Cockpit", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(nav.locator(".v1-nav-group-toggle")).toHaveText(
      v1NavGroups.map((g) => g.label),
    );
    await expect(
      nav.getByText(/Favorit|StudioONE AI|^Hilfe$|^Abmelden$/),
    ).toHaveCount(0);
    await expect(nav.locator(".v1-star, .v1-favs")).toHaveCount(0);
    await expect(
      nav.getByRole("button", { name: "Einstellungen", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("button", { name: /^Benutzerprofil/ }),
    ).toBeVisible();
    await noTruncation(page);
    if (chromium) {
      const axe = await new AxeBuilder({ page })
        .include(".v1-sidenav")
        .analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
    }
    // Berührungsflächen mindestens 44 px
    const small = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          ".v1-sidenav .v1-nav-link, .v1-sidenav .v1-nav-group-toggle",
        ),
      )
        .filter((el) => el.offsetParent !== null)
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.textContent),
    );
    expect(small).toEqual([]);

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
    await groupToggle(nav, "Kunden & Verkauf").click();
    await noTruncation(page);
    if (chromium)
      await page.screenshot({
        path: `${shots}/${name}-nav-untermenue.png`,
        fullPage: width < 1000,
      });

    // Benutzermenü: Profil, Hilfe, Abmelden
    const menu = await userMenu(page);
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Mein Profil",
      "Hilfe",
      "Abmelden",
    ]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    // Direkte Ziele, genau eine aktive Markierung
    await go(page, "Kunden & Verkauf", "Akquise-Mails");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Wie gewinnen und betreuen wir Kunden?",
      }),
    ).toBeVisible();
    expect(await activeLinks(page)).toBe(1);
    if (width <= 1024)
      await expect(page.locator(".sidebar[data-menu='open']")).toHaveCount(0);

    await go(page, "Kunden & Verkauf", "Masterliste");
    await expect(page.locator("#masterliste-werkzeuge")).toHaveAttribute(
      "open",
      "",
    );
    expect(await activeLinks(page)).toBe(1);

    await go(page, "Content Studio", "Foto & Bild");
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

    // StudioONE AI im Arbeitsbereich: Kontext, Vollbild, Schliessen
    await go(page, "Publikation", "Newsletter");
    await page
      .locator(".v1-topbar")
      .getByRole("button", { name: "StudioONE AI" })
      .click();
    const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
    await expect(dialog.getByLabel("Bezug deiner Anweisung")).toContainText(
      "Publikation · Newsletter",
    );
    await expect(dialog.getByLabel("Auftrag ausführen in")).toHaveValue(
      "Newsletter",
    );
    await expect(
      dialog.getByRole("button", { name: "Datei anhängen" }),
    ).toBeVisible();
    if (chromium)
      await page.screenshot({ path: `${shots}/${name}-ai-arbeitsbereich.png` });
    await dialog.getByRole("button", { name: "Vollbild" }).click();
    await expect(page.locator(".v1-assistant[data-full]")).toBeVisible();
    if (chromium)
      await page.screenshot({ path: `${shots}/${name}-ai-vollbild.png` });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Alle Studios über die vereinfachten Kacheln erreichbar
    for (const group of studios) {
      nav = await openNav(page);
      await nav.getByRole("button", { name: "Cockpit", exact: true }).click();
      await page
        .getByRole("button", { name: `${group.label} öffnen`, exact: true })
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: group.studio!.question }),
      ).toBeVisible();
      expect(await activeLinks(page)).toBeLessThanOrEqual(1);
      await noOverflow(page);
    }
    expect(errors).toEqual([]);
  });
}

test("V1: Favoritendaten bleiben erhalten, die Navigation zeigt keine Favoriten", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const stored = await page.evaluate(async () => {
    const r = await fetch("/api/me/preferences", { cache: "no-store" });
    return r.status;
  });
  expect(stored).toBe(200);
  const nav = await openNav(page);
  await expect(nav.getByText(/Favorit/)).toHaveCount(0);
  await expect(nav.locator("[aria-pressed]")).toHaveCount(0);
});

test("V1: Auswahl und Kontext bleiben beim Auf- und Zuklappen erhalten", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await go(page, "Kunden & Verkauf", "Akquise-Mails");
  await page.getByRole("button", { name: "10", exact: true }).click();
  const selected = await page
    .getByText(/[1-9]\d* Kontakte ausgewählt\./)
    .innerText();
  const nav = await openNav(page);
  for (const label of [
    "Marketing",
    "Projekte & Organisation",
    "Kunden & Verkauf",
    "Publikation",
  ])
    await groupToggle(nav, label).click();
  await expect(page.getByText(selected)).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Wie gewinnen und betreuen wir Kunden?",
    }),
  ).toBeVisible();
});

test("V1: Projektkontext bleibt in StudioONE AI erhalten und lässt sich lösen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await go(page, "Projekte & Organisation", "Aktive Projekte");
  const open = page.getByRole("button", { name: "Weiterarbeiten" }).first();
  test.skip(
    !(await open.isVisible()),
    "Keine aktiven Projekte in dieser Datenbank",
  );
  const title = await page
    .locator(".v1-recent > li strong")
    .first()
    .innerText();
  await open.click();
  await page
    .locator(".v1-topbar")
    .getByRole("button", { name: "StudioONE AI" })
    .click();
  const dialog = page.getByRole("dialog", { name: "StudioONE AI" });
  const context = dialog.getByLabel("Bezug deiner Anweisung");
  await expect(context).toContainText(title);
  await dialog
    .getByRole("button", { name: "Ohne dieses Projekt fortfahren" })
    .click();
  await expect(context).not.toContainText(title);
});

test("V1: Auftrag im Cockpit führt ins passende Studio und bleibt im Verlauf", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page
    .locator(".v1-cockpit textarea")
    .fill("Erstelle eine Offerte für die Garage Lanz");
  await expect(page.locator(".v1-cockpit .v1-plan")).toContainText("Business");
  await page
    .locator(".v1-cockpit")
    .getByRole("button", { name: "Auftrag starten" })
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
  // Vollbild der zentralen Eingabe
  await page
    .locator(".v1-cockpit")
    .getByRole("button", { name: "Vollbild", exact: true })
    .click();
  const full = page.getByRole("dialog", { name: "StudioONE AI im Vollbild" });
  await expect(full.locator("textarea")).toBeVisible();
  await page.screenshot({ path: `${shots}/cockpit-ai-vollbild.png` });
  await full.getByRole("button", { name: "Vollbild verlassen" }).click();
  await expect(full).toHaveCount(0);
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
    const nav = await openNav(page);
    await nav
      .getByRole("button", { name: "Einstellungen", exact: true })
      .click();
    await expect(page.locator("main h1")).toHaveCount(1);
    expect(await activeLinks(page)).toBe(1);
    for (const item of ["Mein Profil", "Hilfe"]) {
      const menu = await userMenu(page);
      await menu.getByRole("menuitem", { name: item }).click();
      await expect(page.locator("main h1")).toHaveCount(1);
      expect(await activeLinks(page), item).toBe(1);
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
  await go(page, "Kunden & Verkauf", "Akquise-Mails");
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
  await go(page, "Kunden & Verkauf", "Kontakte");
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
  const menu = await userMenu(page);
  await menu.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(
    page.getByRole("button", { name: /Sicher anmelden/ }),
  ).toBeVisible();
  await signIn(page);
});
