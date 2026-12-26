import { openWorkspace } from "./open-workspace";
import { test, expect, type Page, type Route } from "@playwright/test";
import { readFileSync } from "node:fs";

// Simulated KI-Assistent (no provider call, no cost). The newsletter itself is
// stored on the real test server, so preview, saving and reopening are real.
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

const christmas = {
  reply: "Weihnachtsausgabe vorbereitet.",
  title: "TEST – Weihnachtsnewsletter",
  subject: "Frohe Festtage",
  preheader: null,
  changes: [
    { key: "hero_headline.text.1", value: "Frohe Weihnachten und danke für Ihr Vertrauen" },
    { key: "intro_body.text.1", value: "Die Welt verändert sich rasant. Wir stellen uns den Herausforderungen." },
    { key: "hero_image.image.1", value: "https://www.studiojeker.ch/images/erfunden.jpg" },
  ],
  hideSections: ["offers_heading.text.1"],
  showSections: [],
  suggestions: [],
};

for (const viewport of [{ width: 1440, height: 1000 }, { width: 820, height: 1180 }]) {
  test(`KI-Auftrag (simuliert) erscheint gespeichert in der Vorschau – ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize(viewport);
    await signIn(page);
    const origin = new URL(page.url()).origin;
    expect((await page.request.post("/api/hub/newsletter/import", { headers: { Origin: origin }, data: {} })).ok()).toBe(true);
    const jobs: Record<string, unknown>[] = [];
    let releaseRun: () => void = () => {};
    const runGate = new Promise<void>((resolve) => { releaseRun = resolve; });
    let editedId = "";
    // Test 1: duplicate the KMU newsletter.
    await openWorkspace(page, "Newsletter");
    await expect(page.getByRole("heading", { name: "Meine Newsletter" })).toBeVisible();
    // Simulated AI only for the newsletter area (Content-Studio stays real).
    const fulfill = (route: Route, json: unknown) => route.fulfill({ status: 200, json });
    await page.route("**/api/studio/state**", (route) => fulfill(route, { config: { connected: true }, jobs }));
    await page.route("**/api/studio/newsletter-session", (route) => fulfill(route, { seriesId: "" }));
    await page.route("**/api/studio/jobs", (route) => {
      const body = route.request().postDataJSON();
      editedId = body.newsletterEdit.id;
      jobs.push({ id: "job-1", seriesId: "", status: "QUEUED", input: { request: { message: body.message, newsletterEdit: body.newsletterEdit } }, result: null, error: null });
      return fulfill(route, { id: "job-1" });
    });
    await page.route("**/api/studio/run/job-1", async (route) => {
      await runGate;
      Object.assign(jobs[0], { status: "SUCCEEDED", result: { reply: JSON.stringify(christmas) } });
      return fulfill(route, {});
    });
    // Apply like the server would: text changes saved, invented image skipped.
    await page.route("**/api/studio/newsletter-apply/job-1", async (route) => {
      const state = await (await page.request.get("/api/hub/state")).json();
      const content = state.contents.find((c: { id: string }) => c.id === editedId);
      const payload = content.versions[0].payload;
      const fields = { ...payload.newsletter.fields };
      for (const change of christmas.changes) if (!change.key.includes("image")) fields[change.key] = change.value;
      const next = { ...payload, title: christmas.title, newsletter: { ...payload.newsletter, fields, hidden: christmas.hideSections } };
      const saved = await page.request.post(`/api/hub/contents/${editedId}`, { headers: { Origin: origin }, data: { version: content.version, data: next } });
      expect(saved.ok(), await saved.text()).toBe(true);
      const skipped = [{ label: "Titelbereich · Bild", reason: "IMAGE" }];
      Object.assign(jobs[0], { status: "APPLIED", result: { reply: JSON.stringify(christmas), applied: { skipped, conflicts: ["Betreff"] } } });
      return fulfill(route, { changed: true, skipped, conflicts: ["Betreff"] });
    });


    const source = page.locator("article[data-content-id]").filter({
      has: page.getByRole("heading", { name: "Newsletter KMU-Videos · Ein kurzer Film über Ihren Betrieb", exact: true }),
    }).first();
    await source.getByRole("button", { name: "Duplizieren", exact: true }).click();
    const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
    await expect(editor.getByRole("heading", { name: /KMU-Videos .* Kopie/ })).toBeVisible();

    // Test 2: subject, preview text and header line by hand, saved automatically.
    await editor.getByLabel("Betreff", { exact: true }).fill("");
    await editor.getByLabel("Betreff", { exact: true }).fill("MERRY-XMAS");
    await editor.getByLabel("Vorschautext", { exact: true }).fill("Mit Zuversicht ins neue Jahr!");
    await editor.getByRole("button", { name: "Manuell bearbeiten" }).click();
    // The first group (Kopfzeile) is open by default.
    await editor.getByLabel(/Kopfzeile · Text/).first().fill("STUDIOJEKER NEWSLETTER · MERRY X-MAS");
    await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert", { timeout: 15000 });

    // Test 3 + 6: AI request; manual fields are locked while it works.
    const assistant = editor.getByRole("region", { name: "KI-Assistent" });
    const consent = assistant.getByRole("checkbox", { name: /KI-Assistent nutzen/ });
    if (await consent.count()) await consent.click();
    await assistant.getByLabel(/Was soll der Newsletter enthalten/).fill("Erstelle auf Basis des letzten Newsletters einen Weihnachtsnewsletter.");
    const create = assistant.getByRole("button", { name: "Mit KI erstellen" });
    await create.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await create.click();
    await expect(editor.getByLabel("Betreff", { exact: true })).toBeDisabled();
    releaseRun();

    // Test 4 + 7: stored, visible in the preview, image problem named, text applied.
    await expect(assistant.getByText(/✓ Gespeichert/)).toBeVisible({ timeout: 20000 });
    await expect(assistant).toContainText("Titelbereich · Bild");
    // The AI answer alone could claim a new image: say plainly that it stayed, and offer the way to change it.
    await expect(assistant.getByRole("log")).toContainText("Das Bild wurde nicht geändert");
    await expect(assistant.getByRole("button", { name: "Aus der Bibliothek wählen" })).toBeVisible();
    await expect(assistant).toContainText("Deine eigenen Änderungen bleiben: Betreff");
    const preview = editor.locator('iframe[title="Newsletter HTML-Vorschau"]');
    await expect.poll(async () => (await preview.getAttribute("srcdoc")) || "").toContain("Frohe Weihnachten und danke");
    await expect.poll(async () => (await preview.getAttribute("srcdoc")) || "").not.toContain("1’590");
    await expect(editor.getByLabel("Betreff", { exact: true })).toHaveValue("MERRY-XMAS");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Test 9: undo restores and saves the previous version.
    // Smooth page scrolling: bring the button into view before tapping it.
    const undo = assistant.getByRole("button", { name: /Rückgängig/ });
    await undo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await undo.click();
    await expect(assistant.getByText("Vorherige Fassung wiederhergestellt")).toBeVisible();
    await expect.poll(async () => (await preview.getAttribute("srcdoc")) || "").not.toContain("Frohe Weihnachten und danke");

    // Test 8: close, reopen, content is stored.
    await editor.getByRole("button", { name: "← Alle Newsletter" }).click();
    const copy = page.locator(`article[data-content-id="${editedId}"]`);
    await copy.getByRole("button", { name: "Öffnen", exact: true }).click();
    await expect(editor.getByLabel("Betreff", { exact: true })).toHaveValue("MERRY-XMAS");
    await expect(editor.getByLabel("Vorschautext", { exact: true })).toHaveValue("Mit Zuversicht ins neue Jahr!");
    const state = await (await page.request.get("/api/hub/state")).json();
    const stored = state.contents.find((c: { id: string }) => c.id === editedId);
    expect(stored.versions[0].payload.newsletter.fields["meta_left.text.1"]).toBe("STUDIOJEKER NEWSLETTER · MERRY X-MAS");
    // Nothing approved, transferred or sent.
    expect(stored.status).toBe("DRAFT");
    expect(stored.mailchimpTransfers).toEqual([]);
  });
}
