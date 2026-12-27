import { openWorkspace } from "./open-workspace";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
const access =
  process.env.E2E_EMAIL && process.env.E2E_PASSWORD
    ? `Lokales synthetisches Konto: ${process.env.E2E_EMAIL}\nEinmaliges Passwort: ${process.env.E2E_PASSWORD}`
    : readFileSync(".local/demo-access.txt", "utf8");
const credential = access.match(
  /Lokales synthetisches Konto: (\S+)\s+Einmaliges Passwort: (\S+)/,
)!;

test("Newsletter in drei Schritten: duplizieren, schreiben, prüfen, bereit, herunterladen", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  await page.getByLabel("E-Mail", { exact: true }).fill(credential[1]);
  await page.getByLabel("Passwort", { exact: true }).fill(credential[2]);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
  const imported = await page.request.post("/api/hub/newsletter/import", {
    headers: { Origin: new URL(page.url()).origin }, data: {},
  });
  expect(imported.ok(), await imported.text()).toBe(true);
  await openWorkspace(page, "Newsletter");
  const source = page.locator("article[data-content-id]").filter({
    has: page.getByRole("heading", { name: "Newsletter 02 · Visibility", exact: true }),
  }).first();
  await source.getByRole("button", { name: "Duplizieren", exact: true }).click();
  const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
  await expect(editor.getByRole("heading", { name: /Newsletter 02 · Visibility · Kopie/ })).toBeVisible();
  await expect(editor.getByText("Entwurf", { exact: true })).toBeVisible();
  // One primary action, everyday wording, KI-Assistent beside the fields.
  await expect(editor.getByRole("region", { name: "KI-Assistent" })).toBeVisible();
  await expect(editor.getByLabel("Was soll der Newsletter enthalten?")).toBeVisible();
  // Manual template fields are collapsed by default.
  await expect(editor.getByLabel(/Titelbereich · Text/)).toHaveCount(0);
  await expect(editor).not.toContainText(/Preheader|Audience|GitHub|GPT/);
  await editor.getByLabel("Betreff", { exact: true }).fill("Browserprüfung Betreff");
  await editor.getByText("Weitere Angaben", { exact: true }).click();
  await editor.getByLabel("Name (nur intern)").fill("Browserprüfung Newsletter");
  await editor.getByRole("button", { name: "Manuell bearbeiten" }).click();
  await editor.getByText("Titelbereich", { exact: true }).click();
  await editor.getByLabel(/Titelbereich · Text/).first().fill("Unsere neue Headline");
  const iframe = editor.frameLocator('iframe[title="Newsletter HTML-Vorschau"]');
  await expect(iframe.getByRole("heading", { name: "Unsere neue Headline" })).toBeVisible();
  await expect(iframe.locator("a[href]")).toHaveCount(0);
  await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert", { timeout: 15000 });
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    if (width <= 1180)
      await editor
        .getByRole("group", { name: "Ansicht wählen" })
        .getByRole("button", { name: /^Vorschau/ })
        .click();
    await editor
      .getByRole("button", { name: width === 390 ? "Mobil · 390 px" : "Desktop · 700 px", exact: true })
      .click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect
      .poll(async () => iframe.locator("body").evaluate((el) => {
        const viewport = el.ownerDocument.documentElement.clientWidth;
        return { overflow: el.scrollWidth > viewport, viewport };
      }), { message: `Newsletter overflow at app viewport ${width}px` })
      .toMatchObject({ overflow: false, viewport: width === 390 ? 390 : 700 });
  }
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect(editor.locator('iframe[title="Newsletter HTML-Vorschau"]')).toHaveAttribute("sandbox", "");
  const results = await new AxeBuilder({ page })
    .include('[aria-label="Newsletter bearbeiten"]')
    .exclude("iframe")
    .analyze();
  expect(results.violations).toEqual([]);

  // Step 2: check and mark as ready.
  const next = editor.getByRole("button", { name: /Weiter zur Prüfung/ });
  await next.scrollIntoViewIfNeeded();
  await next.click();
  await expect(editor.getByRole("heading", { name: "Automatische Kontrolle" })).toBeVisible();
  const ready = editor.getByRole("button", { name: "Als bereit markieren" });
  await expect(ready).toBeDisabled();
  await editor.getByLabel(/Ich habe Texte, Bilder, Links/).check();
  await ready.scrollIntoViewIfNeeded();
  await ready.click();
  await expect(page.getByRole("status").filter({ hasText: "bereit für Mailchimp" }).first()).toBeVisible();
  await expect(editor.getByText("Bereit", { exact: true })).toBeVisible();
  // Step 3: no Mailchimp in CI, download stays possible. Nothing is sent.
  await expect(editor).toContainText("Der Newsletter wird zuerst als Entwurf in Mailchimp angelegt");
  await editor.getByText("Herunterladen", { exact: true }).click();
  const download = page.waitForEvent("download");
  await editor.getByRole("button", { name: "HTML & Text herunterladen" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.(html|txt)$/);

  // A later edit resets the status to «Entwurf».
  await editor.getByRole("button", { name: "1 Schreiben" }).click();
  await editor.getByLabel("Betreff", { exact: true }).fill("Browserprüfung Betreff geändert");
  await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert", { timeout: 15000 });
  await expect(editor.getByText("Entwurf", { exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "← Alle Newsletter" }).click();
  const copy = page.locator("article[data-content-id]").filter({
    has: page.getByRole("heading", { name: "Browserprüfung Newsletter", exact: true }),
  });
  await expect(copy.getByText("Entwurf", { exact: true })).toBeVisible();
});
