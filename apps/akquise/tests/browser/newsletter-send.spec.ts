import { openWorkspace } from "./open-workspace";
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

// Walkthrough of step 3 «Versenden» with a simulated Mailchimp. Nothing leaves the
// test server: audiences, test mail, send and unschedule are answered by route mocks.
// Screenshots go to .local/concept-screenshots/newsletter-send/ (CI artifact).

const access = process.env.E2E_EMAIL && process.env.E2E_PASSWORD
  ? `Lokales synthetisches Konto: ${process.env.E2E_EMAIL}\nEinmaliges Passwort: ${process.env.E2E_PASSWORD}`
  : readFileSync(".local/demo-access.txt", "utf8");
const credential = access.match(/Lokales synthetisches Konto: (\S+)\s+Einmaliges Passwort: (\S+)/);
if (!credential) throw new Error("Lokaler synthetischer Testzugang fehlt.");

const shots = ".local/concept-screenshots/newsletter-send";
mkdirSync(shots, { recursive: true });

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-Mail", { exact: true }).fill(credential![1]);
  await page.getByLabel("Passwort", { exact: true }).fill(credential![2]);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
}

for (const [device, width, height] of [["desktop", 1440, 900], ["ipad", 820, 1180]] as const) {
  test(`Newsletter versenden mit simuliertem Mailchimp (${device})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    const { user } = await (await page.request.get("/api/state")).json();
    const created = await page.request.post("/api/hub/contents", {
      headers: { Origin: new URL(page.url()).origin },
      data: {
        kind: "NEWSLETTER", ownerId: user.id, title: `TEST – Versand-Rundgang ${device} ${Date.now()}`,
        subject: "TEST – Ihre Arbeit im Film", preheader: "Unternehmerfilm und Reel Duo",
        body: "Guten Tag\n\nEin Film für Ihren Betrieb.\nhttps://example.test/filmidee\nBeste Grüsse",
        audience: "Test", variants: [], campaignId: null, scheduledAt: null,
      },
    });
    expect(created.ok()).toBe(true);
    const { id } = await created.json();

    // Simulated transfer for this content; the mocks below advance its status.
    const transfer: Record<string, unknown> = {
      id: "sim-transfer", contentId: id, version: 1, hash: "sim", audienceId: "sim-list",
      userId: user.id, status: "DRAFT", remoteId: "sim-campaign", webId: 4711,
      testedAt: null, scheduledFor: null, sentAt: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    const calls: string[] = [];
    await page.route("**/api/hub/state", async (route) => {
      const response = await route.fetch();
      const state = await response.json();
      state.integrations = { ...(state.integrations || {}), newsletterSending: true };
      for (const content of state.contents || [])
        if (content.id === id) {
          content.status = "APPROVED";
          content.mailchimpTransfers = [{ ...transfer, version: content.version }];
        }
      await route.fulfill({ response, json: state });
    });
    await page.route("**/api/hub/mailchimp/audiences", (route) =>
      route.fulfill({ json: { connected: true, audiences: [{ id: "sim-list", name: "TEST – Kundenliste", members: 248 }] } }));
    await page.route("**/api/mailchimp/test", (route) => {
      calls.push("test");
      transfer.testedAt = new Date().toISOString();
      return route.fulfill({ json: { ok: true } });
    });
    await page.route("**/api/hub/newsletter-send/**", (route) => {
      const body = route.request().postDataJSON() as { mode: string; confirmedRecipients: number; scheduleTime?: string };
      calls.push(`send:${body.mode}:${body.confirmedRecipients}`);
      if (body.mode === "schedule") {
        transfer.status = "SCHEDULED";
        transfer.scheduledFor = body.scheduleTime;
      } else {
        transfer.status = "SENT";
        transfer.sentAt = new Date().toISOString();
      }
      return route.fulfill({ json: { ok: true } });
    });
    await page.route("**/api/hub/newsletter-unschedule/**", (route) => {
      calls.push("unschedule");
      transfer.status = "DRAFT";
      transfer.scheduledFor = null;
      return route.fulfill({ json: { ok: true } });
    });
    page.on("dialog", (dialog) => void dialog.accept());

    await openWorkspace(page, "Newsletter");
    await page.locator(`article[data-content-id="${id}"]`).getByRole("button", { name: "Öffnen", exact: true }).click();
    const editor = page.getByRole("region", { name: "Newsletter bearbeiten" });
    await editor.getByRole("button", { name: "3 Versenden" }).click();
    const send = editor.getByRole("region", { name: "Newsletter versenden" });

    // 1: Mailchimp draft exists, sending locked until a test mail was sent.
    await expect(editor.getByText("Als Entwurf in Mailchimp angelegt")).toBeVisible();
    await expect(send.getByText("Zuerst eine Testmail an dich senden")).toBeVisible();
    await expect(send.getByRole("button", { name: /Jetzt an 248 Empfänger senden/ })).toBeDisabled();
    await editor.screenshot({ path: `${shots}/${device}-1-vor-testmail.png` });

    // 2: after the test mail, confirmation checkbox and send button.
    await editor.getByRole("button", { name: "Testmail an mich" }).click();
    await expect(editor.getByText(/Testmail gesendet am/)).toBeVisible();
    await send.getByRole("checkbox").check();
    await expect(send.getByRole("button", { name: /Jetzt an 248 Empfänger senden/ })).toBeEnabled();
    await editor.screenshot({ path: `${shots}/${device}-2-jetzt-senden-bestaetigt.png` });

    // 3: schedule for a time; changing the mode clears the confirmation.
    await send.getByLabel("Zu einem bestimmten Zeitpunkt").check();
    await expect(send.getByRole("checkbox")).not.toBeChecked();
    await send.getByRole("checkbox").check();
    await editor.screenshot({ path: `${shots}/${device}-3-planen.png` });
    await send.getByRole("button", { name: "Versand planen" }).click();
    await expect(editor.getByRole("status").filter({ hasText: /^Geplant für/ })).toBeVisible();
    await editor.screenshot({ path: `${shots}/${device}-4-geplant.png` });

    // 4: stop the plan, then send now.
    await editor.getByRole("button", { name: "Versand stoppen" }).click();
    await expect(send.getByRole("button", { name: /Jetzt an 248 Empfänger senden/ })).toBeVisible();
    await send.getByLabel("Jetzt senden").check();
    await send.getByRole("checkbox").check();
    await send.getByRole("button", { name: /Jetzt an 248 Empfänger senden/ }).click();
    await expect(editor.getByRole("status").filter({ hasText: /^✓ Versendet/ })).toBeVisible();
    await editor.screenshot({ path: `${shots}/${device}-5-versendet.png` });

    expect(calls).toEqual(["test", "send:schedule:248", "unschedule", "send:now:248"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
