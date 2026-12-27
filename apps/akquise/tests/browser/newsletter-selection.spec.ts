import { openWorkspace } from "./open-workspace";
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const access = process.env.E2E_EMAIL && process.env.E2E_PASSWORD
  ? `Lokales synthetisches Konto: ${process.env.E2E_EMAIL}\nEinmaliges Passwort: ${process.env.E2E_PASSWORD}`
  : readFileSync(".local/demo-access.txt", "utf8");
const credential = access.match(/Lokales synthetisches Konto: (\S+)\s+Einmaliges Passwort: (\S+)/);
if (!credential) throw new Error("Lokaler synthetischer Testzugang fehlt.");

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-Mail", { exact: true }).fill(credential![1]);
  await page.getByLabel("Passwort", { exact: true }).fill(credential![2]);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
}

for (const width of [768, 1440]) {
  test(`Newsletter öffnen zeigt den richtigen Inhalt in der Vorschau (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    const imported = await page.request.post("/api/hub/newsletter/import", {
      headers: { Origin: new URL(page.url()).origin }, data: {},
    });
    expect(imported.ok(), await imported.text()).toBe(true);
    await openWorkspace(page, "Newsletter");
    await expect(page.getByRole("heading", { name: "Meine Newsletter" })).toBeVisible();
    const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
    for (const [title, expected] of [
      ["Newsletter 04 · Sichtbarkeit", "Sichtbarkeit ist kein Luxus."],
      ["Newsletter 03 · Sichtbarkeit im Abo", "Einmal auffallen ist gut."],
    ] as const) {
      const card = page.locator("article[data-content-id]").filter({
        has: page.getByRole("heading", { name: title, exact: true }),
      }).first();
      await card.getByRole("button", { name: "Öffnen", exact: true }).click();
      await expect(editor).toBeVisible();
      await expect(editor).toBeFocused();
      await expect(editor.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect.poll(async () => editor.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return r.top >= -5 && r.top < window.innerHeight - 60;
      }), { message: "Geöffneter Newsletter muss ohne Scrollen sichtbar sein" }).toBe(true);
      const preview = editor.locator('iframe[title="Newsletter HTML-Vorschau"]');
      await expect.poll(async () => (await preview.getAttribute("srcdoc")) || "").toContain(expected);
      await editor.getByRole("button", { name: "← Alle Newsletter" }).click();
      await expect(page.getByRole("heading", { name: "Meine Newsletter" })).toBeVisible();
    }
    // Link check in step «Prüfen»; never touches the shared imported newsletter.
    const card = page.locator("article[data-content-id]").filter({
      has: page.getByRole("heading", { name: "Newsletter 04 · Sichtbarkeit", exact: true }),
    }).first();
    await card.getByRole("button", { name: "Öffnen", exact: true }).click();
    await page.route("**/api/newsletter/check-links", async (route) => {
      const urls = (route.request().postDataJSON() as { urls: string[] }).urls;
      await route.fulfill({ status: 200, json: {
        results: urls.map((url) => ({ url, status: "reachable", detail: "Server erreichbar" })),
      } });
    });
    await editor.getByRole("button", { name: "2 Prüfen" }).click();
    await expect(editor.getByRole("heading", { name: "Automatische Kontrolle" })).toBeVisible();
    const tester = editor.getByRole("region", { name: "Newsletter-Links testen" });
    await tester.getByRole("button", { name: /Links testen/ }).click();
    await expect(tester.getByText("Server erreichbar").first()).toBeVisible();
    await expect(tester.locator('a[target="_blank"]').first()).toHaveAttribute("rel", /noopener/);
    await tester.getByRole("checkbox").first().check();
    await expect(tester.getByText(/1 von [0-9]+ Zielen manuell geprüft/)).toBeVisible();
    await expect(tester).not.toContainText(/promo_|\.link\./);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("Textnewsletter: Änderung erscheint in der Vorschau und wird automatisch gespeichert", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await signIn(page);
  const { user } = await (await page.request.get("/api/state")).json();
  const draft = {
    kind: "NEWSLETTER", ownerId: user.id, title: "KMU-Videos – Vorschautest " + Date.now(),
    subject: "Ihre Arbeit im Film", preheader: "Unternehmerfilm und Reel Duo",
    body: "Guten Tag\n\nEin Film für Ihren Betrieb.\nhttps://example.test/filmidee?utm_campaign=kmu_videos_unternehmerfilm_und_reel_duo_2026\nBeste Grüsse",
    audience: "Test", variants: [], campaignId: null, scheduledAt: null,
  };
  const response = await page.request.post("/api/hub/contents", {
    headers: { Origin: new URL(page.url()).origin }, data: draft,
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  await openWorkspace(page, "Newsletter");
  const card = page.locator(`article[data-content-id="${id}"]`);
  await expect(card.getByText("Entwurf", { exact: true })).toBeVisible();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/api/")) writes.push(new URL(request.url()).pathname);
  });
  await card.getByRole("button", { name: "Öffnen", exact: true }).click();
  const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
  const body = editor.frameLocator("iframe").locator("body");
  const view = editor.getByRole("group", { name: "Ansicht wählen" });
  await view.getByRole("button", { name: /^Vorschau/ }).click();
  await expect(body.getByText("Ein Film für Ihren Betrieb.", { exact: false })).toBeVisible();
  await expect(editor.frameLocator("iframe").locator("a[href]")).toHaveCount(0);
  await editor.getByRole("button", { name: /Mobil · 390/ }).click();
  await expect(editor.locator("iframe")).toHaveCSS("width", "390px");
  expect(writes).toEqual([]);
  await view.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await editor.getByLabel("Newsletter-Inhalt").fill("Lokal geänderter Text");
  await expect(body).toContainText("Lokal geänderter Text");
  await expect.poll(() => writes, { timeout: 10000 }).toEqual(["/api/hub/contents/" + id]);
  await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert");
  const state = await (await page.request.get("/api/hub/state")).json();
  const saved = state.contents.find((c: { id: string }) => c.id === id);
  expect(saved.version).toBe(2);
  expect(saved.versions[0].payload.body).toBe("Lokal geänderter Text");
  // Nothing is approved, transferred or sent by editing.
  expect(saved.status).toBe("DRAFT");
  expect(saved.mailchimpTransfers).toEqual([]);
});
