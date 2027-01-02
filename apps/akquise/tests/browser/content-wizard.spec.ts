import { openWorkspace } from "./open-workspace";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { browserCredentials } from "./credentials";
import { mkdirSync } from "node:fs";

// Geführtes Content-Studio (Ziel → Inhalt → Entwurf → Verbessern → Verwenden).
// Der Studio-Server wird vollständig nachgebildet: keine KI, keine Kosten.

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const sha = "a".repeat(64);

function payload(i: number, filled: boolean, motif: string | null) {
  return {
    kind: "SOCIAL",
    title: `Vorschlag ${i + 1}`,
    ownerId: "u1",
    campaignId: null,
    scheduledAt: null,
    subject: "",
    preheader: "",
    body: "",
    audience: "",
    studio: {
      organizationId: "studiojeker",
      seriesId: "s1",
      brandVersion: "studio-v1",
      imageIdea: filled ? "Handwerker in der Werkstatt" : "",
      headline: filled ? `Überschrift ${i + 1}` : "",
      hashtags: "",
      motifAssetId: motif,
      motifSha256: motif ? sha : "",
      fontAssetId: null,
      fontSha256: "",
      logoSha256: sha,
      template: "PHOTO",
      formats: ["4:5"],
      cropX: 0.5,
      cropY: 0.5,
      zoom: 1,
      showLogo: true,
      showClaim: false,
      showHeadline: true,
      source: "AI",
    },
    variants: [
      {
        channel: "INSTAGRAM",
        text: filled ? `Text ${i + 1} für Instagram` : "Platzhalter",
        link: "",
        cta: "",
        mediaType: motif ? "IMAGE" : "NONE",
        mediaUrl: "",
        mediaReference: motif ? `Studio-Asset ${motif} · ${sha}` : "",
        scheduledAt: null,
      },
    ],
  };
}

