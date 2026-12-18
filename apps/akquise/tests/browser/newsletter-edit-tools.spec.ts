import { openWorkspace } from "./open-workspace";
import { test, expect, type Page } from "@playwright/test";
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

async function tap(page: Page, locator: ReturnType<Page["locator"]>) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await locator.click();
}

test("Newsletter: Rückgängig, Wiederholen, Zwischenstand und frühere Fassung", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const origin = new URL(page.url()).origin;
  expect((await page.request.post("/api/hub/newsletter/import", { headers: { Origin: origin }, data: {} })).ok()).toBe(true);
  await openWorkspace(page, "Newsletter");
  const source = page.locator("article[data-content-id]").filter({
    has: page.getByRole("heading", { name: "Newsletter 02 · Visibility", exact: true }),
  }).first();
  await source.getByRole("button", { name: "Duplizieren", exact: true }).click();
  const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
  const subject = editor.getByLabel("Betreff", { exact: true });
  const toolbar = editor.getByRole("toolbar", { name: "Bearbeitung" });
  const original = await subject.inputValue();
  await expect(toolbar.getByRole("button", { name: /Rückgängig/ })).toBeDisabled();

  await subject.fill("Erste Fassung");
  await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert", { timeout: 15000 });
  await tap(page, toolbar.getByRole("button", { name: "Zwischenstand speichern" }));
  await expect(page.getByText("Zwischenstand gespeichert").first()).toBeVisible();

  await page.waitForTimeout(1700);
  await subject.fill("Zweite Fassung");
  await tap(page, toolbar.getByRole("button", { name: /Rückgängig/ }));
  await expect(subject).toHaveValue("Erste Fassung");
  await tap(page, toolbar.getByRole("button", { name: /Rückgängig/ }));
  await expect(subject).toHaveValue(original);
  await tap(page, toolbar.getByRole("button", { name: /Wiederholen/ }));
  await expect(subject).toHaveValue("Erste Fassung");
  await tap(page, toolbar.getByRole("button", { name: /Wiederholen/ }));
  await expect(subject).toHaveValue("Zweite Fassung");
  await expect(editor.locator(".newsletter-save")).toHaveText("Alle Änderungen gespeichert", { timeout: 15000 });

  // Return to the named intermediate state.
  await toolbar.getByText("Fassungen", { exact: true }).click();
  const saved = toolbar.locator("li").filter({ hasText: "Zwischenstand" });
  await expect(saved).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.accept());
  await tap(page, saved.getByRole("button", { name: "Wiederherstellen" }));
  await expect(subject).toHaveValue("Erste Fassung");
  await expect(page.getByText(/wiederhergestellt und gespeichert/).first()).toBeVisible();
  // The restore itself can be undone.
  await tap(page, toolbar.getByRole("button", { name: /Rückgängig/ }));
  await expect(subject).toHaveValue("Zweite Fassung");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Newsletter-Video: Upload, öffentliche Seite mit Byte-Bereichen, sperren", async ({ page }) => {
  await signIn(page);
  const origin = new URL(page.url()).origin;
  const box = (type: string, body: Buffer) => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(body.length + 8);
    header.write(type, 4, "ascii");
    return Buffer.concat([header, body]);
  };
  // Minimal synthetic MP4 structure (no real footage).
  const movie = Buffer.concat([
    box("ftyp", Buffer.from("isom\0\0\0\0")),
    box("moov", box("trak", box("mdia", box("hdlr", Buffer.concat([Buffer.alloc(8), Buffer.from("vide")]))))),
    box("mdat", Buffer.from("TEST-VIDEO-DATEN-0123456789")),
  ]);
  const upload = await page.request.post("/api/studio/upload", {
    headers: { Origin: origin, "x-rights-confirmed": "true", "x-studio-kind": "ORIGINAL", "x-file-name": "TEST-clip.mp4" },
    data: movie,
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const asset = await upload.json();
  const shared = await page.request.post("/api/hub/newsletter-video", { headers: { Origin: origin }, data: { assetId: asset.id } });
  expect(shared.ok(), await shared.text()).toBe(true);
  const { token } = await shared.json();
  expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);

  // Public, without login.
  const anonymous = await page.context().browser()!.newContext({ baseURL: origin });
  const pageResponse = await anonymous.request.get(`/v/${token}`);
  expect(pageResponse.status()).toBe(200);
  expect(pageResponse.headers()["x-robots-tag"]).toContain("noindex");
  expect(await pageResponse.text()).toContain("<video");
  const part = await anonymous.request.get(`/v/${token}/file`, { headers: { Range: "bytes=0-7" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toBe(`bytes 0-7/${movie.length}`);
  expect((await part.body()).length).toBe(8);
  expect((await anonymous.request.get("/v/erfundenerlinkerfundenerlinkerfu")).status()).toBe(404);

  const revoked = await page.request.post("/api/hub/newsletter-video-revoke", { headers: { Origin: origin }, data: { token } });
  expect(revoked.ok()).toBe(true);
  expect((await anonymous.request.get(`/v/${token}`)).status()).toBe(404);
  expect((await anonymous.request.get(`/v/${token}/file`)).status()).toBe(404);
  await anonymous.close();
});
