import { openWorkspace } from "./open-workspace";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const access = process.env.E2E_EMAIL && process.env.E2E_PASSWORD
  ? `Lokales synthetisches Konto: ${process.env.E2E_EMAIL}\nEinmaliges Passwort: ${process.env.E2E_PASSWORD}`
  : readFileSync(".local/demo-access.txt", "utf8");
const credential = access.match(/Lokales synthetisches Konto: (\S+)\s+Einmaliges Passwort: (\S+)/)!;

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-Mail", { exact: true }).fill(credential[1]);
  await page.getByLabel("Passwort", { exact: true }).fill(credential[2]);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
}
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [name, width, height] of [
  ["Desktop", 1440, 900],
  ["iPad quer", 1180, 820],
  ["iPad hoch", 820, 1180],
  ["Telefon", 390, 844],
] as const) {
  test(`Manrope, Logo C5 und Umschalter: ${name}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const fonts: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "font") fonts.push(r.url());
    });
    await signIn(page);
    const origin = new URL(page.url()).origin;

    // The real font files are loaded from this app and used for the interface.
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      const family = getComputedStyle(document.body).fontFamily.split(",")[0];
      return {
        family,
        weights: [...document.fonts]
          .filter((f) => f.status === "loaded" && family.includes(f.family.replaceAll('"', "")))
          .map((f) => f.weight),
        synthesis: getComputedStyle(document.body).fontSynthesis,
      };
    });
    expect(loaded.family).toMatch(/manrope/i);
    expect(loaded.weights).toEqual(expect.arrayContaining(["400", "500", "600"]));
    expect(loaded.synthesis).toBe("none");
    expect(fonts.length).toBeGreaterThan(0);
    for (const url of fonts) expect(new URL(url).origin).toBe(origin);

    // The logo keeps its proportions, is complete and leads to the overview.
    const logo = page.locator(".sidebar .app-brand a");
    const box = (await logo.locator("img").boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(603 / 135, 1);
    expect(box.x + box.width).toBeLessThanOrEqual(width);

    // «Weiterarbeiten» opens the newsletter that was edited last.
    expect(
      (await page.request.post("/api/hub/newsletter/import", { headers: { Origin: origin }, data: {} })).ok(),
    ).toBe(true);
    await openWorkspace(page, "Newsletter");
    await page
      .locator("article[data-content-id]")
      .filter({ has: page.getByRole("heading", { name: "Newsletter 02 · Visibility", exact: true }) })
      .first()
      .getByRole("button", { name: "Duplizieren", exact: true })
      .click();
    const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
    const title = await editor.locator(".newsletter-title-row h2").innerText();
    const subject = editor.getByLabel("Betreff", { exact: true });
    await subject.fill(`Grüsse aus Zürich ${width}`);
    await expect(editor.locator(".newsletter-save")).toHaveAttribute("data-state", "saved", { timeout: 15000 });

    const switcher = editor.getByRole("group", { name: "Ansicht wählen" });
    const preview = editor.locator(".newsletter-write-side");
    if (width > 1180) {
      await expect(switcher).toBeHidden();
      await expect(preview).toBeVisible();
      await expect(subject).toBeVisible();
    } else {
      await expect(preview).toBeHidden();
      await switcher.getByRole("button", { name: /Vorschau/ }).click();
      await expect(preview).toBeVisible();
      await expect(subject).toBeHidden();
      await switcher.getByRole("button", { name: "Bearbeiten" }).click();
      await expect(subject).toHaveValue(`Grüsse aus Zürich ${width}`);
    }
    expect(await fits(page)).toBe(true);

    await logo.click();
    const resume = page.locator(".simple-resume");
    await expect(resume.locator("h2")).toHaveText(title);
    await resume.getByRole("button", { name: "Weiterarbeiten" }).click();
    await expect(editor.getByLabel("Betreff", { exact: true })).toHaveValue(`Grüsse aus Zürich ${width}`);

    // Content studio: order and result side by side, or one at a time.
    await openWorkspace(page, "Content-Studio");
    const studio = page.locator(".studio-chat-split");
    await expect(studio).toBeVisible();
    if (width > 1180) {
      await expect(studio.locator(".studio-chat-order")).toBeVisible();
      await expect(studio.locator(".studio-chat-result")).toBeVisible();
    } else {
      await studio.getByRole("button", { name: /^Vorschau/ }).click();
      await expect(studio.locator(".studio-chat-result")).toBeVisible();
      await expect(studio.locator(".studio-chat-order")).toBeHidden();
      await studio.getByRole("button", { name: "Auftrag" }).click();
    }
    expect(await fits(page)).toBe(true);

    // Visible controls are large enough for touch.
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".shell button")]
        .filter((b) => b.checkVisibility())
        .map((b) => ({ t: b.innerText, r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.height < 43.5 || r.width < 43.5)
        .map(({ t }) => t),
    );
    expect(small).toEqual([]);
    const axe = await new AxeBuilder({ page }).include(".sidebar").include(".studio-chat-split").analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  });
}