async function simulate(page: Page) {
  const calls: string[] = [];
  const contents = [0, 1, 2].map((i) => ({
    id: `c${i}`,
    title: `Vorschlag ${i + 1}`,
    version: 1,
    payload: payload(i, false, null),
  }));
  let pending: {
    id: string;
    kind: string;
    contentId: string | null;
    photoEdit?: boolean;
    seriesId: string;
  } | null = null;
  const temp = { id: "t1", payload: payload(0, true, null) };
  temp.payload.variants[0].text = "Kürzerer Text";
  const series = (id: string) =>
    id === "t1"
      ? {
          id: "t1",
          contents: [
            {
              id: "tc",
              title: "tmp",
              version: 2,
              versions: [{ payload: temp.payload }],
            },
          ],
        }
      : {
          id: "s1",
          contents: contents.map((c) => ({
            id: c.id,
            title: c.title,
            version: c.version,
            versions: [{ payload: c.payload }],
          })),
        };
  await page.route("**/api/studio/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/studio/", "");
    const body = route.request().postDataJSON?.() ?? null;
    if (path === "series") {
      calls.push(
        `series:${body.count}:${body.channels.join(",")}:${body.formats.join(",")}`,
      );
      return route.fulfill({ json: { id: body.count === 1 ? "t1" : "s1" } });
    }
    if (path === "jobs") {
      pending = {
        id: `j${calls.length}`,
        kind: body.kind,
        contentId: body.contentId,
        photoEdit: body.photoEdit,
        seriesId: body.seriesId,
      };
      calls.push(`job:${body.kind}${body.photoEdit ? ":edit" : ""}`);
      return route.fulfill({ json: { id: pending.id } });
    }
    if (path.startsWith("run/")) return route.fulfill({ json: { ok: true } });
    if (path === "state") {
      // Nur Abfragen des Assistenten (mit Serie) nachbilden; alles andere bleibt echt.
      if (!url.searchParams.get("seriesId")) return route.continue();
      const response = await route.fetch();
      const real = await response.json();
      return route.fulfill({
        response,
        json: {
          ...real,
          series: [series(url.searchParams.get("seriesId")!)],
          jobs: pending ? [{ id: pending.id, status: "SUCCEEDED" }] : [],
        },
      });
    }
    if (path.startsWith("apply/")) {
      if (pending?.kind === "TEXT" && pending.seriesId === "s1")
        contents.forEach((c, i) => {
          c.payload = payload(i, true, null);
          c.version++;
        });
      if (pending?.kind === "IMAGE") {
        const c = contents.find((x) => x.id === pending!.contentId)!;
        c.payload = payload(
          Number(c.id.slice(1)),
          true,
          pending.photoEdit
            ? "a2"
            : c.payload.studio.motifAssetId
              ? "a3"
              : "a1",
        );
        c.version++;
      }
      return route.fulfill({ json: { ok: true } });
    }
    if (path.startsWith("assets/"))
      return route.fulfill({ body: png, contentType: "image/png" });
    if (path.startsWith("export/")) {
      calls.push("export");
      return route.fulfill({
        json: {
          url: "/api/studio/assets/p1",
          assetId: "p1",
          name: "vorschau.png",
        },
      });
    }
    return route.continue();
  });
  await page.route("**/api/hub/contents/*", async (route) => {
    const id = route.request().url().split("/").pop()!;
    const c = contents.find((x) => x.id === id)!;
    c.payload = route.request().postDataJSON().data;
    c.version++;
    calls.push(`save:${id}`);
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/hub/promote-social/*", (route) => {
    calls.push("promote");
    return route.fulfill({ json: { ok: true } });
  });
  return { calls, contents };
}

test("Geführtes Content-Studio: Ziel bis Verwenden, mit Verbessern, Rückgängig und Wiederaufnahme", async ({
  page,
}) => {
  const credentials = browserCredentials();
  await page.goto("/?assistent=1");
  await page.getByLabel("E-Mail", { exact: true }).fill(credentials.email);
  await page.getByLabel("Passwort", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: /Sicher anmelden/ }).click();
  await page.evaluate(() => {
    localStorage.removeItem("studioone-content-wizard");
    sessionStorage.setItem("studioone-assistent", "1");
  });
  const sim = await simulate(page);
  await openWorkspace(page, "Content-Studio");

  // 1 Ziel: Weiter erst mit Ziel.
  await expect(
    page.getByRole("heading", { name: "Was möchtest du erreichen?" }),
  ).toBeVisible();
  const next = page.getByRole("button", { name: "Weiter", exact: true });
  await expect(next).toBeDisabled();
  await page.getByRole("radio", { name: "Angebot bewerben" }).click();
  await expect(page.locator(".wizard").getByText("Claude")).toHaveCount(0);
  mkdirSync(".local/concept-screenshots/content-wizard", { recursive: true });
  await page.screenshot({
    path: ".local/concept-screenshots/content-wizard/1-ziel.png",
    fullPage: true,
  });
  await next.click();

  // 2 Inhalt: Video ehrlich als «wird eingerichtet», Entwurf erst mit Beschreibung.
  await expect(
    page.getByRole("heading", { name: "Worum geht es?" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /Video/ })).toBeDisabled();
  const create = page.getByRole("button", { name: "Entwurf erstellen" });
  await expect(create).toBeDisabled();
  await page
    .getByLabel(/Beschreibe es so/)
    .fill(
      "Neues Angebot Reel Duo für Handwerksbetriebe, Aktion bis Ende Januar.",
    );
  await page
    .getByLabel(/Angebot oder Preis/)
    .fill("Reel Duo CHF 590, exkl. MWST");
  expect(
    (await new AxeBuilder({ page }).include(".wizard").analyze()).violations,
  ).toEqual([]);
  await create.click();

  // 3 Entwurf: drei Vorschläge.
  await expect(
    page.getByRole("heading", {
      name: "Welcher Vorschlag gefällt dir am besten?",
    }),
  ).toBeVisible();
  await expect(page.locator(".variant-card")).toHaveCount(3);
  await page.screenshot({
    path: ".local/concept-screenshots/content-wizard/3-entwurf.png",
    fullPage: true,
  });
  await page
    .locator(".variant-card")
    .nth(1)
    .getByRole("button", { name: "Diesen nehmen" })
    .click();

  // 4 Verbessern: Bild da, Text kürzen, rückgängig.
  await expect(
    page.getByRole("heading", { name: "Passt es so?" }),
  ).toBeVisible();
  await expect(page.locator(".wizard-media img")).toBeVisible();
  await expect(page.getByLabel("Text für Instagram")).toHaveValue(
    "Text 2 für Instagram",
  );
  await page.getByRole("button", { name: "Kürzer", exact: true }).click();
  await expect(page.getByLabel("Text für Instagram")).toHaveValue(
    "Kürzerer Text",
  );
  await page.getByRole("button", { name: /Rückgängig/ }).click();
  await expect(page.getByLabel("Text für Instagram")).toHaveValue(
    "Text 2 für Instagram",
  );
  await page.getByRole("button", { name: "Heller", exact: true }).click();
  await expect(page.locator(".wizard-media img")).toHaveAttribute(
    "src",
    "/api/studio/assets/a2",
  );
  await page.screenshot({
    path: ".local/concept-screenshots/content-wizard/4-verbessern.png",
    fullPage: true,
  });

  // Neu laden: gleicher Schritt, gleicher Inhalt.
  await page.reload();
  await openWorkspace(page, "Content-Studio");
  await expect(
    page.getByRole("heading", { name: "Passt es so?" }),
  ).toBeVisible();
  await expect(page.getByLabel("Text für Instagram")).toHaveValue(
    "Text 2 für Instagram",
  );

  // 5 Verwenden.
  await page.getByRole("button", { name: "Fertig, weiter" }).click();
  await expect(
    page.getByRole("heading", { name: "Dein Inhalt ist bereit" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "In Social Media übernehmen" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "In Social Media übernommen" }),
  ).toBeVisible();
  await page.screenshot({
    path: ".local/concept-screenshots/content-wizard/5-verwenden.png",
    fullPage: true,
  });

  expect(sim.calls.filter((c) => c.startsWith("series"))).toEqual([
    "series:3:INSTAGRAM:4:5",
    "series:1:INSTAGRAM:4:5",
  ]);
  expect(sim.calls).toContain("job:IMAGE:edit");
  expect(sim.calls.filter((c) => c === "promote")).toHaveLength(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
