// Bestehende Integrationstests im Mandantenbetrieb. Drei Tests legen selbst Daten
// einer anderen Firma an; genau das verweigert die Datenbank. Sie sind einzeln
// benannt; die Trennung prüft tests/tenancy/http.test.ts, den Rest der Einzelbetrieb.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const replaced = [
  "^master import is scoped, repeatable, concurrent-safe",
  "^Website persistence, concurrent edits, restoration and access boundaries",
  "^Studio: geschützte Assets, falsche Typen, fremde Organisation",
];
let failed = 0;
for (const file of readdirSync("tests/integration").filter((f) => f.endsWith(".test.ts")).sort()) {
  console.log(`\n== ${file}`);
  const result = spawnSync(
    process.execPath,
    [
      ...(existsSync(".env") ? ["--env-file=.env"] : []),
      "--import", "tsx",
      "--import", "./tests/tenancy/preload.ts",
      ...replaced.map((name) => `--test-skip-pattern=${name}`),
      `tests/integration/${file}`,
    ],
    { stdio: "inherit", env: { ...process.env, STUDIOONE_MULTI_TENANT: "true" } },
  );
  if (result.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
