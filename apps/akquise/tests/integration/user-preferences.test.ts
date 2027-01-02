import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
const url = new URL(process.env.DATABASE_URL!);
if (!["localhost", "127.0.0.1"].includes(url.hostname))
  throw new Error("Nur lokale Testdatenbank.");
const schema = "user_prefs_test_" + randomBytes(8).toString("hex");
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
const { db } = await import("../../lib/db");
const { userPreferences, saveUserPreferences } =
  await import("../../lib/user-preferences");
let martin: string, nora: string;
before(async () => {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: { ...process.env, NODE_TEST_CONTEXT: undefined },
      stdio: "pipe",
      timeout: 30000,
    },
  );
  martin = (
    await db.user.create({
      data: {
        name: "Martin Jeker",
        email: "martin@example.test",
        passwordHash: "not-used",
      },
    })
  ).id;
  nora = (
    await db.user.create({
      data: {
        name: "Nora Jeker",
        email: "nora@example.test",
        passwordHash: "not-used",
      },
    })
  ).id;
});
after(async () => {
  await db.$disconnect();
  const cleanup = new PrismaClient({ datasourceUrl: url.toString() });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  await cleanup.$disconnect();
});

test("Favoriten sind pro Benutzer gespeichert, bereinigt und eine leere Liste bleibt leer", async () => {
  assert.deepEqual(await userPreferences(martin), { favorites: null });
  const saved = await saveUserPreferences(martin, {
    favorites: ["pub.website", "akquise.mails", "pub.website", "unbekannt"],
  });
  assert.deepEqual(saved.favorites, ["pub.website", "akquise.mails"]);
  await saveUserPreferences(nora, { favorites: ["pub.social"] });
  assert.deepEqual((await userPreferences(martin)).favorites, [
    "pub.website",
    "akquise.mails",
  ]);
  assert.deepEqual((await userPreferences(nora)).favorites, ["pub.social"]);
  await saveUserPreferences(martin, { favorites: [] });
  assert.deepEqual((await userPreferences(martin)).favorites, []);
  // Eine ältere Änderung, die später ankommt, überschreibt die neuere nicht.
  await saveUserPreferences(martin, {
    favorites: ["pub.social"],
    at: Date.now() + 30_000,
  });
  await saveUserPreferences(martin, {
    favorites: ["pub.website"],
    at: Date.now() + 10_000,
  });
  assert.deepEqual((await userPreferences(martin)).favorites, ["pub.social"]);
  await assert.rejects(
    saveUserPreferences(martin, { favorites: "pub.website" }),
  );
  await assert.rejects(
    saveUserPreferences(martin, { favorites: [], admin: true }),
  );
});
